// Staff-facing plan standing and upgrade requests (2026-10-12).
import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireInstitutionCoordinator } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { PLANS, PLAN_ORDER, isPlanKey } from "../lib/plans.js";
import { institutionPlanStatus, ensureUpgradeTable } from "../lib/planUsage.js";
import { departmentDocuments } from "../lib/storage.js";
import { notifyPlatformAdmins } from "../lib/push.js";

// Receipts: PDF or a photo, up to 10 MB. They live in the private department-documents storage bucket
// (which already accepts these file types) under the institution's own folder, so no new bucket is needed.
const receiptUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 10 * 1024 * 1024 } });
const safeName = (n) => String(n || "receipt").replace(/[^A-Za-z0-9._-]+/g, "_").slice(-80);

export const planStatusRouter = Router();

// Everything the warning banner needs. Never an error to the page: a failure just means no banner.
planStatusRouter.get(
  "/staff/plan-status",
  requireStaff,
  ah(async (req, res) => {
    if (req.staff.isPlatformAdmin) return res.json({ hidden: true });
    try {
      const status = await institutionPlanStatus(req.staff.institutionId);
      res.json(status || { hidden: true });
    } catch (err) {
      console.error("[plan-status] failed:", err.message);
      res.json({ hidden: true });
    }
  })
);

// The institution administrator asks for a bigger plan. One open request per institution (a new one replaces it).
planStatusRouter.post(
  "/staff/plan/upgrade-request",
  requireStaff,
  requireInstitutionCoordinator,
  ah(async (req, res) => {
    await ensureUpgradeTable();
    const { plan, note } = req.body || {};
    if (!isPlanKey(plan)) return res.status(400).json({ error: "Choose a plan." });
    const cur = (await pool.query("SELECT plan FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const curIdx = cur && cur.plan ? PLAN_ORDER.indexOf(cur.plan) : -1;
    if (PLAN_ORDER.indexOf(plan) <= curIdx) return res.status(400).json({ error: "Choose a plan above your current one." });
    await pool.query("UPDATE plan_upgrade_requests SET status = 'replaced', decided_at = now() WHERE institution_id = $1 AND status = 'pending'", [req.staff.institutionId]);
    const ins = await pool.query(
      "INSERT INTO plan_upgrade_requests (institution_id, requested_plan, note, requested_by) VALUES ($1,$2,$3,$4) RETURNING id",
      [req.staff.institutionId, plan, typeof note === "string" ? note.slice(0, 500) : null, req.staff.staffId]
    );
    const inst = await pool.query("SELECT name FROM institutions WHERE id = $1", [req.staff.institutionId]);
    notifyPlatformAdmins("Upgrade requested", `${inst.rows[0]?.name || "An institution"} asked for ${PLANS[plan].label}`, `upgrade-${ins.rows[0].id}`);
    res.json({ ok: true, label: PLANS[plan].label, requestId: ins.rows[0].id });
  })
);

// ---- Payment receipts (institution coordinator) ------------------------------

// Upload a receipt, on its own or attached to an open upgrade request (requestId).
planStatusRouter.post(
  "/staff/plan/receipts",
  requireStaff,
  requireInstitutionCoordinator,
  receiptUpload.single("file"),
  ah(async (req, res) => {
    await ensureUpgradeTable();
    if (!req.file) return res.status(400).json({ error: "Attach the receipt (a PDF or a photo)." });
    const note = typeof req.body?.note === "string" ? req.body.note.trim().slice(0, 300) : null;
    let requestId = null;
    if (req.body?.requestId) {
      const rq = await pool.query("SELECT id FROM plan_upgrade_requests WHERE id = $1 AND institution_id = $2", [req.body.requestId, req.staff.institutionId]);
      if (rq.rowCount === 0) return res.status(400).json({ error: "That upgrade request was not found." });
      requestId = rq.rows[0].id;
    }
    const key = `${req.staff.institutionId}/payment-receipts/${Date.now()}-${safeName(req.file.originalname)}`;
    try {
      await departmentDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    } catch (err) {
      return res.status(err.status || 400).json({ error: err.message || "That file could not be saved." });
    }
    const r = await pool.query(
      `INSERT INTO plan_receipts (institution_id, request_id, note, file_key, file_name, content_type, file_size, uploaded_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id, file_name, note, created_at`,
      [req.staff.institutionId, requestId, note, key, req.file.originalname, req.file.mimetype, req.file.size, req.staff.staffId]
    );
    const inst = await pool.query("SELECT name FROM institutions WHERE id = $1", [req.staff.institutionId]);
    notifyPlatformAdmins("Payment receipt received", `${inst.rows[0]?.name || "An institution"} uploaded a receipt`, `receipt-${r.rows[0].id}`);
    res.json({ receipt: r.rows[0] });
  })
);

planStatusRouter.get(
  "/staff/plan/receipts",
  requireStaff,
  requireInstitutionCoordinator,
  ah(async (req, res) => {
    await ensureUpgradeTable();
    const r = await pool.query(
      `SELECT r.id, r.file_name, r.note, r.created_at, r.request_id, s.full_name AS uploaded_by
         FROM plan_receipts r LEFT JOIN staff s ON s.id = r.uploaded_by
        WHERE r.institution_id = $1 ORDER BY r.created_at DESC LIMIT 100`,
      [req.staff.institutionId]
    );
    res.json({ receipts: r.rows });
  })
);

planStatusRouter.get(
  "/staff/plan/receipts/:id/download",
  requireStaff,
  requireInstitutionCoordinator,
  ah(async (req, res) => {
    await ensureUpgradeTable();
    const r = await pool.query("SELECT file_key FROM plan_receipts WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId]);
    if (r.rowCount === 0) return res.status(404).json({ error: "Receipt not found." });
    const url = await departmentDocuments.signedUrl(r.rows[0].file_key);
    if (!url) return res.status(502).json({ error: "The file could not be opened just now. Try again." });
    res.json({ url });
  })
);
