// Ossevia validation study (2026-11-10, stage 96): forms the research team fills in (not participants).
// Moderators, observers and testers sign in with an ordinary Ossevia account whose email the platform admin has added to the team.
// They see research codes and groups only, never names or emails of participants.
import { pool } from "../db/pool.js";
import { ensureFormTables } from "./researchForms.js";

export const TASKS = [
  "Create an account and sign in",
  "Find a named structure and show its label",
  "Rotate, isolate or hide layers",
  "Open a dissection view and step through it",
  "Write a note and keep the 3D view beside it",
  "Start a live lecture and share the join link",
  "Join a live lecture as a student on a phone",
  "Download for offline use, then open a 3D view offline",
];
const ROLES = ["moderator", "observer", "tester"];
export const TECH_PROFILES = ["Mid-range Android phone", "Low-end laptop", "Current laptop"];
export const TECH_CONNECTIONS = ["Typical mobile connection", "Throttled slow connection", "Offline"];

const t = (v, n = 1500) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);
const int = (v, lo, hi) => { const n = Math.round(Number(v)); return v !== "" && v != null && Number.isFinite(n) && n >= lo && n <= hi ? n : null; };
const num = (v, lo, hi) => { const n = Number(v); return v !== "" && v != null && Number.isFinite(n) && n >= lo && n <= hi ? Math.round(n * 10) / 10 : null; };
const pick = (v, list) => (list.includes(v) ? v : null);

