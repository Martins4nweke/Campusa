// Student portal (see DECISIONS.md "Student portal"): everything a
// logged-in student can do without typing an exam/lecture code — see
// their enrolled courses, this course's lectures + download notes, the
// CA/main exams currently open to start, their own tabulated grades per
// course, and start an exam without retyping their matric number (the
// existing code+matric /join flow in session.js is untouched and still
// works for anyone who isn't logged in).
//
// Every route re-checks course_roster itself rather than trusting
// anything about course access baked into the JWT (see lib/auth.js's
// signStudentToken comment) — a roster can change after the token was
// issued, so "am I actually on this course" is always a fresh query.

import { loadChoiceExams, earnedBySession, possibleMarks } from "../lib/choice.js";
import { hasConfirmedLaterTerm, semesterIsEarlier, termRank } from "../lib/backTermCourse.js";
import { ensureCarryoverSchema } from "../lib/carryoverSchema.js";
import { loadDepartmentPolicies, loadDepartmentPolicy, loadCurrentPeriod, courseIsEarlier, hasConfirmedCurrentTerm, blockedByPolicy, CURRENT_ONLY_MESSAGE } from "../lib/backRegPolicy.js";
import { Router } from "express";
import { subjectExamIdsForCourse } from "../lib/subjectExam.js";
import { pool } from "../db/pool.js";
import { fillStudentStanding } from "../lib/studentStanding.js";
import { requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { lectureMedia } from "../lib/storage.js";
import { ensureNoteFilesSchema, sendNoteFile } from "../lib/noteFiles.js"; // notes as uploaded (2026-11-17)
import { getClassifications, cgpaToClassification, computeSemesterGpas, outstandingCarryOvers } from "../lib/grading.js";
import { assertStudentIdActive } from "../lib/studentStatus.js";
import { courseAttendance } from "../lib/attendance.js";
import { listReminders, dueRemindersForStudent, getPrefs, setPrefs } from "../lib/reminders.js";
import { recordActivity } from "../lib/auditLog.js";
import { logoPath } from "./logo.js";
import { courseWeights, assignmentMarks } from "../lib/courseWeights.js";
import { ensureAssignmentSchema } from "../lib/assignments.js";
import { issueSessionToken, secondDeviceBlock } from "../lib/sessionAccess.js";

export const studentPortalRouter = Router();
// Scoped to "/student" (not a blanket studentPortalRouter.use(requireStudent)
// with no path) — this router is mounted in index.js just before
// transcriptRouter, and an unscoped requireStudent here would intercept
// EVERY request that reaches it, staff-facing ones included, since
// Express runs router-level middleware for any request the router sees
// regardless of whether one of its own routes ends up matching (see
// DECISIONS.md "Fix: studentPortalRouter's unscoped requireStudent
// blocked transcript routes mounted after it" for the bug this fixed —
// it's exactly what broke /registrar/transcript-requests and
// /accounts/transcript-requests with a false "Sign in required.").
studentPortalRouter.use("/student", requireStudent);

// University logo (2026-09-29) — read side for every student page header
// (Brand.jsx). See staff.js's matching /staff/institution-logo route for
// the full reasoning (same asset, same ASSET_SLOTS.logo upload side in
// institutionAdmin.js).
studentPortalRouter.get(
  "/student/institution-logo",
  ah(async (req, res) => {
    const result = await pool.query("SELECT logo_key FROM institutions WHERE id = $1", [req.student.institutionId]);
    const key = result.rows[0]?.logo_key;
    res.json({ url: null, path: logoPath(req.student.institutionId, key) });
  })
);

// archived_at IS NULL (both roster-level AND course-level — see
// DECISIONS.md "Course roster: removing a student" and "Course
// archiving + guarded delete"): a course drops out of a student's
// portal either when THEY specifically were archived off its roster, OR
// when the whole COURSE was archived by its coordinator — same
// "moved on, but nothing already recorded is touched" reasoning either
// way. registered_at IS NOT NULL is the newer, separate gate (see
// DECISIONS.md "Course registration: roster = eligibility, registration
// = access") — being eligible (on the roster) is no longer enough on
// its own; the student has to have actively registered too. Lectures,
// exams/CA and grades all go through this same function, so registering
// or dropping a course takes effect everywhere at once.
async function loadEnrolledCourse(courseId, student) {
  const res = await pool.query(
    `SELECT c.* FROM courses c
     JOIN course_roster r ON r.course_id = c.id
     WHERE c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3
       AND r.archived_at IS NULL AND c.archived_at IS NULL AND r.registered_at IS NOT NULL`,
    [courseId, student.institutionId, student.matricNumber]
  );
  return res.rows[0] || null;
}

studentPortalRouter.get("/student/me", ah(async (req, res) => {
  res.json({ student: req.student });
}));

// Academic record — cumulative CGPA + degree classification (both
// stored/kept current by lib/grading.js's recomputeCgpaForRoster,
// triggered on every results-decision transition) plus a per-semester
// GPA breakdown (see DECISIONS.md "Per-semester GPA" — computed live,
// same reasoning as courseGradesSummary). Works the same regardless of
// program length (3/4/5/6-year, any number of semesters) since neither
// figure assumes a fixed course or semester count — see lib/grading.js's
// own comment for why.
studentPortalRouter.get("/student/academic-record", ah(async (req, res) => {
  const studentRes = await pool.query(
    "SELECT cgpa, total_credit_units, status FROM students WHERE id = $1",
    [req.student.studentId]
  );
  const student = studentRes.rows[0];
  if (!student) return res.status(404).json({ error: "Student record not found." });

  const classifications = await getClassifications(req.student.institutionId);
  const semesterGpas = await computeSemesterGpas(req.student.institutionId, req.student.matricNumber);

  res.json({
    cgpa: student.cgpa == null ? null : Number(student.cgpa),
    totalCreditUnits: student.total_credit_units,
    status: student.status,
    classification: cgpaToClassification(classifications, student.cgpa == null ? null : Number(student.cgpa)),
    semesterGpas,
  });
}));

// Every course the student is ELIGIBLE for (on the coordinator's
// roster), whether or not they've registered yet — the client splits
// this one list into "Available to register" vs "My courses" off
// `registered_at`, rather than this being two separate endpoints, since
// a student comparing the two is exactly the point of the page. Each
// row carries `registered_at`, `drop_requested_at` (see DECISIONS.md
// "Course drop: requires coordinator approval"), and the course's
// `registration_deadline` so the client can also grey out/hide
// "Register" once a deadline has passed.
// Approval gate (see DECISIONS.md "Course creation: HOD create+assign,
// lecturer self-serve + HOD approval, and Programmes") — a course still
// 'pending_hod_approval' or 'rejected' doesn't show up here to be
// registered for at all, UNLESS the student is already registered (an
// edge case — e.g. approved then later reverted — where hiding it would
// yank away a course they already have access to).
studentPortalRouter.get("/student/courses", ah(async (req, res) => {
  await ensureCarryoverSchema();
  // A student's list never offers a course above their own level (a 200 Level student does not see 300 Level courses to register).
  // Courses they already registered stay visible. No level on the student record = nothing is hidden.
  const myLevel = (await pool.query("SELECT current_level FROM students WHERE id = $1", [req.student.studentId])).rows[0]?.current_level ?? null;
  const rows = await pool.query(
    `SELECT c.*, r.registered_at, r.drop_requested_at, r.level AS registration_level,
            s.name AS session_name, s.created_at AS session_created_at
     FROM courses c
     JOIN course_roster r ON r.course_id = c.id
     LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
     WHERE c.institution_id = $1 AND r.matric_number = $2
       AND r.archived_at IS NULL AND c.archived_at IS NULL
       AND (c.approval_status = 'approved' OR r.registered_at IS NOT NULL)
     ORDER BY (r.registered_at IS NULL), c.code`,
    [req.student.institutionId, req.student.matricNumber]
  );
  // The institution's own current session/term decides which semester a
  // student sees first; nothing about term names is assumed here.
  const curRes = await pool.query(
    `SELECT s.id, s.name, s.current_term, s.created_at, i.term_system
     FROM institutions i
     LEFT JOIN academic_sessions s ON s.institution_id = i.id AND s.is_current
     WHERE i.id = $1 LIMIT 1`,
    [req.student.institutionId]
  );
  const cur = curRes.rows[0] || {};
  const currentSem = cur.id && cur.current_term
    ? { sessionId: cur.id, sessionCreatedAt: cur.created_at, term: cur.current_term }
    : null;
  const semKey = (c) => `${c.academic_session_id || "none"}|${c.term || "none"}`;
  const semLabel = (c) => {
    if (!c.term && !c.session_name) return "No semester set";
    const word = cur.term_system || "semester";
    return `${c.term ? `${c.term} ${word}` : "Term not set"}${c.session_name ? ` · ${c.session_name}` : ""}`;
  };
  // Carryover flag (see DECISIONS.md "Bulk promotion: HOD-set criteria,
  // per-student overrides, automatic carryover flagging") — a course the
  // student previously failed and hasn't since passed, surfaced here so
  // a promoted student sees it back in their "available to register"
  // list without the course coordinator having to recreate anything.
  // Only meaningful for a course not yet (re-)registered this go-round.
  const carryOverCodes = new Set(
    (await outstandingCarryOvers(req.student.institutionId, req.student.matricNumber)).map((c) => c.code)
  );
  const policyByDept = await loadDepartmentPolicies(rows.rows.map((c) => c.department_id));
  const courses = rows.rows.filter((c) => c.registered_at || myLevel == null || c.level == null || Number(c.level) <= Number(myLevel)).map((c) => {
    const key = semKey(c);
    const scoped = !!(c.academic_session_id && c.term);
    // A course with no session/term, or no current term set at the
    // institution, is always treated as current — same "optional until
    // adopted" convention as the registration gate.
    const isCurrentSemester = !scoped || !currentSem
      || (c.academic_session_id === currentSem.sessionId && c.term === currentSem.term);
    const isEarlierSemester = scoped && !!currentSem && !isCurrentSemester
      && semesterIsEarlier({ sessionCreatedAt: c.session_created_at, sessionId: c.academic_session_id, term: c.term }, currentSem);
    return {
      ...c,
      semesterKey: key,
      semesterLabel: semLabel(c),
      // Level the student took the course at: what was recorded when they
      // registered, else the course's own level (older registrations).
      levelShown: c.registration_level ?? c.level ?? null,
      recordKey: `${c.registration_level ?? c.level ?? "none"}|${key}`,
      recordLabel: `${(c.registration_level ?? c.level) ? `${c.registration_level ?? c.level} Level · ` : ""}${semLabel(c)}`,
      isCurrentSemester,
      isEarlierSemester,
      notCarryover: !!c.not_carryover,
      courseStatus: c.course_status === "E" ? "E" : "C",
      // Department policy on earlier-period courses (see lib/backRegPolicy.js).
      backRegPolicy: policyByDept.get(c.department_id) || "standard",
      backRegBlocked: blockedByPolicy(policyByDept.get(c.department_id), isEarlierSemester, c),
      backRegNote: blockedByPolicy(policyByDept.get(c.department_id), isEarlierSemester, c) ? CURRENT_ONLY_MESSAGE : null,
      isCarryover: !c.registered_at && carryOverCodes.has(c.code),
    };
  });
  // Semesters this student has courses in: the current one first, then
  // the rest in the order the institution's own sessions/terms run.
  const seen = new Map();
  for (const c of courses) if (!seen.has(c.semesterKey)) seen.set(c.semesterKey, { key: c.semesterKey, label: c.semesterLabel, isCurrent: c.isCurrentSemester });
  const semesters = [...seen.values()].sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent));
  // The student's academic record: registered courses grouped by level and
  // semester, current first, then newest session, later term, higher level.
  const groupMap = new Map();
  for (const c of courses) {
    if (!c.registered_at || groupMap.has(c.recordKey)) continue;
    groupMap.set(c.recordKey, {
      key: c.recordKey, label: c.recordLabel, isCurrent: c.isCurrentSemester,
      level: c.levelShown, sessionTime: c.session_created_at ? new Date(c.session_created_at).getTime() : 0,
      termRank: termRank(c.term) ?? 0,
    });
  }
  const recordGroups = [...groupMap.values()]
    .sort((a, b) => Number(b.isCurrent) - Number(a.isCurrent) || b.sessionTime - a.sessionTime || b.termRank - a.termRank || (b.level ?? 0) - (a.level ?? 0))
    .map(({ key, label, isCurrent, level }) => ({ key, label, isCurrent, level }));
  // Registered courses in record order (group by group), so the client can
  // show a heading whenever the group changes.
  const groupIndex = new Map(recordGroups.map((g, i) => [g.key, i]));
  courses.sort((a, b) => {
    const ra = a.registered_at ? 0 : 1, rb = b.registered_at ? 0 : 1;
    if (ra !== rb) return ra - rb;
    if (!ra) return (groupIndex.get(a.recordKey) ?? 0) - (groupIndex.get(b.recordKey) ?? 0) || String(a.code).localeCompare(String(b.code));
    return 0;
  });
  res.json({
    courses,
    recordGroups,
    semester: {
      currentLabel: currentSem ? `${cur.current_term} ${cur.term_system || "semester"} · ${cur.name}` : null,
      semesters,
    },
  });
}));

