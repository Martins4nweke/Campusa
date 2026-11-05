// Head of Department (see PLATFORM_BLUEPRINT.md §3/Phase 3) — self-serve
// promotion/handoff among coordinators in a department, a read-only
// cross-department overview, and the Coordinator → HOD leg of the
// results-approval chain (approve/return; the Dean/Registrar/VC
// continuation is Phase 4, not built yet). The admission-approval desk
// (also part of Phase 3 per the blueprint) waits on the Admission
// pipeline itself (Phase 5) existing at all, so it isn't in this file.

import { ensureCourseWeightSchema, checkWeights } from "../lib/courseWeights.js";
import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { findExistingCourse, duplicateCourseMessage } from "../lib/courseDuplicate.js";
import { admitCandidate } from "../lib/admissionFlow.js";
import { recomputeCgpaForRoster, outstandingCarryOvers, computeSemesterGpas } from "../lib/grading.js";
import { parseTableFile } from "../lib/parseTable.js";
import { isNonAcademicOfficer, NON_ACADEMIC_OFFICER_BLOCK_MESSAGE } from "../lib/staffGuard.js";
import { recordActivity } from "../lib/auditLog.js";
import { professionalPromotion } from "../lib/profPromotion.js";
import { ensureCarryoverSchema } from "../lib/carryoverSchema.js";
import { autoRosterSoon, programmesOfDepartments } from "../lib/autoRoster.js";
import { ensureStandingColumns, parseExamRange, stageAllowed } from "../lib/studentStanding.js";
import { BACK_REG_POLICIES, loadDepartmentPolicy, ensureBackRegSchema } from "../lib/backRegPolicy.js";
import { institutionAssets } from "../lib/storage.js";
import { loadResultSheetContext, generateResultSheetPdf, generateBulkResultSheetPdf } from "../lib/resultSheet.js";
import { staffActivityRouter } from "./staffActivity.js";

export const hodRouter = Router();
hodRouter.use(requireStaff);
// Staff activity for HODs and Deans (routes/staffActivity.js), mounted here so index.js needs no change.
hodRouter.use(staffActivityRouter);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// See grading.js's identical constant — raw-score entries (and bulk
// uploads onto them) are only allowed while a course hasn't yet been
// submitted onward, so a later stage never has data silently rewritten
// under it.
const RAW_SCORE_EDITABLE_STATUSES = ["draft", "hod_returned"];

// True if this staff currently coordinates at least one course
// scoped to this department — the "any coordinator in that department"
// qualifying test for promoting a first HOD.
async function isDepartmentCoordinator(departmentId, staff) {
  const res = await pool.query(
    `SELECT 1 FROM courses WHERE department_id = $1 AND coordinator_id = $2 LIMIT 1`,
    [departmentId, staff.staffId]
  );
  return res.rowCount > 0;
}

async function loadDepartment(departmentId, staff) {
  const res = await pool.query(
    "SELECT * FROM departments WHERE id = $1 AND institution_id = $2",
    [departmentId, staff.institutionId]
  );
  return res.rows[0] || null;
}

// Departments this staff currently heads.
hodRouter.get(
  "/staff/hod/my-departments",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT d.*, f.name AS faculty_name FROM departments d
       JOIN faculties f ON f.id = d.faculty_id
       WHERE d.institution_id = $1 AND d.head_staff_id = $2
       ORDER BY d.name`,
      [req.staff.institutionId, req.staff.staffId]
    );
    res.json({ departments: result.rows });
  })
);

// Should the HOD menu item show? (2026-10-04) Yes for a department head,
// and for a course coordinator in a department that has no HOD yet (they
// can appoint the first one from the HOD page). Everyone else: hidden.
hodRouter.get(
  "/staff/hod/nav-check",
  ah(async (req, res) => {
    const r = await pool.query(
      `SELECT
         EXISTS (SELECT 1 FROM departments WHERE institution_id = $1 AND head_staff_id = $2) AS is_hod,
         EXISTS (SELECT 1 FROM courses c JOIN departments d ON d.id = c.department_id
                 WHERE d.institution_id = $1 AND d.head_staff_id IS NULL AND c.coordinator_id = $2) AS can_appoint`,
      [req.staff.institutionId, req.staff.staffId]
    );
    const row = r.rows[0];
    res.json({ show: !!(row.is_hod || row.can_appoint), isHod: !!row.is_hod });
  })
);

// Self-serve HOD promotion/handoff (see PLATFORM_BLUEPRINT.md §3 — "any
// coordinator in that department can promote a colleague to HOD" when
// there's no HOD yet, and "the outgoing head of department can promote
// another to HOD" once there is one). The candidate must already have
// this department set as their home department (see
// /institution-admin/staff/:id/department) — promoting someone with
// no stated affiliation to the department at all isn't a "colleague"
// handoff, it's an institution-admin action, which the Institution
// Coordinator's full-access role already covers separately.
hodRouter.post(
  "/staff/hod/departments/:id/promote",
  // Bulk student promotion (fromLevel/toLevel) shares this address with the head-of-department handoff below;
  // hand it on to its own handler instead of answering "newHeadEmail is required".
  (req, res, next) => (req.body && req.body.fromLevel !== undefined && req.body.newHeadEmail === undefined ? next("route") : next()),
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });

    const isCurrentHod = department.head_staff_id === req.staff.staffId;
    if (!isCurrentHod) {
      if (department.head_staff_id) {
        return res.status(403).json({ error: "Only the current head of department can hand off this role." });
      }
      const qualifies = await isDepartmentCoordinator(department.id, req.staff);
      if (!qualifies) {
        return res.status(403).json({ error: "Only a course coordinator in this department can appoint its first HOD." });
      }
    }

    const { newHeadEmail } = req.body || {};
    const trimmedEmail = (newHeadEmail || "").trim().toLowerCase();
    if (!trimmedEmail) return res.status(400).json({ error: "newHeadEmail is required." });

    const candidate = await pool.query(
      "SELECT id, full_name, email, department_id FROM staff WHERE institution_id = $1 AND lower(email) = $2",
      [req.staff.institutionId, trimmedEmail]
    );
    if (candidate.rowCount === 0) {
      return res.status(404).json({ error: "No staff with that email at your institution." });
    }
    const target = candidate.rows[0];
    if (target.department_id !== department.id) {
      return res.status(400).json({ error: `${target.full_name} isn't affiliated with this department yet — ask your institution coordinator to set their department first.` });
    }
    // Academic-staff exclusivity (see DECISIONS.md "Academic staff
    // exclusivity") — HOD is academic involvement, so an Accounts or
    // Exams & Records officer can't be promoted into it.
    if (await isNonAcademicOfficer(req.staff.institutionId, target.id)) {
      return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
    }

    const result = await pool.query(
      "UPDATE departments SET head_staff_id = $1 WHERE id = $2 RETURNING *",
      [target.id, department.id]
    );
    res.json({ department: result.rows[0], newHead: { id: target.id, fullName: target.full_name, email: target.email } });
  })
);

// Read-only cross-department overview (see PLATFORM_BLUEPRINT.md §3/§5
// — courses, lecturers, and students in this department, filterable by
// name). HOD-of-this-department-only.
hodRouter.get(
  "/staff/hod/departments/:id/overview",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }

    const nameFilter = (req.query.name || "").trim();

    await ensureCarryoverSchema();
    const courses = await pool.query(
      `SELECT c.id, c.code, c.title, c.level, c.term, c.result_status, c.archived_at, c.approval_status, c.not_carryover, c.course_status,
              ex.full_name AS coordinator_name, s.name AS session_name
       FROM courses c
       JOIN staff ex ON ex.id = c.coordinator_id
       LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
       WHERE c.department_id = $1
       ORDER BY c.created_at DESC`,
      [department.id]
    );

    const lecturers = await pool.query(
      `SELECT DISTINCT ex.id, ex.full_name, ex.email
       FROM staff ex
       WHERE ex.department_id = $1
          OR ex.id IN (SELECT coordinator_id FROM courses WHERE department_id = $1)
          OR ex.id IN (
               SELECT ci.staff_id FROM course_invigilators ci
               JOIN courses c2 ON c2.id = ci.course_id WHERE c2.department_id = $1
             )
       ORDER BY ex.full_name`,
      [department.id]
    );

    const students = await pool.query(
      `SELECT DISTINCT cr.matric_number, cr.full_name, cr.email
       FROM course_roster cr
       JOIN courses c ON c.id = cr.course_id
       WHERE c.department_id = $1
         AND ($2 = '' OR cr.full_name ILIKE '%' || $2 || '%' OR cr.matric_number ILIKE '%' || $2 || '%')
       ORDER BY cr.full_name`,
      [department.id, nameFilter]
    );

    res.json({
      department: { id: department.id, name: department.name, shortCode: department.short_code, backRegistrationPolicy: await loadDepartmentPolicy(department.id) },
      courses: courses.rows,
      lecturers: lecturers.rows,
      students: students.rows,
    });
  })
);

