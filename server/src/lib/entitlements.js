// Database side of personal and department entitlements (2026-11-01). Rules live in
// entitlementLogic.js. Test mode: nothing here takes money; payments (stage 2) call addPaid().
import { pool } from "../db/pool.js";
import { resolveAccess, addPaidDays } from "./entitlementLogic.js";
import { SUITE_BY_PLAN, FEATURES } from "./pricing.js";
import { ensureUsageTables } from "./usage.js";

let ready = null;
export function ensureEntitlementTables() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS entitlements (
        id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        scope            TEXT NOT NULL CHECK (scope IN ('person','department')),
        holder_kind      TEXT CHECK (holder_kind IN ('staff','student')),
        holder_id        UUID,
        department_id    UUID,
        institution_id   UUID,
        plan_key         TEXT NOT NULL,
        features         TEXT[] NOT NULL DEFAULT '{}',
        source           TEXT NOT NULL DEFAULT 'paid' CHECK (source IN ('paid','trial','granted')),
        remaining_sec    BIGINT NOT NULL DEFAULT 0,
        clock_started_at TIMESTAMPTZ,
        billing          TEXT,
        auto_renew       BOOLEAN NOT NULL DEFAULT false,
        ai_topup         INTEGER NOT NULL DEFAULT 0,
        created_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at       TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS entitlements_holder_idx ON entitlements (holder_kind, holder_id)");
      await pool.query("CREATE INDEX IF NOT EXISTS entitlements_dept_idx ON entitlements (department_id)");
      // Set by the platform admin when a Department-size institution has paid for the Suite as an add-on.
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS suite_addon BOOLEAN NOT NULL DEFAULT false");
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

const toLogic = (r) => ({
  id: r.id,
  scope: r.scope,
  planKey: r.plan_key,
  source: r.source,
  features: r.features || [],
  remainingSec: Number(r.remaining_sec) || 0,
  clockStartedAt: r.clock_started_at,
});

// What an institution's own plan switches on. Exempt institutions get everything.
async function institutionFeatures(institutionId) {
  await ensureUsageTables();
  const r = (await pool.query("SELECT plan, is_exempt, billing_status, suite_addon FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!r) return [];
  if (r.is_exempt) return FEATURES.slice();
  const row = r.plan ? SUITE_BY_PLAN[r.plan] : null;
  const covered = (row && row.suiteIncluded) || (r.suite_addon && r.plan);
  return covered && r.billing_status !== "locked" ? FEATURES.slice() : [];
}

// Is `feature` available to this person right now, and through what? Saves updated clocks.
// who: { kind: 'staff'|'student', id, institutionId, departmentId? }
export async function accessFor(who, feature, now = Date.now()) {
  await ensureEntitlementTables();
  const layers = { institution: await institutionFeatures(who.institutionId), department: [] };
  if (who.kind === "staff" && who.departmentId) {
    const d = await pool.query(
      `SELECT * FROM entitlements WHERE scope = 'department' AND department_id = $1`,
      [who.departmentId]
    );
    const live = d.rows.map(toLogic).map((e) => resolveAccess(feature, { institution: layers.institution, department: [] }, [e], now));
    // A department plan covers its lecturers while its own days are running.
    if (live.some((x) => x.settled.some((s) => s.active))) layers.department = [feature];
    await saveSettled(d.rows, live);
  }
  const p = await pool.query(
    `SELECT * FROM entitlements WHERE scope = 'person' AND holder_kind = $1 AND holder_id = $2`,
    [who.kind, who.id]
  );
  const result = resolveAccess(feature, layers, p.rows.map(toLogic), now);
  await saveSettled(p.rows, [result]);
  return { allowed: result.allowed, via: result.via, result };
}

async function saveSettled(rows, results) {
  for (const res of results) {
    for (const s of res.settled) {
      if (!s.changed) continue;
      await pool.query(
        "UPDATE entitlements SET remaining_sec = $2, clock_started_at = $3, updated_at = now() WHERE id = $1",
        [s.id, s.remainingSec, s.clockStartedAt ? new Date(s.clockStartedAt) : null]
      );
    }
  }
}

// Adds paid days (called by the payment webhook later, or by the platform admin).
export async function addPaid({ scope, holderKind, holderId, departmentId, institutionId, planKey, features, days, billing, source = "paid" }) {
  await ensureEntitlementTables();
  const where = scope === "department" ? ["scope = 'department'", "department_id = $1"] : ["scope = 'person'", "holder_kind = $1", "holder_id = $2"];
  const params = scope === "department" ? [departmentId] : [holderKind, holderId];
  const cur = (await pool.query(`SELECT * FROM entitlements WHERE ${where.join(" AND ")} AND plan_key = $${params.length + 1} AND source = $${params.length + 2} LIMIT 1`, [...params, planKey, source])).rows[0];
  if (cur) {
    const next = addPaidDays(toLogic(cur), days);
    await pool.query("UPDATE entitlements SET remaining_sec = $2, features = $3, billing = COALESCE($4, billing), updated_at = now() WHERE id = $1", [cur.id, next.remainingSec, features, billing || null]);
    return cur.id;
  }
  const ins = await pool.query(
    `INSERT INTO entitlements (scope, holder_kind, holder_id, department_id, institution_id, plan_key, features, source, remaining_sec, billing)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id`,
    [scope, holderKind || null, holderId || null, departmentId || null, institutionId || null, planKey, features, source, Math.round(days * 86_400), billing || null]
  );
  return ins.rows[0].id;
}