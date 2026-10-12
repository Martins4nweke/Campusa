// Staff-facing plan standing and upgrade requests (2026-10-12).
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireInstitutionCoordinator } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { PLANS, PLAN_ORDER, isPlanKey } from "../lib/plans.js";
import { institutionPlanStatus, ensureUpgradeTable } from "../lib/planUsage.js";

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
    await pool.query(
      "INSERT INTO plan_upgrade_requests (institution_id, requested_plan, note, requested_by) VALUES ($1,$2,$3,$4)",
      [req.staff.institutionId, plan, typeof note === "string" ? note.slice(0, 500) : null, req.staff.staffId]
    );
    res.json({ ok: true, label: PLANS[plan].label });
  })
);