// Carry-over/re-sit roster (see PLATFORM_BLUEPRINT.md §3, Phase 6 —
// carry-over dashboard; DECISIONS.md "Carry-over CGPA policy"). Courses
// are unique per institution+code+academic_session (schema.sql), so a
// student who failed a course and registered for it again in a later
// session shows up here as two `courses` rows sharing one code on their
// roster — no separate multi-attempt tracking needed for session-scoped
// institutions, which covers the Nigerian convention of retaking under
// the same course code in a subsequent session. HOD-of-this-department-
// only, same tier as the results/admission queues above.
hodRouter.get(
  "/staff/hod/departments/:id/carry-over",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }

    const result = await pool.query(
      `SELECT cr.matric_number, cr.full_name, c.code, c.title,
              s.name AS session_name, c.result_status, c.id AS course_id
       FROM course_roster cr
       JOIN courses c ON c.id = cr.course_id
       LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
       WHERE c.department_id = $1
         AND (cr.matric_number, c.code) IN (
           SELECT cr2.matric_number, c2.code
           FROM course_roster cr2
           JOIN courses c2 ON c2.id = cr2.course_id
           WHERE c2.department_id = $1
           GROUP BY cr2.matric_number, c2.code
           HAVING COUNT(*) > 1
         )
       ORDER BY cr.full_name, c.code, c.academic_session_id NULLS LAST`,
      [department.id]
    );

    // Group each student+code pair's rows into one entry with a list of
    // attempts, oldest first — the client shows one card per repeated
    // course rather than a flat, hard-to-read row list.
    const groups = new Map();
    for (const row of result.rows) {
      const key = `${row.matric_number}::${row.code}`;
      if (!groups.has(key)) {
        groups.set(key, {
          matricNumber: row.matric_number,
          fullName: row.full_name,
          code: row.code,
          title: row.title,
          attempts: [],
        });
      }
      groups.get(key).attempts.push({
        courseId: row.course_id,
        sessionName: row.session_name,
        resultStatus: row.result_status,
      });
    }

    res.json({ carryOvers: [...groups.values()] });
  })
);

// Courses awaiting HOD decision (see PLATFORM_BLUEPRINT.md §5). Two
// sources feed this queue: fresh submissions from the Coordinator
// ('submitted_to_hod'), and results the Dean bounced back
// ('dean_returned') — "return goes back one stage" means the Dean's
// return lands here, not with the Coordinator, since it's the HOD's
// decision to make again (fix directly and resubmit, or push it further
// back down to the Coordinator). HOD-of-this-department-only.
hodRouter.get(
  "/staff/hod/departments/:id/results-queue",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const result = await pool.query(
      `SELECT c.id, c.code, c.title, c.result_status, c.result_submitted_at, c.result_return_note,
              ex.full_name AS coordinator_name
       FROM courses c JOIN staff ex ON ex.id = c.coordinator_id
       WHERE c.department_id = $1 AND c.result_status IN ('submitted_to_hod', 'dean_returned')
       ORDER BY c.result_submitted_at`,
      [department.id]
    );
    res.json({ courses: result.rows });
  })
);

// HOD decision (see PLATFORM_BLUEPRINT.md §5 — "rejection/return goes
// back one stage only"). approve: true forwards to 'pending_dean' — the
// same target whether this was a fresh submission or a Dean bounce-back
// being resubmitted unchanged. approve: false always sends it to
// 'hod_returned', i.e. down to the Coordinator — for a Dean bounce-back,
// that's the HOD choosing to push the correction further down rather
// than fixing it themselves and resubmitting.
hodRouter.patch(
  "/staff/hod/courses/:courseId/results/decision",
  ah(async (req, res) => {
    const { approve, note } = req.body || {};
    if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

    const course = await pool.query(
      `SELECT c.* FROM courses c WHERE c.id = $1 AND c.institution_id = $2 AND c.result_status IN ('submitted_to_hod', 'dean_returned')`,
      [req.params.courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) {
      return res.status(404).json({ error: "No course awaiting HOD decision with that id." });
    }
    const department = await loadDepartment(course.rows[0].department_id, req.staff);
    if (!department || department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this course's department." });
    }

    const nextStatus = approve ? "pending_dean" : "hod_returned";
    // Stamp: on approval, snapshot whatever seal this department currently
    // has on file onto the course row (see schema.sql "Departmental Seal
    // (HOD) / Faculty Seal (Dean)") — null if the department hasn't
    // uploaded one, which is fine, just means nothing to show later.
    const result = await pool.query(
      `UPDATE courses
       SET result_status = $2,
           result_decided_at = now(),
           result_decided_by = $3,
           result_submitted_at = CASE WHEN $2 = 'hod_returned' THEN NULL ELSE result_submitted_at END,
           result_return_note = $4,
           hod_seal_key = CASE WHEN $2 = 'pending_dean' THEN $5 ELSE hod_seal_key END,
           hod_decided_by = CASE WHEN $2 = 'pending_dean' THEN $3 ELSE hod_decided_by END,
           hod_decided_at = CASE WHEN $2 = 'pending_dean' THEN now() ELSE hod_decided_at END
       WHERE id = $1
       RETURNING *`,
      [course.rows[0].id, nextStatus, req.staff.staffId, approve ? null : (note ? String(note) : null), department.seal_key || null]
    );
    // CGPA computes "the moment HOD approves" (PLATFORM_BLUEPRINT.md §5)
    // — and just as importantly, un-computes if a later stage bounces it
    // back (this branch also fires for hod_returned), since a returned
    // course isn't a settled grade until it's re-approved. Every student
    // on this course's roster is affected, not just one, so this
    // recomputes the whole roster rather than a single student.
    await recomputeCgpaForRoster(result.rows[0]);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "result.hod_decision",
      entityType: "course",
      entityId: course.rows[0].id,
      before: { result_status: course.rows[0].result_status },
      after: { result_status: nextStatus },
      reason: approve ? null : (note ? String(note) : null),
    });
    res.json({ course: result.rows[0] });
  })
);

// =====================================================================
// Departmental Seal (see schema.sql "Departmental Seal (HOD) / Faculty
// Seal (Dean)") — HOD-managed, own department only, mirrors
// institutionAdmin.js's ASSET_SLOTS upload/get/remove shape but scoped
// to this one department rather than the whole institution.
hodRouter.get(
  "/staff/hod/departments/:id/seal",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const url = department.seal_key ? await institutionAssets.signedUrl(department.seal_key) : null;
    res.json({ seal: department.seal_key ? { key: department.seal_key, url } : null });
  })
);

hodRouter.post(
  "/staff/hod/departments/:id/seal",
  upload.single("file"),
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    if (!req.file) return res.status(400).json({ error: "An image file is required." });
    if (!/^image\/(png|jpeg)$/.test(req.file.mimetype)) {
      return res.status(400).json({ error: "Only PNG or JPEG images are accepted." });
    }
    const ext = req.file.mimetype === "image/png" ? "png" : "jpg";
    const key = `dept-seal/${department.id}.${ext}`;
    try {
      await institutionAssets.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    } catch (err) {
      // Say what went wrong (the file, or the storage), instead of a blank failure.
      console.error("Departmental seal upload failed:", err.message);
      return res.status(err.status || 502).json({ error: `Could not save the seal: ${err.message}` });
    }
    await pool.query("UPDATE departments SET seal_key = $2 WHERE id = $1", [department.id, key]);
    const url = await institutionAssets.signedUrl(key);
    res.json({ seal: { key, url } });
  })
);

hodRouter.delete(
  "/staff/hod/departments/:id/seal",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    if (department.seal_key) await institutionAssets.removeObject(department.seal_key);
    await pool.query("UPDATE departments SET seal_key = NULL WHERE id = $1", [department.id]);
    res.json({ removed: true });
  })
);

// Result Sheet PDF (see lib/resultSheet.js) — own department's courses
// only, available once this course has cleared HOD (a still-with-
// coordinator or hod_returned course has nothing to stamp yet).
hodRouter.get(
  "/staff/hod/courses/:courseId/result-sheet.pdf",
  ah(async (req, res) => {
    const context = await loadResultSheetContext(req.params.courseId, req.staff.institutionId);
    if (!context) return res.status(404).json({ error: "Course not found." });
    const { course } = context;
    const department = await loadDepartment(course.department_id, req.staff);
    if (!department || department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this course's department." });
    }
    if (context.notYetApproved) {
      return res.status(409).json({ error: "This course hasn't been approved by the HOD yet — nothing to stamp." });
    }
    const pdfBuffer = await generateResultSheetPdf(context);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${course.code}-result-sheet.pdf"`);
    res.send(pdfBuffer);
  })
);

