// Department shared documents, Drive-style: nested folders + files.
// Any staff in the department can view, create folders and upload; only the
// department's HOD can delete files or folders. Existing files (folder_id
// NULL) show at the top level.
//
// Restricted folders (2026-11-15): the HOD, or the exam officer the HOD names,
// can tick "Restricted" on ANY folder, whoever created it or uploaded into it.
// A restricted folder, its subfolders and its files can then be opened only by
// the HOD, the exam officer and the staff on that folder's access list, and
// only once they have two-step sign-in turned on. Everyone else sees the
// folder with a lock and nothing inside it. Every check happens here on the
// server, for every request.
//
// Activity (2026-11-15): every folder opened, file viewed, downloaded, shared
// (Copy link), uploaded, moved or deleted, and every access change, is recorded
// in department_document_events. The HOD sees it under "Activity".
// Files are no longer listed with a ready link: they open through
// GET /:id/open, which checks access, records the open and returns a link
// that works for one minute.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { departmentDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";
import { notifyDepartmentDocument } from "../lib/push.js";
import { ensureTwoStepColumns } from "../lib/twoStep.js";

export const departmentDocumentsRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 20 * 1024 * 1024 } });

const OPEN_LINK_SECONDS = 60; // a restricted or logged file link goes stale after a minute
const FOLDER_OPEN_DEDUPE_MINUTES = 10; // one "opened folder" entry per person per folder per 10 minutes

departmentDocumentsRouter.use("/staff/department-documents", requireStaff);

async function loadCallerDepartment(staffId, institutionId) {
  await ensureTwoStepColumns();
  const res = await pool.query(
    `SELECT d.id, d.name, d.short_code, (d.head_staff_id = $1) AS is_hod,
            (d.exam_officer_staff_id = $1) AS is_exam_officer,
            d.head_staff_id, d.exam_officer_staff_id, eo.full_name AS exam_officer_name,
            s.totp_enabled AS two_step
     FROM staff s JOIN departments d ON d.id = s.department_id
     LEFT JOIN staff eo ON eo.id = d.exam_officer_staff_id
     WHERE s.id = $1 AND s.institution_id = $2`,
    [staffId, institutionId]
  );
  const d = res.rows[0];
  if (!d) return null;
  d.can_manage = !!(d.is_hod || d.is_exam_officer); // may restrict folders and choose who is accredited
  return d;
}

function bad(status, message, code) {
  const e = new Error(message);
  e.status = status;
  if (code) e.code = code;
  return e;
}

// Everything needed to decide access, for one department, loaded once per request.
async function loadAccessContext(department, staffId) {
  const [foldersR, grantsR] = await Promise.all([
    pool.query("SELECT id, parent_id, name, restricted FROM department_folders WHERE department_id = $1", [department.id]),
    pool.query(
      `SELECT a.folder_id, a.staff_id FROM department_folder_access a
       JOIN department_folders f ON f.id = a.folder_id WHERE f.department_id = $1`,
      [department.id]
    ),
  ]);
  const folders = new Map(foldersR.rows.map((f) => [f.id, f]));
  const grants = new Map(); // folder id -> Set of staff ids
  for (const g of grantsR.rows) {
    if (!grants.has(g.folder_id)) grants.set(g.folder_id, new Set());
    grants.get(g.folder_id).add(g.staff_id);
  }
  return { department, staffId, folders, grants };
}

// The restricted folders on the way from folderId up to the top level (folderId included).
function restrictedChain(ctx, folderId) {
  const chain = [];
  let cur = folderId ? ctx.folders.get(folderId) : null;
  let guard = 0;
  while (cur && guard++ < 100) {
    if (cur.restricted) chain.push(cur);
    cur = cur.parent_id ? ctx.folders.get(cur.parent_id) : null;
  }
  return chain;
}

function isManager(ctx, staffId) {
  const d = ctx.department;
  return staffId === ctx.staffId ? d.can_manage : false;
}

