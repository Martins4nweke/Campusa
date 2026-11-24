// Review workspace (2026-11-24): tables, created the first time they are needed (like Msiri).
//  review_projects  one per review: question, settings (reviewers per record, criteria, exclusion reasons, highlight words)
//  review_team      invitation codes and roles (lead or reviewer); the creator is always a lead
//  review_sources   one per imported file (database, register or other source) with its record count
//  review_records   the references; duplicate_of points to the record that was kept; ta_/ft_ hold the stage decisions
//  review_votes     each reviewer's vote per record and stage (title/abstract "ta", full text "ft")
//  review_files     full-text PDFs (package 2), stored in the private "review-files" bucket
//  review_extractions  one data extraction (fields, outcome data, risk-of-bias judgements) per study per extractor;
//                   the lead's chosen version is stored with extractor_kind 'final'
import { pool } from "../../db/pool.js";

const SQL = `
CREATE TABLE IF NOT EXISTS review_projects (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_kind      TEXT NOT NULL CHECK (owner_kind IN ('staff', 'student')),
  owner_id        UUID NOT NULL,
  owner_name      TEXT,
  institution_id  UUID REFERENCES institutions(id) ON DELETE SET NULL,
  title           TEXT NOT NULL,
  question        TEXT,
  settings        JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_projects_owner ON review_projects (owner_kind, owner_id);
CREATE TABLE IF NOT EXISTS review_team (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id    UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  role         TEXT NOT NULL CHECK (role IN ('lead', 'reviewer')),
  invite_code  TEXT UNIQUE,
  note         TEXT,
  member_kind  TEXT,
  member_id    UUID,
  member_name  TEXT,
  joined_at    TIMESTAMPTZ,
  revoked_at   TIMESTAMPTZ,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_team_member ON review_team (member_kind, member_id);
CREATE INDEX IF NOT EXISTS idx_review_team_review ON review_team (review_id);
CREATE TABLE IF NOT EXISTS review_sources (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id   UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  name        TEXT NOT NULL,
  kind        TEXT NOT NULL DEFAULT 'database' CHECK (kind IN ('database', 'register', 'other')),
  filename    TEXT,
  searched_on DATE,
  count       INT NOT NULL DEFAULT 0,
  added_by    TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_sources_review ON review_sources (review_id);
CREATE TABLE IF NOT EXISTS review_records (
  id            BIGSERIAL PRIMARY KEY,
  review_id     UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  source_id     UUID REFERENCES review_sources(id) ON DELETE CASCADE,
  import_pos    INT,
  title         TEXT,
  abstract      TEXT,
  authors       TEXT,
  year          INT,
  journal       TEXT,
  volume        TEXT,
  issue         TEXT,
  pages         TEXT,
  doi           TEXT,
  pmid          TEXT,
  url           TEXT,
  keywords      TEXT,
  doi_key       TEXT,
  title_key     TEXT,
  duplicate_of  BIGINT REFERENCES review_records(id) ON DELETE SET NULL,
  dup_checked   BOOLEAN NOT NULL DEFAULT false,
  ta_decision   TEXT CHECK (ta_decision IN ('include', 'exclude')),
  ta_resolved_by TEXT,
  ft_decision   TEXT CHECK (ft_decision IN ('include', 'exclude', 'not_retrieved')),
  ft_reason     TEXT,
  ft_resolved_by TEXT,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_records_review ON review_records (review_id, id);
CREATE INDEX IF NOT EXISTS idx_review_records_doi ON review_records (review_id, doi_key);
CREATE INDEX IF NOT EXISTS idx_review_records_title ON review_records (review_id, title_key);
CREATE TABLE IF NOT EXISTS review_votes (
  record_id   BIGINT NOT NULL REFERENCES review_records(id) ON DELETE CASCADE,
  review_id   UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  stage       TEXT NOT NULL CHECK (stage IN ('ta', 'ft')),
  voter_kind  TEXT NOT NULL,
  voter_id    UUID NOT NULL,
  voter_name  TEXT,
  vote        TEXT NOT NULL CHECK (vote IN ('include', 'exclude', 'maybe')),
  reason      TEXT,
  note        TEXT,
  at          TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (record_id, stage, voter_kind, voter_id)
);
CREATE INDEX IF NOT EXISTS idx_review_votes_review ON review_votes (review_id, stage);
CREATE INDEX IF NOT EXISTS idx_review_votes_voter ON review_votes (review_id, stage, voter_kind, voter_id, at);
CREATE TABLE IF NOT EXISTS review_files (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id    UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  record_id    BIGINT NOT NULL REFERENCES review_records(id) ON DELETE CASCADE,
  storage_key  TEXT NOT NULL,
  filename     TEXT,
  bytes        INT NOT NULL DEFAULT 0,
  origin       TEXT NOT NULL DEFAULT 'upload' CHECK (origin IN ('upload', 'open_access')),
  source_url   TEXT,
  added_kind   TEXT,
  added_id     UUID,
  added_by     TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_files_record ON review_files (record_id);
CREATE INDEX IF NOT EXISTS idx_review_files_review ON review_files (review_id);
CREATE TABLE IF NOT EXISTS review_extractions (
  record_id       BIGINT NOT NULL REFERENCES review_records(id) ON DELETE CASCADE,
  review_id       UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  extractor_kind  TEXT NOT NULL,
  extractor_id    UUID NOT NULL,
  extractor_name  TEXT,
  data            JSONB NOT NULL DEFAULT '{}'::jsonb,
  outcomes        JSONB NOT NULL DEFAULT '[]'::jsonb,
  rob             JSONB NOT NULL DEFAULT '{}'::jsonb,
  done            BOOLEAN NOT NULL DEFAULT false,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (record_id, extractor_kind, extractor_id)
);
CREATE INDEX IF NOT EXISTS idx_review_extractions_review ON review_extractions (review_id);
-- package 3: a report linked to the main report of the same study (counted and extracted once)
ALTER TABLE review_records ADD COLUMN IF NOT EXISTS study_of BIGINT REFERENCES review_records(id) ON DELETE SET NULL;
-- package 4: saved analysis versions (settings and the full result, so earlier versions stay exactly as they were)
CREATE TABLE IF NOT EXISTS review_analyses (
  id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  review_id    UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  outcome_key  TEXT NOT NULL,
  time_window  TEXT NOT NULL,
  name         TEXT NOT NULL,
  note         TEXT,
  settings     JSONB NOT NULL,
  result       JSONB NOT NULL,
  created_kind TEXT,
  created_id   UUID,
  created_by   TEXT,
  created_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_analyses_review ON review_analyses (review_id, created_at);
`;
let ready = null;
export function ensureReview() {
  if (!ready) ready = pool.query(SQL).catch((e) => ((ready = null), Promise.reject(e)));
  return ready;
}
