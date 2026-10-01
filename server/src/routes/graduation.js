// Graduation: Dean declares, Registrar/VC ratifies (see
// PLATFORM_BLUEPRINT.md §6/§9 Phase 6, DECISIONS.md "Graduation
// declaration + ratification"). Deliberately its own record of truth,
// separate from the already-existing "official transcript" request/
// sign-off flow (routes/transcript.js) — see that file's header and
// DECISIONS.md for why the two aren't wired together in this pass.
//
// Same three-tier shape as transcript.js: a Dean-only declare step (ownership-
// checked like dean.js), a Registrar/VC-only ratify step (requireSignatory,
// like signatory.js), and a student-facing read-only status view.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requireSignatory } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { graduationEligibility, getClassifications, cgpaToClassification } from "../lib/grading.js";
import { recordActivity } from "../lib/auditLog.js";

export const graduationRouter = Router();

function toDeclaration(row) {
  return {
    id: row.id,
    matricNumber: row.matric_number,
    programmeId: row.programme_id,
    status: row.status,
    cgpaAtDeclaration: row.cgpa_at_declaration == null ? null : Number(row.cgpa_at_declaration),
    totalCreditUnitsAtDeclaration: row.total_credit_units_at_declaration,
    classificationAtDeclaration: row.classification_at_declaration,
    declaredAt: row.declared_at,
    decidedAt: row.decided_at,
    returnNote: row.return_note,
  };
}

// =====================================================================
// Dean — candidates list + declare (faculty-scoped, same ownership check
// as dean.js's other faculty routes).
// =====================================================================
graduationRouter.use("/staff/dean/faculties/:id/graduation", requireStaff);

async function loadFacultyOwnedByDean(facultyId, staff) {
  const res = await pool.query(
    "SELECT * FROM faculties WHERE id = $1 AND institution_id = $2 AND dean_staff_id = $3",
    [facultyId, staff.institutionId, staff.staffId]
  );
  return res.rows[0] || null;
}

