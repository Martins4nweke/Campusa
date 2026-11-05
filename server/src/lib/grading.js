// Institution-configurable grading scale + degree-classification
// thresholds, and the CGPA roll-up that uses them (see PLATFORM_BLUEPRINT.md
// §5/§8 item 2, DECISIONS.md "Phase 6 — grading scale"). Confirmed with the
// user: the score bands and classification cutoffs vary institution to
// institution and are configured by the Institution Coordinator (see
// routes/institutionAdmin.js's grading routes); the CGPA formula itself
// (credit-weighted average) is fixed platform-wide, not configurable.

import { pool } from "../db/pool.js";
import { courseGradesSummary } from "../routes/grading.js";
import { professionalAttempts, professionalCourseStates } from "./profRecord.js";

export async function getGradeBands(institutionId, client = pool) {
  const result = await client.query(
    "SELECT letter_grade, min_score, max_score, grade_point FROM institution_grade_bands WHERE institution_id = $1 ORDER BY min_score DESC",
    [institutionId]
  );
  return result.rows.map((r) => ({
    letterGrade: r.letter_grade,
    minScore: Number(r.min_score),
    maxScore: Number(r.max_score),
    gradePoint: Number(r.grade_point),
  }));
}

export async function getClassifications(institutionId) {
  const result = await pool.query(
    "SELECT label, min_cgpa, max_cgpa FROM institution_degree_classifications WHERE institution_id = $1 ORDER BY min_cgpa DESC",
    [institutionId]
  );
  return result.rows.map((r) => ({
    label: r.label,
    minCgpa: Number(r.min_cgpa),
    maxCgpa: r.max_cgpa == null ? null : Number(r.max_cgpa),
  }));
}

// score is the combined 0-100 percentage courseGradesSummary computes
// (CA% + Main%). Returns null if no band covers it (e.g. bands not
// configured yet, or gaps in the ranges the admin defined).
export function scoreToGrade(bands, score) {
  const band = bands.find((b) => score >= b.minScore && score <= b.maxScore);
  return band ? { letterGrade: band.letterGrade, gradePoint: band.gradePoint } : null;
}

export function cgpaToClassification(classifications, cgpa) {
  if (cgpa == null) return null;
  const match = classifications.find((c) => cgpa >= c.minCgpa && (c.maxCgpa == null || cgpa <= c.maxCgpa));
  return match ? match.label : null;
}

// Statuses that count toward CGPA — "the moment HOD approves" through
// final sign-off, but NOT while a course is currently bounced back for
// correction (dean_returned/exams_records_returned/registrar_returned/
// hod_returned/draft/submitted_to_hod) — see PLATFORM_BLUEPRINT.md §5.
// pending_exams_records added with the Exams & Records ratification gate
// (see DECISIONS.md "Exams and Records office") — a course sitting there
// is HOD- and Dean-approved, so it still counts.
const CGPA_COUNTABLE_STATUSES = ["pending_dean", "pending_exams_records", "pending_registrar", "final_approved"];

// Recomputes and persists CGPA for every student on `course`'s roster —
// call this after ANY change to a course's result_status (approval,
// return, or a later edit that keeps it in an approved state), since a
// student's CGPA can depend on several courses across several
// departments, not just this one. Takes the already-loaded course row
// (needs at least id/institution_id/credit_units/ca_weight_percent) and
// an optional `client` (a checked-out transactional client) so this can
// run inside the same transaction as the approval that triggered it;
// falls back to the shared pool otherwise.
export async function recomputeCgpaForRoster(course, client = pool) {
  const rosterRes = await client.query("SELECT matric_number FROM course_roster WHERE course_id = $1", [course.id]);
  for (const { matric_number: matricNumber } of rosterRes.rows) {
    await recomputeStudentCgpa({ institutionId: course.institution_id, matricNumber }, client);
  }
}

