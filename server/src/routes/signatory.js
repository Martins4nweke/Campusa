// Registrar / VC signatory routes (see PLATFORM_BLUEPRINT.md §1/§5,
// Phase 4) — the final leg of the results-approval chain. Either role
// is sufficient (requireSignatory = isVc OR isRegistrar), institution-
// wide rather than scoped to one department/faculty, matching how
// transcript sign-off was designed the same way.
//
// Transcript generation itself (the watermarked PDF, stored signature
// image, manual-payment gate) is a separate, later piece of Phase 6 —
// what's built here is the results sign-off + CGPA recompute that
// transcript eligibility reads from.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireSignatory } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recomputeCgpaForRoster, computeSemesterGpas } from "../lib/grading.js";
import { recordActivity } from "../lib/auditLog.js";
import { loadResultSheetContext, generateResultSheetPdf, generateBulkResultSheetPdf } from "../lib/resultSheet.js";

export const signatoryRouter = Router();
signatoryRouter.use("/registrar", requireStaff, requireSignatory);

// Institution-wide oversight (see DECISIONS.md "Academic staff
// exclusivity" / "who reports to the VC") — confirmed with the user:
// Exams & Records is a unit under the VC, same tier as Faculties and
// Accounts, so Registrar/VC should see Deans, Exams & Records officers,
// and Accounts officers the same way a Dean sees HOD and an HOD sees
// lecturers. Departments/HODs are included too (nested under their
// faculty) since that's the next link in the same chain and the data is
// already a cheap join away — full course/lecturer/student drill-down
// per faculty is deliberately NOT duplicated here; a VC who needs that
// can still open a specific faculty's Dean-style detail if they're also
// its Dean, same as today.
signatoryRouter.get(
  "/registrar/institution-overview",
  ah(async (req, res) => {
    const faculties = await pool.query(
      `SELECT f.id, f.name, f.short_code, f.dean_staff_id, ex.full_name AS dean_name
       FROM faculties f LEFT JOIN staff ex ON ex.id = f.dean_staff_id
       WHERE f.institution_id = $1 ORDER BY f.name`,
      [req.staff.institutionId]
    );
    const departments = await pool.query(
      `SELECT d.id, d.name, d.short_code, d.faculty_id, d.head_staff_id, ex.full_name AS head_name
       FROM departments d LEFT JOIN staff ex ON ex.id = d.head_staff_id
       WHERE d.institution_id = $1 ORDER BY d.name`,
      [req.staff.institutionId]
    );
    const office = await pool.query(
      "SELECT * FROM exams_records_offices WHERE institution_id = $1",
      [req.staff.institutionId]
    );
    const examsRecordsMembers = await pool.query(
      "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND exams_records_office_id = $2 ORDER BY full_name",
      [req.staff.institutionId, office.rows[0]?.id || null]
    );
    const accountsOfficers = await pool.query(
      "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND is_accounts = true ORDER BY full_name",
      [req.staff.institutionId]
    );

    res.json({
      faculties: faculties.rows.map((f) => ({
        id: f.id,
        name: f.name,
        shortCode: f.short_code,
        deanStaffId: f.dean_staff_id,
        deanName: f.dean_name,
      })),
      departments: departments.rows.map((d) => ({
        id: d.id,
        name: d.name,
        shortCode: d.short_code,
        facultyId: d.faculty_id,
        headStaffId: d.head_staff_id,
        headName: d.head_name,
      })),
      examsRecordsOffice: {
        headStaffId: office.rows[0]?.head_staff_id || null,
        headName: examsRecordsMembers.rows.find((m) => m.id === office.rows[0]?.head_staff_id)?.full_name || null,
        members: examsRecordsMembers.rows.map((m) => ({ id: m.id, fullName: m.full_name, email: m.email })),
      },
      accountsOfficers: accountsOfficers.rows.map((a) => ({ id: a.id, fullName: a.full_name, email: a.email })),
    });
  })
);

