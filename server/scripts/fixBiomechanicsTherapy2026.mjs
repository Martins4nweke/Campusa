// Separate Clinical Biomechanics (PST 303) from Exercise Therapy I (PST 320) for 2026/2027 First semester (David Umahi Federal University of Health Sciences).
//   PST 303 -> title "Clinical Biomechanics"
//   PST 320 -> title "Exercise Therapy I – Foundations of Therapeutic Exercise" (stays a Second-semester course)
// Only the 2026/2027 records change; 2025/2026 is left as it was. Default is a report only; add --apply to make the change.
//   node scripts/fixBiomechanicsTherapy2026.mjs            report
//   node scripts/fixBiomechanicsTherapy2026.mjs --apply    change them
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const WANT = [
  { code: "PST 303", title: "Clinical Biomechanics", term: "First" },
  { code: "PST 320", title: "Exercise Therapy I – Foundations of Therapeutic Exercise", term: "Second" },
];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [inst[0].id])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session, found ${sess.length}.`);
  const todo = [];
  for (const w of WANT) {
    const hit = (await pool.query("SELECT id, code, title, term FROM courses WHERE institution_id = $1 AND academic_session_id = $2 AND archived_at IS NULL AND regexp_replace(upper(code), '^[A-Z]{3,}-', '') = $3", [inst[0].id, sess[0].id, w.code])).rows;
    if (hit.length !== 1) { console.log(w.code.padEnd(10), hit.length ? `DUPLICATE (${hit.length})` : "MISSING in 2026/2027 (run the Copy first)"); continue; }
    const c = hit[0];
    const same = c.title === w.title && String(c.term).toLowerCase() === w.term.toLowerCase();
    console.log(w.code.padEnd(10), same ? "already right" : "WILL CHANGE", `\n   now : "${c.title}" · ${c.term}\n   to  : "${w.title}" · ${w.term}`);
    if (!same) todo.push({ id: c.id, ...w });
  }
  if (!todo.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log(`\n${todo.length} course(s) would change. Run again with --apply to make the change.`);
  else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      for (const x of todo) await c.query("UPDATE courses SET title = $2, term = $3 WHERE id = $1", [x.id, x.title, x.term]);
      await c.query("COMMIT");
      console.log(`\nChanged ${todo.length} course(s).`);
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
