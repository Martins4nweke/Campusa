// Courses/modules and co-teaching (see DECISIONS.md "Co-invigilation &
// course scoping" and "Co-teaching"). A course has exactly one
// coordinator — whoever created it — and only that coordinator can
// invite/remove people from the course (at either the 'invigilator' or
// 'co_lecturer' role) or manage the roster. Creating modules/exams is
// open to co_lecturers too (not coordinator-only) — see
// loadCourseForContentCreation — but editing/deleting an existing one is
// gated to the coordinator or that specific item's own creator (see
// loadOwnedOrCoordinatedModule and the equivalents in builder.js/
// lectures.js). Everyone on a course, at any role, can see the full
// membership list here.

import { updateStudentContact } from "../lib/rosterEdit.js";
import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { autoRosterSoon, programmesOfDepartments } from "../lib/autoRoster.js";
import { parseMix, ensureBloomColumns } from "../lib/bloom.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { notifyCourseChat } from "../lib/push.js";
import { findExistingCourse, duplicateCourseMessage } from "../lib/courseDuplicate.js";
import { loadCoordinatedCourse, loadAccessibleCourse, loadCourseForContentCreation, loadOwnedOrCoordinatedModule } from "../lib/courseAccess.js";
import { parseTableFile } from "../lib/parseTable.js";
import { isNonAcademicOfficer, NON_ACADEMIC_OFFICER_BLOCK_MESSAGE } from "../lib/staffGuard.js";
import { markThreadRead, getLastReadMap, courseChatThreadKey } from "../lib/chatReads.js";
import { forwardCourseMentions } from "../lib/mentions.js";
import { isMatricBlocked, assertMatricActive } from "../lib/studentStatus.js";
import { recordActivity } from "../lib/auditLog.js";
import { makeSeatGuard } from "../lib/planUsage.js";
import { ensureCourseWeightSchema, checkWeights } from "../lib/courseWeights.js";
import { cloneCourseToSession } from "../lib/openForSession.js";
import { ensurePeriodLockSchema } from "../lib/periodLock.js";
import { loadPeriodContext, periodOf, comparePeriods } from "../lib/periods.js";

export const coursesRouter = Router();
coursesRouter.use(requireStaff);

// "Open for new session": copy this course (setup + co-lecturers, no roster,
// exams or marks) into another academic session. Coordinator only. The
// original course is left exactly as it is.
coursesRouter.post("/staff/courses/:courseId/open-for-session", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { academicSessionId } = req.body || {};
  if (!academicSessionId) return res.status(400).json({ error: "Choose the session to open the course in." });
  const session = await pool.query("SELECT id, name FROM academic_sessions WHERE id = $1 AND institution_id = $2", [academicSessionId, req.staff.institutionId]);
  if (session.rowCount === 0) return res.status(404).json({ error: "Session not found." });
  const result = await cloneCourseToSession(pool, course.id, academicSessionId);
  if (result.status === "same_session") return res.status(400).json({ error: "That is this course's own session. Pick a different one." });
  if (result.status === "created") {
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "coordinator",
      action: "course.open_for_session",
      entityType: "course",
      entityId: result.courseId,
      after: { code: course.code, fromCourseId: course.id, session: session.rows[0].name },
    });
  }
  res.json({ course: { id: result.courseId, code: course.code }, existed: result.status === "exists" });
}));

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Every course the staff can see: ones they coordinate, plus ones
// they've been invited onto at either role. `role` tells the client
// which of the three tiers this is — 'coordinator', 'co_lecturer', or
// 'invigilator' — since each sees different UI (full management vs.
// "add your own lectures/quizzes" vs. a read-only membership list).
coursesRouter.get("/staff/courses", ah(async (req, res) => {
  await ensureCourseWeightSchema();
  await ensurePeriodLockSchema();
  const rows = await pool.query(
    `SELECT c.*, ex.full_name AS coordinator_name,
       s.name AS session_name, s.created_at AS session_created_at,
       CASE WHEN c.coordinator_id = $2 THEN 'coordinator' ELSE ci.role END AS role
     FROM courses c
     JOIN staff ex ON ex.id = c.coordinator_id
     LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.staff_id = $2
     WHERE c.institution_id = $1
       AND (c.coordinator_id = $2 OR ci.staff_id = $2)
     ORDER BY c.created_at DESC`,
    [req.staff.institutionId, req.staff.staffId]
  );

  // Course chat unread badge (see DECISIONS.md "Staff chat channels:
  // course chat") — same batched-latest + batched-last-read shape as
  // the exams-list badge in staff.js, keyed by course_id.
  const reader = { kind: "staff", id: req.staff.staffId };
  const courseIds = rows.rows.map((c) => c.id);
  let latestByCourse = {};
  if (courseIds.length) {
    const latest = await pool.query(
      `SELECT course_id, max(created_at) AS latest FROM course_chat_messages WHERE course_id = ANY($1) GROUP BY course_id`,
      [courseIds]
    );
    for (const row of latest.rows) latestByCourse[row.course_id] = row.latest;
  }
  const lastReadByCourse = await getLastReadMap(reader, courseIds.map(courseChatThreadKey));

  // Period (session + term) of each course, current period first. See
  // lib/periods.js — the institution's own current session/term decides.
  const periodCtx = await loadPeriodContext(req.staff.institutionId);
  const decorated = rows.rows.map((c) => {
    const latest = latestByCourse[c.id];
    const lastRead = lastReadByCourse[courseChatThreadKey(c.id)];
    const unreadChat = !!latest && (!lastRead || new Date(latest) > new Date(lastRead));
    return { ...c, ...periodOf(c, periodCtx), unread_chat: unreadChat };
  });
  decorated.sort(comparePeriods);
  res.json({
    courses: decorated,
    currentPeriodLabel: periodCtx.current
      ? `${periodCtx.currentTerm} ${periodCtx.word}${periodCtx.currentSessionName ? ` · ${periodCtx.currentSessionName}` : ""}`
      : null,
  });
}));

