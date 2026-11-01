// AI note conversions: who may run one now, and counting (2026-11-01, stage 5).
// Only the new "Make 3D-ready" conversions are counted here; the existing AI marking and question
// generation keep their own limits (plans.js). Staff only; students never use AI.
//
// A lecturer's conversion is paid, in this order, by:
//   institution  - the institution's shared monthly pool (SUITE_BY_PLAN[plan].aiPool), and at most
//                  AI_LECTURER_CAP per lecturer; an exempt institution has no pool limit, only AI_EXEMPT_CAP
//   department   - the department plan's shared monthly pool (DEPARTMENT_PLANS[..].aiPool)
//   personal     - the lecturer's own plan (10 a month paid, 3 on the free trial)
//   topup        - bought conversions (10 for $4); they do not expire
// The pool that applies is the one that currently covers the lecturer (see entitlements.js).
// Months are calendar months in UTC. A failed conversion should be given back with refundConversion().
import { pool } from "../db/pool.js";
import { accessFor } from "./entitlements.js";
import { ensureUsageTables } from "./usage.js";
import { SUITE_BY_PLAN, DEPARTMENT_PLANS, PERSONAL_PLANS, AI_LECTURER_CAP, AI_EXEMPT_CAP, TRIAL_AI_PER_MONTH } from "./pricing.js";

let ready = null;
export function ensureAiTables() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS ai_conversions (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        staff_id       UUID NOT NULL,
        institution_id UUID,
        department_id  UUID,
        source         TEXT NOT NULL CHECK (source IN ('institution','department','personal','topup')),
        topup_id       UUID,
        ref            TEXT,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS ai_conversions_staff_idx ON ai_conversions (staff_id, created_at)");
      await pool.query("CREATE INDEX IF NOT EXISTS ai_conversions_inst_idx ON ai_conversions (institution_id, source, created_at)");
      await pool.query(`CREATE TABLE IF NOT EXISTS ai_topups (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        staff_id       UUID NOT NULL,
        institution_id UUID,
        conversions    INTEGER NOT NULL,
        remaining      INTEGER NOT NULL,
        payment_ref    TEXT UNIQUE,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS ai_topups_staff_idx ON ai_topups (staff_id)");
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const monthStart = () => {
  const n = new Date();
  return new Date(Date.UTC(n.getUTCFullYear(), n.getUTCMonth(), 1));
};
const num = (r) => Number(r.rows[0]?.n) || 0;

// q = pool, or a client inside a transaction. who = { kind: "staff", id, institutionId, departmentId }
export async function aiStatus(who, q = pool, now = Date.now()) {
  await ensureAiTables();
  await ensureUsageTables();
  const ms = monthStart();
  const acc = await accessFor(who, "medvr", now);
  const topupLeft = num(await q.query("SELECT COALESCE(SUM(remaining),0) AS n FROM ai_topups WHERE staff_id = $1", [who.id]));
  const out = { via: acc.via, source: null, limit: 0, used: 0, left: 0, lecturerCap: null, lecturerUsed: 0, topupLeft, total: 0 };

  if (acc.via === "institution") {
    const inst = (await q.query("SELECT plan, is_exempt FROM institutions WHERE id = $1", [who.institutionId])).rows[0];
    const exempt = !!inst?.is_exempt;
    const limit = exempt ? null : SUITE_BY_PLAN[inst?.plan]?.aiPool ?? 0;
    const used = num(await q.query("SELECT count(*) AS n FROM ai_conversions WHERE institution_id = $1 AND source = 'institution' AND created_at >= $2", [who.institutionId, ms]));
    const mine = num(await q.query("SELECT count(*) AS n FROM ai_conversions WHERE staff_id = $1 AND source = 'institution' AND created_at >= $2", [who.id, ms]));
    const cap = exempt ? AI_EXEMPT_CAP : AI_LECTURER_CAP;
    out.source = "institution";
    out.limit = limit;
    out.used = used;
    out.lecturerCap = cap;
    out.lecturerUsed = mine;
    out.left = Math.max(0, Math.min(limit === null ? Infinity : limit - used, cap - mine));
  } else if (acc.via === "department") {
    const rows = (await q.query("SELECT plan_key FROM entitlements WHERE scope = 'department' AND department_id = $1 AND (remaining_sec > 0 OR clock_started_at IS NOT NULL)", [who.departmentId])).rows;
    const limit = Math.max(0, ...rows.map((r) => DEPARTMENT_PLANS[r.plan_key]?.aiPool || 0));
    const used = num(await q.query("SELECT count(*) AS n FROM ai_conversions WHERE department_id = $1 AND source = 'department' AND created_at >= $2", [who.departmentId, ms]));
    out.source = "department";
    out.limit = limit;
    out.used = used;
    out.left = Math.max(0, limit - used);
  } else if (acc.via === "personal") {
    const active = (acc.result.settled || []).find((s) => s.active);
    const limit = active?.source === "trial" ? TRIAL_AI_PER_MONTH : PERSONAL_PLANS.lecturer.aiPerMonth;
    const used = num(await q.query("SELECT count(*) AS n FROM ai_conversions WHERE staff_id = $1 AND source = 'personal' AND created_at >= $2", [who.id, ms]));
    out.source = "personal";
    out.limit = limit;
    out.used = used;
    out.left = Math.max(0, limit - used);
  }
  out.total = (Number.isFinite(out.left) ? out.left : 1e9) + topupLeft;
  return out;
}

// Takes one conversion if allowed. { ok:true, id, source } or { ok:false, reason, status }. Call refundConversion(id) if the AI call fails.
export async function spendConversion(who, ref = null) {
  await ensureAiTables();
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(hashtext($1))", [`ai:${who.institutionId || who.id}`]);
    const st = await aiStatus(who, client);
    let source = null;
    let topupId = null;
    if (st.source && st.left > 0) source = st.source;
    else if (st.topupLeft > 0) {
      const t = (await client.query("SELECT id FROM ai_topups WHERE staff_id = $1 AND remaining > 0 ORDER BY created_at LIMIT 1 FOR UPDATE", [who.id])).rows[0];
      if (t) {
        await client.query("UPDATE ai_topups SET remaining = remaining - 1 WHERE id = $1", [t.id]);
        source = "topup";
        topupId = t.id;
      }
    }
    if (!source) {
      await client.query("ROLLBACK");
      const reason = !st.source
        ? "Your plan does not include AI conversions. Subscribe, or buy a top-up."
        : st.lecturerCap !== null && st.lecturerUsed >= st.lecturerCap
          ? `You have used your ${st.lecturerCap} conversions for this month. You can buy a top-up.`
          : "This month's conversions are used up. You can buy a top-up.";
      return { ok: false, status: 402, reason };
    }
    const ins = await client.query(
      "INSERT INTO ai_conversions (staff_id, institution_id, department_id, source, topup_id, ref) VALUES ($1,$2,$3,$4,$5,$6) RETURNING id",
      [who.id, who.institutionId || null, who.departmentId || null, source, topupId, ref]
    );
    await client.query("COMMIT");
    return { ok: true, id: ins.rows[0].id, source };
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}

// Gives a conversion back (the AI call failed), including to the top-up it came from.
export async function refundConversion(id) {
  await ensureAiTables();
  const r = await pool.query("DELETE FROM ai_conversions WHERE id = $1 RETURNING topup_id", [id]);
  if (r.rows[0]?.topup_id) await pool.query("UPDATE ai_topups SET remaining = remaining + 1 WHERE id = $1", [r.rows[0].topup_id]);
  return r.rowCount > 0;
}