// May this person (default: the caller) see what is inside folderId?
// Returns { restricted, accredited, twoStepMissing, ok }.
function folderAccess(ctx, folderId, opts = {}) {
  const staffId = opts.staffId || ctx.staffId;
  const manager = opts.manager !== undefined ? opts.manager : isManager(ctx, staffId);
  const twoStep = opts.twoStep !== undefined ? opts.twoStep : !!ctx.department.two_step;
  const chain = restrictedChain(ctx, folderId);
  if (chain.length === 0) return { restricted: false, accredited: true, twoStepMissing: false, ok: true };
  const accredited = manager || chain.every((f) => ctx.grants.get(f.id)?.has(staffId));
  const twoStepMissing = accredited && !twoStep;
  return { restricted: true, accredited, twoStepMissing, ok: accredited && !twoStepMissing };
}

function assertAccess(ctx, folderId) {
  const a = folderAccess(ctx, folderId);
  if (!a.accredited) throw bad(403, "This folder is restricted. Ask your HOD or exam officer for access.", "restricted");
  if (a.twoStepMissing) {
    throw bad(403, "This folder is restricted. Turn on two-step sign-in (staff menu > Security) to open it.", "two_step_required");
  }
  return a;
}

// A folder id from the client must belong to the caller's own department.
function requireFolderIn(ctx, folderId) {
  if (!folderId) return null;
  const f = ctx.folders.get(folderId);
  if (!f) throw bad(404, "Folder not found.");
  return f;
}

// Storage keys can't contain every character a file name can.
function safeName(name) {
  return String(name || "file").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-120) || "file";
}

async function logEvent(req, department, action, { folderId = null, folderName = null, documentId = null, fileName = null, detail = null } = {}) {
  try {
    await pool.query(
      `INSERT INTO department_document_events
         (institution_id, department_id, staff_id, action, folder_id, folder_name, document_id, file_name, detail)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [req.staff.institutionId, department.id, req.staff.staffId, action, folderId, folderName, documentId, fileName, detail ? JSON.stringify(detail) : null]
    );
  } catch (e) {
    console.warn("Department documents: could not record", action, e.message); // never fail the request over the log
  }
}

async function departmentStaff(department) {
  const r = await pool.query(
    `SELECT id, full_name, COALESCE(totp_enabled, false) AS two_step FROM staff
     WHERE department_id = $1 ORDER BY lower(full_name)`,
    [department.id]
  );
  return r.rows;
}

departmentDocumentsRouter.get(
  "/staff/department-documents",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) return res.json({ department: null, documents: [], folders: [], path: [], allFolders: [] });
    const ctx = await loadAccessContext(department, req.staff.staffId);

    const folderId = req.query.folder || null;
    const current = requireFolderIn(ctx, folderId);
    if (current) assertAccess(ctx, current.id);

    const [foldersR, docsR, pathR] = await Promise.all([
      pool.query(
        `SELECT f.id, f.name, f.created_at, f.restricted, cb.full_name AS created_by_name,
                (SELECT count(*) FROM department_folders c WHERE c.parent_id = f.id)::int AS subfolder_count,
                (SELECT count(*) FROM department_documents d WHERE d.folder_id = f.id)::int AS file_count
         FROM department_folders f LEFT JOIN staff cb ON cb.id = f.created_by
         WHERE f.department_id = $1 AND f.parent_id IS NOT DISTINCT FROM $2
         ORDER BY lower(f.name)`,
        [department.id, current ? current.id : null]
      ),
      pool.query(
        `SELECT dd.id, dd.file_name, dd.content_type, dd.file_size, dd.uploaded_at, dd.uploaded_by, up.full_name AS uploaded_by_name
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
    ]);

    if (current) {
      // One entry per person per folder per few minutes, so refreshing does not flood the log.
      const recent = await pool.query(
        `SELECT 1 FROM department_document_events
         WHERE staff_id = $1 AND folder_id = $2 AND action = 'folder_open'
           AND created_at > now() - ($3 || ' minutes')::interval LIMIT 1`,
        [req.staff.staffId, current.id, String(FOLDER_OPEN_DEDUPE_MINUTES)]
      );
      if (recent.rowCount === 0) await logEvent(req, department, "folder_open", { folderId: current.id, folderName: current.name });
    }

    // Move picker: only folders the caller may open.
    const allFolders = [...ctx.folders.values()]
      .filter((f) => folderAccess(ctx, f.id).ok)
      .sort((a, b) => a.name.toLowerCase().localeCompare(b.name.toLowerCase()))
      .map((f) => ({ id: f.id, parentId: f.parent_id, name: f.name, restricted: f.restricted }));

    res.json({
      department: {
        id: department.id,
        name: department.name,
        shortCode: department.short_code,
        isHod: department.is_hod,
        isExamOfficer: department.is_exam_officer,
        canManage: department.can_manage,
        examOfficer: department.exam_officer_staff_id ? { id: department.exam_officer_staff_id, name: department.exam_officer_name } : null,
        twoStep: !!department.two_step,
      },
      currentRestricted: current ? restrictedChain(ctx, current.id).length > 0 : false,
      // The HOD picks the exam officer from this list.
      staff: department.is_hod ? (await departmentStaff(department)).map((s) => ({ id: s.id, name: s.full_name })) : undefined,
      path: pathR.rows,
      allFolders,
      folders: foldersR.rows.map((f) => {
        const a = folderAccess(ctx, f.id);
        const locked = !a.accredited;
        return {
          id: f.id,
          name: f.name,
          createdAt: f.created_at,
          createdByName: f.created_by_name || null, // folders are created, not uploaded: shown under "Uploaded by"
          restricted: f.restricted,
          locked, // not accredited: no contents, no counts
          needsTwoStep: !locked && a.twoStepMissing,
          subfolderCount: locked ? null : f.subfolder_count,
          fileCount: locked ? null : f.file_count,
          accessCount: department.can_manage && f.restricted ? (ctx.grants.get(f.id)?.size || 0) : undefined,
        };
      }),
      documents: docsR.rows.map((r) => ({
        id: r.id,
        fileName: r.file_name,
        contentType: r.content_type,
        fileSize: r.file_size,
        uploadedByName: r.uploaded_by_name,
        uploadedAt: r.uploaded_at,
        canMove: department.is_hod || r.uploaded_by === req.staff.staffId,
      })),
    });
  })
);

