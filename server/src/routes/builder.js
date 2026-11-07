// Question builder: exam creation + question authoring for lecturers
// (using the same staff accounts — see DECISIONS.md). Three ways to
// get questions onto an exam, matching the original brief: type them in
// manually, upload an already-prepared set (CSV or JSON), or generate
// draft questions from uploaded/pasted notes via the AI generator.
//
// An exam starts as a draft (is_published = false) so it has no content
// visible anywhere a student can reach until the lecturer explicitly
// publishes it — see /publish below and the is_published check added to
// session.js's /join and /start.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { notifyExamPublished } from "../lib/push.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureScriptSchema } from "../lib/examScripts.js";
import { ensureExamModeSchema } from "../lib/examModes.js";
import { generateQuestionsFromNotes } from "../lib/gemini.js";
import { withUsage } from "../lib/usage.js";
import { cleanLevel, parseMix, ensureBloomColumns } from "../lib/bloom.js";
import { ensureChoiceColumns, cleanSectionRules, sectionKey } from "../lib/choice.js";
import { autoApplySections, prepareSectionsForPublish } from "../lib/sectionAuto.js";
import { extractNotesText } from "../lib/extractNotesText.js";
import { loadOwnedOrCoordinatedExam, loadCourseForContentCreation, loadExamForQuestionAuthoring, loadPublishableExam, getCourseRole } from "../lib/courseAccess.js";
import { computeInitials } from "../lib/initials.js";
import { parseTableFile } from "../lib/parseTable.js";
import { recordActivity } from "../lib/auditLog.js";

export const builderRouter = Router();
builderRouter.use(requireStaff);

// 25 MB: lecture slides with pictures routinely exceed the old 5 MB cap.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });

// Everything in this file changes exam content, grading, or publish
// state. Per co-teaching (see DECISIONS.md), that's now "coordinator OR
// the exam's own creator" rather than coordinator-only — a plain
// invigilator hitting any of these routes still gets the same 404 as
// someone with no access at all, not a 403 that would confirm the exam
// exists; so does a co_lecturer poking at another lecturer's exam.
async function loadOwnedExam(examId, staff) {
  return loadOwnedOrCoordinatedExam(examId, staff);
}

// Question authoring/viewing on the builder (see DECISIONS.md
// "Co-teaching: co-grading"). A co_graded exam opens this to any
// co_lecturer on the course, not just the exam's own creator — several
// lecturers add their own questions into the same shared exam. A sole
// exam is unchanged: coordinator-or-creator, same as loadOwnedExam above.
async function loadQuestionExam(examId, staff) {
  return loadExamForQuestionAuthoring(examId, staff);
}

// Editing/deleting one specific question, once the exam itself is
// reachable: the coordinator may always override (unchanged), and so may
// the exam's own creator (sole exams only ever have one author anyway).
// On a co_graded exam, a non-coordinator contributor may only touch the
// questions they personally added — not inferred from anything the user
// stated explicitly, but the same "add broadly, edit/delete only your
// own" shape already used for modules/lectures, applied here so one
// co-lecturer can't silently rewrite another's question.
// Question content (add/edit/delete/import) is only editable before the
// exam is published — once students can join, its questions are locked;
// unpublish first to make changes. Doesn't apply to viewing (GET), to
// publish/unpublish themselves, or to exam settings/grading-mode (not
// asked to be locked).
function assertEditableExam(exam, res) {
  if (exam.is_published) {
    res.status(400).json({ error: "This exam is already published — unpublish it first to edit its questions." });
    return false;
  }
  return true;
}

async function canEditQuestion(exam, question, staff) {
  if (exam.created_by === staff.staffId) return true;
  if (question.created_by === staff.staffId) return true;
  const role = await getCourseRole(exam.course_id, staff);
  return role === "coordinator";
}

// ---- Exams -----------------------------------------------------------