// Register — the student's own opt-in on top of the coordinator's
// roster (see the registered_at column comment in schema.sql). Requires
// an active, unarchived roster row (i.e. still eligible) and, if the
// coordinator set one, a deadline that hasn't passed yet. Idempotent:
// registering again just re-confirms the same timestamp rather than
// erroring, so a double-click or a retried request is harmless.
studentPortalRouter.post("/student/courses/:courseId/register", ah(async (req, res) => {
  // Student-status guard (see DECISIONS.md "Student status guard:
  // locking non-active records") — a graduated/suspended/withdrawn
  // student can't register for a new course under this SAME record.
  await assertStudentIdActive(req.student.studentId);
  const eligibleRes = await pool.query(
    `SELECT c.*, r.id AS roster_id, r.registered_at FROM courses c
     JOIN course_roster r ON r.course_id = c.id
     WHERE c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3
       AND r.archived_at IS NULL AND c.archived_at IS NULL`,
    [req.params.courseId, req.student.institutionId, req.student.matricNumber]
  );
  const row = eligibleRes.rows[0];
  if (!row) return res.status(404).json({ error: "You're not on the eligible list for this course. Contact your course coordinator." });
  if (!row.registered_at && row.level != null) {
    const lv = (await pool.query("SELECT current_level FROM students WHERE id = $1", [req.student.studentId])).rows[0]?.current_level;
    if (lv != null && Number(row.level) > Number(lv)) {
      return res.status(409).json({ error: `${row.code} is a ${row.level} Level course and you are in ${lv} Level. Ask your department if you should be on it.` });
    }
  }
  if (row.approval_status !== "approved" && !row.registered_at) {
    return res.status(409).json({ error: "This course is still awaiting HOD approval — check back once it's approved." });
  }
  if (row.registration_deadline && new Date(row.registration_deadline) < new Date()) {
    return res.status(409).json({ error: "The registration deadline for this course has passed." });
  }
  // Semester registration (see DECISIONS.md "Semester registration:
  // separate from course registration, gated by payment or exemption")
  // — only applies to a course actually scoped to a session/term; an
  // unscoped course (no academic_session_id/term) skips this entirely,
  // same "optional until adopted" convention as everything else scoped
  // to Department/Session/Level/Term. Already-registered is exempt from
  // a re-check for the same reason the approval check above is.
  if (row.academic_session_id && row.term && !row.registered_at) {
    const semReg = await pool.query(
      `SELECT status FROM semester_registrations WHERE student_id = $1 AND academic_session_id = $2 AND term = $3`,
      [req.student.studentId, row.academic_session_id, row.term]
    );
    // A fee-exempted student never needs a receipt, so the exemption flag
    // counts as confirmed even if no row exists yet for this session/term.
    const exemptRes = await pool.query("SELECT registration_fee_exempt FROM students WHERE id = $1", [req.student.studentId]);
    const feeExempt = !!exemptRes.rows[0]?.registration_fee_exempt;
    // Carry-over / did-not-sit: an earlier-term course may still be
    // registered once a LATER term of the same session is confirmed.
    // Department policy on earlier-period courses (set by the HOD).
    const policy = await loadDepartmentPolicy(row.department_id);
    const currentPeriod = policy === "standard" ? null : await loadCurrentPeriod(req.student.institutionId);
    const earlier = policy === "standard" ? false : await courseIsEarlier(pool, row, currentPeriod);
    if (policy === "current_only" && earlier && !row.not_carryover) {
      return res.status(409).json({ error: CURRENT_ONLY_MESSAGE });
    }
    let laterOk = !feeExempt && (semReg.rowCount === 0 || semReg.rows[0].status !== "confirmed")
      ? await hasConfirmedLaterTerm(pool, req.student.studentId, row.academic_session_id, row.term)
      : false;
    if (!laterOk && !feeExempt && policy === "earlier_levels" && earlier
        && await hasConfirmedCurrentTerm(pool, req.student.studentId, currentPeriod)) {
      laterOk = true;
    }
    if (!feeExempt && !laterOk && (semReg.rowCount === 0 || semReg.rows[0].status !== "confirmed")) {
      return res.status(409).json({ error: "You need to complete semester registration for this session/term before registering for courses." });
    }
  }
  const result = await pool.query(
    `UPDATE course_roster r SET registered_at = COALESCE(r.registered_at, now()),
            level = COALESCE(r.level,
                             (SELECT current_level FROM students WHERE id = $2),
                             (SELECT level FROM courses WHERE id = r.course_id))
     WHERE r.id = $1 RETURNING r.registered_at`,
    [row.roster_id, req.student.studentId]
  );
  await recordActivity({
    institutionId: req.student.institutionId,
    actorStaffId: null,
    actorName: req.student.fullName,
    actorRole: "student",
    action: "course.register",
    entityType: "course_roster",
    entityId: row.roster_id,
    matricNumber: req.student.matricNumber,
    before: null,
    after: { registeredAt: result.rows[0].registered_at },
  });
  res.json({ registeredAt: result.rows[0].registered_at });
}));

