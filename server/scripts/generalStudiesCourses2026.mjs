// PST 201 (Health Psychology for Physiotherapists) and PST 223 (Health Sociology for Physiotherapists), 2026/2027 First semester:
// they are taught by the General Studies department, so on the timetable they should show "General Studies" in place of lecturer names.
//   1. finds or creates the department "General Studies" [GST] (same faculty as Physiotherapy; no head is set)
//   2. moves the two 2026/2027 courses to that department
//   3. on the timetable(s) that carry them: marks them "Taught by another department" (placed and printed with the department's name, no outline needed)
// Default is a report only; add --apply to make the change.
//   node scripts/generalStudiesCourses2026.mjs            report
//   node scripts/generalStudiesCourses2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const CODES = ["PST 201", "PST 223"];
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
try {
  const inst = (await pool.query("SELECT id, name FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [I])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session, found ${sess.length}.`);
  const depts = (await pool.query("SELECT id, name, short_code, faculty_id FROM departments WHERE institution_id = $1", [I])).rows;
  const phys = depts.find((d) => d.short_code === "PHT") || depts.find((d) => /physiotherap/i.test(d.name));
  const gs = depts.filter((d) => /general stud/i.test(d.name));
  if (gs.length > 1) throw new Error(`Several General Studies departments: ${gs.map((d) => `${d.name} [${d.short_code}]`).join("; ")}. Tell me which to use.`);
  let gsId = gs[0]?.id || null;
  if (gs[0]) console.log(`Department: "${gs[0].name}" [${gs[0].short_code}] exists.`);
  else {
    if (!phys) throw new Error("Could not find the Physiotherapy department (to use its faculty for the new department).");
    const clash = depts.find((d) => d.short_code === "GST");
    if (clash) throw new Error(`Code GST is taken by ${clash.name}; will not create.`);
    console.log('Department: "General Studies" [GST] is missing -> WILL BE CREATED under the same faculty as Physiotherapy.');
  }
  const courses = [];
  for (const code of CODES) {
    const r = (await pool.query(
      "SELECT c.id, c.code, c.title, c.department_id, d.name AS dept FROM courses c LEFT JOIN departments d ON d.id = c.department_id WHERE c.institution_id = $1 AND c.academic_session_id = $2 AND c.archived_at IS NULL AND regexp_replace(upper(c.code), '^[A-Z]{3,}-', '') = $3", [I, sess[0].id, code])).rows;
    if (r.length !== 1) throw new Error(`${code} in 2026/2027: found ${r.length} (need exactly one).`);
    courses.push(r[0]);
    console.log(`${r[0].code} "${r[0].title}": department now "${r[0].dept || "none"}"${gsId && r[0].department_id === gsId ? " (already General Studies)" : " -> General Studies"}`);
  }
  const ids = courses.map((c) => c.id);
  const tts = (await pool.query("SELECT id, title, status, items FROM tt_timetables WHERE institution_id = $1", [I])).rows
    .filter((t) => (Array.isArray(t.items) ? t.items : []).some((i) => ids.includes(i.courseId)));
  const plan = [];
  for (const t of tts) {
    const items = Array.isArray(t.items) ? t.items : [];
    const next = items.map((i) => (ids.includes(i.courseId) && !(i.external && i.labelDept) ? { ...i, external: true, labelDept: true } : i));
    const n = next.filter((x, k) => x !== items[k]).length;
    console.log(`Timetable "${t.title}" (${t.status}): ${n} course(s) will be marked as taught by General Studies.`);
    if (n) plan.push({ t, next });
  }
  if (!tts.length) console.log("Neither course is on a timetable yet: add them with \"Add course\" and they will pick up the department automatically only if you tick \"Taught by another department\".");
  const needDept = !gsId || courses.some((c) => c.department_id !== gsId);
  if (!needDept && !plan.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change.");
  else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      if (!gsId) gsId = (await c.query("INSERT INTO departments (institution_id, faculty_id, name, short_code) VALUES ($1,$2,'General Studies','GST') RETURNING id", [I, phys.faculty_id])).rows[0].id;
      await c.query("UPDATE courses SET department_id = $2 WHERE id = ANY($1)", [ids, gsId]);
      for (const p of plan) await c.query("UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify(p.next)]);
      await c.query("COMMIT");
      console.log("\nDone. Open the timetable: PST 201 and PST 223 now show \"General Studies\".");
    } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
