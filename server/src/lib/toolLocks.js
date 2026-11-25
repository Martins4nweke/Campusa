// Tool access (2026-11-23; staff / students and pilot added 2026-11-25). Every tool is open to all Varsitor users unless
// the platform admin closes it. Closing is per audience: staff, students, or both. Named people in a pilot keep access to
// a closed tool. Stored in platform_settings 'tool_locks' as { msiri: true } (the old form: closed for both) or
// { msiri: { staff: true, students: false } }. The pilot list is the table tool_pilot.
import { pool } from "../db/pool.js";
import { coverFor, planEnforcing, PLAN_GATED } from "./toolPlans.js";

export const TOOL_KEYS = { msiri: "Msiri (trial randomisation)", review: "Jesse (review workspace)", planner: "Study planner", manuscript: "Manuscript checker and journal finder", thesis: "Thesis checker", sam: "Sam (reference checker)", timetable: "Course outlines and timetable", kraist: "Kraist PDF Editor", ossevia: "Ossevia" };
const AUDIENCES = ["staff", "students"];
let cache = { at: 0, v: {} };

async function readRaw() {
  if (Date.now() - cache.at < 30000) return cache.v;
  await pool.query("CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())");
  const v = (await pool.query("SELECT value FROM platform_settings WHERE key = 'tool_locks'")).rows[0]?.value || {};
  cache = { at: Date.now(), v };
  return v;
}
async function writeRaw(v) {
  await pool.query("INSERT INTO platform_settings (key, value, updated_at) VALUES ('tool_locks', $1, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()", [JSON.stringify(v)]);
  cache = { at: Date.now(), v };
  return v;
}
// { key: { staff: bool, students: bool } } for every tool; true = closed.
export const normalise = (raw) =>
  Object.fromEntries(Object.keys(TOOL_KEYS).map((k) => {
    const x = raw?.[k];
    return [k, x === true ? { staff: true, students: true } : x && typeof x === "object" ? { staff: !!x.staff, students: !!x.students } : { staff: false, students: false }];
  }));
export async function toolAccess() {
  return normalise(await readRaw());
}
// The old shape (key -> closed for everyone), kept for anything that still reads it.
export async function toolLocks() {
  const a = await toolAccess();
  return Object.fromEntries(Object.entries(a).map(([k, v]) => [k, v.staff && v.students]));
}
const need = (key) => {
  if (!TOOL_KEYS[key]) throw Object.assign(new Error("Unknown tool."), { status: 404 });
};
// patch: { staff?: bool, students?: bool } (true = closed)
export async function setToolAccess(key, patch) {
  need(key);
  const all = await toolAccess();
  const next = { ...all[key] };
  for (const a of AUDIENCES) if (typeof patch?.[a] === "boolean") next[a] = patch[a];
  return writeRaw({ ...all, [key]: next });
}
export const setToolLock = (key, off) => setToolAccess(key, { staff: !!off, students: !!off }); // old switch: both audiences
// closes or opens every tool for one audience: "staff", "students" or "both"
export async function setAllAccess(audience, closed) {
  if (!["staff", "students", "both"].includes(audience)) throw Object.assign(new Error("Choose staff, students or both."), { status: 400 });
  const all = await toolAccess();
  for (const k of Object.keys(all)) for (const a of AUDIENCES) if (audience === "both" || audience === a) all[k][a] = !!closed;
  return writeRaw(all);
}

// ---------------- pilot: named people who keep access to a closed tool. tool_key '*' = every closed tool.
let pilotReady;
export function ensureToolPilot() {
  pilotReady ||= pool
    .query(`CREATE TABLE IF NOT EXISTS tool_pilot (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      person_kind TEXT NOT NULL CHECK (person_kind IN ('staff','student')),
      person_id UUID NOT NULL,
      institution_id UUID,
      tool_key TEXT NOT NULL,
      label TEXT,
      added_by UUID,
      added_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (person_kind, person_id, tool_key)
    )`)
    .catch((e) => ((pilotReady = null), Promise.reject(e)));
  return pilotReady;
}
export async function pilotToolsFor(kind, personId) {
  await ensureToolPilot();
  return (await pool.query("SELECT tool_key FROM tool_pilot WHERE person_kind = $1 AND person_id = $2", [kind, personId])).rows.map((r) => r.tool_key);
}
const allowedByPilot = (keys, tool) => keys.includes("*") || keys.includes(tool);