// departmentId/academicSessionId/level/term are optional (see
// PLATFORM_BLUEPRINT.md §2 — pre-migration courses stay unscoped until
// edited, so a coordinator not yet using the Department/Session
// structure can still create a course exactly as before). The
// uniqueness check is now (institution_id, code, academic_session_id)
// — see schema.sql — so the same code can be reused across sessions,
// which is why the 409 message below doesn't just say "already in use"
// unconditionally.
//
// Course-creation approval (see DECISIONS.md "Course creation: HOD
// create+assign, lecturer self-serve + HOD approval, and Programmes")
// — a self-created course scoped to a department that currently has an
// HOD starts 'pending_hod_approval' (see hod.js's approval queue); one
// with no department, or a department with no HOD yet, is auto-approved
// — there's no one to ask, same reasoning as every other
// optional-until-adopted department feature in this file.
coursesRouter.post("/staff/courses", ah(async (req, res) => {
  const { code, title, departmentId, academicSessionId, level, term, programmeId } = req.body;
  if (!code || !title) return res.status(400).json({ error: "code and title are required." });
  // Grade weights are set when the course is created (see lib/courseWeights.js).
  // Left out = the old default (30% continuous assessment, exam 70%).
  await ensureCourseWeightSchema();
  const weightsGiven = req.body.quizWeightPercent !== undefined || req.body.assignmentWeightPercent !== undefined;
  const weights = weightsGiven ? checkWeights(req.body) : null;
  if (weights && !weights.ok) return res.status(400).json({ error: weights.error });
  // Academic-staff exclusivity (see DECISIONS.md "Academic staff
  // exclusivity") — coordinating a course is academic involvement, so an
  // Accounts or Exams & Records officer can't create one.
  if (await isNonAcademicOfficer(req.staff.institutionId, req.staff.staffId)) {
    return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
  }
  if (programmeId) {
    const programmeCheck = await pool.query(
      "SELECT department_id FROM programmes WHERE id = $1 AND institution_id = $2",
      [programmeId, req.staff.institutionId]
    );
    if (programmeCheck.rowCount === 0) return res.status(400).json({ error: "Programme not found." });
    if (departmentId && programmeCheck.rows[0].department_id !== departmentId) {
      return res.status(400).json({ error: "That programme belongs to a different department than the one selected." });
    }
  }
  // A course that already exists is never created again: say who coordinates it.
  const existingCourse = await findExistingCourse(req.staff.institutionId, code);
  if (existingCourse) {
    return res.status(409).json({ error: duplicateCourseMessage(existingCourse, academicSessionId), existing: { id: existingCourse.id, code: existingCourse.code, title: existingCourse.title, coordinatorName: existingCourse.coordinator_name, coordinatorEmail: existingCourse.coordinator_email } });
  }
  let approvalStatus = "approved";
  if (departmentId) {
    const dept = await pool.query("SELECT head_staff_id FROM departments WHERE id = $1 AND institution_id = $2", [departmentId, req.staff.institutionId]);
    // The department's own HOD creating a course is the approver, so it is
    // approved at once. Anyone else (a lecturer, or a Dean/Registrar acting
    // as a lecturer) still goes to the HOD for approval.
    if (dept.rowCount > 0 && dept.rows[0].head_staff_id && dept.rows[0].head_staff_id !== req.staff.staffId) {
      approvalStatus = "approved"; // lecturers no longer need the HOD's approval to create a course
    }
  }
  try {
    const result = await pool.query(
      `INSERT INTO courses (institution_id, code, title, coordinator_id, department_id, academic_session_id, level, term, programme_id, approval_status, ca_weight_percent, assignment_weight_percent)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10, COALESCE($11, 30), COALESCE($12, 0)) RETURNING *`,
      [
        req.staff.institutionId,
        code.trim().toUpperCase(),
        title.trim(),
        req.staff.staffId,
        departmentId || null,
        academicSessionId || null,
        level || null,
        term ? term.trim() : null,
        programmeId || null,
        approvalStatus,
        weights ? weights.ca : null,
        weights ? weights.assignment : null,
      ]
    );
    // A new course in a programme with automatic rosters gets its students (2026-11-05).
    const nc = result.rows[0];
    autoRosterSoon({ institutionId: req.staff.institutionId, programmeIds: nc.programme_id ? [nc.programme_id] : await programmesOfDepartments(nc.department_id ? [nc.department_id] : []) });
    res.status(201).json({ course: { ...result.rows[0], role: "coordinator" } });
  } catch (err) {
    if (err.code === "23505") {
      return res.status(409).json({
        error: academicSessionId
          ? `Course code "${code}" is already in use for that academic session.`
          : `Course code "${code}" is already in use.`,
      });
    }
    throw err;
  }
}));

