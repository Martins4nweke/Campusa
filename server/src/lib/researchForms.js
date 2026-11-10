// Ossevia validation study (2026-11-10, stage 94): the questionnaires people answer online beside the 3D work.
// Each person's answers are saved as they go (a draft) and can be finished later. Answers are kept under the research code.
// Moderator and observer forms (task record sheet, technical check, observation checklist) are filled by the research team, not here.
import { pool } from "../db/pool.js";
import { ensureResearchTables } from "./research.js";

const SCALE5 = ["Strongly disagree", "Disagree", "Neither agree nor disagree", "Agree", "Strongly agree"];

// Brooke (1996) System Usability Scale. Wording kept as published, with "the system" read as Ossevia on screen.
const SUS_ITEMS = [
  "I think that I would like to use this system frequently.",
  "I found the system unnecessarily complex.",
  "I thought the system was easy to use.",
  "I think that I would need the support of a technical person to be able to use this system.",
  "I found the various functions in this system were well integrated.",
  "I thought there was too much inconsistency in this system.",
  "I would imagine that most people would learn to use this system very quickly.",
  "I found the system very cumbersome to use.",
  "I felt very confident using the system.",
  "I needed to learn a lot of things before I could get going with this system.",
];

const ACCEPT = [
  ["Performance expectancy", ["Ossevia would help me explain difficult structures or movements.", "Using it would make my sessions more engaging.", "Using it would save me preparation time."]],
  ["Effort expectancy", ["I could learn to use Ossevia quickly.", "I found it easy to do what I wanted."]],
  ["Social influence", ["My colleagues would support my using Ossevia.", "My head of department would expect or welcome it."]],
  ["Facilitating conditions", ["I have the device and data I need to use it.", "I would know where to get help.", "It works on the connection I usually have."]],
  ["Behavioural intention", ["I plan to use Ossevia in my teaching next term.", "I would recommend it to a colleague."]],
];
const ACCEPT_ITEMS = ACCEPT.flatMap(([c, list]) => list.map((t) => ({ construct: c, text: t })));

export const FORMS = {
  expert_rating: { title: "Content rating (experts)", intro: "Rate each item the study team has listed. You can save and return later.", kind: "rating" },
  sus: { title: "Usability questionnaire (SUS)", intro: "Answer after you have used Ossevia. In these statements, \"the system\" means Ossevia. Pick the answer closest to how you feel. There are no right or wrong answers.", kind: "likert", scale: SCALE5, items: SUS_ITEMS.map((t) => ({ text: t })) },
  acceptance: { title: "Acceptance questionnaire", intro: "Answer from 1 (strongly disagree) to 5 (strongly agree).", kind: "likert", scale: SCALE5, items: ACCEPT_ITEMS },
  session_log: { title: "Teaching session log", intro: "Fill one log within a day of each session you teach with Ossevia. It takes about 2 minutes. You can add as many as you need.", kind: "log" },
};

// Which forms a person sees: forms of every phase up to their own that apply to their track.
const PHASE_FORMS = { 1: { expert: ["expert_rating"] }, 2: { lecturer: ["sus", "acceptance"] }, 3: { lecturer: ["session_log"], expert: ["session_log"] } };
export function formsFor(track, phase) {
  const out = [];
  for (let p = 1; p <= phase; p++) for (const k of PHASE_FORMS[p]?.[track] || []) out.push(k);
  return out;
}

export const SESSION_FIELDS = [
  { key: "date", label: "Date of the session", type: "date", required: true },
  { key: "course", label: "Course and topic", type: "text", required: true },
  { key: "sessionType", label: "Session type", type: "choice", options: ["Lecture", "Lab", "Live online"], required: true },
  { key: "parts", label: "Which parts of Ossevia did you use?", type: "multi", options: ["3D views", "Dissection", "Notes beside the 3D view", "Live lecture", "Offline mode", "Other"], required: true },
  { key: "minutes", label: "How long did you use it in the session? (minutes)", type: "number", required: true },
  { key: "device", label: "Which device did you use?", type: "choice", options: ["Phone", "Laptop", "Tablet"], required: true },
  { key: "connection", label: "How was the connection?", type: "choice", options: ["Good", "Fair", "Poor"], required: true },
  { key: "wentWrong", label: "What went wrong, if anything?", type: "textarea" },
  { key: "contentIssue", label: "Did you see anything in the content that looked wrong or unclear? Where?", type: "textarea" },
  { key: "support", label: "How well did Ossevia support what you wanted to teach? (1 not at all, 5 very well)", type: "scale", min: 1, max: 5, required: true },
  { key: "again", label: "Would you use it again for this topic?", type: "choice", options: ["Yes", "Maybe", "No"], required: true },
  { key: "againWhy", label: "If maybe or no, why?", type: "textarea" },
];

export const STUDENT_FIELDS = [
  ["J1", "Ossevia was easy for me to use in this session."],
  ["J2", "I could find what I needed without help."],
  ["J3", "Ossevia helped me understand this topic."],
  ["J4", "Seeing the structure or movement in 3D made it clearer than a flat picture would have."],
  ["J5", "It worked well on my device and connection."],
  ["J6", "I would like to use Ossevia again in this course."],
];

