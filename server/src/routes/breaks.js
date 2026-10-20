// Scratch/Standard mode, left/right choice, and permission breaks.
// Student routes are keyed by session id (same capability-token pattern as
// session.js); staff routes use requireStaff, scoped by path.
import { Router } from "express";
import { examRosterCourseIds, examRosterSql } from "../lib/subjectExam.js";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { notifyExamStaffOfSession } from "../lib/push.js";
import { loadMonitorableExam } from "../lib/courseAccess.js";
import {
  ensureExamModeSchema,
  submitSession,
  MAX_BREAKS,
  MAX_BREAK_MINUTES,
  BREAK_GRACE_MS,
} from "../lib/examModes.js";

export const breaksRouter = Router();
breaksRouter.use("/staff/exam/:examId/breaks", requireStaff);
breaksRouter.use("/staff/breaks", requireStaff);

async function liveSession(id) {
  const r = await pool.query(
    `SELECT s.*, e.scratch_allowed FROM exam_sessions s JOIN exams e ON e.id = s.exam_id WHERE s.id = $1`,
    [id]
  );
  return r.rows[0] || null;
}

// ---- Scratch / Standard -------------------------------------------------

breaksRouter.post("/session/:id/mode", ah(async (req, res) => {
  await ensureExamModeSchema();
  const mode = req.body?.mode;
  if (!["scratch", "standard"].includes(mode)) return res.status(400).json({ error: "mode must be 'scratch' or 'standard'." });
  const s = await liveSession(req.params.id);
  if (!s) return res.status(404).json({ error: "Session not found" });
  if (s.status !== "in_progress") return res.status(409).json({ error: "This exam is not in progress." });
  if (mode === "scratch") {
    if (!s.scratch_allowed) return res.status(403).json({ error: "Your lecturer has not allowed Scratch for this exam." });
    if (!s.scratch_side) return res.status(409).json({ error: "Choose left or right first.", needSide: true });
  }
  const u = await pool.query(`UPDATE exam_sessions SET work_mode = $2 WHERE id = $1 RETURNING work_mode, scratch_side`, [s.id, mode]);
  res.json(u.rows[0]);
}));

// Fixed once: a second call with a different side is refused.
breaksRouter.post("/session/:id/scratch-side", ah(async (req, res) => {
  await ensureExamModeSchema();
  const side = req.body?.side;
  if (!["left", "right"].includes(side)) return res.status(400).json({ error: "side must be 'left' or 'right'." });
  const s = await liveSession(req.params.id);
  if (!s) return res.status(404).json({ error: "Session not found" });
  if (!s.scratch_allowed) return res.status(403).json({ error: "Your lecturer has not allowed Scratch for this exam." });
  if (s.scratch_side && s.scratch_side !== side) {
    return res.status(409).json({ error: `Your side is fixed as ${s.scratch_side} for this exam.`, scratch_side: s.scratch_side });
  }
  const u = await pool.query(`UPDATE exam_sessions SET scratch_side = $2 WHERE id = $1 RETURNING work_mode, scratch_side`, [s.id, side]);
  res.json(u.rows[0]);
}));

// ---- Breaks (student) ---------------------------------------------------

async function breakState(sessionId) {
  const r = await pool.query(`SELECT * FROM exam_breaks WHERE session_id = $1 ORDER BY requested_at`, [sessionId]);
  const rows = r.rows;
  const used = rows.filter((b) => ["approved", "ended", "overrun"].includes(b.status)).length;
  return {
    breaks: rows,
    pending: rows.find((b) => b.status === "pending") || null,
    active: rows.find((b) => b.status === "approved" && !b.ended_at) || null,
    used,
    max: MAX_BREAKS,
    maxMinutes: MAX_BREAK_MINUTES,
    serverNow: new Date().toISOString(),
  };
}

breaksRouter.get("/session/:id/breaks", ah(async (req, res) => {
  await ensureExamModeSchema();
  res.json(await breakState(req.params.id));
}));

breaksRouter.post("/session/:id/breaks", ah(async (req, res) => {
  await ensureExamModeSchema();
  const minutes = Number(req.body?.minutes);
  if (!Number.isInteger(minutes) || minutes < 1 || minutes > MAX_BREAK_MINUTES) {
    return res.status(400).json({ error: `Ask for a whole number of minutes from 1 to ${MAX_BREAK_MINUTES}.` });
  }
  const s = await liveSession(req.params.id);
  if (!s) return res.status(404).json({ error: "Session not found" });
  if (s.status !== "in_progress") return res.status(409).json({ error: "This exam is not in progress." });
  const st = await breakState(s.id);
  if (st.pending || st.active) return res.status(409).json({ error: "You already have a break request open." });
  if (st.used >= MAX_BREAKS) return res.status(409).json({ error: `You have used both permitted breaks.` });
  await pool.query(`INSERT INTO exam_breaks (session_id, minutes) VALUES ($1, $2)`, [s.id, minutes]);
  notifyExamStaffOfSession(s.id, "break", minutes); // phone alert for the exam's lecturers and invigilators
  res.json(await breakState(s.id));
}));

