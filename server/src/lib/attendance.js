// Live-lecture attendance.
//
// Rules (agreed with Uchay):
//   * Only LIVE lectures count. Watching a recording does not.
//   * A student is present if they stayed at least half of the lecture.
//   * A student's percentage = lectures present / lectures that actually took place.
//
// "Stayed" is measured with a heartbeat: the lecture page pings
// /lectures/attendance/:id/ping every ~30s while open, and each ping adds the
// time since the previous one (capped at 90s, so a closed tab stops counting
// and a missed ping doesn't). Time is only counted while the lecture is live.
import { pool } from "../db/pool.js";
import { ensureInclassSchema } from "./inclass.js";

export const PRESENT_FRACTION = 0.5;

// Adds the two columns the heartbeat needs. Safe to run on every start.
// The first time the columns appear, existing rows (which only have
// joined_at/left_at) get an estimate so past lectures are not all "absent".
export async function ensureAttendanceColumns() {
  const had = await pool.query(
    `SELECT 1 FROM information_schema.columns WHERE table_name = 'lecture_attendance' AND column_name = 'attended_seconds'`
  );
  await pool.query(`
    ALTER TABLE lecture_attendance ADD COLUMN IF NOT EXISTS attended_seconds INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE lecture_attendance ADD COLUMN IF NOT EXISTS last_seen_at TIMESTAMPTZ;
    -- Hybrid classes: 'online' (default) or 'in_room' (physically in the classroom).
    ALTER TABLE lecture_attendance ADD COLUMN IF NOT EXISTS attendance_mode TEXT NOT NULL DEFAULT 'online';
  `);
  if (had.rowCount === 0) {
    await pool.query(`
      UPDATE lecture_attendance a
         SET attended_seconds = GREATEST(0, EXTRACT(EPOCH FROM (
               COALESCE(a.left_at, l.ended_at, now()) - GREATEST(a.joined_at, l.started_at)))::int)
        FROM lectures l
       WHERE l.id = a.lecture_id AND l.kind = 'live' AND l.started_at IS NOT NULL
    `);
  }
}

// Heartbeat. Returns false if the attendance id is unknown.
export async function recordPing(attendanceId) {
  const r = await pool.query(
    `UPDATE lecture_attendance a
        SET attended_seconds = a.attended_seconds + CASE
              WHEN a.last_seen_at IS NOT NULL AND l.status = 'live'
              THEN LEAST(EXTRACT(EPOCH FROM (now() - a.last_seen_at)), 90)::int ELSE 0 END,
            last_seen_at = CASE WHEN l.status = 'live' THEN now() ELSE a.last_seen_at END,
            left_at = CASE WHEN l.status = 'live' THEN NULL ELSE a.left_at END
       FROM lectures l
      WHERE a.id = $1 AND l.id = a.lecture_id AND l.kind = 'live'`,
    [attendanceId]
  );
  return r.rowCount > 0;
}

// Lectures that actually took place: live (online) or held in class (2026-11-16), started and ended, at least a
// minute long. An in-class lecture's present students are those marked in lecture_marks (checked in with the code,
// ticked, or uploaded from Excel), by matric number.
async function lecturesThatHappened(courseId) {
  await ensureInclassSchema();
  const r = await pool.query(
    `SELECT id, title, started_at, ended_at, kind, class_type, recorded_after,
            EXTRACT(EPOCH FROM (ended_at - started_at))::int AS duration_s
       FROM lectures
      WHERE course_id = $1 AND kind IN ('live', 'inclass') AND status IN ('ended', 'ready')
        AND COALESCE(approval, '') NOT IN ('pending', 'rejected')
        AND started_at IS NOT NULL AND ended_at IS NOT NULL
        AND ended_at - started_at >= interval '1 minute'
      ORDER BY started_at`,
    [courseId]
  );
  return r.rows;
}

function isPresent(attendedSeconds, durationSeconds) {
  return Math.min(attendedSeconds, durationSeconds) >= PRESENT_FRACTION * durationSeconds;
}

export async function courseAttendance(courseId, { matricNumber = null } = {}) {
  const lectures = await lecturesThatHappened(courseId);
  const roster = await pool.query(
    `SELECT DISTINCT ON (matric_number) matric_number, full_name
       FROM course_roster
      WHERE course_id = $1 AND archived_at IS NULL
        AND ($2::text IS NULL OR matric_number = $2)
      ORDER BY matric_number`,
    [courseId, matricNumber]
  );
  const att = await pool.query(
    `SELECT s.matric_number, a.lecture_id, a.attended_seconds, a.attendance_mode,
            (l.ended_at IS NULL OR a.joined_at <= l.ended_at) AS joined_in_time
       FROM lecture_attendance a
       JOIN students s ON s.id = a.student_id
       JOIN lectures l ON l.id = a.lecture_id
      WHERE l.course_id = $1`,
    [courseId]
  );
  const marks = new Set(
    (await pool.query("SELECT m.matric_number, m.lecture_id FROM lecture_marks m JOIN lectures l ON l.id = m.lecture_id WHERE l.course_id = $1", [courseId])).rows.map(
      (m) => `${m.matric_number}|${m.lecture_id}`
    )
  );
  const seconds = new Map(att.rows.map((a) => [`${a.matric_number}|${a.lecture_id}`, a.attended_seconds]));
  // A student marked as in the classroom counts as present for the whole lecture, but only if they joined before it
  // ended (2026-11-17: opening the recording afterwards and choosing "I am in the classroom" used to count too).
  const inRoom = new Set(att.rows.filter((a) => a.attendance_mode === 'in_room' && a.joined_in_time).map((a) => `${a.matric_number}|${a.lecture_id}`));
  const students = roster.rows.map((s) => {
    const byLecture = {};
    let present = 0;
    for (const l of lectures) {
      const key = `${s.matric_number}|${l.id}`;
      const room = inRoom.has(key) || marks.has(key); // in the room (hybrid), or marked present at an in-class lecture
      const sec = room ? l.duration_s : seconds.get(key) || 0;
      const ok = room || isPresent(sec, l.duration_s);
      if (ok) present++;
      byLecture[l.id] = { present: ok, minutes: Math.round(Math.min(sec, l.duration_s) / 60) };
    }
    return {
      matricNumber: s.matric_number,
      fullName: s.full_name,
      present,
      total: lectures.length,
      percent: lectures.length ? Math.round((present / lectures.length) * 100) : null,
      byLecture,
    };
  });
  return {
    lectures: lectures.map((l) => ({ id: l.id, title: l.title, startedAt: l.started_at, durationMinutes: Math.round(l.duration_s / 60), held: l.kind === "inclass" ? "in class" : "online", classType: l.class_type || null, recordedAfter: !!l.recorded_after })),
    students,
  };
}
