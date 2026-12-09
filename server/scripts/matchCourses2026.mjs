// Reconcile Varsitor's course records with the 2026/27 first-semester allocation (David Umahi Federal University of Health Sciences).
// Default is a report only. Add --apply to set the credit units that differ (nothing else is changed), in one transaction.
//   node scripts/matchCourses2026.mjs            report
//   node scripts/matchCourses2026.mjs --apply    fix the units
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const EXPECTED = [["DUFUHS-PST 409", 2], ["PST 411", 2], ["PST 413", 2], ["PST 415", 2], ["PST 421", 2], ["PST 423", 1], ["PST 425", 2], ["DUFUHS-PST 427", 2], ["DUFUHS-PST 429", 2], ["DUFUHS-PST 431", 2], ["DUFUHS-PST 433", 1], ["DUFUHS-PST 435", 2], ["DUFUHS-PST 437", 2], ["DUFUHS-PST 439", 2], ["PST 511", 3], ["PST 513", 2], ["PST 515", 2], ["PST 521", 2], ["PST 523", 1], ["PST 525", 2], ["DUFUHS-PST 527", 2], ["DUFUHS-PST 529", 2], ["DUFUHS-PST 531", 2], ["DUFUHS-PST 533", 2], ["DUFUHS-PST 535", 2], ["DUFUHS-PST 537", 2], ["PST 601", 3], ["PST 611", 2], ["PST 613", 2], ["PST 621", 2], ["PST 623", 1], ["PST 625", 2], ["DUFUHS-PST 627", 2], ["DUFUHS-PST 629", 2], ["DUFUHS-PST 631", 2]];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [inst[0].id])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session for ${inst[0].name}, found ${sess.length}.`);
  const rows = (await pool.query("SELECT c.id, c.code, c.title, c.credit_units, c.term, d.short_code AS dept FROM courses c LEFT JOIN departments d ON d.id = c.department_id WHERE c.institution_id = $1 AND c.archived_at IS NULL AND c.academic_session_id = $2", [inst[0].id, sess[0].id])).rows;
  const hours = new Map((await pool.query("SELECT course_id, hours_per_week FROM course_hours").catch(() => ({ rows: [] }))).rows.map((h) => [h.course_id, Number(h.hours_per_week)]));
  const norm = (c) => String(c).replace(/\s+/g, " ").trim().toUpperCase();
  const byCode = new Map();
  for (const r of rows) (byCode.get(norm(r.code)) || byCode.set(norm(r.code), []).get(norm(r.code))).push(r);
  const todo = [];
  console.log("Course".padEnd(18), "Dept".padEnd(5), "Varsitor units", "Allocation", "Status");
  for (const [code, units] of EXPECTED) {
    const hit = byCode.get(norm(code)) || [];
    if (hit.length !== 1) {
      console.log(code.padEnd(18), "".padEnd(5), "".padEnd(14), String(units).padEnd(10), hit.length ? `DUPLICATE (${hit.length} records)` : "MISSING in Varsitor");
      continue;
    }
    const r = hit[0];
    const ok = Number(r.credit_units) === units;
    const oh = hours.get(r.id);
    console.log(code.padEnd(18), String(r.dept || "").padEnd(5), String(r.credit_units).padEnd(14), String(units).padEnd(10), ok ? "ok" : "UNITS DIFFER", oh != null && oh !== units ? `(hours per week override: ${oh})` : "", r.term && r.term.toLowerCase() !== "first" ? `(term: ${r.term})` : "");
    if (!ok) todo.push({ id: r.id, code, units });
  }
  if (!todo.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log(`\n${todo.length} course(s) would change: ${todo.map((x) => `${x.code} -> ${x.units}`).join(", ")}. Run again with --apply to make the change.`);
  else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      for (const x of todo) await c.query("UPDATE courses SET credit_units = $2 WHERE id = $1", [x.id, x.units]);
      await c.query("COMMIT");
      console.log(`\nUpdated ${todo.length} course(s): ${todo.map((x) => `${x.code} -> ${x.units}`).join(", ")}.`);
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  }
} catch (e) {
  console.error("Failed:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
