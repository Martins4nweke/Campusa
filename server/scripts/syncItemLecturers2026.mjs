// Fixes "Couldn't be placed ... Martins Nweke is already teaching in every free hour".
// A timetable course carries a list of lecturers (copied from the course team when the course was added). Dr Nweke is on the team of
// most courses as coordinator, so Place automatically treats him as teaching all of them at once and runs out of free hours.
// This sets each course's lecturer list on the timetable to the lecturers its OUTLINE names for its weeks (the people who really teach it).
//   - courses with no named lecturers in the outline (e.g. department-taught, or "All lecturers" only) are left as they are
//   - the Saturday practical, and courses marked "taught by another department", are left as they are
//   - course teams, outlines and workload are not touched
// Run it AFTER the outlines have been uploaded. Default is a report only; add --apply to make the change.
//   node scripts/syncItemLecturers2026.mjs            report
//   node scripts/syncItemLecturers2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const staff = new Map((await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1", [I])).rows.map((r) => [r.id, r.full_name]));
  const nm = (ids) => ids.map((x) => staff.get(x) || "?").join(", ") || "nobody";
  const tts = (await pool.query("SELECT id, title, items FROM tt_timetables WHERE institution_id = $1", [I])).rows;
  const plan = [];
  for (const t of tts) {
    const items = Array.isArray(t.items) ? t.items : [];
    const ids = items.map((i) => i.courseId).filter(Boolean);
    const outs = new Map((await pool.query("SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)", [ids])).rows.map((o) => [o.course_id, Array.isArray(o.weeks) ? o.weeks : []]));
    console.log(`Timetable: ${t.title}`);
    let changed = 0;
    const next = items.map((it) => {
      if (!it.courseId || it.practical || it.external) return it;
      const named = [...new Set((outs.get(it.courseId) || []).map((w) => w?.lecturerId).filter((x) => UUID.test(String(x || ""))))];
      const now = Array.isArray(it.lecturers) ? it.lecturers : [];
      if (!named.length) { if (now.length > 1) console.log(`  keep    ${it.code}: outline names nobody; list stays (${nm(now)})`); return it; }
      const same = named.length === now.length && named.every((x) => now.includes(x));
      if (same) return it;
      changed++;
      console.log(`  change  ${it.code}: ${nm(now)}  ->  ${nm(named)}`);
      return { ...it, lecturers: named };
    });
    console.log(`  ${changed} course(s) to change\n`);
    if (changed) plan.push({ t, next });
  }
  if (!plan.length) console.log("Nothing to change.");
  else if (!APPLY) console.log("Run again with --apply to make the change. Then reload Varsitor, press Place automatically and Save.");
  else {
    for (const p of plan) await pool.query("UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify(p.next)]);
    console.log(`Done: ${plan.length} timetable(s) updated. Reload Varsitor, press Place automatically and Save.`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
