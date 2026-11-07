// Grading: MCQs auto-score against the recorded correct option; essays
// get a Gemini-suggested score + confidence + feedback that a staff member
// must accept or override before it counts. Nothing here writes to
// `answers.score` (the authoritative column exports/totals read) without
// either the auto-MCQ rule or an explicit staff action — see the
// column comments in schema.sql.

import { loadChoiceExams, earnedBySession, possibleMarks } from "../lib/choice.js";
import { sectionSetupWarning } from "../lib/sectionAuto.js";
import { Router } from "express";
import { examRosterCourseIds, examRosterSql } from "../lib/subjectExam.js";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { gradeEssay } from "../lib/gemini.js";
import { withUsage } from "../lib/usage.js";
import { downloadObject, signedUrls } from "../lib/storage.js";
import { loadCoordinatedCourse, loadOwnedOrCoordinatedExam, loadGradableExam, getCourseRole } from "../lib/courseAccess.js";
import { parseTableFile } from "../lib/parseTable.js";
import JSZip from "jszip";
import { ensureScriptSchema, collectScripts, buildScriptPdf, deleteExamScripts } from "../lib/examScripts.js";
import { computeInitials } from "../lib/initials.js";
import { assertStudentIdActive } from "../lib/studentStatus.js";
import { recordActivity } from "../lib/auditLog.js";
import { courseWeights, assignmentMarks } from "../lib/courseWeights.js";

export const gradingRouter = Router();
gradingRouter.use(requireStaff);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Raw-score entries are editable/saveable right up until the coordinator
// actually submits the course onward (see DECISIONS.md "raw-score entry:
// Option B") — after that, editing here would silently change a score
// someone downstream has already started reviewing, so it has to go back
// through the normal "return" path instead, same as every other stage.
const RAW_SCORE_EDITABLE_STATUSES = ["draft", "hod_returned"];

// Two different tiers now (see DECISIONS.md "Co-teaching: co-grading"):
// VIEWING a grading screen (coordinator or the exam's creator, same as
// the builder) vs. actually GRADING on it, which is narrower — a sole
// exam is creator-only with no coordinator override at all. A plain
// co-invigilator still can't do either.
async function loadViewableExam(examId, staff) {
  return loadOwnedOrCoordinatedExam(examId, staff);
}
async function loadOwnedExam(examId, staff) {
  return loadGradableExam(examId, staff);
}

// Optional scoping for the bulk grading routes below: the grading screen can
// ask for one student, or a few selected students, instead of the whole exam.
// A missing/empty list means "no limit" (the original behaviour).
function idList(v) {
  if (!Array.isArray(v)) return null;
  const ids = v.map((x) => String(x)).filter(Boolean);
  return ids.length ? ids : null;
}

// Auto-score every submitted MCQ answer in the exam against the option
// marked is_correct. Idempotent — safe to re-run after a late submission
// or a roster change, since it only ever sets score from the current
// selection, never leaves a stale value.
gradingRouter.post("/staff/exam/:examId/grade-mcq", ah(async (req, res) => {
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  if (exam.grades_finalized_at) return res.status(409).json({ error: "Grades for this exam are finalized, so scores can no longer be changed here." });

  // Scoped to questions THIS caller authored (or, for old/legacy rows
  // with no attribution, unowned — see the questions.created_by backfill
  // comment in schema.sql). In sole mode this is a no-op: only the
  // creator ever reaches loadOwnedExam there, and every one of that
  // exam's questions is theirs. In co_graded mode it's what actually
  // enforces "even the coordinator only grades their own questions" (see
  // DECISIONS.md "Co-teaching: co-grading") — auto-scoring someone
  // else's MCQs was never something the person running this clicked for.
  //
  // Postgres UPDATE...FROM can't reference the target table's alias
  // inside a JOIN condition in the FROM list, so the correctness check
  // is an EXISTS subquery instead of a join on mcq_options.
  const sessionIds = idList(req.body?.sessionIds);
  const result = await pool.query(
    `UPDATE answers a
     SET score = CASE
                   WHEN EXISTS (SELECT 1 FROM mcq_options o WHERE o.id = a.selected_option_id AND o.is_correct)
                   THEN q.points ELSE 0
                 END,
         graded_at = now(), graded_by = NULL
     FROM questions q
     WHERE a.question_id = q.id AND q.type = 'mcq' AND q.exam_id = $1
       AND (q.created_by = $2 OR q.created_by IS NULL)
       AND a.session_id IN (SELECT id FROM exam_sessions WHERE exam_id = $1)
       AND ($3::text[] IS NULL OR a.session_id::text = ANY($3::text[]))
       AND a.submitted = true
     RETURNING a.id`,
    [exam.id, req.staff.staffId, sessionIds]
  );
  res.json({ graded: result.rowCount });
}));