async function recomputeStudentCgpa({ institutionId, matricNumber }, client = pool) {
  const bands = await getGradeBands(institutionId, client);
  if (!bands.length) return; // not configured yet — nothing to compute, leave cgpa as-is

  // Carry-over/re-sit CGPA policy (see DECISIONS.md "Carry-over CGPA
  // policy") — a repeated course code (a failed course retaken in a
  // later session) is a separate `courses` row (courses are unique per
  // institution+code+session), so it already shows up here as another
  // attempt on the roster with no special-casing needed. What differs
  // by institution is whether every attempt counts (Nigerian norm at
  // most universities — UNILAG/UNN/OAU-style) or only the best one
  // replaces the rest (some federal universities/postgrad). Default
  // 'average_all' is a no-op vs. the old unconditional-summing code.
  const policyRes = await client.query(
    "SELECT carryover_cgpa_policy FROM institutions WHERE id = $1",
    [institutionId]
  );
  const policy = policyRes.rows[0]?.carryover_cgpa_policy || "average_all";

  const coursesRes = await client.query(
    `SELECT c.* FROM courses c
     JOIN course_roster cr ON cr.course_id = c.id
     WHERE cr.matric_number = $1 AND c.institution_id = $2
       AND c.result_status = ANY($3)`,
    [matricNumber, institutionId, CGPA_COUNTABLE_STATUSES]
  );

  // Resolve every attempt's own grade first (attempt-level), then decide
  // which attempts actually count toward the CGPA based on policy.
  const attempts = [];
  for (const course of coursesRes.rows) {
    const summary = await courseGradesSummary(course);
    const own = summary.find((s) => s.matricNumber === matricNumber);
    if (!own) continue;
    const grade = scoreToGrade(bands, own.combined);
    if (!grade) continue; // combined score fell outside every configured band
    attempts.push({ code: course.code, creditUnits: Number(course.credit_units), gradePoint: grade.gradePoint });
  }
  // Final subject results of Professional programmes count course by course (nothing is added for other students).
  for (const a of await professionalAttempts(client, institutionId, matricNumber, bands)) {
    attempts.push({ code: a.code, creditUnits: a.creditUnits, gradePoint: a.gradePoint });
  }

  let counted = attempts;
  if (policy === "best_replaces") {
    const bestByCode = new Map();
    for (const a of attempts) {
      const existing = bestByCode.get(a.code);
      if (!existing || a.gradePoint > existing.gradePoint) bestByCode.set(a.code, a);
    }
    counted = [...bestByCode.values()];
  }

  let totalPoints = 0;
  let totalUnits = 0;
  for (const a of counted) {
    totalPoints += a.gradePoint * a.creditUnits;
    totalUnits += a.creditUnits;
  }
  const cgpa = totalUnits > 0 ? totalPoints / totalUnits : null;

  await client.query(
    `UPDATE students SET cgpa = $1, total_credit_units = $2 WHERE institution_id = $3 AND matric_number = $4`,
    [cgpa, totalUnits, institutionId, matricNumber]
  );
}

