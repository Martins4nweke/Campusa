// Grading: MCQs auto-score against the recorded correct option; essays
// get a Gemini-suggested score + confidence + feedback that a staff member
// must accept or override before it counts. Nothing here writes to
// `answers.score` (the authoritative column exports/totals read) without
// either the auto-MCQ rule or an explicit staff action — see the
// column comments in schema.sql.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { gradeEssay } from "../lib/gemini.js";
import { loadCoordinatedCourse, loadOwnedOrCoordinatedExam, loadGradableExam, getCourseRole } from "../lib/courseAccess.js";
import { computeInitials } from "../lib/initials.js";
import { assertStudentIdActive } from "../lib/studentStatus.js";
import { recordActivity } from "../lib/auditLog.js";

export const gradingRouter = Router();
gradingRouter.use(requireStaff);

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

// Auto-score every submitted MCQ answer in the exam against the option
// marked is_correct. Idempotent — safe to re-run after a late submission
// or a roster change, since it only ever sets score from the current
// selection, never leaves a stale value.
gradingRouter.post("/staff/exam/:examId/grade-mcq", ah(async (req, res) => {
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });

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
       AND a.submitted = true
     RETURNING a.id`,
    [exam.id, req.staff.staffId]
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
  const pending = await pool.query(
    `SELECT a.id AS answer_id, a.typed_text, q.prompt, q.rubric, q.points
     FROM answers a
     JOIN questions q ON q.id = a.question_id
     WHERE q.exam_id = $1 AND q.type = 'essay' AND a.submitted = true
       AND (q.created_by = $2 OR q.created_by IS NULL)
       AND a.score IS NULL AND a.ai_score IS NULL
     ORDER BY a.id`,
    [exam.id, req.staff.staffId]
  );

  let graded = 0;
  const errors = [];
  for (const row of pending.rows) {
    try {
      // Essay text may be typed OR handwritten-and-photographed; only the
      // typed path has text Gemini can grade today. A photo-only answer
      // is left for manual grading — flagged in the response, not silently skipped.
      if (!row.typed_text || !row.typed_text.trim()) {
        errors.push({ answerId: row.answer_id, error: "Photo-only answer — needs manual grading (AI text grading not available for handwritten pages)." });
        continue;
      }
      const { score, confidence, feedback } = await gradeEssay({
        questionPrompt: row.prompt,
        rubric: row.rubric,
        studentText: row.typed_text,
        maxPoints: Number(row.points),
      });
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
    `SELECT a.id, a.typed_text, a.selected_option_id, a.score, a.ai_score, a.ai_confidence, a.ai_feedback,
            a.graded_at, a.graded_by, q.prompt, q.points, q.rubric, q.created_by AS question_created_by,
            r.full_name, r.matric_number,
            (SELECT count(*) FROM answer_pages ap WHERE ap.answer_id = a.id) AS page_count
     FROM answers a
     JOIN questions q ON q.id = a.question_id
     JOIN exam_sessions s ON s.id = a.session_id
     JOIN students st ON st.id = s.student_id
     JOIN course_roster r ON r.course_id = $2 AND r.matric_number = st.matric_number
     WHERE q.exam_id = $1 AND q.type = $3 AND a.submitted = true
     ORDER BY r.full_name, q.position`,
    [exam.id, exam.course_id, type]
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

  return answers.map((a) => ({ ...a, author_initials: initialsById[a.question_created_by] || null }));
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

// Accept the AI suggestion as-is.
gradingRouter.post("/staff/answer/:answerId/accept-ai", ah(async (req, res) => {
  const info = await examAndQuestionForAnswer(req.params.answerId);
  if (!info || !(await loadOwnedExam(info.exam_id, req.staff))) {
    return res.status(404).json({ error: "Answer not found." });
  }
  if (!canGradeThisQuestion(info.question_created_by, req.staff)) {
    return res.status(403).json({ error: "You can only grade a question you added yourself." });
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
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = $1) AS max_score
     FROM course_roster r
     LEFT JOIN exam_sessions s ON s.exam_id = $1
       AND s.student_id = (SELECT id FROM students st WHERE st.matric_number = r.matric_number)
     LEFT JOIN answers a ON a.session_id = s.id
     WHERE r.course_id = $2
     GROUP BY r.matric_number, r.full_name, s.id, s.integrity_status, s.submitted_at
     ORDER BY r.full_name`,
    [examId, courseId]
  );
  return rows.rows;
}

gradingRouter.get("/staff/exam/:examId/grades", ah(async (req, res) => {
  const exam = await loadViewableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  res.json({ exam, summary: await gradesSummary(exam.id, exam.course_id) });
}));

gradingRouter.get("/staff/exam/:examId/grades/export.csv", ah(async (req, res) => {
  const exam = await loadViewableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const summary = await gradesSummary(exam.id, exam.course_id);
  const header = "matric_number,full_name,total_score,max_score,answered_count,ungraded_count,integrity_status,submitted_at\n";
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const lines = summary.map((r) =>
    [r.matric_number, r.full_name, r.total_score, r.max_score, r.answered_count, r.ungraded_count, r.integrity_status || "", r.submitted_at || ""]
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
  const examsRes = await pool.query(
    `SELECT e.id, e.kind, e.total_marks,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points
     FROM exams e WHERE e.course_id = $1`,
    [course.id]
  );
  const caExams = examsRes.rows.filter((e) => e.kind === "ca");
  const mainExam = examsRes.rows.find((e) => e.kind === "main") || null;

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
  }

  const caWeight = Number(course.ca_weight_percent);
  const caPossible = caExams.reduce((sum, e) => sum + Number(e.total_marks || 0), 0);
  const mainPossible = mainExam ? Number(mainExam.question_points) : 0;

  return rosterRes.rows.map((student) => {
    const caEarned = caExams.reduce(
      (sum, e) => sum + (earnedByStudentExam[`${student.matric_number}::${e.id}`] || 0),
      0
    );
    const mainEarned = mainExam
      ? earnedByStudentExam[`${student.matric_number}::${mainExam.id}`] || 0
      : 0;

    const caPercent = caPossible > 0 ? (caEarned / caPossible) * caWeight : 0;
    const mainPercent = mainPossible > 0 ? (mainEarned / mainPossible) * (100 - caWeight) : 0;

    return {
      matricNumber: student.matric_number,
      fullName: student.full_name,
      caEarned,
      caPossible,
      caPercent,
      mainEarned,
      mainPossible,
      mainPercent,
      combined: caPercent + mainPercent,
    };
  });
}

gradingRouter.get("/staff/courses/:courseId/grades", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const students = await courseGradesSummary(course);
  res.json({ course, caWeightPercent: Number(course.ca_weight_percent), students });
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
