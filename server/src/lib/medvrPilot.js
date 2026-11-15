// 3D lab pilot (2026-11-05, stage 90). The platform admin runs a pilot at an institution: named students may use the
// 3D lab while it stays closed to everyone else, with their camera checking that they are the one using it.
// Privacy by design, for any country's data protection law:
// - Consent covers exactly what is done. Stage 90 checks presence only (no face / more than one face), not identity.
//   The identity check (stage 91) raises CONSENT_VERSION so every student is asked to agree again.
// - Nothing starts until the platform admin confirms a data protection impact assessment (or local equivalent) is done.
// - Each student gives explicit, recorded consent first, and can withdraw (and have their data deleted) in one click.
// - Faces are checked in the student's own browser. No video is recorded or sent. In this stage only events are kept
//   (no face, two faces); face templates and lock snapshots come with the identity check (stage 91).
// - Ending the pilot, removing a student or a student withdrawing deletes their pilot data except a minimal log.
import { pool } from "../db/pool.js";

export const CONSENT_VERSION = 1;
// Lecturers in a pilot (2026-11-15): the same pilot, privacy settings, consent, invitation, survey and log as students,
// but no camera check. They only matter while Ossevia is closed to the institution's staff.
export const STAFF_CONSENT_VERSION = 1;
export const DEFAULT_STAFF_CONSENT = [
  "During this pilot, you are one of a few lecturers allowed to use the 3D lab while it is closed to other staff.",
  "There is no camera check for lecturers. Nothing is recorded from your camera or microphone for the pilot.",
  "The platform administrator can see when you were added, when you agreed and when you left the pilot.",
  "You may be invited to answer a short anonymous survey about your experience. You can decline.",
  "Please do not share your access or your sign-in with anyone else.",
  "You can leave the pilot at any time with \"Leave the pilot\". Your pilot records are then deleted, except a short note that you took part.",
].join("\n");
export const DEFAULT_RETENTION_DAYS = 30;
export const DEFAULT_CONSENT = [
  "During this pilot, the 3D lab is only for you. While you use it, your camera checks that someone is at the screen and whether anyone else is in view.",
  "The check runs in your own browser. It does not recognise who you are. No video or photo is recorded or sent anywhere.",
  "If no face is seen, or your camera stops or is switched off, the lab pauses until you are back. If someone else is in view, you will see a reminder.",
  "The first time, your device downloads a small face-detection tool (a few megabytes). The lab needs the internet while you are in the pilot, so the check can run.",
  "You may be invited to answer a short anonymous survey about your experience. You can decline.",
  "Your institution and the platform administrator can see when these things happened, but never see your camera.",
  "You can leave the pilot at any time with \"Leave the pilot\". Your pilot data is then deleted.",
].join("\n");