// Per-semester GPA (see DECISIONS.md "Per-semester GPA") — same formula
// as CGPA, just scoped to one academic session + term at a time instead
// of the student's whole history, so a semester result slip can show its
// own GPA alongside the running cumulative figure. Computed live, never
// persisted — same reasoning as courseGradesSummary/CGPA-at-read-time:
// it always reflects each course's current result_status, so there's no
// stored value to keep in sync as courses move through the chain or get
// returned. Works for any program length (3/4/5/6-year, any number of
// semesters) because it doesn't assume a fixed course count or semester
// count anywhere — it just groups whatever countable courses exist by
// (academic_session_id, term) and folds each group through the same
// credit-weighted-average formula.
//
// Ordering is best-effort, not guaranteed correct: academic_sessions are
// ordered by when the institution created them (their own admin enters
// them in real chronological order in the normal case), and `term` is
// free text the institution chooses (e.g. "First"/"Second") rather than
// a fixed enum — there's no universal way to sort an arbitrary term
// label against sessions it isn't even in, so this sorts within a
// session by term text and trusts session creation order across
// sessions.
export async function computeSemesterGpas(institutionId, matricNumber) {
  const bands = await getGradeBands(institutionId);
  if (!bands.length) return [];

  const coursesRes = await pool.query(
    `SELECT c.*, s.name AS session_name, s.created_at AS session_created_at
     FROM courses c
     JOIN course_roster cr ON cr.course_id = c.id
     LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
     WHERE cr.matric_number = $1 AND c.institution_id = $2
       AND c.result_status = ANY($3)
     ORDER BY s.created_at ASC NULLS LAST, c.term ASC NULLS LAST`,
    [matricNumber, institutionId, CGPA_COUNTABLE_STATUSES]
  );

  const groups = new Map(); // key: "<academic_session_id>|<term>", insertion order == chronological order per the ORDER BY above
  for (const course of coursesRes.rows) {
    const summary = await courseGradesSummary(course);
    const own = summary.find((s) => s.matricNumber === matricNumber);
    if (!own) continue;
    const grade = scoreToGrade(bands, own.combined);
    if (!grade) continue; // combined score fell outside every configured band

    const key = `${course.academic_session_id || "none"}|${course.term || "none"}`;
    if (!groups.has(key)) {
      groups.set(key, {
        academicSessionId: course.academic_session_id,
        sessionName: course.session_name || "Unassigned session",
        term: course.term || "Unassigned term",
        totalPoints: 0,
        totalUnits: 0,
        courses: [],
      });
    }
    const group = groups.get(key);
    group.totalPoints += grade.gradePoint * Number(course.credit_units);
    group.totalUnits += Number(course.credit_units);
    group.courses.push({
      id: course.id,
      code: course.code,
      title: course.title,
      // resultStatus is included so a broad results-review screen (HOD/
      // Dean/Registrar's institution-wide student modal — see
      // varsitor-pending-corrections.md "C. Results entry...") can show
      // an inline approve/reject action on whichever course row happens
      // to be awaiting THAT role's own decision, without a second
      // round-trip — the transcript PDF (this function's other caller)
      // simply ignores the extra field.
      resultStatus: course.result_status,
      // caPercent/mainPercent/combined are for the ongoing Semester
      // Results table only (see DECISIONS.md "Transcript: eligibility-
      // gated request + sign-off" — confirmed with the user: raw scores
      // stay on the ongoing view, the official transcript shows only
      // letterGrade/gradePoint/creditUnits below). Rounded to 1dp here
      // so the client doesn't need its own rounding convention.
      caPercent: Math.round(own.caPercent * 10) / 10,
      mainPercent: Math.round(own.mainPercent * 10) / 10,
      combined: Math.round(own.combined * 10) / 10,
      letterGrade: grade.letterGrade,
      gradePoint: grade.gradePoint,
      creditUnits: Number(course.credit_units),
    });
  }

  // Final subject results of Professional programmes join the same semester groups (nothing is added for other students).
  const proAttempts = await professionalAttempts(pool, institutionId, matricNumber, bands);
  if (proAttempts.length) {
    const stamp = new Map();
    for (const course of coursesRes.rows) stamp.set(`${course.academic_session_id || "none"}|${course.term || "none"}`, new Date(course.session_created_at || 0).getTime());
    for (const a of proAttempts.sort((x, y) => new Date(x.courseCreatedAt || 0) - new Date(y.courseCreatedAt || 0))) {
      const key = `${a.sessionId || "none"}|${a.term || "none"}`;
      if (!groups.has(key)) {
        groups.set(key, { academicSessionId: a.sessionId, sessionName: a.sessionName || "Unassigned session", term: a.term || "Unassigned term", totalPoints: 0, totalUnits: 0, courses: [] });
        stamp.set(key, new Date(a.sessionCreatedAt || 0).getTime());
      }
      const g = groups.get(key);
      g.totalPoints += a.gradePoint * a.creditUnits;
      g.totalUnits += a.creditUnits;
      g.courses.push({
        id: a.courseId, code: a.code, title: a.title, resultStatus: "final_approved",
        caPercent: Math.round((a.caPercent ?? 0) * 10) / 10, mainPercent: Math.round((a.mainPercent ?? 0) * 10) / 10, combined: Math.round(a.combined * 10) / 10,
        letterGrade: a.letterGrade, gradePoint: a.gradePoint, creditUnits: a.creditUnits, subjectCode: a.subjectCode,
      });
    }
    // Same session order as before (by when the session was created); within a session the existing order is kept.
    const ordered = [...groups.entries()].sort((x, y) => (stamp.get(x[0]) || 0) - (stamp.get(y[0]) || 0));
    groups.clear();
    for (const [k, v] of ordered) groups.set(k, v);
  }

  return Array.from(groups.values()).map((g) => ({
    academicSessionId: g.academicSessionId,
    sessionName: g.sessionName,
    term: g.term,
    gpa: g.totalUnits > 0 ? g.totalPoints / g.totalUnits : null,
    totalCreditUnits: g.totalUnits,
    courses: g.courses,
  }));
}

