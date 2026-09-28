// Dean (see PLATFORM_BLUEPRINT.md §1/§3/§5, Phase 4) — full oversight
// across every Department in their Faculty, and the Dean leg of the
// results-approval chain. Unlike HOD, a Dean is NOT self-serve —
// assigned by the Institution Coordinator via
// PATCH /institution-admin/faculties/:id { deanStaffId } (Phase 1),
// reused here rather than duplicated.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recomputeCgpaForRoster } from "../lib/grading.js";
import { recordActivity } from "../lib/auditLog.js";

export const deanRouter = Router();
deanRouter.use(requireStaff);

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
// plus anything Exams & Records bounced back ('exams_records_returned').
// A Registrar/VC return no longer lands here directly — see DECISIONS.md
// "Exams and Records office": it now goes back one stage to Exams &
// Records, not all the way to the Dean.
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

// Dean decision. approve: true forwards to 'pending_exams_records' (was
// 'pending_registrar' before the Exams & Records ratification gate was
// added — see DECISIONS.md "Exams and Records office"). approve: false
// sends it to 'dean_returned' — back to the HOD, one stage down, never
// straight to the Coordinator.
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

    const nextStatus = approve ? "pending_exams_records" : "dean_returned";
    const result = await pool.query(
      `UPDATE courses
       SET result_status = $2, result_decided_at = now(), result_decided_by = $3,
           result_return_note = $4
       WHERE id = $1
       RETURNING *`,
      [course.rows[0].id, nextStatus, req.staff.staffId, approve ? null : (note ? String(note) : null)]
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