// Runs Gemini over every submitted essay answer that hasn't been AI-
// scored or staff-scored yet. Sequential (not Promise.all) to stay
// polite to Gemini's rate limits on a 150-student cohort; a single
// missing-API-key error stops the run immediately rather than burning
// through every answer with the same failure.
gradingRouter.post("/staff/exam/:examId/grade-essays", ah(async (req, res) => {
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });

  // Same per-question scoping as grade-mcq above — a no-op in sole mode,
  // the actual enforcement in co_graded mode.
  // Optional scope: only these answers, and/or only these students' answers.
  // A targeted run is a deliberate "grade this one", so it may redo an answer
  // that already has an AI suggestion (never one with a final staff score).
  const answerIds = idList(req.body?.answerIds);
  const sessionIds = idList(req.body?.sessionIds);
  const targeted = !!(answerIds || sessionIds);
  const pending = await pool.query(
    `SELECT a.id AS answer_id, a.session_id, a.typed_text, q.prompt, q.rubric, q.points
     FROM answers a
     JOIN questions q ON q.id = a.question_id
     WHERE q.exam_id = $1 AND q.type = 'essay' AND a.submitted = true
       AND (q.created_by = $2 OR q.created_by IS NULL)
       AND ($3::text[] IS NULL OR a.id::text = ANY($3::text[]))
       AND ($4::text[] IS NULL OR a.session_id::text = ANY($4::text[]))
       AND a.score IS NULL AND (a.ai_score IS NULL OR $5::boolean)
     ORDER BY a.id`,
    [exam.id, req.staff.staffId, answerIds, sessionIds, targeted]
  );

  let graded = 0;
  const errors = [];
  for (const row of pending.rows) {
    try {
      // Essay text may be typed OR handwritten-and-photographed; only the
      // typed path has text Gemini can grade today. A photo-only answer
      // is left for manual grading — flagged in the response, not silently skipped.
      // Handwritten pages (Scratch mode) are sent to Gemini as images; the
      // typed text, if any, goes along with them.
      const hasText = !!(row.typed_text && row.typed_text.trim());
      const pageRows = (
        await pool.query(
          `SELECT image_path FROM answer_pages WHERE answer_id = $1 AND image_path <> '' ORDER BY page_number LIMIT 8`,
          [row.answer_id]
        )
      ).rows;
      const pageImages = [];
      for (const pr of pageRows) {
        try {
          const buf = await downloadObject(pr.image_path);
          const ext = String(pr.image_path).split(".").pop().toLowerCase();
          const mimeType = ext === "png" ? "image/png" : ext === "webp" ? "image/webp" : "image/jpeg";
          pageImages.push({ mimeType, base64: buf.toString("base64") });
        } catch (err) {
          console.error("Could not load an answer page for AI grading:", err.message);
        }
      }
      if (!hasText && pageImages.length === 0) {
        // Say WHY, so the lecturer knows whether to look at storage or at the scripts' clean-up.
        const total = Number((await pool.query("SELECT count(*) FROM answer_pages WHERE answer_id = $1", [row.answer_id])).rows[0].count);
        const msg =
          pageRows.length > 0
            ? "The handwritten pages exist but could not be opened from storage (check the proctor-media storage bucket and its keys on the server) — mark this one manually for now."
            : total > 0
            ? "The handwritten pages of this answer were deleted after the scripts were downloaded, so there is nothing left for the AI to read. Grade from the downloaded script PDF, or mark manually."
            : "This answer has no typed text and no handwritten pages stored — mark it manually.";
        errors.push({ answerId: row.answer_id, error: msg });
        continue;
      }
      // One student's exam marked with AI counts as one "AI exam" (ref = that student's sitting).
      const { score, confidence, feedback } = await withUsage(
        { institutionId: req.staff.institutionId, kind: "essay_grade", refId: row.session_id },
        () =>
          gradeEssay({
            questionPrompt: row.prompt,
            rubric: row.rubric,
            studentText: row.typed_text || "",
            maxPoints: Number(row.points),
            pageImages,
          })
      );
      await pool.query(
        `UPDATE answers SET ai_score = $1, ai_confidence = $2, ai_feedback = $3 WHERE id = $4`,
        [score, confidence, feedback, row.answer_id]
      );
      graded++;
    } catch (err) {
      errors.push({ answerId: row.answer_id, error: err.message });
      if (err.name === "GeminiNotConfiguredError") break; // no point retrying the rest
    }
  }

  res.json({ graded, remaining: pending.rowCount - graded, errors });
}));

// Shared by the essay and MCQ review lists (see DECISIONS.md
// "Co-teaching: co-grading"): on a co_graded exam, the coordinator sees
// every lecturer's questions of the given type (tagged with the
// author's initials); anyone else sees only the ones they personally
// authored. Sole exams are unchanged — one author, nothing to split.
async function answersForType(exam, staff, type) {
  const rows = await pool.query(
    `SELECT a.id, a.session_id, a.typed_text, a.selected_option_id, a.score, a.ai_score, a.ai_confidence, a.ai_feedback,
            a.graded_at, a.graded_by, q.prompt, q.points, q.rubric, q.created_by AS question_created_by,
            r.full_name, r.matric_number,
            (SELECT count(*) FROM answer_pages ap WHERE ap.answer_id = a.id AND ap.image_path <> '') AS page_count
     FROM answers a
     JOIN questions q ON q.id = a.question_id
     JOIN exam_sessions s ON s.id = a.session_id
     JOIN students st ON st.id = s.student_id
     JOIN ${examRosterSql("$2")} r ON r.matric_number = st.matric_number
     WHERE q.exam_id = $1 AND q.type = $3 AND a.submitted = true
     ORDER BY r.full_name, q.position`,
    [exam.id, await examRosterCourseIds(exam.course_id), type]
  );

  let answers = rows.rows;
  let initialsById = {};
  if (exam.grading_mode === "co_graded") {
    const role = await getCourseRole(exam.course_id, staff);
    if (role === "coordinator") {
      const authorIds = [...new Set(answers.map((a) => a.question_created_by).filter(Boolean))];
      if (authorIds.length) {
        const names = await pool.query("SELECT id, full_name FROM staff WHERE id = ANY($1)", [authorIds]);
        initialsById = computeInitials(names.rows);
      }
    } else {
      answers = answers.filter((a) => a.question_created_by === staff.staffId || a.question_created_by == null);
    }
  }

  // Photos of handwritten answer scripts (Scratch mode), as short-lived signed
  // links, so the examiner can read them while marking.
  const pagesByAnswer = {};
  const withPages = answers.filter((a) => Number(a.page_count) > 0).map((a) => a.id);
  if (withPages.length) {
    const pr = await pool.query(
      `SELECT id, answer_id, page_number, image_path, quality_flag FROM answer_pages
        WHERE answer_id = ANY($1) AND image_path <> '' ORDER BY page_number`,
      [withPages]
    );
    let urlMap = {};
    try {
      urlMap = await signedUrls(pr.rows.map((p) => p.image_path));
    } catch (err) {
      console.error("Could not sign answer page URLs for grading:", err.message);
    }
    for (const p of pr.rows) {
      (pagesByAnswer[p.answer_id] ??= []).push({ id: p.id, page_number: p.page_number, quality_flag: p.quality_flag, url: urlMap[p.image_path] || null });
    }
  }

  return answers.map((a) => ({ ...a, pages: pagesByAnswer[a.id] || [], author_initials: initialsById[a.question_created_by] || null }));
}

