// A course code is used once per institution. When someone tries to create a course that already
// exists, tell them who coordinates it instead of making a second copy.
import { pool } from "../db/pool.js";

// Matches "PHT 821", "pht821" and " PHT  821 " as the same course.
export async function findExistingCourse(institutionId, code) {
  const r = await pool.query(
    `SELECT c.id, c.code, c.title, c.archived_at, c.academic_session_id,
            s.full_name AS coordinator_name, s.email AS coordinator_email
     FROM courses c LEFT JOIN staff s ON s.id = c.coordinator_id
     WHERE c.institution_id = $1
       AND upper(regexp_replace(c.code, '\\s', '', 'g')) = upper(regexp_replace($2, '\\s', '', 'g'))
     ORDER BY (c.archived_at IS NULL) DESC, c.created_at DESC
     LIMIT 1`,
    [institutionId, String(code || "")]
  );
  return r.rows[0] || null;
}

export function duplicateCourseMessage(existing, requestedSessionId) {
  const who = existing.coordinator_name
    ? `${existing.coordinator_name}${existing.coordinator_email ? ` (${existing.coordinator_email})` : ""} is its coordinator`
    : "it has no coordinator yet - ask your HOD";
  const archived = existing.archived_at ? " It has been archived." : "";
  const newSession =
    requestedSessionId && existing.academic_session_id && requestedSessionId !== existing.academic_session_id
      ? " To run it in another session, its coordinator can open it for that session."
      : "";
  return `This course already exists: ${existing.code} - ${existing.title}. ${who}.${archived}${newSession} Ask the coordinator to add you to it instead of creating it again.`;
}