// Update editable course fields — ca_weight_percent (see DECISIONS.md
// "Continuous assessment") and, added 2026-09-25/26, `archived` (see
// DECISIONS.md "Course archiving + guarded delete"). Coordinator-only,
// same tier as everything else that changes a course's configuration.
// Built to accept either field independently (or both) rather than as
// two separate routes, since they're both "update this course row."
coursesRouter.patch("/staff/courses/:courseId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const { caWeightPercent, archived, registrationDeadline, creditUnits, bloomDefault } = req.body;
  const weightsGiven = req.body.quizWeightPercent !== undefined || req.body.assignmentWeightPercent !== undefined;
  if (
    caWeightPercent === undefined &&
    !weightsGiven &&
    archived === undefined &&
    registrationDeadline === undefined &&
    creditUnits === undefined &&
    bloomDefault === undefined
  ) {
    return res.status(400).json({ error: "No editable fields given." });
  }

  const sets = [];
  const values = [];
  let i = 1;
  if (weightsGiven) {
    // New way: quiz % and assignment % given; the exam gets the rest and must stay above 0.
    await ensureCourseWeightSchema();
    const w = checkWeights(req.body);
    if (!w.ok) return res.status(400).json({ error: w.error });
    sets.push(`ca_weight_percent = $${i++}`);
    values.push(w.ca);
    sets.push(`assignment_weight_percent = $${i++}`);
    values.push(w.assignment);
  } else if (caWeightPercent !== undefined) {
    const n = Number(caWeightPercent);
    if (!Number.isFinite(n) || n < 0 || n >= 100) {
      return res.status(400).json({ error: "caWeightPercent must be a number from 0 up to (not including) 100: the exam is compulsory." });
    }
    await ensureCourseWeightSchema();
    sets.push(`ca_weight_percent = $${i++}`);
    values.push(n);
    // Keep the assignment share inside the new continuous-assessment total.
    sets.push(`assignment_weight_percent = LEAST(assignment_weight_percent, $${i - 1})`);
  }
  // credit_units — see DECISIONS.md "Phase 6 — grading scale". Needed
  // for the credit-weighted CGPA formula; every course defaults to 3
  // (the schema migration's default) until a coordinator sets the real
  // value.
  if (creditUnits !== undefined) {
    const n = Number(creditUnits);
    if (!Number.isInteger(n) || n <= 0) {
      return res.status(400).json({ error: "creditUnits must be a positive whole number." });
    }
    sets.push(`credit_units = $${i++}`);
    values.push(n);
  }
  // Default Bloom's mix (percent per level) that pre-fills the Exam
  // Builder's generator panel; null clears it. Never forced on an exam.
  if (bloomDefault !== undefined) {
    let mix = null;
    try {
      mix = bloomDefault === null ? null : parseMix(bloomDefault);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message });
    }
    await ensureBloomColumns();
    sets.push(`bloom_default = $${i++}`);
    values.push(mix === null ? null : JSON.stringify(mix));
  }
  if (archived !== undefined) {
    if (typeof archived !== "boolean") return res.status(400).json({ error: "archived must be a boolean." });
    sets.push(`archived_at = $${i++}`);
    values.push(archived ? new Date() : null);
  }
  // registrationDeadline: null clears it (open registration, the
  // default — see DECISIONS.md "Course registration: roster =
  // eligibility, registration = access"); a date string sets the cutoff
  // studentPortal.js's /register route checks against.
  if (registrationDeadline !== undefined) {
    if (registrationDeadline !== null && Number.isNaN(Date.parse(registrationDeadline))) {
      return res.status(400).json({ error: "registrationDeadline must be a valid date or null." });
    }
    sets.push(`registration_deadline = $${i++}`);
    values.push(registrationDeadline === null ? null : new Date(registrationDeadline));
  }
  values.push(course.id);
  const result = await pool.query(
    `UPDATE courses SET ${sets.join(", ")} WHERE id = $${i} RETURNING *`,
    values
  );
  res.json({ course: result.rows[0] });
}));

// Course Coordinator transfer (see PLATFORM_BLUEPRINT.md §1/Phase 2 —
// "Course Coordinator is transferable, new coordinator can be anyone in
// the institution"). Coordinator-only (loadCoordinatedCourse) — the
// outgoing coordinator is the one who has to initiate their own
// handoff; there's no institution-admin override route for this in
// Phase 2, matching how HOD/Dean handoffs are also self-serve rather
// than centrally forced.
//
// `removeOutgoing` answers the open design question "what happens to
// the outgoing coordinator's access to the course" (PLATFORM_BLUEPRINT.md
// noted this was left "no preference"): false (the default) keeps them
// on the course as a co_lecturer — full teaching access, just no longer
// the single coordinator — so nothing they built (lectures, modules)
// becomes orphaned from their own view of it; true removes them from
// the course entirely, for a genuine "I'm leaving this course/
// institution" handoff.
coursesRouter.patch("/staff/courses/:courseId/transfer-coordinator", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const { newCoordinatorEmail, removeOutgoing } = req.body || {};
  const trimmedEmail = (newCoordinatorEmail || "").trim().toLowerCase();
  if (!trimmedEmail) return res.status(400).json({ error: "newCoordinatorEmail is required." });

  const target = await pool.query(
    "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2",
    [req.staff.institutionId, trimmedEmail]
  );
  if (target.rowCount === 0) {
    return res.status(404).json({ error: "No staff with that email at your institution." });
  }
  const newCoordinator = target.rows[0];
  if (newCoordinator.id === req.staff.staffId) {
    return res.status(400).json({ error: "You're already the coordinator." });
  }
  // Academic-staff exclusivity (see DECISIONS.md "Academic staff
  // exclusivity") — coordinating a course is academic involvement.
  if (await isNonAcademicOfficer(req.staff.institutionId, newCoordinator.id)) {
    return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
  }

  const outgoingId = req.staff.staffId;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const updated = await client.query(
      "UPDATE courses SET coordinator_id = $1 WHERE id = $2 RETURNING *",
      [newCoordinator.id, course.id]
    );
    // The new coordinator no longer needs a separate course_invigilators
    // row (coordinator_id alone grants full access — see
    // getCourseRole/loadAccessibleCourse) — clean it up if they happened
    // to already be a co_lecturer/invigilator on this course before the
    // handoff, so there's no stale/contradictory row left behind.
    await client.query(
      "DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2",
      [course.id, newCoordinator.id]
    );
    if (removeOutgoing) {
      await client.query(
        "DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2",
        [course.id, outgoingId]
      );
    } else {
      await client.query(
        `INSERT INTO course_invigilators (course_id, staff_id, added_by, role)
         VALUES ($1, $2, $3, 'co_lecturer')
         ON CONFLICT (course_id, staff_id) DO UPDATE SET role = 'co_lecturer'`,
        [course.id, outgoingId, newCoordinator.id]
      );
    }
    await client.query("COMMIT");
    res.json({
      course: { ...updated.rows[0], role: removeOutgoing ? null : "co_lecturer" },
      newCoordinator: { id: newCoordinator.id, fullName: newCoordinator.full_name, email: newCoordinator.email },
    });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}));