let ready = null;
export function ensureFormTables() {
  if (!ready) {
    ready = (async () => {
      await ensureResearchTables();
      await pool.query(`CREATE TABLE IF NOT EXISTS research_responses (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        application_id UUID NOT NULL REFERENCES research_applications(id) ON DELETE CASCADE,
        form_key       TEXT NOT NULL,
        entry_key      TEXT NOT NULL DEFAULT 'main',
        answers        JSONB NOT NULL DEFAULT '{}',
        status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft','submitted')),
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        submitted_at   TIMESTAMPTZ,
        UNIQUE (application_id, form_key, entry_key)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS research_student_responses (
        id            BIGSERIAL PRIMARY KEY,
        lecturer_code TEXT NOT NULL,
        answers       JSONB NOT NULL,
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

// ---- Items the experts rate (the study team loads them) ----
export async function getRatingItems() {
  await ensureFormTables();
  const r = await pool.query("SELECT value FROM research_settings WHERE key = 'ratingItems'");
  return Array.isArray(r.rows[0]?.value) ? r.rows[0].value : [];
}
export async function setRatingItems(lines) {
  await ensureFormTables();
  const seen = new Set();
  const items = [];
  for (const l of String(lines || "").split(/\r?\n/)) {
    const t = l.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!t || seen.has(t.toLowerCase())) continue;
    seen.add(t.toLowerCase());
    items.push({ id: "i" + String(items.length + 1).padStart(3, "0"), label: t });
    if (items.length >= 400) break;
  }
  await pool.query("INSERT INTO research_settings (key, value) VALUES ('ratingItems', $1) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value", [JSON.stringify(items)]);
  return items;
}

// ---- Phase, live lectures and questionnaires per person ----
export const defaultPhase = (track) => (track === "expert" ? 1 : 2);
export const liveDefault = (track) => track === "lecturer";
export const effective = (r) => ({ phase: r.phase ?? defaultPhase(r.track), live: r.live_on ?? liveDefault(r.track), forms: r.forms_on !== false });

// ---- Saving answers ----
const num = (v, lo, hi) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= lo && n <= hi ? n : null;
};
const txt = (v, n = 1500) => String(v ?? "").replace(/\r/g, "").trim().slice(0, n);

// Keeps only the answers the form allows. Returns { answers, complete }.
export async function cleanAnswers(formKey, raw) {
  const a = raw && typeof raw === "object" ? raw : {};
  const f = FORMS[formKey];
  if (f.kind === "likert") {
    const out = {};
    f.items.forEach((_, i) => {
      const n = num(a["q" + (i + 1)], 1, 5);
      if (n) out["q" + (i + 1)] = n;
    });
    return { answers: out, complete: Object.keys(out).length === f.items.length };
  }
  if (f.kind === "rating") {
    const items = await getRatingItems();
    const out = {};
    let done = 0;
    for (const it of items) {
      const r = a[it.id] || {};
      const row = {
        accuracy: num(r.accuracy, 1, 4), relevance: num(r.relevance, 1, 4), clarity: num(r.clarity, 1, 4),
        error: ["none", "minor", "major", "critical"].includes(r.error) ? r.error : null, comment: txt(r.comment, 600),
      };
      if (row.accuracy || row.relevance || row.clarity || row.error || row.comment) out[it.id] = row;
      if (row.accuracy && row.relevance && row.clarity && row.error) done++;
    }
    return { answers: out, complete: items.length > 0 && done === items.length };
  }
  // log
  const out = {};
  let ok = true;
  for (const fld of SESSION_FIELDS) {
    let v = a[fld.key];
    if (fld.type === "number") v = num(v, 0, 600);
    else if (fld.type === "scale") v = num(v, fld.min, fld.max);
    else if (fld.type === "choice") v = fld.options.includes(v) ? v : null;
    else if (fld.type === "multi") v = Array.isArray(v) ? v.filter((x) => fld.options.includes(x)) : [];
    else if (fld.type === "date") v = /^\d{4}-\d{2}-\d{2}$/.test(String(v || "")) ? v : null;
    else v = txt(v, fld.type === "textarea" ? 1500 : 200);
    out[fld.key] = v;
    const empty = v === null || v === "" || (Array.isArray(v) && !v.length);
    if (fld.required && empty) ok = false;
  }
  return { answers: out, complete: ok };
}

export async function saveForm({ applicationId, formKey, entryKey = "main", answers, submit }) {
  await ensureFormTables();
  const existing = (await pool.query("SELECT status FROM research_responses WHERE application_id = $1 AND form_key = $2 AND entry_key = $3", [applicationId, formKey, entryKey])).rows[0];
  if (existing?.status === "submitted") throw Object.assign(new Error("This one has already been sent."), { status: 409 });
  const c = await cleanAnswers(formKey, answers);
  if (submit && !c.complete) throw Object.assign(new Error(formKey === "expert_rating" ? "Please rate every item before sending." : "Please answer every required question before sending."), { status: 400 });
  const r = await pool.query(
    `INSERT INTO research_responses (application_id, form_key, entry_key, answers, status, submitted_at)
     VALUES ($1,$2,$3,$4,$5, CASE WHEN $5 = 'submitted' THEN now() END)
     ON CONFLICT (application_id, form_key, entry_key) DO UPDATE
       SET answers = EXCLUDED.answers, status = EXCLUDED.status, updated_at = now(),
           submitted_at = CASE WHEN EXCLUDED.status = 'submitted' THEN now() ELSE research_responses.submitted_at END
     RETURNING status, updated_at`,
    [applicationId, formKey, entryKey, JSON.stringify(c.answers), submit ? "submitted" : "draft"]
  );
  return { status: r.rows[0].status, savedAt: r.rows[0].updated_at, complete: c.complete };
}

export async function formsState(application) {
  await ensureFormTables();
  const e = effective(application);
  const keys = e.forms ? formsFor(application.track, e.phase) : [];
  const rows = (await pool.query("SELECT form_key, entry_key, answers, status, updated_at FROM research_responses WHERE application_id = $1 ORDER BY created_at", [application.id])).rows;
  const items = await getRatingItems();
  const studentCount = (await pool.query("SELECT count(*)::int AS n FROM research_student_responses WHERE lecturer_code = $1", [application.research_code])).rows[0].n;
  return {
    phase: e.phase, live: e.live, studentCount,
    forms: keys.map((k) => {
      const mine = rows.filter((r) => r.form_key === k);
      const f = FORMS[k];
      const out = { key: k, title: f.title, intro: f.intro, kind: f.kind, scale: f.scale, items: f.kind === "likert" ? f.items.map((i) => i.text) : undefined };
      if (f.kind === "rating") { out.items = items; out.empty = items.length === 0; }
      if (f.kind === "log") { out.fields = SESSION_FIELDS; out.entries = mine.map((m) => ({ key: m.entry_key, answers: m.answers, status: m.status, updatedAt: m.updated_at })); }
      else { const m = mine[0]; out.answers = m?.answers || {}; out.status = m?.status || "new"; out.updatedAt = m?.updated_at || null; }
      return out;
    }),
  };
}

// ---- Students (anonymous, by the lecturer's research code) ----
export async function lecturerForStudentLink(code) {
  await ensureFormTables();
  const r = await pool.query("SELECT track, status, access_end FROM research_applications WHERE research_code = $1", [String(code || "").toUpperCase().slice(0, 12)]);
  const row = r.rows[0];
  if (!row || row.track !== "lecturer" || row.status !== "approved") return false;
  return true;
}
export async function saveStudent(code, raw) {
  const a = raw && typeof raw === "object" ? raw : {};
  const out = {};
  for (const [k] of STUDENT_FIELDS) {
    const n = num(a[k], 1, 5);
    if (!n) return { error: "Please answer every question from 1 to 5." };
    out[k] = n;
  }
  out.J7 = txt(a.J7, 800);
  out.year = txt(a.year, 40);
  out.device = ["Phone", "Laptop", "Tablet", "Shared screen only"].includes(a.device) ? a.device : "";
  await pool.query("INSERT INTO research_student_responses (lecturer_code, answers) VALUES ($1,$2)", [String(code).toUpperCase().slice(0, 12), JSON.stringify(out)]);
  return { ok: true };
}

// ---- Platform admin: phase, live lectures and questionnaires for one person ----
export async function setAccess(id, { phase, live, forms }) {
  await ensureFormTables();
  const row = (await pool.query("SELECT * FROM research_applications WHERE id = $1", [id])).rows[0];
  if (!row) throw Object.assign(new Error("Applicant not found."), { status: 404 });
  const cur = effective(row);
  let nextPhase = cur.phase;
  if (phase !== undefined) {
    const p = Number(phase);
    const allowed = row.track === "expert" ? [1, 3] : [2, 3];
    if (!allowed.includes(p)) throw Object.assign(new Error(row.track === "expert" ? "Experts can move from Phase 1 to Phase 3 only." : "Lecturers can be in Phase 2 or Phase 3."), { status: 400 });
    nextPhase = p;
  }
  const nextLive = typeof live === "boolean" ? live : cur.live;
  const nextForms = typeof forms === "boolean" ? forms : cur.forms;
  await pool.query(
    "UPDATE research_applications SET phase = $2, live_on = $3, forms_on = $4, first_phase = COALESCE(first_phase, $5) WHERE id = $1",
    [id, nextPhase, nextLive, nextForms, cur.phase]
  );
  // Live lectures are a plan difference: Lecturer Live 30 lets the person teach live; the study plan is the 3D lab only.
  if (row.entitlement_id) {
    await pool.query("UPDATE entitlements SET plan_key = $2, updated_at = now() WHERE id = $1", [row.entitlement_id, row.track === "lecturer" && nextLive ? "lecturer_live30" : "lecturer_study"]);
  }
  return true;
}