builderRouter.post("/staff/exams", ah(async (req, res) => {
  const { code, title, subject, durationMinutes, maxStudents, startsAt, endsAt, submitWarningSeconds, proctoringLevel, courseId, moduleId, kind, totalMarks, defaultAvailabilityHours, instructions, sectionRules } = req.body;
  if (!code || !title || !durationMinutes) {
    return res.status(400).json({ error: "code, title, and durationMinutes are required." });
  }
  if (!courseId) {
    return res.status(400).json({ error: "courseId is required — every exam belongs to a course (see Courses)." });
  }
  // Creating an exam under a course is open to a coordinator or a
  // co_lecturer (see DECISIONS.md "Co-teaching") — a plain invigilator
  // still can't. The "exactly one main exam per course" rule below
  // applies regardless of who's creating it.
  const course = await loadCourseForContentCreation(courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const resolvedKind = kind === "ca" ? "ca" : "main";

  // Start/end date-times (stored as UTC instants; the browser converts
  // from and to the user's own time zone). Both optional: blank keeps the
  // old defaults (opens now, closes in 7 days).
  let startsAtIso = null, endsAtIso = null;
  for (const [label, raw] of [["startsAt", startsAt], ["endsAt", endsAt]]) {
    if (raw === undefined || raw === null || raw === "") continue;
    const d = new Date(raw);
    if (Number.isNaN(d.getTime())) return res.status(400).json({ error: `${label} is not a valid date and time.` });
    if (label === "startsAt") startsAtIso = d.toISOString(); else endsAtIso = d.toISOString();
  }
  if (startsAtIso && endsAtIso) {
    const windowMin = (new Date(endsAtIso) - new Date(startsAtIso)) / 60000;
    if (windowMin <= 0) return res.status(400).json({ error: "The end must be after the start." });
    if (windowMin < Number(durationMinutes)) {
      return res.status(400).json({ error: `The window (${Math.round(windowMin)} min) is shorter than the exam duration (${durationMinutes} min).` });
    }
  }

  // A CA's total mark is set explicitly by the coordinator, independent
  // of how its question points happen to sum (see DECISIONS.md
  // "Continuous assessment") — required for pooling to work at all.
  let resolvedTotalMarks = null;
  if (resolvedKind === "ca") {
    const n = Number(totalMarks);
    if (!Number.isFinite(n) || n <= 0) {
      return res.status(400).json({ error: "totalMarks must be a positive number for a Continuous Assessment exam." });
    }
    resolvedTotalMarks = n;
  }

  // Exactly one 'main' exam per course — enforced here in application
  // code, not a DB constraint (see schema.sql comment on exams.kind).
  if (resolvedKind === "main") {
    const existingMain = await pool.query(
      "SELECT count(*) FROM exams WHERE course_id = $1 AND kind = 'main'",
      [course.id]
    );
    if (Number(existingMain.rows[0].count) > 0) {
      return res.status(400).json({ error: "This course already has a main exam — a course allows exactly one." });
    }
  }

  let resolvedModuleId = null;
  if (moduleId) {
    const moduleRes = await pool.query("SELECT id FROM modules WHERE id = $1 AND course_id = $2", [moduleId, course.id]);
    if (moduleRes.rowCount === 0) return res.status(404).json({ error: "Module not found on that course." });
    resolvedModuleId = moduleRes.rows[0].id;
  }

  let resolvedAvailabilityHours = null;
  if (defaultAvailabilityHours !== undefined && defaultAvailabilityHours !== null && defaultAvailabilityHours !== "") {
    const n = Number(defaultAvailabilityHours);
    if (!Number.isFinite(n) || n <= 0) {
      return res.status(400).json({ error: "defaultAvailabilityHours must be a positive number of hours, or left blank." });
    }
    resolvedAvailabilityHours = n;
  }

  let cleanRules = null;
  try { cleanRules = cleanSectionRules(sectionRules) ?? null; } catch (err) { return res.status(err.status || 400).json({ error: err.message }); }
  await ensureChoiceColumns();

  try {
    const result = await pool.query(
      `INSERT INTO exams
         (institution_id, code, title, subject, duration_minutes, proctoring_level,
          submit_warning_seconds, max_students, starts_at, ends_at, is_published, created_by,
          course_id, module_id, kind, total_marks, default_availability_hours,
          instructions, section_rules)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,
               coalesce($9, now()), coalesce($10, now() + interval '7 days'),
               false, $11, $12, $13, $14, $15, $16, $17, $18)
       RETURNING *`,
      [
        req.staff.institutionId,
        code.trim().toUpperCase(),
        title.trim(),
        subject || null,
        durationMinutes,
        proctoringLevel || "standard",
        submitWarningSeconds || 300,
        maxStudents || 150,
        startsAtIso,
        endsAtIso,
        req.staff.staffId,
        course.id,
        resolvedModuleId,
        resolvedKind,
        resolvedTotalMarks,
        resolvedAvailabilityHours,
        instructions && String(instructions).trim() ? String(instructions).trim() : null,
        cleanRules ? JSON.stringify(cleanRules) : null,
      ]
    );
    res.status(201).json({ exam: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `Exam code "${code}" is already in use.` });
    throw err;
  }
}));

builderRouter.patch("/staff/exams/:examId", ah(async (req, res) => {
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });

  // Which "answer any N" section each question belongs to. Allowed even after the exam is published and
  // sat, because it only changes how marks are counted, never the questions or the students' answers.
  // Locked once grades are finalized. Body: { questionSections: [{ questionId, section }] } ("" clears it).
  if (req.body?.questionSections !== undefined) {
    if (exam.grades_finalized_at) {
      return res.status(409).json({ error: "Grades for this exam are finalized, so sections can no longer be changed." });
    }
    const list = Array.isArray(req.body.questionSections) ? req.body.questionSections : [];
    if (list.length === 0 || list.length > 500) return res.status(400).json({ error: "Give a list of { questionId, section }." });
    await ensureChoiceColumns();
    const wanted = list.map((x) => ({ id: String(x?.questionId || ""), section: String(x?.section ?? "").trim().slice(0, 60) || null }));
    const found = await pool.query(
      "SELECT id, section FROM questions WHERE exam_id = $1 AND id::text = ANY($2::text[])",
      [exam.id, wanted.map((w) => w.id)]
    );
    const before = new Map(found.rows.map((r) => [String(r.id), r.section]));
    if (wanted.some((w) => !before.has(w.id))) return res.status(400).json({ error: "One of those questions is not on this exam." });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      for (const w of wanted) await client.query("UPDATE questions SET section = $1 WHERE id = $2 AND exam_id = $3", [w.section, w.id, exam.id]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK").catch(() => {});
      throw err;
    } finally {
      client.release();
    }
    const ruleRow = await pool.query("SELECT section_rules FROM exams WHERE id = $1", [exam.id]);
    const rules = Array.isArray(ruleRow.rows[0]?.section_rules) ? ruleRow.rows[0].section_rules : [];
    const ruleNames = new Set(rules.map((r) => sectionKey(r.section)));
    const unmatched = rules.length
      ? [...new Set(wanted.map((w) => w.section).filter((s) => s && !ruleNames.has(sectionKey(s))))]
      : [];
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "lecturer",
      action: "exam.question_sections_set",
      entityType: "exam",
      entityId: exam.id,
      before: { sections: Object.fromEntries(wanted.map((w) => [w.id, before.get(w.id) ?? null])) },
      after: { sections: Object.fromEntries(wanted.map((w) => [w.id, w.section])) },
    });
    return res.json({ ok: true, updated: wanted.length, unmatched, rulesSet: rules.length > 0 });
  }

  const fields = { ...req.body };
  // appeal_window_days feeds directly into the retention purge job's
  // countdown (grades_finalized_at + appeal_window_days +
  // institution.snapshot_retention_days — see jobs/purgeRetention.js), so
  // it gets its own bounds check rather than accepting anything numeric
  // the way duration/cap do — a garbage value here would silently wreck
  // when proctoring media becomes eligible for deletion.
  if (fields.appealWindowDays !== undefined) {
    const n = Number(fields.appealWindowDays);
    if (!Number.isInteger(n) || n < 0 || n > 365) {
      return res.status(400).json({ error: "appealWindowDays must be a whole number of days, 0-365." });
    }
  }
  // Start/end date-times: validate, normalise to UTC, keep end after start.
  for (const k of ["startsAt", "endsAt"]) {
    if (fields[k] === null || fields[k] === "") { delete fields[k]; continue; } // columns are NOT NULL; blank = leave unchanged
    if (fields[k] !== undefined) {
      const d = new Date(fields[k]);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: `${k} is not a valid date and time.` });
      fields[k] = d.toISOString();
    }
  }
  if (fields.startsAt !== undefined || fields.endsAt !== undefined) {
    const effStart = new Date(fields.startsAt ?? exam.starts_at);
    const effEnd = new Date(fields.endsAt ?? exam.ends_at);
    const windowMin = (effEnd - effStart) / 60000;
    if (windowMin <= 0) return res.status(400).json({ error: "The end must be after the start." });
    const dur = Number(fields.durationMinutes ?? exam.duration_minutes);
    if (windowMin < dur) return res.status(400).json({ error: `The window (${Math.round(windowMin)} min) is shorter than the exam duration (${dur} min).` });
  }
  // "Open for (hrs)": blank = no limit, otherwise a positive number of hours.
  if (fields.defaultAvailabilityHours !== undefined) {
    if (fields.defaultAvailabilityHours === null || fields.defaultAvailabilityHours === "") {
      fields.defaultAvailabilityHours = null;
    } else {
      const n = Number(fields.defaultAvailabilityHours);
      if (!Number.isFinite(n) || n <= 0) return res.status(400).json({ error: "Open for must be a positive number of hours, or blank." });
      fields.defaultAvailabilityHours = n;
    }
  }
  // Instructions (free text) and "answer any N" section rules. Editable until
  // the exam is published, like the questions themselves.
  if (fields.instructions !== undefined) {
    const t = fields.instructions === null ? "" : String(fields.instructions).trim();
    fields.instructions = t || null;
  }
  let ruleSet = undefined;
  if (fields.sectionRules !== undefined) {
    try { ruleSet = cleanSectionRules(fields.sectionRules); } catch (err) { return res.status(err.status || 400).json({ error: err.message }); }
    delete fields.sectionRules;
  }
  if (fields.instructions !== undefined || ruleSet !== undefined) await ensureChoiceColumns();

  const allowed = ["title", "subject", "instructions", "duration_minutes", "proctoring_level", "submit_warning_seconds", "max_students", "starts_at", "ends_at", "default_availability_hours", "appeal_window_days"];
  const sets = [];
  const values = [];
  let i = 1;
  for (const key of allowed) {
    const camel = key.replace(/_([a-z])/g, (_, c) => c.toUpperCase());
    if (fields[camel] !== undefined) {
      sets.push(`${key} = $${i++}`);
      values.push(fields[camel]);
    }
  }

  if (ruleSet !== undefined) {
    sets.push(`section_rules = $${i++}::jsonb`);
    values.push(ruleSet ? JSON.stringify(ruleSet) : null);
  }

  // Changing "Open for" on an exam that is ALREADY published restarts its
  // clock: it now closes `hours` from this moment (blank = no auto-close). On
  // an unpublished exam it only sets the default for the next publish. Students
  // already inside an exam keep their own deadline either way.
  if (fields.defaultAvailabilityHours !== undefined) {
    const until = fields.defaultAvailabilityHours === null ? null : new Date(Date.now() + fields.defaultAvailabilityHours * 3600 * 1000).toISOString();
    sets.push(`available_until = CASE WHEN is_published THEN $${i++}::timestamptz ELSE available_until END`);
    values.push(until);
  }

  // Sole/co-graded (see DECISIONS.md "Co-teaching: co-grading") — the
  // creator's choice, changeable any time up until the first answer is
  // actually graded, then locked, so a mid-grading switch can't suddenly
  // change who's allowed to see/edit scores that already exist.
  if (fields.gradingMode !== undefined) {
    if (!["sole", "co_graded"].includes(fields.gradingMode)) {
      return res.status(400).json({ error: "gradingMode must be 'sole' or 'co_graded'." });
    }
    const graded = await pool.query(
      `SELECT EXISTS (
         SELECT 1 FROM answers a JOIN questions q ON q.id = a.question_id
         WHERE q.exam_id = $1 AND a.graded_at IS NOT NULL
       ) AS any_graded`,
      [exam.id]
    );
    if (graded.rows[0].any_graded) {
      return res.status(400).json({ error: "Grading has already started on this exam — the sole/co-grade setting is locked." });
    }
    sets.push(`grading_mode = $${i++}`);
    values.push(fields.gradingMode);
  }

  // Voice evidence mode (see DECISIONS.md "Proctoring: gaze + voice
  // monitoring") — deliberately no lock, unlike gradingMode above: the
  // user asked to switch this mid-exam, and it only affects what
  // happens to detections from here on, never past ones.
  if (fields.voiceEvidenceMode !== undefined) {
    if (!["alert_only", "record_clip"].includes(fields.voiceEvidenceMode)) {
      return res.status(400).json({ error: "voiceEvidenceMode must be 'alert_only' or 'record_clip'." });
    }
    sets.push(`voice_evidence_mode = $${i++}`);
    values.push(fields.voiceEvidenceMode);
  }

  // Gaze-lockout relaxation (see DECISIONS.md "Pen-and-paper false
  // positives") — same no-lock, switch-anytime shape as voiceEvidenceMode
  // just above, and for the same reason: it only changes how detections
  // from this point on are handled, so there's no "already happened"
  // state a mid-exam switch could corrupt.
  if (fields.gazeLockoutRelaxed !== undefined) {
    if (typeof fields.gazeLockoutRelaxed !== "boolean") {
      return res.status(400).json({ error: "gazeLockoutRelaxed must be true or false." });
    }
    sets.push(`gaze_lockout_relaxed = $${i++}`);
    values.push(fields.gazeLockoutRelaxed);
  }

  // Scratch (pen-and-paper) allowed? Lecturer decides per exam; the student
  // then toggles Scratch/Standard themselves (see lib/examModes.js).
  if (fields.scratchAllowed !== undefined) {
    if (typeof fields.scratchAllowed !== "boolean") {
      return res.status(400).json({ error: "scratchAllowed must be true or false." });
    }
    await ensureExamModeSchema();
    sets.push(`scratch_allowed = $${i++}`);
    values.push(fields.scratchAllowed);
  }

  // Minutes students get AFTER submitting to photograph their pen-and-paper
  // pages (0 = no extra window; photos only while the exam is running).
  if (fields.scratchScanMinutes !== undefined) {
    const n = Number(fields.scratchScanMinutes);
    if (!Number.isInteger(n) || n < 0 || n > 30) {
      return res.status(400).json({ error: "scratchScanMinutes must be a whole number from 0 to 30." });
    }
    await ensureExamModeSchema();
    sets.push(`scratch_scan_minutes = $${i++}`);
    values.push(n);
  }

  // Auto-delete answer content N days after the appeal window (only once the
  // scripts zip has been downloaded). null = never.
  if (fields.scriptsPurgeDays !== undefined) {
    const raw = fields.scriptsPurgeDays;
    const n = raw === null || raw === "" ? null : Number(raw);
    if (n !== null && (!Number.isInteger(n) || n < 0 || n > 730)) {
      return res.status(400).json({ error: "scriptsPurgeDays must be empty (never) or a whole number of days up to 730." });
    }
    await ensureScriptSchema();
    sets.push(`scripts_purge_days = $${i++}`);
    values.push(n);
  }

  if (sets.length === 0) return res.status(400).json({ error: "No editable fields given." });
  values.push(exam.id);
  const result = await pool.query(`UPDATE exams SET ${sets.join(", ")} WHERE id = $${i} RETURNING *`, values);
  // New "answer any N" rules: fill any empty Section boxes from the questions' "[Section A, ...]" labels at once (2026-11-07).
  if (ruleSet) {
    try { await autoApplySections(exam.id); } catch (err) { console.error("auto sections skipped:", err.message); }
  }
  res.json({ exam: result.rows[0] });
}));