// Submit this course's results for HOD approval (see
// PLATFORM_BLUEPRINT.md §5/Phase 3 — Coordinator → HOD leg of the
// results chain; Dean/Registrar/VC continuation is Phase 4).
// Coordinator-only. Requires the course to actually be scoped to a
// department (no department means no HOD to submit to) and not already
// mid-flight ('submitted_to_hod' or already 'hod_approved' — resubmit
// only makes sense from 'draft' or after a 'hod_returned').
coursesRouter.patch("/staff/courses/:courseId/results/submit", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  if (!course.department_id) {
    return res.status(400).json({ error: "This course isn't scoped to a department yet, so there's no HOD to submit results to." });
  }
  if (course.result_status === "submitted_to_hod") {
    return res.status(409).json({ error: "Already submitted and awaiting HOD decision." });
  }
  if (course.result_status === "hod_approved") {
    return res.status(409).json({ error: "Results were already approved." });
  }
  const result = await pool.query(
    `UPDATE courses
     SET result_status = 'submitted_to_hod', result_submitted_at = now(), result_return_note = NULL
     WHERE id = $1 RETURNING *`,
    [course.id]
  );
  res.json({ course: result.rows[0] });
}));

// Permanently delete a course (decided 2026-09-25/26, see DECISIONS.md
// "Course archiving + guarded delete"). Coordinator-only.
//
// Blast radius is much bigger than the roster-row delete this mirrors:
// modules, course_invigilators, course_roster and lectures (which
// themselves cascade to attendance/chat) all CASCADE off a course; exams
// survive (course_id goes NULL) but are orphaned — no course, no roster
// to resolve names against, broken CA-pooling. So delete is only
// permitted when there is nothing real to lose:
//   - no exam under the course has ever had a real exam_sessions row
//     (nobody has ever joined/sat anything — a draft or unused exam
//     doesn't count as "real")
//   - no lecture under the course has any attendance (nobody ever
//     joined one)
// Roster and co-invigilator rows themselves don't need to be empty —
// those are harmless to lose if nothing above happened. Either
// condition failing returns 409 with a clear reason; archive (above) is
// always available regardless.
coursesRouter.delete("/staff/courses/:courseId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const examActivityRes = await pool.query(
    `SELECT 1 FROM exam_sessions s JOIN exams e ON e.id = s.exam_id WHERE e.course_id = $1 LIMIT 1`,
    [course.id]
  );
  if (examActivityRes.rowCount > 0) {
    return res.status(409).json({
      error: `"${course.code}" has exams with real student activity — delete would silently wipe that history. Archive it instead.`,
    });
  }

  const lectureActivityRes = await pool.query(
    `SELECT 1 FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id WHERE l.course_id = $1 LIMIT 1`,
    [course.id]
  );
  if (lectureActivityRes.rowCount > 0) {
    return res.status(409).json({
      error: `"${course.code}" has lectures with real attendance — delete would silently wipe that history. Archive it instead.`,
    });
  }

  await pool.query("DELETE FROM courses WHERE id = $1", [course.id]);
  res.json({ ok: true });
}));

// ---- Roster (per-course — see DECISIONS.md "Continuous assessment") -----
// One roster per course, shared by every CA and the main exam under it.
// VIEWING is coordinator-or-co_lecturer (see DECISIONS.md "Co-teaching:
// roster is viewable by co-lecturers") — a co-lecturer delivering
// lectures and grading CA quizzes for this exact roster has a real
// reason to see who's on it, same as loadCourseForContentCreation's
// other uses. Uploading/editing the roster stays coordinator-only
// (below) — that's an administrative, accountability-bearing action,
// unchanged from before co-teaching.
// Always returns every row (active + archived) with its archived_at —
// this is the coordinator's own management view, so archived students
// should stay visible (with an "Archived" state) rather than vanishing,
// otherwise there'd be no way to find and unarchive one later. Every
// *authorization* check elsewhere (can this matric join/register/count
// toward class size) filters archived_at IS NULL itself — this route
// intentionally doesn't apply that filter.
coursesRouter.get("/staff/courses/:courseId/roster", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 ORDER BY (archived_at IS NOT NULL), full_name",
    [course.id]
  );
  res.json({ course, roster: rows.rows });
}));

