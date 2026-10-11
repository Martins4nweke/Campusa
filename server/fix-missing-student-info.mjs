// Fills missing department / level / programme on student records.
//   node fix-missing-student-info.mjs          -> PREVIEW only, changes nothing
//   node fix-missing-student-info.mjs apply    -> writes the proposed values
// Department: the 3-letter code inside the matric number (PLU/CSC/2023/003 or KFU/2022/CSC/001).
// Level: (start year of the institution's CURRENT session) - (entry year in the matric) + 1, times 100.
//        Not applied if that is below 100 or beyond the programme's length (graduates need a human decision).
// Programme: set only when the department has exactly one programme.
import "dotenv/config";
import { pool } from "./src/db/pool.js";

const apply = process.argv[2] === "apply";
const { rows } = await pool.query(`
  SELECT s.id, s.matric_number, s.full_name, s.institution_id, s.department_id, s.current_level, s.programme_id,
         i.short_name AS inst,
         (SELECT name FROM academic_sessions a WHERE a.institution_id = s.institution_id AND a.is_current LIMIT 1) AS session_name
  FROM students s JOIN institutions i ON i.id = s.institution_id
  WHERE s.department_id IS NULL OR s.current_level IS NULL OR s.programme_id IS NULL
  ORDER BY s.matric_number`);
const depts = (await pool.query("SELECT id, institution_id, short_code FROM departments")).rows;
const progs = (await pool.query("SELECT id, department_id, duration_years FROM programmes")).rows;

const plan = [];
for (const s of rows) {
  const parts = s.matric_number.split("/");
  let dept = s.department_id ? depts.find((d) => d.id === s.department_id) : null;
  if (!dept) dept = depts.find((d) => d.institution_id === s.institution_id && parts.some((p) => p.toUpperCase() === String(d.short_code).toUpperCase()));
  const yearPart = parts.find((p) => /^(19|20)\d\d$/.test(p));
  const sessionStart = parseInt((s.session_name || "").match(/(20\d\d)/)?.[1], 10);
  const dprogs = dept ? progs.filter((p) => p.department_id === dept.id) : [];
  const prog = s.programme_id ? progs.find((p) => p.id === s.programme_id) : dprogs.length === 1 ? dprogs[0] : null;
  let level = s.current_level, note = "";
  if (!level) {
    if (yearPart && sessionStart) {
      const lv = (sessionStart - parseInt(yearPart, 10) + 1) * 100;
      const max = (prog?.duration_years || 4) * 100;
      if (lv >= 100 && lv <= max) level = lv; else note = `computed ${lv}L is outside 100-${max}L, left blank`;
    } else note = "no entry year or no current session, left blank";
  }
  plan.push({ id: s.id, matric: s.matric_number, name: s.full_name, department: dept ? dept.short_code : "(none found)",
              level: level ?? "(blank)", programme: prog ? "set" : "(blank)", note,
              _dept: dept?.id, _level: level, _prog: prog?.id });
}
console.table(plan.map(({ id, _dept, _level, _prog, ...r }) => r));
console.log(`${plan.length} students need something. Current-session year used per institution: see session_name in your Settings.`);
if (!apply) { console.log("PREVIEW ONLY. Nothing changed. Run again with 'apply' to write these."); }
else {
  let n = 0;
  for (const p of plan) {
    const r = await pool.query(
      `UPDATE students SET department_id = COALESCE(department_id, $2), current_level = COALESCE(current_level, $3),
         programme_id = COALESCE(programme_id, $4) WHERE id = $1`, [p.id, p._dept || null, p._level || null, p._prog || null]);
    n += r.rowCount;
  }
  console.log(`Updated ${n} students.`);
}
await pool.end();
