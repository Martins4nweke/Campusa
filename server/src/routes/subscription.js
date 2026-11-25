// Personal subscriptions (2026-11-01, stage 2): what a lecturer or student has, the prices, and
// card checkout. Works for a staff token or a student token. Mounted above blanket requireStaff
// routers (it checks the token itself, like routes/push.js). The Paystack webhook is separate
// (needs the raw request body) and is wired in index.js.
import { Router } from "express";
import jwt from "jsonwebtoken";
import crypto from "node:crypto";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { requireStudyUser } from "../lib/studyAuth.js";
import { ah } from "../lib/asyncRoute.js";
import { PERSONAL_PLANS, LECTURER_STUDY_PLANS, FEATURES, TRIAL_DAYS } from "../lib/pricing.js";
import { accessFor, ensureEntitlementTables } from "../lib/entitlements.js";
import { describeCover } from "../lib/entitlementLogic.js";
import { medvrAccess, enforcing } from "../lib/medvrAccess.js";
import { checkDevice, stillHere, removeDevice, resetDevices, cleanDevice } from "../lib/osseviaDevices.js";
import { medvrOpenFor } from "../lib/medvrSwitch.js";
import { myTools, TOOL_KEYS } from "../lib/toolLocks.js";
import { pilotAccessFor, pilotRunning } from "../lib/medvrPilot.js";
import { aiStatus } from "../lib/aiCredits.js";
import { AI_TOPUP } from "../lib/pricing.js";
import {
  gateway, beginCheckout, ensurePaymentTables, amountMinor, planUsd, startPaystack, validSignature,
  completePayment, verifyWithPaystack,
} from "../lib/payments.js";

export const subscriptionRouter = Router();

function authAny(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  const payload = token ? jwt.decode(token) : null;
  if (payload && payload.studyUserId) return requireStudyUser(req, res, next);
  if (payload && payload.studentId) return requireStudent(req, res, next);
  return requireStaff(req, res, next);
}