// Accepts a CSV or Excel (.xlsx/.xls) file — see lib/parseTable.js.
// Expected columns: matric_number, full_name, email, extra_minutes.
// Upserts by (course_id, matric_number) so re-uploading a corrected file
// updates rather than duplicates.
coursesRouter.post("/staff/courses/:courseId/roster/import", upload.single("file"), ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  if (!req.file) return res.status(400).json({ error: "Attach a CSV or Excel file as 'file'." });

  let rows;
  try {
    rows = parseTableFile(req.file.buffer, req.file.originalname);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  // Case-insensitive header lookup — a row's keys may come back as
  // "Matric_Number" or "MATRIC NUMBER" depending on how the sheet was
  // authored, so match loosely rather than requiring an exact header.
  const getField = (row, ...names) => {
    const keys = Object.keys(row);
    for (const name of names) {
      const key = keys.find((k) => k.trim().toLowerCase().replace(/[\s_]+/g, "_") === name);
      if (key !== undefined && row[key] !== undefined && row[key] !== "") return row[key];
    }
    return undefined;
  };

  let imported = 0;
  let skipped = 0;
  let skippedInactive = 0;
  let skippedOverLimit = 0;
  let limitMessage = null;
  // Plan student limit (see lib/planUsage.js): only stops NEW students being added; nobody is removed.
  const seatCheck = await makeSeatGuard(course.institution_id);
  for (const row of rows) {
    const matric = String(getField(row, "matric_number", "matric") || "").trim().toUpperCase();
    const fullName = String(getField(row, "full_name", "name") || "").trim();
    if (!matric || !fullName) {
      skipped++;
      continue;
    }
    // Student-status guard (see DECISIONS.md "Student status guard:
    // locking non-active records") — a graduated/suspended/withdrawn
    // student is skipped and tallied separately, never silently added
    // back onto an active roster; the rest of the batch still imports
    // normally rather than failing outright over one locked record.
    if (await isMatricBlocked(course.institution_id, matric)) {
      skippedInactive++;
      continue;
    }
    const seat = await seatCheck(matric);
    if (!seat.ok) {
      skippedOverLimit++;
      limitMessage = seat.message;
      continue;
    }
    const email = String(getField(row, "email") || "").trim() || null;
    const extraMinutes = Number.parseInt(getField(row, "extra_minutes"), 10) || 0;

    await pool.query(
      `INSERT INTO course_roster (course_id, matric_number, full_name, email, extra_minutes)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (course_id, matric_number)
       DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email,
                      extra_minutes = EXCLUDED.extra_minutes`,
      [course.id, matric, fullName, email, extraMinutes]
    );
    imported++;
  }

  await recordActivity({
    institutionId: course.institution_id,
    actorStaffId: req.staff.staffId,
    actorRole: "course_coordinator",
    action: "roster.import",
    entityType: "course",
    entityId: course.id,
    before: null,
    after: { imported, skipped, skippedInactive, skippedOverLimit, total: rows.length },
  });
  res.json({ imported, skipped, skippedInactive, skippedOverLimit, limitMessage, total: rows.length });
}));

// Bulk archive/restore (decided 2026-09-26, see DECISIONS.md "Course
// roster: bulk actions + search + hide archived by default") — the
// "archive everyone from 2024" case, applied to however many roster rows
// the coordinator has selected on the client (after searching/filtering
// there — see Courses.jsx). Registered BEFORE the single-row
// "/roster/:rosterId" route below deliberately: Express matches routes
// in registration order, and ":rosterId" is a wildcard segment that
// would otherwise swallow the literal "bulk" path first and try (and
// fail) to look up a roster row with id = "bulk".
//
// Always safe with no history guard needed — same reasoning as the
// single-row archive above: archiving never removes the row, so nothing
// that already JOINs course_roster on matric_number is affected.
coursesRouter.patch("/staff/courses/:courseId/roster/bulk", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { rosterIds, archived } = req.body;
  if (!Array.isArray(rosterIds) || rosterIds.length === 0) {
    return res.status(400).json({ error: "rosterIds (a non-empty array) is required." });
  }
  if (typeof archived !== "boolean") return res.status(400).json({ error: "archived (boolean) is required." });

  // Student-status guard — same "restore only" scoping as the single-row
  // route above, applied per-row so a locked student is skipped rather
  // than failing the whole selection.
  let idsToUpdate = rosterIds;
  let skippedInactive = [];
  if (archived === false) {
    const rows = await pool.query("SELECT id, matric_number, full_name FROM course_roster WHERE course_id = $1 AND id = ANY($2::uuid[])", [course.id, rosterIds]);
    const blockedIds = [];
    for (const r of rows.rows) {
      if (await isMatricBlocked(course.institution_id, r.matric_number)) blockedIds.push(r.id);
    }
    if (blockedIds.length) {
      skippedInactive = rows.rows.filter((r) => blockedIds.includes(r.id)).map((r) => ({ id: r.id, fullName: r.full_name }));
      idsToUpdate = rosterIds.filter((id) => !blockedIds.includes(id));
    }
  }

  const result = idsToUpdate.length
    ? await pool.query(
        `UPDATE course_roster SET archived_at = $1 WHERE course_id = $2 AND id = ANY($3::uuid[]) RETURNING *`,
        [archived ? new Date() : null, course.id, idsToUpdate]
      )
    : { rows: [] };
  if (result.rows.length) {
    await recordActivity({
      institutionId: course.institution_id,
      actorStaffId: req.staff.staffId,
      actorRole: "course_coordinator",
      action: archived ? "roster.bulk_archive" : "roster.bulk_restore",
      entityType: "course",
      entityId: course.id,
      before: null,
      after: { rosterIds: idsToUpdate, skippedInactive },
    });
  }
  res.json({ roster: result.rows, skippedInactive });
}));