// Review list for the essay-grading screen: every essay answer with its
// question, student, AI suggestion (if any), and final score status.
gradingRouter.get("/staff/exam/:examId/grades/essays", ah(async (req, res) => {
  const exam = await loadViewableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  res.json({ exam, answers: await answersForType(exam, req.staff, "essay") });
}));

// Review list for manual MCQ correction (see DECISIONS.md "Co-teaching:
// co-grading" Stage 3) — every MCQ answer, its auto-score, and the
// option the student picked, so a mis-keyed question or an edge case
// the auto-grader got wrong can be corrected the same way an essay is:
// through the same /override endpoint, already scoped per-question.
gradingRouter.get("/staff/exam/:examId/grades/mcq", ah(async (req, res) => {
  const exam = await loadViewableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const answers = await answersForType(exam, req.staff, "mcq");

  const answerIds = answers.map((a) => a.id);
  let optionsByAnswer = {};
  if (answerIds.length) {
    const opts = await pool.query(
      `SELECT a.id AS answer_id, o.label AS selected_label, o.is_correct AS selected_is_correct
       FROM answers a LEFT JOIN mcq_options o ON o.id = a.selected_option_id
       WHERE a.id = ANY($1)`,
      [answerIds]
    );
    for (const row of opts.rows) optionsByAnswer[row.answer_id] = row;
  }

  res.json({
    exam,
    answers: answers.map((a) => ({ ...a, ...optionsByAnswer[a.id] })),
  });
}));

// Which exam an answer belongs to, so its grading eligibility can be
// checked the same mode-aware way as every other grading route (see
// DECISIONS.md "Co-teaching: co-grading") — this used to be a hardcoded
// "coordinator only" join baked straight into the UPDATE below, which
// predates co-teaching entirely and would have let a coordinator grade
// even a sole exam they didn't create, so it's replaced rather than kept
// as a fallback.
async function examAndQuestionForAnswer(answerId) {
  const res = await pool.query(
    `SELECT q.exam_id, q.created_by AS question_created_by, es.student_id, st.matric_number, a.score AS current_score
     FROM answers a
     JOIN questions q ON q.id = a.question_id
     JOIN exam_sessions es ON es.id = a.session_id
     LEFT JOIN students st ON st.id = es.student_id
     WHERE a.id = $1`,
    [answerId]
  );
  return res.rows[0] || null;
}

// Per-question scoping (see DECISIONS.md "Co-teaching: co-grading") — a
// no-op in sole mode (every question there belongs to the one legitimate
// grader anyway), the actual enforcement in co_graded mode: even the
// coordinator, who can see every question, may only accept/override a
// score on the ones they personally authored.
function canGradeThisQuestion(questionCreatedBy, staff) {
  return questionCreatedBy == null || questionCreatedBy === staff.staffId;
}

// Once grades are finalized (this starts the appeal-window clock), scores are
// locked: changing one would silently alter a result someone downstream has
// already started reviewing.
async function gradesFinalized(examId) {
  const r = await pool.query("SELECT grades_finalized_at FROM exams WHERE id = $1", [examId]);
  return !!r.rows[0]?.grades_finalized_at;
}


// Accept the AI suggestion as-is.
gradingRouter.post("/staff/answer/:answerId/accept-ai", ah(async (req, res) => {
  const info = await examAndQuestionForAnswer(req.params.answerId);
  if (!info || !(await loadOwnedExam(info.exam_id, req.staff))) {
    return res.status(404).json({ error: "Answer not found." });
  }
  if (!canGradeThisQuestion(info.question_created_by, req.staff)) {
    return res.status(403).json({ error: "You can only grade a question you added yourself." });
  }
  if (await gradesFinalized(info.exam_id)) {
    return res.status(409).json({ error: "Grades for this exam are finalized, so scores can no longer be changed here." });
  }
  await assertStudentIdActive(info.student_id);
  const result = await pool.query(
    `UPDATE answers SET score = ai_score, graded_at = now(), graded_by = $1
     WHERE id = $2 AND ai_score IS NOT NULL
     RETURNING *`,
    [req.staff.staffId, req.params.answerId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "Answer not found or has no AI suggestion yet." });
  await recordActivity({
    institutionId: req.staff.institutionId,
    actorStaffId: req.staff.staffId,
    actorRole: "grader",
    action: "result.answer_accept_ai",
    entityType: "answer",
    entityId: req.params.answerId,
    matricNumber: info.matric_number,
    before: { score: info.current_score },
    after: { score: result.rows[0].score },
  });
  res.json({ answer: result.rows[0] });
}));

