// Student-status guard (see DECISIONS.md "Student status guard: locking
// non-active records"). Confirmed with Uchay: block every roster-
// mutating route — course registration, semester registration, roster
// upload/edit, drop requests, grade edits — for a student whose status
// is 'graduated', 'suspended', or 'withdrawn', so those statuses
// actually lock the record (PLATFORM_BLUEPRINT.md §7) instead of being
// a label nobody enforces.
//
// 'on_probation' is deliberately NOT blocked — probation is a standing
// warning, not a finished/frozen record the way the other three are; a
// probationary student still has to register for and pass courses to
// get off probation, so locking their roster would be self-defeating.
//
// Scoped strictly per (institution_id, matric_number) / per student_id
// — a brand-new admission (e.g. a BSc graduate going on to an MSc)
// always gets a NEW students row under a NEW matric number, starting
// 'active' by default (see routes/hod.js's admission-approval INSERT),
// so graduating from one programme never blocks enrolling in another —
// they're different rows entirely, not the same record reactivated.
//
// course_roster.matric_number has no FK to students (a roster row can
// exist before any students row does — e.g. freshly imported ahead of
// the student's first login). Absence of a students row is treated as
// "nothing to block" here, not as inactive, since there's nothing to
// lock yet.

import { pool } from "../db/pool.js";

const BLOCKED_STATUSES = new Set(["graduated", "suspended", "withdrawn"]);

const STATUS_MESSAGES = {
  graduated: "This student has graduated — their record is locked.",
  suspended: "This student is suspended — their record is locked.",
  withdrawn: "This student has withdrawn — their record is locked.",
};

function blockError(status) {
  return Object.assign(
    new Error(STATUS_MESSAGES[status] || `This student's record is locked (status: ${status}).`),
    { status: 409 }
  );
}

// Throws (409) if this (institution, matric number) pair currently
// resolves to a blocked status. Does nothing if there's no students row
// yet at all (see module comment) — callers don't need to special-case
// that themselves.
export async function assertMatricActive(institutionId, matricNumber, client = pool) {
  const res = await client.query(
    "SELECT status FROM students WHERE institution_id = $1 AND matric_number = $2",
    [institutionId, matricNumber]
  );
  const status = res.rows[0]?.status;
  if (status && BLOCKED_STATUSES.has(status)) throw blockError(status);
}

// Same check by student_id — for routes that already have it in scope
// (semester registration, exam sessions) so they don't need a second
// matric-number round trip.
export async function assertStudentIdActive(studentId, client = pool) {
  if (!studentId) return; // nothing to check against — let the caller's own 404 handle a missing student
  const res = await client.query("SELECT status FROM students WHERE id = $1", [studentId]);
  const status = res.rows[0]?.status;
  if (status && BLOCKED_STATUSES.has(status)) throw blockError(status);
}

// Non-throwing variant for bulk routes (roster import, bulk restore)
// that need to skip-and-report rather than fail the whole batch — see
// DECISIONS.md. Returns true if this matric number is currently
// blocked (so the caller can tally/skip it), false otherwise.
export async function isMatricBlocked(institutionId, matricNumber, client = pool) {
  const res = await client.query(
    "SELECT status FROM students WHERE institution_id = $1 AND matric_number = $2",
    [institutionId, matricNumber]
  );
  const status = res.rows[0]?.status;
  return !!(status && BLOCKED_STATUSES.has(status));
}
