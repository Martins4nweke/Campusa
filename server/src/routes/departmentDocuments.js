// Department shared documents, Drive-style: nested folders + files.
// Any staff in the department can view, create folders and upload; only the
// department's HOD can delete files or folders. Existing files (folder_id
// NULL) show at the top level.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { departmentDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";
import { notifyDepartmentDocument } from "../lib/push.js";

export const departmentDocumentsRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

departmentDocumentsRouter.use("/staff/department-documents", requireStaff);

async function loadCallerDepartment(staffId, institutionId) {
  const res = await pool.query(
    `SELECT d.id, d.name, d.short_code, (d.head_staff_id = $1) AS is_hod
     FROM staff s JOIN departments d ON d.id = s.department_id
     WHERE s.id = $1 AND s.institution_id = $2`,
    [staffId, institutionId]
  );
  return res.rows[0] || null;
}

function bad(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// A folder id from the client must belong to the caller's own department.
async function requireFolder(folderId, departmentId) {
  if (!folderId) return null;
  const r = await pool.query("SELECT * FROM department_folders WHERE id = $1 AND department_id = $2", [folderId, departmentId]);
  if (r.rowCount === 0) throw bad(404, "Folder not found.");
  return r.rows[0];
}

// Storage keys can't contain every character a file name can.
function safeName(name) {
  return String(name || "file").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "file";
}

departmentDocumentsRouter.get(
  "/staff/department-documents",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) return res.json({ department: null, documents: [], folders: [], path: [], allFolders: [] });

    const folderId = req.query.folder || null;
    const current = await requireFolder(folderId, department.id);

    const [foldersR, docsR, pathR, allFoldersR] = await Promise.all([
      // (allFoldersR: every folder in the department, for the Move picker)
      pool.query(
        `SELECT f.id, f.name, f.created_at,
                (SELECT count(*) FROM department_folders c WHERE c.parent_id = f.id)::int AS subfolder_count,
                (SELECT count(*) FROM department_documents d WHERE d.folder_id = f.id)::int AS file_count
         FROM department_folders f
         WHERE f.department_id = $1 AND f.parent_id IS NOT DISTINCT FROM $2
         ORDER BY lower(f.name)`,
        [department.id, current ? current.id : null]
      ),
      pool.query(
        `SELECT dd.id, dd.file_key, dd.file_name, dd.content_type, dd.file_size, dd.uploaded_at, dd.uploaded_by, up.full_name AS uploaded_by_name
         FROM department_documents dd LEFT JOIN staff up ON up.id = dd.uploaded_by
         WHERE dd.department_id = $1 AND dd.folder_id IS NOT DISTINCT FROM $2
         ORDER BY dd.uploaded_at DESC`,
        [department.id, current ? current.id : null]
      ),
      current
        ? pool.query(
            `WITH RECURSIVE up AS (
               SELECT id, parent_id, name, 0 AS depth FROM department_folders WHERE id = $1
               UNION ALL
               SELECT f.id, f.parent_id, f.name, up.depth + 1 FROM department_folders f JOIN up ON f.id = up.parent_id
             ) SELECT id, name FROM up ORDER BY depth DESC`,
            [current.id]
          )
        : { rows: [] },
      pool.query("SELECT id, parent_id, name FROM department_folders WHERE department_id = $1 ORDER BY lower(name)", [department.id]),
    ]);

    const urls = await departmentDocuments.signedUrls(docsR.rows.map((r) => r.file_key));
    res.json({
      department: { id: department.id, name: department.name, shortCode: department.short_code, isHod: department.is_hod },
      path: pathR.rows,
      allFolders: allFoldersR.rows.map((f) => ({ id: f.id, parentId: f.parent_id, name: f.name })),
      folders: foldersR.rows.map((f) => ({ id: f.id, name: f.name, createdAt: f.created_at, subfolderCount: f.subfolder_count, fileCount: f.file_count })),
      documents: docsR.rows.map((r) => ({
        id: r.id,
        fileName: r.file_name,
        contentType: r.content_type,
        fileSize: r.file_size,
        uploadedByName: r.uploaded_by_name,
        uploadedAt: r.uploaded_at,
        canMove: department.is_hod || r.uploaded_by === req.staff.staffId,
        url: urls[r.file_key] || null,
      })),
    });
  })
);

departmentDocumentsRouter.post(
  "/staff/department-documents/folders",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet.");
    const name = String(req.body?.name || "").trim().slice(0, 120);
    if (!name) throw bad(400, "Folder name is required.");
    const parent = await requireFolder(req.body?.parentId || null, department.id);
    const dup = await pool.query(
      "SELECT 1 FROM department_folders WHERE department_id = $1 AND parent_id IS NOT DISTINCT FROM $2 AND lower(name) = lower($3)",
      [department.id, parent ? parent.id : null, name]
    );
    if (dup.rowCount > 0) throw bad(409, "A folder with that name already exists here.");
    const r = await pool.query(
      `INSERT INTO department_folders (institution_id, department_id, parent_id, name, created_by)
       VALUES ($1,$2,$3,$4,$5) RETURNING id, name`,
      [req.staff.institutionId, department.id, parent ? parent.id : null, name, req.staff.staffId]
    );
    res.status(201).json({ folder: r.rows[0] });
  })
);

