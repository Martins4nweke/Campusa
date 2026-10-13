// Dean (see PLATFORM_BLUEPRINT.md §1/§3/§5, Phase 4) — full oversight
// across every Department in their Faculty, and the Dean leg of the
// results-approval chain. Unlike HOD, a Dean is NOT self-serve —
// assigned by the Institution Coordinator via
// PATCH /institution-admin/faculties/:id { deanStaffId } (Phase 1),
// reused here rather than duplicated.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { notifyResultsDeclared } from "../lib/push.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recomputeCgpaForRoster, computeSemesterGpas } from "../lib/grading.js";
import { recordActivity } from "../lib/auditLog.js";
import { institutionAssets } from "../lib/storage.js";
import { loadResultSheetContext, generateResultSheetPdf, generateBulkResultSheetPdf } from "../lib/resultSheet.js";

export const deanRouter = Router();
deanRouter.use(requireStaff);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function loadFaculty(facultyId, staff) {
  const res = await pool.query(
    "SELECT * FROM faculties WHERE id = $1 AND institution_id = $2",
    [facultyId, staff.institutionId]
  );
  return res.rows[0] || null;
}

deanRouter.get(
  "/staff/dean/my-faculties",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT * FROM faculties WHERE institution_id = $1 AND dean_staff_id = $2 ORDER BY name",
      [req.staff.institutionId, req.staff.staffId]
    );
    res.json({ faculties: result.rows });
  })
);

// Read-only oversight across every Department under this Faculty (see
// PLATFORM_BLUEPRINT.md §5 — "Dean must have access to all Department
// under him, and all courses in those departments and all students in
// those department"). Same shape as HOD's overview, one tier up.
deanRouter.get(
  "/staff/dean/faculties/:id/overview",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const nameFilter = (req.query.name || "").trim();

    const departments = await pool.query(
      "SELECT id, name, short_code FROM departments WHERE faculty_id = $1 ORDER BY name",
      [faculty.id]
    );

    const courses = await pool.query(
      `SELECT c.id, c.code, c.title, c.result_status, d.name AS department_name, ex.full_name AS coordinator_name
       FROM courses c
       JOIN departments d ON d.id = c.department_id
       JOIN staff ex ON ex.id = c.coordinator_id
       WHERE d.faculty_id = $1
       ORDER BY d.name, c.created_at DESC`,
      [faculty.id]
    );

    const lecturers = await pool.query(
      `SELECT DISTINCT ex.id, ex.full_name, ex.email, d.name AS department_name
       FROM staff ex
       JOIN departments d ON d.id = ex.department_id
       WHERE d.faculty_id = $1
       ORDER BY ex.full_name`,
      [faculty.id]
    );

    const students = await pool.query(
      `SELECT DISTINCT cr.matric_number, cr.full_name, cr.email, d.name AS department_name
       FROM course_roster cr
       JOIN courses c ON c.id = cr.course_id
       JOIN departments d ON d.id = c.department_id
       WHERE d.faculty_id = $1
         AND ($2 = '' OR cr.full_name ILIKE '%' || $2 || '%' OR cr.matric_number ILIKE '%' || $2 || '%')
       ORDER BY cr.full_name`,
      [faculty.id, nameFilter]
    );

    res.json({
      faculty: { id: faculty.id, name: faculty.name, shortCode: faculty.short_code },
      departments: departments.rows,
      courses: courses.rows,
      lecturers: lecturers.rows,
      students: students.rows,
    });
  })
);

// Courses awaiting Dean decision — fresh HOD approvals ('pending_dean')
// plus anything bounced back to this stage ('exams_records_returned' is
// kept in this filter only for any old row already sitting there from
// before 2026-09-29 — see below; no course can reach it going forward).
deanRouter.get(
  "/staff/dean/faculties/:id/results-queue",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const result = await pool.query(
      `SELECT c.id, c.code, c.title, c.result_status, c.result_return_note,
              d.name AS department_name, ex.full_name AS coordinator_name
       FROM courses c
       JOIN departments d ON d.id = c.department_id
       JOIN staff ex ON ex.id = c.coordinator_id
       WHERE d.faculty_id = $1 AND c.result_status IN ('pending_dean', 'exams_records_returned')
       ORDER BY c.result_decided_at`,
      [faculty.id]
    );
    res.json({ courses: result.rows });
  })
);

