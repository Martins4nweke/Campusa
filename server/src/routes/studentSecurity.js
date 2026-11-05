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
import { syncAutoRoster } from "../lib/autoRoster.js";
import { ensureStandingColumns, examLabel, validLevel, validStage, stageAllowed, programmeChoices, choiceOut } from "../lib/studentStanding.js";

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
    `SELECT s.institution_id, s.department_id, s.matric_number, s.current_level, s.professional_stage, s.level_source, s.stream_id, s.programme_id, p.exam_name, p.exam_first, p.exam_last, st.name AS stream_name
       FROM students s LEFT JOIN programmes p ON p.id = s.programme_id LEFT JOIN programme_streams st ON st.id = s.stream_id WHERE s.id = $1`, [id])).rows[0] || {};
  const streams = r.programme_id
    ? (await pool.query("SELECT id, name, level, professional_stage FROM programme_streams WHERE programme_id = $1 ORDER BY name", [r.programme_id])).rows.map((x) => ({ id: x.id, name: x.name, level: x.level, professionalStage: x.professional_stage }))
    : [];
  // The programmes the student can choose between (their department's), so they can say which one they are in.
  const programmes = r.institution_id ? (await programmeChoices(r.institution_id, { departmentId: r.department_id, matric: r.matric_number })).map(choiceOut) : [];
  return {
    programmeId: r.programme_id ?? null,
    programmes,
    // No programme yet and there is a list to choose from: the portal asks before anything else.
    needsProgramme: !r.programme_id && programmes.length > 0,
    streamId: r.stream_id ?? null,
    streamName: r.stream_name ?? null,
    streams,
    currentLevel: r.current_level ?? null,
    professionalStage: r.professional_stage ?? null,
    examLabel: examLabel(r.professional_stage, r.exam_name),
    levelSource: r.level_source ?? null,
    programmeExamName: r.exam_name ?? null,
    examFirst: r.exam_first ?? null,
    examLast: r.exam_last ?? null,
    locked: r.level_source === "staff",
  };
}
studentSecurityRouter.get("/student/standing", requireStudent, ah(async (req, res) => {
  res.json(await standingOf(req.student.studentId));
}));
studentSecurityRouter.patch("/student/standing", requireStudent, ah(async (req, res) => {
  await ensureStandingColumns();
  const { level, stage, streamId } = req.body || {};
  if (!validLevel(level)) return res.status(400).json({ error: "Choose your level of study." });
  if (stage !== undefined && stage !== null && stage !== "" && !validStage(stage)) return res.status(400).json({ error: "Choose a valid professional exam stage, or leave it blank." });
  const cur = await standingOf(req.student.studentId);
  if (cur.locked) return res.status(403).json({ error: "Your department set your level. Please ask your HOD to change it." });
  const pickedProgramme = req.body?.programmeId && req.body.programmeId !== cur.programmeId ? cur.programmes.find((c) => c.id === req.body.programmeId) : null;
  if (req.body?.programmeId && req.body.programmeId !== cur.programmeId && !pickedProgramme) return res.status(400).json({ error: "Choose your programme from the list." });
  const rangeSrc = pickedProgramme ? { exam_first: pickedProgramme.examFirst, exam_last: pickedProgramme.examLast } : { exam_first: cur.examFirst, exam_last: cur.examLast };
  if (!stageAllowed(stage, rangeSrc)) return res.status(400).json({ error: "That professional exam is not part of your programme." });
  let lv = Number(level);
  let sg = stage === undefined || stage === null || stage === "" ? null : Number(stage);
  let stream = null;
  if (streamId) {
    // Choosing a stream takes the stream's year and professional stage.
    stream = cur.streams.find((x) => x.id === streamId);
    if (!stream) return res.status(400).json({ error: "That stream does not belong to your programme." });
    lv = stream.level;
    sg = stream.professionalStage ?? null;
  }
  if (pickedProgramme) {
    await pool.query("UPDATE students SET programme_id = $2, department_id = COALESCE(department_id, $3), stream_id = NULL WHERE id = $1", [req.student.studentId, pickedProgramme.id, pickedProgramme.departmentId]);
  }
  await pool.query(
    "UPDATE students SET current_level = $2, level_source = 'student', professional_stage = $3, stream_id = $4 WHERE id = $1",
    [req.student.studentId, lv, sg, stream ? stream.id : null]
  );
  // Programme or level changed: their programme's courses at the new level (automatic rosters, 2026-11-05).
  await syncAutoRoster({ studentIds: [req.student.studentId] }).catch((e) => console.error("[auto-roster] skipped:", e.message));
  res.json(await standingOf(req.student.studentId));
}));

// A student with no programme picks it (2026-11-05). Only while it is empty: once set, staff or the standing form change it.
// Works even when staff locked the level, because the lock is about the level, not the programme.
studentSecurityRouter.post("/student/programme", requireStudent, ah(async (req, res) => {
  await ensureStandingColumns();
  const cur = await standingOf(req.student.studentId);
  if (cur.programmeId) return res.status(409).json({ error: "Your programme is already set." });
  const picked = cur.programmes.find((c) => c.id === (req.body || {}).programmeId);
  if (!picked) return res.status(400).json({ error: "Choose your programme from the list." });
  await pool.query(
    "UPDATE students SET programme_id = $2, department_id = COALESCE(department_id, $3), stream_id = NULL WHERE id = $1 AND programme_id IS NULL",
    [req.student.studentId, picked.id, picked.departmentId]
  );
  await syncAutoRoster({ studentIds: [req.student.studentId] }).catch((e) => console.error("[auto-roster] skipped:", e.message));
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