// Exams and Records office (see DECISIONS.md "Exams and Records office")
// — the ratification gate between Dean and Registrar/VC, plus the
// appeals/exceptions log. Confirmed with the user as its own unit/office
// (head + members), not a plain role flag: any current member of the
// office can act here, same as any coordinator-turned-HOD can act for
// their department — there's no separate "head only" gate on the
// day-to-day queue, only on who the Institution Coordinator recognizes
// as the office's head (a distinguishing title, set in
// routes/institutionAdmin.js, not a stronger permission here).
//
// Appeals are flag-only, no override (confirmed with the user): raising
// or resolving an appeal never changes a course's result_status or a
// student's score — an actual correction still has to go back through
// the HOD who originally submitted the result, same as any other
// correction in this chain.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recomputeCgpaForRoster } from "../lib/grading.js";
import { recordActivity } from "../lib/auditLog.js";

export const examsRecordsRouter = Router();
examsRecordsRouter.use(requireStaff);

async function requireMember(req, res, next) {
  // One query instead of two sequential ones (each database round trip
  // is slow when the database is far away): the office row for this
  // institution, plus whether the caller's own staff row belongs to it.
  try {
    const result = await pool.query(
      `SELECT o.*, (s.id IS NOT NULL) AS caller_is_member
       FROM exams_records_offices o
       LEFT JOIN staff s ON s.id = $1 AND s.exams_records_office_id = o.id
       WHERE o.institution_id = $2`,
      [req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0 || !result.rows[0].caller_is_member) {
      return res.status(403).json({ error: "You're not a member of the Exams and Records office." });
    }
    const { caller_is_member, ...office } = result.rows[0];
    req.examsRecordsOffice = office;
    next();
  } catch (err) {
    next(err);
  }
}

// Institution-wide course picker for the appeals form (see
// pages/ExamsRecords.jsx) — an appeal can be raised against any course,
// not just ones currently sitting in this office's ratification queue
// (e.g. one already final_approved), so this is deliberately broader
// than the results-queue route above. Kept to id/code/title only: this
// exists so the appeal form has a proper dropdown instead of a raw
// course-id text box (see DECISIONS.md "HOD self-serve promote:
// department picker instead of a raw ID field" for why that's worth
// avoiding).
examsRecordsRouter.get(
  "/staff/exams-records/courses",
  requireMember,
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT id, code, title FROM courses WHERE institution_id = $1 ORDER BY code",
      [req.staff.institutionId]
    );
    res.json({ courses: result.rows });
  })
);

