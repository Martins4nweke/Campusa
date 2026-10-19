// Professional programmes (MBBS / DPT and similar): subjects made of several
// courses, one main exam shared by the whole subject, and programme-level
// assessment settings. Everything here is ADDITIVE and sits behind
// programmes.assessment_scheme ('standard' by default), so no existing
// programme changes until someone switches it to 'professional'.
//
// Vocabulary
//   subject            e.g. Anatomy. Owned by one (servicing) department.
//   subject offering   a subject in one academic session: its linked courses,
//                      its main-exam delivery mode and its exam parts.
//   exam part          one component of the main exam (Written, Practical...).
//                      A manual or online exam has one part; a hybrid has several.
//   subject score      one student's raw score in one part (out of that part's max).

import { pool } from "../db/pool.js";

export const ASSESSMENT_SCHEMES = ["standard", "professional"];
export const EXAM_MODES = ["manual", "online", "hybrid"];
export const PART_MODES = ["manual", "online"];

export const DEFAULT_SETTINGS = Object.freeze({
  scheme: "standard",
  catWeight: 30,
  examWeight: 70,
  subjectPassMark: 50,
  courseFloor: 50,
  examMinPercent: null,
  catMinPercent: null,
  distinctionMark: 70,
  promoMaxFailedSubjects: 0,
  promoBlockIncomplete: true,
  promoRequireFinal: true,
  promoMaxResitCourses: null,
});

export const PROF_SCHEMA_SQL = `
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
-- (for example: everything offline, with Varsitor only computing and carrying the results).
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
`;

let ensuring = null;
export function ensureProfSchema() {
  if (!ensuring) {
    ensuring = pool.query(PROF_SCHEMA_SQL).catch((err) => { ensuring = null; throw err; });
  }
  return ensuring;
}

// ---------- settings ----------

function numOrNull(v) {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : NaN;
}

export function settingsFromRow(programmeRow, settingsRow) {
  const s = settingsRow || {};
  const cat = s.cat_weight === undefined || s.cat_weight === null ? DEFAULT_SETTINGS.catWeight : Number(s.cat_weight);
  return {
    programmeId: programmeRow.id,
    scheme: programmeRow.assessment_scheme || "standard",
    catWeight: cat,
    examWeight: 100 - cat,
    subjectPassMark: s.subject_pass_mark === undefined || s.subject_pass_mark === null ? DEFAULT_SETTINGS.subjectPassMark : Number(s.subject_pass_mark),
    courseFloor: settingsRow ? (s.course_floor === null ? null : Number(s.course_floor)) : DEFAULT_SETTINGS.courseFloor,
    examMinPercent: s.exam_min_percent === undefined || s.exam_min_percent === null ? null : Number(s.exam_min_percent),
    catMinPercent: s.cat_min_percent === undefined || s.cat_min_percent === null ? null : Number(s.cat_min_percent),
    distinctionMark: settingsRow ? (s.distinction_mark === null ? null : Number(s.distinction_mark)) : DEFAULT_SETTINGS.distinctionMark,
    promoMaxFailedSubjects: s.promo_max_failed_subjects === undefined || s.promo_max_failed_subjects === null ? DEFAULT_SETTINGS.promoMaxFailedSubjects : Number(s.promo_max_failed_subjects),
    promoBlockIncomplete: s.promo_block_incomplete === undefined || s.promo_block_incomplete === null ? DEFAULT_SETTINGS.promoBlockIncomplete : !!s.promo_block_incomplete,
    promoRequireFinal: s.promo_require_final === undefined || s.promo_require_final === null ? DEFAULT_SETTINGS.promoRequireFinal : !!s.promo_require_final,
    promoMaxResitCourses: s.promo_max_resit_courses === undefined || s.promo_max_resit_courses === null ? null : Number(s.promo_max_resit_courses),
  };
}

