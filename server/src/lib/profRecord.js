// A Professional-programme student's FINAL subject results, expressed as course attempts so the existing
// CGPA, semester results, transcript eligibility and carry-over code can use them next to ordinary courses.
// Nothing here runs for a student with no final subject result, and it does nothing at all (no query error)
// when the subject tables have never been created.
//
// Each course of a subject becomes one attempt: its own course total, graded with the institution's bands.
// If the SUBJECT was failed, every course in it counts as the failing grade (the whole subject is repeated);
// if the subject was passed but a course fell below the course floor, that course keeps its (failing) total
// and shows as not passed (it must be cleared by resit).

const tablesExist = async (db) => (await db.query("SELECT to_regclass('public.subject_result_lines') IS NOT NULL AS ok")).rows[0].ok;

const bandOf = (bands, score) => bands.find((b) => score >= b.minScore && score <= b.maxScore) || null;
const failBand = (bands) => [...bands].sort((a, b) => a.gradePoint - b.gradePoint)[0] || null;

// Returns [{ courseId, code, title, creditUnits, term, sessionId, sessionName, sessionCreatedAt, courseCreatedAt,
//            caPercent, mainPercent, combined, letterGrade, gradePoint, passed, subjectCode, subjectOutcome }]
export async function professionalAttempts(db, institutionId, matricNumber, bands) {
  if (!bands.length || !(await tablesExist(db))) return [];
  const rows = (await db.query(
    `SELECT l.*, s.code AS subject_code
     FROM subject_result_lines l
     JOIN subject_programme_results r ON r.id = l.result_id AND r.status = 'final_approved'
     JOIN subject_offerings o ON o.id = r.offering_id
     JOIN subjects s ON s.id = o.subject_id
     WHERE o.institution_id = $1 AND upper(l.matric_number) = upper($2)`, [institutionId, matricNumber])).rows;
  if (rows.length === 0) return [];
  const ids = [...new Set(rows.flatMap((l) => (l.detail?.courses || []).map((c) => c.courseId)))];
  const meta = new Map();
  if (ids.length) {
    const cs = await db.query(
      `SELECT c.id, c.title, c.term, c.academic_session_id, c.created_at, a.name AS session_name, a.created_at AS session_created_at
       FROM courses c LEFT JOIN academic_sessions a ON a.id = c.academic_session_id WHERE c.id = ANY($1)`, [ids]);
    for (const c of cs.rows) meta.set(c.id, c);
  }
  const out = [];
  const F = failBand(bands);
  for (const l of rows) {
    const failedSubject = l.outcome === "fail";
    const resit = new Set(l.detail?.resitCourses || []);
    for (const c of l.detail?.courses || []) {
      if (c.total === null || c.total === undefined) continue; // an Incomplete line has nothing to grade
      const m = meta.get(c.courseId) || {};
      const band = failedSubject ? F : bandOf(bands, c.total);
      if (!band) continue;
      out.push({
        courseId: c.courseId, code: c.code, title: m.title || c.code, creditUnits: Number(c.credit || 1), term: m.term || null,
        sessionId: m.academic_session_id || null, sessionName: m.session_name || null, sessionCreatedAt: m.session_created_at || null, courseCreatedAt: m.created_at || null,
        caPercent: c.catPercent, mainPercent: l.main_percent === null ? null : Number(l.main_percent), combined: failedSubject ? c.total : c.total,
        letterGrade: band.letterGrade, gradePoint: band.gradePoint,
        passed: !failedSubject && !resit.has(c.code) && band.gradePoint > 0,
        subjectCode: l.subject_code, subjectOutcome: l.outcome,
      });
    }
  }
  return out;
}

// courseId -> passed (true/false), for courses covered by a final subject result.
export async function professionalCourseStates(db, institutionId, matricNumber, bands) {
  const m = new Map();
  for (const a of await professionalAttempts(db, institutionId, matricNumber, bands)) m.set(a.courseId, a.passed);
  return m;
}