// Bulk Result Sheet download — own department, optionally narrowed to
// one session and/or one level; omitting level bundles every level
// together, level by level (see lib/resultSheet.js's bulk-download
// comment).
hodRouter.get(
  "/staff/hod/departments/:id/result-sheets/bulk.pdf",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const { academicSessionId, level } = req.query;
    const coursesRes = await pool.query(
      `SELECT id FROM courses
       WHERE department_id = $1
         AND result_status NOT IN ('draft', 'submitted_to_hod', 'hod_returned')
         AND ($2::uuid IS NULL OR academic_session_id = $2)
         AND ($3::int IS NULL OR level = $3)
       ORDER BY level, code`,
      [department.id, academicSessionId || null, level || null]
    );
    if (coursesRes.rowCount === 0) {
      return res.status(404).json({ error: "No approved courses match that session/level yet." });
    }
    const pdfBuffer = await generateBulkResultSheetPdf(coursesRes.rows.map((r) => r.id), req.staff.institutionId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${department.short_code || department.name}-result-sheets.pdf"`);
    res.send(pdfBuffer);
  })
);

// =====================================================================
// HOD's Results page — broad, department-wide (see
// varsitor-pending-corrections.md "C. Results entry, bulk upload &
// role-based results UI"). Compact list = every student in the HOD's
// own department; opening one shows the SAME broad CGPA-style modal
// Dean/Registrar use — every course institution-wide for that student,
// grouped by semester/year — not narrowed to this department, since the
// point of the modal is "how is this student doing overall," same
// design decided for every approval-chain role above coordinator.
// =====================================================================

hodRouter.get(
  "/staff/hod/departments/:id/results-students",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const result = await pool.query(
      `SELECT cr.matric_number, cr.full_name, max(cr.level) AS level
       FROM course_roster cr
       JOIN courses c ON c.id = cr.course_id
       WHERE c.department_id = $1
       GROUP BY cr.matric_number, cr.full_name
       ORDER BY cr.full_name`,
      [department.id]
    );
    res.json({ students: result.rows });
  })
);

hodRouter.get(
  "/staff/hod/departments/:id/results-students/:matric",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const inDept = await pool.query(
      `SELECT 1 FROM course_roster cr JOIN courses c ON c.id = cr.course_id
       WHERE c.department_id = $1 AND cr.matric_number = $2 LIMIT 1`,
      [department.id, req.params.matric]
    );
    if (inDept.rowCount === 0) return res.status(404).json({ error: "Student not found in this department." });
    const semesters = await computeSemesterGpas(req.staff.institutionId, req.params.matric);
    const student = await pool.query(
      "SELECT cgpa, total_credit_units FROM students WHERE institution_id = $1 AND matric_number = $2",
      [req.staff.institutionId, req.params.matric]
    );
    res.json({ semesters, cgpa: student.rows[0]?.cgpa ?? null, totalCreditUnits: student.rows[0]?.total_credit_units ?? 0 });
  })
);

// HOD bulk upload — DECIDED 2026-09-29: only on courses the coordinator
// hasn't finalized yet (result_status IN ('draft','hod_returned')) —
// protects a course someone has already submitted onward from a silent
// overwrite. Uploads for a whole department in one file (course_code
// column selects which course each row belongs to); rows for an
// already-finalized course, or a matric not on that course's roster,
// are skipped and reported back rather than failing the whole upload.
hodRouter.post(
  "/staff/hod/departments/:id/results-bulk-upload",
  upload.single("file"),
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    if (!req.file) return res.status(400).json({ error: "Attach a CSV or Excel file as 'file'." });

    let rows;
    try {
      rows = parseTableFile(req.file.buffer, req.file.originalname);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message });
    }

    const coursesRes = await pool.query(
      "SELECT id, code, result_status FROM courses WHERE department_id = $1",
      [department.id]
    );
    const courseByCode = new Map(coursesRes.rows.map((c) => [c.code.toUpperCase(), c]));

    let updated = 0;
    const skipped = [];
    const touchedCourseIds = new Set();
    for (const row of rows) {
      const lower = Object.fromEntries(Object.entries(row).map(([k, v]) => [k.trim().toLowerCase(), v]));
      const code = String(lower.course_code || "").trim().toUpperCase();
      const matric = String(lower.matric_number || "").trim().toUpperCase();
      if (!code || !matric) continue;
      const course = courseByCode.get(code);
      if (!course) {
        skipped.push({ code, matric, reason: "Course not found in this department." });
        continue;
      }
      if (!RAW_SCORE_EDITABLE_STATUSES.includes(course.result_status)) {
        skipped.push({ code, matric, reason: "Course already submitted onward — cannot bulk-upload." });
        continue;
      }
      const rosterCheck = await pool.query(
        "SELECT 1 FROM course_roster WHERE course_id = $1 AND matric_number = $2",
        [course.id, matric]
      );
      if (rosterCheck.rowCount === 0) {
        skipped.push({ code, matric, reason: "Not on this course's roster." });
        continue;
      }
      const ca = lower.ca_score === "" || lower.ca_score == null ? null : Number(lower.ca_score);
      const main = lower.main_score === "" || lower.main_score == null ? null : Number(lower.main_score);
      if ((ca != null && Number.isNaN(ca)) || (main != null && Number.isNaN(main))) {
        skipped.push({ code, matric, reason: "ca_score/main_score must be numbers." });
        continue;
      }
      await pool.query(
        `INSERT INTO course_result_entries (course_id, matric_number, ca_score, main_score, entered_by, entered_at, updated_at)
         VALUES ($1, $2, $3, $4, $5, now(), now())
         ON CONFLICT (course_id, matric_number)
         DO UPDATE SET ca_score = $3, main_score = $4, entered_by = $5, updated_at = now()`,
        [course.id, matric, ca, main, req.staff.staffId]
      );
      touchedCourseIds.add(course.id);
      updated++;
    }
    if (touchedCourseIds.size > 0) {
      await pool.query("UPDATE courses SET result_entry_mode = 'raw' WHERE id = ANY($1) AND result_entry_mode <> 'raw'", [[...touchedCourseIds]]);
    }
    res.json({ updated, skipped });
  })
);

// =====================================================================
// Admission-approval desk (see PLATFORM_BLUEPRINT.md §3, Phase 5) — the
// last step of the admission pipeline. Everything before this
// (batch upload/approve, offer acceptance, payment) lives in
// routes/admission.js; this is here instead because it's fundamentally
// a department-scoped HOD-desk action, same shape as the results queue
// above. HOD has no reject power in this chain (see admission.js's
// registrar-withdraw comment) — approve is the only decision available.
// =====================================================================

// Cumulative queue — every accepted+paid candidate the Registrar has
// forwarded for this department, across every batch, oldest first (see
// schema.sql's admission_candidates comment — "should be added up as
// new students get added").
hodRouter.get(
  "/staff/hod/departments/:id/admission-queue",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const result = await pool.query(
      `SELECT c.*, s.name AS session_name
       FROM admission_candidates c
       JOIN academic_sessions s ON s.id = c.academic_session_id
       WHERE c.department_id = $1 AND c.status = 'forwarded_to_hod'
       ORDER BY c.forwarded_at`,
      [department.id]
    );
    res.json({ candidates: result.rows });
  })
);