// Drop now requires coordinator approval (see DECISIONS.md "Course
// drop: requires coordinator approval") — a student can no longer just
// instantly unregister themselves. Clicking "Drop" only raises a flag
// (`drop_requested_at`) for the coordinator to see on the roster (see
// courses.js's roster GET, which already returns every column) and
// resolve via the new coordinator-side route below; the student stays
// fully registered — full access, nothing changes — until that
// happens. Idempotent, same reasoning as /register: a repeat request
// just re-confirms the same pending timestamp rather than erroring.
studentPortalRouter.post("/student/courses/:courseId/drop-request", ah(async (req, res) => {
  await assertStudentIdActive(req.student.studentId);
  const result = await pool.query(
    `UPDATE course_roster r SET drop_requested_at = COALESCE(r.drop_requested_at, now())
     FROM courses c
     WHERE r.course_id = c.id AND c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3
       AND r.registered_at IS NOT NULL AND r.archived_at IS NULL
     RETURNING r.drop_requested_at`,
    [req.params.courseId, req.student.institutionId, req.student.matricNumber]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "Course not found, or you're not currently registered for it." });
  await recordActivity({
    institutionId: req.student.institutionId,
    actorStaffId: null,
    actorName: req.student.fullName,
    actorRole: "student",
    action: "course.drop_request",
    entityType: "course_roster",
    entityId: null,
    matricNumber: req.student.matricNumber,
    before: null,
    after: { dropRequestedAt: result.rows[0].drop_requested_at },
  });
  res.json({ dropRequestedAt: result.rows[0].drop_requested_at });
}));