// Validates a settings body. Returns { error } or { values } ready to store.
export function validateSettings(body) {
  const b = body || {};
  const scheme = b.scheme === undefined ? undefined : String(b.scheme);
  if (scheme !== undefined && !ASSESSMENT_SCHEMES.includes(scheme)) return { error: "Scheme must be 'standard' or 'professional'." };

  let cat = numOrNull(b.catWeight);
  const exam = numOrNull(b.examWeight);
  if (Number.isNaN(cat) || Number.isNaN(exam)) return { error: "The CAT and exam weights must be numbers." };
  if (cat === null && exam !== null) cat = 100 - exam;
  if (cat !== null) {
    if (cat < 0 || cat > 100) return { error: "The CAT weight must be between 0 and 100." };
    if (exam !== null && Math.abs(cat + exam - 100) > 1e-9) return { error: "The CAT and exam weights must add up to 100." };
  }

  const out = { scheme, catWeight: cat };
  for (const [key, label, req] of [
    ["subjectPassMark", "The subject pass mark", true],
    ["courseFloor", "The course floor", false],
    ["examMinPercent", "The main exam minimum", false],
    ["catMinPercent", "The CAT minimum", false],
    ["distinctionMark", "The distinction mark", false],
  ]) {
    if (b[key] === undefined) { out[key] = undefined; continue; }
    const n = numOrNull(b[key]);
    if (Number.isNaN(n)) return { error: `${label} must be a number.` };
    if (n === null && req) return { error: `${label} is required.` };
    if (n !== null && (n < 0 || n > 100)) return { error: `${label} must be between 0 and 100.` };
    out[key] = n;
  }
  for (const [key, label] of [["promoMaxFailedSubjects", "The number of failed subjects allowed"], ["promoMaxResitCourses", "The number of resit courses allowed"]]) {
    if (b[key] === undefined) { out[key] = undefined; continue; }
    const n = numOrNull(b[key]);
    if (Number.isNaN(n) || (n !== null && (!Number.isInteger(n) || n < 0))) return { error: `${label} must be a whole number (0 or more).` };
    if (key === "promoMaxFailedSubjects" && n === null) return { error: `${label} is required (use 0 for none).` };
    out[key] = n;
  }
  for (const key of ["promoBlockIncomplete", "promoRequireFinal"]) out[key] = b[key] === undefined ? undefined : !!b[key];
  return { values: out };
}

// ---------- exam parts ----------

// Validates a list of exam parts. Returns { error } or { parts }.
export function validateParts(parts, examMode, label = "exam") {
  if (!Array.isArray(parts) || !parts.length) return { error: `A ${label} needs at least one part.` };
  if (parts.length > 8) return { error: `A ${label} can have at most 8 parts.` };
  const clean = [];
  let total = 0;
  for (let i = 0; i < parts.length; i++) {
    const p = parts[i] || {};
    const name = String(p.name || "").trim().slice(0, 80);
    if (!name) return { error: `Part ${i + 1} needs a name.` };
    const mode = PART_MODES.includes(p.mode) ? p.mode : "manual";
    const maxScore = Number(p.maxScore);
    if (!Number.isFinite(maxScore) || maxScore <= 0) return { error: `"${name}": the maximum score must be above zero.` };
    const weight = Number(p.weightPercent);
    if (!Number.isFinite(weight) || weight <= 0 || weight > 100) return { error: `"${name}": the weight must be between 0 and 100.` };
    const min = numOrNull(p.minPercent);
    if (Number.isNaN(min) || (min !== null && (min < 0 || min > 100))) return { error: `"${name}": the minimum must be between 0 and 100.` };
    total += weight;
    clean.push({ name, mode, maxScore, weightPercent: weight, minPercent: min, examId: p.examId || null });
  }
  if (Math.abs(total - 100) > 1e-9) return { error: `The parts' weights add up to ${total}, not 100.` };
  if (examMode === "manual" && clean.some((p) => p.mode !== "manual")) return { error: `A manual ${label} can only have manual parts.` };
  if (examMode === "online" && clean.some((p) => p.mode !== "online")) return { error: `An online ${label} can only have online parts.` };
  if (examMode === "hybrid") {
    if (clean.length < 2) return { error: `A hybrid ${label} needs at least two parts.` };
    if (!clean.some((p) => p.mode === "online") || !clean.some((p) => p.mode === "manual")) {
      return { error: `A hybrid ${label} needs at least one online and one manual part.` };
    }
  }
  return { parts: clean };
}

