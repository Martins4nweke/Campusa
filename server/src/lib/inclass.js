// Lectures held in class (2026-11-16, part 1 of "lecture delivery"). See DECISIONS.md.
//
// A lecturer starts an in-class lecture on their phone; Varsitor records the start time and shows a 6-digit check-in
// code that changes every minute. Students on the course type it (or scan the QR) in their portal to mark themselves
// present. "End lecture" records the end time: the lecture then counts as held, for its real length. Students without a
// phone, or a lecture held before this existed, can be ticked by name or uploaded from the Excel template (pre-filled
// with the course's students); those lectures are labelled "recorded after the lecture". Attendance for in-class
// lectures is kept by matric number (lecture_marks), so students without a Varsitor account still count.
import crypto from "node:crypto";
import { pool } from "../db/pool.js";

export const CODE_STEP_MS = 60000; // the code changes every minute
export const EDIT_DAYS = 7; // a lecture's attendance can be changed for 7 days after it ends; then ask the HOD
export const MAX_LIVE_HOURS = 4; // an in-class lecture nobody ended closes by itself after 4 hours
export const AUTO_END_HOURS = 2; // ... and then counts 2 hours (the usual length), marked "ended automatically"
export const CLASS_TYPES = ["lecture", "practical", "tutorial", "clinical"];