// Who is asking, with the email and department the payment and cover checks need.
async function me(req) {
  if (req.study) {
    // Ossevia Study account (no institution). A Study lecturer counts as staff, a Study student as a student.
    const lec = req.study.role === "lecturer";
    return { kind: lec ? "staff" : "student", id: req.study.studyUserId, institutionId: null, departmentId: null, email: req.study.email, planKey: lec ? "lecturer" : "student", study: true };
  }
  if (req.student?.studentId) {
    const r = (await pool.query("SELECT email FROM students WHERE id = $1", [req.student.studentId])).rows[0];
    return { kind: "student", id: req.student.studentId, institutionId: req.student.institutionId, email: r?.email || null, planKey: "student" };
  }
  const r = (await pool.query("SELECT email, department_id FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
  return { kind: "staff", id: req.staff.staffId, institutionId: req.staff.institutionId, email: r?.email || null, departmentId: r?.department_id || null, planKey: "lecturer" };
}

const publicPlan = (key, p) => ({ key, label: p.label, monthlyUsd: p.monthlyUsd, annualUsd: p.annualUsd, aiPerMonth: p.aiPerMonth, features: p.features });

// The whole "My subscription" page in one call.
subscriptionRouter.get(
  "/subscription/me",
  authAny,
  ah(async (req, res) => {
    const who = await me(req);
    await ensureEntitlementTables();
    await ensurePaymentTables();
    const features = {};
    let anyResult = null;
    for (const f of FEATURES) {
      const a = await accessFor(who, f);
      features[f] = { allowed: a.allowed, via: a.via };
      anyResult = anyResult || a.result;
    }
    // Meetings are staff-only audio meetings: never listed for a student (2026-11-05).
    if (who.kind === "student") delete features.meetings;
    // The 3D lab follows the platform admin's switch (and a running pilot), not just the plan (2026-11-05).
    if (!who.study && who.institutionId && !req.staff?.isPlatformAdmin && features.medvr) {
      try {
        if ((who.kind === "student" && (await pilotRunning(who.institutionId))) || !(await medvrOpenFor(who.institutionId, who.kind))) {
          const pilot = who.kind === "student" ? await pilotAccessFor(who.institutionId, who.id) : null;
          features.medvr = pilot?.allowed ? { allowed: true, via: "pilot" } : { allowed: false, via: null, closed: true };
        }
      } catch { /* the plan answer stands */ }
    }
    const ents = (await pool.query("SELECT plan_key, source, features, remaining_sec, clock_started_at FROM entitlements WHERE scope = 'person' AND holder_kind = $1 AND holder_id = $2", [who.kind, who.id])).rows;
    const now = Date.now();
    const entitlements = ents.map((e) => {
      const running = !!e.clock_started_at;
      const left = Math.max(0, Number(e.remaining_sec) - (running ? Math.floor((now - new Date(e.clock_started_at).getTime()) / 1000) : 0));
      return { planKey: e.plan_key, source: e.source, features: e.features, daysLeft: Math.ceil(left / 86400), running };
    });
    const payments = (await pool.query(
      "SELECT plan_key, billing, usd_amount, currency, amount_minor, status, created_at, paid_at FROM subscription_payments WHERE holder_kind = $1 AND holder_id = $2 ORDER BY created_at DESC LIMIT 20",
      [who.kind, who.id]
    )).rows;
    // The other tools (Jesse, Sam, the timetable and the rest): on or off for this person, by the platform admin's switches, a pilot and the university's plan.
    let tools = [];
    if (!who.study) {
      try {
        const t = await myTools({ kind: who.kind, id: who.id, institutionId: who.institutionId, isPlatformAdmin: !!req.staff?.isPlatformAdmin });
        tools = ["msiri", "review", "planner", "manuscript", "thesis", "sam", "timetable"].filter((k) => TOOL_KEYS[k]).map((k) => ({
          key: k, label: TOOL_KEYS[k],
          allowed: !t.locks[k] && !t.noPlan[k],
          state: t.locks[k] ? "closed" : t.noPlan[k] ? "noplan" : t.pilot[k] ? "pilot" : "on",
        }));
      } catch { /* the page still works without this list */ }
    }
    const g = gateway();
    res.json({
      kind: who.kind,
      tools,
      plan: publicPlan(who.planKey, PERSONAL_PLANS[who.planKey]),
      // stage 88: the lecturer plans an Ossevia lecturer can choose from
      lecturerPlans: who.study && who.kind === "staff" ? Object.entries(LECTURER_STUDY_PLANS).map(([k, p]) => ({ ...publicPlan(k, p), live: p.live })) : undefined,
      trialDays: TRIAL_DAYS,
      features,
      summary: anyResult ? describeCover(anyResult) : "",
      entitlements,
      payments,
      gateway: { configured: g.configured, testMode: g.testMode, currency: g.currency },
    });
  })
);

// Is the 3D lab switched on for this person's institution (2026-11-05)? Used to show or hide the "Ossevia lab" button.
// Never starts a trial and never fails closed.
subscriptionRouter.get(
  "/subscription/medvr-open",
  authAny,
  ah(async (req, res) => {
    try {
      if (req.staff?.isPlatformAdmin || req.study) return res.json({ open: true });
      const who = await me(req);
      let open = (who.kind === "student" && (await pilotRunning(who.institutionId))) ? false : await medvrOpenFor(who.institutionId, who.kind);
      // A student in a running pilot sees the lab even while it is closed to others (stage 90).
      const pilotRow = who.kind === "student" && who.institutionId ? await pilotAccessFor(who.institutionId, who.id) : null;
      if (!open && pilotRow) open = true;
      res.json({ open, pilot: !!pilotRow }); // pilot: this student is in a running pilot, so the lab needs the internet for them
    } catch (err) {
      res.json({ open: true });
    }
  })
);

// Can this person open Ossevia now? (Starts the one-time free trial when enforcing and they are not covered.)
// Never an error to the page: a fault answers "allowed" so a lecture is never interrupted.
subscriptionRouter.get(
  "/subscription/access/medvr",
  authAny,
  ah(async (req, res) => {
    try {
      if (req.staff?.isPlatformAdmin) return res.json({ allowed: true, via: "admin", enforcing: false });
      const who = await me(req);
      const out = await medvrAccess(who);
      // Stage 81: at most 2 devices per account, one at a time. device: this browser's id (sent when the lab opens);
      // open=1 makes this device the one in use. Only when the plans are enforced (always for Study accounts).
      const device = cleanDevice(req.query.device);
      if (out.allowed && device && (who.study || enforcing())) {
        try {
          const d = await checkDevice(who, device, req.query.label, req.query.open === "1");
          if (!d.ok) return res.json({ allowed: false, via: null, enforcing: true, reason: "device_limit", devices: d.devices, removeFrom: d.removeFrom, max: d.max });
        } catch (err) {
          console.error("[ossevia-devices] check failed, allowing:", err.message);
        }
      }
      res.json(out);
    } catch (err) {
      console.error("[medvr-access] failed, allowing:", err.message);
      res.json({ allowed: true, via: null, enforcing: false, fault: true });
    }
  })
);

// Stage 81: an open 3D lab asks every 30 s whether this device is still the one in use. take: "Use it here".
// Never an error to the page: a fault answers "here".
subscriptionRouter.post(
  "/subscription/ossevia/here",
  authAny,
  ah(async (req, res) => {
    try {
      if (req.staff?.isPlatformAdmin) return res.json({ here: true });
      const who = await me(req);
      const device = cleanDevice(req.body?.device);
      if (!device || !(who.study || enforcing())) return res.json({ here: true });
      res.json(await stillHere(who, device, !!req.body?.take));
    } catch (err) {
      console.error("[ossevia-devices] here failed, allowing:", err.message);
      res.json({ here: true });
    }
  })
);

// Stage 81: remove one of the account's 2 devices, to make room for a new one (once every 7 days).
subscriptionRouter.post(
  "/subscription/ossevia/devices/remove",
  authAny,
  ah(async (req, res) => {
    const out = await removeDevice(await me(req), req.body?.key);
    if (out.ok) return res.json({ ok: true });
    if (out.removeFrom) return res.status(429).json({ error: "You removed a device recently.", removeFrom: out.removeFrom });
    res.status(404).json({ error: "That device is not on this account." });
  })
);

// Stage 81: platform admin clears the devices of an account (by its email), e.g. after a lost or stolen phone.
subscriptionRouter.post(
  "/subscription/ossevia/devices/reset",
  authAny,
  ah(async (req, res) => {
    if (!req.staff?.isPlatformAdmin) return res.status(403).json({ error: "Only the platform administrator can do this." });
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "Give the account's email." });
    let removed = 0;
    let found = 0;
    for (const [kind, table] of [["staff", "staff"], ["student", "students"], ["study", "study_users"]]) {
      const r = await pool.query(`SELECT id FROM ${table} WHERE lower(email) = $1`, [email]).catch(() => ({ rows: [] }));
      for (const row of r.rows) {
        found++;
        removed += (await resetDevices(kind, row.id)).removed;
      }
    }
    if (!found) return res.status(404).json({ error: "No account has that email." });
    res.json({ ok: true, accounts: found, devicesRemoved: removed });
  })
);

