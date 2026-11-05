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

// 2026-11-02: a student's level is what THEY say when they sign up (or what staff set), never worked out from the
// year in the matric number (that guess was wrong for repeaters, deferrals and professional programmes).
// professional_stage = which professional exam block they are in (1 = 1st DPT / 1st MBBS ...), level_source says who set the level.
let standingReady = null;
export function ensureStandingColumns() {
  standingReady ??= (async () => {
    await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS professional_stage INTEGER");
    await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS level_source TEXT");
    await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS exam_name TEXT");
    // The first and last professional exam number this programme has (e.g. 2 to 5 for a medical school). Blank = no exam numbers.
    await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS exam_first INTEGER");
    await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS exam_last INTEGER");
    // Streams (batches) of a programme: each has its own year of study and professional exam stage; the HOD moves a whole stream forward.
    await pool.query(`CREATE TABLE IF NOT EXISTS programme_streams (
      id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id     UUID NOT NULL,
      programme_id       UUID NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
      name               TEXT NOT NULL,
      level              INTEGER NOT NULL,
      professional_stage INTEGER,
      created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (programme_id, name)
    )`);
    await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS stream_id UUID REFERENCES programme_streams(id) ON DELETE SET NULL");
  })().catch((e) => {
    standingReady = null;
    throw e;
  });
  return standingReady;
}
const ORD = ["", "1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];
export const ordinal = (n) => ORD[n] || `${n}th`;
// "2nd DPT" - only when the student has a stage and the programme has an exam name.
export const examLabel = (stage, examName) => (stage && examName ? `${ordinal(Number(stage))} ${examName}` : null);
export const validLevel = (v) => Number.isInteger(Number(v)) && Number(v) >= 100 && Number(v) <= 900 && Number(v) % 100 === 0;
export const validStage = (v) => Number.isInteger(Number(v)) && Number(v) >= 1 && Number(v) <= 12;
// The programmes a student can choose from: their department's (found from the department on their record or the code
// inside the matric number); when the department is not known, the institution's programmes.
export async function programmeChoices(institutionId, { departmentId = null, matric = "" } = {}) {
  let dept = departmentId;
  if (!dept && matric) {
    const parts = String(matric).split("/");
    const ds = (await pool.query("SELECT id, short_code FROM departments WHERE institution_id = $1", [institutionId])).rows;
    dept = ds.find((d) => parts.some((p) => p.toUpperCase() === String(d.short_code || "").toUpperCase()))?.id || null;
  }
  const cols = "id, name, exam_name, exam_first, exam_last, department_id";
  const r = dept
    ? await pool.query(`SELECT ${cols} FROM programmes WHERE institution_id = $1 AND department_id = $2 ORDER BY name`, [institutionId, dept])
    : await pool.query(`SELECT ${cols} FROM programmes WHERE institution_id = $1 ORDER BY name LIMIT 500`, [institutionId]);
  return r.rows;
}
export const choiceOut = (p) => ({ id: p.id, name: p.name, departmentId: p.department_id, examName: p.exam_name ?? null, examFirst: p.exam_first ?? null, examLast: p.exam_last ?? null });

// A programme's exam numbers: both set, whole numbers from 1 to 12, first not after last. Returns { first, last } (nulls = none) or { error }.
export function parseExamRange(first, last) {
  const blank = (v) => v === undefined || v === null || v === "";
  if (blank(first) && blank(last)) return { first: null, last: null };
  if (blank(first) || blank(last)) return { error: "Give both the first and the last professional exam number, or leave both blank." };
  const a = Number(first), b = Number(last);
  if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b > 12 || a > b) return { error: "Professional exam numbers must be whole numbers from 1 to 12, with the first not after the last." };
  return { first: a, last: b };
}
// Is this exam number allowed for a programme row that carries exam_first / exam_last? No range set = no exam numbers at all.
export function stageAllowed(stage, row) {
  if (stage === null || stage === undefined || stage === "") return true;
  if (!row || row.exam_first == null || row.exam_last == null) return true; // programme not set up for exam numbers: keep what is given
  return Number(stage) >= row.exam_first && Number(stage) <= row.exam_last;
}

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
    const level = s.current_level; // never guessed from the matric number any more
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