// Every active student with at least one course_roster row in this
// faculty's departments, not already graduated and not already sitting
// in a live (pending_registrar/ratified) declaration — each with a fresh
// eligibility check so the Dean sees exactly who currently qualifies,
// and why anyone close isn't there yet. Sorted eligible-first, since
// that's who the Dean is actually looking for.
graduationRouter.get(
  "/staff/dean/faculties/:id/graduation/candidates",
  ah(async (req, res) => {
    const faculty = await loadFacultyOwnedByDean(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found, or you're not its dean." });

    const studentsRes = await pool.query(
      `SELECT DISTINCT s.id, s.matric_number, s.full_name, s.email
       FROM students s
       JOIN courses c ON c.institution_id = s.institution_id
       JOIN course_roster cr ON cr.course_id = c.id AND cr.matric_number = s.matric_number
       JOIN departments d ON d.id = c.department_id
       WHERE d.faculty_id = $1 AND s.status NOT IN ('graduated', 'applicant')
         AND NOT EXISTS (
           SELECT 1 FROM graduation_declarations gd
           WHERE gd.student_id = s.id AND gd.status IN ('pending_registrar', 'ratified')
         )
       ORDER BY s.full_name`,
      [faculty.id]
    );

    const candidates = [];
    for (const student of studentsRes.rows) {
      const eligibility = await graduationEligibility(req.staff.institutionId, student.matric_number);
      candidates.push({
        studentId: student.id,
        matricNumber: student.matric_number,
        fullName: student.full_name,
        email: student.email,
        ...eligibility,
      });
    }
    candidates.sort((a, b) => (a.eligible === b.eligible ? 0 : a.eligible ? -1 : 1));
    res.json({ faculty: { id: faculty.id, name: faculty.name }, candidates });
  })
);

// Any past-returned declaration for this faculty, so the Dean can see
// why the Registrar/VC sent one back (and re-declare once fixed, via the
// candidates list above — a returned student drops off the "already has
// a live declaration" exclusion the moment its status is
// 'registrar_returned', not just 'pending_registrar'/'ratified').
graduationRouter.get(
  "/staff/dean/faculties/:id/graduation/returned",
  ah(async (req, res) => {
    const faculty = await loadFacultyOwnedByDean(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found, or you're not its dean." });
    const result = await pool.query(
      `SELECT gd.* FROM graduation_declarations gd
       JOIN students s ON s.id = gd.student_id
       JOIN courses c ON c.institution_id = s.institution_id
       JOIN course_roster cr ON cr.course_id = c.id AND cr.matric_number = s.matric_number
       JOIN departments d ON d.id = c.department_id
       WHERE d.faculty_id = $1 AND gd.status = 'registrar_returned'
       GROUP BY gd.id
       ORDER BY gd.decided_at DESC`,
      [faculty.id]
    );
    res.json({ declarations: result.rows.map(toDeclaration) });
  })
);

// Declares one student — re-verifies eligibility server-side (never
// trusts the client's own read of the candidates list above, which could
// be stale by the time the Dean clicks) and upserts the one live
// declaration row for that student (see schema.sql's UNIQUE
// (institution_id, student_id) — this also covers re-declaring after a
// registrar_returned decision, which simply overwrites that same row).
graduationRouter.post(
  "/staff/dean/faculties/:id/graduation/declare",
  ah(async (req, res) => {
    const faculty = await loadFacultyOwnedByDean(req.params.id, req.staff);
    if (!faculty) return res.status(404).json({ error: "Faculty not found, or you're not its dean." });

    const { studentId } = req.body || {};
    if (!studentId) return res.status(400).json({ error: "studentId is required." });

    const studentRes = await pool.query(
      `SELECT DISTINCT s.* FROM students s
       JOIN courses c ON c.institution_id = s.institution_id
       JOIN course_roster cr ON cr.course_id = c.id AND cr.matric_number = s.matric_number
       JOIN departments d ON d.id = c.department_id
       WHERE s.id = $1 AND d.faculty_id = $2`,
      [studentId, faculty.id]
    );
    const student = studentRes.rows[0];
    if (!student) return res.status(404).json({ error: "No student with that id found in this faculty." });

    const existing = await pool.query(
      "SELECT status FROM graduation_declarations WHERE institution_id = $1 AND student_id = $2",
      [req.staff.institutionId, studentId]
    );
    if (existing.rows[0] && existing.rows[0].status !== "registrar_returned") {
      return res.status(400).json({ error: "This student already has a live graduation declaration." });
    }

    const eligibility = await graduationEligibility(req.staff.institutionId, student.matric_number);
    if (!eligibility.eligible) {
      return res.status(400).json({ error: eligibility.reasons.join(" ") || "Not eligible for graduation yet." });
    }

    const classifications = await getClassifications(req.staff.institutionId);
    const classification = cgpaToClassification(classifications, eligibility.cgpa);

    const result = await pool.query(
      `INSERT INTO graduation_declarations
         (institution_id, student_id, matric_number, programme_id, status,
          cgpa_at_declaration, total_credit_units_at_declaration, classification_at_declaration,
          declared_by, declared_at, decided_by, decided_at, return_note)
       VALUES ($1,$2,$3,$4,'pending_registrar',$5,$6,$7,$8,now(),NULL,NULL,NULL)
       ON CONFLICT (institution_id, student_id) DO UPDATE SET
         programme_id = EXCLUDED.programme_id,
         status = 'pending_registrar',
         cgpa_at_declaration = EXCLUDED.cgpa_at_declaration,
         total_credit_units_at_declaration = EXCLUDED.total_credit_units_at_declaration,
         classification_at_declaration = EXCLUDED.classification_at_declaration,
         declared_by = EXCLUDED.declared_by,
         declared_at = now(),
         decided_by = NULL,
         decided_at = NULL,
         return_note = NULL
       RETURNING *`,
      [
        req.staff.institutionId,
        studentId,
        student.matric_number,
        eligibility.programmeId,
        eligibility.cgpa,
        eligibility.totalCreditUnits,
        classification,
        req.staff.staffId,
      ]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "dean",
      action: "graduation.declare",
      entityType: "graduation_declaration",
      entityId: result.rows[0].id,
      matricNumber: student.matric_number,
      before: existing.rows[0] ? { status: existing.rows[0].status } : null,
      after: { status: "pending_registrar", classification: classification },
    });
    res.status(201).json({ declaration: toDeclaration(result.rows[0]) });
  })
);

// =====================================================================
// Registrar / VC — institution-wide ratification queue.
// =====================================================================
graduationRouter.use("/registrar/graduation-queue", requireStaff, requireSignatory);
graduationRouter.use("/registrar/graduation-declarations", requireStaff, requireSignatory);

graduationRouter.get(
  "/registrar/graduation-queue",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT gd.*, s.full_name AS student_name, p.name AS programme_name
       FROM graduation_declarations gd
       JOIN students s ON s.id = gd.student_id
       LEFT JOIN programmes p ON p.id = gd.programme_id
       WHERE gd.institution_id = $1 AND gd.status = 'pending_registrar'
       ORDER BY gd.declared_at`,
      [req.staff.institutionId]
    );
    res.json({
      declarations: result.rows.map((r) => ({ ...toDeclaration(r), studentName: r.student_name, programmeName: r.programme_name })),
    });
  })
);

// approve: true re-checks eligibility one more time against the
// student's CURRENT grades (not the declaration's snapshot — grades can
// still move between declaration and ratification, e.g. a late result
// correction), and only then sets 'ratified' + students.status =
// 'graduated'. If it no longer holds up, this returns 400 with the fresh
// reasons instead of silently ratifying an ineligible student — the
// Dean has to re-declare once whatever changed is fixed. approve: false
// sends it back to the Dean as 'registrar_returned', same "goes back one
// stage" convention as the results chain, with an optional note.
graduationRouter.patch(
  "/registrar/graduation-declarations/:id/decision",
  ah(async (req, res) => {
    const { approve, note } = req.body || {};
    if (typeof approve !== "boolean") return res.status(400).json({ error: "approve (boolean) is required." });

    const declarationRes = await pool.query(
      "SELECT * FROM graduation_declarations WHERE id = $1 AND institution_id = $2 AND status = 'pending_registrar'",
      [req.params.id, req.staff.institutionId]
    );
    const declaration = declarationRes.rows[0];
    if (!declaration) return res.status(404).json({ error: "No pending graduation declaration with that id." });

    if (approve) {
      const eligibility = await graduationEligibility(req.staff.institutionId, declaration.matric_number, declaration.programme_id);
      if (!eligibility.eligible) {
        return res.status(400).json({
          error: `No longer eligible: ${eligibility.reasons.join(" ")} Return this to the Dean instead.`,
        });
      }
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        const updated = await client.query(
          `UPDATE graduation_declarations
           SET status = 'ratified', decided_by = $2, decided_at = now(), return_note = NULL
           WHERE id = $1 RETURNING *`,
          [declaration.id, req.staff.staffId]
        );
        await client.query("UPDATE students SET status = 'graduated' WHERE id = $1", [declaration.student_id]);
        await client.query("COMMIT");
        await recordActivity({
          institutionId: req.staff.institutionId,
          actorStaffId: req.staff.staffId,
          actorRole: req.staff.isVc ? "vc" : "registrar",
          action: "graduation.ratify",
          entityType: "graduation_declaration",
          entityId: declaration.id,
          matricNumber: declaration.matric_number,
          before: { status: "pending_registrar" },
          after: { status: "ratified" },
        });
        res.json({ declaration: toDeclaration(updated.rows[0]) });
      } catch (err) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    } else {
      const updated = await pool.query(
        `UPDATE graduation_declarations
         SET status = 'registrar_returned', decided_by = $2, decided_at = now(), return_note = $3
         WHERE id = $1 RETURNING *`,
        [declaration.id, req.staff.staffId, note ? String(note) : null]
      );
      await recordActivity({
        institutionId: req.staff.institutionId,
        actorStaffId: req.staff.staffId,
        actorRole: req.staff.isVc ? "vc" : "registrar",
        action: "graduation.return",
        entityType: "graduation_declaration",
        entityId: declaration.id,
        matricNumber: declaration.matric_number,
        before: { status: "pending_registrar" },
        after: { status: "registrar_returned" },
        reason: note ? String(note) : null,
      });
      res.json({ declaration: toDeclaration(updated.rows[0]) });
    }
  })
);

// =====================================================================
// Student — read-only status of their own declaration, if any.
// =====================================================================
graduationRouter.use("/student/graduation", requireStudent);

graduationRouter.get(
  "/student/graduation/status",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT * FROM graduation_declarations WHERE institution_id = $1 AND student_id = $2",
      [req.student.institutionId, req.student.studentId]
    );
    res.json({ declaration: result.rows[0] ? toDeclaration(result.rows[0]) : null });
  })
);