// AI conversions: what a lecturer has left this month, and the top-up price. Staff only.
subscriptionRouter.get(
  "/subscription/ai",
  authAny,
  ah(async (req, res) => {
    if (!req.staff?.staffId && req.study?.role !== "lecturer") return res.status(403).json({ error: "AI conversions are for lecturers." });
    const who = await me(req);
    const st = await aiStatus(who);
    res.json({
      source: st.source,
      limit: st.limit,
      used: st.used,
      left: Number.isFinite(st.left) ? st.left : null,
      lecturerCap: st.lecturerCap,
      lecturerUsed: st.lecturerUsed,
      topupLeft: st.topupLeft,
      topup: AI_TOPUP,
    });
  })
);

// Buy more conversions (10 for $4). Same card checkout as a plan.
subscriptionRouter.post(
  "/subscription/ai/top-up",
  authAny,
  ah(async (req, res) => {
    if (!req.staff?.staffId && req.study?.role !== "lecturer") return res.status(403).json({ error: "AI conversions are for lecturers." });
    const who = await me(req);
    const out = await beginCheckout({
      holderKind: "staff", holderId: who.id, institutionId: who.institutionId,
      planKey: "ai_topup", billing: "monthly", departmentId: null, email: who.email,
    });
    res.status(out.status).json(out.body);
  })
);