// Open a file: checks access, records it, returns a one-minute link.
// mode=view (default) opens in the browser; mode=download saves it.
departmentDocumentsRouter.get(
  "/staff/department-documents/:id/open",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const r = await pool.query("SELECT * FROM department_documents WHERE id = $1 AND department_id = $2", [req.params.id, department.id]);
    if (r.rowCount === 0) throw bad(404, "Document not found.");
    const doc = r.rows[0];
    assertAccess(ctx, doc.folder_id);
    const download = req.query.mode === "download";
    let url = await departmentDocuments.signedUrl(doc.file_key, OPEN_LINK_SECONDS);
    if (!url) throw bad(502, "The file could not be opened just now. Please try again.");
    if (download) url += `${url.includes("?") ? "&" : "?"}download=${encodeURIComponent(doc.file_name)}`;
    const folder = doc.folder_id ? ctx.folders.get(doc.folder_id) : null;
    await logEvent(req, department, download ? "file_download" : "file_view", {
      folderId: doc.folder_id, folderName: folder?.name || null, documentId: doc.id, fileName: doc.file_name,
    });
    res.json({ url, fileName: doc.file_name });
  })
);

// Copy link: records the share and returns an in-app link. The link only opens
// for someone signed in to Varsitor who may open that folder.
departmentDocumentsRouter.post(
  "/staff/department-documents/:id/share",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const r = await pool.query("SELECT id, folder_id, file_name FROM department_documents WHERE id = $1 AND department_id = $2", [req.params.id, department.id]);
    if (r.rowCount === 0) throw bad(404, "Document not found.");
    const doc = r.rows[0];
    assertAccess(ctx, doc.folder_id);
    const folder = doc.folder_id ? ctx.folders.get(doc.folder_id) : null;
    await logEvent(req, department, "file_share", { folderId: doc.folder_id, folderName: folder?.name || null, documentId: doc.id, fileName: doc.file_name });
    const q = new URLSearchParams({ file: doc.id });
    if (doc.folder_id) q.set("folder", doc.folder_id);
    res.json({ path: `/staff/department-documents?${q.toString()}` });
  })
);