// The moment a candidate becomes a student: assigns the matric number
// (learned pattern — see lib/matric.js — refuses with a clear error if
// the institution hasn't learned one yet), creates the students row,
// marks the candidate admitted, and emails a welcome notice inviting
// them to proceed with course registration (see PLATFORM_BLUEPRINT.md
// §3's exact wording for this email).
hodRouter.patch(
  "/staff/hod/admission-queue/:candidateId/approve",
  ah(async (req, res) => {
    // Only used when the institution keeps department HOD approval (Institution admin -> Settings); otherwise
    // the admission completes by itself once both fees are confirmed. The work itself is shared:
    // lib/admissionFlow.js admitCandidate (matric number, student record, first semester, welcome email).
    const candidateRes = await pool.query(
      `SELECT c.id, d.head_staff_id
       FROM admission_candidates c JOIN departments d ON d.id = c.department_id
       WHERE c.id = $1 AND c.institution_id = $2 AND c.status = 'forwarded_to_hod'`,
      [req.params.candidateId, req.staff.institutionId]
    );
    if (candidateRes.rowCount === 0) {
      return res.status(404).json({ error: "No candidate awaiting HOD approval with that id." });
    }
    if (candidateRes.rows[0].head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this candidate's department." });
    }
    try {
      const { candidate, student } = await admitCandidate(req.params.candidateId, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod" });
      res.json({ candidate, student });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);

// =====================================================================
// Course creation: HOD create+assign, plus the approval queue for
// lecturer-self-created courses (see DECISIONS.md "Course creation: HOD
// create+assign, lecturer self-serve + HOD approval, and Programmes").
// Both paths coexist — a lecturer can still self-serve create a course
// (routes/courses.js's existing POST /staff/courses), it just starts
// 'pending_hod_approval' if scoped to a department that has an HOD; an
// HOD can also create a course directly and hand it straight to a
// lecturer as coordinator, auto-approved since the HOD is already the
// authority. Either way, roster/content management stays exactly the
// same afterward — being handed a course this way makes the assigned
// lecturer its coordinator with full coordinator powers (roster upload,
// modules, CA weight, everything), identical to self-creating one.
// =====================================================================

hodRouter.post(
  "/staff/hod/departments/:id/courses",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }

    const { code, title, lecturerEmail, academicSessionId, level, term, programmeId, creditUnits } = req.body || {};
    if (!code || !title) return res.status(400).json({ error: "code and title are required." });
    // Grade weights set at creation (quiz %, assignment %; exam gets the rest, above 0).
    await ensureCourseWeightSchema();
    const weights = req.body.quizWeightPercent !== undefined || req.body.assignmentWeightPercent !== undefined ? checkWeights(req.body) : null;
    if (weights && !weights.ok) return res.status(400).json({ error: weights.error });
    const trimmedEmail = (lecturerEmail || "").trim().toLowerCase();
    if (!trimmedEmail) return res.status(400).json({ error: "lecturerEmail is required." });

    const lecturer = await pool.query(
      "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2",
      [req.staff.institutionId, trimmedEmail]
    );
    if (lecturer.rowCount === 0) return res.status(404).json({ error: "No staff with that email at your institution." });
    const target = lecturer.rows[0];
    const existingCourse = await findExistingCourse(req.staff.institutionId, code);
    if (existingCourse) {
      return res.status(409).json({ error: duplicateCourseMessage(existingCourse, academicSessionId), existing: { id: existingCourse.id, code: existingCourse.code, title: existingCourse.title, coordinatorName: existingCourse.coordinator_name, coordinatorEmail: existingCourse.coordinator_email } });
    }

    // Academic-staff exclusivity (see DECISIONS.md "Academic staff
    // exclusivity") — coordinating a course is academic involvement.
    if (await isNonAcademicOfficer(req.staff.institutionId, target.id)) {
      return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
    }

    if (programmeId) {
      const programmeCheck = await pool.query(
        "SELECT id FROM programmes WHERE id = $1 AND department_id = $2",
        [programmeId, department.id]
      );
      if (programmeCheck.rowCount === 0) return res.status(400).json({ error: "Programme not found in this department." });
    }

    try {
      const result = await pool.query(
        `INSERT INTO courses (institution_id, code, title, coordinator_id, department_id, academic_session_id, level, term, programme_id, approval_status, approved_by, approved_at, credit_units, ca_weight_percent, assignment_weight_percent)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'approved',$4,now(),COALESCE($10, 3), COALESCE($11, 30), COALESCE($12, 0))
         RETURNING *`,
        [
          req.staff.institutionId,
          code.trim().toUpperCase(),
          title.trim(),
          target.id,
          department.id,
          academicSessionId || null,
          level || null,
          term ? term.trim() : null,
          programmeId || null,
          creditUnits ? Number(creditUnits) : null,
          weights ? weights.ca : null,
          weights ? weights.assignment : null,
        ]
      );
      // A new course in a programme with automatic rosters gets its students (2026-11-05).
      autoRosterSoon({ institutionId: req.staff.institutionId, programmeIds: result.rows[0].programme_id ? [result.rows[0].programme_id] : await programmesOfDepartments([department.id]) });
      // Co-lecturers named at creation (optional, comma-separated emails) join as co-lecturers.
      const coLecturers = [];
      const notAdded = [];
      const wanted = String(req.body.coLecturerEmails || "").split(/[,;\s]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
      for (const em of [...new Set(wanted)]) {
        const st = await pool.query("SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2", [req.staff.institutionId, em]);
        if (st.rowCount === 0) { notAdded.push(`${em} (no staff account)`); continue; }
        if (st.rows[0].id === target.id) continue;
        if (await isNonAcademicOfficer(req.staff.institutionId, st.rows[0].id)) { notAdded.push(`${em} (not academic staff)`); continue; }
        await pool.query("INSERT INTO course_invigilators (course_id, staff_id, added_by, role) VALUES ($1,$2,$3,'co_lecturer') ON CONFLICT DO NOTHING", [result.rows[0].id, st.rows[0].id, req.staff.staffId]);
        coLecturers.push({ id: st.rows[0].id, fullName: st.rows[0].full_name, email: st.rows[0].email });
      }
      res.status(201).json({ course: result.rows[0], coordinator: { id: target.id, fullName: target.full_name, email: target.email }, coLecturers, notAdded });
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
  })
);

// The HOD can reassign a course in this department, or add people to it, without the
// coordinator (for when the coordinator has left or cannot be reached).
async function loadDeptCourseForHod(req, res) {
  const department = await loadDepartment(req.params.id, req.staff);
  if (!department) { res.status(404).json({ error: "Department not found." }); return null; }
  if (department.head_staff_id !== req.staff.staffId) { res.status(403).json({ error: "You're not the head of this department." }); return null; }
  const course = (await pool.query("SELECT * FROM courses WHERE id = $1 AND department_id = $2 AND institution_id = $3", [req.params.courseId, department.id, req.staff.institutionId])).rows[0];
  if (!course) { res.status(404).json({ error: "Course not found in this department." }); return null; }
  const email = String(req.body?.email || "").trim().toLowerCase();
  if (!email) { res.status(400).json({ error: "Enter the lecturer's email." }); return null; }
  const found = await pool.query("SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2", [req.staff.institutionId, email]);
  if (found.rowCount === 0) { res.status(404).json({ error: "No staff account with that email at your institution. They need an existing account first." }); return null; }
  const person = found.rows[0];
  if (await isNonAcademicOfficer(req.staff.institutionId, person.id)) { res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE }); return null; }
  return { department, course, person };
}

hodRouter.patch(
  "/staff/hod/departments/:id/courses/:courseId/coordinator",
  ah(async (req, res) => {
    const ctx = await loadDeptCourseForHod(req, res);
    if (!ctx) return;
    const { course, person } = ctx;
    if (person.id === course.coordinator_id) return res.status(400).json({ error: `${person.full_name} is already the coordinator.` });
    const outgoingId = course.coordinator_id;
    const removeOutgoing = !!req.body?.removeOutgoing;
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE courses SET coordinator_id = $1 WHERE id = $2", [person.id, course.id]);
      await client.query("DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2", [course.id, person.id]);
      if (removeOutgoing) {
        await client.query("DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2", [course.id, outgoingId]);
      } else {
        await client.query(
          `INSERT INTO course_invigilators (course_id, staff_id, added_by, role) VALUES ($1, $2, $3, 'co_lecturer')
           ON CONFLICT (course_id, staff_id) DO UPDATE SET role = 'co_lecturer'`,
          [course.id, outgoingId, person.id]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "course.hod_change_coordinator",
      entityType: "course",
      entityId: course.id,
      before: { coordinator_id: outgoingId },
      after: { coordinator_id: person.id },
      reason: null,
    }).catch(() => {});
    res.json({ course: { id: course.id, code: course.code }, coordinator: { id: person.id, fullName: person.full_name, email: person.email } });
  })
);

hodRouter.post(
  "/staff/hod/departments/:id/courses/:courseId/team",
  ah(async (req, res) => {
    const ctx = await loadDeptCourseForHod(req, res);
    if (!ctx) return;
    const { course, person } = ctx;
    const role = req.body?.role === "invigilator" ? "invigilator" : "co_lecturer";
    if (person.id === course.coordinator_id) return res.status(400).json({ error: `${person.full_name} is already the coordinator of this course.` });
    try {
      await pool.query("INSERT INTO course_invigilators (course_id, staff_id, added_by, role) VALUES ($1,$2,$3,$4)", [course.id, person.id, req.staff.staffId, role]);
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: `${person.full_name} is already on this course.` });
      throw err;
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "course.hod_add_team_member",
      entityType: "course",
      entityId: course.id,
      before: null,
      after: { staff_id: person.id, role },
      reason: null,
    }).catch(() => {});
    res.status(201).json({ member: { id: person.id, fullName: person.full_name, email: person.email, role } });
  })
);

// Courses awaiting this HOD's approval decision (self-created by a
// lecturer, still pending) — HOD-of-this-department-only, same tier as
// the results/admission queues above.
hodRouter.get(
  "/staff/hod/departments/:id/course-approvals",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }
    const result = await pool.query(
      `SELECT c.*, ex.full_name AS coordinator_name, ex.email AS coordinator_email
       FROM courses c JOIN staff ex ON ex.id = c.coordinator_id
       WHERE c.department_id = $1 AND c.approval_status = 'pending_hod_approval'
       ORDER BY c.created_at`,
      [department.id]
    );
    res.json({ courses: result.rows });
  })
);

