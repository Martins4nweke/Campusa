// Reinstating an auto-submitted exam. A lecturer (anyone who can monitor the exam) can
// reopen an exam that ended automatically, for any reason: a network drop, a phone call,
// or a decision on review. A written reason is required and every reinstatement is kept
// in exam_reinstatements as a permanent audit record.
//
// What it does:
//   * the exam goes back to in_progress, with the time the student had left when it was
//     cut off (plus any extra minutes the lecturer adds);
//   * the answers are un-submitted so the student carries on where they stopped;
//   * optionally the strike counters are reset (events get cleared_at, so the rules that
//     count tab switches, gaze and fullscreen exits start again). The violation records
//     themselves are never deleted: they stay as evidence.
import { pool } from "../db/pool.js";

let ready = null;
export function ensureReinstateSchema() {
  if (!ready) {
    ready = pool
      .query(`
        ALTER TABLE proctor_events ADD COLUMN IF NOT EXISTS cleared_at TIMESTAMPTZ;
        CREATE TABLE IF NOT EXISTS exam_reinstatements (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          session_id UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
          staff_id UUID,
          staff_name TEXT,
          reason TEXT NOT NULL,
          extra_minutes INTEGER NOT NULL DEFAULT 0,
          strikes_reset BOOLEAN NOT NULL DEFAULT false,
          minutes_granted INTEGER,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS exam_reinstatements_session_idx ON exam_reinstatements (session_id);
      `)
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  return ready;
}

// Returns { session } or { error, status }.
export async function reinstateSession(sessionId, staff, { reason, extraMinutes, resetStrikes }) {
  await ensureReinstateSchema();
  const why = String(reason || "").trim();
  if (why.length < 5) return { error: "Write the reason for reinstating this exam (a few words at least).", status: 400 };
  if (why.length > 500) return { error: "Keep the reason under 500 characters.", status: 400 };
  const extra = Math.round(Number(extraMinutes || 0));
  if (!Number.isFinite(extra) || extra < 0 || extra > 120) return { error: "Extra minutes must be between 0 and 120.", status: 400 };

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cur = await client.query(`SELECT * FROM exam_sessions WHERE id = $1 FOR UPDATE`, [sessionId]);
    const s = cur.rows[0];
    if (!s) {
      await client.query("ROLLBACK");
      return { error: "Session not found.", status: 404 };
    }
    if (s.status !== "auto_submitted") {
      await client.query("ROLLBACK");
      return { error: "Only an exam that was submitted automatically can be reinstated.", status: 409 };
    }
    // The time the student still had when the exam was cut off.
    const leftMs = s.deadline_at && s.submitted_at ? Math.max(0, new Date(s.deadline_at).getTime() - new Date(s.submitted_at).getTime()) : 0;
    const grantMs = leftMs + extra * 60_000;
    if (grantMs < 60_000) {
      await client.query("ROLLBACK");
      return {
        error: "This exam had no time left when it ended. Add extra minutes (for example 10) to reinstate it.",
        status: 400,
      };
    }
    const newDeadline = new Date(Date.now() + grantMs);
    await client.query(
      `UPDATE answers SET submitted = false, auto_submitted = false WHERE session_id = $1 AND auto_submitted = true`,
      [sessionId]
    );
    const upd = await client.query(
      `UPDATE exam_sessions
          SET status = 'in_progress', submitted_at = NULL, deadline_at = $2,
              last_heartbeat_at = now(), connection_status = 'connected'
        WHERE id = $1 RETURNING *`,
      [sessionId, newDeadline.toISOString()]
    );
    let cleared = 0;
    if (resetStrikes) {
      const c = await client.query(
        `UPDATE proctor_events SET cleared_at = now()
          WHERE session_id = $1 AND cleared_at IS NULL AND event_type IN ('tab_switch','gaze_away','fullscreen_exit')`,
        [sessionId]
      );
      cleared = c.rowCount;
    }
    const nameRes = await client.query(`SELECT full_name FROM staff WHERE id = $1`, [staff.staffId]);
    const staffName = nameRes.rows[0]?.full_name || staff.email || "Staff";
    const minutes = Math.round(grantMs / 60_000);
    await client.query(
      `INSERT INTO exam_reinstatements (session_id, staff_id, staff_name, reason, extra_minutes, strikes_reset, minutes_granted)
       VALUES ($1,$2,$3,$4,$5,$6,$7)`,
      [sessionId, staff.staffId, staffName, why, extra, !!resetStrikes, minutes]
    );
    await client.query(
      `INSERT INTO proctor_events (session_id, event_type, severity, detail) VALUES ($1, 'exam_reinstated', 'info', $2)`,
      [
        sessionId,
        `Reinstated by ${staffName}: ${why} (${minutes} min given${extra ? `, including ${extra} extra` : ""}; ${resetStrikes ? `${cleared} strike record(s) reset` : "strikes kept"}).`,
      ]
    );
    await client.query("COMMIT");
    return { session: upd.rows[0] };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