departmentDocumentsRouter.post(
  "/staff/department-documents/folders",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const name = String(req.body?.name || "").trim().slice(0, 120);
    if (!name) throw bad(400, "Folder name is required.");
    const parent = requireFolderIn(ctx, req.body?.parentId || null);
    if (parent) assertAccess(ctx, parent.id);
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
    await logEvent(req, department, "folder_create", { folderId: r.rows[0].id, folderName: name });
    res.status(201).json({ folder: r.rows[0] });
  })
);

// Tick or untick "Restricted" on any folder (HOD or exam officer).
departmentDocumentsRouter.patch(
  "/staff/department-documents/folders/:id/restrict",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.can_manage) throw bad(403, "Only the HOD or the exam officer can restrict a folder.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const folder = requireFolderIn(ctx, req.params.id);
    const restricted = !!req.body?.restricted;
    await pool.query("UPDATE department_folders SET restricted = $1 WHERE id = $2", [restricted, folder.id]);
    await logEvent(req, department, restricted ? "folder_restrict" : "folder_unrestrict", { folderId: folder.id, folderName: folder.name });
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: department.is_hod ? "hod" : "exam_officer",
      action: restricted ? "department_folder.restrict" : "department_folder.unrestrict", entityType: "department_folder", entityId: folder.id,
      matricNumber: null, before: { restricted: folder.restricted }, after: { restricted, name: folder.name },
    });
    res.json({ ok: true, restricted });
  })
);

// Who is accredited for a restricted folder (HOD or exam officer).
departmentDocumentsRouter.get(
  "/staff/department-documents/folders/:id/access",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.can_manage) throw bad(403, "Only the HOD or the exam officer can see who has access.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const folder = requireFolderIn(ctx, req.params.id);
    const granted = ctx.grants.get(folder.id) || new Set();
    const staff = await departmentStaff(department);
    res.json({
      folder: { id: folder.id, name: folder.name, restricted: folder.restricted },
      staff: staff.map((s) => ({
        id: s.id,
        name: s.full_name,
        twoStep: s.two_step,
        accredited: granted.has(s.id),
        // The HOD and the exam officer can always open restricted folders.
        role: s.id === department.head_staff_id ? "HOD" : s.id === department.exam_officer_staff_id ? "Exam officer" : null,
      })),
    });
  })
);

// Replace the accredited list for a folder (HOD or exam officer).
departmentDocumentsRouter.put(
  "/staff/department-documents/folders/:id/access",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.can_manage) throw bad(403, "Only the HOD or the exam officer can change who has access.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const folder = requireFolderIn(ctx, req.params.id);
    const wanted = new Set((Array.isArray(req.body?.staffIds) ? req.body.staffIds : []).map(String));
    const staff = await departmentStaff(department);
    const inDept = new Map(staff.map((s) => [s.id, s.full_name]));
    for (const id of wanted) if (!inDept.has(id)) throw bad(400, "Only staff in this department can be given access.");
    const before = ctx.grants.get(folder.id) || new Set();
    const added = [...wanted].filter((id) => !before.has(id));
    const removed = [...before].filter((id) => !wanted.has(id));
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (removed.length) await client.query("DELETE FROM department_folder_access WHERE folder_id = $1 AND staff_id = ANY($2::uuid[])", [folder.id, removed]);
      for (const id of added) {
        await client.query(
          "INSERT INTO department_folder_access (folder_id, staff_id, granted_by) VALUES ($1,$2,$3) ON CONFLICT DO NOTHING",
          [folder.id, id, req.staff.staffId]
        );
      }
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    } finally {
      client.release();
    }
    if (added.length || removed.length) {
      await logEvent(req, department, "access_change", {
        folderId: folder.id, folderName: folder.name,
        detail: { added: added.map((id) => inDept.get(id)), removed: removed.map((id) => inDept.get(id)) },
      });
    }
    res.json({ ok: true, accessCount: wanted.size });
  })
);

