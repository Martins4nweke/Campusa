// Moves the second weekly session of PST 511 (Paediatric Physiotherapy I) from Tuesday 11:00-12:00 to Thursday 14:00-15:00, so that both of its
// sessions are on the days PT Ngwoke and PT Chioma teach. The plan treated PST 511 as one session a week; it has two (Thursday 2 h + Tuesday 1 h),
// so Chioma's weeks on the Tuesday hour were off her days. Nothing is changed unless you add --apply.
//   node scripts/moveSlot2026.mjs            report only
//   node scripts/moveSlot2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const CODE = "PST 511", INDEX = 1, FROM = { day: 2, start: 660, len: 60 }, TO = { day: 4, start: 840 };
const NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const lap = (a, b) => a.day === b.day && a.start < b.start + b.len && b.start < a.start + a.len;
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const codeOf = new Map((await pool.query("SELECT id, code FROM courses WHERE institution_id = $1", [I])).rows.map((r) => [r.id, r.code]));
  const tts = (await pool.query("SELECT id, title, settings, items FROM tt_timetables WHERE institution_id = $1", [I])).rows.filter((t) => Array.isArray(t.items) && t.items.length);
  const items = tts.flatMap((t) => t.items.map((it) => ({ t, it, code: it.code || codeOf.get(it.courseId) })));
  const me = items.find((x) => x.code === CODE);
  if (!me) throw new Error(`${CODE} is not on a timetable.`);
  const s0 = (me.it.slots || [])[INDEX];
  if (!s0 || s0.day !== FROM.day || s0.start !== FROM.start || s0.len !== FROM.len) throw new Error(`${CODE} session ${INDEX + 1} is not at ${NAMES[FROM.day]} ${hh(FROM.start)} (it is ${s0 ? NAMES[s0.day] + " " + hh(s0.start) : "missing"}). Nothing changed.`);
  const ns = { ...s0, day: TO.day, start: TO.start, locked: true };
  const outs = new Map((await pool.query("SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)", [items.map((x) => x.it.courseId).filter(Boolean)])).rows.map((r) => [r.course_id, Array.isArray(r.weeks) ? r.weeks : []]));
  const teach = (x) => { const w = (outs.get(x.it.courseId) || []).filter((y) => y.lecturerId); return w.length ? w.map((y) => ({ week: y.week, who: y.lecturerId })) : (x.it.lecturers || []).flatMap((l) => Array.from({ length: 15 }, (_, k) => ({ week: k + 1, who: l }))); };
  const problems = [];
  const level = items.filter((y) => y !== me && y.it.level === me.it.level && (y.it.slots || []).some((s) => lap(ns, s)));
  for (const y of level) problems.push(`${y.code} (same level) is at that time`);
  const mine = teach(me);
  for (const y of items) { if (y === me) continue; if (!(y.it.slots || []).some((s) => lap(ns, s))) continue; for (const a of teach(y)) if (mine.some((b) => b.who === a.who && b.week === a.week)) problems.push(`${y.code} week ${a.week}: the same lecturer is teaching it at that time`); }
  console.log(`${CODE}: ${NAMES[s0.day]} ${hh(s0.start)}-${hh(s0.start + s0.len)} -> ${NAMES[ns.day]} ${hh(ns.start)}-${hh(ns.start + s0.len)}   ${problems.length ? "NOT FREE" : "free for the level and for every lecturer, every week"}`);
  if (problems.length) { console.log("NOTHING WILL BE CHANGED:"); problems.slice(0, 20).forEach((p) => console.log("  - " + p)); }
  else if (!APPLY) console.log("Run again with --apply to make the change. Then in Varsitor: Update the department (do not press Place automatically).");
  else {
    for (const t of tts) {
      if (!t.items.some((it) => it === me.it)) continue;
      const newItems = t.items.map((it) => (it === me.it ? { ...it, slots: it.slots.map((s, k) => (k === INDEX ? ns : s)) } : it));
      await pool.query("UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1", [t.id, JSON.stringify(newItems)]);
    }
    console.log("Done. Hard-refresh Varsitor (Ctrl+Shift+R), then Update the department. Do not press Place automatically.");
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
