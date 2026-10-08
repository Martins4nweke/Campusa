// Fills a student's missing department, level and programme.
//
// Why this exists: students created from a roster, a lecture/exam join, or
// self sign-up had no department or level, so the fee lookup (which needs
// department + level) failed with "fee not set". This works them out:
//   department: the 3-letter code inside the matric number
//               (PLU/CSC/2023/003 or KFU/2022/CSC/001) matched to the
//               institution's department short codes.
//   level:      (start year of the current academic session) - (entry year
//               in the matric) + 1, times 100. Only set when it falls within
//               100 .. programme length; anything else (graduates, repeaters)
//               is left blank for a person to decide.
//   programme:  only when the department has exactly one programme.
// It never overwrites a value that is already set.
import { pool } from "../db/pool.js";

export async function fillStudentStanding({ institutionId = null, studentId = null } = {}) {
  const students = await pool.query(
    `SELECT s.id, s.institution_id, s.matric_number, s.department_id, s.current_level, s.programme_id
       FROM students s
      WHERE (s.department_id IS NULL OR s.current_level IS NULL OR s.programme_id IS NULL)
        AND ($1::uuid IS NULL OR s.institution_id = $1)
        AND ($2::uuid IS NULL OR s.id = $2)`,
    [institutionId, studentId]
  );
  if (students.rowCount === 0) return { updated: 0, stillMissing: 0 };

  const instIds = [...new Set(students.rows.map((s) => s.institution_id))];
  const depts = (await pool.query("SELECT id, institution_id, short_code FROM departments WHERE institution_id = ANY($1::uuid[])", [instIds])).rows;
  const progs = (await pool.query("SELECT id, department_id, duration_years FROM programmes WHERE institution_id = ANY($1::uuid[])", [instIds])).rows;
  const sess = (await pool.query("SELECT institution_id, name FROM academic_sessions WHERE is_current AND institution_id = ANY($1::uuid[])", [instIds])).rows;
  const sessionStart = {};
  for (const r of sess) sessionStart[r.institution_id] = parseInt((r.name || "").match(/(20\d\d)/)?.[1], 10) || null;

  let updated = 0, stillMissing = 0;
  for (const s of students.rows) {
    const parts = s.matric_number.split("/");
    let deptId = s.department_id;
    if (!deptId) {
      const d = depts.find((x) => x.institution_id === s.institution_id && parts.some((p) => p.toUpperCase() === String(x.short_code || "").toUpperCase()));
      deptId = d?.id || null;
    }
    const dprogs = deptId ? progs.filter((p) => p.department_id === deptId) : [];
    let progId = s.programme_id || (dprogs.length === 1 ? dprogs[0].id : null);
    let level = s.current_level;
    if (!level) {
      const entry = parts.find((p) => /^(19|20)\d\d$/.test(p));
      const start = sessionStart[s.institution_id];
      if (entry && start) {
        const lv = (start - parseInt(entry, 10) + 1) * 100;
        const prog = progs.find((p) => p.id === progId);
        const max = (prog?.duration_years || 4) * 100;
        if (lv >= 100 && lv <= max) level = lv;
      }
    }
    const r = await pool.query(
      `UPDATE students SET department_id = COALESCE(department_id, $2), current_level = COALESCE(current_level, $3), programme_id = COALESCE(programme_id, $4)
        WHERE id = $1 AND (department_id IS DISTINCT FROM COALESCE(department_id, $2) OR current_level IS DISTINCT FROM COALESCE(current_level, $3) OR programme_id IS DISTINCT FROM COALESCE(programme_id, $4))`,
      [s.id, deptId, level || null, progId]
    );
    updated += r.rowCount;
    if (!(s.department_id || deptId) || !(s.current_level || level)) stillMissing++;
  }
  return { updated, stillMissing };
}

export async function countMissingStanding(institutionId) {
  const r = await pool.query(
    "SELECT count(*)::int AS n FROM students WHERE institution_id = $1 AND (department_id IS NULL OR current_level IS NULL)",
    [institutionId]
  );
  return r.rows[0].n;
}
