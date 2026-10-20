// Anonymous feedback surveys. The platform admin writes and schedules them; staff and students
// see them once they sign in, can answer, skip or opt out; answers come back with only a role and
// an institution attached (never a name), as an Excel download. Tables are created on first use.
import { pool } from "../db/pool.js";
import { isNonAcademicOfficer } from "./staffGuard.js";
import { isAdmissionsHod } from "./admissionsAccess.js";

export const MIN_GROUP = 5; // a group smaller than this is merged so nobody can be picked out of it

let schemaReady = null;
export function ensureSurveySchema() {
  if (!schemaReady) {
    schemaReady = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS surveys (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        title text NOT NULL,
        intro text,
        questions jsonb NOT NULL DEFAULT '[]',
        audiences text[] NOT NULL DEFAULT '{staff,student}',
        starts_at timestamptz NOT NULL,
        ends_at timestamptz NOT NULL,
        closed boolean NOT NULL DEFAULT false,
        max_prompts integer NOT NULL DEFAULT 3,
        created_by uuid,
        created_at timestamptz NOT NULL DEFAULT now()
      )`);
      // Answers carry NO person id: only the survey, a role, an institution and the day.
      await pool.query(`CREATE TABLE IF NOT EXISTS survey_responses (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        survey_id uuid NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        role text NOT NULL,
        institution_id uuid,
        answered_on date NOT NULL DEFAULT CURRENT_DATE,
        answers jsonb NOT NULL
      )`);
      // Who has been asked / has answered / opted out. Holds NO answers.
      await pool.query(`CREATE TABLE IF NOT EXISTS survey_participation (
        survey_id uuid NOT NULL REFERENCES surveys(id) ON DELETE CASCADE,
        kind text NOT NULL,
        user_id uuid NOT NULL,
        state text NOT NULL DEFAULT 'open',
        prompts integer NOT NULL DEFAULT 0,
        last_prompted_at timestamptz,
        PRIMARY KEY (survey_id, kind, user_id)
      )`);
    })().catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

// The person's role as the platform knows it (never asked in the survey).
export async function roleLabelFor(kind, user) {
  if (kind === "student") return "Student";
  const { staffId, institutionId } = user;
  const [hod, dean, me] = await Promise.all([
    pool.query("SELECT 1 FROM departments WHERE head_staff_id = $1 AND institution_id = $2 LIMIT 1", [staffId, institutionId]),
    pool.query("SELECT 1 FROM faculties WHERE dean_staff_id = $1 AND institution_id = $2 LIMIT 1", [staffId, institutionId]),
    pool.query(
      `SELECT is_vc, is_registrar, is_accounts, is_institution_coordinator, (exams_records_office_id IS NOT NULL) AS in_er
       FROM staff WHERE id = $1 AND institution_id = $2`,
      [staffId, institutionId]
    ),
  ]);
  const m = me.rows[0] || {};
  if (m.is_vc || m.is_registrar) return "Registrar / VC";
  if (m.is_accounts) return "Accounts";
  if (m.in_er) return "Exams & Records";
  if (await isAdmissionsHod(user).catch(() => false)) return "Admission Office";
  if (dean.rowCount) return "Dean";
  if (hod.rowCount) return "HOD";
  if (m.is_institution_coordinator) return "Institution admin";
  if (!(await isNonAcademicOfficer(institutionId, staffId))) return "Lecturer";
  return "Staff";
}

export const QUESTION_TYPES = ["rating", "choice", "multi", "text"];

export function cleanQuestions(input) {
  if (!Array.isArray(input) || input.length < 1 || input.length > 15) return { error: "A survey needs 1 to 15 questions." };
  const out = [];
  for (let i = 0; i < input.length; i++) {
    const q = input[i] || {};
    const prompt = String(q.prompt || "").trim();
    if (!prompt || prompt.length > 300) return { error: `Question ${i + 1} needs wording (300 characters max).` };
    if (!QUESTION_TYPES.includes(q.type)) return { error: `Question ${i + 1} has an unknown type.` };
    const item = { id: `q${i + 1}`, type: q.type, prompt, required: !!q.required };
    if (q.type === "choice" || q.type === "multi") {
      const options = [...new Set((Array.isArray(q.options) ? q.options : []).map((o) => String(o).trim()).filter(Boolean))];
      if (options.length < 2 || options.length > 12) return { error: `Question ${i + 1} needs 2 to 12 options.` };
      if (options.some((o) => o.length > 100)) return { error: `Question ${i + 1} has an option that is too long.` };
      item.options = options;
    }
    out.push(item);
  }
  return { questions: out };
}

// Check one person's answers against the survey's questions; returns cleaned answers or an error.
export function cleanAnswers(questions, raw) {
  const given = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const q of questions) {
    const v = given[q.id];
    const empty = v === undefined || v === null || v === "" || (Array.isArray(v) && !v.length);
    if (empty) {
      if (q.required) return { error: `Please answer: ${q.prompt}` };
      continue;
    }
    if (q.type === "rating") {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 1 || n > 5) return { error: "Ratings are from 1 to 5." };
      out[q.id] = n;
    } else if (q.type === "choice") {
      if (!q.options.includes(v)) return { error: "That choice is not available." };
      out[q.id] = v;
    } else if (q.type === "multi") {
      const list = Array.isArray(v) ? v : [];
      if (list.some((x) => !q.options.includes(x))) return { error: "That choice is not available." };
      out[q.id] = [...new Set(list)];
    } else {
      const t = String(v).trim().slice(0, 1000);
      if (t) out[q.id] = t;
    }
  }
  return { answers: out };
}

export const STARTER_QUESTIONS = [
  { type: "rating", prompt: "Overall, how satisfied are you with Varsitor?", required: true },
  { type: "rating", prompt: "How easy is Varsitor to use?" },
  { type: "rating", prompt: "How fast and reliable does it feel?" },
  { type: "choice", prompt: "Which part do you use most?", options: ["Exams and quizzes", "Chat and messages", "Results and grading", "Courses and lectures", "Admission", "Other"] },
  { type: "rating", prompt: "How helpful are the notifications and alerts?" },
  { type: "rating", prompt: "How helpful are the tutorial videos and guidance?" },
  { type: "text", prompt: "What is the one thing we should improve first?" },
  { type: "text", prompt: "Anything else you would like to tell us?" },
];

// ---- Anonymising for the Excel download ----
// A group of fewer than MIN_GROUP people is merged into "Other (small group)" so nobody can be picked
// out by their role plus institution. Institution is merged first; if the role is still too rare it is merged too.
export function anonymise(rows, institutionNames) {
  const instName = (r) => institutionNames.get(r.institution_id) || "Unknown";
  const count = (keyFn) => {
    const m = new Map();
    for (const r of rows) m.set(keyFn(r), (m.get(keyFn(r)) || 0) + 1);
    return m;
  };
  const byRoleInst = count((r) => `${r.role}|${instName(r)}`);
  const staged = rows.map((r) => ({
    ...r,
    inst: byRoleInst.get(`${r.role}|${instName(r)}`) >= MIN_GROUP ? instName(r) : "Other (small group)",
  }));
  const byRoleInst2 = new Map();
  for (const r of staged) byRoleInst2.set(`${r.role}|${r.inst}`, (byRoleInst2.get(`${r.role}|${r.inst}`) || 0) + 1);
  return staged.map((r) => ({
    ...r,
    roleShown: byRoleInst2.get(`${r.role}|${r.inst}`) >= MIN_GROUP || r.role === "Student" ? r.role : "Other staff (small group)",
  }));
}