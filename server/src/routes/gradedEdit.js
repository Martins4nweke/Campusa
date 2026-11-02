// Editing after an exam has been sat and graded (2026-11-02). Per-route auth, so it is safe to mount early.
//  - POST /staff/exam/:examId/reopen-grades   undo "Finalize grades" so scores can be edited again
//  - PUT  /staff/exams/:examId/questions/:questionId/correct   fix a question after it was sat (wording, marks, rubric, correct option)
// Nothing here is allowed once the course result has gone on to the HOD, because a score someone downstream is already reviewing must not change quietly.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadGradableExam } from "../lib/courseAccess.js";
import { recordActivity } from "../lib/auditLog.js";

export const gradedEditRouter = Router();
const OPEN = ["draft", "hod_returned", null];

async function resultStillOpen(courseId) {
  const r = await pool.query("SELECT result_status FROM courses WHERE id = $1", [courseId]);
  const s = r.rows[0]?.result_status ?? null;
  return OPEN.includes(s) || s === "";
}
const SENT = "The results for this course have already gone to the HOD. Ask the HOD to return them first, then you can edit.";

gradedEditRouter.post("/staff/exam/:examId/reopen-grades", requireStaff, ah(async (req, res) => {
  const exam = await loadGradableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  if (!exam.grades_finalized_at) return res.status(409).json({ error: "Grades are not finalized, so you can already edit them." });
  if (!(await resultStillOpen(exam.course_id))) return res.status(409).json({ error: SENT });
  const reason = String(req.body?.reason || "").trim().slice(0, 300);
  if (!reason) return res.status(400).json({ error: "Say why you are reopening the grades (for example: wrong mark on question 3)." });
  const r = await pool.query("UPDATE exams SET grades_finalized_at = NULL WHERE id = $1 RETURNING *", [exam.id]);
  await recordActivity({
    institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "lecturer",
    action: "exam.grades_reopened", entityType: "exam", entityId: exam.id,
    before: { gradesFinalizedAt: exam.grades_finalized_at }, after: { gradesFinalizedAt: null }, reason,
  });
  res.json({ exam: r.rows[0] });
}));

gradedEditRouter.put("/staff/exams/:examId/questions/:questionId/correct", requireStaff, ah(async (req, res) => {
  const exam = await loadGradableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  if (exam.grades_finalized_at) return res.status(409).json({ error: "Grades are finalized. Reopen the grades first, then correct the question." });
  if (!(await resultStillOpen(exam.course_id))) return res.status(409).json({ error: SENT });
  const qr = await pool.query("SELECT * FROM questions WHERE id = $1 AND exam_id = $2", [req.params.questionId, exam.id]);
  const q = qr.rows[0];
  if (!q) return res.status(404).json({ error: "Question not found." });
  const b = req.body || {};
  const prompt = b.prompt === undefined ? q.prompt : String(b.prompt).trim();
  if (!prompt) return res.status(400).json({ error: "The question cannot be empty." });
  const points = b.points === undefined ? Number(q.points) : Number(b.points);
  if (!Number.isFinite(points) || points <= 0 || points > 1000) return res.status(400).json({ error: "Marks must be a positive number." });
  const rubric = b.rubric === undefined ? q.rubric : (String(b.rubric).trim() || null);
  const before = { prompt: q.prompt, points: Number(q.points), rubric: q.rubric };
  await pool.query("UPDATE questions SET prompt = $1, points = $2, rubric = $3 WHERE id = $4", [prompt, points, rubric, q.id]);

  let rescored = 0;
  if (q.type === "mcq") {
    if (b.correctOptionId) {
      const o = await pool.query("SELECT id FROM mcq_options WHERE id = $1 AND question_id = $2", [b.correctOptionId, q.id]);
      if (!o.rowCount) return res.status(400).json({ error: "That option is not on this question." });
      await pool.query("UPDATE mcq_options SET is_correct = (id = $1) WHERE question_id = $2", [b.correctOptionId, q.id]);
      before.correctOptionChanged = true;
    }
    // Marks, or the right answer, changed: score every submitted answer again from what the student chose.
    const r = await pool.query(
      `UPDATE answers a SET score = CASE WHEN EXISTS (SELECT 1 FROM mcq_options o WHERE o.id = a.selected_option_id AND o.is_correct) THEN $2::numeric ELSE 0 END,
              graded_at = now(), graded_by = NULL
       WHERE a.question_id = $1 AND a.submitted = true RETURNING a.id`, [q.id, points]);
    rescored = r.rowCount;
  } else if (points !== Number(q.points)) {
    // Essay marks cap changed: keep each score inside the new maximum.
    const r = await pool.query("UPDATE answers SET score = LEAST(score, $2::numeric) WHERE question_id = $1 AND score > $2::numeric RETURNING id", [q.id, points]);
    rescored = r.rowCount;
  }
  await recordActivity({
    institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "lecturer",
    action: "exam.question_corrected", entityType: "question", entityId: q.id,
    before, after: { prompt, points, rubric, correctOptionId: b.correctOptionId || null, rescored },
  });
  res.json({ ok: true, rescored });
}));