// Manual score — either overriding the AI suggestion or grading an
// answer AI never touched (e.g. a photo-only essay, or now an MCQ being
// manually corrected — see DECISIONS.md "Co-teaching: co-grading").
gradingRouter.post("/staff/answer/:answerId/override", ah(async (req, res) => {
  const { score, note } = req.body;
  if (score === undefined || score === null || Number.isNaN(Number(score))) {
    return res.status(400).json({ error: "score is required." });
  }
  const info = await examAndQuestionForAnswer(req.params.answerId);
  if (!info || !(await loadOwnedExam(info.exam_id, req.staff))) {
    return res.status(404).json({ error: "Answer not found." });
  }
  if (!canGradeThisQuestion(info.question_created_by, req.staff)) {
    return res.status(403).json({ error: "You can only grade a question you added yourself." });
  }
  if (await gradesFinalized(info.exam_id)) {
    return res.status(409).json({ error: "Grades for this exam are finalized, so scores can no longer be changed here." });
  }
  // The screen says which student it is showing. If the answer being saved
  // belongs to someone else, refuse instead of silently scoring the wrong person.
  const expectedMatric = req.body?.expectedMatric;
  if (expectedMatric && info.matric_number && String(expectedMatric) !== String(info.matric_number)) {
    console.warn("override refused: answer", req.params.answerId, "belongs to", info.matric_number, "but the screen showed", expectedMatric);
    return res.status(409).json({ error: "That answer belongs to a different student than the one on your screen, so nothing was saved. Refresh the page and try again." });
  }
  await assertStudentIdActive(info.student_id);
  const result = await pool.query(
    `UPDATE answers a SET score = $1, graded_at = now(), graded_by = $2,
            ai_feedback = CASE WHEN $3::text IS NOT NULL THEN coalesce(a.ai_feedback || E'\\n\\n', '') || 'Staff note: ' || $3 ELSE a.ai_feedback END
     WHERE a.id = $4
     RETURNING a.*`,
    [Number(score), req.staff.staffId, note || null, req.params.answerId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "Answer not found." });
  await recordActivity({
    institutionId: req.staff.institutionId,
    actorStaffId: req.staff.staffId,
    actorRole: "grader",
    action: "result.answer_override",
    entityType: "answer",
    entityId: req.params.answerId,
    matricNumber: info.matric_number,
    before: { score: info.current_score },
    after: { score: result.rows[0].score },
    reason: note || null,
  });
  res.json({ answer: result.rows[0] });
}));

// Per-student totals for the grades summary screen + export.
async function gradesSummary(examId, courseId) {
  const rows = await pool.query(
    `SELECT r.matric_number, r.full_name, s.id AS session_id, s.integrity_status, s.submitted_at,
            count(a.id) FILTER (WHERE a.submitted) AS answered_count,
            count(a.id) FILTER (WHERE a.submitted AND a.score IS NULL) AS ungraded_count,
            coalesce(sum(a.score) FILTER (WHERE a.submitted), 0) AS total_score,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = $1) AS max_score,
            (SELECT count(*) FROM answer_pages ap JOIN answers a2 ON a2.id = ap.answer_id WHERE a2.session_id = s.id AND ap.image_path <> '')::int AS script_pages
     FROM ${examRosterSql("$2")} r
     LEFT JOIN exam_sessions s ON s.exam_id = $1
       -- the student in the exam's own institution: a matric number is only unique within one institution, so the same
       -- number in two institutions made this return two rows and the grading page fail (2026-11-07)
       AND s.student_id = (SELECT st.id FROM students st WHERE st.matric_number = r.matric_number
                             AND st.institution_id = (SELECT institution_id FROM exams WHERE id = $1))
     LEFT JOIN answers a ON a.session_id = s.id
     GROUP BY r.matric_number, r.full_name, s.id, s.integrity_status, s.submitted_at
     ORDER BY r.full_name`,
    [examId, await examRosterCourseIds(courseId)]
  );
  // "Answer any N" sections: replace the plain SUMs with best-N scoring.
  const choice = await loadChoiceExams([examId]);
  if (choice.has(examId)) {
    const def = choice.get(examId);
    const earned = await earnedBySession(choice, [examId]);
    const possible = possibleMarks(def.questions, def.rules);
    for (const r of rows.rows) {
      r.max_score = possible;
      if (r.session_id) r.total_score = earned.get(r.session_id) ?? 0;
    }
  }
  // Every exam score is also given out of 100 (2026-11-07), whatever the exam is out of.
  for (const r of rows.rows) {
    const max = Number(r.max_score) || 0;
    r.score_100 = max > 0 ? Math.round((Number(r.total_score) / max) * 1000) / 10 : null;
  }
  return rows.rows;
}
async function setupWarning(examId) {
  try {
    return await sectionSetupWarning(examId);
  } catch (err) {
    console.error("section check skipped:", err.message);
    return null;
  }
}

gradingRouter.get("/staff/exam/:examId/grades", ah(async (req, res) => {
  const exam = await loadViewableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const summary = await gradesSummary(exam.id, exam.course_id);
  res.json({ exam, summary, setupWarning: await setupWarning(exam.id) });
}));