// Bulk delete — same per-student exam-history guard as the single-row
// DELETE below, just applied across a whole selection: a student who
// already has real exam activity under this course is SKIPPED rather
// than failing the entire batch, so "delete everyone from 2022" still
// deletes everyone it safely can and reports back exactly who it left
// alone (and why) rather than an all-or-nothing failure. POST rather
// than DELETE-with-a-body, to keep the request shape unambiguous.
coursesRouter.post("/staff/courses/:courseId/roster/bulk-delete", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { rosterIds } = req.body;
  if (!Array.isArray(rosterIds) || rosterIds.length === 0) {
    return res.status(400).json({ error: "rosterIds (a non-empty array) is required." });
  }

  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 AND id = ANY($2::uuid[])",
    [course.id, rosterIds]
  );

  const deletedIds = [];
  const skipped = [];
  for (const entry of rosterRes.rows) {
    const historyRes = await pool.query(
      `SELECT 1 FROM exam_sessions s
       JOIN exams e ON e.id = s.exam_id
       JOIN students st ON st.id = s.student_id
       WHERE e.course_id = $1 AND st.institution_id = $2 AND st.matric_number = $3
       LIMIT 1`,
      [course.id, course.institution_id, entry.matric_number]
    );
    if (historyRes.rowCount > 0) {
      skipped.push({ id: entry.id, fullName: entry.full_name });
    } else {
      await pool.query("DELETE FROM course_roster WHERE id = $1", [entry.id]);
      deletedIds.push(entry.id);
    }
  }
  if (deletedIds.length) {
    await recordActivity({
      institutionId: course.institution_id,
      actorStaffId: req.staff.staffId,
      actorRole: "course_coordinator",
      action: "roster.bulk_delete",
      entityType: "course",
      entityId: course.id,
      before: null,
      after: { deletedIds, skipped },
    });
  }
  res.json({ deletedIds, skipped });
}));

// Archive a roster entry (decided 2026-09-25, see DECISIONS.md "Course
// roster: removing a student", updated with the delete/archive split).
// This is the everyday "student moved to another class/section" action:
// it stops them from joining any *new* CA/exam or lecture under this
// course, and drops them off the student portal's course list and the
// roster-size count auto-generation uses — but keeps the course_roster
// row itself, so anything they already did (answers, grades, proctor
// flags — all resolved by JOINing course_roster on matric_number, see
// grading.js/staff.js) keeps showing up correctly. Reversible via the
// same route with archived: false. Coordinator-only, same as import.
// Edit a student's name or e-mail from the roster. It is changed on the student's record and on every roster they are on.
coursesRouter.patch("/staff/courses/:courseId/roster/:rosterId/contact", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const row = (await pool.query("SELECT matric_number FROM course_roster WHERE id = $1 AND course_id = $2", [req.params.rosterId, course.id])).rows[0];
  if (!row) return res.status(404).json({ error: "Roster entry not found." });
  try {
    await updateStudentContact({ institutionId: course.institution_id, matric: row.matric_number, fullName: req.body?.fullName, email: req.body?.email, actor: { staffId: req.staff.staffId, role: "course_coordinator" } });
  } catch (err) {
    return res.status(err.status || 500).json({ error: err.message });
  }
  const updated = (await pool.query("SELECT * FROM course_roster WHERE id = $1", [req.params.rosterId])).rows[0];
  res.json({ roster: updated });
}));

coursesRouter.patch("/staff/courses/:courseId/roster/:rosterId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { archived } = req.body;
  if (typeof archived !== "boolean") return res.status(400).json({ error: "archived (boolean) is required." });
  // Student-status guard — only on RESTORE (archived: false), never on
  // archiving itself: archiving removes exposure, so it's always safe;
  // restoring re-enables it, which a locked record shouldn't allow.
  if (archived === false) {
    const rosterRow = await pool.query("SELECT matric_number FROM course_roster WHERE id = $1 AND course_id = $2", [req.params.rosterId, course.id]);
    if (rosterRow.rows[0]) await assertMatricActive(course.institution_id, rosterRow.rows[0].matric_number);
  }
  const result = await pool.query(
    `UPDATE course_roster SET archived_at = $1 WHERE id = $2 AND course_id = $3 RETURNING *`,
    [archived ? new Date() : null, req.params.rosterId, course.id]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "Roster entry not found." });
  await recordActivity({
    institutionId: course.institution_id,
    actorStaffId: req.staff.staffId,
    actorRole: "course_coordinator",
    action: archived ? "roster.archive" : "roster.restore",
    entityType: "course_roster",
    entityId: result.rows[0].id,
    matricNumber: result.rows[0].matric_number,
    before: null,
    after: { archived_at: result.rows[0].archived_at },
  });
  res.json({ roster: result.rows[0] });
}));

// Resolve a student's pending drop request (see DECISIONS.md "Course
// drop: requires coordinator approval") — approve actually drops them
// (clears registered_at, same effect the student's own instant
// unregister used to have before this feature), reject just clears the
// pending flag and leaves them registered, exactly as if they'd never
// asked. Coordinator-only, same tier as every other roster-changing
// action here. 400s if there's no pending request to resolve, rather
// than silently succeeding — a stale double-click (e.g. two coordinator
// tabs open) should be obvious, not silent.
coursesRouter.patch("/staff/courses/:courseId/roster/:rosterId/drop-request", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { approve } = req.body;
  if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

  const pendingRes = await pool.query(
    "SELECT * FROM course_roster WHERE id = $1 AND course_id = $2 AND drop_requested_at IS NOT NULL",
    [req.params.rosterId, course.id]
  );
  if (pendingRes.rowCount === 0) return res.status(400).json({ error: "No pending drop request for this student." });

  const result = await pool.query(
    approve
      ? "UPDATE course_roster SET registered_at = NULL, drop_requested_at = NULL WHERE id = $1 RETURNING *"
      : "UPDATE course_roster SET drop_requested_at = NULL WHERE id = $1 RETURNING *",
    [req.params.rosterId]
  );
  await recordActivity({
    institutionId: course.institution_id,
    actorStaffId: req.staff.staffId,
    actorRole: "course_coordinator",
    action: "roster.drop_request_resolve",
    entityType: "course_roster",
    entityId: result.rows[0].id,
    matricNumber: pendingRes.rows[0].matric_number,
    before: { drop_requested_at: pendingRes.rows[0].drop_requested_at, registered_at: pendingRes.rows[0].registered_at },
    after: { drop_requested_at: null, registered_at: result.rows[0].registered_at },
    reason: approve ? "approved" : "rejected",
  });
  res.json({ roster: result.rows[0] });
}));