// What one signed-in person sees: for every tool whether it is closed for them, and whether they are in through the pilot.
// who: { kind: "staff" | "student", id, institutionId?, isPlatformAdmin? }
// noPlan = tools this university's plan does not cover (only once TOOL_PLAN_ENFORCE=yes); wouldNoPlan = the same, always.
export async function myTools(who) {
  const a = await toolAccess();
  const aud = who.kind === "staff" ? "staff" : "students";
  const keys = who.isPlatformAdmin ? ["*"] : await pilotToolsFor(who.kind, who.id);
  const closed = {}, pilot = {}, locks = {};
  for (const k of Object.keys(TOOL_KEYS)) {
    const c = a[k][aud];
    closed[k] = c;
    pilot[k] = c && allowedByPilot(keys, k);
    locks[k] = c && !pilot[k]; // what the page greys out
  }
  const cover = await coverFor(who.institutionId);
  const noPlan = {}, wouldNoPlan = {};
  for (const k of Object.keys(TOOL_KEYS)) {
    const missing = PLAN_GATED.includes(k) && !who.isPlatformAdmin && !cover.covers(k) && !allowedByPilot(keys, k);
    wouldNoPlan[k] = missing;
    noPlan[k] = missing && planEnforcing();
  }
  return { locks, closed, pilot, noPlan, wouldNoPlan, planEnforcing: planEnforcing() };
}
export async function toolIsOpenFor(key, who) {
  const a = await toolAccess();
  if (!a[key]?.[who.kind === "staff" ? "staff" : "students"]) return true;
  if (who.isPlatformAdmin) return true;
  return allowedByPilot(await pilotToolsFor(who.kind, who.id), key);
}

// Express middleware: 403 when the tool is closed for this person (staff or student) and they are not in the pilot, or (once
// TOOL_PLAN_ENFORCE=yes) when their university's plan does not cover it. A pilot member and the platform admin are not held up by the plan.
export const requireTool = (key) => async (req, res, next) => {
  try {
    const who = req.staff ? { kind: "staff", id: req.staff.staffId, institutionId: req.staff.institutionId, isPlatformAdmin: !!req.staff.isPlatformAdmin } : req.student ? { kind: "student", id: req.student.studentId, institutionId: req.student.institutionId } : null;
    if (!who) return next();
    if (!(await toolIsOpenFor(key, who))) return res.status(403).json({ error: `${TOOL_KEYS[key]} isn't open yet. It is being tried with a few people first.`, toolLocked: key });
    if (planEnforcing() && PLAN_GATED.includes(key) && !who.isPlatformAdmin && !(await coverFor(who.institutionId)).covers(key) && !allowedByPilot(await pilotToolsFor(who.kind, who.id), key)) {
      return res.status(403).json({ error: `${TOOL_KEYS[key]} is not on your university's plan. Ask your administrator.`, toolNoPlan: key });
    }
    return next();
  } catch (e) {
    next(e);
  }
};

export async function listPilot() {
  await ensureToolPilot();
  return (await pool.query(`SELECT p.id, p.person_kind, p.person_id, p.tool_key, p.label, p.added_at, i.name AS institution FROM tool_pilot p LEFT JOIN institutions i ON i.id = p.institution_id ORDER BY p.added_at DESC`)).rows;
}
// identifier: an email (staff or student) or a matric number (student). personId picks one when several people match.
export async function addPilot({ kind, identifier, personId, tools, addedBy }) {
  await ensureToolPilot();
  if (!["staff", "student"].includes(kind)) throw Object.assign(new Error("Choose staff or student."), { status: 400 });
  const keys = [...new Set((Array.isArray(tools) && tools.length ? tools : ["*"]).map(String))];
  for (const k of keys) if (k !== "*" && !TOOL_KEYS[k]) throw Object.assign(new Error(`Unknown tool: ${k}.`), { status: 400 });
  const id = String(identifier || "").trim();
  let rows;
  if (personId) rows = (await pool.query(kind === "staff" ? "SELECT s.id, s.institution_id, s.full_name AS name, s.email AS label, i.name AS institution FROM staff s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1" : "SELECT s.id, s.institution_id, s.full_name AS name, COALESCE(s.matric_number, s.email) AS label, i.name AS institution FROM students s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1", [personId])).rows;
  else {
    if (!id) throw Object.assign(new Error("Enter an email address" + (kind === "student" ? " or a matric number." : ".")), { status: 400 });
    rows = (await pool.query(kind === "staff" ? "SELECT s.id, s.institution_id, s.full_name AS name, s.email AS label, i.name AS institution FROM staff s JOIN institutions i ON i.id = s.institution_id WHERE lower(s.email) = lower($1)" : "SELECT s.id, s.institution_id, s.full_name AS name, COALESCE(s.matric_number, s.email) AS label, i.name AS institution FROM students s JOIN institutions i ON i.id = s.institution_id WHERE lower(s.matric_number) = lower($1) OR lower(s.email) = lower($1) LIMIT 10", [id])).rows;
  }
  if (!rows.length) throw Object.assign(new Error(`No ${kind} was found for "${id}".`), { status: 404 });
  if (rows.length > 1) throw Object.assign(new Error("More than one person matches. Choose one."), { status: 409, matches: rows.map((r) => ({ id: r.id, name: r.name, label: r.label, institution: r.institution })) });
  const p = rows[0];
  for (const k of keys) await pool.query("INSERT INTO tool_pilot (person_kind, person_id, institution_id, tool_key, label, added_by) VALUES ($1,$2,$3,$4,$5,$6) ON CONFLICT (person_kind, person_id, tool_key) DO NOTHING", [kind, p.id, p.institution_id, k, `${p.name} (${p.label})`, addedBy || null]);
  return { name: p.name, institution: p.institution };
}
export async function removePilot(id) {
  await ensureToolPilot();
  if (!/^[0-9a-f-]{36}$/i.test(String(id))) throw Object.assign(new Error("Not found."), { status: 404 });
  await pool.query("DELETE FROM tool_pilot WHERE id = $1", [id]);
}