// Deleting an exam entirely (see DECISIONS.md "Exam builder: exam list
// edit/delete") — coordinator-or-creator, same tier as editing its
// settings above (not the mode-aware grading tier; deleting the exam
// record itself isn't a "grading" action). Refuses once any student has
// ever joined it (exam_sessions), regardless of published state, since
// the DB's ON DELETE CASCADE would silently take every session/answer/
// proctor-event with it — real submitted work, not just draft content.
// Unpublishing doesn't undo an exam_session that already exists, so
// this check catches "was published, now isn't, but students already
// started it" too, not just the currently-published case.
builderRouter.delete("/staff/exams/:examId", ah(async (req, res) => {
  const exam = await loadOwnedExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const joined = await pool.query("SELECT count(*) FROM exam_sessions WHERE exam_id = $1", [exam.id]);
  if (Number(joined.rows[0].count) > 0) {
    return res.status(400).json({ error: "This exam already has student session(s) on it and can't be deleted, since that would erase their submitted work. Unpublish it if you just want it hidden from students." });
  }
  await pool.query("DELETE FROM exams WHERE id = $1", [exam.id]);
  res.json({ ok: true });
}));

// Publishing stamps `available_until` (see schema.sql's comment on the
// exams table) — `availableHours` in the body overrides the exam's own
// default_availability_hours for this one publish; omitted, it falls
// back to that stored default; both absent means "no auto-expiry," same
// as every exam's behavior before this column existed. A background
// sweep (see index.js) flips is_published back to false once
// available_until passes, without the coordinator touching anything —
// see DECISIONS.md "Student portal".
builderRouter.post("/staff/exams/:examId/publish", ah(async (req, res) => {
  const exam = await loadPublishableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const qCount = await pool.query("SELECT count(*) FROM questions WHERE exam_id = $1", [exam.id]);
  if (Number(qCount.rows[0].count) === 0) {
    return res.status(400).json({ error: "Add at least one question before publishing." });
  }

  // An exam that says "answer any N" must have working rules, or its total would count every question.
  try {
    const guard = await prepareSectionsForPublish(exam.id);
    if (guard.error) return res.status(400).json({ error: guard.error });
  } catch (err) {
    console.error("section check skipped:", err.message);
  }

  let hours = exam.default_availability_hours;
  if (req.body?.availableHours !== undefined && req.body?.availableHours !== null && req.body?.availableHours !== "") {
    const n = Number(req.body.availableHours);
    if (!Number.isFinite(n) || n <= 0) {
      return res.status(400).json({ error: "availableHours must be a positive number, or omitted." });
    }
    hours = n;
  }

  const result = await pool.query(
    `UPDATE exams SET is_published = true,
       available_until = CASE WHEN $2::numeric IS NOT NULL THEN now() + ($2 || ' hours')::interval ELSE NULL END
     WHERE id = $1 RETURNING *`,
    [exam.id, hours ?? null]
  );
  res.json({ exam: result.rows[0] });
  notifyExamPublished(result.rows[0]);
}));

