// Card payments for personal plans (2026-11-01, stage 2). Paystack first; the gateway-specific
// part is small and kept here, so Stripe can be added beside it later without touching the rest.
//
// Nothing here charges anyone until PAYSTACK_SECRET_KEY is set. Without it:
//   - SUBSCRIPTION_TEST_MODE=yes  -> a "test payment" button marks the payment paid (no money moves);
//   - otherwise                   -> checkout answers "Card payment is not set up yet."
// Settings (all optional until you are ready):
//   PAYSTACK_SECRET_KEY    the secret key from the Paystack dashboard
//   PAYSTACK_CURRENCY      NGN (default) or USD, whatever your Paystack account can charge
//   USD_NGN_RATE           naira per dollar, needed when the currency is NGN (e.g. 1500)
//   APP_URL                the website address, for the "return to Varsitor" link
import crypto from "node:crypto";
import { pool } from "../db/pool.js";
import { PERSONAL_PLANS, DEPARTMENT_PLANS, SUITE, AI_TOPUP } from "./pricing.js";
import { ensureAiTables } from "./aiCredits.js";
import { addPaid } from "./entitlements.js";

export const gateway = () => ({
  configured: !!process.env.PAYSTACK_SECRET_KEY,
  testMode: process.env.SUBSCRIPTION_TEST_MODE === "yes",
  currency: (process.env.PAYSTACK_CURRENCY || "NGN").toUpperCase(),
});

