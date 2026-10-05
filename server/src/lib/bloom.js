// Bloom's taxonomy helpers shared by the question builder, the AI
// question generator and the course settings.
//
// A "mix" is the share (in percent) of MCQs the lecturer wants at each
// cognitive level, e.g. { remember: 30, understand: 30, apply: 25, analyse: 15 }.
// It is chosen per exam, because a mid-semester quiz and a final exam
// should not test the same level. A course may store a default mix that
// only pre-fills the exam panel; it never forces anything.
import { pool } from "../db/pool.js";

export const BLOOM_LEVELS = ["remember", "understand", "apply", "analyse", "evaluate", "create"];

export const BLOOM_GUIDE = {
  remember: "recall a fact, term or definition",
  understand: "explain an idea or interpret meaning in own words",
  apply: "use a concept or method in a new, concrete situation",
  analyse: "break material into parts, compare, find causes or relationships",
  evaluate: "judge, justify or critique using criteria",
  create: "combine ideas into a new plan, design or proposal",
};

export function cleanLevel(v) {
  const s = String(v || "").trim().toLowerCase();
  if (s === "analyze") return "analyse";
  return BLOOM_LEVELS.includes(s) ? s : null;
}

// Accepts an object of percentages; returns a clean object or null.
// Throws a 400-style error when the numbers are present but invalid.
export function parseMix(raw) {
  if (raw === undefined || raw === null || raw === "") return null;
  let obj = raw;
  if (typeof raw === "string") {
    try { obj = JSON.parse(raw); } catch { const e = new Error("The Bloom's mix is not valid."); e.status = 400; throw e; }
  }
  if (!obj || typeof obj !== "object") return null;
  const mix = {};
  let total = 0;
  for (const lvl of BLOOM_LEVELS) {
    const n = Number(obj[lvl] ?? 0);
    if (!Number.isFinite(n) || n < 0 || n > 100) { const e = new Error("Each Bloom's level must be between 0 and 100."); e.status = 400; throw e; }
    mix[lvl] = Math.round(n);
    total += mix[lvl];
  }
  if (total === 0) return null;
  if (total !== 100) { const e = new Error(`The Bloom's mix must add up to 100% (it adds up to ${total}%).`); e.status = 400; throw e; }
  return mix;
}

// Turns percentages into whole question counts that add up to `count`
// (largest-remainder method), returned as an ordered array of levels.
export function levelsForCount(mix, count) {
  if (!mix || count <= 0) return [];
  const raw = BLOOM_LEVELS.map((l) => ({ l, exact: (mix[l] / 100) * count }));
  const base = raw.map((r) => ({ ...r, n: Math.floor(r.exact), rem: r.exact - Math.floor(r.exact) }));
  let left = count - base.reduce((s, r) => s + r.n, 0);
  [...base].sort((a, b) => b.rem - a.rem).forEach((r) => { if (left > 0 && mix[r.l] > 0) { r.n += 1; left -= 1; } });
  return base.flatMap((r) => Array(r.n).fill(r.l));
}

// Both columns are created lazily as well as by schema.sql, so the feature
// works the moment the new server code is deployed, even before
// `npm run migrate` has been run.
let ensured = null;
export function ensureBloomColumns() {
  if (!ensured) {
    ensured = (async () => {
      await pool.query("ALTER TABLE questions ADD COLUMN IF NOT EXISTS bloom_level TEXT");
      await pool.query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS bloom_default JSONB");
    })().catch((err) => { ensured = null; throw err; });
  }
  return ensured;
}