// Permanently remove a roster entry (decided 2026-09-25, see
// DECISIONS.md "Course roster: removing a student"). Coordinator-only,
// same as import/archive above.
//
// Blocked (409) for any student who already has real exam history under
// this course. Reason: grading.js and staff.js resolve names on
// existing answers/flags/grades by JOINing course_roster on
// matric_number — hard-deleting a row that history depends on would
// silently drop that student out of those views entirely (an INNER
// JOIN, not a LEFT JOIN), which is a real data-visibility bug, not just
// an edge case. Archiving (above) is the safe, reversible action for
// that case; delete stays available for the actual common case this was
// built for — someone added to the roster who never sat anything on it
// (added by mistake, moved before their first CA, a duplicate row).
coursesRouter.delete("/staff/courses/:courseId/roster/:rosterId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE id = $1 AND course_id = $2",
    [req.params.rosterId, course.id]
  );
  const rosterEntry = rosterRes.rows[0];
  if (!rosterEntry) return res.status(404).json({ error: "Roster entry not found." });

  const historyRes = await pool.query(
    `SELECT 1 FROM exam_sessions s
     JOIN exams e ON e.id = s.exam_id
     JOIN students st ON st.id = s.student_id
     WHERE e.course_id = $1 AND st.institution_id = $2 AND st.matric_number = $3
     LIMIT 1`,
    [course.id, course.institution_id, rosterEntry.matric_number]
  );
  if (historyRes.rowCount > 0) {
    return res.status(409).json({
      error: `${rosterEntry.full_name} already has exam activity under this course — delete would hide their existing grades/flags. Archive them instead.`,
    });
  }

  await pool.query("DELETE FROM course_roster WHERE id = $1", [rosterEntry.id]);
  await recordActivity({
    institutionId: course.institution_id,
    actorStaffId: req.staff.staffId,
    actorRole: "course_coordinator",
    action: "roster.delete",
    entityType: "course_roster",
    entityId: rosterEntry.id,
    matricNumber: rosterEntry.matric_number,
    before: { full_name: rosterEntry.full_name },
    after: null,
  });
  res.json({ ok: true });
}));

// ---- Modules -------------------------------------------------------------
// Viewable by anyone with access to the course (needed for the builder's
// module picker to make sense to... well, actually only a coordinator
// ever sees the builder, but listing modules is harmless either way).

coursesRouter.get("/staff/courses/:courseId/modules", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query("SELECT * FROM modules WHERE course_id = $1 ORDER BY title", [course.id]);
  res.json({ course, modules: rows.rows });
}));

// Creating a topic (module) is a co-teaching write, not coordinator-only
// — any co-lecturer can add their own topics, same as the coordinator.
// See loadCourseForContentCreation in courseAccess.js.
coursesRouter.post("/staff/courses/:courseId/modules", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { title } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: "title is required." });
  try {
    const result = await pool.query(
      "INSERT INTO modules (course_id, title, created_by) VALUES ($1,$2,$3) RETURNING *",
      [course.id, title.trim(), req.staff.staffId]
    );
    res.status(201).json({ module: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `A module named "${title}" already exists on this course.` });
    throw err;
  }
}));

// Rename/delete a topic — coordinator (any module) or the co-lecturer
// who created it (their own only). See loadOwnedOrCoordinatedModule.
coursesRouter.patch("/staff/courses/:courseId/modules/:moduleId", ah(async (req, res) => {
  const module_ = await loadOwnedOrCoordinatedModule(req.params.moduleId, req.staff);
  if (!module_ || module_.course_id !== req.params.courseId) return res.status(404).json({ error: "Module not found." });
  const { title } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: "title is required." });
  try {
    const result = await pool.query("UPDATE modules SET title = $1 WHERE id = $2 RETURNING *", [title.trim(), module_.id]);
    res.json({ module: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `A module named "${title}" already exists on this course.` });
    throw err;
  }
}));

coursesRouter.delete("/staff/courses/:courseId/modules/:moduleId", ah(async (req, res) => {
  const module_ = await loadOwnedOrCoordinatedModule(req.params.moduleId, req.staff);
  if (!module_ || module_.course_id !== req.params.courseId) return res.status(404).json({ error: "Module not found." });
  await pool.query("DELETE FROM modules WHERE id = $1", [module_.id]);
  res.json({ ok: true });
}));

// ---- Co-invigilators -------------------------------------------------------

coursesRouter.get("/staff/courses/:courseId/invigilators", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    `SELECT ci.id, ci.added_at, ci.role, ex.id AS staff_id, ex.full_name, ex.email
     FROM course_invigilators ci
     JOIN staff ex ON ex.id = ci.staff_id
     WHERE ci.course_id = $1
     ORDER BY ex.full_name`,
    [course.id]
  );
  res.json({ course, invigilators: rows.rows });
}));