builderRouter.post("/staff/exams/:examId/unpublish", ah(async (req, res) => {
  const exam = await loadPublishableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const result = await pool.query("UPDATE exams SET is_published = false, available_until = NULL WHERE id = $1 RETURNING *", [exam.id]);
  res.json({ exam: result.rows[0] });
}));

// ---- Questions ---------------------------------------------------------

// Question visibility on a co_graded exam (see DECISIONS.md "Co-teaching:
// co-grading"): the coordinator sees every question (tagged with its
// author's initials); anyone else — including the exam's own original
// creator, who is just one contributor like any other once an exam is
// co_graded — sees only the ones they personally added. A sole exam is
// unchanged: there's only ever one author, so nothing to split.
builderRouter.get("/staff/exams/:examId/questions", ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  await ensureChoiceColumns();
  let questions = (await pool.query("SELECT * FROM questions WHERE exam_id = $1 ORDER BY (type <> 'mcq'), position", [exam.id])).rows;

  let initialsById = {};
  if (exam.grading_mode === "co_graded") {
    const role = await getCourseRole(exam.course_id, req.staff);
    if (role === "coordinator") {
      const authorIds = [...new Set(questions.map((q) => q.created_by).filter(Boolean))];
      if (authorIds.length) {
        const names = await pool.query("SELECT id, full_name FROM staff WHERE id = ANY($1)", [authorIds]);
        initialsById = computeInitials(names.rows);
      }
    } else {
      questions = questions.filter((q) => q.created_by === req.staff.staffId || q.created_by == null);
    }
  }

  const questionIds = questions.map((q) => q.id);
  const options = questionIds.length
    ? await pool.query(`SELECT * FROM mcq_options WHERE question_id = ANY($1) ORDER BY position`, [questionIds])
    : { rows: [] };
  const byQuestion = {};
  for (const o of options.rows) (byQuestion[o.question_id] ||= []).push(o);
  res.json({
    exam,
    questions: questions.map((q) => ({
      ...q,
      options: byQuestion[q.id] || [],
      author_initials: initialsById[q.created_by] || null,
    })),
  });
}));