export const COMPONENTS = ["cat", "main"];

// Starting parts for a component ('cat' or 'main') delivered one of the three ways.
export function defaultPartsFor(mode, component = "main") {
  const cat = component === "cat";
  if (mode === "hybrid") {
    return cat
      ? [
          { name: "Online tests (online)", mode: "online", maxScore: 100, weightPercent: 50, minPercent: null },
          { name: "Practical / assignment (manual)", mode: "manual", maxScore: 100, weightPercent: 50, minPercent: null },
        ]
      : [
          { name: "Written (online)", mode: "online", maxScore: 100, weightPercent: 60, minPercent: null },
          { name: "Practical / Oral / OSCE", mode: "manual", maxScore: 100, weightPercent: 40, minPercent: null },
        ];
  }
  return [{ name: cat ? "CAT" : "Main exam", mode: mode === "online" ? "online" : "manual", maxScore: 100, weightPercent: 100, minPercent: null }];
}

// A department's normal delivery choices (manual / manual until it chooses otherwise).
export async function loadDepartmentDefaults(departmentId) {
  const r = await pool.query("SELECT cat_mode, exam_mode FROM department_assessment_defaults WHERE department_id = $1", [departmentId]);
  return { catMode: r.rows[0]?.cat_mode || "manual", examMode: r.rows[0]?.exam_mode || "manual" };
}

// ---------- access ----------

// Institution coordinator (admin) or the CURRENT head of the department. The
// role is what matters: when a head changes, the new head inherits the work.
export async function canManageDepartment(staff, departmentId) {
  if (!staff || !departmentId) return false;
  if (staff.isInstitutionCoordinator) return true;
  const r = await pool.query(
    "SELECT 1 FROM departments WHERE id = $1 AND institution_id = $2 AND head_staff_id = $3 LIMIT 1",
    [departmentId, staff.institutionId, staff.staffId]
  );
  return r.rowCount > 0;
}

// ---------- scores ----------

// An offering is locked for score entry once any programme's results have been
// confirmed (sent on for approval). A result sent back to the department unlocks it.
export async function offeringLocked(offeringId) {
  const r = await pool.query(
    "SELECT 1 FROM subject_programme_results WHERE offering_id = $1 AND status NOT IN ('draft', 'returned') LIMIT 1",
    [offeringId]
  );
  return r.rowCount > 0;
}

// Programmes whose results have been confirmed and sent on for this offering. Scores of THEIR students are
// frozen; the other programmes' students can still be corrected (a result sent back unlocks only its own students).
export async function lockedProgrammeIds(offeringId) {
  const r = await pool.query(
    "SELECT programme_id FROM subject_programme_results WHERE offering_id = $1 AND status NOT IN ('draft', 'returned')", [offeringId]);
  return new Set(r.rows.map((x) => x.programme_id));
}

// Students of an offering: everyone on the roster of any linked course whose OWN programme is
// switched to Professional. Students of Standard programmes keep their normal course results and
// are left off the subject sheet (counted in `excluded`).
export async function loadOfferingStudents(offeringId, institutionId) {
  const r = await pool.query(
    `SELECT DISTINCT ON (cr.matric_number) cr.matric_number, cr.full_name,
            st.programme_id, p.name AS programme_name, p.assessment_scheme
     FROM subject_offering_courses soc
     JOIN course_roster cr ON cr.course_id = soc.course_id
     LEFT JOIN students st ON st.institution_id = $2 AND upper(st.matric_number) = upper(cr.matric_number)
     LEFT JOIN programmes p ON p.id = st.programme_id
     WHERE soc.offering_id = $1
     ORDER BY cr.matric_number, cr.full_name`,
    [offeringId, institutionId]
  );
  const students = [];
  let excluded = 0;
  for (const row of r.rows) {
    if (row.assessment_scheme === "professional") {
      students.push({ matricNumber: row.matric_number, fullName: row.full_name, programmeId: row.programme_id, programmeName: row.programme_name });
    } else excluded += 1;
  }
  students.sort((a, b) => (a.programmeName || "").localeCompare(b.programmeName || "") || a.fullName.localeCompare(b.fullName));
  return { students, excluded };
}