departmentDocumentsRouter.delete(
  "/staff/department-documents/folders/:id",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.is_hod) throw bad(403, "Only this department's HOD can delete a folder.");
    const folder = await requireFolder(req.params.id, department.id);
    // Remove every file in this folder and all folders beneath it from storage first.
    const files = await pool.query(
      `WITH RECURSIVE tree AS (
         SELECT id FROM department_folders WHERE id = $1
         UNION ALL
         SELECT f.id FROM department_folders f JOIN tree t ON f.parent_id = t.id
       ) SELECT file_key FROM department_documents WHERE folder_id IN (SELECT id FROM tree)`,
      [folder.id]
    );
    for (const row of files.rows) {
      try { await departmentDocuments.removeObject(row.file_key); } catch (e) { console.warn("Folder delete: couldn't remove", row.file_key, e.message); }
    }
    await pool.query("DELETE FROM department_folders WHERE id = $1", [folder.id]); // cascades to subfolders + file rows
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod",
      action: "department_folder.delete", entityType: "department_folder", entityId: folder.id,
      matricNumber: null, before: { name: folder.name }, after: null,
    });
    res.json({ ok: true });
  })
);

departmentDocumentsRouter.post(
  "/staff/department-documents",
  upload.single("file"),
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet — an institution coordinator can do that (Institution admin).");
    if (!req.file) throw bad(400, "A file is required.");
    const folder = await requireFolder(req.body?.folderId || null, department.id);

    const key = `${req.staff.institutionId}/department-documents/${department.id}/${Date.now()}-${safeName(req.file.originalname)}`;
    await departmentDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `INSERT INTO department_documents
         (institution_id, department_id, folder_id, uploaded_by, file_key, file_name, content_type, file_size)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.staff.institutionId, department.id, folder ? folder.id : null, req.staff.staffId, key, req.file.originalname, req.file.mimetype, req.file.size]
    );
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "staff",
      action: "department_document.upload", entityType: "department_document", entityId: result.rows[0].id,
      matricNumber: null, before: null, after: { departmentId: department.id, fileName: req.file.originalname },
    });
    // Tell the rest of the department (fire-and-forget: can never fail the upload).
    notifyDepartmentDocument(req.staff.institutionId, department.id, department.name, req.staff.staffId, result.rows[0].id, req.file.originalname);
    res.status(201).json({ document: { id: result.rows[0].id, fileName: result.rows[0].file_name } });
  })
);

// Move a file into a folder (folderId) or back to the top level (folderId null).
// Only the department's HOD, or the person who uploaded the file, may move it.
departmentDocumentsRouter.patch(
  "/staff/department-documents/:id/move",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet.");
    const existing = await pool.query("SELECT * FROM department_documents WHERE id = $1 AND department_id = $2", [req.params.id, department.id]);
    if (existing.rowCount === 0) throw bad(404, "Document not found.");
    const doc = existing.rows[0];
    if (!department.is_hod && doc.uploaded_by !== req.staff.staffId) {
      throw bad(403, "Only the HOD or the person who uploaded this file can move it.");
    }
    const target = await requireFolder(req.body?.folderId || null, department.id);
    const targetId = target ? target.id : null;
    await pool.query("UPDATE department_documents SET folder_id = $1 WHERE id = $2", [targetId, doc.id]);
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: department.is_hod ? "hod" : "staff",
      action: "department_document.move", entityType: "department_document", entityId: doc.id,
      matricNumber: null, before: { folderId: doc.folder_id }, after: { folderId: targetId, fileName: doc.file_name },
    });
    res.json({ ok: true });
  })
);

departmentDocumentsRouter.delete(
  "/staff/department-documents/:id",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.is_hod) throw bad(403, "Only this department's HOD can delete a shared document.");
    const existing = await pool.query("SELECT * FROM department_documents WHERE id = $1 AND department_id = $2", [req.params.id, department.id]);
    if (existing.rowCount === 0) throw bad(404, "Document not found.");
    await departmentDocuments.removeObject(existing.rows[0].file_key);
    await pool.query("DELETE FROM department_documents WHERE id = $1", [req.params.id]);
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod",
      action: "department_document.delete", entityType: "department_document", entityId: existing.rows[0].id,
      matricNumber: null, before: { fileName: existing.rows[0].file_name }, after: null,
    });
    res.json({ ok: true });
  })
);
