// Some lecturers' names are stored surname-first ("Ngwoke Ibuchukwum Bernice", "Eleje Chiedozie Uchenna"), so the timetable prints their LAST word
// (Bernice, Uchenna) as the "surname". This stores the right surname for them in the timetable settings, so the printed timetable and the grid
// show Ngwoke, Eleje and Okeibunor. Nobody's account or name is changed. Everyone else keeps the last word of their name.
//   node scripts/setSurnames2026.mjs            report: how every lecturer on the timetable will print
//   node scripts/setSurnames2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
// full name as stored (any case)  ->  surname to print
const FIX = { "ngwoke ibuchukwum bernice": "Ngwoke", "ngwoke ibuchukwu bernice": "Ngwoke", "eleje chiedozie uchenna": "Eleje", "okeibunor chinyere": "Okeibunor" };
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const plain = (n) => String(n || "").replace(/\b(dr|prof|professor|mr|mrs|ms|miss|engr|barr|pharm)\.?(\s+|$)/gi, "").trim();
const key = (n) => plain(n).toLowerCase().replace(/\s+/g, " ");
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const staff = (await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1", [inst[0].id])).rows;
  const byId = new Map(staff.map((r) => [r.id, r.full_name]));
  const fixId = new Map();
  for (const r of staff) if (FIX[key(r.full_name)]) fixId.set(r.id, FIX[key(r.full_name)]);
  const tts = (await pool.query("SELECT id, title, settings, items FROM tt_timetables WHERE institution_id = $1", [inst[0].id])).rows;
  const plan = [];
  for (const t of tts) {
    const items = Array.isArray(t.items) ? t.items : [];
    const cids = items.map((i) => i.courseId).filter(Boolean);
    const outs = (await pool.query("SELECT weeks FROM tt_outlines WHERE course_id = ANY($1)", [cids])).rows;
    const ids = new Set([...items.flatMap((i) => i.lecturers || []), ...outs.flatMap((o) => (Array.isArray(o.weeks) ? o.weeks : []).map((w) => w?.lecturerId))].filter((x) => UUID.test(String(x || ""))));
    const cur = (t.settings && t.settings.surnames) || {};
    const next = { ...cur };
    console.log(`Timetable: ${t.title}\n  lecturer (as stored)  ->  prints as`);
    for (const id of [...ids].sort((a, b) => String(byId.get(a)).localeCompare(String(byId.get(b))))) {
      const name = byId.get(id) || "?";
      const want = fixId.get(id) || cur[id] || plain(name).split(/\s+/).pop();
      if (fixId.has(id)) next[id] = fixId.get(id);
      console.log(`  ${name.padEnd(34)} ${want}${fixId.has(id) && cur[id] !== fixId.get(id) ? "   <- changed" : ""}`);
    }
    if (JSON.stringify(next) !== JSON.stringify(cur)) plan.push({ t, next });
  }
  if (!plan.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change. If any name above prints wrongly, tell me and I will add it.");
  else {
    for (const p of plan) await pool.query("UPDATE tt_timetables SET settings = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify({ ...(p.t.settings || {}), surnames: p.next })]);
    console.log("\nDone. Reload Varsitor.");
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