// Invites an EXISTING staff account at the same institution by
// email — deliberately not a general user invite/signup flow. This
// mirrors how the platform already works (staff accounts are
// provisioned by the institution, not self-registered), and it's what
// "only who the coordinator added" means in practice: you can't add
// someone who isn't already a verified staff here.
//
// `role` picks the tier being invited at — 'invigilator' (default,
// monitor + chat only) or 'co_lecturer' (full create rights over their
// own content — see DECISIONS.md "Co-teaching"). Only the coordinator
// can invite at either role — a co_lecturer cannot invite others, even
// other co-lecturers, matching the decision that membership stays
// coordinator-controlled.
coursesRouter.post("/staff/courses/:courseId/invigilators", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const email = (req.body?.email || "").trim().toLowerCase();
  if (!email) return res.status(400).json({ error: "email is required." });
  const role = req.body?.role === "co_lecturer" ? "co_lecturer" : "invigilator";

  const staffRes = await pool.query(
    "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2",
    [req.staff.institutionId, email]
  );
  if (staffRes.rowCount === 0) {
    return res.status(404).json({ error: "No staff account with that email at your institution. They need an existing account first." });
  }
  const invitee = staffRes.rows[0];
  if (invitee.id === course.coordinator_id) {
    return res.status(400).json({ error: "That's you — you're already the coordinator of this course." });
  }
  // Academic-staff exclusivity (see DECISIONS.md "Academic staff
  // exclusivity") — being invited onto a course is academic involvement.
  if (await isNonAcademicOfficer(req.staff.institutionId, invitee.id)) {
    return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
  }

  try {
    await pool.query(
      "INSERT INTO course_invigilators (course_id, staff_id, added_by, role) VALUES ($1,$2,$3,$4)",
      [course.id, invitee.id, req.staff.staffId, role]
    );
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `${invitee.full_name} is already on this course.` });
    throw err;
  }
  res.status(201).json({ invigilator: { staff_id: invitee.id, full_name: invitee.full_name, email: invitee.email, role } });
}));

// Change an existing member between invigilator/co_lecturer without a
// remove-then-re-add round trip (which would also churn added_at/added_by).
// Coordinator-only, same tier as inviting.
coursesRouter.patch("/staff/courses/:courseId/invigilators/:staffId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const role = req.body?.role === "co_lecturer" ? "co_lecturer" : "invigilator";
  const result = await pool.query(
    "UPDATE course_invigilators SET role = $1 WHERE course_id = $2 AND staff_id = $3 RETURNING *",
    [role, course.id, req.params.staffId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "That staff isn't on this course." });
  res.json({ invigilator: result.rows[0] });
}));

coursesRouter.delete("/staff/courses/:courseId/invigilators/:staffId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const result = await pool.query(
    "DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2",
    [course.id, req.params.staffId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "That staff isn't a co-invigilator on this course." });
  res.json({ ok: true });
}));

// ---- Course chat (see DECISIONS.md "Staff chat channels: course chat")
// ---------------------------------------------------------------------
// Same access tier as the membership list above it (loadAccessibleCourse
// — coordinator + every invited co_lecturer/invigilator), and the same
// polling-not-WebSocket shape as exam_chat_messages/exam_session_chat_
// messages: cheap Postgres rows, polled by the client. Reading marks the
// thread read (see lib/chatReads.js) — no separate "mark read" call.
coursesRouter.get("/staff/courses/:courseId/chat", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const rows = await pool.query(
    `SELECT m.id, m.body, m.created_at, m.staff_id, ex.full_name AS staff_name, m.forwarded_mentions
     FROM course_chat_messages m
     JOIN staff ex ON ex.id = m.staff_id
     WHERE m.course_id = $1
     ORDER BY m.created_at ASC
     LIMIT 300`,
    [course.id]
  );
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, courseChatThreadKey(course.id));
  res.json({ messages: rows.rows });
}));

coursesRouter.post("/staff/courses/:courseId/chat", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const body = (req.body?.body || "").trim();
  if (!body) return res.status(400).json({ error: "Message body is required." });
  if (body.length > 2000) return res.status(400).json({ error: "Message is too long (2000 characters max)." });

  // @Mention forwarding (see DECISIONS.md "Course chat @mentions",
  // lib/mentions.js) — done BEFORE the insert so the message is saved
  // with proof of what actually forwarded, not a claim added after the
  // fact. A tag with no real channel behind it (e.g. an ordinary
  // lecturer typing @Dean) simply forwards nothing — the text stays,
  // nothing else happens.
  const forwarded = await forwardCourseMentions({
    institutionId: req.staff.institutionId,
    course,
    senderStaff: req.staff,
    body,
  });

  const inserted = await pool.query(
    `INSERT INTO course_chat_messages (course_id, staff_id, body, forwarded_mentions)
     VALUES ($1,$2,$3,$4)
     RETURNING id, body, created_at, staff_id, forwarded_mentions,
       (SELECT full_name FROM staff WHERE id = $2) AS staff_name`,
    [course.id, req.staff.staffId, body, forwarded.length ? JSON.stringify(forwarded) : null]
  );
  // Sending is also viewing, up to this point — without this, the
  // sender's own message would immediately show as "unread" back to
  // them (see DECISIONS.md "Notifications: mark-read on send").
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, courseChatThreadKey(course.id));
  notifyCourseChat(course.id, req.staff.staffId, body); // phone alert for the rest of the course team
  res.status(201).json({ message: inserted.rows[0] });
}));
