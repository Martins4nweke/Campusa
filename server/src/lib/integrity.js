import { pool } from "../db/pool.js";

const FLAG_THRESHOLD = 3; // flagged after this many still-counting flag-severity events

// Single source of truth for turning a session's event history into its
// integrity_status, used both when a new event comes in (proctor.js) and
// when a staff member resolves a contested one (staff.js) — an accepted
// appeal stops counting, which can pull a session back down a level.
export async function recomputeIntegrity(sessionId) {
  const counts = await pool.query(
    `SELECT severity, count(*) FROM proctor_events
     WHERE session_id = $1 AND NOT (status = 'resolved' AND resolution = 'accepted')
     GROUP BY severity`,
    [sessionId]
  );
  const bySeverity = Object.fromEntries(counts.rows.map((r) => [r.severity, Number(r.count)]));
  const flagCount = bySeverity.flag || 0;
  const warnCount = bySeverity.warn || 0;

  let integrity = "clean";
  if (flagCount >= FLAG_THRESHOLD) integrity = "flagged";
  else if (flagCount > 0 || warnCount >= 2) integrity = "watch";

  const updated = await pool.query(
    "UPDATE exam_sessions SET integrity_status = $1 WHERE id = $2 RETURNING *",
    [integrity, sessionId]
  );
  return updated.rows[0];
}
