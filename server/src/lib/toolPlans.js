// Which tools a university's plan covers, plus the tools the platform admin has added to one university (2026-11-25).
// Two separate questions: is the tool released (toolLocks.js: the platform admin's switches and pilot), and is it on this
// university's plan (this file). SAFE BY DEFAULT: nothing is blocked for plan reasons until TOOL_PLAN_ENFORCE=yes is set on
// the server; until then the admin screen only shows who WOULD be blocked. Exempt universities get every tool.
// Ossevia, meetings and the Kraist PDF Editor keep their own Suite rules (pricing.js) and are not decided here.
import { pool } from "../db/pool.js";

// The tools a plan can include or an add-on can add.
export const PLAN_GATED = ["timetable", "thesis", "planner", "msiri", "review", "manuscript", "sam"];
const CORE = ["timetable", "thesis", "planner"]; // in every plan, including the three Department plans
const ALL_PLANS_ABOVE = ["academy", "campus", "university", "university_max", "enterprise"]; // every tool
export const toolsIncludedBy = (plan) => (!plan ? [] : ALL_PLANS_ABOVE.includes(plan) ? PLAN_GATED.slice() : CORE.slice());
export const planEnforcing = () => process.env.TOOL_PLAN_ENFORCE === "yes";

let ready;
export function ensureAddonTable() {
  ready ||= pool
    .query(`CREATE TABLE IF NOT EXISTS institution_tool_addons (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      tool_key TEXT NOT NULL,
      note TEXT,
      price_usd NUMERIC(10,2),
      ends_at DATE,
      granted_by UUID,
      granted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (institution_id, tool_key)
    )`)
    .catch((e) => ((ready = null), Promise.reject(e)));
  return ready;
}

let cache = new Map();
export const forgetCover = () => (cache = new Map());

// What one university has: { plan, exempt, covers(tool), noPlan }
export async function coverFor(institutionId) {
  if (!institutionId) return { plan: null, exempt: false, noPlan: true, covers: () => false, included: [], addons: [] };
  const hit = cache.get(institutionId);
  if (hit && Date.now() - hit.at < 30000) return hit.v;
  await ensureAddonTable();
  const inst = (await pool.query("SELECT plan, is_exempt FROM institutions WHERE id = $1", [institutionId])).rows[0];
  const adds = (await pool.query("SELECT tool_key FROM institution_tool_addons WHERE institution_id = $1 AND (ends_at IS NULL OR ends_at >= CURRENT_DATE)", [institutionId])).rows.map((r) => r.tool_key);
  const exempt = !!inst?.is_exempt;
  const included = toolsIncludedBy(inst?.plan);
  const set = new Set([...included, ...adds]);
  const v = { plan: inst?.plan || null, exempt, noPlan: !inst?.plan, included, addons: adds, covers: (tool) => exempt || !PLAN_GATED.includes(tool) || set.has(tool) };
  cache.set(institutionId, { at: Date.now(), v });
  return v;
}

// ---- platform admin: add-ons per university
export async function listAddons() {
  await ensureAddonTable();
  const insts = (await pool.query("SELECT id, name, short_name, plan, is_exempt FROM institutions ORDER BY name")).rows;
  const adds = (await pool.query("SELECT institution_id, tool_key, note, price_usd, to_char(ends_at, 'YYYY-MM-DD') AS ends_at, granted_at FROM institution_tool_addons ORDER BY granted_at")).rows;
  return insts.map((i) => ({
    id: i.id,
    name: i.name,
    shortName: i.short_name,
    plan: i.plan,
    exempt: !!i.is_exempt,
    included: i.is_exempt ? PLAN_GATED.slice() : toolsIncludedBy(i.plan),
    addons: adds.filter((a) => a.institution_id === i.id).map((a) => ({ tool: a.tool_key, note: a.note, priceUsd: a.price_usd === null ? null : Number(a.price_usd), endsAt: a.ends_at || null, grantedAt: a.granted_at })),
  }));
}
export async function setAddon(institutionId, tool, { note, priceUsd, endsAt }, by) {
  await ensureAddonTable();
  if (!PLAN_GATED.includes(tool)) throw Object.assign(new Error("That tool is not part of the plans."), { status: 400 });
  if (!/^[0-9a-f-]{36}$/i.test(String(institutionId))) throw Object.assign(new Error("University not found."), { status: 404 });
  if (!(await pool.query("SELECT 1 FROM institutions WHERE id = $1", [institutionId])).rowCount) throw Object.assign(new Error("University not found."), { status: 404 });
  const price = priceUsd === null || priceUsd === undefined || priceUsd === "" ? null : Number(priceUsd);
  if (price !== null && (!Number.isFinite(price) || price < 0)) throw Object.assign(new Error("The price must be a number, or left empty."), { status: 400 });
  const ends = endsAt ? String(endsAt).slice(0, 10) : null;
  if (ends && !/^\d{4}-\d{2}-\d{2}$/.test(ends)) throw Object.assign(new Error("Enter the end date as year-month-day, or leave it empty."), { status: 400 });
  await pool.query(
    `INSERT INTO institution_tool_addons (institution_id, tool_key, note, price_usd, ends_at, granted_by) VALUES ($1,$2,$3,$4,$5,$6)
     ON CONFLICT (institution_id, tool_key) DO UPDATE SET note = EXCLUDED.note, price_usd = EXCLUDED.price_usd, ends_at = EXCLUDED.ends_at, granted_by = EXCLUDED.granted_by`,
    [institutionId, tool, String(note || "").slice(0, 300) || null, price, ends, by || null],
  );
  forgetCover();
}
export async function removeAddon(institutionId, tool) {
  await ensureAddonTable();
  if (!/^[0-9a-f-]{36}$/i.test(String(institutionId))) throw Object.assign(new Error("University not found."), { status: 404 });
  await pool.query("DELETE FROM institution_tool_addons WHERE institution_id = $1 AND tool_key = $2", [institutionId, tool]);
  forgetCover();
}