// Cancel a pending drop request — the student changed their mind before
// the coordinator acted on it. Registration itself was never touched by
// requesting a drop, so this is just clearing the flag back to normal.
studentPortalRouter.post("/student/courses/:courseId/cancel-drop-request", ah(async (req, res) => {
  const result = await pool.query(
    `UPDATE course_roster r SET drop_requested_at = NULL
     FROM courses c
     WHERE r.course_id = c.id AND c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3
     RETURNING r.id`,
    [req.params.courseId, req.student.institutionId, req.student.matricNumber]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "Course not found." });
  res.json({ ok: true });
}));

// ---- Lectures --------------------------------------------------------

studentPortalRouter.get("/student/courses/:courseId/lectures", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  // board_snapshot_count (see DECISIONS.md "Whiteboard snapshots:
  // surfaced automatically in the lecture list, not just the detail
  // view") — lets the portal show a whiteboard download button right
  // next to "Download notes" in the list itself, rather than the
  // student having to open the recording page to even discover a
  // whiteboard was used.
  await ensureNoteFilesSchema();
  const rows = await pool.query(
    `SELECT id, code, title, kind, status, notes_text IS NOT NULL AND notes_text != '' AS has_notes,
            (SELECT COALESCE(json_agg(json_build_object('id', f.id, 'name', f.file_name) ORDER BY f.created_at), '[]'::json)
               FROM lecture_note_files f WHERE f.lecture_id = lectures.id) AS note_files,
            video_path IS NOT NULL AS has_recording,
            (SELECT COUNT(*) FROM lecture_board_snapshots b WHERE b.lecture_id = lectures.id) AS board_snapshot_count,
            started_at, ended_at, created_at
     FROM lectures WHERE course_id = $1 AND status IN ('live', 'ended', 'ready')
     ORDER BY created_at DESC`,
    [course.id]
  );
  res.json({ course, lectures: rows.rows });
}));

