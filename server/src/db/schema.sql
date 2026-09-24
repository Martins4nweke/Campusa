-- Invigil — core schema (Postgres)
-- Institution-scoped, cohort-aware, retention-enforced. Columns tagged
-- NEXT are structural groundwork for a feature this build's server
-- exposes no endpoint for yet (examiner auth/dashboard) — see README.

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

CREATE TABLE IF NOT EXISTS examiners (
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
  -- to some institution (examiners.institution_id is NOT NULL).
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
  coordinator_id  UUID REFERENCES examiners(id) ON DELETE SET NULL,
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
  examiner_id   UUID NOT NULL REFERENCES examiners(id) ON DELETE CASCADE,
  added_by      UUID REFERENCES examiners(id) ON DELETE SET NULL,
  added_at      TIMESTAMPTZ NOT NULL DEFAULT now(),
  UNIQUE (course_id, examiner_id)
);

CREATE TABLE IF NOT EXISTS exams (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  institution_id    UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
  code              TEXT NOT NULL UNIQUE,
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
  -- and cannot be joined. An examiner explicitly publishes it once at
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
  created_by        UUID REFERENCES examiners(id) ON DELETE SET NULL,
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
  examiner_id   UUID NOT NULL REFERENCES examiners(id) ON DELETE CASCADE,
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
  -- stays NULL until an examiner accepts or overrides it — the AI
  -- suggestion is never the record of grade on its own.
  score           NUMERIC,        -- final, examiner-owned score (drives exports/totals)
  ai_score        NUMERIC,        -- Gemini's suggested score, essay only
  ai_confidence   NUMERIC,        -- 0-1, Gemini's self-reported confidence
  ai_feedback     TEXT,           -- Gemini's rubric-coverage explanation
  graded_at       TIMESTAMPTZ,
  graded_by       UUID REFERENCES examiners(id) ON DELETE SET NULL, -- NULL if score == ai_score accepted as-is by auto flow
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
  -- Appeals: a student can contest a flag; an examiner resolves it via
  -- POST /examiner/event/:id/resolve, which also recomputes the
  -- session's integrity_status in case the resolved flag was what
  -- pushed it over threshold.
  status          TEXT NOT NULL DEFAULT 'open', -- 'open' | 'contested' | 'resolved'
  contest_note    TEXT,
  contested_at    TIMESTAMPTZ,
  resolved_at     TIMESTAMPTZ,
  resolved_by     UUID REFERENCES examiners(id) ON DELETE SET NULL,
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
ALTER TABLE proctor_events ADD CONSTRAINT proctor_events_resolved_by_fkey FOREIGN KEY (resolved_by) REFERENCES examiners(id) ON DELETE SET NULL;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS is_published BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE exams ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES examiners(id);
ALTER TABLE exams DROP CONSTRAINT IF EXISTS exams_created_by_fkey;
ALTER TABLE exams ADD CONSTRAINT exams_created_by_fkey FOREIGN KEY (created_by) REFERENCES examiners(id) ON DELETE SET NULL;
ALTER TABLE questions ADD COLUMN IF NOT EXISTS max_words INTEGER;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS score NUMERIC;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS ai_score NUMERIC;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS ai_confidence NUMERIC;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS ai_feedback TEXT;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS graded_at TIMESTAMPTZ;
ALTER TABLE answers ADD COLUMN IF NOT EXISTS graded_by UUID REFERENCES examiners(id);
ALTER TABLE answers DROP CONSTRAINT IF EXISTS answers_graded_by_fkey;
ALTER TABLE answers ADD CONSTRAINT answers_graded_by_fkey FOREIGN KEY (graded_by) REFERENCES examiners(id) ON DELETE SET NULL;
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
-- domain, taken from its seeded examiner emails
-- (invigilator@dufuhs.edu.ng / co-invigilator@dufuhs.edu.ng), so
-- self-registration works against the existing demo data without
-- re-seeding.
UPDATE institutions SET email_domain = 'dufuhs.edu.ng'
WHERE short_name = 'DUFUHS' AND email_domain IS NULL;

-- Institution billing / paywall (see DECISIONS.md "Institution
-- billing"). Additive columns for a database that already had
-- institutions/examiners tables before this shipped.
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS is_exempt BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS billing_status TEXT NOT NULL DEFAULT 'active';
ALTER TABLE institutions DROP CONSTRAINT IF EXISTS institutions_billing_status_check;
ALTER TABLE institutions ADD CONSTRAINT institutions_billing_status_check CHECK (billing_status IN ('active', 'locked'));
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS billing_note TEXT;
ALTER TABLE institutions ADD COLUMN IF NOT EXISTS billing_updated_at TIMESTAMPTZ;
ALTER TABLE examiners ADD COLUMN IF NOT EXISTS is_platform_admin BOOLEAN NOT NULL DEFAULT false;

-- DUFUHS is the pilot institution and is exempt from the paywall
-- permanently, regardless of billing_status — see DECISIONS.md.
UPDATE institutions SET is_exempt = true WHERE short_name = 'DUFUHS';

-- Backfill: every exam that predates the course/module hierarchy (or
-- was seeded before this migration ran) gets dropped into an
-- auto-created "GENERAL" course per institution, coordinated by that
-- institution's earliest-created examiner account, so nothing that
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
      SELECT id INTO coordinator FROM examiners WHERE institution_id = inst.id ORDER BY created_at LIMIT 1;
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
-- Live lectures are NOT recorded/saved as video in this build (see
-- DECISIONS.md) — only the notes + chat + auto-generated quiz persist
-- once one ends, not a replayable stream.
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
  created_by            UUID REFERENCES examiners(id) ON DELETE SET NULL,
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
-- exam_chat_messages (examiner-only), this one has two possible
-- senders, so sender_kind + a nullable FK to each side records who
-- actually said it without needing two separate tables.
CREATE TABLE IF NOT EXISTS lecture_chat_messages (
  id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lecture_id    UUID NOT NULL REFERENCES lectures(id) ON DELETE CASCADE,
  sender_kind   TEXT NOT NULL CHECK (sender_kind IN ('examiner', 'student')),
  sender_name   TEXT NOT NULL,
  examiner_id   UUID REFERENCES examiners(id) ON DELETE SET NULL,
  student_id    UUID REFERENCES students(id) ON DELETE SET NULL,
  body          TEXT NOT NULL,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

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
ALTER TABLE modules ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES examiners(id) ON DELETE SET NULL;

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
-- created_by = examiner check, which for grading rights specifically
-- would mean "no one can grade this question" rather than "the exam's
-- original author can," the correct fallback for pre-co-grading data).
ALTER TABLE questions ADD COLUMN IF NOT EXISTS created_by UUID REFERENCES examiners(id) ON DELETE SET NULL;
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