// Institution-wide — fresh Exams & Records ratifications ('pending_registrar',
// see DECISIONS.md "Exams and Records office"); nothing bounces back
// further than this, since Registrar/VC is the top of the chain.
signatoryRouter.get(
  "/registrar/results-queue",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT c.id, c.code, c.title, c.result_status,
              d.name AS department_name, f.name AS faculty_name, ex.full_name AS coordinator_name
       FROM courses c
       JOIN departments d ON d.id = c.department_id
       JOIN faculties f ON f.id = d.faculty_id
       JOIN staff ex ON ex.id = c.coordinator_id
       WHERE c.institution_id = $1 AND c.result_status = 'pending_registrar'
       ORDER BY c.result_decided_at`,
      [req.staff.institutionId]
    );
    res.json({ courses: result.rows });
  })
);

// approve: true -> 'final_approved' (eligible for the student
// transcript view once transcript generation itself is built).
// approve: false -> 'registrar_returned' — back to Exams & Records, one
// stage down (not the Dean; see DECISIONS.md "Exams and Records office").
signatoryRouter.patch(
  "/registrar/courses/:courseId/results/decision",
  ah(async (req, res) => {
    const { approve, note } = req.body || {};
    if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

    const course = await pool.query(
      `SELECT * FROM courses WHERE id = $1 AND institution_id = $2 AND result_status = 'pending_registrar'`,
      [req.params.courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) {
      return res.status(404).json({ error: "No course awaiting Registrar/VC decision with that id." });
    }

    const nextStatus = approve ? "final_approved" : "registrar_returned";
    const result = await pool.query(
      `UPDATE courses
       SET result_status = $2, result_decided_at = now(), result_decided_by = $3,
           result_return_note = $4
       WHERE id = $1
       RETURNING *`,
      [course.rows[0].id, nextStatus, req.staff.staffId, approve ? null : (note ? String(note) : null)]
    );
    // See hod.js's own results/decision route for why this recomputes
    // the whole roster on every transition — final_approved doesn't
    // change countability (already counted since pending_dean), but
    // registrar_returned does, so this still matters on the reject path.
    await recomputeCgpaForRoster(result.rows[0]);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : "registrar",
      action: "result.registrar_decision",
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
// Registrar/VC's Results page — genuinely institution-wide (the only
// role with this breadth; Dean is faculty-only, HOD is department-only —
// see DECISIONS.md 2026-09-29). Compact list = every student in the
// institution; opening one shows the same broad CGPA-style modal as
// HOD/Dean — every course, grouped by semester/year, with the running
// cumulative CGPA.
// =====================================================================

signatoryRouter.get(
  "/registrar/results-students",
  ah(async (req, res) => {
    const nameFilter = (req.query.name || "").trim();
    const result = await pool.query(
      `SELECT matric_number, full_name, current_level AS level
       FROM students
       WHERE institution_id = $1 AND status <> 'applicant'
         AND ($2 = '' OR full_name ILIKE '%' || $2 || '%' OR matric_number ILIKE '%' || $2 || '%')
       ORDER BY full_name
       LIMIT 500`,
      [req.staff.institutionId, nameFilter]
    );
    res.json({ students: result.rows });
  })
);

signatoryRouter.get(
  "/registrar/results-students/:matric",
  ah(async (req, res) => {
    const student = await pool.query(
      "SELECT cgpa, total_credit_units FROM students WHERE institution_id = $1 AND matric_number = $2",
      [req.staff.institutionId, req.params.matric]
    );
    if (student.rowCount === 0) return res.status(404).json({ error: "Student not found." });
    const semesters = await computeSemesterGpas(req.staff.institutionId, req.params.matric);
    res.json({ semesters, cgpa: student.rows[0].cgpa, totalCreditUnits: student.rows[0].total_credit_units });
  })
);

// Result Sheet PDF (see lib/resultSheet.js) — institution-wide, same as
// every other Registrar/VC results view.
signatoryRouter.get(
  "/registrar/courses/:courseId/result-sheet.pdf",
  ah(async (req, res) => {
    const context = await loadResultSheetContext(req.params.courseId, req.staff.institutionId);
    if (!context) return res.status(404).json({ error: "Course not found." });
    if (context.notYetApproved) {
      return res.status(409).json({ error: "This course hasn't been approved by the HOD yet — nothing to stamp." });
    }
    const pdfBuffer = await generateResultSheetPdf(context);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="${context.course.code}-result-sheet.pdf"`);
    res.send(pdfBuffer);
  })
);

// Bulk Result Sheet download — institution-wide (the "and so on" tier
// above faculty). Any combination of facultyId/departmentId/
// academicSessionId/level may be omitted to widen the bundle; omitting
// all of them bundles the whole institution, faculty by faculty,
// department by department, level by level.
signatoryRouter.get(
  "/registrar/result-sheets/bulk.pdf",
  ah(async (req, res) => {
    const { facultyId, departmentId, academicSessionId, level } = req.query;
    const coursesRes = await pool.query(
      `SELECT c.id FROM courses c
       JOIN departments d ON d.id = c.department_id
       JOIN faculties f ON f.id = d.faculty_id
       WHERE c.institution_id = $1
         AND c.result_status NOT IN ('draft', 'submitted_to_hod', 'hod_returned')
         AND ($2::uuid IS NULL OR f.id = $2)
         AND ($3::uuid IS NULL OR c.department_id = $3)
         AND ($4::uuid IS NULL OR c.academic_session_id = $4)
         AND ($5::int IS NULL OR c.level = $5)
       ORDER BY f.name, d.name, c.level, c.code`,
      [req.staff.institutionId, facultyId || null, departmentId || null, academicSessionId || null, level || null]
    );
    if (coursesRes.rowCount === 0) {
      return res.status(404).json({ error: "No approved courses match that filter yet." });
    }
    const pdfBuffer = await generateBulkResultSheetPdf(coursesRes.rows.map((r) => r.id), req.staff.institutionId);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="result-sheets.pdf"`);
    res.send(pdfBuffer);
  })
);