// Courses awaiting Exams & Records decision — fresh Dean approvals
// ('pending_exams_records') plus anything the Registrar/VC bounced back
// ('registrar_returned') — "return goes back one stage" applies here too.
examsRecordsRouter.get(
  "/staff/exams-records/results-queue",
  requireMember,
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT c.id, c.code, c.title, c.result_status, c.result_return_note,
              d.name AS department_name, f.name AS faculty_name, ex.full_name AS coordinator_name
       FROM courses c
       JOIN departments d ON d.id = c.department_id
       JOIN faculties f ON f.id = d.faculty_id
       JOIN staff ex ON ex.id = c.coordinator_id
       WHERE c.institution_id = $1 AND c.result_status IN ('pending_exams_records', 'registrar_returned')
       ORDER BY c.result_decided_at`,
      [req.staff.institutionId]
    );
    res.json({ courses: result.rows });
  })
);

// Exams & Records decision. approve: true forwards to 'pending_registrar'.
// approve: false sends it to 'exams_records_returned' — back to the
// Dean, one stage down, never straight to the HOD.
examsRecordsRouter.patch(
  "/staff/exams-records/courses/:courseId/results/decision",
  requireMember,
  ah(async (req, res) => {
    const { approve, note } = req.body || {};
    if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

    const course = await pool.query(
      `SELECT * FROM courses WHERE id = $1 AND institution_id = $2 AND result_status IN ('pending_exams_records', 'registrar_returned')`,
      [req.params.courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) {
      return res.status(404).json({ error: "No course awaiting Exams and Records decision with that id." });
    }

    const nextStatus = approve ? "pending_registrar" : "exams_records_returned";
    const result = await pool.query(
      `UPDATE courses
       SET result_status = $2, result_decided_at = now(), result_decided_by = $3,
           result_return_note = $4
       WHERE id = $1
       RETURNING *`,
      [course.rows[0].id, nextStatus, req.staff.staffId, approve ? null : (note ? String(note) : null)]
    );
    // See hod.js's own results/decision route for why this recomputes
    // the whole roster on every transition, not just approvals.
    await recomputeCgpaForRoster(result.rows[0]);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "exams_records",
      action: "result.exams_records_decision",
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
// Appeals / exceptions log — flag-only, no override (confirmed with the
// user). Raised against a specific student's result on a specific
// course; resolving one only records the outcome here, it does not touch
// courses.result_status or any score. A real correction goes back
// through the HOD via the normal chain.
// =====================================================================

examsRecordsRouter.get(
  "/staff/exams-records/appeals",
  requireMember,
  ah(async (req, res) => {
    const status = req.query.status === "resolved" ? "resolved" : req.query.status === "open" ? "open" : null;
    const result = await pool.query(
      `SELECT a.*, c.code AS course_code, c.title AS course_title,
              raiser.full_name AS raised_by_name, resolver.full_name AS resolved_by_name
       FROM result_appeals a
       JOIN courses c ON c.id = a.course_id
       LEFT JOIN staff raiser ON raiser.id = a.raised_by_staff_id
       LEFT JOIN staff resolver ON resolver.id = a.resolved_by_staff_id
       WHERE a.institution_id = $1 AND ($2::text IS NULL OR a.status = $2)
       ORDER BY a.created_at DESC`,
      [req.staff.institutionId, status]
    );
    res.json({ appeals: result.rows });
  })
);

examsRecordsRouter.post(
  "/staff/exams-records/appeals",
  requireMember,
  ah(async (req, res) => {
    const { courseId, matricNumber, note } = req.body || {};
    if (!courseId || !matricNumber || !(note || "").trim()) {
      return res.status(400).json({ error: "courseId, matricNumber and note are all required." });
    }
    const course = await pool.query(
      "SELECT id FROM courses WHERE id = $1 AND institution_id = $2",
      [courseId, req.staff.institutionId]
    );
    if (course.rowCount === 0) return res.status(404).json({ error: "Course not found." });

    const result = await pool.query(
      `INSERT INTO result_appeals (institution_id, course_id, matric_number, note, raised_by_staff_id)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [req.staff.institutionId, courseId, String(matricNumber).trim(), String(note).trim(), req.staff.staffId]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "exams_records",
      action: "appeal.raise",
      entityType: "result_appeal",
      entityId: result.rows[0].id,
      matricNumber: String(matricNumber).trim(),
      before: null,
      after: { status: "open", note: String(note).trim() },
    });
    res.json({ appeal: result.rows[0] });
  })
);

examsRecordsRouter.patch(
  "/staff/exams-records/appeals/:id/resolve",
  requireMember,
  ah(async (req, res) => {
    const { resolutionNote } = req.body || {};
    if (!(resolutionNote || "").trim()) return res.status(400).json({ error: "resolutionNote is required." });

    const result = await pool.query(
      `UPDATE result_appeals
       SET status = 'resolved', resolution_note = $3, resolved_by_staff_id = $2, resolved_at = now()
       WHERE id = $1 AND institution_id = $4 AND status = 'open'
       RETURNING *`,
      [req.params.id, req.staff.staffId, String(resolutionNote).trim(), req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No open appeal with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "exams_records",
      action: "appeal.resolve",
      entityType: "result_appeal",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "open" },
      after: { status: "resolved", resolution_note: result.rows[0].resolution_note },
    });
    res.json({ appeal: result.rows[0] });
  })
);
