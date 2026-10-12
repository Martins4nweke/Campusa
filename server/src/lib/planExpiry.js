// Plan end dates and automatic locking (2026-10-12).
//
//  - A plan has an end date (plan_ends_at). Seven days after it passes with no
//    renewal, the institution is locked, exactly as if the platform admin had set
//    "Locked" by hand: nobody can log in or join, nothing is deleted, and access
//    returns the moment the plan is renewed (or the admin sets Active).
//  - An institution with no plan at all gets 14 days (counted from plan_grace_from,
//    which is the day this was installed or the day the plan was removed) to be given one.
//  - Exempt institutions and any institution that holds a platform admin are never touched.
//  - Only an institution that is currently "active" is auto-locked, so a manual lock is never overridden.
import { pool } from "../db/pool.js";
import { forgetBillingCache } from "./auth.js";
import { ensureUsageTables } from "./usage.js";

export const GRACE_AFTER_EXPIRY_DAYS = 7;
export const GRACE_NO_PLAN_DAYS = 14;
export const WARN_DAYS = 7;
const DAY = 86_400_000;

const ts = (v) => (v ? new Date(v).getTime() : null);

// Where an institution stands. state: exempt | ok | expiring | grace | expired | no_end | no_plan | no_plan_expired
export function planState(row, now = Date.now()) {
  if (row.is_exempt) return { state: "exempt", daysLeft: null, lockInDays: null };
  if (row.plan) {
    const ends = ts(row.plan_ends_at);
    if (!ends) return { state: "no_end", daysLeft: null, lockInDays: null };
    const daysLeft = Math.ceil((ends - now) / DAY);
    if (daysLeft > WARN_DAYS) return { state: "ok", daysLeft, lockInDays: null };
    if (daysLeft >= 0) return { state: "expiring", daysLeft, lockInDays: daysLeft + GRACE_AFTER_EXPIRY_DAYS };
    const lockInDays = Math.ceil((ends + GRACE_AFTER_EXPIRY_DAYS * DAY - now) / DAY);
    return { state: lockInDays > 0 ? "grace" : "expired", daysLeft, lockInDays: Math.max(0, lockInDays) };
  }
  const from = ts(row.plan_grace_from) || now;
  const lockInDays = Math.ceil((from + GRACE_NO_PLAN_DAYS * DAY - now) / DAY);
  return { state: lockInDays > 0 ? "no_plan" : "no_plan_expired", daysLeft: null, lockInDays: Math.max(0, lockInDays) };
}

// Adds one billing period (a month or a year) to a date.
export function addPeriod(from, billing) {
  const d = new Date(from);
  if (billing === "annual") d.setUTCFullYear(d.getUTCFullYear() + 1);
  else d.setUTCMonth(d.getUTCMonth() + 1);
  return d;
}

let busy = false;
export async function sweepPlanExpiry() {
  if (busy) return;
  busy = true;
  try {
    await ensureUsageTables();
    // A plan chosen before end dates existed gets one now, counted from today.
    await pool.query(
      `UPDATE institutions
          SET plan_started_at = now(),
              plan_ends_at = CASE WHEN plan_billing = 'annual' THEN now() + interval '1 year' ELSE now() + interval '1 month' END
        WHERE plan IS NOT NULL AND plan_ends_at IS NULL AND is_exempt = false`
    );
    const r = await pool.query(
      `SELECT i.id, i.plan, i.plan_ends_at, i.plan_grace_from, i.is_exempt
         FROM institutions i
        WHERE i.is_exempt = false AND i.billing_status = 'active'
          AND NOT EXISTS (SELECT 1 FROM staff s WHERE s.institution_id = i.id AND s.is_platform_admin)`
    );
    for (const row of r.rows) {
      const st = planState(row);
      if (st.state !== "expired" && st.state !== "no_plan_expired") continue;
      const note =
        st.state === "expired"
          ? `Auto-locked: plan ended ${new Date(row.plan_ends_at).toISOString().slice(0, 10)} and was not renewed`
          : "Auto-locked: no plan was chosen";
      await pool.query(
        `UPDATE institutions SET billing_status = 'locked', billing_note = $2, billing_updated_at = now()
          WHERE id = $1 AND billing_status = 'active'`,
        [row.id, note]
      );
      forgetBillingCache(row.id);
      console.log(`[plan-expiry] locked institution ${row.id}: ${note}`);
    }
  } catch (err) {
    console.error("[plan-expiry] sweep failed:", err.message);
  } finally {
    busy = false;
  }
}

export function startPlanExpiryJob() {
  setTimeout(() => sweepPlanExpiry().catch(() => {}), 120_000);
  setInterval(() => sweepPlanExpiry().catch(() => {}), 60 * 60_000);
}