// The HOD names (or clears) the department's exam officer.
departmentDocumentsRouter.put(
  "/staff/department-documents/exam-officer",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.is_hod) throw bad(403, "Only the HOD can name the exam officer.");
    const staffId = req.body?.staffId ? String(req.body.staffId) : null;
    let name = null;
    if (staffId) {
      const s = await pool.query("SELECT full_name FROM staff WHERE id = $1 AND department_id = $2", [staffId, department.id]);
      if (s.rowCount === 0) throw bad(400, "The exam officer must be a staff member in this department.");
      name = s.rows[0].full_name;
    }
    await pool.query("UPDATE departments SET exam_officer_staff_id = $1 WHERE id = $2", [staffId, department.id]);
    await logEvent(req, department, "exam_officer_change", {
      detail: { before: department.exam_officer_name || null, after: name },
    });
    res.json({ ok: true, examOfficer: staffId ? { id: staffId, name } : null });
  })
);

// Activity: who opened, viewed, downloaded, shared, uploaded, moved or deleted
// what, and when (HOD only). Optional ?folder= limits it to that folder and
// everything inside it; ?staff= to one person; ?action= to one kind.
departmentDocumentsRouter.get(
  "/staff/department-documents/activity",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.is_hod) throw bad(403, "Only the HOD can see document activity.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const params = [department.id];
    const where = ["e.department_id = $1"];
    if (req.query.folder) {
      const root = requireFolderIn(ctx, String(req.query.folder));
      const ids = new Set([root.id]);
      let grew = true;
      while (grew) {
        grew = false;
        for (const f of ctx.folders.values()) if (f.parent_id && ids.has(f.parent_id) && !ids.has(f.id)) { ids.add(f.id); grew = true; }
      }
      params.push([...ids]);
      where.push(`e.folder_id = ANY($${params.length}::uuid[])`);
    }
    if (req.query.staff) { params.push(String(req.query.staff)); where.push(`e.staff_id = $${params.length}`); }
    if (req.query.action) { params.push(String(req.query.action)); where.push(`e.action = $${params.length}`); }
    const r = await pool.query(
      `SELECT e.id, e.action, e.folder_id, e.folder_name, e.document_id, e.file_name, e.detail, e.created_at,
              e.staff_id, s.full_name AS staff_name
       FROM department_document_events e LEFT JOIN staff s ON s.id = e.staff_id
       WHERE ${where.join(" AND ")}
       ORDER BY e.created_at DESC LIMIT 500`,
      params
    );
    const staff = await departmentStaff(department);
    res.json({
      events: r.rows.map((e) => ({
        id: e.id, action: e.action, folderId: e.folder_id, folderName: e.folder_name,
        documentId: e.document_id, fileName: e.file_name, detail: e.detail, at: e.created_at,
        staffId: e.staff_id, staffName: e.staff_name,
      })),
      staff: staff.map((s) => ({ id: s.id, name: s.full_name })),
      folders: [...ctx.folders.values()].map((f) => ({ id: f.id, parentId: f.parent_id, name: f.name })),
    });
  })
);

