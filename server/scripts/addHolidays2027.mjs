// Adds the Nigerian public holidays that fall on teaching days (Mon-Fri) in the first half of 2027 to the Holidays list in the
// settings of the David Umahi Federal University of Health Sciences (DUFUHS) timetables only. Existing holidays are kept.
// Only timetables whose teaching start date is on or after 1 Dec 2026 are changed (the 2026/2027 first semester); the others are listed and left alone.
// Islamic dates (Eid al-Fitr, Eid al-Adha, Id el-Maulud) are estimates: change them in Settings once the Federal Government announces them.
//   node scripts/addHolidays2027.mjs            report
//   node scripts/addHolidays2027.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const HOLIDAYS = [
  ["2026-12-25", "Christmas Day"], ["2026-12-28", "Boxing Day"],
  ["2027-01-01", "New Year's Day"],
  ["2027-03-10", "Eid al-Fitr (est.)"], ["2027-03-11", "Eid al-Fitr holiday (est.)"],
  ["2027-03-26", "Good Friday"], ["2027-03-29", "Easter Monday"],
  ["2027-05-03", "Workers' Day"],
  ["2027-05-17", "Eid al-Adha (est.)"], ["2027-05-18", "Eid al-Adha holiday (est.)"],
  ["2027-06-14", "Democracy Day"],
  ["2027-08-16", "Id el-Maulud (est.)"],
  ["2027-10-01", "Independence Day"],
  ["2027-12-27", "Christmas Day"], ["2027-12-28", "Boxing Day"],
];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const tts = (await pool.query("SELECT id, title, status, settings FROM tt_timetables WHERE institution_id = $1 ORDER BY title", [inst[0].id])).rows;
  console.log(`${inst[0].name}: ${tts.length} timetable(s)\n`);
  const plan = [];
  for (const t of tts) {
    const s = t.settings || {};
    const start = s.startDate || "";
    const have = Array.isArray(s.holidays) ? s.holidays : [];
    if (!start || start < "2026-12-01") { console.log(`  skip   ${t.title}  (teaching starts ${start || "not set"})`); continue; }
    const add = HOLIDAYS.map((h) => h[0]).filter((d) => !have.includes(d));
    console.log(`  change ${t.title}  (teaching starts ${start}; ${have.length} holiday(s) now, ${add.length} to add)`);
    const names = { ...(s.holidayNames || {}) };
    for (const [d, n] of HOLIDAYS) if (!names[d]) names[d] = n;
    plan.push({ t, s, next: [...new Set([...have, ...add])].sort(), names });
  }
  console.log("\nHolidays:\n" + HOLIDAYS.map((h) => `  ${h[0]}  ${h[1]}`).join("\n"));
  if (!plan.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change.");
  else {
    for (const p of plan) await pool.query("UPDATE tt_timetables SET settings = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify({ ...p.s, holidays: p.next, holidayNames: p.names })]);
    console.log(`\nDone: ${plan.length} timetable(s) updated. Open Settings on the timetable to see the holidays.`);
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