// Transcript eligibility (see DECISIONS.md "Transcript: eligibility-
// gated request + sign-off"). Confirmed with the user: the official
// transcript should only become requestable once the student has
// completed/passed every course they registered for over the length of
// their programme. This platform has no separate "programme
// curriculum/required-course-list" model (a course is just something a
// student registered for, with no notion of "this is one of N courses
// required for this degree"), so the practical proxy used here is:
// EVERY course the student has ever registered for (still on the
// roster, not archived either at the roster or course level) must be
// both `final_approved` AND passed (grade_point > 0 under the
// institution's own configured bands — the usual convention of an F
// grade carrying 0.0 points). That's the best available reading of
// "completed all courses registered for the duration of the programme"
// without a curriculum model to check against; flagged here rather than
// silently assumed, in case the institution's own F-band doesn't use
// 0.0 (an unusual grading scale would need this revisited).
export async function transcriptEligibility(institutionId, matricNumber) {
  const bands = await getGradeBands(institutionId);
  const coursesRes = await pool.query(
    `SELECT c.* FROM courses c
     JOIN course_roster cr ON cr.course_id = c.id
     WHERE cr.matric_number = $1 AND c.institution_id = $2
       AND cr.registered_at IS NOT NULL AND cr.archived_at IS NULL AND c.archived_at IS NULL`,
    [matricNumber, institutionId]
  );
  if (coursesRes.rowCount === 0) {
    return { eligible: false, reason: "Not registered for any course yet." };
  }
  if (!bands.length) {
    return { eligible: false, reason: "Your institution hasn't configured a grading scale yet." };
  }

  let notFinalCount = 0;
  let notPassedCount = 0;
  const proStates = await professionalCourseStates(pool, institutionId, matricNumber, bands);
  for (const course of coursesRes.rows) {
    if (proStates.has(course.id)) { // covered by a final Professional subject result
      if (!proStates.get(course.id)) notPassedCount++;
      continue;
    }
    if (course.result_status !== "final_approved") {
      notFinalCount++;
      continue;
    }
    const summary = await courseGradesSummary(course);
    const own = summary.find((s) => s.matricNumber === matricNumber);
    const grade = own ? scoreToGrade(bands, own.combined) : null;
    // A failed elective (E) does not hold back the transcript (2026-11-05); a failed compulsory course does.
    if ((!grade || grade.gradePoint <= 0) && course.course_status !== "E") notPassedCount++;
  }

  if (notFinalCount > 0) {
    return { eligible: false, reason: `${notFinalCount} course${notFinalCount === 1 ? "" : "s"} still awaiting final sign-off.` };
  }
  if (notPassedCount > 0) {
    return { eligible: false, reason: `${notPassedCount} course${notPassedCount === 1 ? "" : "s"} not yet passed.` };
  }
  return { eligible: true, reason: null };
}

