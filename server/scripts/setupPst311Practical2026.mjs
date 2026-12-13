// PST 311 (Introduction to Physiotherapy Profession), 2026/2027 First semester:
//   - the lecture part becomes 1 hour a week on the grid (15 lecture hours over 15 weeks)
//   - the practical (45 hours = 3 hours a week) is added as a second entry "PST 311 Practical", for Saturday; the lecturer taking that week
//     (from the outline) is its lecturer and the clinical instructor is named in the title. It is not counted in the lecturers' workload.
//   - Saturday is added to the teaching days of that timetable.
// After this, open the timetable and press "Place automatically": the practical is placed on Saturday only, the other courses stay Monday to Friday.
// Default is a report only; add --apply to make the change.
//   node scripts/setupPst311Practical2026.mjs            report
//   node scripts/setupPst311Practical2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [inst[0].id])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session, found ${sess.length}.`);
  const co = (await pool.query("SELECT id, code, title FROM courses WHERE institution_id = $1 AND academic_session_id = $2 AND archived_at IS NULL AND regexp_replace(upper(code), '^[A-Z]{3,}-', '') = 'PST 311'", [inst[0].id, sess[0].id])).rows;
  if (co.length !== 1) throw new Error(`PST 311 in 2026/2027: found ${co.length} (need exactly one).`);
  const cid = co[0].id;
  const tts = (await pool.query("SELECT id, title, status, settings, items FROM tt_timetables WHERE institution_id = $1 AND items::text LIKE $2", [inst[0].id, `%${cid}%`])).rows;
  if (tts.length !== 1) throw new Error(`Expected PST 311 on exactly one timetable, found ${tts.length}${tts.length ? ": " + tts.map((t) => t.title).join("; ") : ""}.`);
  const t = tts[0];
  const items = Array.isArray(t.items) ? t.items : [];
  const lec = items.find((i) => i.courseId === cid && !i.practical);
  if (!lec) throw new Error("PST 311 is not among the timetable's courses.");
  const has = items.some((i) => i.courseId === cid && i.practical);
  const settings = t.settings || {};
  const days = Array.isArray(settings.days) ? settings.days : [1, 2, 3, 4, 5];
  console.log(`Timetable: ${t.title} (${t.status})`);
  console.log(`PST 311 lecture : now ${lec.hoursPerWeek} h a week${lec.sessionHours ? `, ${lec.sessionHours} h sessions` : ""}  ->  1 h a week`);
  console.log(`PST 311 Practical: ${has ? "already on the timetable" : "WILL BE ADDED (3 h a week, Saturday, not counted in workload)"}`);
  console.log(`Saturday in the teaching days: ${days.includes(6) ? "already" : "WILL BE ADDED"}`);
  const changed = lec.hoursPerWeek !== 1 || lec.sessionHours !== 1 || !has || !days.includes(6);
  if (!changed) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change.");
  else {
    const next = items.map((i) => (i === lec ? { ...i, hoursPerWeek: 1, sessionHours: 1 } : i));
    if (!has) next.push({ key: `pr${cid.slice(0, 8)}`, courseId: cid, code: "PST 311 Practical", title: "Introduction to Physiotherapy Profession: Practical (Saturday, with the clinical instructor)", level: lec.level ?? null, group: lec.group || "", lecturers: [], hoursPerWeek: 3, sessionHours: 3, venue: "", labelDept: false, practical: true, slots: [] });
    const st2 = { ...settings, days: [...new Set([...days, 6])].sort() };
    await pool.query("UPDATE tt_timetables SET items = $2, settings = $3, updated_at = now() WHERE id = $1", [t.id, JSON.stringify(next), JSON.stringify(st2)]);
    console.log(`\nDone.${t.status === "published" ? " The timetable is already added to the department: after placing the practical, press \"Update the department's lectures\"." : ""}`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