// Reminders that came due in the last 24 hours, across all the student's courses.
studentPortalRouter.get("/student/reminders/due", ah(async (req, res) => {
  res.json({ reminders: await dueRemindersForStudent(req.student) });
}));

// The student's own choice of how reminders reach them for this course.
studentPortalRouter.get("/student/courses/:courseId/reminder-prefs", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  res.json(await getPrefs("student", req.student.studentId, course.id));
}));
studentPortalRouter.put("/student/courses/:courseId/reminder-prefs", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  res.json(await setPrefs("student", req.student.studentId, course.id, req.body || {}));
}));

// Reminders the lecturer set for a course the student is registered on.
studentPortalRouter.get("/student/courses/:courseId/reminders", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  res.json({ course: { id: course.id, code: course.code, title: course.title }, reminders: await listReminders(course.id) });
}));

// The student's own attendance for a course (live lectures only; present
// = stayed at least half the lecture; percentage = present / took place).
studentPortalRouter.get("/student/courses/:courseId/attendance", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const report = await courseAttendance(course.id, { matricNumber: req.student.matricNumber });
  const me = report.students[0] || { present: 0, total: report.lectures.length, percent: null, byLecture: {} };
  res.json({
    lectures: report.lectures.map((l) => ({ ...l, ...(me.byLecture[l.id] || { present: false, minutes: 0 }) })),
    present: me.present,
    total: me.total,
    percent: me.percent,
  });
}));

// Plain-text download of a lecture's notes — the only "document" a
// lecture note ever is in this build (typed text, optionally appended
// with an uploaded .txt/.md — see routes/lectures.js's /notes route),
// so a .txt attachment is the honest artifact to hand back rather than
// pretending there's a richer original file to serve.
studentPortalRouter.get("/student/lectures/:id/notes", ah(async (req, res) => {
  const lectureRes = await pool.query(
    `SELECT l.* FROM lectures l WHERE l.id = $1 AND l.institution_id = $2 AND l.status IN ('live','ended','ready')`,
    [req.params.id, req.student.institutionId]
  );
  const lecture = lectureRes.rows[0];
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const course = await loadEnrolledCourse(lecture.course_id, req.student);
  if (!course) return res.status(404).json({ error: "Lecture not found." });
  if (!lecture.notes_text || !lecture.notes_text.trim()) {
    return res.status(404).json({ error: "This lecture has no notes yet." });
  }
  // 2026-11-17: when the lecturer uploaded a file, students get the file as uploaded, never this text. Only an old copy
  // of the app still asks here; it is told to reload instead of being handed a .txt.
  await ensureNoteFilesSchema();
  const hasFiles = (await pool.query("SELECT 1 FROM lecture_note_files WHERE lecture_id = $1 LIMIT 1", [lecture.id])).rowCount > 0;
  if (hasFiles) return res.status(409).json({ error: "Reload Varsitor (close and reopen it) to download the notes exactly as your lecturer uploaded them." });
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${lecture.code}-notes.txt"`);
  res.send(lecture.notes_text);
}));