// Dean decision — DECIDED 2026-09-29 "keep Exams & Records but their
// approval is not required": approve: true now forwards straight to
// 'pending_registrar', skipping the 'pending_exams_records' ratification
// gate entirely (Exams & Records keeps its own dashboard and appeals log,
// just isn't in this blocking path any more — see routes/examsRecords.js,
// untouched). approve: false still sends it to 'dean_returned' — back to
// the HOD, one stage down, never straight to the Coordinator.
//
// This is separate from — and doesn't replace — the Dean's "Declare"
// batch action below: approving here moves ONE course along the chain;
// Declaring is the later, additional step that batches a whole group of
// already-approved courses (same Department+Level+Session) and is the
// event the University seal is attached to (see DECISIONS.md "Dean
// declares + stamps seal — Option 2").
deanRouter.patch(
  "/staff/dean/courses/:courseId/results/decision",
  ah(async (req, res) => {
    const { approve, note } = req.body || {};
    if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

    const course = await pool.query(
      `SELECT c.* FROM courses c WHERE c.id = $1 AND c.institution_id = $2 AND c.result_status IN ('pending_dean', 'exams_records_returned')`,
      [req.params.courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) {
      return res.status(404).json({ error: "No course awaiting Dean decision with that id." });
    }
    const faculty = await pool.query(
      `SELECT f.* FROM faculties f JOIN departments d ON d.faculty_id = f.id WHERE d.id = $1`,
      [course.rows[0].department_id]
    );
    if (!faculty.rows[0] || faculty.rows[0].dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this course's faculty." });
    }

    const nextStatus = approve ? "pending_registrar" : "dean_returned";
    // Stamp: on approval, snapshot whatever seal this faculty currently
    // has on file onto the course row (see schema.sql "Departmental Seal
    // (HOD) / Faculty Seal (Dean)") — null if the faculty hasn't
    // uploaded one.
    const result = await pool.query(
      `UPDATE courses
       SET result_status = $2, result_decided_at = now(), result_decided_by = $3,
           result_return_note = $4,
           dean_seal_key = CASE WHEN $2 = 'pending_registrar' THEN $5 ELSE dean_seal_key END,
           dean_decided_by = CASE WHEN $2 = 'pending_registrar' THEN $3 ELSE dean_decided_by END,
           dean_decided_at = CASE WHEN $2 = 'pending_registrar' THEN now() ELSE dean_decided_at END
       WHERE id = $1
       RETURNING *`,
      [course.rows[0].id, nextStatus, req.staff.staffId, approve ? null : (note ? String(note) : null), faculty.rows[0].seal_key || null]
    );
    // See hod.js's own results/decision route for why this recomputes
    // the whole roster on every transition, not just approvals — a
    // dean_returned course needs to stop counting toward CGPA too.
    await recomputeCgpaForRoster(result.rows[0]);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "dean",
      action: "result.dean_decision",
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
// Faculty Seal (see schema.sql "Departmental Seal (HOD) / Faculty Seal
// (Dean)") — Dean-managed, own faculty only, mirrors HOD's departmental
// seal routes (hod.js) one tier up.
deanRouter.get(
  "/staff/dean/faculties/:id/seal",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const url = faculty.seal_key ? await institutionAssets.signedUrl(faculty.seal_key) : null;
    res.json({ seal: faculty.seal_key ? { key: faculty.seal_key, url } : null });
  })
);

deanRouter.post(
  "/staff/dean/faculties/:id/seal",
  upload.single("file"),
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    if (!req.file) return res.status(400).json({ error: "An image file is required." });
    if (!/^image\/(png|jpeg)$/.test(req.file.mimetype)) {
      return res.status(400).json({ error: "Only PNG or JPEG images are accepted." });
    }
    const ext = req.file.mimetype === "image/png" ? "png" : "jpg";
    const key = `faculty-seal/${faculty.id}.${ext}`;
    await institutionAssets.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    await pool.query("UPDATE faculties SET seal_key = $2 WHERE id = $1", [faculty.id, key]);
    const url = await institutionAssets.signedUrl(key);
    res.json({ seal: { key, url } });
  })
);