gradingRouter.get("/staff/exam/:examId/grades/export.csv", ah(async (req, res) => {
  const exam = await loadViewableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const summary = await gradesSummary(exam.id, exam.course_id);
  const header = "matric_number,full_name,total_score,max_score,score_out_of_100,answered_count,ungraded_count,integrity_status,submitted_at\n";
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = summary.map((r) =>
    [r.matric_number, r.full_name, r.total_score, r.max_score, r.score_100 ?? "", r.answered_count, r.ungraded_count, r.integrity_status || "", r.submitted_at || ""]
      .map(csvEscape)
      .join(",")
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${exam.code}-grades.csv"`);
  res.send(header + lines.join("\n") + "\n");
}));

// Locks in grades — stamps grades_finalized_at, which is what starts
// the appeal-window clock and the retention purge job's countdown (see
// DECISIONS.md). Refuses if any submitted answer is still ungraded, so
// finalizing can't silently zero-out work nobody graded yet.
// ---- Combined course grades (Continuous Assessment pooling) -----------
// Pooling formula (see DECISIONS.md "Continuous assessment"):
//   CA%     = (sum of a student's earned marks across the course's 'ca'
//              exams) / (sum of those exams' total_marks) * ca_weight_percent
//   Main%   = (student's score on the course's one 'main' exam) /
//              (that exam's question points sum) * (100 - ca_weight_percent)
//   Combined = CA% + Main%
// A student who never sat a given exam (CA or main) earns 0 for it, but
// that exam's total/possible marks still count in the denominator — this
// is what "missed = 0, still drags the average" means in practice, and it
// mirrors across CA and main so a no-show main exam isn't silently
// excluded from the combined figure either.
export async function courseGradesSummary(course) {
  // Raw-score entry mode (see DECISIONS.md "raw-score entry: Option B" /
  // schema.sql's course_result_entries block) — a course opts into this
  // the moment a coordinator or HOD enters/uploads a raw score for it.
  // Same pooling shape and return contract as the exam path below (CA%
  // + Main% = combined), just reading two plain numbers per student
  // instead of pooling exam/answer rows.
  if (course.result_entry_mode === "raw") {
    return courseGradesSummaryRaw(course);
  }

  const examsRes = await pool.query(
    `SELECT e.id, e.kind, e.total_marks,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points
     FROM exams e WHERE e.course_id = $1`,
    [course.id]
  );
  const caExams = examsRes.rows.filter((e) => e.kind === "ca");
  const mainExam = examsRes.rows.find((e) => e.kind === "main") || null;
  const choiceDefs = await loadChoiceExams(examsRes.rows.map((e) => e.id));
  if (mainExam && choiceDefs.has(mainExam.id)) {
    const d = choiceDefs.get(mainExam.id);
    mainExam.question_points = possibleMarks(d.questions, d.rules);
  }

  const rosterRes = await pool.query(
    "SELECT matric_number, full_name FROM course_roster WHERE course_id = $1 ORDER BY full_name",
    [course.id]
  );

  const relevantExamIds = [...caExams.map((e) => e.id), ...(mainExam ? [mainExam.id] : [])];
  let earnedByStudentExam = {};
  if (relevantExamIds.length) {
    const earnedRes = await pool.query(
      `SELECT st.matric_number, s.exam_id, coalesce(sum(a.score) FILTER (WHERE a.submitted), 0) AS earned
       FROM exam_sessions s
       JOIN students st ON st.id = s.student_id
       LEFT JOIN answers a ON a.session_id = s.id
       WHERE s.exam_id = ANY($1)
       GROUP BY st.matric_number, s.exam_id`,
      [relevantExamIds]
    );
    for (const row of earnedRes.rows) {
      earnedByStudentExam[`${row.matric_number}::${row.exam_id}`] = Number(row.earned);
    }
    // Best-N override for exams with "answer any N" sections.
    const choiceEarned = await pool.query(
      `SELECT st.matric_number, s.exam_id, s.id AS session_id
       FROM exam_sessions s JOIN students st ON st.id = s.student_id
       WHERE s.exam_id = ANY($1)`,
      [relevantExamIds.filter((id) => choiceDefs.has(id))]
    );
    if (choiceEarned.rowCount) {
      const bySession = await earnedBySession(choiceDefs, relevantExamIds);
      for (const row of choiceEarned.rows) {
        earnedByStudentExam[`${row.matric_number}::${row.exam_id}`] = bySession.get(row.session_id) ?? 0;
      }
    }
  }

  const weights = courseWeights(course);
  const caPossible = caExams.reduce((sum, e) => sum + Number(e.total_marks || 0), 0);
  const mainPossible = mainExam ? Number(mainExam.question_points) : 0;
  // Assignments (see lib/courseWeights.js): weight 0 means they are not part of the grade.
  const asgMarks = weights.assignment > 0
    ? await assignmentMarks(course.id, rosterRes.rows.map((r) => r.matric_number))
    : {};

  return rosterRes.rows.map((student) => {
    const caEarned = caExams.reduce(
      (sum, e) => sum + (earnedByStudentExam[`${student.matric_number}::${e.id}`] || 0),
      0
    );
    const mainEarned = mainExam
      ? earnedByStudentExam[`${student.matric_number}::${mainExam.id}`] || 0
      : 0;

    const quizPercent = caPossible > 0 ? (caEarned / caPossible) * weights.quiz : 0;
    const am = asgMarks[student.matric_number] || { earned: 0, possible: 0 };
    const assignmentPercent = am.possible > 0 ? (am.earned / am.possible) * weights.assignment : 0;
    // caPercent stays "all continuous assessment" (quizzes + assignments), so the
    // results sheet, transcript and approval screens keep working unchanged.
    const caPercent = quizPercent + assignmentPercent;
    const mainPercent = mainPossible > 0 ? (mainEarned / mainPossible) * weights.exam : 0;

    return {
      matricNumber: student.matric_number,
      fullName: student.full_name,
      caEarned,
      caPossible,
      caPercent,
      quizPercent,
      assignmentEarned: am.earned,
      assignmentPossible: am.possible,
      assignmentPercent,
      mainEarned,
      mainPossible,
      mainPercent,
      combined: caPercent + mainPercent,
    };
  });
}

// Raw-score counterpart of courseGradesSummary above — see that
// function's comment. `ca_score`/`main_score` are the plain numbers a
// coordinator (or HOD, via bulk upload) typed in, out of the course's
// own raw_ca_max_score/raw_main_max_score; a student with no entry yet
// earns 0, same "missed = 0, still drags the average" behavior as the
// exam path so the two modes read identically everywhere the combined
// figure is shown (CGPA, transcripts, approval-chain modals).
async function courseGradesSummaryRaw(course) {
  const rosterRes = await pool.query(
    "SELECT matric_number, full_name FROM course_roster WHERE course_id = $1 ORDER BY full_name",
    [course.id]
  );
  const entriesRes = await pool.query(
    "SELECT matric_number, ca_score, main_score, updated_at FROM course_result_entries WHERE course_id = $1",
    [course.id]
  );
  const entryByMatric = {};
  for (const row of entriesRes.rows) entryByMatric[row.matric_number] = row;

  const caWeight = Number(course.ca_weight_percent);
  const caMax = Number(course.raw_ca_max_score || 0);
  const mainMax = Number(course.raw_main_max_score || 0);

  return rosterRes.rows.map((student) => {
    const entry = entryByMatric[student.matric_number];
    const caEarned = entry?.ca_score != null ? Number(entry.ca_score) : 0;
    const mainEarned = entry?.main_score != null ? Number(entry.main_score) : 0;
    const caPercent = caMax > 0 ? (caEarned / caMax) * caWeight : 0;
    const mainPercent = mainMax > 0 ? (mainEarned / mainMax) * (100 - caWeight) : 0;

    return {
      matricNumber: student.matric_number,
      fullName: student.full_name,
      caEarned,
      caPossible: caMax,
      caPercent,
      quizPercent: caPercent,
      assignmentEarned: 0,
      assignmentPossible: 0,
      assignmentPercent: 0,
      mainEarned,
      mainPossible: mainMax,
      mainPercent,
      combined: caPercent + mainPercent,
      hasEntry: !!entry,
      enteredAt: entry?.updated_at || null,
    };
  });
}

// ---- Coordinator's compact results list + detail modal (progressive
// disclosure — see DECISIONS.md "hidden detail" design pattern) ----
// Compact row: name/matric/year only. Clicking it opens the narrow,
// single-course detail (CA/Exam/combined/grade), which is also where
// raw-score entry happens for a course in 'raw' mode.
gradingRouter.get("/staff/courses/:courseId/results-list", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const roster = await pool.query(
    `SELECT r.matric_number, r.full_name, r.level
     FROM course_roster r WHERE r.course_id = $1 ORDER BY r.full_name`,
    [course.id]
  );
  res.json({ course, students: roster.rows });
}));

