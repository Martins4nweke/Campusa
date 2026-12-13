// Clears the "Needs your attention: weeks name nobody" warnings for two 2026/2027 courses whose outlines name no lecturer from the staff list:
//   DUFUHS-PST 535 (Laboratory Skills): taught by the Medical Laboratory department -> course moved to that department, marked "Taught by another department"
//   PST 601 (Research Project): supervised work, no single lecturer -> marked "Taught by another department" and printed as "Assigned supervisor"
// A marked course is placed and printed with the department's name, needs no outline, and is not counted as "naming nobody".
//   node scripts/otherDeptCourses2026.mjs            report only
//   node scripts/otherDeptCourses2026.mjs --apply    make the change
import "dotenv/config";
import pg from "pg";
const APPLY = process.argv.includes("--apply");
const url = process.env.DATABASE_URL || "";
if (!url) (console.error("DATABASE_URL is not set (run this from the server folder where .env lives)."), process.exit(1));
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const bare = "regexp_replace(upper(c.code), '^[A-Z]{3,}-', '')";
try {
  const inst = (await pool.query("SELECT id FROM institutions WHERE name ILIKE 'David Umahi%'")).rows;
  if (inst.length !== 1) throw new Error(`Expected one institution named David Umahi..., found ${inst.length}.`);
  const I = inst[0].id;
  const sess = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [I])).rows;
  if (sess.length !== 1) throw new Error(`Expected one 2026/2027 session, found ${sess.length}.`);
  const depts = (await pool.query("SELECT id, name, short_code, faculty_id FROM departments WHERE institution_id = $1 ORDER BY name", [I])).rows;
  const phys = depts.find((d) => d.short_code === "PHT") || depts.find((d) => /physiotherap/i.test(d.name));
  const labs = depts.filter((d) => /(medical|laborator|\blab\b)/i.test(d.name) && !/physiotherap/i.test(d.name));
  console.log("Departments that look like the lab department: " + (labs.length ? labs.map((d) => `"${d.name}" [${d.short_code}]`).join("; ") : "none"));
  if (labs.length > 1) throw new Error("More than one candidate. Tell me which department takes PST 535 and I will fix the script.");
  const getCourse = async (code) => {
    const r = (await pool.query(`SELECT c.id, c.code, c.title, c.department_id, d.name AS dept FROM courses c LEFT JOIN departments d ON d.id = c.department_id WHERE c.institution_id = $1 AND c.academic_session_id = $2 AND c.archived_at IS NULL AND ${bare} = $3`, [I, sess[0].id, code])).rows;
    if (r.length !== 1) throw new Error(`${code} in 2026/2027: found ${r.length} (need exactly one).`);
    return r[0];
  };
  const c535 = await getCourse("PST 535");
  const c601 = await getCourse("PST 601");
  let labId = labs[0]?.id || null;
  if (labId) console.log(`PST 535 "${c535.title}": department "${c535.dept || "none"}"${c535.department_id === labId ? " (already there)" : ` -> "${labs[0].name}"`}`);
  else console.log(`PST 535 "${c535.title}": no lab department exists -> WILL CREATE "Medical Laboratory Science" [MLS] under Physiotherapy's faculty.`);
  console.log(`PST 601 "${c601.title}": stays in "${c601.dept || "none"}"; it will print "Assigned supervisor" in place of a lecturer.`);
  const ids = [c535.id, c601.id];
  const tts = (await pool.query("SELECT id, title, status, items FROM tt_timetables WHERE institution_id = $1", [I])).rows.filter((t) => (Array.isArray(t.items) ? t.items : []).some((i) => ids.includes(i.courseId)));
  const plan = [];
  for (const t of tts) {
    const items = Array.isArray(t.items) ? t.items : [];
    const next = items.map((i) => {
      if (!ids.includes(i.courseId)) return i;
      const text = i.courseId === c601.id ? "Assigned supervisor" : "";
      return i.external && i.labelDept && (i.labelText || "") === text ? i : { ...i, external: true, labelDept: true, labelText: text };
    });
    const n = next.filter((x, k) => x !== items[k]).length;
    console.log(`Timetable "${t.title}" (${t.status}): ${n} course(s) will be marked.`);
    if (n) plan.push({ t, next });
  }
  if (!tts.length) console.log("Neither course is on a timetable yet.");
  const needMove = !labId || c535.department_id !== labId;
  if (!needMove && !plan.length) console.log("\nNothing to change.");
  else if (!APPLY) console.log("\nRun again with --apply to make the change.");
  else {
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      if (!labId) {
        if (!phys) throw new Error("Could not find the Physiotherapy department (for its faculty).");
        if (depts.some((d) => d.short_code === "MLS")) throw new Error("Code MLS is already taken; will not create.");
        labId = (await c.query("INSERT INTO departments (institution_id, faculty_id, name, short_code) VALUES ($1,$2,'Medical Laboratory Science','MLS') RETURNING id", [I, phys.faculty_id])).rows[0].id;
      }
      await c.query("UPDATE courses SET department_id = $2 WHERE id = $1", [c535.id, labId]);
      for (const p of plan) await c.query("UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1", [p.t.id, JSON.stringify(p.next)]);
      await c.query("COMMIT");
      console.log("\nDone. Reload Varsitor: PST 535 shows the lab department, PST 601 shows Assigned supervisor, and both leave the attention list.");
    } catch (e) { await c.query("ROLLBACK").catch(() => {}); throw e; } finally { c.release(); }
  }
} catch (e) { console.error(e.message); process.exitCode = 1; } finally { await pool.end(); }