deanRouter.delete(
  "/staff/dean/faculties/:id/seal",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    if (faculty.seal_key) await institutionAssets.removeObject(faculty.seal_key);
    await pool.query("UPDATE faculties SET seal_key = NULL WHERE id = $1", [faculty.id]);
    res.json({ removed: true });
  })
);

// Result Sheet PDF (see lib/resultSheet.js) — own faculty's courses
// only, available once the course has cleared HOD (Dean may want to
// view/download it before making their own decision, not only after).
deanRouter.get(
  "/staff/dean/courses/:courseId/result-sheet.pdf",
  ah(async (req, res) => {
    const context = await loadResultSheetContext(req.params.courseId, req.staff.institutionId);
    if (!context) return res.status(404).json({ error: "Course not found." });
    const { course } = context;
    const facultyRes = await pool.query(
      `SELECT f.* FROM faculties f JOIN departments d ON d.faculty_id = f.id WHERE d.id = $1`,
      [course.department_id]
    );
    if (!facultyRes.rows[0] || facultyRes.rows[0].dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this course's faculty." });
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

// Bulk Result Sheet download — own faculty. Omitting departmentId
// bundles every department under the faculty, department by department,
// level by level (see lib/resultSheet.js's bulk-download comment) —
// "for faculty for each department, level by level and so on."
deanRouter.get(
  "/staff/dean/faculties/:id/result-sheets/bulk.pdf",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const { departmentId, academicSessionId, level } = req.query;
    const coursesRes = await pool.query(
      `SELECT c.id FROM courses c JOIN departments d ON d.id = c.department_id
       WHERE d.faculty_id = $1
         AND c.result_status NOT IN ('draft', 'submitted_to_hod', 'hod_returned')
         AND ($2::uuid IS NULL OR c.department_id = $2)
         AND ($3::uuid IS NULL OR c.academic_session_id = $3)
         AND ($4::int IS NULL OR c.level = $4)
       ORDER BY d.name, c.level, c.code`,
      [faculty.id, departmentId || null, academicSessionId || null, level || null]
    );
    if (coursesRes.rowCount === 0) {
      return res.status(404).json({ error: "No approved courses match that filter yet." });
    }
    const pdfBuffer = await generateBulkResultSheetPdf(coursesRes.rows.map((r) => r.id), req.staff.institutionId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${faculty.short_code || faculty.name}-result-sheets.pdf"`);
    res.send(pdfBuffer);
  })
);

// =====================================================================
// Dean's Results page — DECIDED 2026-09-29: own faculty only (matches
// this file's existing WHERE d.faculty_id = $1 scoping everywhere else,
// NOT institution-wide — that stays Registrar/VC's alone). Compact list
// = every student in any department under this faculty; opening one
// shows the same broad CGPA-style modal as HOD/Registrar — every course
// institution-wide for that student, grouped by semester/year.
// =====================================================================

deanRouter.get(
  "/staff/dean/faculties/:id/results-students",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const result = await pool.query(
      `SELECT cr.matric_number, cr.full_name, max(cr.level) AS level
       FROM course_roster cr
       JOIN courses c ON c.id = cr.course_id
       JOIN departments d ON d.id = c.department_id
       WHERE d.faculty_id = $1
       GROUP BY cr.matric_number, cr.full_name
       ORDER BY cr.full_name`,
      [faculty.id]
    );
    res.json({ students: result.rows });
  })
);

deanRouter.get(
  "/staff/dean/faculties/:id/results-students/:matric",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const inFaculty = await pool.query(
      `SELECT 1 FROM course_roster cr JOIN courses c ON c.id = cr.course_id JOIN departments d ON d.id = c.department_id
       WHERE d.faculty_id = $1 AND cr.matric_number = $2 LIMIT 1`,
      [faculty.id, req.params.matric]
    );
    if (inFaculty.rowCount === 0) return res.status(404).json({ error: "Student not found in this faculty." });
    const semesters = await computeSemesterGpas(req.staff.institutionId, req.params.matric);
    const student = await pool.query(
      "SELECT cgpa, total_credit_units FROM students WHERE institution_id = $1 AND matric_number = $2",
      [req.staff.institutionId, req.params.matric]
    );
    res.json({ semesters, cgpa: student.rows[0]?.cgpa ?? null, totalCreditUnits: student.rows[0]?.total_credit_units ?? 0 });
  })
);

