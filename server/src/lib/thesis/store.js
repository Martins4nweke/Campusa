// Thesis format checker (2026-11-23): database tables. Created the first time they are needed (and also in
// schema.sql), so the feature works straight after installing.
import { pool } from "../../db/pool.js";

export const THESIS_SQL = `
ALTER TABLE departments ADD COLUMN IF NOT EXISTS thesis_coordinator_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL;
CREATE TABLE IF NOT EXISTS thesis_rule_sets (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id   UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id    UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  programme_id     UUID REFERENCES programmes(id) ON DELETE SET NULL,
  label            TEXT NOT NULL,
  draft            JSONB NOT NULL,
  draft_updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  draft_updated_by UUID REFERENCES staff(id) ON DELETE SET NULL,
  archived         BOOLEAN NOT NULL DEFAULT false,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_thesis_rule_sets_dept ON thesis_rule_sets (department_id) WHERE NOT archived;
CREATE TABLE IF NOT EXISTS thesis_rule_versions (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  rule_set_id       UUID NOT NULL REFERENCES thesis_rule_sets(id) ON DELETE CASCADE,
  version           INTEGER NOT NULL,
  rules             JSONB NOT NULL,
  published_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  published_by_name TEXT,
  published_role    TEXT,
  published_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (rule_set_id, version)
);
CREATE TABLE IF NOT EXISTS thesis_checks (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id   UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id       UUID REFERENCES students(id) ON DELETE CASCADE,
  staff_id         UUID REFERENCES staff(id) ON DELETE CASCADE,
  rule_version_id  UUID NOT NULL REFERENCES thesis_rule_versions(id) ON DELETE CASCADE,
  file_name        TEXT NOT NULL,
  score            INTEGER NOT NULL,
  must_count       INTEGER NOT NULL,
  format_count     INTEGER NOT NULL,
  advice_count     INTEGER NOT NULL,
  report           JSONB NOT NULL,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_thesis_checks_student ON thesis_checks (student_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_thesis_checks_staff ON thesis_checks (staff_id, created_at DESC);
-- Final submissions: the student marks a check as final; the PG/thesis coordinator (or HOD) sees it, can confirm that
-- the copy handed in is the same file (by its fingerprint, file_hash), and confirms or returns it.
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS file_hash TEXT;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS final_at TIMESTAMPTZ;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS review_status TEXT CHECK (review_status IN ('confirmed', 'returned'));
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS review_note TEXT;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS reviewed_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS reviewed_by_name TEXT;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS certificate_code TEXT UNIQUE;
ALTER TABLE thesis_checks ADD COLUMN IF NOT EXISTS certificate_issued_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_thesis_checks_final ON thesis_checks (department_id, final_at DESC) WHERE final_at IS NOT NULL;
`;

let ready = null;
export function ensureThesisTables() {
  if (!ready) {
    ready = pool.query(THESIS_SQL).catch((err) => {
      ready = null; // try again next time
      throw err;
    });
  }
  return ready;
}
