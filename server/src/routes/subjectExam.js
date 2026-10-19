// Links one online exam to a Professional subject's main exam, and brings its marks into the subject's score sheet.
// The exam itself is built, published, invigilated and marked in the normal exam screens; see lib/subjectExam.js.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recordActivity } from "../lib/auditLog.js";
import { loadChoiceExams, earnedBySession, possibleMarks } from "../lib/choice.js";
import { ensureProfSchema, canManageDepartment, loadOfferingStudents, lockedProgrammeIds } from "../lib/profProgrammes.js";

export const subjectExamRouter = Router();

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v) => UUID_RE.test(String(v || ""));
subjectExamRouter.use("/staff/subject-offerings", requireStaff, ah(async (_req, _res, next) => { await ensureProfSchema(); next(); }));

const NOT_YOURS = "Only the Institution admin or the head of the department that owns this subject can do this.";

async function loadOffering(id, staff) {
  if (!isId(id)) return null;
  const r = await pool.query(
    `SELECT o.*, s.department_id, s.code AS subject_code, s.name AS subject_name
     FROM subject_offerings o JOIN subjects s ON s.id = o.subject_id
     WHERE o.id = $1 AND o.institution_id = $2`, [id, staff.institutionId]);
  return r.rows[0] || null;
}

const audit = (req, action, entityId, after) => recordActivity({
  institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId,
  actorRole: req.staff.isInstitutionCoordinator ? "Institution admin" : "Head of department",
  action, entityType: "subject_offering", entityId, after,
});

const examPossible = (e) => (e.kind === "ca" ? Number(e.total_marks || 0) : Number(e.question_points || 0));

// Exams that can be linked: any exam built under one of the subject's courses.
subjectExamRouter.get("/staff/subject-offerings/:id/exam-link", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Subject offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const parts = (await pool.query(
    "SELECT * FROM subject_exam_parts WHERE offering_id = $1 AND component = 'main' ORDER BY position, name", [o.id])).rows;
  const exams = (await pool.query(
    `SELECT e.id, e.code, e.title, e.kind, e.total_marks, e.is_published, e.starts_at, e.ends_at, e.max_students, c.code AS course_code,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points,
            (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.status IN ('submitted','auto_submitted')) AS submitted,
            (SELECT count(DISTINCT s.id)::int FROM exam_sessions s JOIN answers a ON a.session_id = s.id
              WHERE s.exam_id = e.id AND s.status IN ('submitted','auto_submitted') AND a.submitted AND a.score IS NULL) AS awaiting_marking,
            (SELECT p.id FROM subject_exam_parts p WHERE p.exam_id = e.id LIMIT 1) AS linked_part_id
     FROM exams e JOIN subject_offering_courses soc ON soc.course_id = e.course_id AND soc.offering_id = $1
     JOIN courses c ON c.id = e.course_id
     ORDER BY e.created_at DESC`, [o.id])).rows;
  // "Answer any N" exams are out of the best-N total, not the sum of every question.
  const choiceList = await loadChoiceExams(exams.map((e) => e.id));
  for (const e of exams) { const d = choiceList.get(e.id); if (d) e.question_points = possibleMarks(d.questions, d.rules); }
  const roster = (await pool.query(
    `SELECT count(DISTINCT cr.matric_number)::int AS n FROM subject_offering_courses soc
     JOIN course_roster cr ON cr.course_id = soc.course_id AND cr.archived_at IS NULL WHERE soc.offering_id = $1`, [o.id])).rows[0].n;
  const out = (e) => ({
    id: e.id, code: e.code, title: e.title, kind: e.kind, courseCode: e.course_code, published: e.is_published,
    startsAt: e.starts_at, endsAt: e.ends_at, maxStudents: e.max_students, marks: examPossible(e),
    submitted: e.submitted, awaitingMarking: e.awaiting_marking, linkedPartId: e.linked_part_id,
  });
  res.json({
    onlineParts: parts.filter((p) => p.mode === "online").map((p) => ({
      id: p.id, name: p.name, maxScore: Number(p.max_score), exam: exams.filter((e) => e.id === p.exam_id).map(out)[0] || null,
    })),
    otherParts: parts.filter((p) => p.mode !== "online").length,
    candidates: exams.map(out),
    rosterStudents: roster,
  });
}));