let ready = null;
export function ensurePilotSchema() {
  if (!ready) {
    ready = (async () => {
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS medvr_pilot_on BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS medvr_pilot_settings JSONB NOT NULL DEFAULT '{}'::jsonb");
      await pool.query(`CREATE TABLE IF NOT EXISTS medvr_pilot_students (
        institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        student_id      UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        status          TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'locked', 'withdrawn')),
        added_by        UUID REFERENCES staff(id) ON DELETE SET NULL,
        added_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        consent_at      TIMESTAMPTZ,
        consent_version INTEGER,
        withdrawn_at    TIMESTAMPTZ,
        locked_at       TIMESTAMPTZ,
        lock_reason     TEXT,
        PRIMARY KEY (institution_id, student_id)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS medvr_pilot_events (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        student_id     UUID REFERENCES students(id) ON DELETE SET NULL,
        matric_number  TEXT,
        kind           TEXT NOT NULL,
        detail         JSONB,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS idx_medvr_pilot_events_inst ON medvr_pilot_events(institution_id, created_at DESC)");
      await pool.query(`CREATE TABLE IF NOT EXISTS medvr_pilot_staff (
        institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        staff_id        UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
        status          TEXT NOT NULL DEFAULT 'invited' CHECK (status IN ('invited', 'active', 'withdrawn')),
        added_by        UUID REFERENCES staff(id) ON DELETE SET NULL,
        added_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
        consent_at      TIMESTAMPTZ,
        consent_version INTEGER,
        withdrawn_at    TIMESTAMPTZ,
        invite_notice   BOOLEAN NOT NULL DEFAULT false,
        invite_email    BOOLEAN NOT NULL DEFAULT false,
        invited_at      TIMESTAMPTZ,
        reminded_at     TIMESTAMPTZ,
        notice_title    TEXT,
        notice_body     TEXT,
        notice_at       TIMESTAMPTZ,
        PRIMARY KEY (institution_id, staff_id)
      )`);
      await pool.query("ALTER TABLE medvr_pilot_events ADD COLUMN IF NOT EXISTS staff_id UUID REFERENCES staff(id) ON DELETE SET NULL");
      await pool.query("ALTER TABLE medvr_pilot_events ADD COLUMN IF NOT EXISTS staff_email TEXT");
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

export function pilotSettings(raw) {
  const s = raw || {};
  const days = Number(s.retentionDays);
  return {
    dpiaDone: !!s.dpiaDone,
    dpiaNote: String(s.dpiaNote || "").slice(0, 300),
    country: String(s.country || "").slice(0, 80),
    contact: String(s.contact || "").slice(0, 200),
    retentionDays: Number.isInteger(days) && days >= 1 && days <= 365 ? days : DEFAULT_RETENTION_DAYS,
    consentText: String(s.consentText || "").slice(0, 4000),
    staffConsentText: String(s.staffConsentText || "").slice(0, 4000),
    snapshots: s.snapshots !== false,
    surveyId: /^[0-9a-f-]{36}$/i.test(String(s.surveyId || "")) ? String(s.surveyId) : "",
    surveyWeeks: Number.isInteger(Number(s.surveyWeeks)) && Number(s.surveyWeeks) >= 1 && Number(s.surveyWeeks) <= 52 ? Number(s.surveyWeeks) : null,
  };
}

// The same pilot log, for a lecturer (kept by email address, as students are by matric number).
export async function logStaffPilotEvent(institutionId, staffId, kind, detail = null) {
  const e = staffId ? (await pool.query("SELECT email FROM staff WHERE id = $1", [staffId])).rows[0]?.email || null : null;
  await pool.query("INSERT INTO medvr_pilot_events (institution_id, staff_id, staff_email, kind, detail) VALUES ($1,$2,$3,$4,$5)",
    [institutionId, staffId, e, kind, detail ? JSON.stringify(detail) : null]);
}

export async function logPilotEvent(institutionId, studentId, kind, detail = null) {
  const m = studentId ? (await pool.query("SELECT matric_number FROM students WHERE id = $1", [studentId])).rows[0]?.matric_number || null : null;
  await pool.query("INSERT INTO medvr_pilot_events (institution_id, student_id, matric_number, kind, detail) VALUES ($1,$2,$3,$4,$5)",
    [institutionId, studentId, m, kind, detail ? JSON.stringify(detail) : null]);
}

// Old events are deleted after the institution's retention period (run on each pilot page load and nightly-ish).
export async function purgeOldPilotEvents() {
  await ensurePilotSchema();
  await pool.query(
    `DELETE FROM medvr_pilot_events e USING institutions i
      WHERE i.id = e.institution_id
        AND e.created_at < now() - make_interval(days => COALESCE(NULLIF(i.medvr_pilot_settings->>'retentionDays', '')::int, $1))
        AND e.kind IN ('no_face', 'two_faces', 'monitor_unavailable', 'camera_lost')`, [DEFAULT_RETENTION_DAYS]);
}

// Which surveys may this person be shown? A survey linked to a pilot (in the pilot's settings) is shown only to that
// pilot's students who agreed to take part, and, when the pilot sets "N weeks after agreeing", only once their own N weeks
// are up. Staff and everyone else never see it. Surveys not linked to any pilot are unchanged.
// uP and iP are the SQL parameter names for the student's id and institution id (e.g. "$2", "$3").
export function surveyAudienceSql(kind, uP, iP) {
  // Lecturers in a pilot who agreed see the pilot's survey (when it is also meant for staff), on the same timing rule.
  if (kind === "staff") {
    return `AND (
    NOT EXISTS (SELECT 1 FROM institutions pi WHERE pi.medvr_pilot_settings->>'surveyId' = s.id::text)
    OR EXISTS (SELECT 1 FROM institutions pi JOIN medvr_pilot_staff pst ON pst.institution_id = pi.id
      WHERE pi.medvr_pilot_settings->>'surveyId' = s.id::text AND pst.staff_id = ${uP} AND pst.consent_at IS NOT NULL AND pst.status <> 'withdrawn'
        AND (NULLIF(pi.medvr_pilot_settings->>'surveyWeeks', '')::int IS NULL
             OR pst.consent_at + make_interval(days => 7 * NULLIF(pi.medvr_pilot_settings->>'surveyWeeks', '')::int) <= now()))
  )`;
  }
  if (kind !== "student") return "AND NOT EXISTS (SELECT 1 FROM institutions pi WHERE pi.medvr_pilot_settings->>'surveyId' = s.id::text)";
  return `AND (
    NOT EXISTS (SELECT 1 FROM institutions pi WHERE pi.medvr_pilot_settings->>'surveyId' = s.id::text)
    OR EXISTS (SELECT 1 FROM institutions pi JOIN medvr_pilot_students ps ON ps.institution_id = pi.id
      WHERE pi.medvr_pilot_settings->>'surveyId' = s.id::text AND pi.id = ${iP} AND ps.student_id = ${uP} AND ps.consent_at IS NOT NULL
        AND (NULLIF(pi.medvr_pilot_settings->>'surveyWeeks', '')::int IS NULL
             OR ps.consent_at + make_interval(days => 7 * NULLIF(pi.medvr_pilot_settings->>'surveyWeeks', '')::int) <= now()))
  )`;
}

// Is a pilot running at this institution (switched on, and its impact assessment confirmed)? While it runs, the pilot decides which
// students may use the 3D lab: only the named students, whatever the institution's open or closed switch says.
export async function pilotRunning(institutionId) {
  await ensurePilotSchema();
  const inst = (await pool.query("SELECT medvr_pilot_on, medvr_pilot_settings FROM institutions WHERE id = $1", [institutionId])).rows[0];
  return !!inst && !!inst.medvr_pilot_on && pilotSettings(inst.medvr_pilot_settings).dpiaDone;
}

// For a student at an institution whose 3D lab is closed to students, or that is running a pilot: is a pilot letting them in?
// Returns null (not in a pilot), or { allowed, reason, consented, settings }.
export async function pilotAccessFor(institutionId, studentId) {
  await ensurePilotSchema();
  const inst = (await pool.query("SELECT medvr_pilot_on, medvr_pilot_settings FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!inst || !inst.medvr_pilot_on) return null;
  const settings = pilotSettings(inst.medvr_pilot_settings);
  if (!settings.dpiaDone) return null;
  const row = (await pool.query("SELECT status, consent_at, consent_version FROM medvr_pilot_students WHERE institution_id = $1 AND student_id = $2", [institutionId, studentId])).rows[0];
  if (!row || row.status === "withdrawn") return null;
  if (row.status === "locked") return { allowed: false, reason: "pilot_locked", consented: true, settings };
  const consented = !!row.consent_at && row.consent_version === CONSENT_VERSION;
  return { allowed: true, consented, settings };
}

// For a lecturer at an institution whose 3D lab is closed to staff: is the pilot letting them in?
// Returns null (not in a running pilot), or { allowed: true, consented, settings }. No camera, so never paused.
export async function staffPilotAccessFor(institutionId, staffId) {
  await ensurePilotSchema();
  const inst = (await pool.query("SELECT medvr_pilot_on, medvr_pilot_settings FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!inst || !inst.medvr_pilot_on) return null;
  const settings = pilotSettings(inst.medvr_pilot_settings);
  if (!settings.dpiaDone) return null;
  const row = (await pool.query("SELECT status, consent_at, consent_version FROM medvr_pilot_staff WHERE institution_id = $1 AND staff_id = $2", [institutionId, staffId])).rows[0];
  if (!row || row.status === "withdrawn") return null;
  const consented = !!row.consent_at && row.consent_version === STAFF_CONSENT_VERSION;
  return { allowed: true, consented, settings };
}