gradingRouter.get("/staff/courses/:courseId/results-list/:matric", ah(async (req, res, next) => {
  if (req.params.matric === "template.csv") return next(); // the template download, handled further down
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const summary = await courseGradesSummary(course);
  const own = summary.find((s) => s.matricNumber === req.params.matric);
  if (!own) return res.status(404).json({ error: "Student not on this course's roster." });
  res.json({
    course: {
      id: course.id,
      code: course.code,
      title: course.title,
      resultEntryMode: course.result_entry_mode,
      caWeightPercent: Number(course.ca_weight_percent),
      weights: courseWeights(course),
      rawCaMaxScore: Number(course.raw_ca_max_score),
      rawMainMaxScore: Number(course.raw_main_max_score),
      editable: RAW_SCORE_EDITABLE_STATUSES.includes(course.result_status),
    },
    result: own,
  });
}));

// Raw-score entry — coordinator types two plain numbers per student
// ("CA score", "Exam score"); the platform applies the course's existing
// CA-weight formula to compute the combined score, same math the exam
// path uses. Saving here switches the course into 'raw' mode the first
// time it's used (a course doesn't have to be pre-configured for it).
// Editable/re-saveable any time before the course is submitted onward.
gradingRouter.put("/staff/courses/:courseId/results-list/:matric/raw-score", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  if (!RAW_SCORE_EDITABLE_STATUSES.includes(course.result_status)) {
    return res.status(400).json({ error: "This course has already been submitted onward — ask the HOD to return it before editing scores." });
  }
  const { caScore, mainScore } = req.body || {};
  const ca = caScore === "" || caScore == null ? null : Number(caScore);
  const main = mainScore === "" || mainScore == null ? null : Number(mainScore);
  if (ca != null && Number.isNaN(ca)) return res.status(400).json({ error: "caScore must be a number." });
  if (main != null && Number.isNaN(main)) return res.status(400).json({ error: "mainScore must be a number." });

  const rosterCheck = await pool.query(
    "SELECT 1 FROM course_roster WHERE course_id = $1 AND matric_number = $2",
    [course.id, req.params.matric]
  );
  if (rosterCheck.rowCount === 0) return res.status(404).json({ error: "Student not on this course's roster." });

  await pool.query("UPDATE courses SET result_entry_mode = 'raw' WHERE id = $1 AND result_entry_mode <> 'raw'", [course.id]);
  await pool.query(
    `INSERT INTO course_result_entries (course_id, matric_number, ca_score, main_score, entered_by, entered_at, updated_at)
     VALUES ($1, $2, $3, $4, $5, now(), now())
     ON CONFLICT (course_id, matric_number)
     DO UPDATE SET ca_score = $3, main_score = $4, entered_by = $5, updated_at = now()`,
    [course.id, req.params.matric, ca, main, req.staff.staffId]
  );
  const refreshedCourse = { ...course, result_entry_mode: "raw" };
  const summary = await courseGradesSummary(refreshedCourse);
  const own = summary.find((s) => s.matricNumber === req.params.matric);
  res.json({ result: own });
}));