function validateQuestionShape(q) {
  if (!q || !["mcq", "essay"].includes(q.type)) return "type must be 'mcq' or 'essay'";
  if (!q.prompt || !String(q.prompt).trim()) return "prompt is required";
  if (q.type === "mcq") {
    const opts = q.options || [];
    if (opts.length < 2) return "an MCQ needs at least 2 options";
    if (!opts.some((o) => o.correct)) return "an MCQ needs exactly one correct option";
    if (opts.filter((o) => o.correct).length > 1) return "an MCQ can only have one correct option";
  }
  return null;
}

// Appends one or more questions to the end of the exam. Used by all
// three authoring paths — manual entry, reviewed-and-saved AI drafts,
// and (indirectly) CSV import below — so position numbering and
// validation only live in one place.
export async function appendQuestions(examId, questions, createdBy = null) {
  // Validate everything first, so a bad row adds nothing.
  for (const q of questions) {
    const problem = validateQuestionShape(q);
    if (problem) {
      const err = new Error(`Question "${(q.prompt || "").slice(0, 40)}...": ${problem}`);
      err.status = 400;
      throw err;
    }
  }
  // One transaction, serialized per exam (2026-09-29): two imports at
  // once (e.g. a double-clicked "Import CSV") used to read the same last
  // position and collide on UNIQUE (exam_id, position), leaving a
  // half-imported set. Now the second waits for the first, and any
  // failure rolls the whole batch back.
  await ensureBloomColumns();
  await ensureChoiceColumns();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`questions:${examId}`]);
    const posRes = await client.query("SELECT coalesce(max(position), 0) AS max FROM questions WHERE exam_id = $1", [examId]);
    let pos = Number(posRes.rows[0].max);
    const saved = [];
    for (const q of questions) {
      pos += 1;
      const qRes = await client.query(
        `INSERT INTO questions (exam_id, position, type, prompt, points, source, rubric, max_words, created_by, bloom_level, section)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) RETURNING *`,
        [examId, pos, q.type, q.prompt.trim(), q.points || (q.type === "essay" ? 10 : 2), q.source || "manual", q.rubric || null, q.maxWords || null, createdBy, cleanLevel(q.bloomLevel ?? q.bloom_level), q.section && String(q.section).trim() ? String(q.section).trim() : null]
      );
      const question = qRes.rows[0];
      const options = [];
      if (q.type === "mcq") {
        let opos = 1;
        for (const o of q.options) {
          const oRes = await client.query(
            `INSERT INTO mcq_options (question_id, position, label, is_correct) VALUES ($1,$2,$3,$4) RETURNING *`,
            [question.id, opos++, String(o.label).trim(), !!o.correct]
          );
          options.push(oRes.rows[0]);
        }
      }
      saved.push({ ...question, options });
    }
    await client.query("COMMIT");
    // Pick the section of each question from its "[Section A, ...]" label and the "answer any N" rules
    // from the instructions, so a new exam does not need them set by hand. Never blocks the import.
    try { await autoApplySections(examId); } catch (err) { console.error("auto sections skipped:", err.message); }
    return saved;
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Manual entry — one question or { questions: [...] } for a small batch.
builderRouter.post("/staff/exams/:examId/questions", ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  if (!assertEditableExam(exam, res)) return;
  const questions = Array.isArray(req.body.questions) ? req.body.questions : [req.body];
  const saved = await appendQuestions(exam.id, questions, req.staff.staffId);
  res.status(201).json({ questions: saved });
}));

