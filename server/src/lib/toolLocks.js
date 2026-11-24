// Tool switches (2026-11-23): every tool is open to all Varsitor users unless the platform admin turns it off
// (owner's rule). Stored in platform_settings 'tool_locks' as { msiri: true, ... } where true = turned off.
import { pool } from "../db/pool.js";

export const TOOL_KEYS = { msiri: "Msiri (trial randomisation)", review: "Jesse (review workspace)", planner: "Study planner", manuscript: "Manuscript checker and journal finder", thesis: "Thesis checker", timetable: "Course outlines and timetable", sam: "Sam (reference checker)", kraist: "Kraist PDF Editor", ossevia: "Ossevia" };
let cache = { at: 0, v: {} };

export async function toolLocks() {
  if (Date.now() - cache.at < 30000) return cache.v;
  await pool.query("CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())");
  const v = (await pool.query("SELECT value FROM platform_settings WHERE key = 'tool_locks'")).rows[0]?.value || {};
  cache = { at: Date.now(), v };
  return v;
}
export async function setToolLock(key, off) {
  if (!TOOL_KEYS[key]) throw Object.assign(new Error("Unknown tool."), { status: 404 });
  const v = { ...(await toolLocks()), [key]: !!off };
  await pool.query("INSERT INTO platform_settings (key, value, updated_at) VALUES ('tool_locks', $1, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()", [JSON.stringify(v)]);
  cache = { at: Date.now(), v };
  return v;
}
// Express middleware: 403 when the tool is turned off.
export const requireTool = (key) => async (req, res, next) => {
  try {
    if ((await toolLocks())[key]) return res.status(403).json({ error: `${TOOL_KEYS[key]} has been turned off by the platform admin.`, toolLocked: key });
    next();
  } catch (e) {
    next(e);
  }
};
