// Automatic rosters (2026-11-05). For a programme with automatic rosters switched on, every active student of the
// programme is put on the roster of every course in the programme's course list (its own courses and the service
// courses served to it, see routes/programmeLists.js) at the student's level, for the current session (or courses
// with no session). Rules:
// - It only ADDS. Nothing is ever removed: courses a student did not register or did not pass stay on their list.
// - A row already on a roster (uploaded by hand, or archived on purpose) is never changed.
// - Rows it adds are marked source = 'auto'. They never count for signing up (sign-up always needs an email on file).
// - The plan's student limit is respected, the same way roster uploads respect it.
// - Students who are suspended, withdrawn, graduated or applicants are skipped.
import { pool } from "../db/pool.js";
import { makeSeatGuard } from "./planUsage.js";
import { programmeCourses } from "../routes/programmeLists.js";

let ready = null;
export function ensureAutoRosterSchema() {
  if (!ready) {
    ready = (async () => {
      await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS auto_roster BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS auto_roster_nightly BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS auto_roster_synced_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE course_roster ADD COLUMN IF NOT EXISTS source TEXT");
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const ACTIVE = ["active", "on_probation"];

// Sync one or more programmes. Narrow it with studentIds (only those students) or matrics.
// Returns { programmes, added, students, overLimit, message }.
export async function syncAutoRoster({ institutionId, programmeIds = null, studentIds = null, matrics = null, onlyNightly = false } = {}) {
  await ensureAutoRosterSchema();
  const where = ["auto_roster"];
  const params = [];
  if (institutionId) { params.push(institutionId); where.push(`institution_id = $${params.length}`); }
  if (programmeIds) { params.push(programmeIds); where.push(`id = ANY($${params.length}::uuid[])`); }
  if (onlyNightly) where.push("auto_roster_nightly");
  const progs = (await pool.query(`SELECT id, name, institution_id, department_id, exam_name FROM programmes WHERE ${where.join(" AND ")}`, params)).rows;
  let added = 0, studentsTouched = 0, overLimit = 0, message = null;
  for (const p of progs) {
    const cur = (await pool.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1", [p.institution_id])).rows[0];
    const courses = (await programmeCourses(p)).filter((c) => c.level != null && (!c.sessionId || !cur || c.sessionId === cur.id));
    if (!courses.length) continue;
    const sp = [p.id, ACTIVE];
    let extra = "";
    if (studentIds) { sp.push(studentIds); extra += ` AND id = ANY($${sp.length}::uuid[])`; }
    if (matrics) { sp.push(matrics); extra += ` AND matric_number = ANY($${sp.length}::text[])`; }
    const students = (await pool.query(
      `SELECT id, matric_number, full_name, email, current_level FROM students
        WHERE programme_id = $1 AND status = ANY($2::text[]) AND current_level IS NOT NULL${extra}`, sp)).rows;
    if (!students.length) continue;
    const seat = await makeSeatGuard(p.institution_id);
    for (const s of students) {
      const ids = courses.filter((c) => c.level === s.current_level).map((c) => c.id);
      if (!ids.length) continue;
      const ok = await seat(s.matric_number);
      if (!ok.ok) { overLimit++; message = ok.message; continue; }
      const r = await pool.query(
        `INSERT INTO course_roster (course_id, matric_number, full_name, email, source)
         SELECT x, $2, $3, $4, 'auto' FROM unnest($1::uuid[]) AS x
         ON CONFLICT (course_id, matric_number) DO NOTHING`,
        [ids, s.matric_number, s.full_name, s.email || null]);
      added += r.rowCount;
      if (r.rowCount) studentsTouched++;
    }
    await pool.query("UPDATE programmes SET auto_roster_synced_at = now() WHERE id = $1", [p.id]);
  }
  return { programmes: progs.length, added, students: studentsTouched, overLimit, message };
}

// Fire-and-forget hook for places that change a student or a programme's course list. A fault never stops the
// action that triggered it; the nightly sync or "Sync rosters now" catches anything missed.
export function autoRosterSoon(args) {
  syncAutoRoster(args).catch((e) => console.error("[auto-roster] skipped:", e.message));
}

// Programmes a set of courses belongs to (for hooks on course or service changes).
export async function programmesOfDepartments(deptIds) {
  if (!deptIds?.length) return [];
  return (await pool.query("SELECT id FROM programmes WHERE department_id = ANY($1::uuid[])", [deptIds])).rows.map((r) => r.id);
}

// Nightly sync for programmes that asked for it: 02:30 server time, then every 24 hours.
let timer = null;
export function startNightlyAutoRoster() {
  if (timer || process.env.AUTO_ROSTER_NIGHTLY === "off") return;
  const run = () => syncAutoRoster({ onlyNightly: true })
    .then((r) => { if (r.programmes) console.log(`[auto-roster] nightly: ${r.programmes} programme(s), ${r.added} roster place(s) added`); })
    .catch((e) => console.error("[auto-roster] nightly failed:", e.message));
  const now = new Date();
  const next = new Date(now);
  next.setHours(2, 30, 0, 0);
  if (next <= now) next.setDate(next.getDate() + 1);
  timer = setTimeout(() => { run(); timer = setInterval(run, 24 * 60 * 60 * 1000); }, next - now);
  if (timer.unref) timer.unref();
}
