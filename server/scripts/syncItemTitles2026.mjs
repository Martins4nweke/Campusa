// The timetable keeps its own copy of each course's title (made when the course was added). After a course is retitled in Courses
// (for example PST 623: "Clinical Practice - III" -> "Essentials of Clinical Practice III"), the timetable still shows the old title.
// This copies the current course title onto the timetable's courses. Codes, lecturers, hours and slots are not touched.
//   node scripts/syncItemTitles2026.mjs            report
//   node scripts/syncItemTitles2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const tts = (await pool.query("SELECT id, title, items FROM tt_timetables WHERE institution_id = $1", [inst[0].id])).rows;
  const plan = [];
  for (const t of tts) {
    const items = Array.isArray(t.items) ? t.items : [];
    const ids = items.map((i) => i.courseId).filter(Boolean);
    const co = new Map((await pool.query("SELECT id, title FROM courses WHERE id = ANY($1)", [ids])).rows.map((c) => [c.id, c.title]));
    let n = 0;
    const next = items.map((it) => {
      if (!it.courseId || it.practical || !co.get(it.courseId) || co.get(it.courseId) === it.title) return it;
      n++;
      console.log(`  ${it.code}: "${it.title}"  ->  "${co.get(it.courseId)}"`);
      return { ...it, title: co.get(it.courseId) };
    });
    console.log(`Timetable: ${t.title} - ${n} title(s) to update`);
    if (n) plan.push({ t, next });
  }
  if (!plan.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change.");
  else {
    for (const p of plan) await pool.query("UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify(p.next)]);
    console.log("\nDone. Reload Varsitor.");
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