let ready = null;
export function ensureTeamTables() {
  if (!ready) {
    ready = (async () => {
      await ensureFormTables();
      await pool.query(`CREATE TABLE IF NOT EXISTS research_team (
        email    TEXT PRIMARY KEY,
        name     TEXT NOT NULL,
        role     TEXT NOT NULL CHECK (role IN ('moderator','observer','tester')),
        added_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS research_team_records (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        kind           TEXT NOT NULL CHECK (kind IN ('task','observation','tech')),
        application_id UUID REFERENCES research_applications(id) ON DELETE CASCADE,
        entry_key      TEXT NOT NULL,
        data           JSONB NOT NULL DEFAULT '{}',
        entered_by     TEXT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (kind, entry_key)
      )`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// ---- Who is on the team (platform admin) ----
export async function listTeam() {
  await ensureTeamTables();
  return (await pool.query("SELECT email, name, role, added_at FROM research_team ORDER BY added_at")).rows;
}
export async function addMember({ email, name, role }) {
  await ensureTeamTables();
  const e = t(email, 160).toLowerCase();
  if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(e)) throw Object.assign(new Error("Please enter a valid email."), { status: 400 });
  if (!t(name, 120)) throw Object.assign(new Error("Please enter the person's name."), { status: 400 });
  if (!ROLES.includes(role)) throw Object.assign(new Error("Choose moderator, observer or tester."), { status: 400 });
  await pool.query("INSERT INTO research_team (email, name, role) VALUES ($1,$2,$3) ON CONFLICT (email) DO UPDATE SET name = EXCLUDED.name, role = EXCLUDED.role", [e, t(name, 120), role]);
}
export async function removeMember(email) {
  await ensureTeamTables();
  await pool.query("DELETE FROM research_team WHERE email = $1", [t(email, 160).toLowerCase()]);
}
// The member for a signed-in study account (email must be verified), or null.
export async function memberFor(studyUserId) {
  await ensureTeamTables();
  const u = (await pool.query("SELECT email, email_verified FROM study_users WHERE id = $1", [studyUserId])).rows[0];
  if (!u || !u.email_verified) return null;
  return (await pool.query("SELECT email, name, role FROM research_team WHERE email = $1", [String(u.email).toLowerCase()])).rows[0] || null;
}

// ---- What a member sees: codes only ----
export async function participantsForTeam() {
  await ensureTeamTables();
  const r = await pool.query("SELECT id, research_code, track, group_key, phase FROM research_applications WHERE status = 'approved' AND track = 'lecturer' ORDER BY research_code");
  return r.rows.map((x) => ({ id: x.id, code: x.research_code, group: x.group_key, phase: x.phase ?? 2 }));
}

// ---- Cleaning ----
export function cleanTask(raw = {}) {
  const a = raw || {};
  return {
    success: pick(a.success, ["done", "hint", "not-done"]),
    seconds: int(a.seconds, 0, 3600),
    errors: int(a.errors, 0, 99),
    help: pick(a.help, ["yes", "no"]),
    ease: int(a.ease, 1, 7),
    notes: t(a.notes, 600),
  };
}
export function cleanObservation(raw = {}) {
  const a = raw || {};
  return {
    date: /^\d{4}-\d{2}-\d{2}$/.test(String(a.date || "")) ? a.date : null,
    features: t(a.features), minutesOssevia: int(a.minutesOssevia, 0, 600), minutesSession: int(a.minutesSession, 0, 600),
    participation: t(a.participation), problems: t(a.problems), confusion: t(a.confusion), studentRemarks: t(a.studentRemarks),
  };
}
export function cleanTech(raw = {}) {
  const a = raw || {};
  return {
    build: t(a.build, 80), profile: pick(a.profile, TECH_PROFILES), connection: pick(a.connection, TECH_CONNECTIONS),
    device: t(a.device, 120), secondsFirst3D: num(a.secondsFirst3D, 0, 600), smoothness: pick(a.smoothness, ["smooth", "slight-lag", "unusable"]), fps: num(a.fps, 0, 240),
    offlineMB: num(a.offlineMB, 0, 100000), offlineSeconds: num(a.offlineSeconds, 0, 36000), offlineResult: pick(a.offlineResult, ["completed", "failed", "not-tested"]),
    drop: pick(a.drop, ["kept-working", "warned-clearly", "failed", "not-tested"]), errors: t(a.errors), notes: t(a.notes),
  };
}

export async function saveRecord({ kind, applicationId = null, entryKey, data, by }) {
  await ensureTeamTables();
  if (kind !== "tech") {
    const ok = (await pool.query("SELECT 1 FROM research_applications WHERE id = $1 AND track = 'lecturer'", [applicationId])).rows[0];
    if (!ok) throw Object.assign(new Error("Pick a participant first."), { status: 400 });
  }
  const key = kind === "tech" ? entryKey : `${applicationId}:${entryKey}`;
  await pool.query(
    `INSERT INTO research_team_records (kind, application_id, entry_key, data, entered_by) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (kind, entry_key) DO UPDATE SET data = EXCLUDED.data, updated_at = now(), entered_by = EXCLUDED.entered_by`,
    [kind, applicationId, key, JSON.stringify(data), by]
  );
}
export async function deleteRecord(kind, applicationId, entryKey) {
  await ensureTeamTables();
  const key = kind === "tech" ? entryKey : `${applicationId}:${entryKey}`;
  await pool.query("DELETE FROM research_team_records WHERE kind = $1 AND entry_key = $2", [kind, key]);
}
export async function recordsFor(applicationId) {
  await ensureTeamTables();
  const rows = (await pool.query("SELECT kind, entry_key, data FROM research_team_records WHERE application_id = $1 ORDER BY created_at", [applicationId])).rows;
  return {
    tasks: Object.fromEntries(rows.filter((r) => r.kind === "task").map((r) => [r.entry_key.split(":")[1], r.data])),
    observations: rows.filter((r) => r.kind === "observation").map((r) => ({ key: r.entry_key.split(":")[1], ...r.data })),
  };
}
export async function techRecords() {
  await ensureTeamTables();
  return (await pool.query("SELECT entry_key, data FROM research_team_records WHERE kind = 'tech' ORDER BY created_at")).rows.map((r) => ({ key: r.entry_key, ...r.data }));
}
export async function allTeamRecords() {
  await ensureTeamTables();
  return (await pool.query("SELECT r.kind, r.entry_key, r.data, r.entered_by, a.research_code, a.group_key FROM research_team_records r LEFT JOIN research_applications a ON a.id = r.application_id ORDER BY r.created_at")).rows;
}
