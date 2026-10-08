// Scratch/Standard working mode and permission breaks.
//
// Rules (agreed with Uchay):
//   * Lecturer decides per exam whether Scratch is allowed (exams.scratch_allowed).
//   * Standard = MCQs and essays typed. Scratch = only the essays, grouped, for
//     pen-and-paper work; the student switches back with "Standard".
//   * In Scratch the student picks LEFT or RIGHT once (fixed): looking that way
//     is not flagged, looking the other way still is.
//   * Breaks: at most 2, up to 10 minutes each, duration as requested. An
//     invigilator approves; proctoring pauses; the exam clock keeps running.
//     The student presses "I'm back"; going past the approved time auto-submits.
import { pool } from "../db/pool.js";

export const MAX_BREAKS = 2;
export const MAX_BREAK_MINUTES = 10;
export const BREAK_GRACE_MS = 10_000; // network slack before an overrun auto-submits

let ready = null;
export function ensureExamModeSchema() {
  if (!ready) {
    ready = pool
      .query(`SELECT 1 FROM information_schema.columns WHERE table_name = 'exams' AND column_name = 'scratch_allowed'`)
      .then(async (had) => {
        await pool.query(`
        ALTER TABLE exams ADD COLUMN IF NOT EXISTS scratch_allowed BOOLEAN NOT NULL DEFAULT false;
        ALTER TABLE exams ADD COLUMN IF NOT EXISTS scratch_scan_minutes INTEGER NOT NULL DEFAULT 5;
        ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS work_mode TEXT NOT NULL DEFAULT 'standard';
        ALTER TABLE exam_sessions ADD COLUMN IF NOT EXISTS scratch_side TEXT;
        CREATE TABLE IF NOT EXISTS exam_breaks (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          session_id UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
          minutes INTEGER NOT NULL,
          status TEXT NOT NULL DEFAULT 'pending', -- pending | approved | denied | cancelled | ended | overrun
          requested_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          decided_at TIMESTAMPTZ,
          decided_by UUID,
          approved_until TIMESTAMPTZ,
          ended_at TIMESTAMPTZ
        );
        CREATE INDEX IF NOT EXISTS exam_breaks_session_idx ON exam_breaks (session_id);
      `);
        // Voice evidence: recording a playable clip is the default. First time
        // only, existing exams on the old default ("log only") are switched over;
        // a lecturer can still pick "Log only" for an exam afterwards.
        const vd = await pool.query(
          `SELECT column_default FROM information_schema.columns WHERE table_name = 'exams' AND column_name = 'voice_evidence_mode'`
        );
        if (!String(vd.rows[0]?.column_default || "").includes("record_clip")) {
          await pool.query(`ALTER TABLE exams ALTER COLUMN voice_evidence_mode SET DEFAULT 'record_clip'`);
          await pool.query(`UPDATE exams SET voice_evidence_mode = 'record_clip' WHERE voice_evidence_mode = 'alert_only'`);
        }
        // First time only: exams where the lecturer had already switched on
        // "Allow scratch paper" keep that permission.
        if (had.rowCount === 0) {
          await pool.query(`UPDATE exams SET scratch_allowed = true WHERE gaze_lockout_relaxed = true`);
        }
      })
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  return ready;
}

// Same writes as POST /session/:id/submit, usable from a background sweep.
export async function submitSession(sessionId, auto, note) {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE answers SET submitted = true, auto_submitted = $2 WHERE session_id = $1 AND submitted = false`,
      [sessionId, auto]
    );
    const updated = await client.query(
      `UPDATE exam_sessions SET status = $2, submitted_at = now()
        WHERE id = $1 AND status = 'in_progress' RETURNING *`,
      [sessionId, auto ? "auto_submitted" : "submitted"]
    );
    if (updated.rowCount) {
      await client.query(
        `INSERT INTO proctor_events (session_id, event_type, severity, detail) VALUES ($1, 'exam_submitted', 'info', $2)`,
        [sessionId, note || (auto ? "Exam auto-submitted" : "Exam submitted")]
      );
    }
    await client.query("COMMIT");
    return updated.rows[0] || null;
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}

// Is this session inside an approved break right now? (Proctoring is paused.)
export async function activeBreak(sessionId) {
  await ensureExamModeSchema();
  const r = await pool.query(
    `SELECT * FROM exam_breaks WHERE session_id = $1 AND status = 'approved' AND ended_at IS NULL LIMIT 1`,
    [sessionId]
  );
  return r.rows[0] || null;
}

// Background sweep: a break that ran past its approved time (plus slack) ends
// the exam. Works even if the student closed the tab.
export async function sweepBreakOverruns() {
  try {
    await ensureExamModeSchema();
    const late = await pool.query(
      `UPDATE exam_breaks b SET status = 'overrun', ended_at = now()
         FROM exam_sessions s
        WHERE b.session_id = s.id AND b.status = 'approved' AND b.ended_at IS NULL
          AND s.status = 'in_progress'
          AND b.approved_until < now() - ($1 || ' milliseconds')::interval
        RETURNING b.session_id, b.minutes`,
      [BREAK_GRACE_MS]
    );
    for (const row of late.rows) {
      await submitSession(row.session_id, true, `Exam auto-submitted: the ${row.minutes}-minute break was exceeded`);
    }
  } catch (err) {
    console.error("Break overrun sweep failed:", err.message);
  }
}
