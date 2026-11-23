// Msiri (2026-11-23): tables, created the first time they are needed.
//  msiri_trials    one per trial: settings, the secret seed (never sent to recruiters) and its public hash
//  msiri_sequence  the allocation list, one row per slot (stratum, position); "used_at" is filled in package 2
//  msiri_audit     every action, each row chained to the one before by a SHA-256 hash (tamper-evident)
import crypto from "crypto";
import { pool } from "../../db/pool.js";

const SQL = `
CREATE TABLE IF NOT EXISTS msiri_trials (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_kind      TEXT NOT NULL CHECK (owner_kind IN ('staff', 'student')),
  owner_id        UUID NOT NULL,
  institution_id  UUID REFERENCES institutions(id) ON DELETE SET NULL,
  title           TEXT NOT NULL,
  short_name      TEXT,
  registry_id     TEXT,
  settings        JSONB NOT NULL,
  seed            TEXT,
  seed_hash       TEXT,
  sequence_hash   TEXT,
  generated_at    TIMESTAMPTZ,
  status          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'locked', 'closed')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_msiri_trials_owner ON msiri_trials (owner_kind, owner_id);
CREATE TABLE IF NOT EXISTS msiri_sequence (
  trial_id      UUID NOT NULL REFERENCES msiri_trials(id) ON DELETE CASCADE,
  stratum       TEXT NOT NULL,
  stratum_label TEXT,
  position      INTEGER NOT NULL,
  block_no      INTEGER,
  block_size    INTEGER,
  arm           INTEGER NOT NULL,
  kit_code      TEXT,
  envelope_no   TEXT,
  used_at       TIMESTAMPTZ,
  participant   TEXT,
  PRIMARY KEY (trial_id, stratum, position)
);
CREATE TABLE IF NOT EXISTS msiri_audit (
  id          BIGSERIAL PRIMARY KEY,
  trial_id    UUID NOT NULL REFERENCES msiri_trials(id) ON DELETE CASCADE,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  actor_kind  TEXT,
  actor_id    UUID,
  actor_name  TEXT,
  action      TEXT NOT NULL,
  detail      JSONB,
  prev_hash   TEXT,
  hash        TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_msiri_audit_trial ON msiri_audit (trial_id, id);
-- package 2 (2026-11-23): the team (by invitation code) and the participants randomised
CREATE TABLE IF NOT EXISTS msiri_team (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  trial_id     UUID NOT NULL REFERENCES msiri_trials(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('pi', 'recruiter', 'pharmacist', 'assessor', 'monitor')),
  sites        TEXT[] NOT NULL DEFAULT '{}',
  invite_code  TEXT UNIQUE NOT NULL,
  note         TEXT,
  member_kind  TEXT,
  member_id    UUID,
  member_name  TEXT,
  joined_at    TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_msiri_team_member ON msiri_team (member_kind, member_id);
CREATE TABLE IF NOT EXISTS msiri_participants (
  trial_id        UUID NOT NULL REFERENCES msiri_trials(id) ON DELETE CASCADE,
  participant     TEXT NOT NULL,
  stratum         TEXT NOT NULL,
  stratum_label   TEXT,
  position        INTEGER NOT NULL,
  levels          JSONB,
  via             TEXT NOT NULL DEFAULT 'web' CHECK (via IN ('web', 'envelope')),
  envelope_no     TEXT,
  randomised_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  randomised_by   TEXT,
  unblinded_at    TIMESTAMPTZ,
  unblinded_by    TEXT,
  unblind_reason  TEXT,
  PRIMARY KEY (trial_id, participant)
);
`;
let ready = null;
export function ensureMsiri() {
  if (!ready) ready = pool.query(SQL).catch((e) => ((ready = null), Promise.reject(e)));
  return ready;
}

// JSON with keys sorted, so the hash doesn't change when PostgreSQL (jsonb) reorders keys.
export const canon = (x) => (Array.isArray(x) ? `[${x.map(canon).join(",")}]` : x && typeof x === "object" ? `{${Object.keys(x).sort().map((k) => `${JSON.stringify(k)}:${canon(x[k])}`).join(",")}}` : JSON.stringify(x ?? null));

// Add an audit entry chained to the previous one (lock the trial row so two entries can't race).
export async function audit(client, trialId, who, action, detail = {}) {
  detail = JSON.parse(JSON.stringify(detail ?? {})); // drop empty (undefined) fields, exactly as the database will store it
  const prev = (await client.query("SELECT hash FROM msiri_audit WHERE trial_id = $1 ORDER BY id DESC LIMIT 1", [trialId])).rows[0]?.hash || "genesis";
  const at = new Date().toISOString();
  const hash = crypto.createHash("sha256").update(canon([prev, trialId, at, who.kind, who.id, action, detail])).digest("hex");
  await client.query("INSERT INTO msiri_audit (trial_id, at, actor_kind, actor_id, actor_name, action, detail, prev_hash, hash) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)", [trialId, at, who.kind, who.id, who.name, action, detail, prev, hash]);
}
// Re-check the chain: returns { ok, entries, brokenAt }.
export async function verifyAudit(trialId) {
  const rows = (await pool.query("SELECT * FROM msiri_audit WHERE trial_id = $1 ORDER BY id", [trialId])).rows;
  let prev = "genesis";
  for (const r of rows) {
    const at = new Date(r.at).toISOString();
    const h = crypto.createHash("sha256").update(canon([prev, r.trial_id, at, r.actor_kind, r.actor_id, r.action, r.detail])).digest("hex");
    if (r.prev_hash !== prev || r.hash !== h) return { ok: false, entries: rows.length, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, entries: rows.length };
}