builderRouter.put("/staff/exams/:examId/questions/:questionId", ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  await ensureBloomColumns();
  await ensureChoiceColumns();
  const existing = await pool.query("SELECT * FROM questions WHERE id = $1 AND exam_id = $2", [req.params.questionId, exam.id]);
  if (existing.rowCount === 0) return res.status(404).json({ error: "Question not found." });
  if (!(await canEditQuestion(exam, existing.rows[0], req.staff))) {
    return res.status(403).json({ error: "You can only edit a question you added yourself (or, as coordinator, anyone's)." });
  }
  if (!assertEditableExam(exam, res)) return;

  const q = req.body;
  const problem = validateQuestionShape({ ...existing.rows[0], ...q, type: q.type || existing.rows[0].type });
  if (problem) return res.status(400).json({ error: problem });

  const updated = await pool.query(
    `UPDATE questions SET prompt = $1, points = $2, rubric = $3, max_words = $4, bloom_level = $5, section = $6 WHERE id = $7 RETURNING *`,
    [q.prompt?.trim() ?? existing.rows[0].prompt, q.points ?? existing.rows[0].points, q.rubric ?? existing.rows[0].rubric, q.maxWords ?? existing.rows[0].max_words,
     q.bloomLevel === undefined ? existing.rows[0].bloom_level : cleanLevel(q.bloomLevel),
     q.section === undefined ? existing.rows[0].section : (String(q.section ?? "").trim() || null), existing.rows[0].id]
  );

  let options = [];
  if (existing.rows[0].type === "mcq" && Array.isArray(q.options)) {
    await pool.query("DELETE FROM mcq_options WHERE question_id = $1", [existing.rows[0].id]);
    let opos = 1;
    for (const o of q.options) {
      const oRes = await pool.query(
        `INSERT INTO mcq_options (question_id, position, label, is_correct) VALUES ($1,$2,$3,$4) RETURNING *`,
        [existing.rows[0].id, opos++, String(o.label).trim(), !!o.correct]
      );
      options.push(oRes.rows[0]);
    }
  } else if (existing.rows[0].type === "mcq") {
    const oRes = await pool.query("SELECT * FROM mcq_options WHERE question_id = $1 ORDER BY position", [existing.rows[0].id]);
    options = oRes.rows;
  }

  res.json({ question: { ...updated.rows[0], options } });
}));