// Watch a lecture's recording inside the portal (2026-11-17): the student's own sign-in, no matric form, no
// "where are you" question, and watching never touches attendance.
studentPortalRouter.get("/student/lectures/:id/recording", ah(async (req, res) => {
  await ensureNoteFilesSchema();
  const lecture = (await pool.query(
    `SELECT l.*, s.full_name AS lecturer_name FROM lectures l LEFT JOIN staff s ON s.id = l.created_by
      WHERE l.id = $1 AND l.institution_id = $2 AND l.status IN ('live','ended','ready')`,
    [req.params.id, req.student.institutionId]
  )).rows[0];
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const course = await loadEnrolledCourse(lecture.course_id, req.student);
  if (!course) return res.status(404).json({ error: "Lecture not found." });
  const videoUrl = lecture.video_path ? await lectureMedia.signedUrl(lecture.video_path, 60 * 60 * 3) : null;
  const snaps = (await pool.query("SELECT id, captured_at_seconds FROM lecture_board_snapshots WHERE lecture_id = $1 ORDER BY captured_at_seconds", [lecture.id])).rows;
  const files = (await pool.query("SELECT id, file_name FROM lecture_note_files WHERE lecture_id = $1 ORDER BY created_at", [lecture.id])).rows;
  res.json({
    lecture: {
      id: lecture.id, code: lecture.code, title: lecture.title, kind: lecture.kind, status: lecture.status,
      startedAt: lecture.started_at, endedAt: lecture.ended_at, createdAt: lecture.created_at, lecturer: lecture.lecturer_name,
    },
    course: { id: course.id, code: course.code, title: course.title },
    videoUrl,
    whiteboardCount: snaps.length,
    noteFiles: files.map((f) => ({ id: f.id, name: f.file_name })),
    hasNotesText: !!(lecture.notes_text && lecture.notes_text.trim()),
  });
}));

// A notes file as the lecturer uploaded it (2026-11-17): PDFs open in the browser with ?open=1, others download.
studentPortalRouter.get("/student/lectures/:id/note-files/:fileId", ah(async (req, res) => {
  await ensureNoteFilesSchema();
  const row = (await pool.query(
    `SELECT f.*, l.course_id FROM lecture_note_files f JOIN lectures l ON l.id = f.lecture_id
      WHERE f.id = $1 AND l.id = $2 AND l.institution_id = $3 AND l.status IN ('live','ended','ready')`,
    [req.params.fileId, req.params.id, req.student.institutionId]
  )).rows[0];
  if (!row) return res.status(404).json({ error: "File not found." });
  if (!(await loadEnrolledCourse(row.course_id, req.student))) return res.status(404).json({ error: "File not found." });
  await sendNoteFile(res, lectureMedia, row, { inline: req.query.open === "1" });
}));

// Whiteboard snapshot images for a lecture — same gating as /notes
// above, but doesn't require an attendance row (unlike LectureWatch's
// getContext, which does), so the portal's lecture LIST can offer these
// for direct download without the student needing to have joined the
// live session first (see DECISIONS.md "Whiteboard snapshots: surfaced
// automatically in the lecture list, not just the detail view").
studentPortalRouter.get("/student/lectures/:id/board-snapshots", ah(async (req, res) => {
  const lectureRes = await pool.query(
    `SELECT l.* FROM lectures l WHERE l.id = $1 AND l.institution_id = $2 AND l.status IN ('live','ended','ready')`,
    [req.params.id, req.student.institutionId]
  );
  const lecture = lectureRes.rows[0];
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const course = await loadEnrolledCourse(lecture.course_id, req.student);
  if (!course) return res.status(404).json({ error: "Lecture not found." });

  const snapshotRows = await pool.query(
    "SELECT * FROM lecture_board_snapshots WHERE lecture_id = $1 ORDER BY captured_at_seconds ASC",
    [lecture.id]
  );
  const snapshotKeys = snapshotRows.rows.map((s) => s.image_path);
  const signedMap = await lectureMedia.signedUrls(snapshotKeys, 60 * 60);
  const boardSnapshots = snapshotRows.rows.map((s) => ({ ...s, imageUrl: signedMap[s.image_path] || null }));
  res.json({ boardSnapshots });
}));

// ---- Exams / CA — only published and currently within the join AND
// availability windows show up as "ready" (see schema.sql's
// available_until comment). Anything the student already has a session
// for is included regardless, so a "Continue"/"View result" tile never
// disappears out from under them mid-sitting or after the window that
// let them start has since closed.
// -----------------------------------------------------------------------

studentPortalRouter.get("/student/courses/:courseId/exams", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const studentRes = await pool.query(
    "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  const studentId = studentRes.rows[0]?.id || null;

  const rows = await pool.query(
    `SELECT e.id, e.code, e.title, e.kind, e.duration_minutes, e.starts_at, e.ends_at,
            e.is_published, e.available_until, e.total_marks,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points,
            s.id AS session_id, s.status AS session_status, s.started_at AS session_started_at,
            s.submitted_at AS session_submitted_at
     FROM exams e
     LEFT JOIN exam_sessions s ON s.exam_id = e.id AND s.student_id = $2
     WHERE (e.course_id = $1 OR e.id = ANY($3::uuid[]))
       AND (
         (e.is_published = true AND now() BETWEEN e.starts_at AND e.ends_at
           AND (e.available_until IS NULL OR now() < e.available_until))
         OR s.id IS NOT NULL
       )
     ORDER BY e.kind, e.starts_at DESC`,
    [course.id, studentId, await subjectExamIdsForCourse(course.id)]
  );

  const choiceDefs = await loadChoiceExams(rows.rows.map((e) => e.id));
  for (const e of rows.rows) {
    const d = choiceDefs.get(e.id);
    if (d) e.question_points = possibleMarks(d.questions, d.rules);
  }

  const exams = rows.rows.map((e) => ({
    ...e,
    // "ready" means a fresh join would succeed right now — distinct from
    // merely having a session already (which stays visible/resumable
    // even after the window closes, per the query above).
    ready: e.is_published && new Date(e.starts_at) <= new Date() && new Date() <= new Date(e.ends_at) && (!e.available_until || new Date() < new Date(e.available_until)),
  }));
  res.json({ course, exams });
}));

