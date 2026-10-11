// Adding time during an exam, for one student or for everyone sitting it.
//   * A student whose exam is running: their deadline moves later by the minutes added. Their
//     screen picks it up within about 15 seconds (the heartbeat carries the deadline).
//   * "Everyone": every running exam gets the minutes, and the exam keeps a bonus
//     (exams.bonus_minutes) that students who start later in the sitting also get, so nobody is
//     left out and nobody gets it twice.
// Added time may run past the exam window's closing time: it is an explicit lecturer decision.
// Every addition is kept in exam_time_additions with who did it and why.
import { pool } from "../db/pool.js";

let ready = null;
export function ensureAddTimeSchema() {
  if (!ready) {
    ready = pool
      .query(`
        ALTER TABLE exams ADD COLUMN IF NOT EXISTS bonus_minutes INTEGER NOT NULL DEFAULT 0;
        CREATE TABLE IF NOT EXISTS exam_time_additions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          exam_id UUID NOT NULL,
          session_id UUID,
          scope TEXT NOT NULL, -- 'student' | 'everyone'
          minutes INTEGER NOT NULL,
          reason TEXT NOT NULL,
          staff_id UUID,
          staff_name TEXT,
          sessions_affected INTEGER NOT NULL DEFAULT 0,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS exam_time_additions_exam_idx ON exam_time_additions (exam_id);
      `)
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  return ready;
}

function check({ minutes, reason }) {
  const m = Math.round(Number(minutes));
  if (!Number.isFinite(m) || m < 1 || m > 180) return { error: "Minutes must be between 1 and 180." };
  const why = String(reason || "").trim();
  if (why.length < 5) return { error: "Write the reason for adding time (a few words at least)." };
  if (why.length > 300) return { error: "Keep the reason under 300 characters." };
  return { m, why };
}

async function staffName(client, staff) {
  const r = await client.query(`SELECT full_name FROM staff WHERE id = $1`, [staff.staffId]);
  return r.rows[0]?.full_name || staff.email || "Staff";
}

// One student. Returns { result } or { error, status }.
export async function addTimeToSession(sessionId, staff, body) {
  await ensureAddTimeSchema();
  const v = check(body);
  if (v.error) return { error: v.error, status: 400 };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const cur = await client.query(`SELECT * FROM exam_sessions WHERE id = $1 FOR UPDATE`, [sessionId]);
    const s = cur.rows[0];
    if (!s) {
      await client.query("ROLLBACK");
      return { error: "Session not found.", status: 404 };
    }
    if (s.status === "submitted" || s.status === "auto_submitted") {
      await client.query("ROLLBACK");
      return { error: "This exam has already ended. Use Reinstate exam to reopen it with more time.", status: 409 };
    }
    if (s.status !== "in_progress" || !s.started_at || !s.deadline_at) {
      await client.query("ROLLBACK");
      return { error: "This student's exam is not running, so there is no clock to add time to.", status: 409 };
    }
    await client.query(`UPDATE exam_sessions SET deadline_at = deadline_at + ($2 * interval '1 minute') WHERE id = $1`, [sessionId, v.m]);
    const name = await staffName(client, staff);
    await client.query(
      `INSERT INTO exam_time_additions (exam_id, session_id, scope, minutes, reason, staff_id, staff_name, sessions_affected)
       VALUES ($1,$2,'student',$3,$4,$5,$6,1)`,
      [s.exam_id, sessionId, v.m, v.why, staff.staffId, name]
    );
    await client.query(
      `INSERT INTO proctor_events (session_id, event_type, severity, detail) VALUES ($1,'time_added','info',$2)`,
      [sessionId, `${name} added ${v.m} minute${v.m === 1 ? "" : "s"}: ${v.why}`]
    );
    await client.query("COMMIT");
    const fresh = await pool.query(`SELECT id, status, deadline_at, extra_minutes FROM exam_sessions WHERE id = $1`, [sessionId]);
    return { result: { session: fresh.rows[0] } };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Everyone sitting the exam. Returns { result } or { error, status }.
export async function addTimeToExam(exam, staff, body) {
  await ensureAddTimeSchema();
  const v = check(body);
  if (v.error) return { error: v.error, status: 400 };
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const running = await client.query(
      `UPDATE exam_sessions SET deadline_at = deadline_at + ($2 * interval '1 minute')
        WHERE exam_id = $1 AND status = 'in_progress' AND started_at IS NOT NULL AND deadline_at IS NOT NULL
        RETURNING id`,
      [exam.id, v.m]
    );
    // Students who start later in the sitting get the minutes at start (see /session/:id/start).
    await client.query(`UPDATE exams SET bonus_minutes = bonus_minutes + $2 WHERE id = $1`, [exam.id, v.m]);
    const name = await staffName(client, staff);
    const affected = running.rowCount;
    await client.query(
      `INSERT INTO exam_time_additions (exam_id, session_id, scope, minutes, reason, staff_id, staff_name, sessions_affected)
       VALUES ($1,NULL,'everyone',$2,$3,$4,$5,$6)`,
      [exam.id, v.m, v.why, staff.staffId, name, affected]
    );
    const detail = `${name} added ${v.m} minute${v.m === 1 ? "" : "s"} for everyone: ${v.why}`;
    for (const row of running.rows) {
      await client.query(`INSERT INTO proctor_events (session_id, event_type, severity, detail) VALUES ($1,'time_added','info',$2)`, [row.id, detail]);
    }
    await client.query("COMMIT");
    return { result: { minutes: v.m, running: running.rowCount } };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}