// Carry-over ruling (HOD only, per course, applies to every student on the
// course including those who already registered). For a department that
// started on Varsitor part-way through a session and entered an earlier
// semester's courses: those registrations are first-time, not carry-overs.
hodRouter.patch(
  "/staff/hod/courses/:courseId/carryover-ruling",
  ah(async (req, res) => {
    const { notCarryover } = req.body || {};
    if (typeof notCarryover !== "boolean") return res.status(400).json({ error: "notCarryover (boolean) is required." });
    await ensureCarryoverSchema();
    const course = await pool.query(
      `SELECT id, code, department_id, not_carryover FROM courses WHERE id = $1 AND institution_id = $2`,
      [req.params.courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) return res.status(404).json({ error: "Course not found." });
    const department = course.rows[0].department_id ? await loadDepartment(course.rows[0].department_id, req.staff) : null;
    if (!department || department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "Only the head of this course's department can rule on carry-over." });
    }
    const result = await pool.query(
      `UPDATE courses SET not_carryover = $2 WHERE id = $1 RETURNING id, code, not_carryover`,
      [course.rows[0].id, notCarryover]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "course.carryover_ruling",
      entityType: "course",
      entityId: course.rows[0].id,
      before: { not_carryover: !!course.rows[0].not_carryover },
      after: { not_carryover: notCarryover },
    });
    res.json({ course: result.rows[0] });
  })
);

// Compulsory (C) or Elective (E), several courses at once (2026-11-05). Head of the courses' own department only;
// every course must belong to that department or nothing is saved. Each change goes into the activity log.
hodRouter.patch(
  "/staff/hod/departments/:id/course-status",
  ah(async (req, res) => {
    const { status } = req.body || {};
    if (status !== "C" && status !== "E") return res.status(400).json({ error: "Choose C (compulsory) or E (elective)." });
    const ids = [...new Set((Array.isArray(req.body?.courseIds) ? req.body.courseIds : []).map(String))];
    if (ids.length === 0) return res.status(400).json({ error: "Tick at least one course." });
    if (ids.length > 1000 || !ids.every((x) => /^[0-9a-f-]{36}$/i.test(x))) return res.status(400).json({ error: "Choose courses from the list." });
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) return res.status(403).json({ error: "You're not the head of this department." });
    await ensureCarryoverSchema();
    const found = await pool.query(
      "SELECT id, code, course_status FROM courses WHERE id = ANY($1::uuid[]) AND department_id = $2 AND institution_id = $3",
      [ids, department.id, req.staff.institutionId]
    );
    if (found.rowCount !== ids.length) return res.status(404).json({ error: "Choose only this department's courses." });
    const toChange = found.rows.filter((c) => c.course_status !== status);
    if (toChange.length) {
      await pool.query("UPDATE courses SET course_status = $2 WHERE id = ANY($1::uuid[])", [toChange.map((c) => c.id), status]);
    }
    for (const c of toChange) {
      await recordActivity({
        institutionId: req.staff.institutionId,
        actorStaffId: req.staff.staffId,
        actorRole: "hod",
        action: "course.status_set",
        entityType: "course",
        entityId: c.id,
        before: { course_status: c.course_status },
        after: { course_status: status },
      }).catch(() => {});
    }
    res.json({ changed: toChange.length, unchanged: ids.length - toChange.length });
  })
);

// How students of this department may register a course from an earlier
// semester or level (see lib/backRegPolicy.js). Department head only.
hodRouter.patch(
  "/staff/hod/departments/:id/back-registration-policy",
  ah(async (req, res) => {
    const policy = String((req.body || {}).policy || "");
    if (!BACK_REG_POLICIES.includes(policy)) return res.status(400).json({ error: "Choose one of the listed policies." });
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "Only the head of this department can set this policy." });
    }
    await ensureBackRegSchema();
    const before = await loadDepartmentPolicy(department.id);
    await pool.query("UPDATE departments SET back_registration_policy = $2 WHERE id = $1", [department.id, policy]);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "department.back_registration_policy",
      entityType: "department",
      entityId: department.id,
      before: { policy: before },
      after: { policy },
    });
    res.json({ policy });
  })
);

// approve: true → 'approved' (now visible to students for
// registration); approve: false → 'rejected' with a reason (the
// coordinator can see why on their own Courses page — unlike results
// decisions, there's no "resubmit" path here since nothing about the
// course itself needs correcting most of the time; the coordinator can
// just talk to their HOD directly).
hodRouter.patch(
  "/staff/hod/courses/:courseId/approval",
  ah(async (req, res) => {
    const { approve, reason } = req.body || {};
    if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

    const course = await pool.query(
      `SELECT * FROM courses WHERE id = $1 AND institution_id = $2 AND approval_status = 'pending_hod_approval'`,
      [req.params.courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) return res.status(404).json({ error: "No course awaiting approval with that id." });
    const department = await loadDepartment(course.rows[0].department_id, req.staff);
    if (!department || department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this course's department." });
    }

    const result = await pool.query(
      `UPDATE courses
       SET approval_status = $2, approved_by = $3, approved_at = now(),
           approval_reject_reason = $4
       WHERE id = $1 RETURNING *`,
      [course.rows[0].id, approve ? "approved" : "rejected", req.staff.staffId, approve ? null : (reason ? String(reason) : null)]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "course.approval_decision",
      entityType: "course",
      entityId: course.rows[0].id,
      before: { approval_status: "pending_hod_approval" },
      after: { approval_status: result.rows[0].approval_status },
      reason: approve ? null : (reason ? String(reason) : null),
    });
    res.json({ course: result.rows[0] });
  })
);

// =====================================================================
// Programmes (see DECISIONS.md "Course creation: HOD create+assign,
// lecturer self-serve + HOD approval, and Programmes") — a department's
// degree/curriculum container (e.g. "B.Sc Neurobiotics"), just a name +
// duration. Created and edited by the Admissions HOD since 2026-10-04
// (see below); anyone can read the institution-wide list via /staff/academic-structure
// (routes/institutionAdmin.js) to populate a course's optional Programme
// dropdown.
// =====================================================================

// A department HOD creates and edits programmes (undergraduate and postgraduate) in their OWN department
// (2026-10-28, reverses the 2026-10-04 "Admissions only" rule; the Admissions HOD can still create for any
// department, and keeps the admission settings: pass marks, entrance tests, whether it accepts applications).
async function ownDepartment(req, res) {
  const department = await loadDepartment(req.params.id, req.staff);
  if (!department) {
    res.status(404).json({ error: "Department not found." });
    return null;
  }
  if (department.head_staff_id !== req.staff.staffId) {
    res.status(403).json({ error: "You're not the head of this department." });
    return null;
  }
  if (department.is_admissions) {
    res.status(400).json({ error: "A programme belongs to an academic department, not the admissions office." });
    return null;
  }
  return department;
}
const years = (v) => {
  const n = Number(v);
  return Number.isInteger(n) && n >= 1 && n <= 10 ? n : null;
};

hodRouter.post(
  "/staff/hod/departments/:id/programmes",
  ah(async (req, res) => {
    const department = await ownDepartment(req, res);
    if (!department) return;
    const b = req.body || {};
    const name = String(b.name || "").trim();
    if (!name) return res.status(400).json({ error: "Enter the programme name (e.g. Physiotherapy)." });
    if (b.level !== "undergraduate" && b.level !== "postgraduate") return res.status(400).json({ error: "Choose Undergraduate or Postgraduate." });
    const dur = years(b.durationYears);
    if (!dur) return res.status(400).json({ error: "Duration must be a whole number of years from 1 to 10." });
    await ensureStandingColumns();
    const range = parseExamRange(b.examFirst, b.examLast);
    if (range.error) return res.status(400).json({ error: range.error });
    let created;
    try {
      created = (
        await pool.query(
          `INSERT INTO programmes (institution_id, department_id, name, duration_years, level, degree_awarded, created_by, exam_name, exam_first, exam_last)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id, name, department_id, duration_years, level, degree_awarded, exam_name, exam_first, exam_last`,
          [req.staff.institutionId, department.id, name, dur, b.level, String(b.degreeAwarded || "").trim() || null, req.staff.staffId, String(b.examName || "").trim().slice(0, 30) || null, range.first, range.last]
        )
      ).rows[0];
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: `A programme named "${name}" already exists in this department.` });
      throw err;
    }
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "programme.create",
      entityType: "programme", entityId: created.id, matricNumber: null, before: null,
      after: { name, departmentId: department.id, durationYears: dur, level: b.level },
    });
    res.status(201).json({ programme: created });
  })
);