builderRouter.delete("/staff/exams/:examId/questions/:questionId", ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const existing = await pool.query("SELECT * FROM questions WHERE id = $1 AND exam_id = $2", [req.params.questionId, exam.id]);
  if (existing.rowCount === 0) return res.status(404).json({ error: "Question not found." });
  if (!(await canEditQuestion(exam, existing.rows[0], req.staff))) {
    return res.status(403).json({ error: "You can only delete a question you added yourself (or, as coordinator, anyone's)." });
  }
  if (!assertEditableExam(exam, res)) return;
  const result = await pool.query("DELETE FROM questions WHERE id = $1 AND exam_id = $2", [req.params.questionId, exam.id]);
  if (result.rowCount === 0) return res.status(404).json({ error: "Question not found." });
  res.json({ ok: true });
}));

// Upload an already-prepared question set as JSON: { questions: [...] },
// same shape the manual endpoint and the AI-generate review step use.
builderRouter.post("/staff/exams/:examId/questions/import-json", ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  if (!assertEditableExam(exam, res)) return;
  const questions = Array.isArray(req.body.questions) ? req.body.questions : null;
  if (!questions || questions.length === 0) return res.status(400).json({ error: "Provide { questions: [...] }." });
  // Optional exam-level extras in the same call: { instructions, sectionRules }.
  let ruleSet;
  try { ruleSet = cleanSectionRules(req.body.sectionRules); } catch (err) { return res.status(err.status || 400).json({ error: err.message }); }
  if (req.body.instructions !== undefined || ruleSet !== undefined) {
    await ensureChoiceColumns();
    if (req.body.instructions !== undefined) {
      const t = String(req.body.instructions ?? "").trim();
      await pool.query("UPDATE exams SET instructions = $1 WHERE id = $2", [t || null, exam.id]);
    }
    if (ruleSet !== undefined) {
      await pool.query("UPDATE exams SET section_rules = $1::jsonb WHERE id = $2", [ruleSet ? JSON.stringify(ruleSet) : null, exam.id]);
    }
  }
  const saved = await appendQuestions(exam.id, questions.map((q) => ({ ...q, source: q.source || "imported" })), req.staff.staffId);
  res.status(201).json({ questions: saved });
}));

