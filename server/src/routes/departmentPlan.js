// Department plans bought by the HOD (2026-11-01, stage 4). A paid plan covers every lecturer in the
// department (Ossevia, staff meetings, Kraist PDF Editor); students are not covered. Pays with the same card
// checkout as personal plans. Only the head of an academic department can see or buy it.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { DEPARTMENT_PLANS, SUITE_BY_PLAN } from "../lib/pricing.js";
import { ensureEntitlementTables } from "../lib/entitlements.js";
import { gateway, beginCheckout } from "../lib/payments.js";
import { ensureUsageTables } from "../lib/usage.js";

export const departmentPlanRouter = Router();

async function myDepartment(req, res) {
  const d = (await pool.query("SELECT * FROM departments WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
  if (!d) {
    res.status(404).json({ error: "Department not found." });
    return null;
  }
  if (d.head_staff_id !== req.staff.staffId) {
    res.status(403).json({ error: "Only the head of this department can manage its plan." });
    return null;
  }
  if (d.is_admissions) {
    res.status(400).json({ error: "The admissions office does not have a department plan." });
    return null;
  }
  return d;
}

const staffCount = async (departmentId) => Number((await pool.query("SELECT count(*) AS n FROM staff WHERE department_id = $1", [departmentId])).rows[0].n) || 0;

departmentPlanRouter.get(
  "/staff/hod/departments/:id/plan",
  requireStaff,
  ah(async (req, res) => {
    const d = await myDepartment(req, res);
    if (!d) return;
    await ensureEntitlementTables();
    await ensureUsageTables();
    const n = await staffCount(d.id);
    const inst = (await pool.query("SELECT plan, is_exempt, suite_addon FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const institutionCovers = !!(inst && (inst.is_exempt || (inst.plan && (SUITE_BY_PLAN[inst.plan]?.suiteIncluded || inst.suite_addon))));
    const now = Date.now();
    const rows = (await pool.query("SELECT plan_key, remaining_sec, clock_started_at FROM entitlements WHERE scope = 'department' AND department_id = $1", [d.id])).rows;
    const current = rows.map((e) => {
      const running = !!e.clock_started_at;
      const left = Math.max(0, Number(e.remaining_sec) - (running ? Math.floor((now - new Date(e.clock_started_at).getTime()) / 1000) : 0));
      return { planKey: e.plan_key, label: DEPARTMENT_PLANS[e.plan_key]?.label || e.plan_key, daysLeft: Math.ceil(left / 86400), running };
    }).filter((c) => c.daysLeft > 0);
    const g = gateway();
    res.json({
      department: { id: d.id, name: d.name },
      staffCount: n,
      institutionCovers,
      current,
      sizes: Object.entries(DEPARTMENT_PLANS).map(([key, p]) => ({ key, label: p.label, staff: p.staff, monthlyUsd: p.monthlyUsd, annualUsd: p.annualUsd, aiPool: p.aiPool, fits: n <= p.staff })),
      gateway: { configured: g.configured, testMode: g.testMode },
    });
  })
);

departmentPlanRouter.post(
  "/staff/hod/departments/:id/plan/checkout",
  requireStaff,
  ah(async (req, res) => {
    const d = await myDepartment(req, res);
    if (!d) return;
    const planKey = String(req.body?.planKey || "");
    const plan = DEPARTMENT_PLANS[planKey];
    if (!plan) return res.status(400).json({ error: "Choose a department plan size." });
    const n = await staffCount(d.id);
    if (n > plan.staff) return res.status(400).json({ error: `Your department has ${n} staff, which is more than this size covers (${plan.staff}). Choose a bigger size.` });
    const billing = req.body?.billing === "annual" ? "annual" : "monthly";
    const email = (await pool.query("SELECT email FROM staff WHERE id = $1", [req.staff.staffId])).rows[0]?.email || null;
    const out = await beginCheckout({
      holderKind: "staff", holderId: req.staff.staffId, institutionId: req.staff.institutionId,
      planKey, billing, departmentId: d.id, email,
    });
    res.status(out.status).json(out.body);
  })
);