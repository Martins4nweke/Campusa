// Classroom, student side — no examiner auth, same trust model as
// session.js: a student is only ever identified by their matric number
// against course_roster (never a free-typed name), and once "in," the
// row id this router hands back (lecture_attendance.id) is the ticket
// their browser carries for the WS registration and chat calls, exactly
// the role exam_sessions.id plays for an exam sitting — see
// ws/signaling.js's register-viewer.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";
import { lectureMedia } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";

export const lectureSessionRouter = Router();

// Join by lecture code + matric number — mirrors /join in session.js.
// Valid for both kinds: for a 'live' lecture this is how a student gets
// into the room (only works once it's actually 'live'); for a
// 'recorded' one this is how they unlock playback (works once it's
// 'ready'). Either way, re-joining is idempotent — the same
// lecture_attendance row is reused, not duplicated, same reasoning as
// exam_sessions.
lectureSessionRouter.post("/lectures/join", ah(async (req, res) => {
  const { code, matricNumber } = req.body;
  if (!code || !matricNumber) return res.status(400).json({ error: "code and matricNumber are required." });

  const lectureRes = await pool.query(
    `SELECT l.*, i.name AS institution_name, i.short_name AS institution_short,
            i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status
     FROM lectures l JOIN institutions i ON i.id = l.institution_id
     WHERE l.code = $1`,
    [code.trim().toUpperCase()]
  );
  if (lectureRes.rowCount === 0) return res.status(404).json({ error: "No lecture found for that code." });
  const lecture = lectureRes.rows[0];

  if (isInstitutionLocked({ is_exempt: lecture.institution_is_exempt, billing_status: lecture.institution_billing_status })) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  if (lecture.kind === "live" && lecture.status === "scheduled") {
    return res.status(403).json({ error: "This lecture hasn't started yet — check with your lecturer." });
  }
  if (lecture.kind === "live" && lecture.status === "ended") {
    return res.status(403).json({ error: "This live lecture has already ended." });
  }
  if (lecture.kind === "recorded" && lecture.status !== "ready") {
    return res.status(403).json({ error: "This lecture's video isn't uploaded yet — check with your lecturer." });
  }

  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 AND matric_number = $2",
    [lecture.course_id, matricNumber.trim().toUpperCase()]
  );
  if (rosterRes.rowCount === 0) {
    return res.status(403).json({ error: "That matric number isn't on the roster for this course. Contact your lecturer." });
  }
  const rosterEntry = rosterRes.rows[0];

  let studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [lecture.institution_id, rosterEntry.matric_number]
  );
  let student = studentRes.rows[0];
  if (!student) {
    const inserted = await pool.query(
      `INSERT INTO students (institution_id, matric_number, full_name, email) VALUES ($1,$2,$3,$4) RETURNING *`,
      [lecture.institution_id, rosterEntry.matric_number, rosterEntry.full_name, rosterEntry.email]
    );
    student = inserted.rows[0];
  }

  let attendanceRes = await pool.query(
    "SELECT * FROM lecture_attendance WHERE lecture_id = $1 AND student_id = $2",
    [lecture.id, student.id]
  );
  let attendance = attendanceRes.rows[0];
  if (!attendance) {
    const inserted = await pool.query(
      `INSERT INTO lecture_attendance (lecture_id, student_id) VALUES ($1,$2) RETURNING *`,
      [lecture.id, student.id]
    );
    attendance = inserted.rows[0];
  } else if (attendance.left_at) {
    // Rejoining after leaving — clear left_at so they show as present again.
    const updated = await pool.query(
      "UPDATE lecture_attendance SET left_at = NULL WHERE id = $1 RETURNING *",
      [attendance.id]
    );
    attendance = updated.rows[0];
  }

  res.json({ lecture, student, attendance });
}));

// Published lectures for a course, gated by the same roster check as
// joining one — this is course material, not public. Returns a
// student-safe shape: no institution-internal fields, and a recorded
// lecture's video_path never leaves this response as a raw key (that's
// what /lectures/:id/video-url is for).
lectureSessionRouter.post("/courses/:courseId/lectures/list", ah(async (req, res) => {
  const { matricNumber } = req.body;
  if (!matricNumber) return res.status(400).json({ error: "matricNumber is required." });

  const rosterRes = await pool.query(
    "SELECT 1 FROM course_roster WHERE course_id = $1 AND matric_number = $2",
    [req.params.courseId, matricNumber.trim().toUpperCase()]
  );
  if (rosterRes.rowCount === 0) {
    return res.status(403).json({ error: "That matric number isn't on the roster for this course." });
  }

  const rows = await pool.query(
    `SELECT id, code, title, kind, status, started_at, ended_at, created_at
     FROM lectures WHERE course_id = $1 AND status IN ('live', 'ended', 'ready')
     ORDER BY created_at DESC`,
    [req.params.courseId]
  );
  res.json({ lectures: rows.rows });
}));

// Context for the watch page — public within "knows the attendance
// ticket," same trust boundary as session.js's /session/:id/context.
lectureSessionRouter.get("/lectures/attendance/:attendanceId", ah(async (req, res) => {
  const attRes = await pool.query("SELECT * FROM lecture_attendance WHERE id = $1", [req.params.attendanceId]);
  if (attRes.rowCount === 0) return res.status(404).json({ error: "Not found." });
  const attendance = attRes.rows[0];
  const lectureRes = await pool.query("SELECT * FROM lectures WHERE id = $1", [attendance.lecture_id]);
  const lecture = lectureRes.rows[0];
  let videoUrl = null;
  if (lecture.kind === "recorded" && lecture.video_path) {
    videoUrl = await lectureMedia.signedUrl(lecture.video_path, 60 * 60);
  }
  res.json({ lecture, attendance, videoUrl });
}));

lectureSessionRouter.get("/lectures/attendance/:attendanceId/chat", ah(async (req, res) => {
  const attRes = await pool.query("SELECT lecture_id FROM lecture_attendance WHERE id = $1", [req.params.attendanceId]);
  if (attRes.rowCount === 0) return res.status(404).json({ error: "Not found." });
  const rows = await pool.query(
    "SELECT * FROM lecture_chat_messages WHERE lecture_id = $1 ORDER BY created_at",
    [attRes.rows[0].lecture_id]
  );
  res.json({ messages: rows.rows });
}));

lectureSessionRouter.post("/lectures/attendance/:attendanceId/leave", ah(async (req, res) => {
  const updated = await pool.query(
    "UPDATE lecture_attendance SET left_at = now() WHERE id = $1 RETURNING *",
    [req.params.attendanceId]
  );
  if (updated.rowCount === 0) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true });
}));
