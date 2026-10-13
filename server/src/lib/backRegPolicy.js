// Department policy on registering a course from an EARLIER period
// (earlier semester, session or level). The department head chooses:
//   standard        — today's rules, unchanged: an earlier semester of the
//                     current session once a later semester is confirmed;
//                     a course from an earlier session needs the student's
//                     own confirmed registration for that period.
//   current_only    — only the current semester's courses may be registered
//                     (a course the HOD ruled "not a carry-over" still may).
//   earlier_levels  — any earlier semester or level may be registered, for
//                     carry-overs and missed courses, as long as the
//                     student's CURRENT semester registration is confirmed
//                     (or the student is fee-exempt).
// A department with no choice made uses "standard", so nothing changes
// until an HOD picks something else.

import { pool } from "../db/pool.js";
import { semesterIsEarlier } from "./backTermCourse.js";

export const BACK_REG_POLICIES = ["standard", "current_only", "earlier_levels"];
export const CURRENT_ONLY_MESSAGE =
  "Your department only allows registering courses for the current semester. Ask your Head of Department if you need an earlier course.";

let ensuring = null;
export function ensureBackRegSchema() {
  if (!ensuring) {
    ensuring = pool
      .query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS back_registration_policy TEXT")
      .catch((err) => { ensuring = null; throw err; });
  }
  return ensuring;
}

function clean(p) {
  return BACK_REG_POLICIES.includes(p) ? p : "standard";
}

export async function loadDepartmentPolicy(departmentId) {
  if (!departmentId) return "standard";
  await ensureBackRegSchema();
  const r = await pool.query("SELECT back_registration_policy FROM departments WHERE id = $1", [departmentId]);
  return clean(r.rows[0]?.back_registration_policy);
}

export async function loadDepartmentPolicies(departmentIds) {
  const ids = [...new Set((departmentIds || []).filter(Boolean))];
  const map = new Map();
  if (!ids.length) return map;
  await ensureBackRegSchema();
  const r = await pool.query("SELECT id, back_registration_policy FROM departments WHERE id = ANY($1)", [ids]);
  for (const row of r.rows) map.set(row.id, clean(row.back_registration_policy));
  return map;
}

// The institution's own current session + term (null when not set).
export async function loadCurrentPeriod(institutionId) {
  const r = await pool.query(
    "SELECT id, current_term, created_at FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1",
    [institutionId]
  );
  const s = r.rows[0];
  return s && s.current_term ? { sessionId: s.id, sessionCreatedAt: s.created_at, term: s.current_term } : null;
}

// Is this course's period earlier than the current one?
export async function courseIsEarlier(db, course, current) {
  if (!current || !course.academic_session_id || !course.term) return false;
  let createdAt = null;
  if (course.academic_session_id !== current.sessionId) {
    const r = await db.query("SELECT created_at FROM academic_sessions WHERE id = $1", [course.academic_session_id]);
    createdAt = r.rows[0]?.created_at || null;
  }
  return semesterIsEarlier({ sessionId: course.academic_session_id, sessionCreatedAt: createdAt, term: course.term }, current);
}

export async function hasConfirmedCurrentTerm(db, studentId, current) {
  if (!current) return false;
  const r = await db.query(
    `SELECT 1 FROM semester_registrations
     WHERE student_id = $1 AND academic_session_id = $2 AND lower(term) = lower($3) AND status = 'confirmed' LIMIT 1`,
    [studentId, current.sessionId, current.term]
  );
  return r.rowCount > 0;
}

// Used by the course list so a blocked course can be greyed out up front.
export function blockedByPolicy(policy, isEarlier, course) {
  return policy === "current_only" && !!isEarlier && !course.not_carryover && !course.registered_at;
}