// Starts (or resumes) a session for the authenticated student, without
// requiring them to retype their matric number the way the anonymous
// /join flow does — everything downstream (device-check, consent, the
// exam room, and every proctoring feature in it) is the existing,
// untouched pipeline: this route's only job is producing the same
// exam_sessions row /join would, so the client can navigate to
// /session/:id/device-check exactly as it already does today.
studentPortalRouter.post("/student/courses/:courseId/exams/:examId/start", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const examRes = await pool.query("SELECT * FROM exams WHERE id = $1 AND (course_id = $2 OR id = ANY($3::uuid[]))", [req.params.examId, course.id, await subjectExamIdsForCourse(course.id)]);
  const exam = examRes.rows[0];
  if (!exam) return res.status(404).json({ error: "Exam not found." });

  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 AND matric_number = $2 AND archived_at IS NULL",
    [course.id, req.student.matricNumber]
  );
  const rosterEntry = rosterRes.rows[0];
  if (!rosterEntry) return res.status(403).json({ error: "You're not on the roster for this course." });

  let studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  let student = studentRes.rows[0];
  if (!student) {
    const inserted = await pool.query(
      `INSERT INTO students (institution_id, matric_number, full_name, email) VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.student.institutionId, req.student.matricNumber, rosterEntry.full_name, rosterEntry.email]
    );
    student = inserted.rows[0];
    // Work out department/level from the matric number so the student's fees can be found.
    await fillStudentStanding({ studentId: student.id }).catch(() => {});
  }

  let sessRes = await pool.query("SELECT * FROM exam_sessions WHERE exam_id = $1 AND student_id = $2", [exam.id, student.id]);
  let session = sessRes.rows[0];
  if (!session) {
    if (!exam.is_published) return res.status(403).json({ error: "This exam isn't published." });
    const now = new Date();
    if (now < new Date(exam.starts_at)) return res.status(403).json({ error: `This exam opens at ${new Date(exam.starts_at).toUTCString()} (UTC).` });
    if (now > new Date(exam.ends_at)) return res.status(403).json({ error: "This exam's window has closed." });
    if (exam.available_until && now > new Date(exam.available_until)) {
      return res.status(403).json({ error: "This exam is no longer available to start." });
    }
    const countRes = await pool.query("SELECT count(*) FROM exam_sessions WHERE exam_id = $1", [exam.id]);
    if (Number(countRes.rows[0].count) >= exam.max_students) {
      return res.status(403).json({ error: `This exam is capped at ${exam.max_students} students and is full.` });
    }
    const inserted = await pool.query(
      `INSERT INTO exam_sessions (exam_id, student_id, extra_minutes) VALUES ($1,$2,$3) RETURNING *`,
      [exam.id, student.id, rosterEntry.extra_minutes]
    );
    session = inserted.rows[0];
  }

  const blocked = await secondDeviceBlock(session, req.body?.deviceId);
  if (blocked) return res.status(409).json({ error: blocked.message, code: blocked.code });
  const accessToken = await issueSessionToken(session.id, req.body?.deviceId); // see lib/sessionAccess.js
  res.json({ exam, student, session, accessToken });
}));

// ---- Grades ------------------------------------------------------------
// Same pooling formula as grading.js's courseGradesSummary (see
// DECISIONS.md "Continuous assessment"), computed for exactly this one
// student plus a per-exam breakdown grading.js's roster-wide version
// doesn't need to return — kept as its own small query here rather than
// reused, since the two callers want different shapes.

async function studentCourseGrades(course, studentId) {
  const examsRes = await pool.query(
    `SELECT e.id, e.code, e.title, e.kind, e.total_marks, e.is_published,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points
     FROM exams e WHERE e.course_id = $1
     ORDER BY e.kind, e.created_at`,
    [course.id]
  );
  // Only exams the student could plausibly have a grade for: currently
  // published, or ones they already have a session on (took it before
  // it was unpublished/expired) — a still-draft exam has no business
  // appearing on a student's grade sheet.
  const sessionsRes = studentId
    ? await pool.query("SELECT exam_id FROM exam_sessions WHERE student_id = $1", [studentId])
    : { rows: [] };
  const sessionExamIds = new Set(sessionsRes.rows.map((r) => r.exam_id));
  const visibleExams = examsRes.rows.filter((e) => e.is_published || sessionExamIds.has(e.id));
  const choiceDefs = await loadChoiceExams(visibleExams.map((e) => e.id));
  for (const e of visibleExams) {
    const d = choiceDefs.get(e.id);
    if (d) e.question_points = possibleMarks(d.questions, d.rules);
  }

  let earnedByExam = {};
  let sessionByExam = {};
  if (studentId && visibleExams.length) {
    const earnedRes = await pool.query(
      `SELECT s.exam_id, s.id AS session_id, s.integrity_status, s.submitted_at,
              coalesce(sum(a.score) FILTER (WHERE a.submitted), 0) AS earned
       FROM exam_sessions s
       LEFT JOIN answers a ON a.session_id = s.id
       WHERE s.exam_id = ANY($1) AND s.student_id = $2
       GROUP BY s.exam_id, s.id`,
      [visibleExams.map((e) => e.id), studentId]
    );
    const bySession = await earnedBySession(choiceDefs, visibleExams.map((e) => e.id));
    for (const row of earnedRes.rows) {
      earnedByExam[row.exam_id] = choiceDefs.has(row.exam_id) ? (bySession.get(row.session_id) ?? 0) : Number(row.earned);
      sessionByExam[row.exam_id] = { sessionId: row.session_id, integrityStatus: row.integrity_status, submittedAt: row.submitted_at };
    }
  }

  const items = visibleExams.map((e) => {
    const possible = e.kind === "ca" ? Number(e.total_marks || 0) : Number(e.question_points || 0);
    const earned = earnedByExam[e.id] ?? 0;
    return {
      examId: e.id,
      code: e.code,
      title: e.title,
      kind: e.kind,
      earned,
      possible,
      percent: possible > 0 ? (earned / possible) * 100 : null,
      session: sessionByExam[e.id] || null,
    };
  });

  const weights = courseWeights(course);
  const caWeight = weights.ca;
  const caItems = items.filter((i) => i.kind === "ca");
  const mainItem = items.find((i) => i.kind === "main") || null;
  const caEarned = caItems.reduce((s, i) => s + i.earned, 0);
  const caPossible = caItems.reduce((s, i) => s + i.possible, 0);
  const quizPercent = caPossible > 0 ? (caEarned / caPossible) * weights.quiz : 0;
  // Assignments: same rule as the lecturer's grade table (lib/courseWeights.js).
  let assignmentEarned = 0;
  let assignmentPossible = 0;
  let assignmentPercent = 0;
  let assignmentItems = [];
  if (weights.assignment > 0 && studentId) {
    const stRes = await pool.query("SELECT matric_number FROM students WHERE id = $1", [studentId]);
    const matric = stRes.rows[0]?.matric_number;
    if (matric) {
      const marks = (await assignmentMarks(course.id, [matric]))[matric];
      assignmentEarned = marks.earned;
      assignmentPossible = marks.possible;
      assignmentPercent = marks.possible > 0 ? (marks.earned / marks.possible) * weights.assignment : 0;
      await ensureAssignmentSchema();
      const list = await pool.query(
        `SELECT a.id, a.title, a.max_score, a.due_at, s.score
         FROM assignments a
         LEFT JOIN assignment_submissions s ON s.assignment_id = a.id AND s.matric_number = $2
         WHERE a.course_id = $1 AND a.max_score IS NOT NULL AND a.max_score > 0
         ORDER BY a.due_at NULLS LAST, a.created_at`,
        [course.id, matric]
      );
      assignmentItems = list.rows.map((r) => ({
        id: r.id,
        title: r.title,
        possible: Number(r.max_score),
        earned: r.score == null ? null : Number(r.score),
        dueAt: r.due_at,
      }));
    }
  }
  const caPercent = quizPercent + assignmentPercent;
  const mainPercent = mainItem && mainItem.possible > 0 ? (mainItem.earned / mainItem.possible) * weights.exam : 0;

  return {
    items,
    caWeightPercent: caWeight,
    weights,
    caEarned,
    caPossible,
    caPercent,
    quizPercent,
    assignmentEarned,
    assignmentPossible,
    assignmentPercent,
    assignmentItems,
    mainItem,
    mainPercent,
    combined: caPercent + mainPercent,
  };
}

studentPortalRouter.get("/student/courses/:courseId/grades", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const studentRes = await pool.query(
    "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  const grades = await studentCourseGrades(course, studentRes.rows[0]?.id || null);
  res.json({ course, ...grades });
}));

studentPortalRouter.get("/student/courses/:courseId/grades/export.csv", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const studentRes = await pool.query(
    "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  const grades = await studentCourseGrades(course, studentRes.rows[0]?.id || null);
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const round1 = (n) => (n === null || n === undefined ? "" : Math.round(n * 10) / 10);
  const header = "Code,Title,Kind,Earned,Possible,Out of 100\n";
  const lines = grades.items.map((i) => [i.code, i.title, i.kind, i.earned, i.possible, round1(i.percent)].map(csvEscape).join(","));
  lines.push(["", "Combined (CA + Main), out of 100", "", "", "", round1(grades.combined)].map(csvEscape).join(","));
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${course.code}-my-grades.csv"`);
  res.send(header + lines.join("\n") + "\n");
}));
