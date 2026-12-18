-- Campusa — core schema (Postgres)
-- Institution-scoped, cohort-aware, retention-enforced. Columns tagged
-- NEXT are structural groundwork for a feature this build's server
-- exposes no endpoint for yet (staff auth/dashboard) — see README.

-- ============================================================
-- One-time rename: "examiner" -> "staff" (see DECISIONS.md "Examiner
-- -> staff rename: the platform now covers more than exam
-- invigilation"). Everything below this block is already written in
-- terms of the new names, so a FRESH database simply creates
-- `staff`/`staff_id`/etc. directly and every guard here is a no-op —
-- these only do real work against an EXISTING deployment that still
-- has the old names on disk. Deliberately a clean cut, not a
-- dual-name transition period (confirmed with Uchay): once this runs,
-- old JWTs (`req.examiner`/`examinerId` shaped) and any client still
-- calling `/examiner/*` stop working — everyone just signs back in.
-- ============================================================
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'examiners')
     AND NOT EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'staff') THEN
    ALTER TABLE examiners RENAME TO staff;
  END IF;
END $$;

-- Column renames — every column whose OWN name (not just the thing it
-- references) carried "examiner". A plain FK column like
-- `coordinator_id` or `created_by` that merely REFERENCES examiners(id)
-- needs no rename here: renaming the table above already keeps those
-- working, since Postgres tracks foreign keys by object id, not by
-- name.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'course_invigilators' AND column_name = 'examiner_id') THEN
    ALTER TABLE course_invigilators RENAME COLUMN examiner_id TO staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'exam_chat_messages' AND column_name = 'examiner_id') THEN
    ALTER TABLE exam_chat_messages RENAME COLUMN examiner_id TO staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'lecture_chat_messages' AND column_name = 'examiner_id') THEN
    ALTER TABLE lecture_chat_messages RENAME COLUMN examiner_id TO staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'exam_session_chat_messages' AND column_name = 'examiner_id') THEN
    ALTER TABLE exam_session_chat_messages RENAME COLUMN examiner_id TO staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'course_chat_messages' AND column_name = 'examiner_id') THEN
    ALTER TABLE course_chat_messages RENAME COLUMN examiner_id TO staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'chat_reads' AND column_name = 'examiner_id') THEN
    ALTER TABLE chat_reads RENAME COLUMN examiner_id TO staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'accounts_head_examiner_id') THEN
    ALTER TABLE institutions RENAME COLUMN accounts_head_examiner_id TO accounts_head_staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'faculties' AND column_name = 'dean_examiner_id') THEN
    ALTER TABLE faculties RENAME COLUMN dean_examiner_id TO dean_staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'departments' AND column_name = 'head_examiner_id') THEN
    ALTER TABLE departments RENAME COLUMN head_examiner_id TO head_staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'exams_records_offices' AND column_name = 'head_examiner_id') THEN
    ALTER TABLE exams_records_offices RENAME COLUMN head_examiner_id TO head_staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'result_appeals' AND column_name = 'raised_by_examiner_id') THEN
    ALTER TABLE result_appeals RENAME COLUMN raised_by_examiner_id TO raised_by_staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'result_appeals' AND column_name = 'resolved_by_examiner_id') THEN
    ALTER TABLE result_appeals RENAME COLUMN resolved_by_examiner_id TO resolved_by_staff_id;
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'audit_log' AND column_name = 'actor_examiner_id') THEN
    ALTER TABLE audit_log RENAME COLUMN actor_examiner_id TO actor_staff_id;
  END IF;
END $$;

ALTER INDEX IF EXISTS idx_chat_reads_examiner_thread RENAME TO idx_chat_reads_staff_thread;

-- `sender_kind`/`reader_kind` store 'examiner'/'student' as a literal
-- discriminator VALUE, not just a column name — a plain column rename
-- above doesn't touch stored row data, so existing rows are updated
-- explicitly here, and their CHECK constraints (which pin the allowed
-- values) are dropped and recreated below to match. The dropped
-- constraint's actual name is found dynamically rather than guessed,
-- since Postgres' default naming for an inline/table-level CHECK isn't
-- guaranteed — safer than assuming a specific auto-generated name.
DO $$
DECLARE
  r RECORD;
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['lecture_chat_messages', 'exam_session_chat_messages', 'chat_reads']
  LOOP
    IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = t) THEN
      -- Drop the old CHECK constraints BEFORE touching the data: they
      -- only allow 'examiner'/'student', so updating rows to 'staff'
      -- first would trip them immediately.
      FOR r IN
        SELECT conname FROM pg_constraint
        WHERE conrelid = t::regclass AND contype = 'c'
          AND pg_get_constraintdef(oid) ILIKE '%examiner%'
      LOOP
        EXECUTE format('ALTER TABLE %I DROP CONSTRAINT %I', t, r.conname);
      END LOOP;
      IF t = 'chat_reads' THEN
        EXECUTE format('UPDATE %I SET reader_kind = ''staff'' WHERE reader_kind = ''examiner''', t);
      ELSE
        EXECUTE format('UPDATE %I SET sender_kind = ''staff'' WHERE sender_kind = ''examiner''', t);
      END IF;
    END IF;
  END LOOP;
END $$;

-- Each guarded by table existence too — on a FRESH database none of
-- these three tables exist yet at this point in the file (they're
-- created further down), so an unconditional ALTER TABLE here would
-- fail with "relation does not exist", not just harmlessly no-op.
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'lecture_chat_messages') THEN
    ALTER TABLE lecture_chat_messages DROP CONSTRAINT IF EXISTS lecture_chat_messages_sender_kind_check;
    ALTER TABLE lecture_chat_messages ADD CONSTRAINT lecture_chat_messages_sender_kind_check CHECK (sender_kind IN ('staff', 'student'));
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'exam_session_chat_messages') THEN
    ALTER TABLE exam_session_chat_messages DROP CONSTRAINT IF EXISTS exam_session_chat_messages_sender_kind_check;
    ALTER TABLE exam_session_chat_messages ADD CONSTRAINT exam_session_chat_messages_sender_kind_check CHECK (sender_kind IN ('staff', 'student'));
  END IF;
  IF EXISTS (SELECT 1 FROM information_schema.tables WHERE table_name = 'chat_reads') THEN
    ALTER TABLE chat_reads DROP CONSTRAINT IF EXISTS chat_reads_reader_kind_check;
    ALTER TABLE chat_reads ADD CONSTRAINT chat_reads_reader_kind_check CHECK (reader_kind IN ('staff', 'student'));
    ALTER TABLE chat_reads DROP CONSTRAINT IF EXISTS chat_reads_reader_scope_check;
    ALTER TABLE chat_reads ADD CONSTRAINT chat_reads_reader_scope_check CHECK (
      (reader_kind = 'staff' AND staff_id IS NOT NULL AND student_id IS NULL)
      OR (reader_kind = 'student' AND student_id IS NOT NULL AND staff_id IS NULL)
    );
  END IF;
END $$;
-- ============================================================
-- End one-time rename block — everything below is the ordinary schema,
-- already expressed in terms of the new names.
-- ============================================================

