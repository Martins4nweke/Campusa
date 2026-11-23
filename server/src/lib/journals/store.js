// Manuscript checker (2026-11-23): tables. Created the first time they are needed.
//  journals            one row per journal; its requirements are read from the author guidelines once (OpenAI) and
//                      shared by everyone who picks that journal; refreshed after REFRESH_DAYS
//  journal_suggestions corrections people send for everyone; the platform admin approves them
//  manuscript_checks   each check (staff or student), with the report; files are not kept, only a fingerprint
//  journal_ai_spend    what each OpenAI call cost, for the monthly cap (platform_settings 'journal_ai_cap_usd')
import { pool } from "../../db/pool.js";

export const REFRESH_DAYS = 180;

const SQL = `
CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS journals (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name             TEXT NOT NULL,
  issn             TEXT,
  publisher        TEXT,
  homepage         TEXT,
  openalex_id      TEXT UNIQUE,
  requirements     JSONB,
  source_url       TEXT,
  read_at          TIMESTAMPTZ,
  read_status      TEXT NOT NULL DEFAULT 'new' CHECK (read_status IN ('new', 'reading', 'ready', 'failed')),
  read_error       TEXT,
  checks_count     INTEGER NOT NULL DEFAULT 0,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_journals_name ON journals (lower(name));
CREATE INDEX IF NOT EXISTS idx_journals_issn ON journals (issn);
CREATE TABLE IF NOT EXISTS journal_suggestions (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id    UUID NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
  owner_kind    TEXT NOT NULL,
  owner_id      UUID NOT NULL,
  owner_name    TEXT,
  requirements  JSONB NOT NULL,
  note          TEXT,
  status        TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  decided_at    TIMESTAMPTZ,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS manuscript_checks (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id        UUID REFERENCES institutions(id) ON DELETE CASCADE,
  owner_kind            TEXT NOT NULL CHECK (owner_kind IN ('staff', 'student')),
  owner_id              UUID NOT NULL,
  journal_id            UUID NOT NULL REFERENCES journals(id) ON DELETE CASCADE,
  article_type          TEXT,
  requirements          JSONB NOT NULL,
  file_name             TEXT NOT NULL,
  file_hash             TEXT,
  score                 INTEGER NOT NULL,
  must_count            INTEGER NOT NULL,
  format_count          INTEGER NOT NULL,
  advice_count          INTEGER NOT NULL,
  report                JSONB NOT NULL,
  certificate_code      TEXT UNIQUE,
  certificate_issued_at TIMESTAMPTZ,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_manuscript_checks_owner ON manuscript_checks (owner_kind, owner_id, created_at DESC);
CREATE TABLE IF NOT EXISTS journal_ai_spend (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  journal_id  UUID REFERENCES journals(id) ON DELETE SET NULL,
  what        TEXT NOT NULL,
  model       TEXT,
  input_tokens  INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  searches    INTEGER NOT NULL DEFAULT 0,
  cost_usd    NUMERIC NOT NULL DEFAULT 0,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- journal finder (2026-11-23): index lists the platform admin uploads (Scopus, Web of Science, DHET, AJOL), one
-- row per ISSN; and what is known about each journal's indexing from free lookups and "Check" searches.
CREATE TABLE IF NOT EXISTS journal_index_lists (
  list   TEXT NOT NULL,
  issn   TEXT NOT NULL,
  title  TEXT,
  PRIMARY KEY (list, issn)
);
CREATE TABLE IF NOT EXISTS journal_index_uploads (list TEXT PRIMARY KEY, file_name TEXT, rows INTEGER NOT NULL, uploaded_at TIMESTAMPTZ NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS journal_flags (
  issn        TEXT PRIMARY KEY,
  pubmed      BOOLEAN,
  pubmed_at   TIMESTAMPTZ,
  indexing    JSONB,
  indexing_at TIMESTAMPTZ
);
`;

let ready = null;
export function ensureJournalTables() {
  if (!ready) {
    ready = pool.query(SQL).catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export async function monthSpend() {
  await ensureJournalTables();
  const r = await pool.query("SELECT coalesce(sum(cost_usd), 0)::float AS usd, count(*)::int AS calls FROM journal_ai_spend WHERE created_at >= date_trunc('month', now())");
  return r.rows[0];
}
export async function spendCap() {
  await ensureJournalTables();
  const v = (await pool.query("SELECT value FROM platform_settings WHERE key = 'journal_ai_cap_usd'")).rows[0]?.value;
  return typeof v === "number" && v >= 0 ? v : 20;
}
export async function setSpendCap(usd) {
  await ensureJournalTables();
  await pool.query(
    `INSERT INTO platform_settings (key, value, updated_at) VALUES ('journal_ai_cap_usd', $1, now())
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
    [JSON.stringify(Number(usd))]
  );
}