// Upload a CSV question set. Columns (header row required):
// type,prompt,points,rubric,option_1,option_1_correct,option_2,option_2_correct,option_3,option_3_correct,option_4,option_4_correct
// Essay rows only need type,prompt,points,rubric — leave option columns blank.
builderRouter.post("/staff/exams/:examId/questions/import-csv", upload.single("file"), ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  if (!assertEditableExam(exam, res)) return;
  if (!req.file) return res.status(400).json({ error: "Attach a CSV file as 'file'." });

  let rows;
  try {
    rows = parseTableFile(req.file.buffer, req.file.originalname);
  } catch (err) {
    return res.status(err.status || 400).json({ error: `Could not parse file: ${err.message}` });
  }

  const questions = rows.map((row) => {
    const type = (row.type || "").toLowerCase() === "essay" ? "essay" : "mcq";
    const q = {
      type,
      prompt: row.prompt || "",
      points: Number(row.points) || (type === "essay" ? 10 : 2),
      rubric: row.rubric || null,
      section: row.section || null,
      source: "imported",
    };
    if (type === "mcq") {
      q.options = [1, 2, 3, 4]
        .map((n) => ({
          label: row[`option_${n}`],
          correct: String(row[`option_${n}_correct`]).trim().toLowerCase() === "true",
        }))
        .filter((o) => o.label && o.label.trim());
    }
    return q;
  });

  const saved = await appendQuestions(exam.id, questions, req.staff.staffId);
  res.status(201).json({ questions: saved });
}));

// ---- AI question generation --------------------------------------------

// The course's default Bloom's mix, used only to pre-fill the generator
// panel. The lecturer still sets the mix for each exam.
builderRouter.get("/staff/exams/:examId/bloom-default", ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  await ensureBloomColumns();
  const r = await pool.query("SELECT bloom_default FROM courses WHERE id = $1", [exam.course_id]);
  res.json({ mix: r.rows[0]?.bloom_default || null });
}));

// Generates DRAFT questions from notes and returns them without saving —
// the builder UI shows them for review/edit, then POSTs the (possibly
// edited) set to import-json to actually add them to the exam. Keeps a
// human in the loop between "the AI wrote this" and "this is on the exam."
builderRouter.post("/staff/exams/:examId/questions/generate", upload.single("notesFile"), ah(async (req, res) => {
  const exam = await loadQuestionExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });

  let notesText = req.body.notesText || "";
  if (req.file) {
    try {
      notesText += "\n" + (await extractNotesText(req.file.buffer, req.file.originalname));
    } catch (err) {
      return res.status(err.status || 500).json({ error: err.message });
    }
  }

  let bloomMix = null;
  try {
    bloomMix = parseMix(req.body.bloomMix);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  // Nothing typed or attached: reuse the notes already saved on this
  // course's lectures (a specific lectureId if the client sends one,
  // otherwise all of the course's lectures that have notes) so the
  // lecturer is not asked for the same material twice.
  let notesSource = "typed";
  if (!notesText.trim() && !req.file) {
    let saved;
    if (req.body.lectureId) {
      saved = await pool.query(
        "SELECT title, notes_text FROM lectures WHERE id = $1 AND institution_id = $2 AND coalesce(notes_text,'') <> ''",
        [req.body.lectureId, req.staff.institutionId]
      );
    } else if (exam.course_id) {
      saved = await pool.query(
        "SELECT title, notes_text FROM lectures WHERE course_id = $1 AND coalesce(notes_text,'') <> '' ORDER BY week_number NULLS LAST, started_at NULLS LAST LIMIT 20",
        [exam.course_id]
      );
    }
    if (saved && saved.rowCount > 0) {
      notesText = saved.rows.map((r) => `${r.title}\n${r.notes_text}`).join("\n\n");
      notesSource = `saved notes from ${saved.rowCount} lecture${saved.rowCount === 1 ? "" : "s"}`;
    }
  }

  const mcqCount = Math.max(0, Math.min(20, Number(req.body.mcqCount) || 4));
  const essayCount = Math.max(0, Math.min(10, Number(req.body.essayCount) || 2));

  try {
    const questions = await withUsage({ institutionId: req.staff.institutionId, kind: "question_generation" }, () =>
      generateQuestionsFromNotes({
        notesText,
        mcqCount,
        essayCount,
        subject: exam.subject,
        bloomMix,
      })
    );
    res.json({ questions, warning: questions.warning, notesSource });
  } catch (err) {
    res.status(err.status || 500).json({ error: err.message });
  }
}));