breaksRouter.post("/session/:id/breaks/:bid/cancel", ah(async (req, res) => {
  await ensureExamModeSchema();
  await pool.query(
    `UPDATE exam_breaks SET status = 'cancelled', ended_at = now() WHERE id = $1 AND session_id = $2 AND status = 'pending'`,
    [req.params.bid, req.params.id]
  );
  res.json(await breakState(req.params.id));
}));

// "I'm back". Past the approved time (plus slack) the exam is submitted.
breaksRouter.post("/session/:id/breaks/:bid/back", ah(async (req, res) => {
  await ensureExamModeSchema();
  const r = await pool.query(
    `SELECT * FROM exam_breaks WHERE id = $1 AND session_id = $2 AND status = 'approved' AND ended_at IS NULL`,
    [req.params.bid, req.params.id]
  );
  const b = r.rows[0];
  if (!b) return res.json({ ...(await breakState(req.params.id)), autoSubmitted: false });
  const late = Date.now() > new Date(b.approved_until).getTime() + BREAK_GRACE_MS;
  await pool.query(`UPDATE exam_breaks SET status = $2, ended_at = now() WHERE id = $1`, [b.id, late ? "overrun" : "ended"]);
  if (late) {
    await submitSession(req.params.id, true, `Exam auto-submitted: the ${b.minutes}-minute break was exceeded`);
    return res.json({ ...(await breakState(req.params.id)), autoSubmitted: true });
  }
  await pool.query(
    `INSERT INTO proctor_events (session_id, event_type, severity, detail) VALUES ($1, 'break_ended', 'info', $2)`,
    [req.params.id, `Student returned from a ${b.minutes}-minute break`]
  );
  res.json({ ...(await breakState(req.params.id)), autoSubmitted: false });
}));

// ---- Breaks (invigilator) -----------------------------------------------

breaksRouter.get("/staff/exam/:examId/breaks", ah(async (req, res) => {
  await ensureExamModeSchema();
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });
  const r = await pool.query(
    `SELECT b.id, b.session_id, b.minutes, b.status, b.requested_at, b.decided_at, b.approved_until,
            st.matric_number, coalesce(r.full_name, st.matric_number) AS full_name,
            (SELECT count(*) FROM exam_breaks x WHERE x.session_id = b.session_id AND x.status IN ('approved','ended','overrun')) AS used
       FROM exam_breaks b
       JOIN exam_sessions s ON s.id = b.session_id
       JOIN students st ON st.id = s.student_id
       LEFT JOIN ${examRosterSql("$2")} r ON r.matric_number = st.matric_number
      WHERE s.exam_id = $1 AND s.status = 'in_progress'
        AND (b.status = 'pending' OR (b.status = 'approved' AND b.ended_at IS NULL))
      ORDER BY b.requested_at`,
    [exam.id, await examRosterCourseIds(exam.course_id)]
  );
  res.json({ breaks: r.rows, serverNow: new Date().toISOString() });
}));

async function decide(req, res, approve) {
  await ensureExamModeSchema();
  const r = await pool.query(
    `SELECT b.*, s.exam_id FROM exam_breaks b JOIN exam_sessions s ON s.id = b.session_id WHERE b.id = $1`,
    [req.params.breakId]
  );
  const b = r.rows[0];
  if (!b) return res.status(404).json({ error: "Break request not found." });
  const exam = await loadMonitorableExam(b.exam_id, req.staff);
  if (!exam) return res.status(404).json({ error: "Break request not found." });
  if (b.status !== "pending") return res.status(409).json({ error: "This request was already answered or withdrawn." });
  if (approve) {
    await pool.query(
      `UPDATE exam_breaks SET status = 'approved', decided_at = now(), decided_by = $2,
              approved_until = now() + ($3 || ' minutes')::interval WHERE id = $1`,
      [b.id, req.staff.staffId, String(b.minutes)]
    );
    await pool.query(
      `INSERT INTO proctor_events (session_id, event_type, severity, detail) VALUES ($1, 'break_approved', 'info', $2)`,
      [b.session_id, `${b.minutes}-minute break approved; proctoring paused`]
    );
  } else {
    await pool.query(`UPDATE exam_breaks SET status = 'denied', decided_at = now(), decided_by = $2 WHERE id = $1`, [b.id, req.staff.staffId]);
  }
  res.json({ ok: true });
}
breaksRouter.post("/staff/breaks/:breakId/approve", ah((req, res) => decide(req, res, true)));
breaksRouter.post("/staff/breaks/:breakId/deny", ah((req, res) => decide(req, res, false)));
