// Mutual exclusivity between academic staff and the two non-academic
// offices — Accounts and Exams & Records (see DECISIONS.md "Academic
// staff exclusivity"). Confirmed with the user: neither an Accounts
// officer nor an Exams & Records officer can also be academic staff, and
// the reverse direction is blocked too — giving academic involvement to
// someone who already holds either office fails the same way.
//
// "Academic involvement" is read broadly (confirmed with the user, "any
// teaching involvement"): coordinating a course, being invited onto one
// as invigilator/co_lecturer, being HOD, or being Dean. Institution
// Coordinator and VC/Registrar flags are NOT academic involvement by
// this definition — those are governance roles, not teaching ones — so
// someone can hold Institution Coordinator or VC alongside Accounts or
// Exams & Records without conflict.

import { pool } from "../db/pool.js";

export async function hasAcademicInvolvement(institutionId, staffId) {
  const result = await pool.query(
    `SELECT 1 FROM courses WHERE institution_id = $1 AND coordinator_id = $2
     UNION ALL
     SELECT 1 FROM course_invigilators ci
       JOIN courses c ON c.id = ci.course_id
       WHERE c.institution_id = $1 AND ci.staff_id = $2
     UNION ALL
     SELECT 1 FROM departments WHERE institution_id = $1 AND head_staff_id = $2
     UNION ALL
     SELECT 1 FROM faculties WHERE institution_id = $1 AND dean_staff_id = $2
     LIMIT 1`,
    [institutionId, staffId]
  );
  return result.rowCount > 0;
}

export async function isNonAcademicOfficer(institutionId, staffId) {
  const result = await pool.query(
    "SELECT is_accounts, exams_records_office_id FROM staff WHERE id = $1 AND institution_id = $2",
    [staffId, institutionId]
  );
  const row = result.rows[0];
  if (!row) return false;
  return !!row.is_accounts || !!row.exams_records_office_id;
}

export const ACADEMIC_INVOLVEMENT_BLOCK_MESSAGE =
  "This staff already has academic involvement (coordinates or teaches a course, or is HOD/Dean) — Accounts and Exams & Records officers can't also be academic staff.";

export const NON_ACADEMIC_OFFICER_BLOCK_MESSAGE =
  "This staff is an Accounts or Exams & Records officer — those can't also be academic staff.";