let ready = null;
export function ensureInclassSchema() {
  if (!ready) {
    ready = (async () => {
      // lectures.kind gains 'inclass' (only rewritten once: adding a CHECK re-reads the table).
      const c = await pool.query("SELECT pg_get_constraintdef(oid) AS def FROM pg_constraint WHERE conname = 'lectures_kind_check'");
      if (!c.rows[0] || !c.rows[0].def.includes("inclass")) {
        await pool.query("ALTER TABLE lectures DROP CONSTRAINT IF EXISTS lectures_kind_check");
        await pool.query("ALTER TABLE lectures ADD CONSTRAINT lectures_kind_check CHECK (kind IN ('live', 'recorded', 'inclass'))");
      }
      await pool.query(`
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS class_type TEXT;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS venue TEXT;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS checkin_secret TEXT;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS recorded_after BOOLEAN NOT NULL DEFAULT false;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS auto_ended BOOLEAN NOT NULL DEFAULT false;
        -- part 2: late entries waiting for the HOD, attendance reopened by the HOD, where the lecture was started
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS approval TEXT;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS marks_unlocked_until TIMESTAMPTZ;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS geo_lat DOUBLE PRECISION;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS geo_lng DOUBLE PRECISION;
        CREATE TABLE IF NOT EXISTS inclass_late_requests (
          id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          lecture_id    UUID NOT NULL UNIQUE REFERENCES lectures(id) ON DELETE CASCADE,
          reason        TEXT NOT NULL,
          requested_by  UUID REFERENCES staff(id) ON DELETE SET NULL,
          status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
          decided_by    UUID REFERENCES staff(id) ON DELETE SET NULL,
          decided_at    TIMESTAMPTZ,
          note          TEXT,
          created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS lecture_marks (
          lecture_id     UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
          matric_number  TEXT NOT NULL,
          source         TEXT NOT NULL CHECK (source IN ('code', 'tick', 'excel')),
          marked_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
          marked_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (lecture_id, matric_number)
        );
        CREATE TABLE IF NOT EXISTS lecture_mark_log (
          id             BIGSERIAL PRIMARY KEY,
          lecture_id     UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
          matric_number  TEXT NOT NULL,
          action         TEXT NOT NULL,
          source         TEXT,
          by_staff       UUID REFERENCES staff(id) ON DELETE SET NULL,
          at             TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS lecture_mark_log_lecture_idx ON lecture_mark_log (lecture_id, at);
        CREATE INDEX IF NOT EXISTS lectures_inclass_live_idx ON lectures (course_id) WHERE kind = 'inclass' AND status = 'live';
      `);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

// The code for a lecture at a moment: 6 digits from the lecture's own secret and the current minute.
export function codeAt(secret, ms = Date.now()) {
  const step = Math.floor(ms / CODE_STEP_MS);
  const h = crypto.createHmac("sha256", String(secret)).update(String(step)).digest();
  return String(h.readUInt32BE(0) % 1000000).padStart(6, "0");
}
// A code typed now is accepted if it is this minute's or the previous minute's (people need a moment to type it).
export function codeMatches(secret, typed, ms = Date.now()) {
  const t = String(typed || "").replace(/\D/g, "");
  return t.length === 6 && (t === codeAt(secret, ms) || t === codeAt(secret, ms - CODE_STEP_MS));
}
export const secondsLeft = (ms = Date.now()) => Math.ceil((CODE_STEP_MS - (ms % CODE_STEP_MS)) / 1000);
export const newSecret = () => crypto.randomBytes(16).toString("hex");

// In-class lectures left running close by themselves (counted as the usual 2 hours, marked "ended automatically").
export async function closeForgottenInclass() {
  await ensureInclassSchema();
  await pool.query(
    `UPDATE lectures SET status = 'ended', auto_ended = true,
            ended_at = started_at + make_interval(hours => $2)
      WHERE kind = 'inclass' AND status = 'live' AND started_at < now() - make_interval(hours => $1)`,
    [MAX_LIVE_HOURS, AUTO_END_HOURS]
  );
}

// May this lecture's attendance still be changed? While it runs, and for 7 days after it ends, or while the HOD has
// reopened it. Not while a late entry waits for the HOD, nor after the HOD rejected it.
export function editable(lecture) {
  if (lecture.approval === "pending" || lecture.approval === "rejected") return false;
  if (lecture.status === "live") return true;
  if (lecture.marks_unlocked_until && new Date(lecture.marks_unlocked_until).getTime() > Date.now()) return true;
  const end = lecture.ended_at ? new Date(lecture.ended_at).getTime() : 0;
  return end > 0 && Date.now() - end <= EDIT_DAYS * 86400000;
}

// The course's students (the same list the attendance sheet uses).
export async function rosterOf(courseId) {
  const r = await pool.query(
    `SELECT DISTINCT ON (matric_number) matric_number, full_name
       FROM course_roster WHERE course_id = $1 AND archived_at IS NULL
      ORDER BY matric_number`,
    [courseId]
  );
  return r.rows;
}
export const normMatric = (m) => String(m || "").trim().toUpperCase().replace(/\s+/g, "");

// Sets who was present, from a full list or from changes. Logs each addition and removal.
// add / remove: matric numbers. Returns { added, removed }.
export async function changeMarks(lectureId, { add = [], remove = [] }, source, staffId) {
  const client = await pool.connect();
  let added = 0;
  let removed = 0;
  try {
    await client.query("BEGIN");
    for (const m of add) {
      const r = await client.query(
        "INSERT INTO lecture_marks (lecture_id, matric_number, source, marked_by) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING",
        [lectureId, m, source, staffId || null]
      );
      if (r.rowCount) {
        added += 1;
        await client.query("INSERT INTO lecture_mark_log (lecture_id, matric_number, action, source, by_staff) VALUES ($1,$2,'added',$3,$4)", [lectureId, m, source, staffId || null]);
      }
    }
    for (const m of remove) {
      const r = await client.query("DELETE FROM lecture_marks WHERE lecture_id = $1 AND matric_number = $2", [lectureId, m]);
      if (r.rowCount) {
        removed += 1;
        await client.query("INSERT INTO lecture_mark_log (lecture_id, matric_number, action, source, by_staff) VALUES ($1,$2,'removed',$3,$4)", [lectureId, m, source, staffId || null]);
      }
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  return { added, removed };
}

// "Present" values in the Excel template: Y, Yes, P, Present, 1, X, True, a tick. Anything else (N, blank) is absent.
export const isPresentValue = (v) => /^(y|yes|p|present|1|x|true|✓|✔)$/i.test(String(v ?? "").trim());