let ready = null;
export function ensurePaymentTables() {
  if (!ready) {
    ready = pool
      .query(
        `CREATE TABLE IF NOT EXISTS subscription_payments (
           id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
           holder_kind    TEXT NOT NULL CHECK (holder_kind IN ('staff','student')),
           holder_id      UUID NOT NULL,
           institution_id UUID,
           plan_key       TEXT NOT NULL,
           billing        TEXT NOT NULL CHECK (billing IN ('monthly','annual')),
           usd_amount     NUMERIC(10,2) NOT NULL,
           amount_minor   BIGINT NOT NULL,
           currency       TEXT NOT NULL,
           provider       TEXT NOT NULL DEFAULT 'paystack',
           reference      TEXT NOT NULL UNIQUE,
           status         TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','paid','failed')),
           created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
           paid_at        TIMESTAMPTZ
         )`
      )
      .then(() => pool.query("ALTER TABLE subscription_payments ADD COLUMN IF NOT EXISTS department_id UUID"))
      .then(() => pool.query("CREATE INDEX IF NOT EXISTS subscription_payments_holder_idx ON subscription_payments (holder_kind, holder_id, created_at)"))
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

// Price in the gateway's smallest unit (kobo / cents). Returns null when it cannot be worked out.
export function amountMinor(usd, currency) {
  if (currency === "USD") return Math.round(usd * 100);
  const rate = Number(process.env.USD_NGN_RATE);
  if (!rate || rate <= 0) return null;
  return Math.round(usd * rate * 100);
}

export const planDays = (billing) => (billing === "annual" ? 365 : 30);
export const planUsd = (planKey, billing) => {
  if (planKey === "ai_topup") return AI_TOPUP.usd;
  const p = PERSONAL_PLANS[planKey] || DEPARTMENT_PLANS[planKey];
  if (!p) return null;
  return billing === "annual" ? p.annualUsd : p.monthlyUsd;
};

export async function startPaystack({ email, minor, currency, reference }) {
  const callback = `${(process.env.APP_URL || "").replace(/\/$/, "")}/subscription/return?reference=${encodeURIComponent(reference)}`;
  const r = await fetch("https://api.paystack.co/transaction/initialize", {
    method: "POST",
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}`, "Content-Type": "application/json" },
    body: JSON.stringify({ email, amount: minor, currency, reference, callback_url: callback }),
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.status) throw new Error(data.message || "The card payment could not be started.");
  return data.data.authorization_url;
}

export function validSignature(rawBody, header) {
  const secret = process.env.PAYSTACK_SECRET_KEY;
  if (!secret || !header) return false;
  const mine = crypto.createHmac("sha512", secret).update(rawBody).digest("hex");
  const a = Buffer.from(mine);
  const b = Buffer.from(String(header));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

// Marks a payment paid and adds the days, once. Safe to call again for the same reference.
export async function completePayment(reference, paidMinor = null) {
  await ensurePaymentTables();
  const cur = (await pool.query("SELECT * FROM subscription_payments WHERE reference = $1", [reference])).rows[0];
  if (!cur) return { ok: false, reason: "unknown" };
  if (cur.status === "paid") return { ok: true, already: true };
  if (paidMinor !== null && Number(paidMinor) < Number(cur.amount_minor)) return { ok: false, reason: "amount" };
  const upd = await pool.query(
    "UPDATE subscription_payments SET status = 'paid', paid_at = now() WHERE reference = $1 AND status = 'pending' RETURNING *",
    [reference]
  );
  if (!upd.rows[0]) return { ok: true, already: true }; // another request got there first
  if (cur.plan_key === "ai_topup") {
    // Bought AI conversions: they do not expire. One row per payment, so a repeated message adds nothing.
    await ensureAiTables();
    await pool.query(
      "INSERT INTO ai_topups (staff_id, institution_id, conversions, remaining, payment_ref) VALUES ($1,$2,$3,$3,$4) ON CONFLICT (payment_ref) DO NOTHING",
      [cur.holder_id, cur.institution_id, AI_TOPUP.conversions, cur.reference]
    );
    return { ok: true };
  }
  const dept = DEPARTMENT_PLANS[cur.plan_key];
  if (dept && cur.department_id) {
    // A department plan: covers every lecturer in that department (Ossevia, meetings and Kraist PDF Editor).
    await addPaid({
      scope: "department",
      departmentId: cur.department_id,
      institutionId: cur.institution_id,
      planKey: cur.plan_key,
      features: SUITE,
      days: planDays(cur.billing),
      billing: cur.billing,
      source: "paid",
    });
    return { ok: true };
  }
  const plan = PERSONAL_PLANS[cur.plan_key];
  await addPaid({
    scope: "person",
    holderKind: cur.holder_kind,
    holderId: cur.holder_id,
    institutionId: cur.institution_id,
    planKey: cur.plan_key,
    features: plan ? plan.features : [],
    days: planDays(cur.billing),
    billing: cur.billing,
    source: "paid",
  });
  return { ok: true };
}

// Starts a payment for any plan (used for department plans). Answers { status, body } for the route to send.
export async function beginCheckout({ holderKind, holderId, institutionId, planKey, billing, departmentId, email }) {
  const usd = planUsd(planKey, billing);
  if (!usd) return { status: 400, body: { error: "That plan is not available." } };
  const g = gateway();
  if (!g.configured && !g.testMode) return { status: 503, body: { error: "Card payment is not set up yet. Please try again later." } };
  const minor = amountMinor(usd, g.currency);
  if (minor === null && g.configured) return { status: 503, body: { error: "Card payment is not fully set up yet (exchange rate missing)." } };
  await ensurePaymentTables();
  const reference = `vsp_${crypto.randomUUID().replace(/-/g, "")}`;
  await pool.query(
    `INSERT INTO subscription_payments (holder_kind, holder_id, institution_id, department_id, plan_key, billing, usd_amount, amount_minor, currency, reference)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10)`,
    [holderKind, holderId, institutionId, departmentId || null, planKey, billing, usd, minor ?? Math.round(usd * 100), g.currency, reference]
  );
  if (g.configured) {
    if (!email) return { status: 400, body: { error: "Your account has no email address, which the card page needs. Please add one first." } };
    try {
      const url = await startPaystack({ email, minor, currency: g.currency, reference });
      return { status: 200, body: { url, reference } };
    } catch (err) {
      return { status: 502, body: { error: err.message } };
    }
  }
  return { status: 200, body: { testMode: true, reference } };
}

// Asks Paystack whether a payment went through (used when the person returns, in case the webhook is late).
export async function verifyWithPaystack(reference) {
  const r = await fetch(`https://api.paystack.co/transaction/verify/${encodeURIComponent(reference)}`, {
    headers: { Authorization: `Bearer ${process.env.PAYSTACK_SECRET_KEY}` },
  });
  const data = await r.json().catch(() => ({}));
  if (!r.ok || !data.status) return { paid: false };
  return { paid: data.data?.status === "success", minor: data.data?.amount ?? null };
}