hodRouter.patch(
  "/staff/hod/programmes/:id",
  ah(async (req, res) => {
    const prog = (await pool.query("SELECT id, department_id, name FROM programmes WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
    if (!prog) return res.status(404).json({ error: "Programme not found." });
    const dep = (await pool.query("SELECT head_staff_id FROM departments WHERE id = $1", [prog.department_id])).rows[0];
    if (!dep || dep.head_staff_id !== req.staff.staffId) return res.status(403).json({ error: "You're not the head of this programme's department." });
    const b = req.body || {};
    const name = b.name !== undefined ? String(b.name || "").trim() : null;
    if (name === "") return res.status(400).json({ error: "The programme name can't be blank." });
    if (b.level !== undefined && b.level !== "undergraduate" && b.level !== "postgraduate") return res.status(400).json({ error: "Choose Undergraduate or Postgraduate." });
    const dur = b.durationYears !== undefined ? years(b.durationYears) : null;
    if (b.durationYears !== undefined && !dur) return res.status(400).json({ error: "Duration must be a whole number of years from 1 to 10." });
    await ensureStandingColumns();
    const range = b.examFirst !== undefined || b.examLast !== undefined ? parseExamRange(b.examFirst, b.examLast) : null;
    if (range && range.error) return res.status(400).json({ error: range.error });
    try {
      await pool.query(
        `UPDATE programmes SET name = COALESCE($2, name), level = COALESCE($3, level), duration_years = COALESCE($4, duration_years),
           degree_awarded = CASE WHEN $5::boolean THEN $6 ELSE degree_awarded END,
           exam_name = CASE WHEN $7::boolean THEN $8 ELSE exam_name END,
           exam_first = CASE WHEN $9::boolean THEN $10 ELSE exam_first END,
           exam_last = CASE WHEN $9::boolean THEN $11 ELSE exam_last END WHERE id = $1`,
        [prog.id, name, b.level ?? null, dur, b.degreeAwarded !== undefined, String(b.degreeAwarded || "").trim() || null, b.examName !== undefined, String(b.examName || "").trim().slice(0, 30) || null, !!range, range ? range.first : null, range ? range.last : null]
      );
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: "A programme with that name already exists in this department." });
      throw err;
    }
    res.json({ ok: true });
  })
);

// ---- Streams / batches (2026-11-02) --------------------------------------------------------------------
// A programme can have streams (Stream A, Stream B ...). Each has its own level and professional exam stage; the HOD
// moves a whole stream forward in one step and its students follow. The department's own HOD only.
async function ownStream(req, res) {
  await ensureStandingColumns();
  const st = (
    await pool.query(
      `SELECT st.*, p.department_id, p.name AS programme_name FROM programme_streams st JOIN programmes p ON p.id = st.programme_id
        WHERE st.id = $1 AND st.institution_id = $2`,
      [req.params.sid, req.staff.institutionId]
    )
  ).rows[0];
  if (!st) {
    res.status(404).json({ error: "Stream not found." });
    return null;
  }
  const dep = (await pool.query("SELECT head_staff_id FROM departments WHERE id = $1", [st.department_id])).rows[0];
  if (!dep || dep.head_staff_id !== req.staff.staffId) {
    res.status(403).json({ error: "You're not the head of this stream's department." });
    return null;
  }
  return st;
}
const streamLevel = (v) => (Number.isInteger(Number(v)) && Number(v) >= 100 && Number(v) <= 900 && Number(v) % 100 === 0 ? Number(v) : null);
const streamStage = (v) => (v === undefined || v === null || v === "" ? null : Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 12 ? Number(v) : undefined);

hodRouter.get(
  "/staff/hod/departments/:id/streams",
  ah(async (req, res) => {
    const department = await ownDepartment(req, res);
    if (!department) return;
    await ensureStandingColumns();
    const r = await pool.query(
      `SELECT st.id, st.programme_id, st.name, st.level, st.professional_stage, p.name AS programme_name, p.exam_name, p.exam_first, p.exam_last,
              (SELECT count(*)::int FROM students s WHERE s.stream_id = st.id) AS students
         FROM programme_streams st JOIN programmes p ON p.id = st.programme_id
        WHERE p.department_id = $1 AND st.institution_id = $2 ORDER BY p.name, st.name`,
      [department.id, req.staff.institutionId]
    );
    res.json({ streams: r.rows.map((x) => ({ id: x.id, programmeId: x.programme_id, programmeName: x.programme_name, examName: x.exam_name, examFirst: x.exam_first, examLast: x.exam_last, name: x.name, level: x.level, professionalStage: x.professional_stage, students: x.students })) });
  })
);

hodRouter.post(
  "/staff/hod/departments/:id/streams",
  ah(async (req, res) => {
    const department = await ownDepartment(req, res);
    if (!department) return;
    await ensureStandingColumns();
    const b = req.body || {};
    const name = String(b.name || "").trim().slice(0, 40);
    if (!name) return res.status(400).json({ error: "Give the stream a name (for example Stream A)." });
    const level = streamLevel(b.level);
    if (!level) return res.status(400).json({ error: "Choose the stream's level (100 to 900)." });
    const stage = streamStage(b.professionalStage);
    if (stage === undefined) return res.status(400).json({ error: "The professional exam number must be from 1 to 12, or blank." });
    const prog = (await pool.query("SELECT id, exam_first, exam_last FROM programmes WHERE id = $1 AND department_id = $2 AND institution_id = $3", [b.programmeId, department.id, req.staff.institutionId])).rows[0];
    if (!prog) return res.status(400).json({ error: "Choose one of this department's programmes." });
    if (!stageAllowed(stage, prog)) return res.status(400).json({ error: `That exam number is outside this programme's range (${prog.exam_first} to ${prog.exam_last}).` });
    try {
      const row = (await pool.query("INSERT INTO programme_streams (institution_id, programme_id, name, level, professional_stage) VALUES ($1,$2,$3,$4,$5) RETURNING id", [req.staff.institutionId, prog.id, name, level, stage])).rows[0];
      res.status(201).json({ id: row.id });
    } catch (err) {
      if (err.code === "23505") return res.status(409).json({ error: `This programme already has a stream called "${name}".` });
      throw err;
    }
  })
);

// Move a whole stream forward (or correct it): its level and professional stage change, and every student in it follows.
hodRouter.post(
  "/staff/hod/streams/:sid/advance",
  ah(async (req, res) => {
    const st = await ownStream(req, res);
    if (!st) return;
    const b = req.body || {};
    const level = streamLevel(b.level);
    if (!level) return res.status(400).json({ error: "Choose the stream's new level (100 to 900)." });
    const stage = streamStage(b.professionalStage);
    if (stage === undefined) return res.status(400).json({ error: "The professional exam number must be from 1 to 12, or blank." });
    const pr = (await pool.query("SELECT exam_first, exam_last FROM programmes WHERE id = $1", [st.programme_id])).rows[0];
    if (!stageAllowed(stage, pr)) return res.status(400).json({ error: `That exam number is outside this programme's range (${pr.exam_first} to ${pr.exam_last}).` });
    await pool.query("UPDATE programme_streams SET level = $2, professional_stage = $3 WHERE id = $1", [st.id, level, stage]);
    const moved = await pool.query("UPDATE students SET current_level = $2, professional_stage = $3, level_source = 'staff' WHERE stream_id = $1", [st.id, level, stage]);
    autoRosterSoon({ institutionId: req.staff.institutionId, programmeIds: [st.programme_id] });
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "stream.advance",
      entityType: "stream", entityId: st.id, matricNumber: null,
      before: { level: st.level, professionalStage: st.professional_stage }, after: { level, professionalStage: stage, students: moved.rowCount },
    });
    res.json({ ok: true, students: moved.rowCount });
  })
);

// Put students into a stream by matric number. They take the stream's level and professional stage.
hodRouter.post(
  "/staff/hod/streams/:sid/students",
  ah(async (req, res) => {
    const st = await ownStream(req, res);
    if (!st) return;
    const matrics = [...new Set((Array.isArray(req.body?.matrics) ? req.body.matrics : String(req.body?.matrics || "").split(/[\s,;]+/)).map((m) => String(m).trim().toUpperCase()).filter(Boolean))].slice(0, 500);
    if (!matrics.length) return res.status(400).json({ error: "Type or paste at least one matric number." });
    const r = await pool.query(
      `UPDATE students SET stream_id = $1, programme_id = COALESCE(programme_id, $2), department_id = COALESCE(department_id, $3),
              current_level = $4, professional_stage = $5, level_source = 'staff'
        WHERE institution_id = $6 AND matric_number = ANY($7::text[]) AND (programme_id IS NULL OR programme_id = $2)
        RETURNING matric_number`,
      [st.id, st.programme_id, st.department_id, st.level, st.professional_stage, req.staff.institutionId, matrics]
    );
    const done = new Set(r.rows.map((x) => x.matric_number));
    if (done.size) autoRosterSoon({ institutionId: req.staff.institutionId, matrics: [...done] });
    res.json({ assigned: done.size, notAssigned: matrics.filter((m) => !done.has(m)) });
  })
);

hodRouter.delete(
  "/staff/hod/streams/:sid",
  ah(async (req, res) => {
    const st = await ownStream(req, res);
    if (!st) return;
    await pool.query("DELETE FROM programme_streams WHERE id = $1", [st.id]);
    res.json({ ok: true });
  })
);

// =====================================================================
// Bulk promotion (see DECISIONS.md "Bulk promotion: HOD-set criteria,
// per-student overrides, automatic carryover flagging") — an HOD sets
// their own department's eligibility criteria (min CGPA and/or max
// outstanding carried-over courses, both optional/nullable), previews
// who at a given level currently qualifies, can override any individual
// student's computed result either way, then runs the actual bulk
// current_level update for whoever is eligible at that moment (an
// override always wins over the computed check). Failed-and-not-since-
// passed courses are surfaced via lib/grading.js's outstandingCarryOvers
// — already built for the HOD's existing carry-over view — rather than
// a new grade-tracking table. HOD-of-department-only, same
// head_staff_id check as every other route in this file.
// =====================================================================