// Template download — prefilled with the course's own roster so the
// coordinator (or HOD, for bulk upload) doesn't have to retype matric
// numbers by hand; ca_score/main_score columns are left blank to fill in
// offline and re-upload.
gradingRouter.get("/staff/courses/:courseId/results-list/template.csv", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const roster = await pool.query(
    "SELECT matric_number, full_name FROM course_roster WHERE course_id = $1 ORDER BY full_name",
    [course.id]
  );
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const header = "matric_number,full_name,ca_score,main_score\n";
  const lines = roster.rows.map((r) => [r.matric_number, r.full_name, "", ""].map(csvEscape).join(","));
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${course.code}-results-template.csv"`);
  res.send(header + lines.join("\n") + "\n");
}));

// Bulk upload (CSV/Excel — see lib/parseTable.js), coordinator's own
// course only. Expected columns: matric_number, ca_score, main_score.
// Rows for a matric not on this course's roster are skipped and
// reported back rather than failing the whole upload.
gradingRouter.post("/staff/courses/:courseId/results-list/bulk-upload", upload.single("file"), ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  if (!RAW_SCORE_EDITABLE_STATUSES.includes(course.result_status)) {
    return res.status(400).json({ error: "This course has already been submitted onward — ask the HOD to return it before uploading scores." });
  }
  if (!req.file) return res.status(400).json({ error: "Attach a CSV or Excel file as 'file'." });

  let rows;
  try {
    rows = parseTableFile(req.file.buffer, req.file.originalname);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  const rosterRes = await pool.query("SELECT matric_number FROM course_roster WHERE course_id = $1", [course.id]);
  const rosterMatrics = new Set(rosterRes.rows.map((r) => r.matric_number));

  let updated = 0;
  const skipped = [];
  for (const row of rows) {
    const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), v]));
    const matric = String(lower.matric_number || "").trim().toUpperCase();
    if (!matric) continue;
    if (!rosterMatrics.has(matric)) {
      skipped.push({ matric, reason: "Not on this course's roster." });
      continue;
    }
    const ca = lower.ca_score === "" || lower.ca_score == null ? null : Number(lower.ca_score);
    const main = lower.main_score === "" || lower.main_score == null ? null : Number(lower.main_score);
    if ((ca != null && Number.isNaN(ca)) || (main != null && Number.isNaN(main))) {
      skipped.push({ matric, reason: "ca_score/main_score must be numbers." });
      continue;
    }
    await pool.query(
      `INSERT INTO course_result_entries (course_id, matric_number, ca_score, main_score, entered_by, entered_at, updated_at)
       VALUES ($1, $2, $3, $4, $5, now(), now())
       ON CONFLICT (course_id, matric_number)
       DO UPDATE SET ca_score = $3, main_score = $4, entered_by = $5, updated_at = now()`,
      [course.id, matric, ca, main, req.staff.staffId]
    );
    updated++;
  }
  if (updated > 0) {
    await pool.query("UPDATE courses SET result_entry_mode = 'raw' WHERE id = $1 AND result_entry_mode <> 'raw'", [course.id]);
  }
  res.json({ updated, skipped });
}));

gradingRouter.get("/staff/courses/:courseId/grades", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const students = await courseGradesSummary(course);
  res.json({ course, caWeightPercent: Number(course.ca_weight_percent), weights: courseWeights(course), students });
}));

gradingRouter.get("/staff/courses/:courseId/grades/export.csv", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const students = await courseGradesSummary(course);
  const header = "Matric Number,Full Name,CA (%),Main Exam (%),Combined (%)\n";
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const round1 = (n) => Math.round(n * 10) / 10;
  const lines = students.map((s) =>
    [s.matricNumber, s.fullName, round1(s.caPercent), round1(s.mainPercent), round1(s.combined)]
      .map(csvEscape)
      .join(",")
  );
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${course.code}-combined-grades.csv"`);
  res.send(header + lines.join("\n") + "\n");
}));

gradingRouter.post("/staff/exam/:examId/finalize-grades", ah(async (req, res) => {
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });

  const ungraded = await pool.query(
    `SELECT count(*) FROM answers a JOIN exam_sessions s ON s.id = a.session_id
     WHERE s.exam_id = $1 AND a.submitted = true AND a.score IS NULL`,
    [exam.id]
  );
  if (Number(ungraded.rows[0].count) > 0) {
    return res.status(400).json({ error: `${ungraded.rows[0].count} submitted answer(s) are still ungraded.` });
  }

  const result = await pool.query("UPDATE exams SET grades_finalized_at = now() WHERE id = $1 RETURNING *", [exam.id]);
  res.json({ exam: result.rows[0] });
}));


