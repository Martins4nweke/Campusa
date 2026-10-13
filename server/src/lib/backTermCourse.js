// Late registration of an EARLIER-term course (carry-over / did-not-sit).
//
// Semester registration is per (session, term), and course registration
// used to require a confirmed semester registration for the course's OWN
// term. That meant a student in the second semester could never register
// a first-semester course they failed or skipped. The rule here: if the
// student's semester registration for a LATER term of the same session is
// confirmed, an earlier-term course of that session may still be
// registered (the coordinator's roster, approval status and registration
// deadline all still apply). Unknown term names never relax the gate.

const RANKS = [
  [1, ["first", "1st", "1", "harmattan", "fall", "autumn"]],
  [2, ["second", "2nd", "2", "rain", "spring"]],
  [3, ["third", "3rd", "3", "summer"]],
  [4, ["fourth", "4th", "4"]],
];

export function termRank(term) {
  const t = String(term || "").trim().toLowerCase().replace(/\s*(semester|term|trimester|quarter)$/, "");
  for (const [rank, names] of RANKS) if (names.includes(t)) return rank;
  return null;
}

export async function hasConfirmedLaterTerm(pool, studentId, sessionId, courseTerm) {
  const courseRank = termRank(courseTerm);
  if (courseRank == null) return false;
  const res = await pool.query(
    `SELECT term FROM semester_registrations
     WHERE student_id = $1 AND academic_session_id = $2 AND status = 'confirmed'`,
    [studentId, sessionId]
  );
  return res.rows.some((r) => {
    const rank = termRank(r.term);
    return rank != null && rank > courseRank;
  });
}

// Is the course's semester earlier than the institution's current one?
// Different sessions: by when the sessions were created. Same session:
// by term order, and only when both terms are recognised.
export function semesterIsEarlier(course, current) {
  if (!course || !current) return false;
  if (course.sessionId && current.sessionId && course.sessionId !== current.sessionId) {
    const a = course.sessionCreatedAt ? new Date(course.sessionCreatedAt).getTime() : NaN;
    const b = current.sessionCreatedAt ? new Date(current.sessionCreatedAt).getTime() : NaN;
    return Number.isFinite(a) && Number.isFinite(b) && a < b;
  }
  const ra = termRank(course.term);
  const rb = termRank(current.term);
  return ra != null && rb != null && ra < rb;
}