// =====================================================================
// Dean's "Declare" batch action — DECIDED 2026-09-29, Option 2 (a real,
// separate declaration event, not a relabel of the approve button —
// see DECISIONS.md "Dean declares + stamps seal"). Per-course approve
// above is unchanged and still what actually moves a course to
// 'pending_registrar'; Declare is an ADDITIONAL step that batches
// already-approved courses and records the formal declaration the seal
// is attached to. It doesn't touch result_status again — Registrar/VC's
// own decision is still the real final step for each course.
//
// Granularity changed 2026-09-29 (Uchay: "progressive... each year they
// approve result for all levels"): declaring now batches a whole
// Department+Session group across EVERY level at once — not one level
// at a time — matching how a department actually releases a session's
// results as a single year-end event covering 100L through final year
// together. course_result_declarations.level is left NULL for these
// batches (it stays in schema for the "level" column since it's
// nullable and cheap to keep, but a group spans every level a
// department had courses in for that session).
// =====================================================================

// Groups ready to declare: distinct Department+Session combos under
// this faculty (every level pooled together) with at least one
// 'pending_registrar' course that hasn't been declared yet
// (declaration_id IS NULL).
deanRouter.get(
  "/staff/dean/faculties/:id/declare-queue",
  ah(async (req, res) => {
    const faculty = await loadFaculty(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found." });
    if (faculty.dean_staff_id !== req.staff.staffId) {
      return res.status(403).json({ error: "You're not the dean of this faculty." });
    }
    const result = await pool.query(
      `SELECT c.department_id, d.name AS department_name, c.academic_session_id,
              s.name AS session_name, count(*) AS course_count,
              array_agg(DISTINCT c.level ORDER BY c.level) AS levels
       FROM courses c
       JOIN departments d ON d.id = c.department_id
       LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
       WHERE d.faculty_id = $1 AND c.result_status = 'pending_registrar' AND c.declaration_id IS NULL
       GROUP BY c.department_id, d.name, c.academic_session_id, s.name
       ORDER BY d.name`,
      [faculty.id]
    );
    res.json({ groups: result.rows });
  })
);

deanRouter.post(
  "/staff/dean/declare",
  ah(async (req, res) => {
    const { departmentId, academicSessionId } = req.body || {};
    if (!departmentId) return res.status(400).json({ error: "departmentId is required." });

    const department = await pool.query(
      `SELECT d.* FROM departments d JOIN faculties f ON f.id = d.faculty_id
       WHERE d.id = $1 AND f.dean_staff_id = $2 AND d.institution_id = $3`,
      [departmentId, req.staff.staffId, req.staff.institutionId]
    );
    if (department.rowCount === 0) {
      return res.status(403).json({ error: "You're not the dean of this department's faculty." });
    }

    // Every level pooled together, on purpose — see the section comment
    // above.
    const coursesRes = await pool.query(
      `SELECT id FROM courses
       WHERE department_id = $1
         AND result_status = 'pending_registrar' AND declaration_id IS NULL
         AND (academic_session_id = $2 OR ($2 IS NULL AND academic_session_id IS NULL))`,
      [departmentId, academicSessionId ?? null]
    );
    if (coursesRes.rowCount === 0) {
      return res.status(400).json({ error: "No approved courses in that session are waiting to be declared." });
    }

    const declaration = await pool.query(
      `INSERT INTO course_result_declarations (institution_id, department_id, level, academic_session_id, declared_by, course_count)
       VALUES ($1, $2, NULL, $3, $4, $5) RETURNING *`,
      [req.staff.institutionId, departmentId, academicSessionId ?? null, req.staff.staffId, coursesRes.rowCount]
    );
    const courseIds = coursesRes.rows.map((c) => c.id);
    await pool.query("UPDATE courses SET declaration_id = $1 WHERE id = ANY($2)", [declaration.rows[0].id, courseIds]);

    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "dean",
      action: "result.declare",
      entityType: "course_result_declaration",
      entityId: declaration.rows[0].id,
      after: { departmentId, academicSessionId: academicSessionId ?? null, courseCount: coursesRes.rowCount },
    });

    res.json({ declaration: declaration.rows[0], declaredCourseIds: courseIds });
    notifyResultsDeclared(req.staff.institutionId, departmentId);
  })
);
