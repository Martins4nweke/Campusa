// Takes PT Helen off PST 627 and gives those weeks to Dr Nweke, and gives Helen the same number of Dr Nweke's weeks in PST 303, 421 and 525
// (blocks of consecutive weeks), so both keep their number of sessions. It changes only who teaches 28 outline weeks: no course moves, no settings.
// Nothing is changed unless you add --apply.
//   node scripts/applyNwekeHelenSwap2026.mjs            report only
//   node scripts/applyNwekeHelenSwap2026.mjs --apply    make the change
// It first checks every week against what is in Varsitor now, that nobody is in two places at once, and that every session stays on a day
// the lecturer teaches on. If anything does not match, nothing is changed: send me the report.
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
// taught by other departments or by assigned supervisors, not by the lecturers listed on the course: not counted when checking for clashes
const IGNORE = new Set(["DUFUHS-PST 535", "PST 601"]);
const PLAN = {"main": {"Frank Chukwu": 4, "Chioma Faustina Ngwu": 4, "Chinyeaka Stephaline Ojukwu": 3, "Helen Chinazor Nwofia": 1, "Lucy Inyang Edet": 1, "Ngwoke Ibuchukwum Bernice": 4, "Amaka Enebe": 5, "Eleje Chiedozie Uchenna": 2, "Dr Akachukwu Omumuagwula Nwosu": 4, "Dr Jeneviv Nene John": 5, "Dr Juliet Lucy Ekowa": 4, "OKEIBUNOR CHINYERE": 5, "Martins Nweke": 1, "Prof Sam Chidi Ibeneme": 2}, "second": {"Frank Chukwu": 1, "Chioma Faustina Ngwu": 5, "Chinyeaka Stephaline Ojukwu": 4, "Helen Chinazor Nwofia": 5, "Lucy Inyang Edet": 3, "Ngwoke Ibuchukwum Bernice": 2, "Amaka Enebe": 2, "Eleje Chiedozie Uchenna": 3, "Dr Juliet Lucy Ekowa": 5, "OKEIBUNOR CHINYERE": 1, "Martins Nweke": 5}, "weeks": [{"c": "PST 303", "w": 9, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 303", "w": 10, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 303", "w": 11, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 303", "w": 12, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 303", "w": 13, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 421", "w": 5, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 421", "w": 6, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 421", "w": 7, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 421", "w": 8, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 421", "w": 9, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 421", "w": 12, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 525", "w": 8, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 525", "w": 9, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "PST 525", "w": 10, "from": "Martins Nweke", "to": "Helen Chinazor Nwofia"}, {"c": "DUFUHS-PST 627", "w": 1, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 2, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 3, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 4, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 5, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 6, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 7, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 8, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 9, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 10, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 11, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 12, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 13, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}, {"c": "DUFUHS-PST 627", "w": 14, "from": "Helen Chinazor Nwofia", "to": "Martins Nweke"}], "slots": {}};
const NAMES = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const hh = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const lap = (a, b) => a.day === b.day && a.start < b.start + b.len && b.start < a.start + a.len;
const problems = [];
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const staff = new Map((await pool.query("SELECT id, full_name FROM staff WHERE institution_id = $1", [I])).rows.map((r) => [r.id, r.full_name]));
  const idByName = new Map([...staff].map(([id, n]) => [n, id]));
  const codeOf = new Map((await pool.query("SELECT id, code FROM courses WHERE institution_id = $1", [I])).rows.map((r) => [r.id, r.code]));
  const tts = (await pool.query("SELECT id, title, settings, items FROM tt_timetables WHERE institution_id = $1", [I])).rows.filter((t) => Array.isArray(t.items) && t.items.length);
  const items = tts.flatMap((t) => t.items.map((it) => ({ t, it, code: it.code || codeOf.get(it.courseId) })));
  const byCode = new Map(items.map((x) => [x.code, x]));
  const cids = [...new Set(items.map((x) => x.it.courseId).filter(Boolean))];
  const outs = new Map((await pool.query("SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)", [cids])).rows.map((r) => [r.course_id, Array.isArray(r.weeks) ? r.weeks : []]));
  const need = [...new Set([...Object.keys(PLAN.main), ...Object.keys(PLAN.second), ...PLAN.weeks.flatMap((c) => [c.from, c.to])])];
  for (const n of need) if (!idByName.has(n)) problems.push(`no lecturer named "${n}" in Varsitor`);
  // ---- 1. clinical days
  console.log("Clinical days are not changed by this script.");
  // ---- 3. session moves
  const slots = new Map(items.map((x) => [x.code, x.it.slots || []]));
  console.log("\nNo course moves.");
  for (const [code, to] of Object.entries(PLAN.slots)) {
    const x = byCode.get(code);
    if (!x) { problems.push(`${code} is not on a timetable`); continue; }
    const s0 = (x.it.slots || [])[0];
    if (!s0) { problems.push(`${code} has no session placed`); continue; }
    const ns = { ...s0, day: to.day, start: to.start, locked: true };
    const clash = items.filter((y) => y.it !== x.it).flatMap((y) => (y.it.slots || []).map((s) => ({ y, s }))).find(({ y, s }) => lap(ns, s) && ((x.it.level && y.it.level === x.it.level) || (ns.venue && s.venue === ns.venue)));
    console.log(`   ${code}: ${NAMES[s0.day]} ${hh(s0.start)} -> ${NAMES[ns.day]} ${hh(ns.start)}-${hh(ns.start + ns.len)}${clash ? `   NOT FREE (${clash.y.code} is at ${hh(clash.s.start)})` : "   free"}`);
    if (clash) problems.push(`${code} cannot move: ${clash.y.code} is in the way`);
    x.newSlot = ns;
    slots.set(code, [ns, ...(x.it.slots || []).slice(1)]);
  }
  // ---- 2. who teaches which week
  console.log("\n2. Teaching weeks");
  const next = new Map([...outs].map(([k, w]) => [k, w.map((y) => ({ ...y }))]));
  const touched = new Set();
  for (const ch of PLAN.weeks) {
    const x = byCode.get(ch.c);
    if (!x) { problems.push(`${ch.c} is not on a timetable`); continue; }
    const wk = (next.get(x.it.courseId) || []).find((y) => y.week === ch.w);
    if (!wk) { problems.push(`${ch.c} week ${ch.w} is not in the outline`); continue; }
    if (wk.lecturerId !== idByName.get(ch.from)) { problems.push(`${ch.c} week ${ch.w}: the outline has ${staff.get(wk.lecturerId) || "nobody"}, the plan expected ${ch.from}`); continue; }
    wk.lecturerId = idByName.get(ch.to);
    touched.add(ch.c);
  }
  console.log(`   ${PLAN.weeks.length} weeks change lecturer, in ${touched.size} courses`);
  const days = (code) => (slots.get(code) || []).map((s) => s.day);
  const dayOK = (n, code) => days(code).includes(PLAN.main[n]) || days(code).includes(PLAN.second[n]);
  for (const ch of PLAN.weeks) if (!dayOK(ch.to, ch.c)) problems.push(`${ch.c} week ${ch.w}: ${ch.to} would teach on ${days(ch.c).map((d) => NAMES[d]).join("/") || "?"}, which is neither of their clinical days`);
  // nobody in two places at once (courses with no lecturer in the outline use the lecturers listed on the course, every week)
  const whoAt = new Map();
  const add = (week, id, code) => { const k = `${week}|${id}`; (whoAt.get(k) || whoAt.set(k, []).get(k)).push({ code, s: slots.get(code) || [] }); };
  for (const x of items) {
    const w = (next.get(x.it.courseId) || []).filter((y) => y.lecturerId);
    if (w.length) for (const y of w) add(y.week, y.lecturerId, x.code);
    else if (!IGNORE.has(x.code)) for (const l of x.it.lecturers || []) for (let k = 1; k <= 15; k++) add(k, l, x.code);
  }
  for (const [k, arr] of whoAt) for (let i = 0; i < arr.length; i++) for (let j = i + 1; j < arr.length; j++) if (arr[i].code !== arr[j].code && arr[i].s.some((a) => arr[j].s.some((b) => lap(a, b)))) problems.push(`week ${k.split("|")[0]}: ${staff.get(k.split("|")[1])} would be in ${arr[i].code} and ${arr[j].code} at the same time`);
  console.log("\n   sessions on the lecturer's own days (main or second day), after the change:");
  let tot = 0, okc = 0;
  for (const n of Object.keys(PLAN.main)) {
    let a = 0, b = 0;
    for (const x of items) for (const y of next.get(x.it.courseId) || []) if (y.lecturerId === idByName.get(n)) { a++; if (dayOK(n, x.code)) b++; }
    tot += a; okc += b;
    console.log(`   ${n.padEnd(34)} ${b} of ${a}`);
  }
  console.log(`   all lecturers: ${okc} of ${tot}`);
  if (problems.length) {
    console.log("\nNOTHING WILL BE CHANGED. These did not match the plan:");
    for (const p of problems.slice(0, 60)) console.log("  - " + p);
    if (problems.length > 60) console.log(`  ... and ${problems.length - 60} more`);
    console.log("Send me this report and I will adjust the plan to what is in Varsitor now.");
  } else if (!APPLY) {
    console.log("\nEverything matches. Run again with --apply to make the changes.");
    console.log("Afterwards: in Varsitor, Update the department (do NOT press Place automatically).");
  } else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      if (Object.keys(PLAN.slots).length) for (const t of tts) {
        const settings = { ...(t.settings || {}), preferredDays: { ...((t.settings || {}).preferredDays || {}) }, secondDays: {} };
        for (const n of Object.keys(PLAN.main)) { settings.preferredDays[idByName.get(n)] = PLAN.main[n]; if (PLAN.second[n]) settings.secondDays[idByName.get(n)] = PLAN.second[n]; }
        const newItems = t.items.map((it) => { const x = byCode.get(it.code || codeOf.get(it.courseId)); return x && x.it === it && x.newSlot ? { ...it, slots: [x.newSlot, ...(it.slots || []).slice(1)] } : it; });
        await c.query("UPDATE tt_timetables SET settings = $2, items = $3, updated_at = now() WHERE id = $1", [t.id, JSON.stringify(settings), JSON.stringify(newItems)]);
      }
      for (const code of touched) {
        const cid = byCode.get(code).it.courseId;
        await c.query("UPDATE tt_outlines SET weeks = $2, updated_at = now() WHERE course_id = $1", [cid, JSON.stringify(next.get(cid))]);
      }
      await c.query("COMMIT");
      console.log("\nDone. Hard-refresh Varsitor (Ctrl+Shift+R). Do not press Place automatically: go to step 4, Update the department.");
    } catch (e) { await c.query("ROLLBACK"); throw e; } finally { c.release(); }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