function toPromotionCriteria(department) {
  return {
    minCgpa: department.promotion_min_cgpa != null ? Number(department.promotion_min_cgpa) : null,
    maxCarriedCourses: department.promotion_max_carried_courses,
  };
}

async function requireHeadOf(departmentId, staff, res) {
  const department = await loadDepartment(departmentId, staff);
  if (!department) {
    res.status(404).json({ error: "Department not found." });
    return null;
  }
  if (department.head_staff_id !== staff.staffId) {
    res.status(403).json({ error: "You're not the head of this department." });
    return null;
  }
  return department;
}

hodRouter.get(
  "/staff/hod/departments/:id/promotion-criteria",
  ah(async (req, res) => {
    const department = await requireHeadOf(req.params.id, req.staff, res);
    if (!department) return;
    res.json({ criteria: toPromotionCriteria(department) });
  })
);

hodRouter.patch(
  "/staff/hod/departments/:id/promotion-criteria",
  ah(async (req, res) => {
    const department = await requireHeadOf(req.params.id, req.staff, res);
    if (!department) return;
    const { minCgpa, maxCarriedCourses } = req.body || {};
    let minCgpaValue = department.promotion_min_cgpa;
    if (minCgpa !== undefined) {
      if (minCgpa === null || minCgpa === "") {
        minCgpaValue = null;
      } else {
        const n = Number(minCgpa);
        if (!Number.isFinite(n) || n < 0) return res.status(400).json({ error: "minCgpa must be a non-negative number, or null to clear it." });
        minCgpaValue = n;
      }
    }
    let maxCarriedValue = department.promotion_max_carried_courses;
    if (maxCarriedCourses !== undefined) {
      if (maxCarriedCourses === null || maxCarriedCourses === "") {
        maxCarriedValue = null;
      } else {
        const n = Number(maxCarriedCourses);
        if (!Number.isInteger(n) || n < 0) return res.status(400).json({ error: "maxCarriedCourses must be a non-negative whole number, or null to clear it." });
        maxCarriedValue = n;
      }
    }
    const result = await pool.query(
      `UPDATE departments SET promotion_min_cgpa = $2, promotion_max_carried_courses = $3 WHERE id = $1 RETURNING *`,
      [department.id, minCgpaValue, maxCarriedValue]
    );
    res.json({ criteria: toPromotionCriteria(result.rows[0]) });
  })
);

// Computes, for one student, the same {cgpa, carriedCourses, override,
// eligible, reason} shape used by both the preview (read-only) and the
// promote action (which re-derives this fresh rather than trusting a
// stale preview a browser tab might have open).
async function evaluatePromotion(student, department, overridesByStudent) {
  const cgpa = student.cgpa != null ? Number(student.cgpa) : null;
  // A course the HOD ruled "not a carry-over" doesn't count as one while
  // it is simply still awaiting sign-off (a failed result still counts).
  const carryOvers = student.matric_number
    ? (await outstandingCarryOvers(department.institution_id, student.matric_number))
        .filter((c) => !(c.notCarryover && c.reason === "Awaiting final sign-off"))
    : [];
  const override = overridesByStudent.get(student.id) || null;

  const failsMinCgpa = department.promotion_min_cgpa != null && (cgpa == null || cgpa < Number(department.promotion_min_cgpa));
  // A student on a Professional programme is judged by subjects (the programme's own promotion rules) rather than by a count of carried courses.
  const pro = await professionalPromotion(department.institution_id, student);
  const failsMaxCarried = !pro && department.promotion_max_carried_courses != null && carryOvers.length > department.promotion_max_carried_courses;

  let eligible;
  let reason;
  if (override) {
    eligible = override.decision === "promote";
    reason = override.decision === "promote" ? `Manual override: promote (${override.note || "no note"})` : `Manual override: hold (${override.note || "no note"})`;
  } else if (pro && pro.blocks.length) {
    eligible = false;
    reason = [failsMinCgpa ? `CGPA below the department's minimum (${department.promotion_min_cgpa})` : null, ...pro.blocks].filter(Boolean).join("; ");
  } else if (failsMinCgpa && failsMaxCarried) {
    eligible = false;
    reason = `Below minimum CGPA and over the carried-course limit`;
  } else if (failsMinCgpa) {
    eligible = false;
    reason = `CGPA below the department's minimum (${department.promotion_min_cgpa})`;
  } else if (failsMaxCarried) {
    eligible = false;
    reason = `${carryOvers.length} carried-over course(s) exceeds the department's limit (${department.promotion_max_carried_courses})`;
  } else {
    eligible = true;
    reason = "Meets promotion criteria";
  }

  return {
    studentId: student.id,
    matricNumber: student.matric_number,
    fullName: student.full_name,
    cgpa,
    carriedOverCourses: carryOvers.map((c) => ({ code: c.code, title: c.title, reason: c.reason })),
    override: override ? { decision: override.decision, note: override.note } : null,
    eligible,
    reason,
    professional: pro ? { programmeName: pro.programmeName, rules: pro.rules, subjects: pro.subjects, counts: pro.counts } : null,
  };
}

hodRouter.get(
  "/staff/hod/departments/:id/promotion-preview",
  ah(async (req, res) => {
    const department = await requireHeadOf(req.params.id, req.staff, res);
    if (!department) return;
    const fromLevel = Number(req.query.fromLevel);
    if (!Number.isInteger(fromLevel) || fromLevel <= 0) return res.status(400).json({ error: "fromLevel query parameter must be a positive whole number." });

    const studentsRes = await pool.query(
      `SELECT * FROM students WHERE institution_id = $1 AND department_id = $2 AND current_level = $3 AND status = 'active' ORDER BY full_name`,
      [req.staff.institutionId, department.id, fromLevel]
    );
    const overridesRes = await pool.query(
      `SELECT * FROM promotion_overrides WHERE department_id = $1`,
      [department.id]
    );
    const overridesByStudent = new Map(overridesRes.rows.map((o) => [o.student_id, o]));

    const students = [];
    for (const student of studentsRes.rows) {
      students.push(await evaluatePromotion(student, department, overridesByStudent));
    }
    res.json({ fromLevel, students });
  })
);

hodRouter.post(
  "/staff/hod/departments/:id/promotion-overrides",
  ah(async (req, res) => {
    const department = await requireHeadOf(req.params.id, req.staff, res);
    if (!department) return;
    const { studentId, decision, note } = req.body || {};
    if (!studentId) return res.status(400).json({ error: "studentId is required." });
    if (decision !== "promote" && decision !== "hold") return res.status(400).json({ error: "decision must be 'promote' or 'hold'." });
    const studentRes = await pool.query(
      "SELECT * FROM students WHERE id = $1 AND institution_id = $2 AND department_id = $3",
      [studentId, req.staff.institutionId, department.id]
    );
    if (studentRes.rowCount === 0) return res.status(404).json({ error: "Student not found in this department." });

    const result = await pool.query(
      `INSERT INTO promotion_overrides (department_id, student_id, decision, note, created_by)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (department_id, student_id) DO UPDATE SET decision = $3, note = $4, created_by = $5, created_at = now()
       RETURNING *`,
      [department.id, studentId, decision, (note || "").trim() || null, req.staff.staffId]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "promotion.override_set",
      entityType: "student",
      entityId: studentId,
      matricNumber: studentRes.rows[0].matric_number,
      after: { decision, note: result.rows[0].note },
    });
    res.status(201).json({ override: { decision: result.rows[0].decision, note: result.rows[0].note } });
  })
);

hodRouter.delete(
  "/staff/hod/departments/:id/promotion-overrides/:studentId",
  ah(async (req, res) => {
    const department = await requireHeadOf(req.params.id, req.staff, res);
    if (!department) return;
    const result = await pool.query(
      `DELETE FROM promotion_overrides WHERE department_id = $1 AND student_id = $2 RETURNING *`,
      [department.id, req.params.studentId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No override set for that student." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "promotion.override_cleared",
      entityType: "student",
      entityId: req.params.studentId,
      before: { decision: result.rows[0].decision, note: result.rows[0].note },
    });
    res.json({ ok: true });
  })
);

