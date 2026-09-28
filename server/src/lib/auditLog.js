// Phase 7 audit log (see DECISIONS.md "Phase 7: audit log" and
// db/schema.sql's audit_log comment for the full design reasoning).
// `recordActivity` is the ONLY way anything writes to audit_log —
// every mutating route this covers calls it right alongside (never
// instead of) its normal work, in the same request, so a failure here
// never blocks the actual action. Errors are swallowed on purpose
// (logged to stderr, nothing thrown) — an audit-log write failing is
// never a reason to fail the underlying result edit/approval/whatever
// it's recording; it just means that one entry didn't get recorded.
import { pool } from "../db/pool.js";

/**
 * @param {object} p
 * @param {string} p.institutionId
 * @param {string|null} [p.actorStaffId]
 * @param {string} [p.actorName] - denormalized; falls back to a DB lookup by actorStaffId if omitted
 * @param {string} p.actorRole - free-text role label at the moment of the action (see schema comment)
 * @param {string} p.action - e.g. "result.score_edit"
 * @param {string} p.entityType - e.g. "course"
 * @param {string|null} [p.entityId]
 * @param {string|null} [p.matricNumber]
 * @param {object|null} [p.before]
 * @param {object|null} [p.after]
 * @param {string|null} [p.reason]
 */
export async function recordActivity(p) {
  try {
    let actorName = p.actorName;
    if (!actorName && p.actorStaffId) {
      const res = await pool.query("SELECT full_name FROM staff WHERE id = $1", [p.actorStaffId]);
      actorName = res.rows[0]?.full_name || null;
    }
    await pool.query(
      `INSERT INTO audit_log
         (institution_id, actor_staff_id, actor_name, actor_role, action, entity_type, entity_id, matric_number, before_value, after_value, reason)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [
        p.institutionId,
        p.actorStaffId || null,
        actorName || null,
        p.actorRole,
        p.action,
        p.entityType,
        p.entityId || null,
        p.matricNumber || null,
        p.before != null ? JSON.stringify(p.before) : null,
        p.after != null ? JSON.stringify(p.after) : null,
        p.reason || null,
      ]
    );
  } catch (err) {
    // Best-effort — see file comment. Logged so a systemic problem
    // (e.g. a bad migration) is still visible in server logs even
    // though it never surfaces to the user.
    console.error("audit_log write failed:", err.message);
  }
}