// Start a payment. Answers { url } (card page), { testMode, reference } (no gateway yet), or an error.
subscriptionRouter.post(
  "/subscription/checkout",
  authAny,
  ah(async (req, res) => {
    const who = await me(req);
    const billing = req.body?.billing === "annual" ? "annual" : "monthly";
    // stage 88: an Ossevia lecturer (no institution) picks one of the lecturer plans; everyone else keeps their one plan
    const wanted = String(req.body?.planKey || "");
    if (who.study && who.kind === "staff") who.planKey = LECTURER_STUDY_PLANS[wanted] ? wanted : "lecturer_study";
    const usd = planUsd(who.planKey, billing);
    if (!usd) return res.status(400).json({ error: "That plan is not available." });
    const g = gateway();
    if (!g.configured && !g.testMode) return res.status(503).json({ error: "Card payment is not set up yet. Please try again later." });
    const minor = amountMinor(usd, g.currency);
    if (minor === null && g.configured) return res.status(503).json({ error: "Card payment is not fully set up yet (exchange rate missing)." });
    await ensurePaymentTables();
    const reference = `vsp_${crypto.randomUUID().replace(/-/g, "")}`;
    await pool.query(
      `INSERT INTO subscription_payments (holder_kind, holder_id, institution_id, plan_key, billing, usd_amount, amount_minor, currency, reference)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [who.kind, who.id, who.institutionId, who.planKey, billing, usd, minor ?? Math.round(usd * 100), g.currency, reference]
    );
    if (g.configured) {
      if (!who.email) return res.status(400).json({ error: "Your account has no email address, which the card page needs. Please add one first." });
      try {
        const url = await startPaystack({ email: who.email, minor, currency: g.currency, reference });
        return res.json({ url, reference });
      } catch (err) {
        return res.status(502).json({ error: err.message });
      }
    }
    res.json({ testMode: true, reference });
  })
);

// Test mode only (SUBSCRIPTION_TEST_MODE=yes): pretend the payment succeeded. Never moves money.
subscriptionRouter.post(
  "/subscription/test-pay",
  authAny,
  ah(async (req, res) => {
    const g = gateway();
    if (!g.testMode || g.configured) return res.status(403).json({ error: "Test payments are switched off." });
    const who = await me(req);
    await ensurePaymentTables();
    const ref = String(req.body?.reference || "");
    const own = await pool.query("SELECT 1 FROM subscription_payments WHERE reference = $1 AND holder_kind = $2 AND holder_id = $3", [ref, who.kind, who.id]);
    if (!own.rowCount) return res.status(404).json({ error: "Payment not found." });
    const r = await completePayment(ref);
    res.json(r);
  })
);

// After the card page sends the person back: check with Paystack in case the webhook is late.
subscriptionRouter.get(
  "/subscription/verify/:reference",
  authAny,
  ah(async (req, res) => {
    const who = await me(req);
    await ensurePaymentTables();
    const p = (await pool.query("SELECT * FROM subscription_payments WHERE reference = $1 AND holder_kind = $2 AND holder_id = $3", [req.params.reference, who.kind, who.id])).rows[0];
    if (!p) return res.status(404).json({ error: "Payment not found." });
    if (p.status === "pending" && gateway().configured) {
      const v = await verifyWithPaystack(p.reference).catch(() => ({ paid: false }));
      if (v.paid) await completePayment(p.reference, v.minor);
    }
    const now = (await pool.query("SELECT status FROM subscription_payments WHERE reference = $1", [p.reference])).rows[0];
    res.json({ status: now.status });
  })
);

// Paystack calls this when a payment succeeds. Mounted in index.js with the raw body.
export async function paystackWebhook(req, res) {
  try {
    const raw = req.body; // Buffer
    if (!validSignature(raw, req.headers["x-paystack-signature"])) return res.status(401).end();
    const evt = JSON.parse(raw.toString("utf8"));
    if (evt.event === "charge.success" && evt.data?.reference) {
      await completePayment(evt.data.reference, evt.data.amount ?? null);
    }
    res.status(200).end();
  } catch (err) {
    console.error("[paystack-webhook] failed:", err.message);
    res.status(500).end();
  }
}