// Links, to this offering, the courses of the same code that exist in its session, using the codes
// of the subject's most recent earlier offering. Safe to repeat: it only adds what is missing.
export async function syncOfferingCourses(db, offeringId) {
  const o = (await db.query("SELECT * FROM subject_offerings WHERE id = $1", [offeringId])).rows[0];
  if (!o) return { linked: [], missing: [] };
  const prev = await db.query(
    `SELECT po.id FROM subject_offerings po
     JOIN academic_sessions ps ON ps.id = po.academic_session_id
     JOIN academic_sessions ts ON ts.id = $2
     WHERE po.subject_id = $1 AND po.id <> $3 AND ps.created_at < ts.created_at
     ORDER BY ps.created_at DESC LIMIT 1`,
    [o.subject_id, o.academic_session_id, o.id]
  );
  if (!prev.rowCount) return { linked: [], missing: [] };
  const codes = await db.query(
    "SELECT c.code FROM subject_offering_courses soc JOIN courses c ON c.id = soc.course_id WHERE soc.offering_id = $1", [prev.rows[0].id]);
  const have = await db.query(
    "SELECT c.code FROM subject_offering_courses soc JOIN courses c ON c.id = soc.course_id WHERE soc.offering_id = $1", [o.id]);
  const haveSet = new Set(have.rows.map((r) => r.code));
  const linked = [];
  const missing = [];
  for (const { code } of codes.rows) {
    if (haveSet.has(code)) continue;
    const c = await db.query(
      `SELECT c.id FROM courses c WHERE c.institution_id = $1 AND c.academic_session_id = $2 AND c.code = $3
         AND NOT EXISTS (SELECT 1 FROM subject_offering_courses x WHERE x.course_id = c.id)`,
      [o.institution_id, o.academic_session_id, code]);
    if (c.rowCount) {
      await db.query("INSERT INTO subject_offering_courses (offering_id, course_id) VALUES ($1,$2)", [o.id, c.rows[0].id]);
      linked.push(code);
    } else missing.push(code);
  }
  return { linked, missing };
}

// When the Institution admin opens the next period, every subject follows: each subject that has an
// offering in the old session gets one in the new session (same delivery choices, parts and weights),
// and the courses already opened there are linked. Repeating it later fills in courses opened since.
export async function rollSubjectsForward(db, institutionId, fromSessionId, toSessionId, staffId) {
  await ensureProfSchema();
  const offs = await db.query(
    `SELECT o.* FROM subject_offerings o JOIN subjects s ON s.id = o.subject_id
     WHERE o.institution_id = $1 AND o.academic_session_id = $2 AND s.archived_at IS NULL`,
    [institutionId, fromSessionId]);
  let offeringsCreated = 0;
  let coursesLinked = 0;
  const stillMissing = [];
  for (const o of offs.rows) {
    let target = (await db.query("SELECT id FROM subject_offerings WHERE subject_id = $1 AND academic_session_id = $2", [o.subject_id, toSessionId])).rows[0];
    if (!target) {
      const ins = await db.query(
        `INSERT INTO subject_offerings (subject_id, institution_id, academic_session_id, term, exam_mode, cat_mode, cat_weight_override, created_by)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
        [o.subject_id, institutionId, toSessionId, o.term, o.exam_mode, o.cat_mode, o.cat_weight_override, staffId || null]);
      target = ins.rows[0];
      await db.query(
        `INSERT INTO subject_exam_parts (offering_id, position, name, mode, max_score, weight_percent, min_percent, component)
         SELECT $1, position, name, mode, max_score, weight_percent, min_percent, component FROM subject_exam_parts WHERE offering_id = $2`,
        [target.id, o.id]);
      offeringsCreated += 1;
    }
    const r = await syncOfferingCourses(db, target.id);
    coursesLinked += r.linked.length;
    stillMissing.push(...r.missing);
  }
  return { subjectOfferings: offeringsCreated, subjectCoursesLinked: coursesLinked, subjectCoursesMissing: stillMissing.length };
}
