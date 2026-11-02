// Student account security (path-scoped to /student/security/...):
//   POST /student/security/change-password   current + new password; other devices are signed out
//   POST /student/security/sign-out-everywhere   ends every other sign-in; this device stays signed in
import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireStudent, signStudentToken } from "../lib/auth.js";
import { revokeAllStudentSessions } from "../lib/sessions.js";
import { passwordProblem } from "../lib/passwordRules.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureStandingColumns, examLabel, validLevel, validStage } from "../lib/studentStanding.js";

export const studentSecurityRouter = Router();

const MIN_PASSWORD_LENGTH = 8;

async function loadStudent(id) {
  const r = await pool.query("SELECT * FROM students WHERE id = $1", [id]);
  return r.rows[0] || null;
}

// Level of study and professional exam stage (2026-11-02). The student sets their own until staff set it; then only staff change it.
async function standingOf(id) {
  await ensureStandingColumns();
  const r = (await pool.query(
    `SELECT s.current_level, s.professional_stage, s.level_source, p.exam_name
       FROM students s LEFT JOIN programmes p ON p.id = s.programme_id WHERE s.id = $1`, [id])).rows[0] || {};
  return {
    currentLevel: r.current_level ?? null,
    professionalStage: r.professional_stage ?? null,
    examLabel: examLabel(r.professional_stage, r.exam_name),
    levelSource: r.level_source ?? null,
    programmeExamName: r.exam_name ?? null,
    locked: r.level_source === "staff",
  };
}
studentSecurityRouter.get("/student/standing", requireStudent, ah(async (req, res) => {
  res.json(await standingOf(req.student.studentId));
}));
studentSecurityRouter.patch("/student/standing", requireStudent, ah(async (req, res) => {
  await ensureStandingColumns();
  const { level, stage } = req.body || {};
  if (!validLevel(level)) return res.status(400).json({ error: "Choose your level of study." });
  if (stage !== undefined && stage !== null && stage !== "" && !validStage(stage)) return res.status(400).json({ error: "Choose a valid professional exam stage, or leave it blank." });
  const cur = await standingOf(req.student.studentId);
  if (cur.locked) return res.status(403).json({ error: "Your department set your level. Please ask your HOD to change it." });
  await pool.query(
    "UPDATE students SET current_level = $2, level_source = 'student', professional_stage = $3 WHERE id = $1",
    [req.student.studentId, Number(level), stage === undefined || stage === null || stage === "" ? null : Number(stage)]
  );
  res.json(await standingOf(req.student.studentId));
}));

studentSecurityRouter.post("/student/security/change-password", requireStudent, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) {
    return res.status(400).json({ error: "Enter your current password and a new one." });
  }
  if (String(newPassword).length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Your new password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }
  if (newPassword === currentPassword) {
    return res.status(400).json({ error: "Your new password must be different from the current one." });
  }
  const student = await loadStudent(req.student.studentId);
  if (!student || !student.password_hash) return res.status(404).json({ error: "Account not found." });
  // 400, not 401: a wrong current password must not sign the student out.
  const ok = await bcrypt.compare(currentPassword, student.password_hash);
  if (!ok) return res.status(400).json({ error: "Your current password is not right." });

  const why = passwordProblem(newPassword, { email: student.email, name: student.full_name, matric: student.matric_number, minLength: MIN_PASSWORD_LENGTH });
  if (why) return res.status(400).json({ error: why });
  const hash = await bcrypt.hash(newPassword, 10);
  await pool.query("UPDATE students SET password_hash = $1 WHERE id = $2", [hash, student.id]);
  await revokeAllStudentSessions(student.id);
  res.json({ ok: true, token: signStudentToken(student) });
}));

studentSecurityRouter.post("/student/security/sign-out-everywhere", requireStudent, ah(async (req, res) => {
  const student = await loadStudent(req.student.studentId);
  if (!student) return res.status(404).json({ error: "Account not found." });
  await revokeAllStudentSessions(student.id);
  res.json({ ok: true, token: signStudentToken(student) });
}));