subjectExamRouter.put("/staff/subject-offerings/:id/exam-link", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Subject offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const part = isId(req.body?.partId)
    ? (await pool.query("SELECT * FROM subject_exam_parts WHERE id = $1 AND offering_id = $2", [req.body.partId, o.id])).rows[0] : null;
  if (!part || part.component !== "main") return res.status(400).json({ error: "Pick one of the main exam's parts." });
  if (part.mode !== "online") return res.status(400).json({ error: "Only an online part can be linked to an exam. Change this part to online first." });
  if ((await lockedProgrammeIds(o.id)).size > 0) return res.status(409).json({ error: "Results for this subject have been confirmed and sent on, so the exam link cannot change now. Ask an approver to send them back first." });

  const examId = req.body?.examId || null;
  if (examId === null) {
    await pool.query("UPDATE subject_exam_parts SET exam_id = NULL WHERE id = $1", [part.id]);
    await audit(req, "subject.exam_unlinked", o.id, { partId: part.id });
    return res.json({ linked: false });
  }
  if (!isId(examId)) return res.status(400).json({ error: "Pick an exam." });
  const exam = (await pool.query(
    `SELECT e.* FROM exams e JOIN subject_offering_courses soc ON soc.course_id = e.course_id AND soc.offering_id = $2
     WHERE e.id = $1 AND e.institution_id = $3`, [examId, o.id, req.staff.institutionId])).rows[0];
  if (!exam) return res.status(400).json({ error: "That exam was not built under one of this subject's courses. Build it in the exam builder under one of the subject's courses first." });
  const taken = (await pool.query("SELECT 1 FROM subject_exam_parts WHERE exam_id = $1 AND id <> $2 LIMIT 1", [exam.id, part.id])).rowCount > 0;
  if (taken) return res.status(409).json({ error: "That exam is already linked to another part." });
  await pool.query("UPDATE subject_exam_parts SET exam_id = $2 WHERE id = $1", [part.id, exam.id]);
  // The sitting must have room for everyone registered on the subject's courses.
  const n = (await pool.query(
    `SELECT count(DISTINCT cr.matric_number)::int AS n FROM subject_offering_courses soc
     JOIN course_roster cr ON cr.course_id = soc.course_id AND cr.archived_at IS NULL WHERE soc.offering_id = $1`, [o.id])).rows[0].n;
  await pool.query("UPDATE exams SET max_students = GREATEST(max_students, $2) WHERE id = $1", [exam.id, n]);
  await audit(req, "subject.exam_linked", o.id, { partId: part.id, examId: exam.id, examCode: exam.code });
  res.json({ linked: true, examId: exam.id, students: n });
}));

// Brings the marks of the linked exam into the part. A student is brought in once their sitting is submitted and
// every answer has a final mark; a student who has not sat it, or whose essays are still unmarked, is left blank
// (Incomplete), never zero. Students whose programme result was already confirmed and sent on are not changed.
subjectExamRouter.post("/staff/subject-offerings/:id/exam-scores/sync", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Subject offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const part = isId(req.body?.partId)
    ? (await pool.query("SELECT * FROM subject_exam_parts WHERE id = $1 AND offering_id = $2", [req.body.partId, o.id])).rows[0] : null;
  if (!part || part.component !== "main" || part.mode !== "online") return res.status(400).json({ error: "Pick an online part of the main exam." });
  if (!part.exam_id) return res.status(400).json({ error: "Link an exam to this part first." });
  const exam = (await pool.query(
    `SELECT e.*, (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points FROM exams e WHERE e.id = $1`, [part.exam_id])).rows[0];
  if (!exam) return res.status(400).json({ error: "The linked exam no longer exists. Link another one." });
  const choice = await loadChoiceExams([exam.id]);
  if (choice.has(exam.id)) exam.question_points = possibleMarks(choice.get(exam.id).questions, choice.get(exam.id).rules);
  const possible = examPossible(exam);
  if (!(possible > 0)) return res.status(400).json({ error: "The linked exam has no marks to work from. Add questions with points first." });

  const { students } = await loadOfferingStudents(o.id, req.staff.institutionId);
  const frozen = await lockedProgrammeIds(o.id);
  const sat = (await pool.query(
    `SELECT s.id AS session_id, upper(st.matric_number) AS matric, coalesce(sum(a.score) FILTER (WHERE a.submitted), 0) AS earned,
            count(a.id) FILTER (WHERE a.submitted AND a.score IS NULL)::int AS ungraded
     FROM exam_sessions s JOIN students st ON st.id = s.student_id
     LEFT JOIN answers a ON a.session_id = s.id
     WHERE s.exam_id = $1 AND s.status IN ('submitted', 'auto_submitted')
     GROUP BY upper(st.matric_number), s.id`, [exam.id])).rows;
  if (choice.has(exam.id)) {
    const earnedMap = await earnedBySession(choice, [exam.id]);
    for (const r of sat) r.earned = earnedMap.get(r.session_id) ?? 0;
  }
  const byMatric = new Map(sat.map((r) => [r.matric, r]));
  const max = Number(part.max_score);
  let saved = 0;
  let notSat = 0;
  const pending = [];
  const skipped = [];
  for (const st of students) {
    const key = String(st.matricNumber).toUpperCase();
    const r = byMatric.get(key);
    if (!r) { notSat += 1; continue; }
    if (frozen.has(st.programmeId)) { skipped.push({ matricNumber: st.matricNumber, reason: "Already confirmed and sent on." }); continue; }
    if (r.ungraded > 0) { pending.push({ matricNumber: st.matricNumber, fullName: st.fullName, unmarked: r.ungraded }); continue; }
    const pct = Math.min(100, Math.max(0, (Number(r.earned) / possible) * 100));
    const score = Math.round((pct / 100) * max * 100) / 100;
    await pool.query(
      `INSERT INTO subject_scores (offering_id, part_id, matric_number, score, entered_by, entered_at, updated_at)
       VALUES ($1,$2,$3,$4,$5, now(), now())
       ON CONFLICT (part_id, matric_number) WHERE course_id IS NULL
       DO UPDATE SET score = EXCLUDED.score, entered_by = EXCLUDED.entered_by, entered_at = now(), updated_at = now()`,
      [o.id, part.id, st.matricNumber, score, req.staff.staffId]);
    saved += 1;
  }
  await audit(req, "subject.exam_scores_brought_in", o.id, { partId: part.id, examId: exam.id, saved, notSat, pending: pending.length });
  res.json({ saved, notSat, pending, skipped, examMarks: possible, partMax: max });
}));
