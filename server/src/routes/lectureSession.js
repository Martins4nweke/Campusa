// Classroom, student side — no staff auth, same trust model as
// session.js: a student is only ever identified by their matric number
// against course_roster (never a free-typed name), and once "in," the
// row id this router hands back (lecture_attendance.id) is the ticket
// their browser carries for the WS registration and chat calls, exactly
// the role exam_sessions.id plays for an exam sitting — see
// ws/signaling.js's register-viewer.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { recordPing } from "../lib/attendance.js";
import { fillStudentStanding } from "../lib/studentStanding.js";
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
            i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status,
            c.archived_at AS course_archived_at
     FROM lectures l JOIN institutions i ON i.id = l.institution_id
     LEFT JOIN courses c ON c.id = l.course_id
     WHERE l.code = $1`,
    [code.trim().toUpperCase()]
  );
  if (lectureRes.rowCount === 0) return res.status(404).json({ error: "No lecture found for that code." });
  const lecture = lectureRes.rows[0];

  if (isInstitutionLocked({ is_exempt: lecture.institution_is_exempt, billing_status: lecture.institution_billing_status })) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  // Archived course (see DECISIONS.md "Course archiving + guarded
  // delete") — same guard as session.js's exam join.
  if (lecture.course_archived_at) {
    return res.status(403).json({ error: "This course has been archived. Contact your lecturer." });
  }

  if (lecture.kind === "live" && lecture.status === "scheduled") {
    return res.status(403).json({ error: "This lecture hasn't started yet — check with your lecturer." });
  }
  // A 'live' lecture that has ended is now still joinable (see
  // DECISIONS.md "Live lecture recording + whiteboard") — not to enter
  // the (long-gone) broadcast room, but to watch back the recording the
  // lecturer's browser captured, the same way a 'recorded' lecture's
  // upload is watched. LectureWatch.jsx itself checks status and shows
  // the recording player instead of a live video tile.
  if (lecture.kind === "recorded" && lecture.status !== "ready") {
    return res.status(403).json({ error: "This lecture's video isn't uploaded yet — check with your lecturer." });
  }

  // archived_at IS NULL — see DECISIONS.md "Course roster: removing a
  // student": an archived entry can't join, same as never being rostered.
  // registered_at IS NOT NULL — see DECISIONS.md "Course registration:
  // roster = eligibility, registration = access": this direct code+matric
  // join path needs the same registration check as the portal, or
  // registering would be skippable by just joining here instead.
  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 AND matric_number = $2 AND archived_at IS NULL",
    [lecture.course_id, matricNumber.trim().toUpperCase()]
  );
  if (rosterRes.rowCount === 0) {
    return res.status(403).json({ error: "That matric number isn't on the roster for this course. Contact your lecturer." });
  }
  const rosterEntry = rosterRes.rows[0];
  if (!rosterEntry.registered_at) {
    return res.status(403).json({ error: "You haven't registered this course yet. Log in to the student portal and register it before joining." });
  }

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
    // Work out department/level from the matric number so the student's fees can be found.
    await fillStudentStanding({ studentId: student.id }).catch(() => {});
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

  // Hybrid class: the student says whether they are in the classroom or online.
  // Optional - joins that send no mode behave exactly as before. A problem here
  // can never stop the join.
  const joinMode = req.body.mode === "in_room" ? "in_room" : req.body.mode === "online" ? "online" : null;
  // "Where are you?" only counts while the lecture is live (2026-11-17): choosing "in the classroom" while opening the
  // recording of an ended lecture used to mark the student fully present.
  if (joinMode && lecture.kind === "live" && lecture.status === "live") {
    try {
      const moded = await pool.query(
        "UPDATE lecture_attendance SET attendance_mode = $2 WHERE id = $1 RETURNING *",
        [attendance.id, joinMode]
      );
      if (moded.rows[0]) attendance = moded.rows[0];
    } catch (err) {
      console.error("Could not record attendance mode:", err.message);
    }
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
    "SELECT registered_at FROM course_roster WHERE course_id = $1 AND matric_number = $2 AND archived_at IS NULL",
    [req.params.courseId, matricNumber.trim().toUpperCase()]
  );
  if (rosterRes.rowCount === 0) {
    return res.status(403).json({ error: "That matric number isn't on the roster for this course." });
  }
  if (!rosterRes.rows[0].registered_at) {
    return res.status(403).json({ error: "You haven't registered this course yet." });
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
  // A 'live' lecture now carries a recording of its own once it's
  // ended, in the same video_path column a 'recorded' lecture's manual
  // upload uses (see schema.sql's comment on lectures.kind and
  // routes/lectures.js's /live-recording) — so this no longer branches
  // on kind, just on whether a video is actually there yet.
  const videoUrl = lecture.video_path ? await lectureMedia.signedUrl(lecture.video_path, 60 * 60) : null;
  let boardSnapshots = [];
  if (lecture.kind === "live") {
    const snapshotRows = await pool.query(
      "SELECT * FROM lecture_board_snapshots WHERE lecture_id = $1 ORDER BY captured_at_seconds ASC",
      [lecture.id]
    );
    const keys = snapshotRows.rows.map((s) => s.image_path);
    const signedMap = await lectureMedia.signedUrls(keys, 60 * 60);
    boardSnapshots = snapshotRows.rows.map((s) => ({ ...s, imageUrl: signedMap[s.image_path] || null }));
  }
  res.json({ lecture, attendance, videoUrl, boardSnapshots });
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

// Heartbeat from the lecture page (see lib/attendance.js).
lectureSessionRouter.post("/lectures/attendance/:attendanceId/ping", ah(async (req, res) => {
  const ok = await recordPing(req.params.attendanceId);
  if (!ok) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true });
}));

lectureSessionRouter.post("/lectures/attendance/:attendanceId/leave", ah(async (req, res) => {
  const updated = await pool.query(
    "UPDATE lecture_attendance SET left_at = now() WHERE id = $1 RETURNING *",
    [req.params.attendanceId]
  );
  if (updated.rowCount === 0) return res.status(404).json({ error: "Not found." });
  res.json({ ok: true });
}));