departmentDocumentsRouter.delete(
  "/staff/department-documents/folders/:id",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department || !department.is_hod) throw bad(403, "Only this department's HOD can delete a folder.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const folder = requireFolderIn(ctx, req.params.id);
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
    await logEvent(req, department, "folder_delete", { folderName: folder.name, detail: { files: files.rowCount } });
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
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const folder = requireFolderIn(ctx, req.body?.folderId || null);
    const access = folder ? assertAccess(ctx, folder.id) : { restricted: false };

    const key = `${req.staff.institutionId}/department-documents/${department.id}/${Date.now()}-${safeName(req.file.originalname)}`;
    await departmentDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `INSERT INTO department_documents
         (institution_id, department_id, folder_id, uploaded_by, file_key, file_name, content_type, file_size)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [req.staff.institutionId, department.id, folder ? folder.id : null, req.staff.staffId, key, req.file.originalname, req.file.mimetype, req.file.size]
    );
    await logEvent(req, department, "file_upload", { folderId: folder?.id || null, folderName: folder?.name || null, documentId: result.rows[0].id, fileName: req.file.originalname });
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "staff",
      action: "department_document.upload", entityType: "department_document", entityId: result.rows[0].id,
      matricNumber: null, before: null, after: { departmentId: department.id, fileName: req.file.originalname },
    });
    // Tell the department (fire-and-forget: can never fail the upload). A file in a
    // restricted folder is announced only to the people who may open it.
    let onlyStaffIds = null;
    if (access.restricted) {
      const staff = await departmentStaff(department);
      const managers = new Set([department.head_staff_id, department.exam_officer_staff_id].filter(Boolean));
      onlyStaffIds = staff
        .filter((s) => folderAccess(ctx, folder.id, { staffId: s.id, manager: managers.has(s.id), twoStep: true }).accredited)
        .map((s) => s.id);
    }
    notifyDepartmentDocument(req.staff.institutionId, department.id, department.name, req.staff.staffId, result.rows[0].id, req.file.originalname, onlyStaffIds);
    res.status(201).json({ document: { id: result.rows[0].id, fileName: result.rows[0].file_name } });
  })
);

// Move a file into a folder (folderId) or back to the top level (folderId null).
// Only the department's HOD, or the person who uploaded the file, may move it,
// and only between folders they may open.
departmentDocumentsRouter.patch(
  "/staff/department-documents/:id/move",
  ah(async (req, res) => {
    const department = await loadCallerDepartment(req.staff.staffId, req.staff.institutionId);
    if (!department) throw bad(400, "You're not assigned to a department yet.");
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const existing = await pool.query("SELECT * FROM department_documents WHERE id = $1 AND department_id = $2", [req.params.id, department.id]);
    if (existing.rowCount === 0) throw bad(404, "Document not found.");
    const doc = existing.rows[0];
    if (!department.is_hod && doc.uploaded_by !== req.staff.staffId) {
      throw bad(403, "Only the HOD or the person who uploaded this file can move it.");
    }
    assertAccess(ctx, doc.folder_id);
    const target = requireFolderIn(ctx, req.body?.folderId || null);
    if (target) assertAccess(ctx, target.id);
    const targetId = target ? target.id : null;
    await pool.query("UPDATE department_documents SET folder_id = $1 WHERE id = $2", [targetId, doc.id]);
    const from = doc.folder_id ? ctx.folders.get(doc.folder_id) : null;
    await logEvent(req, department, "file_move", {
      folderId: targetId, folderName: target?.name || null, documentId: doc.id, fileName: doc.file_name,
      detail: { from: from?.name || "All documents", to: target?.name || "All documents" },
    });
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
    const doc = existing.rows[0];
    await departmentDocuments.removeObject(doc.file_key);
    await pool.query("DELETE FROM department_documents WHERE id = $1", [req.params.id]);
    const ctx = await loadAccessContext(department, req.staff.staffId);
    const folder = doc.folder_id ? ctx.folders.get(doc.folder_id) : null;
    await logEvent(req, department, "file_delete", { folderId: doc.folder_id, folderName: folder?.name || null, fileName: doc.file_name });
    await recordActivity({
      institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod",
      action: "department_document.delete", entityType: "department_document", entityId: doc.id,
      matricNumber: null, before: { fileName: doc.file_name }, after: null,
    });
    res.json({ ok: true });
  })
);