CREATE TABLE IF NOT EXISTS institutions (
  id                        UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  name                      TEXT NOT NULL UNIQUE,
  short_name                TEXT,
  -- Retention policy (see DECISIONS.md). Snapshot/video media is purged
  -- this many days after an exam's grade is finalized + appeal window
  -- closes; a flagged session under active dispute holds until resolved
  -- plus this buffer, then deletes on the same schedule.
  snapshot_retention_days   INTEGER NOT NULL DEFAULT 45,
  flagged_hold_buffer_days  INTEGER NOT NULL DEFAULT 14,
  -- Lecturer self-registration (see DECISIONS.md "Lecturer self-
  -- registration"). An email whose domain (the part after '@',
  -- lowercased) matches this is assigned to this institution at signup.
  -- NULL means "not open for self-registration yet" — a matching
  -- domain must be recorded here first.
  email_domain              TEXT,
  -- Institution billing / paywall (see DECISIONS.md "Institution
  -- billing"). Manual/offline billing — no payment gateway. The
  -- platform owner collects payment outside the app and then flips
  -- billing_status via the platform-admin routes. `is_exempt` is a
  -- one-time, deliberate flag (DUFUHS is exempt permanently) that
  -- overrides billing_status entirely, never touched by the routine
  -- billing PATCH route.
  is_exempt                 BOOLEAN NOT NULL DEFAULT false,
  billing_status            TEXT NOT NULL DEFAULT 'active' CHECK (billing_status IN ('active', 'locked')),
  billing_note              TEXT,
  billing_updated_at        TIMESTAMPTZ,
  created_at                TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS staff (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id     UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  email              TEXT NOT NULL UNIQUE,
  password_hash      TEXT NOT NULL,
  full_name          TEXT NOT NULL,
  -- Platform-level super-admin flag (see DECISIONS.md "Institution
  -- billing"), separate from and above the course-coordinator /
  -- co-invigilator tiers. Only a platform admin can manage other
  -- institutions' billing status or create new institutions. Not
  -- institution-scoped in effect even though the row must still belong
  -- to some institution (staff.institution_id is NOT NULL).
  is_platform_admin  BOOLEAN NOT NULL DEFAULT false,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Course/module hierarchy (see DECISIONS.md "Co-invigilation & course
-- scoping" and "Co-teaching"). A course has exactly one coordinator
-- (whoever created it); only the coordinator can invite people onto the
-- course (course_invigilators below, at either role) or manage the
-- roster. An 'invigilator'-role invite gets monitor + chat rights only;
-- a 'co_lecturer'-role invite additionally gets full create rights
-- (lectures, topics, quizzes/CAs, exams) but only ever over content they
-- personally created — see course_invigilators.role and
-- modules/exams/lectures.created_by. The coordinator can always
-- edit/delete anyone's content in the course, as an override. Modules
-- (topics) within a course are optional grouping for exams — an exam can
-- belong directly to a course with module_id NULL.
CREATE TABLE IF NOT EXISTS courses (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  code            TEXT NOT NULL,
  title           TEXT NOT NULL,
  coordinator_id  UUID REFERENCES staff(id) ON DELETE SET NULL,
  -- CA/exam grading weight (see DECISIONS.md "Continuous assessment").
  -- All of a course's CA exams are pooled together and count for this
  -- percent of the final grade; the course's one main exam gets the
  -- rest (100 - this).
  ca_weight_percent NUMERIC NOT NULL DEFAULT 30 CHECK (ca_weight_percent >= 0 AND ca_weight_percent <= 100),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, code)
);

CREATE TABLE IF NOT EXISTS modules (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id   UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, title)
);

-- Who besides the coordinator has access to this course, and at what
-- tier (`role`, added below via an ALTER guard for existing databases —
-- see "Co-teaching" further down). Rows here are only ever inserted by
-- the coordinator (enforced in route code, not the DB) — this table IS
-- the "only who the coordinator added" rule, for both roles.
CREATE TABLE IF NOT EXISTS course_invigilators (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id     UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  added_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, staff_id)
);

CREATE TABLE IF NOT EXISTS exams (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id    UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  -- Scoped per-institution, not globally unique (see additive-guard
  -- section below that fixes this on already-deployed databases) —
  -- same pattern as courses.code above. A code only needs to be free
  -- within your own institution, not across the whole platform.
  code              TEXT NOT NULL,
  title             TEXT NOT NULL,
  subject           TEXT,
  -- 'main' = the course's one main exam; 'ca' = one continuous-
  -- assessment sitting, usually tagged to a module. All of a course's
  -- 'ca' exams pool together for the combined grade table (see
  -- DECISIONS.md "Continuous assessment") — a course enforces exactly
  -- one 'main' exam at creation time (builder.js), not here, since a
  -- DB-level constraint can't see across rows cheaply.
  kind              TEXT NOT NULL DEFAULT 'main' CHECK (kind IN ('main', 'ca')),
  -- The mark this sitting is out of, for pooling purposes — set
  -- explicitly by the coordinator for a CA (required; a CA's questions
  -- don't have to sum to a clean number), left NULL for a main exam
  -- (which uses the sum of its question points instead, same as the
  -- existing per-exam grade table always has).
  total_marks       NUMERIC,
  duration_minutes  INTEGER NOT NULL,
  proctoring_level  TEXT NOT NULL DEFAULT 'standard',
  submit_warning_seconds INTEGER NOT NULL DEFAULT 300,
  max_students      INTEGER NOT NULL DEFAULT 150,
  starts_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  ends_at           TIMESTAMPTZ NOT NULL DEFAULT (now() + interval '7 days'),
  -- Grading/appeal-window fields the retention purge job keys off. Set at
  -- the (not-yet-built) grading step; a NULL grades_finalized_at means
  -- "not gradable yet" so the purge job leaves the exam alone.
  grades_finalized_at TIMESTAMPTZ,
  appeal_window_days INTEGER NOT NULL DEFAULT 14,
  -- Question-builder gating: a draft exam has no roster-visible content
  -- and cannot be joined. A staff explicitly publishes it once at
  -- least one question exists. Seeded/legacy exams default to published
  -- so the existing demo flow doesn't break.
  is_published      BOOLEAN NOT NULL DEFAULT true,
  -- Auto-unpublish window (see DECISIONS.md "Student portal" /
  -- "Classroom auto-generated CA"). `default_availability_hours` is the
  -- coordinator's chosen "how long after I publish this should students
  -- be able to start it" setting — set at creation (a lecture-generated
  -- CA inherits its lecture's generate_availability_hours; a manually
  -- built exam defaults to NULL, meaning "never auto-expires," same as
  -- this app's behavior before this column existed). `available_until`
  -- is the actual computed deadline, stamped fresh each time /publish
  -- runs (now() + default_availability_hours) and cleared on unpublish
  -- — a background sweep (see index.js) flips is_published back to
  -- false once it passes, same "quietly closes itself" behavior the
  -- exam's own starts_at/ends_at window already has, just shorter and
  -- reset per publish rather than fixed at creation.
  default_availability_hours NUMERIC,
  available_until   TIMESTAMPTZ,
  created_by        UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Per-exam-sitting chat, visible to whoever can monitor that exam (the
-- course's coordinator + its invited co-invigilators) — for discussing
-- what they're seeing while a sitting is live. Not a persistent
-- per-course channel — see DECISIONS.md. Placed here (after `exams`,
-- not up near the other course-scoping tables) because it has a
-- foreign key into exams(id) — on a fresh database, creating this
-- before exams exists fails outright; it only ever "worked" on an
-- already-migrated database where exams was already there from an
-- earlier schema version.
CREATE TABLE IF NOT EXISTS exam_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id       UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS questions (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id     UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  position    INTEGER NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('mcq', 'essay')),
  prompt      TEXT NOT NULL,
  points      NUMERIC NOT NULL DEFAULT 1,
  source      TEXT NOT NULL DEFAULT 'manual', -- 'manual' | 'imported' | 'ai_generated'
  rubric      TEXT,
  max_words   INTEGER, -- optional soft guidance shown to the student for essay questions
  UNIQUE (exam_id, position)
);

CREATE TABLE IF NOT EXISTS mcq_options (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  question_id   UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  position      INTEGER NOT NULL,
  label         TEXT NOT NULL,
  is_correct    BOOLEAN NOT NULL DEFAULT false,
  UNIQUE (question_id, position)
);

CREATE TABLE IF NOT EXISTS students (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  matric_number   TEXT NOT NULL,
  full_name       TEXT NOT NULL,
  email           TEXT,
  -- Student portal login (see DECISIONS.md "Student portal"). NULL
  -- until a student registers a password — a students row can still
  -- exist with no password at all (created lazily by the "join with
  -- just a matric number" exam/lecture flows, which remain unchanged
  -- and don't require a password), so this is a nullable add-on, not a
  -- required field on every student.
  password_hash   TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, matric_number)
);

-- Superseded by course_roster below (see DECISIONS.md "Continuous
-- assessment" — the roster moved from per-exam to per-course so a CA
-- and the main exam under one course share the same student list
-- instead of re-uploading it per sitting). Left in place, unused, so
-- an existing deployment's history isn't destroyed by dropping it.
CREATE TABLE IF NOT EXISTS exam_roster (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id         UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  matric_number   TEXT NOT NULL,
  full_name       TEXT NOT NULL,
  email           TEXT,
  extra_minutes   INTEGER NOT NULL DEFAULT 0, -- extended-time accommodation
  imported_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (exam_id, matric_number)
);

-- Pre-authorized roster per COURSE, loaded by CSV/Excel import. Every
-- exam (CA or main) under the course shares this same list — a join is
-- only accepted if the matric number appears here, same principle as
-- exam_roster had, just scoped one level up.
CREATE TABLE IF NOT EXISTS course_roster (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  matric_number   TEXT NOT NULL,
  full_name       TEXT NOT NULL,
  email           TEXT,
  extra_minutes   INTEGER NOT NULL DEFAULT 0, -- extended-time accommodation
  imported_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, matric_number)
);

CREATE TABLE IF NOT EXISTS exam_sessions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  exam_id             UUID NOT NULL REFERENCES exams(id) ON DELETE CASCADE,
  student_id          UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  status              TEXT NOT NULL DEFAULT 'not_started',
  device_check_passed BOOLEAN NOT NULL DEFAULT false,
  consent_given_at    TIMESTAMPTZ,
  started_at          TIMESTAMPTZ,
  deadline_at         TIMESTAMPTZ,
  submitted_at        TIMESTAMPTZ,
  integrity_status    TEXT NOT NULL DEFAULT 'clean',
  extra_minutes       INTEGER NOT NULL DEFAULT 0, -- copied from roster at join, editable later
  -- Per-session randomization, generated once at /start.
  question_order      JSONB, -- ["question-uuid", ...] in the order this student sees them
  option_order        JSONB, -- { "question-uuid": ["option-uuid", ...] }
  -- Network resilience: last time this client's heartbeat was heard.
  last_heartbeat_at    TIMESTAMPTZ,
  connection_status    TEXT NOT NULL DEFAULT 'unknown', -- 'connected' | 'lost' | 'unknown'
  UNIQUE (exam_id, student_id)
);

CREATE TABLE IF NOT EXISTS answers (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  question_id   UUID NOT NULL REFERENCES questions(id) ON DELETE CASCADE,
  mode          TEXT,
  selected_option_id UUID REFERENCES mcq_options(id),
  typed_text    TEXT,
  word_count    INTEGER NOT NULL DEFAULT 0,
  last_saved_at TIMESTAMPTZ,
  submitted     BOOLEAN NOT NULL DEFAULT false,
  auto_submitted BOOLEAN NOT NULL DEFAULT false,
  -- Grading. MCQs are auto-scored (score set directly, no AI fields).
  -- Essays get an AI-suggested score/confidence/feedback first; `score`
  -- stays NULL until a staff member accepts or overrides it — the AI
  -- suggestion is never the record of grade on its own.
  score           NUMERIC,        -- final, staff-owned score (drives exports/totals)
  ai_score        NUMERIC,        -- Gemini's suggested score, essay only
  ai_confidence   NUMERIC,        -- 0-1, Gemini's self-reported confidence
  ai_feedback     TEXT,           -- Gemini's rubric-coverage explanation
  graded_at       TIMESTAMPTZ,
  graded_by       UUID REFERENCES staff(id) ON DELETE SET NULL, -- NULL if score == ai_score accepted as-is by auto flow
  UNIQUE (session_id, question_id)
);

CREATE TABLE IF NOT EXISTS answer_pages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  answer_id       UUID NOT NULL REFERENCES answers(id) ON DELETE CASCADE,
  page_number     INTEGER NOT NULL,
  -- Historically a local disk path under UPLOAD_DIR; as of the
  -- "Production hosting readiness" change (see DECISIONS.md) this is a
  -- Supabase Storage object key in the private "proctor-media" bucket
  -- instead (e.g. "<sessionId>/pages/<questionId>-<ts>.jpg") — same
  -- column, same TEXT type, no rename needed. A signed, short-lived URL
  -- is minted from this key on read (lib/storage.js's signedUrl/
  -- signedUrls), never stored — this column is never a directly-loadable
  -- URL either way.
  image_path      TEXT NOT NULL,
  watermark_text  TEXT NOT NULL,
  -- Client-side quality heuristic result, recorded so a grader can see
  -- whether a page was flagged blurry/cut-off and kept anyway.
  quality_flag    TEXT, -- null | 'blurry' | 'cutoff' | 'blurry_cutoff'
  quality_overridden BOOLEAN NOT NULL DEFAULT false,
  captured_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (answer_id, page_number)
);

CREATE TABLE IF NOT EXISTS proctor_events (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  event_type    TEXT NOT NULL,
  severity      TEXT NOT NULL CHECK (severity IN ('info', 'warn', 'flag')),
  detail        TEXT,
  -- Appeals: a student can contest a flag; a staff member resolves it via
  -- POST /staff/event/:id/resolve, which also recomputes the
  -- session's integrity_status in case the resolved flag was what
  -- pushed it over threshold.
  status          TEXT NOT NULL DEFAULT 'open', -- 'open' | 'contested' | 'resolved'
  contest_note    TEXT,
  contested_at    TIMESTAMPTZ,
  resolved_at     TIMESTAMPTZ,
  resolved_by     UUID REFERENCES staff(id) ON DELETE SET NULL,
  resolution      TEXT, -- 'accepted' | 'rejected' — set alongside resolved_at
  occurred_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS proctor_snapshots (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  kind          TEXT NOT NULL CHECK (kind IN ('face', 'screen')),
  -- See answer_pages.image_path's comment above — same cutover, same
  -- reasoning: a Supabase Storage key now, not a local disk path.
  image_path    TEXT NOT NULL,
  captured_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
  purged_at     TIMESTAMPTZ -- set by the retention purge job instead of a hard delete of the row, so the audit trail (who/when) survives even after the image file is gone
);

-- Additive migration guards: `CREATE TABLE IF NOT EXISTS` above does not
-- add columns to a table that already exists (e.g. from a prior run of
-- this file), so any column added to an existing table after first
-- deploy needs an explicit ALTER here too.
ALTER TABLE proctor_events DROP CONSTRAINT IF EXISTS proctor_events_resolved_by_fkey;
ALTER TABLE proctor_events ADD CONSTRAINT proctor_events_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES staff(id);
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_created_by_fkey;
ALTER TABLE exams ADD CONSTRAINT exams_created_by_fkey FOREIGN KEY (created_by) REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS max_words INTEGER;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS score NUMERIC;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS ai_score NUMERIC;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS ai_confidence NUMERIC;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS ai_feedback TEXT;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS graded_at TIMESTAMPTZ;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS graded_by UUID REFERENCES staff(id);
ALTER TABLE answers DROP CONSTRAINT IF EXISTS answers_graded_by_fkey;
ALTER TABLE answers ADD CONSTRAINT answers_graded_by_fkey FOREIGN KEY (graded_by) REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE SET NULL;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS module_id UUID REFERENCES modules(id) ON DELETE SET NULL;

-- Continuous assessment (see DECISIONS.md). These columns are declared
-- inline on CREATE TABLE above for a fresh database, but on a database
-- where courses/exams already existed from an earlier deploy,
-- `CREATE TABLE IF NOT EXISTS` is a no-op and never adds them — same
-- "additive migration guards" reasoning as the rest of this section.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS ca_weight_percent NUMERIC NOT NULL DEFAULT 30;
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_ca_weight_percent_check;
ALTER TABLE courses ADD CONSTRAINT courses_ca_weight_percent_check CHECK (ca_weight_percent >= 0 AND ca_weight_percent <= 100);
ALTER TABLE exams ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'main';
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_kind_check;
ALTER TABLE exams ADD CONSTRAINT exams_kind_check CHECK (kind IN ('main', 'ca'));
ALTER TABLE exams ADD COLUMN IF NOT EXISTS total_marks NUMERIC;

-- Lecturer self-registration (see DECISIONS.md). Additive column for a
-- database that already had an `institutions` table before this shipped.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS email_domain TEXT;
-- Backfill DUFUHS (the seeded reference institution) with its real
-- domain, taken from its seeded staff emails
-- (invigilator@dufuhs.edu.ng / co-invigilator@dufuhs.edu.ng), so
-- self-registration works against the existing demo data without
-- re-seeding.
UPDATE institutions SET email_domain = 'dufuhs.edu.ng'
WHERE short_name = 'DUFUHS' AND email_domain IS NULL;

-- Institution billing / paywall (see DECISIONS.md "Institution
-- billing"). Additive columns for a database that already had
-- institutions/staff tables before this shipped.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS is_exempt BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS billing_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_billing_status_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_billing_status_check CHECK (billing_status IN ('active', 'locked'));
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS billing_note TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS billing_updated_at TIMESTAMPTZ;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT false;

-- DUFUHS is the pilot institution and is exempt from the paywall
-- permanently, regardless of billing_status — see DECISIONS.md.
UPDATE institutions SET is_exempt = true WHERE short_name = 'DUFUHS';

-- Backfill: every exam that predates the course/module hierarchy (or
-- was seeded before this migration ran) gets dropped into an
-- auto-created "GENERAL" course per institution, coordinated by that
-- institution's earliest-created staff account, so nothing that
-- already existed stops working. New exams created after this point
-- are required (at the application layer) to pick a real course.
DO $$
DECLARE
  inst RECORD;
  gen_course_id UUID;
  coordinator UUID;
BEGIN
  FOR inst IN SELECT id FROM institutions LOOP
    SELECT id INTO gen_course_id FROM courses WHERE institution_id = inst.id AND code = 'GENERAL';
    IF gen_course_id IS NULL THEN
      SELECT id INTO coordinator FROM staff WHERE institution_id = inst.id ORDER BY created_at LIMIT 1;
      IF coordinator IS NOT NULL THEN
        INSERT INTO courses (institution_id, code, title, coordinator_id)
        VALUES (inst.id, 'GENERAL', 'General (auto-created for pre-existing exams)', coordinator)
        RETURNING id INTO gen_course_id;
      END IF;
    END IF;
    IF gen_course_id IS NOT NULL THEN
      UPDATE exams SET course_id = gen_course_id
      WHERE institution_id = inst.id AND course_id IS NULL;
    END IF;
  END LOOP;
END $$;

-- Backfill: copy every exam_roster row into course_roster via its
-- exam's course_id, so a pre-existing exam's roster keeps working
-- under the new per-course model without re-uploading anything.
-- ON CONFLICT DO NOTHING because two exams under the same
-- (now-merged) course may have listed the same student — the first
-- row wins, which is fine since they should describe the same person.
INSERT INTO course_roster (course_id, matric_number, full_name, email, extra_minutes)
SELECT DISTINCT ON (e.course_id, r.matric_number)
  e.course_id, r.matric_number, r.full_name, r.email, r.extra_minutes
FROM exam_roster r
JOIN exams e ON e.id = r.exam_id
WHERE e.course_id IS NOT NULL
ON CONFLICT (course_id, matric_number) DO NOTHING;

-- Classroom: courses' lectures (live or pre-recorded), their notes, and
-- the auto-generated CA quiz pipeline. A lecture belongs to exactly one
-- course (same coordinator/co-invigilator tiers as everything else
-- course-scoped — see lib/courseAccess.js) and optionally one module.
--
-- `kind` fixes at creation whether this is a live session or an
-- uploaded video; `status` tracks where a live one is in its lifecycle
-- ('scheduled' -> 'live' -> 'ended') or where a recorded one is
-- ('scheduled' meaning "created, video not uploaded yet" -> 'ready').
-- A 'live' lecture IS now recorded (see DECISIONS.md "Live lecture
-- recording + whiteboard") — the lecturer's browser records the
-- broadcast (whatever's on screen: camera, screen-share, or the
-- whiteboard, plus mic audio) continuously for the whole session and
-- uploads it into this same video_path column once the lecture ends,
-- so a 'live' lecture with status = 'ended' can carry a video_path just
-- like a 'recorded' one does — both students and the lecturer can play
-- it back afterward the same way.
--
-- The auto-generate pipeline (lib/lectureAutoGenerate.js) fires once a
-- live lecture ends or a recorded one's video finishes uploading (see
-- DECISIONS.md "Classroom auto-generated CA"): it drafts a CA exam from
-- notes_text via Gemini and links it back here via auto_ca_exam_id, so
-- the builder UI can send the coordinator straight to review it.
CREATE TABLE IF NOT EXISTS lectures (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id        UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id             UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  module_id             UUID REFERENCES modules(id) ON DELETE SET NULL,
  code                  TEXT NOT NULL UNIQUE, -- short join code, like exams.code
  title                 TEXT NOT NULL,
  -- Optional syllabus week this lecture belongs to (e.g. "Week 3") —
  -- purely organizational, shown in the lecture list so a course with
  -- several co-lecturers stays readable in teaching order rather than
  -- just creation order. NULL means "not assigned to a week."
  week_number           INTEGER,
  kind                  TEXT NOT NULL CHECK (kind IN ('live', 'recorded')),
  status                TEXT NOT NULL DEFAULT 'scheduled' CHECK (status IN ('scheduled', 'live', 'ended', 'ready')),
  notes_text            TEXT,
  -- Supabase Storage key in the "lecture-media" bucket (recorded lectures
  -- only) — same signed-URL-on-read pattern as proctor media, see
  -- lib/storage.js.
  video_path            TEXT,
  started_at            TIMESTAMPTZ,
  ended_at              TIMESTAMPTZ,
  generate_mcq_count    INTEGER NOT NULL DEFAULT 4,
  generate_essay_count  INTEGER NOT NULL DEFAULT 2,
  -- Carried onto the auto-generated CA exam's default_availability_hours
  -- (see exams table comment above) — e.g. a 30-minute quiz that stays
  -- startable for 2 hours after the coordinator publishes it, even
  -- though the quiz itself still only runs for 30 minutes once started.
  generate_availability_hours NUMERIC NOT NULL DEFAULT 2,
  auto_ca_exam_id       UUID REFERENCES exams(id) ON DELETE SET NULL,
  auto_generate_status  TEXT NOT NULL DEFAULT 'pending' CHECK (auto_generate_status IN ('pending', 'running', 'done', 'failed', 'skipped')),
  auto_generate_error   TEXT,
  -- When the current 'running' attempt started. Lets the client tell a
  -- genuinely in-progress generation apart from one whose process died
  -- mid-run (a crash, a killed server) and will never finish — see
  -- Classroom.jsx's isStaleGeneration check, which offers a retry once
  -- this is older than a few minutes instead of showing "Generating…"
  -- forever with no way out.
  auto_generate_started_at TIMESTAMPTZ,
  created_by            UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Who joined which lecture — the same per-course roster gate as exams
-- (course_roster), recorded here as a lightweight attendance log and as
-- the "ticket" (this row's id) a student's browser carries for the
-- WS/chat calls, same role exam_sessions.id plays for an exam sitting.
CREATE TABLE IF NOT EXISTS lecture_attendance (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id    UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  student_id    UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  joined_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  left_at       TIMESTAMPTZ,
  UNIQUE (lecture_id, student_id)
);

-- Live chat during a lecture, visible to everyone in that lecture's
-- room (lecturer + co-invigilators + attending students) — unlike
-- exam_chat_messages (staff-only), this one has two possible
-- senders, so sender_kind + a nullable FK to each side records who
-- actually said it without needing two separate tables.
CREATE TABLE IF NOT EXISTS lecture_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id    UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  sender_kind   TEXT NOT NULL CHECK (sender_kind IN ('staff', 'student')),
  sender_name   TEXT NOT NULL,
  staff_id   UUID REFERENCES staff(id) ON DELETE SET NULL,
  student_id    UUID REFERENCES students(id) ON DELETE SET NULL,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Whiteboard snapshots (see DECISIONS.md "Live lecture recording +
-- whiteboard") — a still image of the whiteboard canvas grabbed every
-- time the lecturer closes it during a live lecture, so a student can
-- jump straight to "the diagram from earlier" without scrubbing through
-- the whole recording. captured_at_seconds is seconds since the
-- lecture's started_at, used to build a "jump to this point in the
-- video" link client-side.
CREATE TABLE IF NOT EXISTS lecture_board_snapshots (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id            UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  image_path            TEXT NOT NULL,
  captured_at_seconds   INTEGER NOT NULL DEFAULT 0,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_lecture_board_snapshots_lecture ON lecture_board_snapshots(lecture_id, created_at);

-- Additive guards for columns added to lectures/exams/students after
-- their CREATE TABLE IF NOT EXISTS may already have run on a deployed
-- database — same reasoning as the "Additive migration guards" section
-- below, just placed here since these tables/columns were introduced
-- together (Classroom + Student portal shipped in the same pass).
ALTER TABLE lectures ADD COLUMN IF NOT EXISTS generate_availability_hours NUMERIC NOT NULL DEFAULT 2;
ALTER TABLE lectures ADD COLUMN IF NOT EXISTS auto_generate_started_at TIMESTAMPTZ;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS default_availability_hours NUMERIC;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS available_until TIMESTAMPTZ;
ALTER TABLE students ADD COLUMN IF NOT EXISTS password_hash TEXT;

-- Co-teaching (see DECISIONS.md "Co-teaching"). A course_invigilators row
-- previously always meant "monitor + chat only" — `role` splits that into
-- two tiers: the existing 'invigilator' behavior (default, unchanged) and
-- a new 'co_lecturer', who gets full lecturer capability (deliver
-- lectures, add topics, set quizzes/CAs/exams) but only over content they
-- personally created — see modules.created_by below and the existing
-- exams.created_by/lectures.created_by this reuses. Both roles still see
-- everything under the course; only edit rights differ.
ALTER TABLE course_invigilators ADD COLUMN IF NOT EXISTS role TEXT NOT NULL DEFAULT 'invigilator' CHECK (role IN ('invigilator', 'co_lecturer'));
-- Topics (modules) weren't previously attributed to whoever added them —
-- needed now that more than one lecturer can add topics to the same
-- course and each should only be able to edit/delete their own.
ALTER TABLE modules ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES staff(id) ON DELETE SET NULL;

-- At most one *live* lecture per course at a time, enforced atomically at
-- the database level rather than as an app-side check-then-act — two
-- co-lecturers clicking "Go live" on the same course at the same instant
-- must not both succeed. A partial unique index on (course_id) WHERE
-- status = 'live' does this for free: whichever UPDATE ... SET status =
-- 'live' commits first wins, the second hits a unique-violation the route
-- catches and turns into "someone else is already live" (see lectures.js).
CREATE UNIQUE INDEX IF NOT EXISTS idx_one_live_lecture_per_course ON lectures(course_id) WHERE status = 'live';

-- Week number (see "Classroom: lecture week + creator display" in
-- DECISIONS.md) — additive guard for a database where `lectures` already
-- existed before this column was added.
ALTER TABLE lectures ADD COLUMN IF NOT EXISTS week_number INTEGER;

-- Co-grading (see DECISIONS.md "Co-teaching: co-grading"). Two additive
-- pieces:
--
-- questions.created_by — who added this specific question, needed now
-- that more than one lecturer can contribute questions to the same
-- co-graded exam. Backfilled to the exam's own created_by so existing
-- rows aren't left NULL (a NULL would silently fall out of every
-- created_by = staff check, which for grading rights specifically
-- would mean "no one can grade this question" rather than "the exam's
-- original author can," the correct fallback for pre-co-grading data).
ALTER TABLE questions ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES staff(id) ON DELETE SET NULL;
UPDATE questions q SET created_by = e.created_by
  FROM exams e WHERE q.exam_id = e.id AND q.created_by IS NULL AND e.created_by IS NOT NULL;

-- exams.grading_mode — the quiz creator's choice, confirmed with the
-- user: 'sole' (default, unchanged behavior — only the creator may view
-- AND grade it, not even the coordinator can override the grading
-- itself, though the coordinator can still see it exists like any other
-- course content) or 'co_graded' (multiple lecturers each add their own
-- questions into the SAME exam; each grades only their own questions;
-- the coordinator sees every question, tagged with its author's
-- initials, but can likewise only grade the ones they personally
-- authored; only the coordinator may publish a co_graded exam, a
-- deliberate checkpoint since several people contributed to it).
-- Editable by the creator any time before the first answer is graded —
-- see the grades_finalized-style lock enforced in grading.js, not here.
ALTER TABLE exams ADD COLUMN IF NOT EXISTS grading_mode TEXT NOT NULL DEFAULT 'sole';
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_grading_mode_check;
ALTER TABLE exams ADD CONSTRAINT exams_grading_mode_check CHECK (grading_mode IN ('sole', 'co_graded'));

-- Gaze/voice proctoring (see DECISIONS.md "Proctoring: gaze + voice
-- monitoring"). Two additive pieces:
--
-- exams.voice_evidence_mode — the coordinator/creator's choice of what
-- happens when talking is detected: 'alert_only' (default — a proctor
-- event is logged, no audio is ever recorded or stored) or
-- 'record_clip' (also captures and uploads a short audio clip as
-- evidence, same private-bucket/signed-URL pattern as face/screen
-- snapshots). Deliberately not locked like grading_mode — the user
-- asked to be able to switch this mid-exam, and unlike grading mode
-- there's no "already graded" state that a mid-exam switch could
-- corrupt; it only changes what happens to *future* detections.
ALTER TABLE exams ADD COLUMN IF NOT EXISTS voice_evidence_mode TEXT NOT NULL DEFAULT 'alert_only';
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_voice_evidence_mode_check;
ALTER TABLE exams ADD CONSTRAINT exams_voice_evidence_mode_check CHECK (voice_evidence_mode IN ('alert_only', 'record_clip'));

-- Fix: exams.code was originally a bare UNIQUE column, meaning an exam
-- code had to be free across the ENTIRE platform (every institution),
-- not just your own — the same mistake courses.code above never had.
-- In practice this meant "code already in use" could be rejecting a
-- code that some other, completely invisible-to-you exam (a different
-- institution, or a colleague's exam your coordinator-scoped list
-- doesn't show) happened to have taken. Scoped per-institution instead,
-- matching courses.code. On a fresh database the CREATE TABLE above no
-- longer declares the column UNIQUE at all, so this guard is what
-- actually creates the real constraint everywhere.
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_code_key;
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_institution_code_key;
ALTER TABLE exams ADD CONSTRAINT exams_institution_code_key UNIQUE (institution_id, code);

-- proctor_snapshots.kind widened to allow 'audio' — a short clip
-- captured only when voice_evidence_mode = 'record_clip' (see above);
-- reuses the exact same table/storage/signed-URL/retention-purge
-- machinery already built for 'face'/'screen' snapshots rather than a
-- parallel audio-specific table.
ALTER TABLE proctor_snapshots DROP CONSTRAINT IF EXISTS proctor_snapshots_kind_check;
ALTER TABLE proctor_snapshots ADD CONSTRAINT proctor_snapshots_kind_check CHECK (kind IN ('face', 'screen', 'audio'));

-- Links a voice_detected proctor_event to its evidence clip (see
-- DECISIONS.md "Proctoring: voice detection", Stage 4). Nullable and set
-- only when the exam is in 'record_clip' mode — an 'alert_only' voice
-- detection has no clip at all, and every other event type never sets
-- this. The client uploads the clip first (getting a snapshot id back),
-- then reports the event carrying that id, so this is set at insert time
-- rather than needing a follow-up UPDATE.
ALTER TABLE proctor_events ADD COLUMN IF NOT EXISTS snapshot_id UUID REFERENCES proctor_snapshots(id) ON DELETE SET NULL;

-- Connection-drop context, per event (decided 2026-09-25, see DECISIONS.md
-- "Network-drop context on violations"). Purely informational — it never
-- changes enforcement (no lockout, timeout or auto-submit is skipped or
-- shortened because of it) — it exists only so whoever reviews a flag
-- afterward (the student contesting it, the invigilator judging it) has
-- honest, evidence-based context instead of a guess. Two distinct,
-- separately verifiable signals, not one vague "maybe network" flag:
--   'delivered_late'  — the report for this event initially FAILED to
--                       reach the server and was queued client-side
--                       (see client/src/lib/offlineQueue.js), only
--                       arriving once the connection came back. This is
--                       concrete proof a real connectivity gap happened,
--                       not a guess — occurred_at (set at insert time)
--                       may also be materially later than when the
--                       violation actually happened on the student's
--                       screen, for the same reason.
--   'recent_drop'     — delivered on the first try, but the client's own
--                       heartbeat/connectivity was down, or had only just
--                       recovered, in the seconds immediately around this
--                       report — a plausible-but-unproven correlation,
--                       weaker evidence than 'delivered_late'.
--   NULL              — no connectivity signal at all around this event.
ALTER TABLE proctor_events ADD COLUMN IF NOT EXISTS network_context TEXT;
ALTER TABLE proctor_events DROP CONSTRAINT IF EXISTS proctor_events_network_context_check;
ALTER TABLE proctor_events ADD CONSTRAINT proctor_events_network_context_check CHECK (network_context IS NULL OR network_context IN ('recent_drop', 'delivered_late'));

-- Gaze-lockout relaxation, per exam (decided 2026-09-25, see DECISIONS.md
-- "Pen-and-paper false positives") — a coordinator can mark an exam as
-- allowing scratch paper, which tells POST /proctor/:sessionId/event to
-- keep logging gaze_away events as normal (still visible to the
-- invigilator, still contestable by the student) but skip the automatic
-- gaze_lockout it would otherwise trigger on the 3rd+ sustained look-away
-- (see GAZE_LOCKOUT_AFTER in routes/proctor.js) — a student legitimately
-- glancing down to write with pen and paper never gets auto-locked out;
-- a human reviewing the log still decides whether the pattern looks like
-- genuine rough work or something else. Same no-lock, switch-anytime
-- shape as voice_evidence_mode above, for the same reason: it only
-- changes how *future* detections are handled, never past ones.
ALTER TABLE exams ADD COLUMN IF NOT EXISTS gaze_lockout_relaxed BOOLEAN NOT NULL DEFAULT false;

-- Student↔invigilator chat for one exam sitting (decided 2026-09-25, see
-- DECISIONS.md "Student-invigilator chat"). Deliberately separate from
-- exam_chat_messages (that one is invigilator-team-only, per-exam,
-- visible to every student sitting it if it were reused here — wrong
-- privacy boundary for a student asking their own question). Scoped to
-- one exam_sessions row, not the whole exam, so it's private between
-- that one student and whichever coordinator/co-invigilator is watching
-- — same two-sender shape as lecture_chat_messages (sender_kind +
-- nullable staff_id), not a second free-standing pattern.
CREATE TABLE IF NOT EXISTS exam_session_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  session_id    UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
  sender_kind   TEXT NOT NULL CHECK (sender_kind IN ('staff', 'student')),
  staff_id   UUID REFERENCES staff(id) ON DELETE SET NULL,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_session_chat_session ON exam_session_chat_messages(session_id);

CREATE INDEX IF NOT EXISTS idx_lectures_course ON lectures(course_id);
CREATE INDEX IF NOT EXISTS idx_lectures_institution ON lectures(institution_id);
CREATE INDEX IF NOT EXISTS idx_lecture_attendance_lecture ON lecture_attendance(lecture_id);
CREATE INDEX IF NOT EXISTS idx_lecture_chat_lecture ON lecture_chat_messages(lecture_id);

CREATE INDEX IF NOT EXISTS idx_answers_session ON answers(session_id);
CREATE INDEX IF NOT EXISTS idx_events_session ON proctor_events(session_id);
CREATE INDEX IF NOT EXISTS idx_snapshots_session ON proctor_snapshots(session_id);
CREATE INDEX IF NOT EXISTS idx_snapshots_purge ON proctor_snapshots(captured_at) WHERE purged_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_roster_exam ON exam_roster(exam_id);
CREATE INDEX IF NOT EXISTS idx_course_roster_course ON course_roster(course_id);
CREATE INDEX IF NOT EXISTS idx_sessions_exam ON exam_sessions(exam_id);
CREATE INDEX IF NOT EXISTS idx_exams_course ON exams(course_id);
CREATE INDEX IF NOT EXISTS idx_modules_course ON modules(course_id);
CREATE INDEX IF NOT EXISTS idx_course_invigilators_course ON course_invigilators(course_id);
CREATE INDEX IF NOT EXISTS idx_chat_exam ON exam_chat_messages(exam_id);

-- Course roster archiving (decided 2026-09-25, see DECISIONS.md "Course
-- roster: removing a student"). NULL = active/on the roster; non-NULL =
-- archived. Archiving (not deleting) is the safe default for a student
-- who already has exam history under this course — course_roster rows
-- are joined by matric_number from grading.js/staff.js to resolve
-- names on existing answers/flags/grades, so hard-deleting a row a
-- student's real history depends on would silently drop them from those
-- views. Archiving keeps the row (so those joins keep matching) while
-- excluding them from every "is this student currently allowed to
-- join/register/be counted" check — see the archived_at IS NULL filters
-- added alongside this column in session.js, lectureSession.js,
-- studentPortal.js, studentAuth.js and lectureAutoGenerate.js. Hard
-- delete (the pre-existing DELETE route) remains available but is now
-- blocked with a 409 for any roster entry with real exam history,
-- specifically so it can't create this same problem.
ALTER TABLE course_roster ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_course_roster_active ON course_roster(course_id) WHERE archived_at IS NULL;

-- Course archiving (decided 2026-09-25/26, see DECISIONS.md "Course
-- archiving + guarded delete") — same NULL-means-active pattern as
-- course_roster.archived_at above, one level up. Archiving a whole
-- course blocks new exam/lecture joins and drops it from students'
-- portals (see the archived_at checks added in session.js,
-- lectureSession.js and studentPortal.js/studentAuth.js) while leaving
-- everything already recorded — modules, roster, exams, grades,
-- monitoring — completely untouched, since the row itself isn't
-- deleted. Hard delete (a much bigger blast radius than a single
-- roster row — modules/course_invigilators/course_roster/lectures all
-- CASCADE off a course) is only permitted when the course has zero real
-- activity; see the DELETE route's guard query in courses.js.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS archived_at TIMESTAMPTZ;

-- Student self-registration (decided 2026-09-26, see DECISIONS.md
-- "Course registration: roster = eligibility, registration = access").
-- Being on the coordinator's course_roster used to be the only gate —
-- a matric number on the roster had full access to lectures/exams
-- immediately. That's now split into two layers: the roster is who the
-- coordinator has made ELIGIBLE for the course (unchanged, still
-- uploaded the same way); registered_at is the student's own opt-in on
-- top of that, and is what studentPortal.js's loadEnrolledCourse now
-- actually gates on (AND registered_at IS NOT NULL, alongside the
-- existing archived_at IS NULL checks). NULL = eligible but not yet
-- registered; non-NULL = registered and has real access. A student can
-- clear this themselves (drop) via POST .../unregister — that's
-- different from the coordinator's archive/delete, which controls
-- eligibility itself, not just the opt-in flag.
ALTER TABLE course_roster ADD COLUMN IF NOT EXISTS registered_at TIMESTAMPTZ;
CREATE INDEX IF NOT EXISTS idx_course_roster_registered ON course_roster(course_id) WHERE registered_at IS NOT NULL;

-- Optional per-course cutoff after which /register (below) refuses new
-- registrations. NULL (the default) means open the whole time the
-- course exists — coordinators only need to set this if they actually
-- want a cutoff; nothing else changes if they never touch it.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS registration_deadline TIMESTAMPTZ;

-- One row per (roster entry, milestone) email actually sent by
-- jobs/registrationReminders.js (see DECISIONS.md "Registration
-- deadline reminder emails") — its own small log table rather than
-- three more boolean columns on course_roster, since "which reminders
-- has this student been sent" is a fact about the email, not really a
-- property of the roster row itself. The UNIQUE constraint is what
-- makes the job idempotent: running it again (it's meant to run on a
-- schedule, same as jobs/purgeRetention.js) can only ever send each of
-- the three milestones ('14d' | '5d' | '24h') once per student per
-- course, no matter how often the job itself runs.
CREATE TABLE IF NOT EXISTS registration_reminders_sent (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_roster_id  UUID NOT NULL REFERENCES course_roster(id) ON DELETE CASCADE,
  milestone         TEXT NOT NULL,
  sent_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_roster_id, milestone)
);

-- Drop requires coordinator approval (see DECISIONS.md "Course drop:
-- requires coordinator approval"). NULL = no pending request; set =
-- the student clicked "Drop" and it's waiting on the coordinator.
-- Deliberately a timestamp on the SAME roster row rather than a whole
-- request-history table, same reasoning as registered_at itself above
-- — this is a live flag on an existing per-student-per-course row, not
-- a log of past events. Approving clears this AND registered_at
-- together (the drop actually takes effect); rejecting clears only
-- this (the student stays registered, exactly as if they'd never
-- asked). Either way there's nothing left over afterward for a second
-- request to collide with.
ALTER TABLE course_roster ADD COLUMN IF NOT EXISTS drop_requested_at TIMESTAMPTZ;

-- =====================================================================
-- Phase 1 (Department/Faculty/Academic-Session foundation) — see
-- PLATFORM_BLUEPRINT.md and DECISIONS.md "Department/Faculty/Academic
-- Session foundation (2026-09-26)". Institution Coordinator role,
-- Faculty/Department structure, Academic Sessions/Terms, and scoping
-- courses to all of the above. Additive guards throughout — safe on a
-- database that already has courses/staff/institutions populated;
-- every new FK on an existing table is nullable so pre-migration rows
-- keep working unscoped until someone edits them.
-- =====================================================================

-- Institution Coordinator (see PLATFORM_BLUEPRINT.md §1) — same
-- boolean-flag pattern as is_platform_admin, one tier down: assigned by
-- a platform admin per institution, and (per the design) has full
-- write access across that institution plus the power to assign every
-- other institution-level role below (VC/Registrar/Accounts/Dean).
ALTER TABLE staff ADD COLUMN IF NOT EXISTS is_institution_coordinator BOOLEAN NOT NULL DEFAULT false;

-- VC / Registrar / Accounts (see PLATFORM_BLUEPRINT.md §1) — plain
-- boolean flags, not a single-holder column like
-- faculties.dean_staff_id/departments.head_staff_id/
-- courses.coordinator_id, because more than one person can plausibly
-- hold Registrar or Accounts at a real institution (a small back office
-- team), unlike Dean/HOD/Course Coordinator which are each exactly one
-- current person per Faculty/Department/Course. Assigned by the
-- Institution Coordinator (Phase 4), not built yet in this migration —
-- the columns land now so Phase 1's staff table doesn't need a
-- second migration just to add them later.
ALTER TABLE staff ADD COLUMN IF NOT EXISTS is_vc BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS is_registrar BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS is_accounts BOOLEAN NOT NULL DEFAULT false;

-- Head of Accounts (see DECISIONS.md "Head of Accounts") — a
-- distinguishing title within the flat is_accounts flag above, same
-- single-current-holder pattern as faculties.dean_staff_id/
-- departments.head_staff_id, just on institutions since Accounts is
-- institution-wide, not per-faculty/department. Deliberately a simpler
-- shape than exams_records_offices' separate table + head_staff_id +
-- per-staff office-id membership column: Accounts membership already
-- exists as the plain is_accounts flag, so this is just one more
-- nullable column recording who (if anyone) currently holds the title
-- among the staff who already have that flag — no new table needed.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS accounts_head_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL;

-- Term system + credit-load caps are institution-wide settings (see
-- PLATFORM_BLUEPRINT.md §2). NULL caps = no cap configured yet, not "no
-- limit" — the course-registration route treats NULL as "don't
-- enforce," so an institution that hasn't set these yet isn't
-- suddenly blocked from registering anyone.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS term_system TEXT NOT NULL DEFAULT 'semester';
ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_term_system_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_term_system_check CHECK (term_system IN ('semester', 'trimester', 'quarter'));
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS max_credit_load_per_term INTEGER;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS max_credit_load_per_session INTEGER;

-- Carry-over CGPA policy (see DECISIONS.md "Carry-over: CGPA policy and
-- dashboard", PLATFORM_BLUEPRINT.md §9 Phase 6). Nigerian universities
-- genuinely differ here — UNILAG/UNN/OAU-style institutions average
-- every attempt of a repeated (carried-over) course into CGPA, while
-- some federal universities and postgrad programmes only count the
-- best attempt, annotating the earlier fail on the transcript as
-- superseded. 'average_all' is the default because it's what this
-- platform's CGPA formula already did before this setting existed
-- (summing every CGPA-countable course on the roster, credit-weighted)
-- — adding the setting changes nothing for an institution that never
-- touches it.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS carryover_cgpa_policy TEXT NOT NULL DEFAULT 'average_all';
ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_carryover_cgpa_policy_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_carryover_cgpa_policy_check
  CHECK (carryover_cgpa_policy IN ('average_all', 'best_replaces'));

-- How many days an admission offer's accept link stays valid before it
-- expires (routes/admission.js — previously a hardcoded
-- ACCEPT_TOKEN_VALID_DAYS = 21 constant; institutions vary in how long
-- they give candidates to respond, so this is now theirs to set, same
-- "single holder column, institution-admin-editable" pattern as
-- carryover_cgpa_policy above). Default of 21 matches the prior
-- hardcoded behavior, so an institution that never touches this setting
-- sees no change.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_offer_validity_days INTEGER NOT NULL DEFAULT 21;
ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_admission_offer_validity_days_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_admission_offer_validity_days_check
  CHECK (admission_offer_validity_days BETWEEN 1 AND 180);

-- Admission acceptance fee + the one shared bank account candidates pay
-- it into (confirmed with Uchay: flat fee institution-wide, not
-- per-programme; one shared account, not per-department). All nullable
-- — an institution that hasn't set these yet just gets the pre-existing
-- generic "pay the prescribed admission fee, confirmed by the Accounts
-- office" wording (see lib/offerLetter.js), same "don't block on a
-- setting nobody's configured yet" convention as the grading bands and
-- graduation requirements above.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_fee_amount NUMERIC(12,2);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_fee_currency TEXT NOT NULL DEFAULT 'NGN';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_bank_name TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_bank_account_name TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_bank_account_number TEXT;

-- Faculty — new tier between Institution and Department (see
-- PLATFORM_BLUEPRINT.md §1/§2). dean_staff_id follows the same
-- single-current-holder pattern as courses.coordinator_id: ON DELETE
-- SET NULL rather than cascading a person's removal into deleting the
-- faculty itself.
CREATE TABLE IF NOT EXISTS faculties (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id    UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name              TEXT NOT NULL,
  short_code        TEXT NOT NULL,
  dean_staff_id  UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, short_code)
);

-- Department — sits under a Faculty (see PLATFORM_BLUEPRINT.md §1).
-- head_staff_id is the HOD, same single-current-holder pattern;
-- self-serve HOD handoff (Phase 3) just UPDATEs this column, no
-- separate history table needed, for the same reason course-
-- coordinator transfer doesn't need one either.
CREATE TABLE IF NOT EXISTS departments (
  id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id     UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  faculty_id         UUID NOT NULL REFERENCES faculties(id) ON DELETE CASCADE,
  name               TEXT NOT NULL,
  short_code         TEXT NOT NULL,
  head_staff_id   UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, short_code)
);

-- A staff's home department (see PLATFORM_BLUEPRINT.md §1 — a
-- person can be Lecturer + HOD + Course Coordinator at once). This is
-- what "which department is this HOD/lecturer actually in" resolves
-- against, distinct from departments.head_staff_id/
-- faculties.dean_staff_id, which record WHO currently holds the
-- role rather than where someone's own home base is.
ALTER TABLE staff ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;

-- Academic Session (see PLATFORM_BLUEPRINT.md §2) — e.g. "2025/2026".
-- is_current + current_term drive every "default to now" drill-down on
-- both the student and lecturer side. Only one row per institution
-- should ever be current — enforced with a partial unique index rather
-- than a CHECK (Postgres can't self-join a CHECK across rows), so
-- flipping the current session is an UPDATE ... SET is_current = false
-- on the old one in the same transaction as setting the new one is
-- current; the second write alone would otherwise violate the index.
CREATE TABLE IF NOT EXISTS academic_sessions (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  is_current      BOOLEAN NOT NULL DEFAULT false,
  current_term    TEXT,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, name)
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_academic_sessions_one_current
  ON academic_sessions(institution_id) WHERE is_current;

-- Course scoping to Department/Session/Level/Term (see
-- PLATFORM_BLUEPRINT.md §2). All nullable for backward compatibility —
-- a course created before this migration just isn't scoped yet until
-- someone edits it; nothing breaks because of the NULL.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS academic_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS level INTEGER;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS term TEXT;

-- Course-code uniqueness widens from (institution_id, code) to
-- (institution_id, code, academic_session_id) — see
-- PLATFORM_BLUEPRINT.md §2: the same course code now legitimately
-- repeats across sessions (CSC201 offered every year is a distinct
-- courses row each session, not one row reused forever). NULLs in
-- academic_session_id (pre-migration courses) are each treated as
-- distinct by Postgres's NULL-not-equal-NULL rule, so this doesn't
-- retroactively collide old rows with each other.
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_institution_id_code_key;
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_institution_id_code_academic_session_id_key;
ALTER TABLE courses ADD CONSTRAINT courses_institution_id_code_academic_session_id_key
  UNIQUE (institution_id, code, academic_session_id);

-- Registration-time level (see PLATFORM_BLUEPRINT.md §2 — "still ask
-- at registration" was the explicit decision even though courses.level
-- above also exists: a student's registered level for THIS attempt can
-- differ from the course's own assigned level, e.g. a 300-level student
-- sitting a 200-level elective). Independent column, not derived from
-- courses.level.
ALTER TABLE course_roster ADD COLUMN IF NOT EXISTS level INTEGER;

CREATE INDEX IF NOT EXISTS idx_departments_faculty ON departments(faculty_id);
CREATE INDEX IF NOT EXISTS idx_courses_department ON courses(department_id);
CREATE INDEX IF NOT EXISTS idx_courses_academic_session ON courses(academic_session_id);
CREATE INDEX IF NOT EXISTS idx_academic_sessions_institution ON academic_sessions(institution_id);

-- =====================================================================
-- Phase 3 (HOD) — see PLATFORM_BLUEPRINT.md §3/§5 and DECISIONS.md
-- "Phase 3 — HOD". Self-serve HOD promotion/handoff reuses
-- departments.head_staff_id above (no new column needed — same
-- single-current-holder pattern as courses.coordinator_id). What's new
-- here is the course-level results-approval status (Coordinator → HOD
-- leg only — the Dean/Registrar/VC continuation is Phase 4, not built
-- yet) and the admission-approval desk groundwork.
-- =====================================================================

ALTER TABLE courses ADD COLUMN IF NOT EXISTS result_status TEXT NOT NULL DEFAULT 'draft';
ALTER TABLE courses ADD COLUMN IF NOT EXISTS result_submitted_at TIMESTAMPTZ;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS result_decided_at TIMESTAMPTZ;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS result_decided_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS result_return_note TEXT;

CREATE INDEX IF NOT EXISTS idx_courses_result_status ON courses(department_id, result_status);

-- =====================================================================
-- Phase 4 (Dean + Institution Coordinator + Signatories) — see
-- PLATFORM_BLUEPRINT.md §5 and DECISIONS.md "Phase 4". Extends
-- Phase 3's Coordinator→HOD-only result_status into the full chain:
-- Coordinator → HOD → Dean → Registrar/VC, with "return goes back
-- exactly one stage" at every step (a Dean's return goes to HOD, never
-- straight to the Coordinator; a Registrar/VC return goes to Dean).
-- Widening the CHECK constraint (not a new column) since this is the
-- same status field, just with more values now that Dean/Registrar/VC
-- exist as roles to hand it to.
-- =====================================================================
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_result_status_check;
ALTER TABLE courses ADD CONSTRAINT courses_result_status_check
  CHECK (result_status IN (
    'draft',              -- not yet submitted
    'submitted_to_hod',   -- coordinator forwarded, awaiting HOD
    'hod_returned',       -- HOD sent back to coordinator
    'pending_dean',       -- HOD approved, awaiting Dean
    'dean_returned',      -- Dean sent back to HOD (HOD can fix + resubmit to Dean, or forward the return down to the coordinator)
    'pending_registrar',  -- Dean approved, awaiting Registrar/VC
    'registrar_returned', -- Registrar/VC sent back to Dean
    'final_approved'      -- Registrar or VC signed off — eligible for the student transcript view once CGPA/transcript generation (still blocked on the open grading-scale decision, see PLATFORM_BLUEPRINT.md §8) is built
  ));

-- =====================================================================
-- Phase 5 (Admission pipeline) — see PLATFORM_BLUEPRINT.md §3 and
-- DECISIONS.md "Phase 5". Full flow: Registrar batch-uploads candidates
-- for a Department + Academic Session → Registrar approves the batch
-- (offer-letter PDF emailed to each candidate with an accept link,
-- no login needed) → candidate accepts (uploads a signed scan) →
-- Accounts confirms payment → Registrar forwards paid+accepted
-- candidates to that Department's HOD desk (this queue is cumulative —
-- batches keep adding to it, per the brief: "should be added up as new
-- students get added") → HOD approves (only HOD can do this step; only
-- the Registrar can reject/withdraw a candidate earlier in the chain —
-- HOD has no reject power here, unlike the results chain). HOD approval
-- is the moment a matric number is actually assigned and the students
-- row is created — everything before that is a candidate, not yet a
-- student.
-- =====================================================================

-- Matric-number pattern, learned once from a sample string the
-- registrar/institution-coordinator provides (e.g. "DUFUHS/MED/21/001")
-- rather than hardcoded — see PLATFORM_BLUEPRINT.md §3. matric_prefix is
-- the institution's own code (DUFUHS); the department's own short_code
-- slots in next; delimiter/year-digits/seq-digits are inferred from the
-- sample and reused for every subsequent number. NULL until learned —
-- admission-batch approval refuses to assign matric numbers until this
-- is set, rather than guessing a format.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS matric_prefix TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS matric_delimiter TEXT NOT NULL DEFAULT '/';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS matric_year_digits INTEGER NOT NULL DEFAULT 2;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS matric_seq_digits INTEGER NOT NULL DEFAULT 3;

-- One upload = one batch, scoped to a single Department + Academic
-- Session (a registrar uploading candidates across several departments
-- does so as several batches — keeps "approve this batch" unambiguous
-- about which department's HOD queue it eventually feeds). status:
-- uploaded -> approved (offers sent) | rejected (registrar sends the
-- whole batch back with a reason; no partial-batch rejection — reject,
-- fix the file, re-upload).
CREATE TABLE IF NOT EXISTS admission_batches (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id      UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id       UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  academic_session_id UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  uploaded_by         UUID REFERENCES staff(id) ON DELETE SET NULL,
  status              TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN ('uploaded', 'approved', 'rejected')),
  reject_reason        TEXT,
  decided_by          UUID REFERENCES staff(id) ON DELETE SET NULL,
  decided_at          TIMESTAMPTZ,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One row per candidate in a batch. status walks forward only (no
-- "returned" steps in this chain the way results have — a rejected
-- batch just never advances any of its candidates, and a single bad
-- candidate row is fixed by re-upload, not by editing this row):
--   uploaded -> offer_sent -> accepted -> (payment_confirmed AND
--   school_fees_confirmed both toggle independently, see below —
--   BOTH are required before the Registrar's forward route will move a
--   candidate along) -> forwarded_to_hod -> admitted
-- withdrawn is a side-exit reachable from any pre-admitted state
-- (Registrar-only — see schema comment above).
CREATE TABLE IF NOT EXISTS admission_candidates (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  batch_id              UUID NOT NULL REFERENCES admission_batches(id) ON DELETE CASCADE,
  institution_id        UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id         UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  academic_session_id   UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  full_name             TEXT NOT NULL,
  email                 TEXT NOT NULL,
  phone                 TEXT,
  level                 INTEGER NOT NULL DEFAULT 100,
  status                TEXT NOT NULL DEFAULT 'uploaded' CHECK (status IN (
    'uploaded', 'offer_sent', 'accepted', 'forwarded_to_hod', 'admitted', 'withdrawn'
  )),
  -- Public accept-link token (see routes/admission.js) — a candidate
  -- has no platform account yet, so the offer email's link authenticates
  -- by possessing this token rather than by logging in.
  accept_token          TEXT UNIQUE,
  accept_token_expires_at TIMESTAMPTZ,
  offer_sent_at         TIMESTAMPTZ,
  accepted_at           TIMESTAMPTZ,
  -- Storage key (Supabase Storage, admission-documents bucket — see
  -- lib/storage.js's makeBucket pattern) for the candidate's uploaded
  -- signed acceptance-letter scan.
  acceptance_scan_key   TEXT,
  payment_confirmed     BOOLEAN NOT NULL DEFAULT false,
  payment_reference     TEXT,
  payment_confirmed_by  UUID REFERENCES staff(id) ON DELETE SET NULL,
  payment_confirmed_at  TIMESTAMPTZ,
  forwarded_at          TIMESTAMPTZ,
  forwarded_by          UUID REFERENCES staff(id) ON DELETE SET NULL,
  admitted_at           TIMESTAMPTZ,
  admitted_by           UUID REFERENCES staff(id) ON DELETE SET NULL,
  matric_number         TEXT,
  student_id            UUID REFERENCES students(id) ON DELETE SET NULL,
  withdrawn_at          TIMESTAMPTZ,
  withdrawn_by          UUID REFERENCES staff(id) ON DELETE SET NULL,
  withdraw_reason       TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_admission_candidates_batch ON admission_candidates(batch_id);
CREATE INDEX IF NOT EXISTS idx_admission_candidates_dept_status ON admission_candidates(department_id, status);
CREATE INDEX IF NOT EXISTS idx_admission_batches_dept ON admission_batches(department_id, status);

-- Second, separate payment gate (confirmed with Uchay): the pre-existing
-- payment_confirmed/payment_reference/payment_confirmed_by/payment_confirmed_at
-- columns above mean "acceptance fee paid" — a candidate must ALSO clear
-- full school fees (amount looked up from school_fee_schedule below, by
-- the candidate's own department + level) before the Registrar's forward-
-- to-HOD route will move them along (see routes/admission.js's forward
-- route — now requires both booleans, not just one). Same
-- confirmed-by-Accounts shape as the acceptance fee, just a second,
-- independent flag rather than overloading the first one, so both stay
-- individually reportable in the audit log.
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_confirmed BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_reference TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_confirmed_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_confirmed_at TIMESTAMPTZ;

-- Per-(department, level) school-fee schedule (confirmed with Uchay: the
-- amount varies by department/level, unlike the flat institution-wide
-- admission acceptance fee). One row per department+level; Institution
-- admin edits the whole small list at once and saves, same
-- delete-and-reinsert-the-whole-set shape as institution_grade_bands.
CREATE TABLE IF NOT EXISTS school_fee_schedule (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  level           INTEGER NOT NULL,
  amount          NUMERIC(12,2) NOT NULL CHECK (amount >= 0),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (department_id, level)
);
CREATE INDEX IF NOT EXISTS idx_school_fee_schedule_institution ON school_fee_schedule(institution_id);

-- Matric-number sequence counter, one row per (institution, department,
-- admission year) — "the first candidate in that department" per year,
-- matching the sample format's own year-scoping (DUFUHS/MED/21/001 vs
-- DUFUHS/MED/22/001 both starting at 001). next_seq is the number that
-- will be handed out next; incremented transactionally at HOD-approval
-- time, not at upload time, so an uploaded-but-never-admitted candidate
-- never burns a number.
CREATE TABLE IF NOT EXISTS matric_number_counters (
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  admission_year  INTEGER NOT NULL,
  next_seq        INTEGER NOT NULL DEFAULT 1,
  PRIMARY KEY (institution_id, department_id, admission_year)
);

-- Freed-number pool (see PLATFORM_BLUEPRINT.md §3 — a withdrawn
-- student's number goes back into circulation, lowest-first, but only
-- "before any course records exist" for that student — enforced in
-- routes/admission.js at withdrawal time, not here). A number sitting
-- here is handed out before matric_number_counters.next_seq is ever
-- touched again for that (department, year).
CREATE TABLE IF NOT EXISTS matric_number_freed_pool (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  admission_year  INTEGER NOT NULL,
  seq             INTEGER NOT NULL,
  freed_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_matric_freed_pool_lookup
  ON matric_number_freed_pool(institution_id, department_id, admission_year, seq);

-- =====================================================================
-- Phase 5b (Institution branding — letterhead + signatures) — see
-- DECISIONS.md "Phase 5b". Closes the honest gap Phase 5's offer letter
-- shipped with: these are storage keys (institution-assets bucket, see
-- lib/storage.js), not the images themselves — same "key in the DB,
-- signed URL minted fresh on read" convention as every other media
-- column in this schema. One image per role institution-wide (not per-
-- staff) — matches the existing "one Accounts office" pattern: the
-- signature stamped on a document is whichever image is currently on
-- file for that role, not tied to which individual staff is
-- currently VC/Registrar/Accounts.
-- =====================================================================
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS letterhead_key TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS vc_signature_key TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS registrar_signature_key TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS accounts_signature_key TEXT;

-- =====================================================================
-- Phase 6 (Carry-over/re-sit + Graduation) — grading scale foundation.
-- See PLATFORM_BLUEPRINT.md §8 item 2, resolved: rather than a single
-- platform-wide grading scale, each institution defines its own score
-- bands and degree-classification thresholds (confirmed with the user —
-- "varies from institution to institution"). The CGPA formula itself
-- (credit-weighted average) IS fixed platform-wide, per that same
-- conversation — only the bands/thresholds feeding into it are
-- per-institution config. See DECISIONS.md "Phase 6 — grading scale".
--
-- Both tables use a delete-and-reinsert-the-whole-set save pattern (see
-- routes/institutionAdmin.js) rather than per-row CRUD — an institution
-- coordinator edits their bands/thresholds as one small ordered list at
-- a time, same shape as the matric-pattern learn flow, so there's no
-- need for durable row ids the client tracks across edits.
-- =====================================================================
CREATE TABLE IF NOT EXISTS institution_grade_bands (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  letter_grade    TEXT NOT NULL,
  min_score       NUMERIC NOT NULL,
  max_score       NUMERIC NOT NULL,
  grade_point     NUMERIC NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_institution_grade_bands_institution
  ON institution_grade_bands(institution_id);

CREATE TABLE IF NOT EXISTS institution_degree_classifications (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  label           TEXT NOT NULL,
  min_cgpa        NUMERIC NOT NULL,
  max_cgpa        NUMERIC, -- NULL = open-ended top band (e.g. First Class, no upper bound)
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_institution_degree_classifications_institution
  ON institution_degree_classifications(institution_id);

-- credit_units didn't exist at all before Phase 6 — needed for the
-- credit-weighted CGPA formula. Defaults to 3 (the most common Nigerian
-- course-unit value) so existing courses aren't left at 0 (which would
-- silently exclude them from every student's CGPA once this ships).
ALTER TABLE courses ADD COLUMN IF NOT EXISTS credit_units INTEGER NOT NULL DEFAULT 3;
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_credit_units_check;
ALTER TABLE courses ADD CONSTRAINT courses_credit_units_check CHECK (credit_units > 0);

-- Per-student CGPA/status (see PLATFORM_BLUEPRINT.md §7 for the status
-- values). cgpa/total_credit_units are recomputed automatically — see
-- lib/grading.js's recomputeCgpaForRoster, called from hod.js's results
-- decision route the moment a course is HOD-approved.
ALTER TABLE students ADD COLUMN IF NOT EXISTS cgpa NUMERIC;
ALTER TABLE students ADD COLUMN IF NOT EXISTS total_credit_units INTEGER NOT NULL DEFAULT 0;
ALTER TABLE students ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE students DROP CONSTRAINT IF EXISTS students_status_check;
ALTER TABLE students ADD CONSTRAINT students_status_check
  CHECK (status IN ('active', 'suspended', 'withdrawn', 'on_probation', 'graduated', 'applicant'));
-- 'applicant' (2026-09-29): an admission applicant sitting the online
-- entrance test. The test engine identifies every candidate by a
-- students row + matric-style number, so each applicant who sits it gets
-- one, numbered with their application number (e.g. KFU/APP/25/0001).
-- These rows are left out of every ordinary student list.

-- A returning student's department + current level (confirmed with
-- Uchay: needed to look up their school-fee schedule row — see
-- school_fee_schedule above). Unlike an admission candidate (where both
-- live directly on admission_candidates), neither existed anywhere on
-- students before this: department only ever showed up per-course
-- (courses.department_id) and level only per-registration
-- (course_roster.level, which can even differ per course — a 300L
-- student sitting a 200L elective). Set once at HOD-approval time from
-- the admitted candidate's own department_id/level (routes/hod.js), and
-- manually editable afterwards (Institution admin -> student search —
-- see routes/institutionAdmin.js's academic-standing route). Deliberately
-- MANUAL for now — a bulk "promote a session" action with HOD-set
-- eligibility criteria (min CGPA, max carried-over courses, per-student
-- overrides) and automatic carryover-course flagging at registration is
-- real, wanted, and scoped for a follow-up, not built here; current_level
-- is the field that feature will update in bulk once it exists.
ALTER TABLE students ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE SET NULL;
ALTER TABLE students ADD COLUMN IF NOT EXISTS current_level INTEGER;

-- Bulk promotion (the follow-up feature flagged above, now built —
-- confirmed with Uchay): each HOD sets their OWN department's
-- eligibility criteria — a min CGPA and/or a max number of outstanding
-- carried-over (failed, not yet passed) courses. Both nullable: an unset
-- one just isn't checked, same "optional until configured" convention as
-- graduation requirements. A department with neither set can still run
-- bulk promotion — every active student at that level is then eligible
-- by default, same as having no gate at all.
ALTER TABLE departments ADD COLUMN IF NOT EXISTS promotion_min_cgpa NUMERIC;
ALTER TABLE departments ADD COLUMN IF NOT EXISTS promotion_max_carried_courses INTEGER;

-- Per-student manual override, on top of the computed CGPA/carry-over
-- check — Uchay's "department override list": an HOD can force-promote
-- a student who narrowly misses the numeric criteria, or force-hold one
-- who technically clears them (e.g. a pending disciplinary matter).
-- Consulted at both preview and promote time; an override always wins
-- over the computed result. One row per (department, student) — setting
-- a new decision replaces the old one, so there's never a stale
-- conflicting pair.
CREATE TABLE IF NOT EXISTS promotion_overrides (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  student_id      UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  decision        TEXT NOT NULL CHECK (decision IN ('promote', 'hold')),
  note            TEXT,
  created_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (department_id, student_id)
);

-- =====================================================================
-- Exams and Records office (see DECISIONS.md "Exams and Records office")
-- — a ratification gate inserted between Dean and Registrar/VC, plus the
-- custodian of appeal/exception logs. Confirmed with the user as its own
-- unit/office (head + members), not a plain role flag like VC/Registrar/
-- Accounts, since some institutions run this as a whole office rather
-- than one or two named officers. One office per institution (unlike
-- Faculties/Departments, of which there can be many) — enforced by the
-- UNIQUE on institution_id. Auto-created on first head/member assignment
-- (see routes/institutionAdmin.js), so an institution that doesn't use
-- this yet never gets an empty row.
-- =====================================================================
CREATE TABLE IF NOT EXISTS exams_records_offices (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id    UUID NOT NULL UNIQUE REFERENCES institutions(id) ON DELETE CASCADE,
  head_staff_id  UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Membership — same shape as staff.department_id ("home department").
-- The head (above) is also expected to be a member, but that's set by
-- convention in the assignment route, not enforced by a constraint here.
ALTER TABLE staff ADD COLUMN IF NOT EXISTS exams_records_office_id UUID REFERENCES exams_records_offices(id) ON DELETE SET NULL;

-- New results-chain stage: Dean's approval now lands here instead of
-- straight at Registrar/VC, and a Registrar/VC return comes back here
-- (one stage, per the existing "return goes back exactly one stage"
-- rule) rather than all the way to the Dean. Chain is now:
-- Coordinator -> HOD -> Dean -> Exams & Records -> Registrar/VC.
ALTER TABLE courses DROP CONSTRAINT IF EXISTS courses_result_status_check;
ALTER TABLE courses ADD CONSTRAINT courses_result_status_check
  CHECK (result_status IN (
    'draft',                    -- not yet submitted
    'submitted_to_hod',         -- coordinator forwarded, awaiting HOD
    'hod_returned',             -- HOD sent back to coordinator
    'pending_dean',             -- HOD approved, awaiting Dean
    'dean_returned',            -- Dean sent back to HOD
    'pending_exams_records',    -- Dean approved, awaiting Exams & Records ratification
    'exams_records_returned',   -- Exams & Records sent back to Dean
    'pending_registrar',        -- Exams & Records ratified, awaiting Registrar/VC
    'registrar_returned',       -- Registrar/VC sent back to Exams & Records
    'final_approved'            -- Registrar or VC signed off — eligible for the student transcript view once transcript generation (a separate, later piece of Phase 6) is built
  ));

-- Appeals/exceptions log (see DECISIONS.md "Exams and Records office" —
-- confirmed flag-only, no override: this table records that an appeal
-- was raised and how it was resolved, but never itself changes a
-- course's result_status or a student's score. An actual correction
-- still has to go back through the normal chain (the HOD who originally
-- submitted the result), same as any other correction.
CREATE TABLE IF NOT EXISTS result_appeals (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id       UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id            UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  matric_number        TEXT NOT NULL,
  note                 TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'resolved')),
  resolution_note       TEXT,
  raised_by_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL,
  resolved_by_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL,
  resolved_at          TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_result_appeals_institution ON result_appeals(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_result_appeals_course ON result_appeals(course_id);

-- =====================================================================
-- Transcript (see DECISIONS.md "Transcript: eligibility-gated request +
-- sign-off"). A student can only REQUEST one once they're "eligible" —
-- see lib/grading.js's transcriptEligibility for exactly what that
-- checks — then it goes through the same Accounts-confirms-payment ->
-- Registrar/VC-signs shape already used for admission (see
-- admission_candidates.payment_confirmed). The PDF itself is generated
-- on demand at download time (lib/transcript.js), never stored — it's
-- always built fresh from whatever the student's current grades/CGPA
-- are, same "computed live" reasoning as courseGradesSummary/CGPA.
-- =====================================================================
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS stamp_key TEXT;

CREATE TABLE IF NOT EXISTS transcript_requests (
  id                     UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id         UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id             UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  matric_number          TEXT NOT NULL,
  status                 TEXT NOT NULL DEFAULT 'pending_payment'
                           CHECK (status IN ('pending_payment', 'payment_confirmed', 'signed', 'rejected')),
  payment_reference      TEXT,
  payment_confirmed_by   UUID REFERENCES staff(id) ON DELETE SET NULL,
  payment_confirmed_at   TIMESTAMPTZ,
  signed_by              UUID REFERENCES staff(id) ON DELETE SET NULL,
  signed_at              TIMESTAMPTZ,
  reject_reason          TEXT,
  requested_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_transcript_requests_institution ON transcript_requests(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_transcript_requests_student ON transcript_requests(student_id);

-- =====================================================================
-- Programmes + course-creation approval (see DECISIONS.md "Course
-- creation: HOD create+assign, lecturer self-serve + HOD approval, and
-- Programmes"). A Programme is a department's degree/curriculum
-- container (e.g. "B.Sc Neurobiotics") — just a name + duration for
-- now, no required-course-list (that's a bigger "full curriculum"
-- addition, deliberately deferred). Courses can optionally tag onto
-- one, same "optional until an institution actually uses this
-- structure" convention as department_id/academic_session_id above.
-- =====================================================================
CREATE TABLE IF NOT EXISTS programmes (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  duration_years  INTEGER NOT NULL CHECK (duration_years > 0),
  created_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (department_id, name)
);

ALTER TABLE courses ADD COLUMN IF NOT EXISTS programme_id UUID REFERENCES programmes(id) ON DELETE SET NULL;

-- Course-creation approval gate. A course created directly by its HOD
-- (routes/hod.js's create-and-assign route) is auto-approved — the HOD
-- is already the authority. A course self-created by a lecturer
-- (routes/courses.js's existing POST /staff/courses) starts
-- 'pending_hod_approval' IF it's scoped to a department that currently
-- HAS an HOD — otherwise (no department, or a department with no HOD
-- yet) it's auto-approved too, same "don't require a gate nothing can
-- clear" reasoning as every other optional-until-adopted structure here.
-- Only 'approved' courses are offered to students for registration (see
-- routes/studentPortal.js's /student/courses and /register).
ALTER TABLE courses ADD COLUMN IF NOT EXISTS approval_status TEXT NOT NULL DEFAULT 'approved'
  CHECK (approval_status IN ('approved', 'pending_hod_approval', 'rejected'));
ALTER TABLE courses ADD COLUMN IF NOT EXISTS approved_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS approved_at TIMESTAMPTZ;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS approval_reject_reason TEXT;

-- =====================================================================
-- Semester registration (see DECISIONS.md "Semester registration:
-- separate from course registration, gated by payment or exemption") —
-- distinct from per-course registration (course_roster.registered_at):
-- this is a per-student, per-(session, term) administrative act, same
-- "Accounts confirms payment" shape as admission/transcript, that has
-- to be 'confirmed' before a student can register for ANY course
-- scoped to that session/term. A brand-new student's very first
-- semester is auto-confirmed the moment their HOD admits them (see
-- routes/hod.js's admission-approval route) — they already paid to get
-- their matric number, so there's nothing more to collect. A returning
-- student's later semester needs a fresh row each time, unless
-- students.registration_fee_exempt lets them skip payment entirely
-- (scholarship/waiver — see routes/institutionAdmin.js).
-- =====================================================================
ALTER TABLE students ADD COLUMN IF NOT EXISTS registration_fee_exempt BOOLEAN NOT NULL DEFAULT false;

CREATE TABLE IF NOT EXISTS semester_registrations (
  id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id       UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id           UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  matric_number        TEXT NOT NULL,
  academic_session_id  UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  term                 TEXT NOT NULL,
  status               TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'confirmed')),
  exempted             BOOLEAN NOT NULL DEFAULT false,
  payment_reference    TEXT,
  confirmed_by         UUID REFERENCES staff(id) ON DELETE SET NULL,
  confirmed_at         TIMESTAMPTZ,
  requested_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (student_id, academic_session_id, term)
);
CREATE INDEX IF NOT EXISTS idx_semester_registrations_institution ON semester_registrations(institution_id, status);
CREATE INDEX IF NOT EXISTS idx_semester_registrations_student ON semester_registrations(student_id);

-- Receipt upload (see DECISIONS.md "Semester registration: receipt
-- upload") — a student-attached proof of payment, same private-bucket-
-- plus-signed-URL treatment as admission's acceptance-letter scan
-- (routes/admission.js's admission_candidates.acceptance_scan_key),
-- reusing the same admission-documents bucket rather than a new one.
-- The pre-existing payment_reference text field stays as a fallback/
-- summary; this is the actual proof Accounts checks before confirming.
ALTER TABLE semester_registrations ADD COLUMN IF NOT EXISTS receipt_key TEXT;

-- Chat unread indicators (see DECISIONS.md "Chat unread indicators") —
-- deliberately cheap: one row per (reader, thread), holding only a
-- last-read timestamp, never one row per message. Reused across every
-- chat table in the app (exam_chat_messages, exam_session_chat_messages,
-- and future department/institution channels) by giving each kind of
-- thread its own thread_key namespace ("exam:<id>", "session:<id>", …) —
-- this table doesn't know or care which underlying chat table a
-- thread_key refers to, so adding a new chat type later needs zero
-- schema change here. A reader is either a staff member or a student
-- (same two-sender shape as lecture_chat_messages/exam_session_chat_
-- messages), never both — the two partial unique indexes below are each
-- reader kind's own upsert target.
CREATE TABLE IF NOT EXISTS chat_reads (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  reader_kind   TEXT NOT NULL CHECK (reader_kind IN ('staff', 'student')),
  staff_id   UUID REFERENCES staff(id) ON DELETE CASCADE,
  student_id    UUID REFERENCES students(id) ON DELETE CASCADE,
  thread_key    TEXT NOT NULL,
  last_read_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  CHECK (
    (reader_kind = 'staff' AND staff_id IS NOT NULL AND student_id IS NULL)
    OR (reader_kind = 'student' AND student_id IS NOT NULL AND staff_id IS NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_reads_staff_thread
  ON chat_reads(staff_id, thread_key) WHERE staff_id IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS idx_chat_reads_student_thread
  ON chat_reads(student_id, thread_key) WHERE student_id IS NOT NULL;

-- Course-level chat between co-teaching staff (see DECISIONS.md "Staff
-- chat channels: course chat") — distinct from exam_chat_messages
-- (scoped to one exam sitting): this one is a standing channel for the
-- course itself, visible to the same tier as everything else in
-- courses.js's "Co-teaching & co-invigilators" card — the coordinator
-- plus every invited co_lecturer/invigilator (loadAccessibleCourse),
-- not just whoever's monitoring a specific exam right now. Staff-only
-- (students aren't members of a course's staff), same shape as
-- exam_chat_messages.
CREATE TABLE IF NOT EXISTS course_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id     UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  staff_id   UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_course_chat_course ON course_chat_messages(course_id);

-- @Mention forwarding (see DECISIONS.md "Course chat @mentions",
-- lib/mentions.js). JSONB array of {id, fullName, role} for whichever
-- role tags in this message actually forwarded into a real staff DM —
-- NULL/empty means either no recognized tag was used, or a tag was
-- typed but the sender had no real channel to that role (message text
-- stays as-is either way; this column is only ever a record of what
-- ACTUALLY forwarded, never of what was typed).
ALTER TABLE course_chat_messages ADD COLUMN IF NOT EXISTS forwarded_mentions JSONB;

-- Institution-level staff direct messages (see DECISIONS.md "Staff chat
-- channels: institution role DMs") — Registrar/VC <-> Dean/HOD/Accounts,
-- Dean <-> HOD-in-their-faculty, Accounts <-> Accounts. Confirmed with
-- Uchay: one-on-one within each relationship, not a shared group
-- channel — so the higher role messages ONE specific person, and only
-- that pair sees the thread (see lib/staffDm.js's canStaffDm, which is
-- also what recomputes whether a pair is still allowed on every
-- request, since Dean/HOD/Accounts assignments can change over time).
-- thread_key is a deterministic pair key (both staff ids, sorted, so
-- either side computes the same key) — not a free-form channel string
-- like course/exam chat, since a DM has exactly one fixed pair of
-- participants, never a membership list to look up.
CREATE TABLE IF NOT EXISTS staff_dm_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  thread_key      TEXT NOT NULL,
  sender_id       UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  body            TEXT NOT NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_staff_dm_thread ON staff_dm_messages(thread_key);
CREATE INDEX IF NOT EXISTS idx_staff_dm_institution ON staff_dm_messages(institution_id);

-- =====================================================================
-- Graduation: requirement config + Dean-declares/Registrar-ratifies (see
-- PLATFORM_BLUEPRINT.md §6/§9 Phase 6, DECISIONS.md "Graduation
-- declaration + ratification"). Deliberately separate from the
-- already-existing "official transcript" request/sign-off flow
-- (transcript_requests/routes/transcript.js) — that flow already
-- produces a classified, watermarked PDF once every course a student
-- ever registered for is final_approved and passed
-- (lib/grading.js's transcriptEligibility), and this pass leaves that
-- gate exactly as it was rather than retroactively requiring ratification
-- first (see DECISIONS.md entry for the reasoning). What's added here is
-- the formal Dean-declares / Registrar-or-VC-ratifies step itself, which
-- moves students.status to 'graduated' (locking their academic record,
-- per PLATFORM_BLUEPRINT.md §7) and is the actual "did this student
-- graduate" record of truth.
-- =====================================================================

-- Institution-wide default thresholds — same simple single-holder-column
-- pattern as carryover_cgpa_policy above, not a separate table, since
-- most institutions will only ever need one shared default. NULL means
-- "not configured yet" for either (nothing is gated on graduation
-- requirements until an institution coordinator sets at least one).
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS grad_min_cgpa NUMERIC;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS grad_min_credit_units INTEGER;

-- Per-programme override of the institution default (see
-- PLATFORM_BLUEPRINT.md §6 — "per Department/Program"). A programme with
-- no row here simply falls back to the institution-wide default above;
-- either column can be overridden independently (a NULL override column
-- falls back to the institution default for just that column, not both).
CREATE TABLE IF NOT EXISTS programme_graduation_requirements (
  programme_id     UUID PRIMARY KEY REFERENCES programmes(id) ON DELETE CASCADE,
  institution_id    UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  min_cgpa          NUMERIC,
  min_credit_units  INTEGER,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_programme_grad_requirements_institution
  ON programme_graduation_requirements(institution_id);

-- One declaration record per student — re-used (updated in place) across
-- a return/re-declare cycle rather than accumulating a new row each time,
-- same "one live record, not a growing history" shape as
-- semester_registrations. cgpa/total_credit_units/classification are
-- snapshotted at declaration time purely for the Registrar/VC's review
-- screen (so they see the figures the Dean actually looked at); the
-- ratification decision itself re-runs eligibility fresh against the
-- student's CURRENT grades rather than trusting this snapshot, in case
-- something changed between declaration and ratification (see
-- routes/graduation.js).
CREATE TABLE IF NOT EXISTS graduation_declarations (
  id                                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id                      UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id                          UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  matric_number                       TEXT NOT NULL,
  programme_id                        UUID REFERENCES programmes(id) ON DELETE SET NULL,
  status                              TEXT NOT NULL DEFAULT 'pending_registrar'
                                       CHECK (status IN ('pending_registrar', 'registrar_returned', 'ratified')),
  cgpa_at_declaration                 NUMERIC,
  total_credit_units_at_declaration   INTEGER,
  classification_at_declaration       TEXT,
  declared_by                         UUID REFERENCES staff(id) ON DELETE SET NULL,
  declared_at                         TIMESTAMPTZ NOT NULL DEFAULT now(),
  decided_by                          UUID REFERENCES staff(id) ON DELETE SET NULL,
  decided_at                          TIMESTAMPTZ,
  return_note                         TEXT,
  UNIQUE (institution_id, student_id)
);
CREATE INDEX IF NOT EXISTS idx_graduation_declarations_institution_status
  ON graduation_declarations(institution_id, status);

-- =====================================================================
-- Audit log (see DECISIONS.md "Phase 7: audit log" and
-- PLATFORM_BLUEPRINT.md §9 Phase 7) — one cross-cutting, append-only
-- table fed by `lib/auditLog.js`'s `recordActivity()`, called from
-- every mutating route this covers (results pipeline, transcript,
-- admission, graduation, student status, roster/registration, role
-- assignments). Scope confirmed with Uchay: the platform-ACTION log
-- only (not login/session security events — a separate, bigger piece
-- of infrastructure this doesn't attempt), visible to the Institution
-- Coordinator only for now, retained indefinitely (this is the
-- opposite of the 14-day course-chat purge — an appeal or legal
-- dispute can surface years later, so nothing here ever auto-deletes,
-- and there is deliberately no delete route for this table at all).
--
-- `actor_role` is a free-text label the CALL SITE supplies (e.g.
-- "hod", "dean", "registrar", "vc", "exams_records",
-- "institution_coordinator", "accounts", "course_coordinator",
-- "student") rather than something derived from the staff row at
-- query time — HOD/Dean/Registrar/VC are which CURRENT holder of a
-- structural single-holder slot (departments.head_staff_id etc.),
-- not a boolean flag on the staff, and a person can stop being HOD
-- long after an action they took as HOD needs to still read "HOD" in
-- the log. Recording the label at the moment of the action, not
-- re-deriving it later, is what keeps the log accurate after a role
-- changes hands.
--
-- `entity_type`/`entity_id` point at whatever the action was on
-- (a course, a student, a transcript request, a graduation
-- declaration...) — not a foreign key, deliberately: the target row
-- can later be deleted (e.g. a course), and the log entry must
-- survive that untouched, which a real FK (even ON DELETE SET NULL)
-- would undermine by nulling out or blocking the delete.
-- `matric_number` is denormalized alongside it specifically because
-- that's how an appeal actually gets searched ("show me everything
-- that ever touched this student's record"), without joining through
-- whatever entity_type the row happens to be.
--
-- `before`/`after` (JSONB) hold whatever fields actually changed, not
-- a full-row snapshot — e.g. a score edit stores {score: 62} ->
-- {score: 68}, not the whole answers row. NULL `before` means the
-- action created something rather than changed it (e.g. an admission
-- approval); NULL `after` means it removed/rejected something.
CREATE TABLE IF NOT EXISTS audit_log (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id   UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  actor_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL,
  actor_name       TEXT,   -- denormalized alongside actor_staff_id, same reasoning as matric_number below — survives the staff row being deleted
  actor_role       TEXT NOT NULL,
  action           TEXT NOT NULL,   -- e.g. 'result.score_edit', 'student.status_change', 'transcript.sign'
  entity_type      TEXT NOT NULL,   -- e.g. 'course', 'student', 'transcript_request'
  entity_id        UUID,
  matric_number    TEXT,
  before_value     JSONB,
  after_value      JSONB,
  reason           TEXT,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_audit_log_institution_created ON audit_log(institution_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_audit_log_matric ON audit_log(institution_id, matric_number);
CREATE INDEX IF NOT EXISTS idx_audit_log_entity ON audit_log(entity_type, entity_id);

-- Forgot-password (see DECISIONS.md "Forgot password: staff + student
-- portal"). Additive columns for a database that already had staff/
-- students tables before this shipped — same "additive migration
-- guards" reasoning as the rest of this section. One-time token per
-- account (not a separate tokens table), same shape as
-- admission_candidates.accept_token/accept_token_expires_at above:
-- requesting a new reset link simply overwrites the previous token,
-- which is the correct behavior (only the newest link should work) and
-- keeps this to a plain nullable pair of columns rather than a table
-- that would need its own cleanup job.
ALTER TABLE staff ADD COLUMN IF NOT EXISTS reset_token TEXT;
ALTER TABLE staff ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_staff_reset_token ON staff(reset_token) WHERE reset_token IS NOT NULL;

ALTER TABLE students ADD COLUMN IF NOT EXISTS reset_token TEXT;
ALTER TABLE students ADD COLUMN IF NOT EXISTS reset_token_expires_at TIMESTAMPTZ;
CREATE UNIQUE INDEX IF NOT EXISTS idx_students_reset_token ON students(reset_token) WHERE reset_token IS NOT NULL;

-- =====================================================================
-- Raw-score manual entry + bulk upload, HOD/Dean batch declaration
-- (see campusa-pending-corrections.md "C. Results entry, bulk upload &
-- role-based results UI", decided 2026-09-29 with Uchay). Two additions:
--
-- 1. Raw-score entry mode — an alternative to the exam/question
--    infrastructure `courseGradesSummary()` normally pools from. A
--    course opts into it (result_entry_mode = 'raw') the moment a
--    coordinator or HOD enters/uploads a raw score for it; from then on
--    courseGradesSummary() (see lib/grading.js) reads course_result_
--    entries instead of exams/answers for that course. raw_ca_max_score/
--    raw_main_max_score are course-level ("CA out of 30, exam out of
--    70") since a raw score is a plain number, not tied to a graded
--    question's own point value the way the exam path is.
--    Entries are deliberately editable/re-saveable (see DECISIONS.md
--    "raw-score entry: Option B") — upsert-in-place, not an append-only
--    history — a coordinator can revise a mistyped score right up until
--    the course is finalized and submitted to the HOD.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS result_entry_mode TEXT NOT NULL DEFAULT 'exam'
  CHECK (result_entry_mode IN ('exam', 'raw'));
ALTER TABLE courses ADD COLUMN IF NOT EXISTS raw_ca_max_score NUMERIC NOT NULL DEFAULT 30 CHECK (raw_ca_max_score > 0);
ALTER TABLE courses ADD COLUMN IF NOT EXISTS raw_main_max_score NUMERIC NOT NULL DEFAULT 100 CHECK (raw_main_max_score > 0);

CREATE TABLE IF NOT EXISTS course_result_entries (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  course_id       UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  matric_number   TEXT NOT NULL,
  ca_score        NUMERIC,
  main_score      NUMERIC,
  entered_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  entered_at      TIMESTAMPTZ,
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, matric_number)
);
CREATE INDEX IF NOT EXISTS idx_course_result_entries_course ON course_result_entries(course_id);

-- 2. Dean's batch "Declare" action (see DECISIONS.md "Dean declares +
--    stamps seal — Option 2: a real, separate event"). Dean's per-course
--    approve/reject stays exactly as it was (see routes/dean.js) — this
--    is an ADDITIONAL step: once every course in a Department+Level+
--    Session group is individually approved (result_status =
--    'pending_registrar'), the Dean "Declares" that whole group in one
--    action. Declaring doesn't change result_status again (Registrar/VC
--    still makes the real final decision on each course) — it's the
--    formal batch event the University seal/stamp is attached to, and
--    it marks the group so it doesn't show up to be declared twice.
CREATE TABLE IF NOT EXISTS course_result_declarations (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id        UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id         UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  level                 INTEGER,
  academic_session_id   UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
  declared_by           UUID REFERENCES staff(id) ON DELETE SET NULL,
  declared_at           TIMESTAMPTZ NOT NULL DEFAULT now(),
  course_count          INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS idx_course_result_declarations_department
  ON course_result_declarations(department_id, level, academic_session_id);

ALTER TABLE courses ADD COLUMN IF NOT EXISTS declaration_id UUID REFERENCES course_result_declarations(id) ON DELETE SET NULL;

-- =====================================================================
-- Departmental Seal (HOD) / Faculty Seal (Dean) — 2026-09-29, Uchay:
-- "Dean and HOD pages must now have place for Departmental and Faculty
-- Seal. So than when they approve, the seal get stamped on the result
-- before it move to the right person." Mirrors institutions'
-- letterhead/signature asset-slot pattern (institutionAdmin.js's
-- ASSET_SLOTS) one level down: each department manages its own seal
-- image, each faculty its own, uploaded/removed from the HOD's/Dean's
-- own page (not institution-admin-scoped) via the institution-assets
-- storage bucket, keyed "dept-seal/<department_id>.<ext>" /
-- "faculty-seal/<faculty_id>.<ext>".
--
-- "Stamped on the result before it moves to the right person": there is
-- no per-course PDF/certificate in this codebase today (only the final
-- transcript PDF does, with its own institution-level stamp), so a
-- literal visual stamp has no document to land on yet. Until that's
-- resolved with Uchay, the buildable, unambiguous interim is a durable
-- snapshot: the seal key in effect at the moment HOD/Dean approves is
-- copied onto the course row, so "approved under this seal" is
-- permanently recorded and ready to render wherever a document
-- eventually needs it (transcript, certificate, etc).
ALTER TABLE departments ADD COLUMN IF NOT EXISTS seal_key TEXT;
ALTER TABLE faculties ADD COLUMN IF NOT EXISTS seal_key TEXT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS hod_seal_key TEXT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS dean_seal_key TEXT;

-- Who/when for each stage's stamp specifically (see lib/resultSheet.js).
-- courses.result_decided_by/result_decided_at already exist but get
-- overwritten at every stage transition — by the time Dean approves,
-- they point at the Dean, and the HOD's own approval details are gone.
-- These two extra pairs are snapshotted at the same instant as
-- hod_seal_key/dean_seal_key above, so the Result Sheet can correctly
-- print "Approved by <HOD name>, <date>" AND "Approved by <Dean name>,
-- <date>" even after the course has moved past both of them.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS hod_decided_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS hod_decided_at TIMESTAMPTZ;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS dean_decided_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS dean_decided_at TIMESTAMPTZ;

-- Transcript payment receipt upload (2026-09-29, Uchay: "does the
-- transcript request have an option for the student to upload a
-- receipt... which must get to Accounts before approval?"). Mirrors
-- semester_registrations.receipt_key exactly (same admissionDocuments
-- bucket, same "student uploads a proof-of-payment file, Accounts sees
-- a link before confirming" shape) — today's transcript flow only had a
-- typed payment_reference with nothing behind it. Applies to the
-- existing (soon to be renamed "Student transcript") transcript_requests
-- table now; the still-unbuilt Official transcript table (see Section B)
-- must get the equivalent column from day one when it's built, not
-- bolted on after.
ALTER TABLE transcript_requests ADD COLUMN IF NOT EXISTS receipt_key TEXT;

-- =====================================================================
-- Official transcript (see campusa-pending-corrections.md "B. Transcript
-- model — split into two distinct things", fully decided 2026-09-28/29,
-- built 2026-09-29). Distinct from transcript_requests above (which is
-- the existing self-download "Student transcript") — this is the
-- institution-to-institution copy: never downloadable by the student,
-- reviewed and marked sent by Registrar/VC or Exams & Records, never
-- actually emailed (no SMTP integration yet — "sent" just means
-- reviewed and approved to go out).
--
-- Status machine mirrors transcript_requests' own convention exactly
-- (conditional UPDATE ... WHERE status = '<expected>', 0 rows = 404):
--   pending_payment -> payment_confirmed -> sent
--                   \-> (Accounts never touches it again once confirmed)
--   payment_confirmed -> rejected (reviewer declines)
-- A rejected request doesn't block a new one — same "can always
-- re-request" convention as transcript_requests.
--
-- region drives which of the 5 institutions.official_transcript_fee_*
-- columns below applies; 'national' is a flat fee, the other four are
-- the International sub-tiers (RESOLVED 2026-09-29 hybrid pricing).
-- receipt_key included from day one per Uchay's explicit instruction
-- (see the "receipt upload" comment just above) — not bolted on later.
CREATE TABLE IF NOT EXISTS official_transcript_requests (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id        UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id            UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  matric_number         TEXT NOT NULL,
  destination_org_name  TEXT NOT NULL,
  destination_email     TEXT NOT NULL,
  region                TEXT NOT NULL CHECK (region IN ('national', 'africa', 'america', 'europe', 'asia')),
  status                TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'payment_confirmed', 'sent', 'rejected')),
  payment_reference     TEXT,
  receipt_key           TEXT,
  payment_confirmed_by  UUID REFERENCES staff(id) ON DELETE SET NULL,
  payment_confirmed_at  TIMESTAMPTZ,
  reviewed_by           UUID REFERENCES staff(id) ON DELETE SET NULL,
  reviewed_at           TIMESTAMPTZ,
  reject_reason         TEXT,
  requested_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_official_transcript_requests_student ON official_transcript_requests(student_id);
CREATE INDEX IF NOT EXISTS idx_official_transcript_requests_institution_status ON official_transcript_requests(institution_id, status);

-- Fees (RESOLVED 2026-09-29 hybrid): Student transcript stays one flat
-- fee (self-download, no destination). Official transcript splits
-- National (flat) vs. International, and International itself further
-- splits into 4 regions — 5 configurable amounts total. Currency and
-- bank details are NOT duplicated here — both transcript flows reuse
-- institutions.admission_fee_currency/admission_bank_* (same account
-- presumably, per the original decision).
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS student_transcript_fee_amount NUMERIC(12,2);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS official_transcript_fee_national NUMERIC(12,2);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS official_transcript_fee_africa NUMERIC(12,2);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS official_transcript_fee_america NUMERIC(12,2);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS official_transcript_fee_europe NUMERIC(12,2);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS official_transcript_fee_asia NUMERIC(12,2);

-- Verification of Academic Records (2026-09-29) — a distinct third
-- transcript-family flow: an external body asks the University to
-- confirm a student's records are authentic. Student-initiated, one
-- flat university-wide fee (no region tiers, per Uchay's explicit
-- "university-wide setting" instruction — unlike Official transcript's
-- destination-region pricing), Accounts confirms payment, Registrar/VC
-- sends the verification to the requesting body. receipt_key included
-- from day one, same as the other two request tables.
CREATE TABLE IF NOT EXISTS academic_verification_requests (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id        UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id            UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  matric_number         TEXT NOT NULL,
  destination_org_name  TEXT NOT NULL,
  destination_email     TEXT NOT NULL,
  request_detail        TEXT,
  status                TEXT NOT NULL DEFAULT 'pending_payment' CHECK (status IN ('pending_payment', 'payment_confirmed', 'sent', 'rejected')),
  payment_reference     TEXT,
  receipt_key           TEXT,
  payment_confirmed_by  UUID REFERENCES staff(id) ON DELETE SET NULL,
  payment_confirmed_at  TIMESTAMPTZ,
  sent_by               UUID REFERENCES staff(id) ON DELETE SET NULL,
  sent_at               TIMESTAMPTZ,
  reject_reason         TEXT,
  requested_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_academic_verification_requests_student ON academic_verification_requests(student_id);
CREATE INDEX IF NOT EXISTS idx_academic_verification_requests_institution_status ON academic_verification_requests(institution_id, status);

ALTER TABLE institutions ADD COLUMN IF NOT EXISTS academic_verification_fee_amount NUMERIC(12,2);

-- Student's programme (2026-09-29) — same nullable, manually-set
-- pattern as students.department_id/current_level just above (set at
-- HOD-approval time isn't possible yet: admission_candidates carries no
-- programme, only department — so this starts NULL and is set/corrected
-- manually, same "Institution admin -> student search" screen). Added
-- specifically so the transcript can print a degree title ("B.Sc.
-- Mathematics") instead of only a department name — see lib/
-- transcript.js's programmeName field.
ALTER TABLE students ADD COLUMN IF NOT EXISTS programme_id UUID REFERENCES programmes(id) ON DELETE SET NULL;

-- Department shared documents (2026-09-29) — a central, login-gated
-- place for a department's own general paperwork (minutes, memos,
-- forms — NOT course/lecture material, which stays on Classroom's
-- lecture-media). Confirmed with Uchay via 3 questions: (1) gated by
-- being logged in as staff of that department, not a bare shareable
-- link — same "know who's looking" posture as every other private
-- bucket in this app; (2) any department staff can upload/view, but
-- only the HOD can delete — upload is open contribution, delete stays a
-- controlled action; (3) general department documents, a distinct
-- concept from teaching materials.
CREATE TABLE IF NOT EXISTS department_documents (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  uploaded_by     UUID REFERENCES staff(id) ON DELETE SET NULL,
  file_key        TEXT NOT NULL,
  file_name       TEXT NOT NULL,
  content_type    TEXT,
  file_size       INTEGER,
  uploaded_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_department_documents_department ON department_documents(department_id, uploaded_at DESC);

-- University logo (2026-09-29, Uchay: "include the University logo in
-- settings so it appears across every aspect of the platform, must not
-- take so much space") — same private-bucket/signed-URL asset shape as
-- letterhead/signatures/stamp (see routes/institutionAdmin.js's
-- ASSET_SLOTS), uploaded through that same Institution admin -> Assets
-- panel. Unlike those (which only ever get embedded into a generated
-- PDF), this one is read back by ordinary logged-in staff/student pages
-- too — see routes/staff.js's and routes/studentPortal.js's small
-- read-only "/*/institution-logo" routes, kept separate from the
-- Institution-Coordinator-only /institution-admin/assets endpoint so
-- any staff or student (not just the coordinator) can fetch it for
-- their own page header.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS logo_key TEXT;

-- School fees account book (2026-09-29, Uchay: "total number of students
-- who have paid school fees in a year, and the sum total, filtered by
-- department and level... since the school's inception"). Decisions:
--   * Amount auto-fills from school_fee_schedule (department + level) when
--     Accounts confirms, and Accounts can change it (part-payment,
--     scholarship). Stored per payment so later schedule changes never
--     rewrite history.
--   * "A year" = academic session.
--   * Payments confirmed before this existed have amount_paid NULL —
--     Accounts can fill them in from the account book (backfill), and the
--     totals report how many are still missing an amount.
-- Department / programme / level are snapshotted at confirmation so a
-- student's later promotion or transfer doesn't move old money between
-- rows of the book; older rows fall back to the student's current values.
ALTER TABLE semester_registrations ADD COLUMN IF NOT EXISTS amount_paid NUMERIC(12,2) CHECK (amount_paid IS NULL OR amount_paid >= 0);
ALTER TABLE semester_registrations ADD COLUMN IF NOT EXISTS level_at_payment INTEGER;
ALTER TABLE semester_registrations ADD COLUMN IF NOT EXISTS department_id_at_payment UUID REFERENCES departments(id) ON DELETE SET NULL;
ALTER TABLE semester_registrations ADD COLUMN IF NOT EXISTS programme_id_at_payment UUID REFERENCES programmes(id) ON DELETE SET NULL;
-- A new student's first semester is auto-confirmed at HOD admission
-- (routes/hod.js) — that money was already counted as the candidate's
-- school fees (admission_candidates.school_fees_amount below), so these
-- rows are flagged and left out of the book to avoid counting it twice.
ALTER TABLE semester_registrations ADD COLUMN IF NOT EXISTS from_admission BOOLEAN NOT NULL DEFAULT false;
-- Backfill the flag for rows created before it existed: the auto-row is
-- inserted in the same request that admits the candidate.
UPDATE semester_registrations sr SET from_admission = true
FROM admission_candidates ac
WHERE NOT sr.from_admission
  AND ac.student_id = sr.student_id
  AND ac.academic_session_id = sr.academic_session_id
  AND ac.admitted_at IS NOT NULL AND sr.confirmed_at IS NOT NULL
  AND abs(extract(epoch FROM sr.confirmed_at - ac.admitted_at)) < 300;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_amount NUMERIC(12,2) CHECK (school_fees_amount IS NULL OR school_fees_amount >= 0);
CREATE INDEX IF NOT EXISTS idx_semester_registrations_book ON semester_registrations(institution_id, academic_session_id) WHERE status = 'confirmed';

-- =====================================================================
-- Applications for admission (2026-09-29). Applicants register on a
-- public per-institution portal (/apply/<short_name>), pick a programme,
-- fill in the application form (personal details, JAMB UTME 4 subjects,
-- WAEC 5 compulsory + up to 2 optional), upload documents and an
-- application-fee receipt, and submit. The Registrar sees every
-- application with an automatic eligibility check (reasons shown) and
-- can offer admission, which hands the applicant into the existing
-- admission_candidates pipeline (offer letter -> acceptance fee ->
-- school fees -> HOD -> matric number). Decisions with Uchay:
--   * each programme has its own 5 required WAEC subjects AND its own 4
--     required JAMB subjects (English + 3), both checked;
--   * age is captured as date of birth;
--   * there is an application fee: receipt upload, Accounts confirms;
--   * uploads: passport photo, WAEC result, JAMB result slip, birth
--     certificate (all in the private admission-documents bucket).
-- =====================================================================
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS degree_awarded TEXT;
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS accepting_applications BOOLEAN NOT NULL DEFAULT false;
-- Optional per-programme JAMB cut-off; NULL = use the institution's.
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS jamb_cutoff INTEGER CHECK (jamb_cutoff IS NULL OR (jamb_cutoff BETWEEN 0 AND 400));

CREATE TABLE IF NOT EXISTS programme_required_subjects (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  programme_id  UUID NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  exam          TEXT NOT NULL CHECK (exam IN ('waec', 'jamb')),
  subject       TEXT NOT NULL,
  UNIQUE (programme_id, exam, subject)
);

-- Institution-wide application settings + eligibility criteria.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS applications_open BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS application_session_id UUID REFERENCES academic_sessions(id) ON DELETE SET NULL;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS application_close_date DATE;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS application_fee_amount NUMERIC(12,2) CHECK (application_fee_amount IS NULL OR application_fee_amount >= 0);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_min_waec_grade TEXT NOT NULL DEFAULT 'C6';
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_jamb_cutoff INTEGER CHECK (admission_jamb_cutoff IS NULL OR (admission_jamb_cutoff BETWEEN 0 AND 400));
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_min_age INTEGER CHECK (admission_min_age IS NULL OR admission_min_age BETWEEN 10 AND 60);
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_max_waec_sittings INTEGER NOT NULL DEFAULT 2 CHECK (admission_max_waec_sittings IN (1, 2));

-- Applicant portal accounts — separate from students (no matric number
-- yet) and from staff. One account per email per institution.
CREATE TABLE IF NOT EXISTS applicants (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id          UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  email                   TEXT NOT NULL,
  password_hash           TEXT NOT NULL,
  email_verified_at       TIMESTAMPTZ,
  verify_token            TEXT UNIQUE,
  reset_token             TEXT UNIQUE,
  reset_token_expires_at  TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, email)
);

-- One application per applicant per admission session. JAMB and WAEC
-- results are JSON arrays: jamb_subjects [{subject, score}],
-- waec_results [{subject, grade, sitting, optional}].
CREATE TABLE IF NOT EXISTS applications (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id          UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  applicant_id            UUID NOT NULL REFERENCES applicants(id) ON DELETE CASCADE,
  academic_session_id     UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  programme_id            UUID REFERENCES programmes(id) ON DELETE SET NULL,
  status                  TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted')),
  first_name              TEXT,
  middle_name             TEXT,
  surname                 TEXT,
  certificate_name        TEXT,
  country                 TEXT,
  state_of_origin         TEXT,
  state_of_residence      TEXT,
  gender                  TEXT CHECK (gender IS NULL OR gender IN ('Male', 'Female')),
  date_of_birth           DATE,
  contact_address         TEXT,
  guardian_name           TEXT,
  guardian_phone          TEXT,
  email                   TEXT,
  phone                   TEXT,
  jamb_reg_number         TEXT,
  jamb_subjects           JSONB NOT NULL DEFAULT '[]',
  waec_exam_number        TEXT,
  waec_sittings           INTEGER NOT NULL DEFAULT 1 CHECK (waec_sittings IN (1, 2)),
  waec_results            JSONB NOT NULL DEFAULT '[]',
  passport_key            TEXT,
  waec_doc_key            TEXT,
  jamb_doc_key            TEXT,
  birth_cert_key          TEXT,
  payment_reference       TEXT,
  receipt_key             TEXT,
  payment_confirmed       BOOLEAN NOT NULL DEFAULT false,
  payment_confirmed_by    UUID REFERENCES staff(id) ON DELETE SET NULL,
  payment_confirmed_at    TIMESTAMPTZ,
  -- Registrar's decision (round 2): offered -> becomes an
  -- admission_candidates row; not_offered -> closed.
  registrar_decision      TEXT CHECK (registrar_decision IS NULL OR registrar_decision IN ('offered', 'not_offered')),
  decided_by              UUID REFERENCES staff(id) ON DELETE SET NULL,
  decided_at              TIMESTAMPTZ,
  admission_candidate_id  UUID REFERENCES admission_candidates(id) ON DELETE SET NULL,
  submitted_at            TIMESTAMPTZ,
  created_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (applicant_id, academic_session_id)
);
CREATE INDEX IF NOT EXISTS idx_applications_institution_session ON applications(institution_id, academic_session_id, status);

-- University entrance exam (post-UTME screening) — added 2026-09-29 at
-- Uchay's request: "admission status on registrar based on University
-- entrance exam score cut off per programme". The Registrar records each
-- applicant's score; each programme has its own cut-off; the Registrar's
-- list shows passed / below cut-off / awaiting score alongside the
-- JAMB/WAEC eligibility check. Scores are out of the institution's
-- entrance_exam_max_score (default 100).
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS entrance_exam_max_score INTEGER NOT NULL DEFAULT 100 CHECK (entrance_exam_max_score BETWEEN 1 AND 1000);
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS entrance_exam_cutoff NUMERIC(7,2) CHECK (entrance_exam_cutoff IS NULL OR entrance_exam_cutoff >= 0);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS entrance_exam_score NUMERIC(7,2) CHECK (entrance_exam_score IS NULL OR entrance_exam_score >= 0);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS entrance_exam_recorded_by UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS entrance_exam_recorded_at TIMESTAMPTZ;

-- Application number (2026-09-29), e.g. KFU/APP/25/0001 — given when an
-- application is submitted. It's the applicant's exam number for the
-- university entrance test (the online test engine identifies every
-- candidate by a matric-style number) and the reference staff quote.
ALTER TABLE applications ADD COLUMN IF NOT EXISTS application_number TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_applications_number ON applications(institution_id, application_number) WHERE application_number IS NOT NULL;
CREATE TABLE IF NOT EXISTS application_number_counters (
  institution_id       UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  academic_session_id  UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  last_value           INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (institution_id, academic_session_id)
);

-- Admissions department (2026-09-29, Uchay: "the admission would be like
-- other departments... all settings regarding admission should be set
-- by HOD admission. The admin will assign it like other HODs"). The
-- University admin creates an ordinary department (e.g. "Admissions
-- Office") and marks it as the admissions department; its HOD owns every
-- admission setting and runs the entrance test through the normal staff
-- tabs. One per institution.
ALTER TABLE departments ADD COLUMN IF NOT EXISTS is_admissions BOOLEAN NOT NULL DEFAULT false;
CREATE UNIQUE INDEX IF NOT EXISTS idx_departments_one_admissions ON departments(institution_id) WHERE is_admissions;

-- Entrance test link (2026-09-29): the applicant's test-taker record,
-- which exam is THE entrance exam for the admission session (set by the
-- Admissions HOD), and whether its results are released to applicants.
-- An online score flows in automatically once fully graded; a typed or
-- uploaded (paper) score in applications.entrance_exam_score overrides it.
ALTER TABLE applications ADD COLUMN IF NOT EXISTS student_id UUID REFERENCES students(id) ON DELETE SET NULL;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS entrance_exam_id UUID REFERENCES exams(id) ON DELETE SET NULL;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS entrance_results_released BOOLEAN NOT NULL DEFAULT false;

-- Offer admission from applications (2026-09-29). Offered applicants
-- become admission_candidates in a new admission batch for their
-- programme's department, so the Registrar's existing batch Approve step
-- emails their offer letters and the rest of the pipeline (acceptance
-- fee, school fees, HOD, matric number) is unchanged. The programme
-- travels with them so the new student record gets it on admission.
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS programme_id UUID REFERENCES programmes(id) ON DELETE SET NULL;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS application_id UUID REFERENCES applications(id) ON DELETE SET NULL;

-- Messages to applicants (2026-09-29) — the Registrar / Admissions HOD
-- writes a subject and message (exam date, venue, link...) and sends it
-- to a chosen group. Each message is emailed and also shown in every
-- recipient's admission portal (so an email lost to spam still reaches
-- them). Emails go out in the background; the counts show progress.
CREATE TABLE IF NOT EXISTS application_messages (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  sent_by         UUID REFERENCES staff(id) ON DELETE SET NULL,
  subject         TEXT NOT NULL,
  body            TEXT NOT NULL,
  audience        TEXT NOT NULL,
  recipient_count INTEGER NOT NULL DEFAULT 0,
  emailed_count   INTEGER NOT NULL DEFAULT 0,
  failed_count    INTEGER NOT NULL DEFAULT 0,
  email_status    TEXT NOT NULL DEFAULT 'sending' CHECK (email_status IN ('sending', 'done', 'not_configured')),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS application_message_recipients (
  message_id      UUID NOT NULL REFERENCES application_messages(id) ON DELETE CASCADE,
  application_id  UUID NOT NULL REFERENCES applications(id) ON DELETE CASCADE,
  emailed         BOOLEAN NOT NULL DEFAULT false,
  PRIMARY KEY (message_id, application_id)
);
CREATE INDEX IF NOT EXISTS idx_application_message_recipients_app ON application_message_recipients(application_id);

-- Entrance test per programme (2026-09-29, Uchay: "a separate test per
-- programme"). Each programme points at its own entrance exam (a test
-- paper in the admissions department). A programme without one falls
-- back to institutions.entrance_exam_id (the default test paper).
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS entrance_exam_id UUID REFERENCES exams(id) ON DELETE SET NULL;

-- Application fee as an eligibility rule (2026-09-29): Accounts confirms
-- or rejects the applicant's receipt. A rejected receipt carries the
-- reason; the applicant uploads a new one from their portal, which
-- clears it and puts them back in the Accounts queue.
ALTER TABLE applications ADD COLUMN IF NOT EXISTS fee_rejected_reason TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS fee_rejected_at TIMESTAMPTZ;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS fee_rejected_by UUID REFERENCES staff(id) ON DELETE SET NULL;

-- Department document folders, Drive-style (2026-10-02). Nested folders
-- per department; files with folder_id NULL stay at the top level.
-- Deleting a folder cascades to its subfolders and file rows (the route
-- removes the stored files first).
CREATE TABLE IF NOT EXISTS department_folders (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  parent_id       UUID REFERENCES department_folders(id) ON DELETE CASCADE,
  name            TEXT NOT NULL,
  created_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_department_folders_parent ON department_folders(department_id, parent_id);
ALTER TABLE department_documents ADD COLUMN IF NOT EXISTS folder_id UUID REFERENCES department_folders(id) ON DELETE CASCADE;
CREATE INDEX IF NOT EXISTS idx_department_documents_folder ON department_documents(department_id, folder_id);

-- Programme level (2026-10-02): undergraduate or postgraduate, shown separately on the applicant portal.
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS level TEXT NOT NULL DEFAULT 'undergraduate' CHECK (level IN ('undergraduate', 'postgraduate'));

-- Postgraduate admission (2026-10-03): minimum first-degree class and CGPA per programme;
-- first degree details, two referees, transcript and optional research proposal per application.
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS min_degree_class TEXT CHECK (min_degree_class IN ('first_class', 'second_upper', 'second_lower', 'third_class', 'pass'));
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS min_cgpa NUMERIC(4,2);
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS min_cgpa_scale INTEGER NOT NULL DEFAULT 5 CHECK (min_cgpa_scale IN (4, 5));
ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_title TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_institution TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_year INTEGER;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_class TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_cgpa NUMERIC(4,2);
ALTER TABLE applications ADD COLUMN IF NOT EXISTS first_degree_cgpa_scale INTEGER NOT NULL DEFAULT 5;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS referees JSONB NOT NULL DEFAULT '[]'::jsonb;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS transcript_key TEXT;
ALTER TABLE applications ADD COLUMN IF NOT EXISTS research_proposal_key TEXT;

-- Programme adverts (2026-10-04): the Admissions HOD features up to 3
-- programmes at the top of the application portal (top right on a
-- laptop, under the welcome panel on a phone). Each advert switches on
-- and off by itself between show_from and show_until (both optional).
CREATE TABLE IF NOT EXISTS programme_adverts (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  programme_id    UUID NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  position        INTEGER NOT NULL DEFAULT 1,
  mark            TEXT,
  headline        TEXT NOT NULL,
  ribbon          TEXT,
  description     TEXT,
  facts           JSONB NOT NULL DEFAULT '[]'::jsonb,
  apply_by        DATE,
  button_text     TEXT,
  show_from       DATE,
  show_until      DATE,
  image_key       TEXT,
  created_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_programme_adverts_institution ON programme_adverts(institution_id, position);

-- School / institute that runs the advertised programme (2026-10-05), e.g.
-- "St Luke Business School". Shown on the advert card under the university name.
ALTER TABLE programme_adverts ADD COLUMN IF NOT EXISTS school_name TEXT;

-- Application portal colour (2026-10-04): chosen by the Admissions HOD
-- from a fixed set of university colours (default crimson).
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS portal_theme TEXT NOT NULL DEFAULT 'crimson';
DO $$ BEGIN
  ALTER TABLE institutions ADD CONSTRAINT institutions_portal_theme_check
    CHECK (portal_theme IN ('crimson', 'navy', 'green', 'purple', 'teal', 'orange'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Admissions contact details (2026-10-04): phone, email and address the
-- Admissions HOD sets in Admission setup, shown on the application portal.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_contact_phone TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_contact_email TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_contact_address TEXT;

-- Application fee by class (2026-10-04): a separate postgraduate fee
-- (the existing application_fee_amount is the undergraduate fee), and the
-- fee each application pays, fixed when it is submitted. First run only:
-- postgraduate starts at the current fee, and already-submitted
-- applications keep the fee they were asked to pay.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'institutions' AND column_name = 'application_fee_pg_amount') THEN
    ALTER TABLE institutions ADD COLUMN application_fee_pg_amount NUMERIC(12,2)
      CHECK (application_fee_pg_amount IS NULL OR application_fee_pg_amount >= 0);
    UPDATE institutions SET application_fee_pg_amount = application_fee_amount;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns WHERE table_name = 'applications' AND column_name = 'application_fee_amount') THEN
    ALTER TABLE applications ADD COLUMN application_fee_amount NUMERIC(12,2);
    UPDATE applications a SET application_fee_amount = COALESCE(i.application_fee_amount, 0)
      FROM institutions i WHERE i.id = a.institution_id AND a.status <> 'draft';
  END IF;
END $$;


-- ---------------------------------------------------------------------
-- Student <-> staff private messaging, reports, and course announcements
-- (added after r10). One thread per (student, staff member) pair; the
-- thread key used for unread tracking in chat_reads is
-- 'sdm:<studentId>:<staffId>' (see lib/studentMessages.js).
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS student_staff_messages (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id     UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  staff_id       UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  sender_kind    TEXT NOT NULL CHECK (sender_kind IN ('student', 'staff')),
  body           TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ssm_pair ON student_staff_messages(student_id, staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ssm_staff ON student_staff_messages(staff_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ssm_student ON student_staff_messages(student_id, created_at DESC);

CREATE TABLE IF NOT EXISTS student_staff_reports (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  student_id     UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  staff_id       UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  reported_by    TEXT NOT NULL CHECK (reported_by IN ('student', 'staff')),
  reason         TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  resolved_at    TIMESTAMPTZ,
  resolved_by    UUID REFERENCES staff(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_ssr_open ON student_staff_reports(institution_id, created_at DESC) WHERE resolved_at IS NULL;

CREATE TABLE IF NOT EXISTS course_announcements (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  course_id      UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  staff_id       UUID REFERENCES staff(id) ON DELETE SET NULL,
  title          TEXT NOT NULL,
  body           TEXT NOT NULL,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ca_course ON course_announcements(course_id, created_at DESC);


-- ---------------------------------------------------------------------
-- Announcements beyond one course (2026-10-04). course_announcements now
-- holds every announcement:
--   scope 'course'      - one course's students (coordinator / co-lecturer)
--   scope 'department'  - all students of a department (its HOD)
--   scope 'faculty'     - a faculty's students, staff or both (its Dean)
--   scope 'institution' - the whole university's students, staff or both
--                         (VC/Registrar, Accounts, Admissions HOD,
--                         Institution admin)
-- Each one is signed with the sender's role at the time it was posted
-- ("From HOD, Computer Science"); older course announcements have no
-- signature and show "From Lecturer".
-- ---------------------------------------------------------------------
ALTER TABLE course_announcements ALTER COLUMN course_id DROP NOT NULL;
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS scope TEXT NOT NULL DEFAULT 'course';
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS department_id UUID REFERENCES departments(id) ON DELETE CASCADE;
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS faculty_id UUID REFERENCES faculties(id) ON DELETE CASCADE;
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'students';
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS sender_role TEXT;
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS signature TEXT;
DO $$ BEGIN
  ALTER TABLE course_announcements ADD CONSTRAINT course_announcements_scope_check
    CHECK (scope IN ('course', 'department', 'faculty', 'institution'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE course_announcements ADD CONSTRAINT course_announcements_audience_check
    CHECK (audience IN ('students', 'staff', 'both'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
DO $$ BEGIN
  ALTER TABLE course_announcements ADD CONSTRAINT course_announcements_target_check
    CHECK ((scope = 'course' AND course_id IS NOT NULL)
        OR (scope = 'department' AND department_id IS NOT NULL)
        OR (scope = 'faculty' AND faculty_id IS NOT NULL)
        OR scope = 'institution');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
CREATE INDEX IF NOT EXISTS idx_ca_scope ON course_announcements(institution_id, scope, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_ca_staff ON course_announcements(staff_id, created_at DESC);


-- ---------------------------------------------------------------------
-- Admission lists (2026-10-04). Every candidate the Registrar has
-- approved (offer sent) appears on their session's admission list, in
-- batches: Batch A is the first set released, Batch B the second, and so
-- on. The serial number runs on across batches (Batch A 1-148, Batch B
-- 149-...). Both are fixed when the Registrar approves, never renumbered.
--   admission_batches.release_no    - department batches created by one
--                                     "offer" action share a number
--   admission_batches.list_batch_no - the list batch (1 = A, 2 = B, ...)
--   admission_candidates.list_position - the continuous serial number
-- ---------------------------------------------------------------------
ALTER TABLE admission_batches ADD COLUMN IF NOT EXISTS release_no INTEGER;
ALTER TABLE admission_batches ADD COLUMN IF NOT EXISTS list_batch_no INTEGER;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS list_position INTEGER;
CREATE INDEX IF NOT EXISTS idx_admission_candidates_list
  ON admission_candidates(institution_id, academic_session_id, list_position);

-- Numbers for offers already sent before this update (first run only):
-- per session, approvals within 10 minutes of each other form one batch;
-- inside a batch, by programme then surname.
DO $$
DECLARE
  sess RECORD;
  b RECORD;
  batch_no INTEGER;
  last_at TIMESTAMPTZ;
  pos INTEGER;
BEGIN
  FOR sess IN
    SELECT DISTINCT ab.institution_id, ab.academic_session_id
    FROM admission_batches ab
    WHERE ab.status = 'approved' AND ab.list_batch_no IS NULL
  LOOP
    SELECT COALESCE(max(list_batch_no), 0) INTO batch_no FROM admission_batches
      WHERE institution_id = sess.institution_id AND academic_session_id = sess.academic_session_id;
    SELECT COALESCE(max(list_position), 0) INTO pos FROM admission_candidates
      WHERE institution_id = sess.institution_id AND academic_session_id = sess.academic_session_id;
    last_at := NULL;
    FOR b IN
      SELECT id, COALESCE(decided_at, created_at) AS at FROM admission_batches
      WHERE institution_id = sess.institution_id AND academic_session_id = sess.academic_session_id
        AND status = 'approved' AND list_batch_no IS NULL
      ORDER BY COALESCE(decided_at, created_at)
    LOOP
      IF last_at IS NULL OR b.at - last_at > interval '10 minutes' THEN
        batch_no := batch_no + 1;
      END IF;
      last_at := b.at;
      UPDATE admission_batches SET list_batch_no = batch_no WHERE id = b.id;
    END LOOP;
    WITH ordered AS (
      SELECT c.id, row_number() OVER (
               ORDER BY ab.list_batch_no, p.name NULLS LAST,
                        COALESCE(ap.surname, regexp_replace(c.full_name, '^.*\s', '')), c.full_name) AS rn
      FROM admission_candidates c
      JOIN admission_batches ab ON ab.id = c.batch_id
      LEFT JOIN programmes p ON p.id = c.programme_id
      LEFT JOIN applications ap ON ap.id = c.application_id
      WHERE c.institution_id = sess.institution_id AND c.academic_session_id = sess.academic_session_id
        AND c.list_position IS NULL AND c.offer_sent_at IS NOT NULL AND ab.list_batch_no IS NOT NULL
    )
    UPDATE admission_candidates c SET list_position = pos + ordered.rn FROM ordered WHERE ordered.id = c.id;
  END LOOP;
END $$;

-- Messages from the Admission Office to several admitted students at once
-- (a batch, a session, or a selection) are one-way announcements, seen
-- only by the students they were sent to.
ALTER TABLE course_announcements ADD COLUMN IF NOT EXISTS recipient_student_ids UUID[];
ALTER TABLE course_announcements DROP CONSTRAINT IF EXISTS course_announcements_scope_check;
ALTER TABLE course_announcements ADD CONSTRAINT course_announcements_scope_check
  CHECK (scope IN ('course', 'department', 'faculty', 'institution', 'admission'));
ALTER TABLE course_announcements DROP CONSTRAINT IF EXISTS course_announcements_target_check;
ALTER TABLE course_announcements ADD CONSTRAINT course_announcements_target_check
  CHECK ((scope = 'course' AND course_id IS NOT NULL)
      OR (scope = 'department' AND department_id IS NOT NULL)
      OR (scope = 'faculty' AND faculty_id IS NOT NULL)
      OR scope = 'institution'
      OR (scope = 'admission' AND recipient_student_ids IS NOT NULL));

-- Bloom's taxonomy (2026-10-05): each question can carry the cognitive level
-- it tests, and a course can store a default mix (percent per level) that
-- pre-fills the Exam Builder's generator panel. The mix itself is always chosen per exam.
ALTER TABLE questions ADD COLUMN IF NOT EXISTS bloom_level TEXT;
ALTER TABLE courses ADD COLUMN IF NOT EXISTS bloom_default JSONB;

-- HOD carry-over ruling (course entered for an earlier semester is a first-time registration, not a carry-over).
ALTER TABLE courses ADD COLUMN IF NOT EXISTS not_carryover BOOLEAN NOT NULL DEFAULT false;
-- Compulsory (C) or Elective (E), set by the HOD in bulk (2026-11-05). A failed elective does not block graduation.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS course_status TEXT NOT NULL DEFAULT 'C' CHECK (course_status IN ('C', 'E'));

-- Department policy on registering earlier-semester / earlier-level courses (HOD sets it).
ALTER TABLE departments ADD COLUMN IF NOT EXISTS back_registration_policy TEXT;

-- Closed academic periods are read-only: set per course when an Institution admin closes a period.
ALTER TABLE courses ADD COLUMN IF NOT EXISTS period_closed_at TIMESTAMPTZ;


-- Exam instructions + "answer any N" sections (see lib/choice.js).
-- exams.instructions   : text shown to students at the top of the paper.
-- exams.section_rules  : [{"section":"Section A","answerAny":2}, ...]
-- questions.section    : the section a question belongs to.
ALTER TABLE exams ADD COLUMN IF NOT EXISTS instructions TEXT;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS section_rules JSONB;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS section TEXT;

-- Professional programmes (subjects, shared main exam, results trail). Same SQL as PROF_SCHEMA_SQL in
-- server/src/lib/profProgrammes.js (which the server also runs at start-up), so a brand-new database is
-- complete and this file loads without errors. Every statement is safe to run again.
-- Professional programmes (MBBS/DPT): subjects, one shared main exam, programme settings.
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS assessment_scheme TEXT NOT NULL DEFAULT 'standard';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'programmes_assessment_scheme_check') THEN
    ALTER TABLE programmes ADD CONSTRAINT programmes_assessment_scheme_check
      CHECK (assessment_scheme IN ('standard', 'professional'));
  END IF;
END $$;

CREATE TABLE IF NOT EXISTS programme_assessment_settings (
  programme_id      UUID PRIMARY KEY REFERENCES programmes(id) ON DELETE CASCADE,
  cat_weight        NUMERIC NOT NULL DEFAULT 30 CHECK (cat_weight >= 0 AND cat_weight <= 100),
  subject_pass_mark NUMERIC NOT NULL DEFAULT 50 CHECK (subject_pass_mark >= 0 AND subject_pass_mark <= 100),
  course_floor      NUMERIC CHECK (course_floor IS NULL OR (course_floor >= 0 AND course_floor <= 100)),
  exam_min_percent  NUMERIC CHECK (exam_min_percent IS NULL OR (exam_min_percent >= 0 AND exam_min_percent <= 100)),
  cat_min_percent   NUMERIC CHECK (cat_min_percent IS NULL OR (cat_min_percent >= 0 AND cat_min_percent <= 100)),
  distinction_mark  NUMERIC CHECK (distinction_mark IS NULL OR (distinction_mark >= 0 AND distinction_mark <= 100)),
  updated_by        UUID REFERENCES staff(id) ON DELETE SET NULL,
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subjects (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id  UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id   UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  code            TEXT NOT NULL,
  name            TEXT NOT NULL,
  archived_at     TIMESTAMPTZ,
  created_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (institution_id, code)
);

CREATE TABLE IF NOT EXISTS subject_offerings (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  subject_id            UUID NOT NULL REFERENCES subjects(id) ON DELETE CASCADE,
  institution_id        UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  academic_session_id   UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
  term                  TEXT,
  exam_mode             TEXT NOT NULL DEFAULT 'manual' CHECK (exam_mode IN ('manual', 'online', 'hybrid')),
  cat_weight_override   NUMERIC CHECK (cat_weight_override IS NULL OR (cat_weight_override >= 0 AND cat_weight_override <= 100)),
  created_by            UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (subject_id, academic_session_id)
);

-- A course sits in at most one subject offering.
CREATE TABLE IF NOT EXISTS subject_offering_courses (
  offering_id  UUID NOT NULL REFERENCES subject_offerings(id) ON DELETE CASCADE,
  course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
  PRIMARY KEY (offering_id, course_id),
  UNIQUE (course_id)
);

CREATE TABLE IF NOT EXISTS subject_exam_parts (
  id               UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id      UUID NOT NULL REFERENCES subject_offerings(id) ON DELETE CASCADE,
  position         INTEGER NOT NULL DEFAULT 1,
  name             TEXT NOT NULL,
  mode             TEXT NOT NULL DEFAULT 'manual' CHECK (mode IN ('manual', 'online')),
  max_score        NUMERIC NOT NULL DEFAULT 100 CHECK (max_score > 0),
  weight_percent   NUMERIC NOT NULL DEFAULT 100 CHECK (weight_percent > 0 AND weight_percent <= 100),
  min_percent      NUMERIC CHECK (min_percent IS NULL OR (min_percent >= 0 AND min_percent <= 100)),
  exam_id          UUID REFERENCES exams(id) ON DELETE SET NULL
);
CREATE INDEX IF NOT EXISTS idx_subject_exam_parts_offering ON subject_exam_parts(offering_id);

-- The CAT is delivered the same three ways as the main exam (manual / online / hybrid).
-- cat_mode applies to every course in the offering; its parts live in subject_exam_parts with component = 'cat'.
ALTER TABLE subject_offerings ADD COLUMN IF NOT EXISTS cat_mode TEXT NOT NULL DEFAULT 'manual';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subject_offerings_cat_mode_check') THEN
    ALTER TABLE subject_offerings ADD CONSTRAINT subject_offerings_cat_mode_check CHECK (cat_mode IN ('manual', 'online', 'hybrid'));
  END IF;
END $$;
ALTER TABLE subject_exam_parts ADD COLUMN IF NOT EXISTS component TEXT NOT NULL DEFAULT 'main';
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'subject_exam_parts_component_check') THEN
    ALTER TABLE subject_exam_parts ADD CONSTRAINT subject_exam_parts_component_check CHECK (component IN ('cat', 'main'));
  END IF;
END $$;
INSERT INTO subject_exam_parts (offering_id, position, name, mode, max_score, weight_percent, component)
  SELECT o.id, 1, 'CAT', 'manual', 100, 100, 'cat' FROM subject_offerings o
  WHERE NOT EXISTS (SELECT 1 FROM subject_exam_parts p WHERE p.offering_id = o.id AND p.component = 'cat');

-- A department can decide, once, how its CATs and main exams are normally delivered
-- (for example: everything offline, with Campusa only computing and carrying the results).
-- New subject offerings of that department start with these choices.
CREATE TABLE IF NOT EXISTS department_assessment_defaults (
  department_id  UUID PRIMARY KEY REFERENCES departments(id) ON DELETE CASCADE,
  cat_mode       TEXT NOT NULL DEFAULT 'manual' CHECK (cat_mode IN ('manual', 'online', 'hybrid')),
  exam_mode      TEXT NOT NULL DEFAULT 'manual' CHECK (exam_mode IN ('manual', 'online', 'hybrid')),
  updated_by     UUID REFERENCES staff(id) ON DELETE SET NULL,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS subject_scores (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id    UUID NOT NULL REFERENCES subject_offerings(id) ON DELETE CASCADE,
  part_id        UUID NOT NULL REFERENCES subject_exam_parts(id) ON DELETE CASCADE,
  matric_number  TEXT NOT NULL,
  score          NUMERIC CHECK (score IS NULL OR score >= 0),
  entered_by     UUID REFERENCES staff(id) ON DELETE SET NULL,
  entered_at     TIMESTAMPTZ,
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (part_id, matric_number)
);
CREATE INDEX IF NOT EXISTS idx_subject_scores_offering ON subject_scores(offering_id);

-- One approval track per subject offering AND home programme: the servicing
-- department confirms the scores, then each home programme's HOD, Dean,
-- Exams & Records and the Registrar/VC decide for their own students.
CREATE TABLE IF NOT EXISTS subject_programme_results (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  offering_id   UUID NOT NULL REFERENCES subject_offerings(id) ON DELETE CASCADE,
  programme_id  UUID NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
  status        TEXT NOT NULL DEFAULT 'draft',
  return_note   TEXT,
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (offering_id, programme_id)
);

-- The rules in force when a subject's results are confirmed are kept with that result (set at confirmation).
ALTER TABLE subject_programme_results ADD COLUMN IF NOT EXISTS policy_snapshot JSONB;
ALTER TABLE subject_programme_results ADD COLUMN IF NOT EXISTS confirmed_at TIMESTAMPTZ;
ALTER TABLE subject_programme_results ADD COLUMN IF NOT EXISTS confirmed_by UUID REFERENCES staff(id) ON DELETE SET NULL;
-- Step 5: CAT scores belong to a course (each course keeps its own CAT); main exam scores have no course.
ALTER TABLE subject_scores ADD COLUMN IF NOT EXISTS course_id UUID REFERENCES courses(id) ON DELETE CASCADE;
ALTER TABLE subject_scores DROP CONSTRAINT IF EXISTS subject_scores_part_id_matric_number_key;
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_scores_main ON subject_scores(part_id, matric_number) WHERE course_id IS NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uq_subject_scores_course ON subject_scores(part_id, matric_number, course_id) WHERE course_id IS NOT NULL;

-- The computed result sheet kept with a confirmed result, and the trail of who did what at each stage.
ALTER TABLE subject_programme_results ADD COLUMN IF NOT EXISTS returned_from TEXT;
CREATE TABLE IF NOT EXISTS subject_result_lines (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  result_id      UUID NOT NULL REFERENCES subject_programme_results(id) ON DELETE CASCADE,
  matric_number  TEXT NOT NULL,
  full_name      TEXT,
  cat_percent    NUMERIC,
  main_percent   NUMERIC,
  total_percent  NUMERIC,
  outcome        TEXT NOT NULL,
  detail         JSONB,
  UNIQUE (result_id, matric_number)
);
CREATE TABLE IF NOT EXISTS subject_result_events (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  result_id   UUID NOT NULL REFERENCES subject_programme_results(id) ON DELETE CASCADE,
  action      TEXT NOT NULL,
  stage       TEXT,
  note        TEXT,
  staff_id    UUID REFERENCES staff(id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_subject_result_events_result ON subject_result_events(result_id);

-- Step 6: the seals in effect when the head of department and the Dean approve are kept with the result (as for courses).
ALTER TABLE subject_programme_results ADD COLUMN IF NOT EXISTS hod_seal_key TEXT;
ALTER TABLE subject_programme_results ADD COLUMN IF NOT EXISTS dean_seal_key TEXT;

-- Step 7: when the head of department promotes a Professional programme's students, these rules apply to subjects.
ALTER TABLE programme_assessment_settings ADD COLUMN IF NOT EXISTS promo_max_failed_subjects INTEGER CHECK (promo_max_failed_subjects IS NULL OR promo_max_failed_subjects >= 0);
ALTER TABLE programme_assessment_settings ADD COLUMN IF NOT EXISTS promo_block_incomplete BOOLEAN;
ALTER TABLE programme_assessment_settings ADD COLUMN IF NOT EXISTS promo_require_final BOOLEAN;
ALTER TABLE programme_assessment_settings ADD COLUMN IF NOT EXISTS promo_max_resit_courses INTEGER CHECK (promo_max_resit_courses IS NULL OR promo_max_resit_courses >= 0);

-- Simpler admission (2026-10-21, lib/admissionFlow.js). The candidate accepts and uploads payment receipts in the
-- applicant portal (or on their offer page); Accounts confirms or rejects each receipt; once both fees are
-- confirmed the matric number is issued by itself, unless the institution keeps department HOD approval.
-- Offers need the Registrar's approval unless the institution lets the Admissions office send them.
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS acceptance_receipt_key TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS acceptance_receipt_reference TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS acceptance_receipt_at TIMESTAMPTZ;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS acceptance_receipt_rejected TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_receipt_key TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_receipt_reference TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_receipt_at TIMESTAMPTZ;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS school_fees_receipt_rejected TEXT;
ALTER TABLE admission_candidates ADD COLUMN IF NOT EXISTS completion_note TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_offers_need_registrar BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS admission_needs_hod_approval BOOLEAN NOT NULL DEFAULT false;
-- Programmes that admit without an entrance test (Programmes & pass marks -> Edit), 2026-10-21.
ALTER TABLE programmes ADD COLUMN IF NOT EXISTS no_entrance_test BOOLEAN NOT NULL DEFAULT false;

-- Kraist PDF Editor browser extension: approved by a platform admin per institution (routes/pdfstudio.js)
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS pdf_studio_enabled BOOLEAN NOT NULL DEFAULT FALSE;

-- Kraist PDF Editor access for people and institutions outside Campusa (routes/pdfstudio.js)
CREATE TABLE IF NOT EXISTS pdf_studio_accounts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_pdf_studio_accounts_email ON pdf_studio_accounts (lower(email));
CREATE TABLE IF NOT EXISTS pdf_studio_grants (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  kind TEXT NOT NULL CHECK (kind IN ('email','domain')),
  value TEXT NOT NULL,
  label TEXT,
  note TEXT,
  expires_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (kind, value)
);
CREATE TABLE IF NOT EXISTS pdf_studio_codes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email TEXT NOT NULL,
  purpose TEXT NOT NULL,
  code_hash TEXT NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_pdf_studio_codes_email ON pdf_studio_codes (lower(email), created_at);

-- Restricted department folders and document activity (2026-11-15).
-- The HOD names an exam officer; the HOD or exam officer can tick "Restricted" on any
-- folder and choose the accredited staff. Every open, view, download, share, upload,
-- move, delete and access change is recorded for the HOD.
ALTER TABLE departments ADD COLUMN IF NOT EXISTS exam_officer_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL;
ALTER TABLE department_folders ADD COLUMN IF NOT EXISTS restricted BOOLEAN NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS department_folder_access (
  folder_id   UUID NOT NULL REFERENCES department_folders(id) ON DELETE CASCADE,
  staff_id    UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
  granted_by  UUID REFERENCES staff(id) ON DELETE SET NULL,
  granted_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (folder_id, staff_id)
);
CREATE TABLE IF NOT EXISTS department_document_events (
  id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  department_id  UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
  staff_id       UUID REFERENCES staff(id) ON DELETE SET NULL,
  action         TEXT NOT NULL,
  folder_id      UUID REFERENCES department_folders(id) ON DELETE SET NULL,
  folder_name    TEXT,
  document_id    UUID REFERENCES department_documents(id) ON DELETE SET NULL,
  file_name      TEXT,
  detail         JSONB,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_department_document_events_dept ON department_document_events (department_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_department_document_events_folder ON department_document_events (folder_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_department_document_events_staff ON department_document_events (staff_id, folder_id, action, created_at DESC);

-- Thesis format checker (2026-11-23): department rules (versions), students' checks and final submissions.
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
CREATE INDEX IF NOT EXISTS idx_thesis_checks_final ON thesis_checks (department_id, final_at DESC) WHERE final_at IS NOT NULL;

-- College brand profile (2026-12-18): what a college looks like on its own address.
-- brand_primary / brand_accent are #rrggbb. custom_domain is a college's own address (portal.college.edu.za).
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS brand_tagline TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS brand_primary TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS brand_accent TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS custom_domain TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_institutions_custom_domain ON institutions (lower(custom_domain)) WHERE custom_domain IS NOT NULL;

-- College front page content (2026-12-18): programmes, contact details and wording shown on a college's public page.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS brand_content JSONB;
