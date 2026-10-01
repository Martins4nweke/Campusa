// Department shared documents (2026-09-29) — see schema.sql's
// department_documents comment for the full decision. A central,
// login-gated place for a department's general paperwork: any staff
// whose own staff.department_id matches can view/upload, only that
// department's HOD (departments.head_staff_id) can delete. Distinct
// from Classroom's lecture-media (course/lecture teaching material) —
// this is for admin documents that aren't tied to any one course.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { departmentDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";

export const departmentDocumentsRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

departmentDocumentsRouter.use("/staff/department-documents", requireStaff);

// Resolves the caller's own department (by their staff row, not by any
// department id in the URL — this is always "my department's folder",
// there's no browsing another department's documents) plus whether
// they're its HOD. Returns null when the staff has no department set
// yet, which every route below treats as "nothing to show" rather than
// an error — a brand-new staff account with no department assigned is
// an ordinary, expected state, not a bug.
async function loadCallerDepartment(staffId, institutionId) {
  const res = await pool.query(
    `SELECT d.id, d.name, d.short_code, (d.head_staff_id = $1) AS is_hod
     FROM staff s JOIN departments d ON d.id = s.department_id
     WHERE s.id = $1 AND s.institution_id = $2`,
    [staffId, institutionId]
  );
  return res.rows[0] || null;
}

departmentDocumentsRouter.get(
  "/staff/department-documents",
  ah(async (req, res) => {
    // One query for the caller's department AND its documents (was two
    // sequential round trips). A department with no documents comes back
    // as a single row whose document columns are null.
    const result = await pool.query(
      `SELECT d.id AS department_id, d.name AS department_name, d.short_code,
              (d.head_staff_id = $1) AS is_hod,
              dd.id, dd.file_key, dd.file_name, dd.content_type, dd.file_size,
              dd.uploaded_at, up.full_name AS uploaded_by_name
       FROM staff s
       JOIN departments d ON d.id = s.department_id
       LEFT JOIN department_documents dd ON dd.department_id = d.id
       LEFT JOIN staff up ON up.id = dd.uploaded_by
       WHERE s.id = $1 AND s.institution_id = $2
       ORDER BY dd.uploaded_at DESC`,
      [req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.json({ department: null, documents: [] });

    const first = result.rows[0];
    const docRows = result.rows.filter((r) => r.id);
    // One batch signing call rather than one per row (see storage.js's
    // signedUrls comment).
    const urls = await departmentDocuments.signedUrls(docRows.map((r) => r.file_key));
    res.json({
      department: { id: first.department_id, name: first.department_name, shortCode: first.short_code, isHod: first.is_hod },
      documents: docRows.map((r) => ({
        id: r.id,
        fileName: r.file_name,
        contentType: r.content_type,
        fileSize: r.file_size,
        uploadedByName: r.uploaded_by_name,
        uploadedAt: r.uploaded_at,
        url: urls[r.file_key] || null,
      })),
    });
  })
);

departmentDocumentsRouter.post(
  "/staff/department-documents",
  upload.single("file"),
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) {
      return res.status(400).json({ error: "You're not assigned to a department yet — an institution coordinator can do that (Institution admin)." });
    }
    if (!req.file) return res.status(400).json({ error: "A file is required." });

    const key = `${req.staff.institutionId}/department-documents/${department.id}/${Date.now()}-${req.file.originalname}`;
    await departmentDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `INSERT INTO department_documents
         (institution_id, department_id, uploaded_by, file_key, file_name, content_type, file_size)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
      [req.staff.institutionId, department.id, req.staff.staffId, key, req.file.originalname, req.file.mimetype, req.file.size]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "staff",
      action: "department_document.upload",
      entityType: "department_document",
      entityId: result.rows[0].id,
      matricNumber: null,
      before: null,
      after: { departmentId: department.id, fileName: req.file.originalname },
    });

    const url = await departmentDocuments.signedUrl(key);
    res.status(201).json({
      document: {
        id: result.rows[0].id,
        fileName: result.rows[0].file_name,
        contentType: result.rows[0].content_type,
        fileSize: result.rows[0].file_size,
        uploadedByName: req.staff.email, // full name not on the JWT payload — the list GET above is the source of truth for display; this is just enough for an optimistic client update
        uploadedAt: result.rows[0].uploaded_at,
        url,
      },
    });
  })
);

// HOD-only (see module comment) — upload is open to any department
// staff, but deletion stays a controlled action, same "open
// contribution, controlled removal" split as Uchay's explicit decision.
departmentDocumentsRouter.delete(
  "/staff/department-documents/:id",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.is_hod) {
      return res.status(403).json({ error: "Only this department's HOD can delete a shared document." });
    }
    const existing = await pool.query(
      `SELECT * FROM department_documents WHERE id = $1 AND department_id = $2`,
      [req.params.id, department.id]
    );
    if (existing.rowCount === 0) return res.status(404).json({ error: "Document not found." });

    await departmentDocuments.removeObject(existing.rows[0].file_key);
    await pool.query(`DELETE FROM department_documents WHERE id = $1`, [req.params.id]);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "hod",
      action: "department_document.delete",
      entityType: "department_document",
      entityId: existing.rows[0].id,
      matricNumber: null,
      before: { fileName: existing.rows[0].file_name },
      after: null,
    });
    res.json({ ok: true });
  })
);