hodRouter.post(
  "/staff/hod/departments/:id/promote",
  ah(async (req, res) => {
    const department = await requireHeadOf(req.params.id, req.staff, res);
    if (!department) return;
    const fromLevel = Number(req.body?.fromLevel);
    const toLevel = Number(req.body?.toLevel);
    await ensureStandingColumns();
    if (!Number.isInteger(fromLevel) || fromLevel <= 0) return res.status(400).json({ error: "fromLevel must be a positive whole number." });
    if (!Number.isInteger(toLevel) || toLevel <= 0) return res.status(400).json({ error: "toLevel must be a positive whole number." });

    const studentsRes = await pool.query(
      `SELECT * FROM students WHERE institution_id = $1 AND department_id = $2 AND current_level = $3 AND status = 'active' ORDER BY full_name`,
      [req.staff.institutionId, department.id, fromLevel]
    );
    const overridesRes = await pool.query(`SELECT * FROM promotion_overrides WHERE department_id = $1`, [department.id]);
    const overridesByStudent = new Map(overridesRes.rows.map((o) => [o.student_id, o]));

    const promoted = [];
    const held = [];
    for (const student of studentsRes.rows) {
      const evaluation = await evaluatePromotion(student, department, overridesByStudent);
      if (evaluation.eligible) {
        await pool.query("UPDATE students SET current_level = $2, level_source = 'staff' WHERE id = $1", [student.id, toLevel]);
        await recordActivity({
          institutionId: req.staff.institutionId,
          actorStaffId: req.staff.staffId,
          actorRole: "hod",
          action: "student.promoted",
          entityType: "student",
          entityId: student.id,
          matricNumber: student.matric_number,
          before: { currentLevel: fromLevel },
          after: { currentLevel: toLevel, reason: evaluation.reason },
        });
        promoted.push({ studentId: student.id, matricNumber: student.matric_number, fullName: student.full_name });
      } else {
        await recordActivity({
          institutionId: req.staff.institutionId,
          actorStaffId: req.staff.staffId,
          actorRole: "hod",
          action: "student.promotion_held",
          entityType: "student",
          entityId: student.id,
          matricNumber: student.matric_number,
          before: { currentLevel: fromLevel },
          after: { currentLevel: fromLevel, reason: evaluation.reason },
        });
        held.push({ studentId: student.id, matricNumber: student.matric_number, fullName: student.full_name, reason: evaluation.reason });
      }
    }
    // Promoted students join the next level's courses at once in programmes with automatic rosters (2026-11-05).
    if (promoted.length) autoRosterSoon({ institutionId: req.staff.institutionId, studentIds: promoted.map((p) => p.studentId) });
    res.json({ fromLevel, toLevel, promoted, held });
  })
);

// Department activity (2026-10-05): a read-only picture of what is going on
// in the department, limited to lectures and exams. For every course the
// HOD sees who coordinates it and who else teaches or invigilates; for
// every lecture, who delivered it, when, and which syllabus week it
// belongs to; for every exam or quiz, which course, who wrote it (the
// coordinator is marked CO) and, for quizzes generated from a lecture,
// which week's quiz it is. HOD-of-this-department-only, like the rest of
// this file.
hodRouter.get(
  "/staff/hod/departments/:id/activity",
  ah(async (req, res) => {
    const department = await loadDepartment(req.params.id, req.staff);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (department.head_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the head of this department." });
    }

    const courseRes = await pool.query(
      `SELECT c.id, c.code, c.title, c.level, c.archived_at, c.coordinator_id, coord.full_name AS coordinator_name
       FROM courses c
       LEFT JOIN staff coord ON coord.id = c.coordinator_id
       WHERE c.department_id = $1
       ORDER BY c.code`,
      [department.id]
    );
    const courseIds = courseRes.rows.map((c) => c.id);
    const empty = { rows: [] };

    const teamRes = courseIds.length
      ? await pool.query(
          `SELECT ci.course_id, ci.staff_id, ci.role, st.full_name, st.email
           FROM course_invigilators ci JOIN staff st ON st.id = ci.staff_id
           WHERE ci.course_id = ANY($1::uuid[])
           ORDER BY st.full_name`,
          [courseIds]
        )
      : empty;

    const lectureRes = courseIds.length
      ? await pool.query(
          `SELECT l.id, l.course_id, l.title, l.week_number, l.kind, l.status, l.created_by,
                  l.started_at, l.ended_at, l.created_at, st.full_name AS by_name
           FROM lectures l LEFT JOIN staff st ON st.id = l.created_by
           WHERE l.course_id = ANY($1::uuid[])
           ORDER BY COALESCE(l.ended_at, l.started_at, l.created_at) DESC
           LIMIT 500`,
          [courseIds]
        )
      : empty;

    const examRes = courseIds.length
      ? await pool.query(
          `SELECT e.id, e.course_id, e.title, e.kind, e.is_published, e.starts_at, e.created_at, e.created_by,
                  creator.full_name AS creator_name, m.title AS module_title,
                  (SELECT l.week_number FROM lectures l WHERE l.auto_ca_exam_id = e.id LIMIT 1) AS week_number,
                  (SELECT count(*)::int FROM questions q WHERE q.exam_id = e.id) AS question_count
           FROM exams e
           LEFT JOIN staff creator ON creator.id = e.created_by
           LEFT JOIN modules m ON m.id = e.module_id
           WHERE e.course_id = ANY($1::uuid[])
           ORDER BY e.created_at DESC
           LIMIT 500`,
          [courseIds]
        )
      : empty;

    const authorRes = examRes.rows.length
      ? await pool.query(
          `SELECT DISTINCT q.exam_id, q.created_by AS staff_id, st.full_name
           FROM questions q JOIN staff st ON st.id = q.created_by
           WHERE q.exam_id = ANY($1::uuid[])`,
          [examRes.rows.map((e) => e.id)]
        )
      : empty;

    const homeRes = await pool.query(
      "SELECT id, full_name, email FROM staff WHERE department_id = $1 ORDER BY full_name",
      [department.id]
    );

    const courseById = new Map(courseRes.rows.map((c) => [c.id, c]));
    const teamByCourse = new Map();
    teamRes.rows.forEach((t) => {
      if (!teamByCourse.has(t.course_id)) teamByCourse.set(t.course_id, []);
      teamByCourse.get(t.course_id).push({ id: t.staff_id, name: t.full_name, role: t.role });
    });

    const courses = courseRes.rows.map((c) => ({
      id: c.id,
      code: c.code,
      title: c.title,
      level: c.level,
      archived: !!c.archived_at,
      coordinator: c.coordinator_id ? { id: c.coordinator_id, name: c.coordinator_name } : null,
      coLecturers: (teamByCourse.get(c.id) || []).filter((t) => t.role === "co_lecturer"),
      invigilators: (teamByCourse.get(c.id) || []).filter((t) => t.role !== "co_lecturer"),
    }));

    const lectures = lectureRes.rows.map((l) => {
      const c = courseById.get(l.course_id);
      const delivered = l.status === "ended" || l.status === "ready";
      return {
        id: l.id,
        courseId: l.course_id,
        courseCode: c?.code,
        courseTitle: c?.title,
        title: l.title,
        week: l.week_number,
        kind: l.kind,
        status: l.status,
        delivered,
        date: l.ended_at || l.started_at || l.created_at,
        byName: l.by_name || null,
        byIsCoordinator: !!l.created_by && l.created_by === c?.coordinator_id,
      };
    });

    const authorsByExam = new Map();
    authorRes.rows.forEach((a) => {
      if (!authorsByExam.has(a.exam_id)) authorsByExam.set(a.exam_id, new Map());
      authorsByExam.get(a.exam_id).set(a.staff_id, a.full_name);
    });

    const exams = examRes.rows.map((e) => {
      const c = courseById.get(e.course_id);
      const authors = new Map(authorsByExam.get(e.id) || []);
      if (e.created_by && e.creator_name) authors.set(e.created_by, e.creator_name);
      if (authors.size === 0 && c?.coordinator_id) authors.set(c.coordinator_id, c.coordinator_name);
      const by = [...authors.entries()]
        .map(([id, name]) => ({ id, name, isCoordinator: id === c?.coordinator_id }))
        .sort((a, b) => Number(b.isCoordinator) - Number(a.isCoordinator));
      return {
        id: e.id,
        courseId: e.course_id,
        courseCode: c?.code,
        courseTitle: c?.title,
        title: e.title,
        kind: e.kind,
        week: e.week_number,
        moduleTitle: e.module_title || null,
        published: !!e.is_published,
        questionCount: e.question_count,
        date: e.starts_at || e.created_at,
        by,
      };
    });

    // Everyone in the department, with the courses they are attached to.
    const people = new Map();
    const person = (id, name, email) => {
      if (!people.has(id)) people.set(id, { id, name, email: email || null, assignments: [] });
      return people.get(id);
    };
    homeRes.rows.forEach((s) => person(s.id, s.full_name, s.email));
    courses.forEach((c) => {
      if (c.coordinator) person(c.coordinator.id, c.coordinator.name).assignments.push({ courseId: c.id, code: c.code, title: c.title, role: "Coordinator" });
      c.coLecturers.forEach((t) => person(t.id, t.name).assignments.push({ courseId: c.id, code: c.code, title: c.title, role: "Co-lecturer" }));
      c.invigilators.forEach((t) => person(t.id, t.name).assignments.push({ courseId: c.id, code: c.code, title: c.title, role: "Invigilator" }));
    });
    const lecturers = [...people.values()].sort((a, b) => a.name.localeCompare(b.name));

    res.json({
      department: { id: department.id, name: department.name },
      courses,
      lecturers,
      lectures,
      exams,
    });
  })
);
