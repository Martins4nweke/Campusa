// 3D lab on/off per institution (2026-11-05), set by the platform admin: one switch for students, one for staff.
// A closed switch overrides every plan (institution, department or the person's own) and no free trial starts.
// Platform admins are never blocked. Ossevia Study accounts (no institution) are not affected.
// NULL on an institution means "use the platform default"; existing institutions were set explicitly to open the
// first time this ran, so turning it on changed nothing until the platform admin closed something.
import { pool } from "../db/pool.js";

let ready = null;
export function ensureMedvrSwitch() {
  if (!ready) {
    ready = (async () => {
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS medvr_students_open BOOLEAN");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS medvr_staff_open BOOLEAN");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS medvr_switch_changed_at TIMESTAMPTZ");
      await pool.query("CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())");
      const first = await pool.query("INSERT INTO platform_settings (key, value) VALUES ('medvr_switch_initialised', 'true') ON CONFLICT (key) DO NOTHING RETURNING key");
      if (first.rowCount) {
        await pool.query("UPDATE institutions SET medvr_students_open = COALESCE(medvr_students_open, true), medvr_staff_open = COALESCE(medvr_staff_open, true)");
      }
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// Defaults for institutions created later: students closed, staff open, until the platform admin changes them.
export async function medvrDefaults() {
  await ensureMedvrSwitch();
  const v = (await pool.query("SELECT value FROM platform_settings WHERE key = 'medvr_defaults'")).rows[0]?.value || {};
  return { students: v.students === true, staff: v.staff !== false };
}

export async function setMedvrDefaults({ students, staff }) {
  await ensureMedvrSwitch();
  await pool.query(
    `INSERT INTO platform_settings (key, value, updated_at) VALUES ('medvr_defaults', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify({ students: !!students, staff: !!staff })]);
}

// Is the 3D lab open for this kind of person ("student" or "staff") at this institution?
export async function medvrOpenFor(institutionId, kind) {
  if (!institutionId) return true;
  await ensureMedvrSwitch();
  const r = (await pool.query("SELECT medvr_students_open, medvr_staff_open FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!r) return true;
  const val = kind === "staff" ? r.medvr_staff_open : r.medvr_students_open;
  if (val !== null && val !== undefined) return val;
  const d = await medvrDefaults();
  return kind === "staff" ? d.staff : d.students;
}