// ---- Graduation (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6, DECISIONS.md
// "Graduation declaration + ratification") ----

// A student's "outstanding carry-overs" for graduation purposes — a
// different question from transcriptEligibility's "every course ever
// registered must be passed": a student who failed a course once but
// PASSED it on a later retake (same course code, later academic_session
// — see DECISIONS.md "Carry-over CGPA policy") has nothing outstanding,
// even though the historical failed attempt still counts toward CGPA
// under 'average_all'. Only the most recent attempt per course code
// matters here. Ordered the same way computeSemesterGpas orders
// attempts (session creation order, course creation order as a
// same-session tiebreaker) so "most recent" means the same thing
// platform-wide.
export async function outstandingCarryOvers(institutionId, matricNumber) {
  const bands = await getGradeBands(institutionId);
  const coursesRes = await pool.query(
    `SELECT c.* FROM courses c
     JOIN course_roster cr ON cr.course_id = c.id
     LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
     WHERE cr.matric_number = $1 AND c.institution_id = $2
       AND cr.registered_at IS NOT NULL AND cr.archived_at IS NULL AND c.archived_at IS NULL
     ORDER BY s.created_at ASC NULLS LAST, c.created_at ASC`,
    [matricNumber, institutionId]
  );

  // Rows arrive in chronological order, so the last write per code wins —
  // that's always the most recent attempt.
  const latestByCode = new Map();
  for (const course of coursesRes.rows) latestByCode.set(course.code, course);

  const outstanding = [];
  const proStates = await professionalCourseStates(pool, institutionId, matricNumber, bands);
  for (const course of latestByCode.values()) {
    if (proStates.has(course.id)) { // covered by a final Professional subject result
      if (!proStates.get(course.id)) outstanding.push({ code: course.code, title: course.title, reason: "Not yet passed", notCarryover: !!course.not_carryover });
      continue;
    }
    if (course.result_status !== "final_approved") {
      outstanding.push({ code: course.code, title: course.title, reason: "Awaiting final sign-off", notCarryover: !!course.not_carryover });
      continue;
    }
    const summary = await courseGradesSummary(course);
    const own = summary.find((s) => s.matricNumber === matricNumber);
    const grade = own ? scoreToGrade(bands, own.combined) : null;
    if (!grade || grade.gradePoint <= 0) {
      outstanding.push({ code: course.code, title: course.title, reason: "Not yet passed", notCarryover: !!course.not_carryover, elective: course.course_status === "E" });
    }
  }
  return outstanding;
}

// Resolves the min-CGPA/min-credit-units thresholds that apply to a
// given programme (see PLATFORM_BLUEPRINT.md §6 — "per Department/
// Program"), falling back to the institution-wide default for whichever
// column the programme hasn't overridden (or if programmeId is null —
// a student with no programme tag on any of their courses gets the
// institution default outright). Either threshold can be left
// unconfigured (null) at both levels, in which case that check is simply
// skipped — see graduationEligibility below.
export async function resolveGraduationRequirements(institutionId, programmeId) {
  const instRes = await pool.query(
    "SELECT grad_min_cgpa, grad_min_credit_units FROM institutions WHERE id = $1",
    [institutionId]
  );
  const inst = instRes.rows[0] || {};
  let minCgpa = inst.grad_min_cgpa == null ? null : Number(inst.grad_min_cgpa);
  let minCreditUnits = inst.grad_min_credit_units == null ? null : Number(inst.grad_min_credit_units);

  if (programmeId) {
    const overrideRes = await pool.query(
      "SELECT min_cgpa, min_credit_units FROM programme_graduation_requirements WHERE programme_id = $1 AND institution_id = $2",
      [programmeId, institutionId]
    );
    const override = overrideRes.rows[0];
    if (override) {
      if (override.min_cgpa != null) minCgpa = Number(override.min_cgpa);
      if (override.min_credit_units != null) minCreditUnits = Number(override.min_credit_units);
    }
  }
  return { minCgpa, minCreditUnits };
}

