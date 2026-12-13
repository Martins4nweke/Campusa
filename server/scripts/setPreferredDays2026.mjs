// Stores each lecturer's preferred lecture day in the timetable settings (Settings > Preferred lecture day), so "Place automatically" tries
// the course coordinator's day first, then the other lecturers' days. Nobody's account is changed. You can change any day later on the
// Settings screen of the timetable.
//   node scripts/setPreferredDays2026.mjs            report: who is matched to which day (nothing is changed)
//   node scripts/setPreferredDays2026.mjs --apply    make the change
// Lecturers are found by a word of their name among the lecturers on the timetable. If a word matches nobody or more than one person,
// the script says so and changes nothing: send me the report.
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
// 1 = Monday ... 5 = Friday.  "asked" = the day each lecturer asked for;  "suggested" = the day proposed for the rest (change on the Settings screen).
const DAYS = {
  frank: [1, "asked"], nweke: [1, "asked"], eleje: [2, "asked"], chinyeaka: [3, "asked"], ngwoke: [4, "asked"], enebe: [5, "asked"],
  nwofia: [1, "suggested"], edet: [1, "suggested"], ibeneme: [2, "suggested"], ekowa: [4, "suggested"], akachukwu: [4, "suggested"],
  john: [5, "suggested"], okeibunor: [5, "suggested"], chioma: [4, "suggested"],
};
const NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday"];
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const words = (n) => String(n || "").toLowerCase().replace(/[^a-z\s'-]/g, " ").split(/\s+/).filter(Boolean);
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const staff = new Map((await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1", [inst[0].id])).rows.map((r) => [r.id, r.full_name]));
  const tts = (await pool.query("SELECT id, title, settings, items FROM tt_timetables WHERE institution_id = $1", [inst[0].id])).rows;
  const plan = [];
  let problem = false;
  for (const t of tts) {
    const items = Array.isArray(t.items) ? t.items : [];
    if (!items.length) continue;
    const cids = items.map((i) => i.courseId).filter(Boolean);
    const outs = (await pool.query("SELECT weeks FROM tt_outlines WHERE course_id = ANY($1)", [cids])).rows;
    const ids = [...new Set([...items.flatMap((i) => i.lecturers || []), ...outs.flatMap((o) => (Array.isArray(o.weeks) ? o.weeks : []).map((w) => w?.lecturerId))].filter((x) => UUID.test(String(x || "")) && staff.has(x)))];
    const cur = (t.settings && t.settings.preferredDays) || {};
    const next = { ...cur };
    console.log(`\nTimetable: ${t.title}\n  word        lecturer (as stored)                 day`);
    for (const [word, [day, kind]] of Object.entries(DAYS)) {
      const hit = ids.filter((id) => words(staff.get(id)).includes(word));
      if (hit.length !== 1) {
        problem = true;
        console.log(`  ${word.padEnd(11)} ${hit.length ? "MORE THAN ONE: " + hit.map((i) => staff.get(i)).join(" | ") : "nobody on this timetable has this word in their name"}`);
        continue;
      }
      next[hit[0]] = day;
      console.log(`  ${word.padEnd(11)} ${String(staff.get(hit[0])).padEnd(36)} ${NAMES[day]} (${kind})${cur[hit[0]] === day ? "" : "   <- will change"}`);
    }
    const left = ids.filter((id) => !next[id]).map((id) => staff.get(id));
    if (left.length) console.log(`  no preferred day: ${left.join(", ")}`);
    if (JSON.stringify(next) !== JSON.stringify(cur)) plan.push({ t, next });
  }
  if (problem) console.log("\nSome names did not match exactly one lecturer, so nothing will be changed. Send me this report.");
  else if (!plan.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to save these days. Then in Varsitor press Place automatically on every level, Save, and Update the department's lectures.");
  else {
    for (const p of plan) await pool.query("UPDATE tt_timetables SET settings = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify({ ...(p.t.settings || {}), preferredDays: p.next })]);
    console.log("\nDone. Hard-refresh Varsitor (Ctrl+Shift+R).");
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