// ---- Student scripts: full download (PDF / zip) and deletion ---------------
// A script = every question with the student's MCQ choice, typed essay and
// handwritten page photos, plus scores. Built on demand, nothing stored.
// Same visibility as marking: on a co-graded exam the coordinator gets every
// question, a co-lecturer only the questions they wrote.
async function scriptAccess(req, res) {
  await ensureScriptSchema();
  const exam = (await loadViewableExam(req.params.examId, req.staff)) || (await loadOwnedExam(req.params.examId, req.staff));
  if (!exam) {
    res.status(404).json({ error: "Exam not found" });
    return null;
  }
  if (exam.scripts_deleted_at) {
    res.status(410).json({ error: `The answer content for this exam was deleted on ${new Date(exam.scripts_deleted_at).toDateString()}. Scores are kept.` });
    return null;
  }
  const full = exam.grading_mode !== "co_graded" || (await getCourseRole(exam.course_id, req.staff)) === "coordinator";
  return { exam, full, onlyAuthoredBy: full ? null : req.staff.staffId };
}

const safeFile = (s) => String(s || "student").replace(/[^A-Za-z0-9._-]+/g, "_").slice(0, 60);

gradingRouter.get("/staff/exam/:examId/scripts/:sessionId/script.pdf", ah(async (req, res) => {
  const acc = await scriptAccess(req, res);
  if (!acc) return;
  const students = await collectScripts(acc.exam, { sessionId: req.params.sessionId, onlyAuthoredBy: acc.onlyAuthoredBy });
  if (!students.length) return res.status(404).json({ error: "No submitted script for this student." });
  const pdf = await buildScriptPdf(acc.exam, students[0]);
  res.setHeader("Content-Type", "application/pdf");
  res.setHeader("Content-Disposition", `attachment; filename="${safeFile(acc.exam.code)}_${safeFile(students[0].matric)}.pdf"`);
  res.send(pdf);
}));

gradingRouter.get("/staff/exam/:examId/scripts.zip", ah(async (req, res) => {
  const acc = await scriptAccess(req, res);
  if (!acc) return;
  const students = await collectScripts(acc.exam, { onlyAuthoredBy: acc.onlyAuthoredBy });
  if (!students.length) return res.status(404).json({ error: "No submitted scripts yet." });
  const totalPages = students.reduce((n, st) => n + st.questions.reduce((m, q) => m + q.pages.length, 0), 0);
  if (totalPages > 1500) return res.status(413).json({ error: `That is ${totalPages} handwritten pages, too many for one zip. Download students one at a time.` });
  const zip = new JSZip();
  const failed = [];
  const startedAt = Date.now();
  for (const st of students) {
    // One student's broken photo or missing file must not sink the whole zip.
    try {
      zip.file(`${safeFile(st.matric)}_${safeFile(st.name)}.pdf`, await buildScriptPdf(acc.exam, st));
    } catch (err) {
      console.error("scripts.zip: could not build the script for", st.matric, "-", err.message);
      failed.push(st.matric);
      zip.file(`${safeFile(st.matric)}_${safeFile(st.name)}_FAILED.txt`, `This script could not be built (${err.message}).\nDownload this student on their own with the PDF button on the Grading page, or try the zip again.\n`);
    }
  }
  const out = await zip.generateAsync({ type: "nodebuffer", compression: "STORE" });
  console.log(`scripts.zip: ${students.length - failed.length}/${students.length} scripts, ${totalPages} pages, ${Math.round((Date.now() - startedAt) / 1000)}s, ${Math.round(out.length / 1024)} KB`);
  // Only a download that covered every question of every student counts as the
  // archive copy that makes deleting the content allowed.
  if (acc.full && failed.length === 0) await pool.query("UPDATE exams SET scripts_downloaded_at = now() WHERE id = $1", [acc.exam.id]);
  res.setHeader("Access-Control-Expose-Headers", "X-Scripts-Failed");
  res.setHeader("X-Scripts-Failed", String(failed.length));
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${safeFile(acc.exam.code)}_scripts.zip"`);
  res.send(out);
}));

// Delete the answer content (typed text, MCQ choices, handwritten photos) for the
// whole exam. Only after grades are finalized and the full zip was downloaded.
gradingRouter.post("/staff/exam/:examId/scripts/delete", ah(async (req, res) => {
  await ensureScriptSchema();
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });
  if (exam.scripts_deleted_at) return res.status(409).json({ error: "Already deleted." });
  if (!exam.grades_finalized_at) return res.status(409).json({ error: "Finalize the grades first." });
  if (!exam.scripts_downloaded_at) return res.status(409).json({ error: "Download the scripts zip first, so you keep a copy." });
  if (String(req.body?.confirm || "").trim().toUpperCase() !== String(exam.code).toUpperCase()) {
    return res.status(400).json({ error: `Type the exam code ${exam.code} to confirm.` });
  }
  const photos = await deleteExamScripts(exam.id);
  await recordActivity({
    institutionId: req.staff.institutionId,
    actorStaffId: req.staff.staffId,
    actorRole: "grader",
    action: "exam.scripts_deleted",
    entityType: "exam",
    entityId: exam.id,
    before: { downloaded_at: exam.scripts_downloaded_at },
    after: { photos_removed: photos },
    reason: "Answer content deleted after download",
  });
  res.json({ ok: true, photosRemoved: photos });
}));