// Best-effort guess at "which programme is this student in" — the
// platform has no per-student programme assignment (see DECISIONS.md
// "Course creation ... and Programmes" — a course optionally tags a
// programme, a student doesn't), so this picks the programme tagged on
// any of the student's own active roster rows, most-recently-registered
// first. Returns null if none of their courses were ever tagged with a
// programme, in which case graduation requirements fall back to the
// institution-wide default outright.
export async function inferStudentProgramme(institutionId, matricNumber) {
  const result = await pool.query(
    `SELECT c.programme_id FROM courses c
     JOIN course_roster cr ON cr.course_id = c.id
     LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
     WHERE cr.matric_number = $1 AND c.institution_id = $2 AND c.programme_id IS NOT NULL
       AND cr.registered_at IS NOT NULL AND cr.archived_at IS NULL AND c.archived_at IS NULL
     ORDER BY s.created_at DESC NULLS LAST, c.created_at DESC
     LIMIT 1`,
    [matricNumber, institutionId]
  );
  return result.rows[0]?.programme_id || null;
}

// The actual graduation eligibility check — combines outstanding
// carry-overs with the resolved CGPA/credit-unit thresholds. `programmeId`
// is optional; pass it when already known (e.g. the Dean's candidate list
// already joined it) to skip re-inferring it.
export async function graduationEligibility(institutionId, matricNumber, programmeId) {
  const studentRes = await pool.query(
    "SELECT cgpa, total_credit_units, status FROM students WHERE institution_id = $1 AND matric_number = $2",
    [institutionId, matricNumber]
  );
  const student = studentRes.rows[0];
  if (!student) return { eligible: false, reasons: ["Student record not found."], outstandingCarryOvers: [] };
  if (student.status === "graduated") {
    return { eligible: false, reasons: ["Already graduated."], outstandingCarryOvers: [] };
  }

  const resolvedProgrammeId = programmeId !== undefined ? programmeId : await inferStudentProgramme(institutionId, matricNumber);
  const requirements = await resolveGraduationRequirements(institutionId, resolvedProgrammeId);
  // A failed elective (E) does not block graduation (2026-11-05). Electives still awaiting sign-off do, until the result is final.
  const allOutstanding = await outstandingCarryOvers(institutionId, matricNumber);
  const carryOvers = allOutstanding.filter((c) => !(c.elective && c.reason === "Not yet passed"));
  const failedElectives = allOutstanding.filter((c) => c.elective && c.reason === "Not yet passed");

  const reasons = [];
  if (carryOvers.length > 0) {
    reasons.push(`${carryOvers.length} outstanding carry-over course${carryOvers.length === 1 ? "" : "s"}.`);
  }
  const cgpa = student.cgpa == null ? null : Number(student.cgpa);
  if (requirements.minCgpa != null && (cgpa == null || cgpa < requirements.minCgpa)) {
    reasons.push(`CGPA ${cgpa == null ? "not yet computed" : cgpa.toFixed(2)} is below the required minimum of ${requirements.minCgpa}.`);
  }
  if (requirements.minCreditUnits != null && student.total_credit_units < requirements.minCreditUnits) {
    reasons.push(`${student.total_credit_units} credit units completed, below the required minimum of ${requirements.minCreditUnits}.`);
  }

  return {
    eligible: reasons.length === 0,
    reasons,
    outstandingCarryOvers: carryOvers,
    failedElectives,
    cgpa,
    totalCreditUnits: student.total_credit_units,
    programmeId: resolvedProgrammeId,
    requirements,
  };
}

// Recomputes CGPA for a list of students (used when a Professional subject result becomes final).
export async function recomputeCgpaForStudents(institutionId, matricNumbers, client = pool) {
  for (const matricNumber of matricNumbers) await recomputeStudentCgpa({ institutionId, matricNumber }, client);
}
