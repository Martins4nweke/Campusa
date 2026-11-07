// Exam instructions + "answer any N" sections.
//
//   exams.instructions   free text shown to students at the top of the paper
//   exams.section_rules  JSONB [{ "section": "Section A", "answerAny": 2 }, ...]
//   questions.section    which section a question belongs to (matches a rule)
//
// Scoring rule: in a section with a rule, a student's mark is their BEST
// `answerAny` scores in that section (extra answers are ignored, unanswered
// slots count 0), and the section's possible mark is the sum of the top
// `answerAny` question points. Questions with no section / no rule count
// in full, exactly as before — so existing exams are unaffected.
import { pool } from "../db/pool.js";

let ensured = null;
export function ensureChoiceColumns() {
  if (!ensured) {
    ensured = (async () => {
      await pool.query("ALTER TABLE exams ADD COLUMN IF NOT EXISTS instructions TEXT");
      await pool.query("ALTER TABLE exams ADD COLUMN IF NOT EXISTS section_rules JSONB");
      await pool.query("ALTER TABLE questions ADD COLUMN IF NOT EXISTS section TEXT");
    })().catch((err) => { ensured = null; throw err; });
  }
  return ensured;
}

// Accepts an array (or JSON string) and returns a clean rules array, or throws a 400.
export function cleanSectionRules(raw) {
  if (raw === undefined) return undefined;
  if (raw === null || raw === "") return null;
  let arr = raw;
  if (typeof raw === "string") {
    try { arr = JSON.parse(raw); } catch { arr = null; }
  }
  if (!Array.isArray(arr)) {
    const err = new Error("sectionRules must be a list like [{ section: \"Section A\", answerAny: 2 }].");
    err.status = 400;
    throw err;
  }
  const seen = new Set();
  const out = [];
  for (const r of arr) {
    const section = String(r?.section ?? "").trim();
    const n = Number(r?.answerAny);
    if (!section || !Number.isInteger(n) || n < 1) {
      const err = new Error("Each section rule needs a section name and a whole number answerAny of 1 or more.");
      err.status = 400;
      throw err;
    }
    if (seen.has(sectionKey(section))) {
      const err = new Error(`Section "${section}" appears twice in sectionRules.`);
      err.status = 400;
      throw err;
    }
    seen.add(sectionKey(section));
    out.push({ section, answerAny: n });
  }
  return out.length ? out : null;
}

// Section names match loosely (2026-11-07): "Section A", "A", "section a", "SECTION A:" and "Part A" are all the same section.
export const sectionKey = (s) =>
  String(s ?? "").trim().toLowerCase().replace(/^(section|sect\.?|sec\.?|part)\s*/, "").replace(/[^a-z0-9]/g, "");
const key = sectionKey;

// Exams set up before 5 Nov 2026 can have "[Section A, Question 1 - 10 marks]" in each question but empty Section boxes, so
// every question counted in full. Before any marks are counted, each exam (not yet finalized) gets its empty Section boxes
// filled from those labels, and its rules from the instructions when it has none (lib/sectionAuto.js; nothing set by hand is
// changed). Done once per exam while the server runs.
const autoChecked = new Set();
export async function autoSectionsFor(examIds) {
  const todo = [...new Set((examIds || []).filter(Boolean).map(String))].filter((id) => !autoChecked.has(id));
  if (!todo.length) return;
  for (const id of todo) autoChecked.add(id);
  try {
    await ensureChoiceColumns();
    const { autoApplySections } = await import("./sectionAuto.js");
    const open = await pool.query("SELECT id FROM exams WHERE id::text = ANY($1::text[]) AND grades_finalized_at IS NULL", [todo]);
    for (const r of open.rows) {
      try {
        await autoApplySections(r.id);
      } catch (err) {
        console.error("auto sections skipped:", err.message);
      }
    }
  } catch (err) {
    for (const id of todo) autoChecked.delete(id); // try again next time
    console.error("auto sections skipped:", err.message);
  }
}
/** Forget that an exam was checked (its questions or rules changed), so the next count checks it again. */
export const recheckSections = (examId) => autoChecked.delete(String(examId));

function ruleMap(rules) {
  const m = new Map();
  for (const r of rules || []) m.set(key(r.section), Number(r.answerAny));
  return m;
}

// questions: [{ id, section, points }]
export function possibleMarks(questions, rules) {
  const rm = ruleMap(rules);
  let total = 0;
  const bySection = new Map();
  for (const q of questions) {
    const k = key(q.section);
    if (k && rm.has(k)) {
      if (!bySection.has(k)) bySection.set(k, []);
      bySection.get(k).push(Number(q.points) || 0);
    } else {
      total += Number(q.points) || 0;
    }
  }
  for (const [k, pts] of bySection) {
    pts.sort((a, b) => b - a);
    total += pts.slice(0, rm.get(k)).reduce((s, p) => s + p, 0);
  }
  return total;
}

// answers: [{ question_id, score }] (submitted ones only; null score = not graded yet = 0)
export function earnedMarks(questions, rules, answers) {
  const rm = ruleMap(rules);
  const qById = new Map(questions.map((q) => [q.id, q]));
  let total = 0;
  const bySection = new Map();
  for (const a of answers) {
    const q = qById.get(a.question_id);
    if (!q) continue;
    const score = Number(a.score) || 0;
    const k = key(q.section);
    if (k && rm.has(k)) {
      if (!bySection.has(k)) bySection.set(k, []);
      bySection.get(k).push(score);
    } else {
      total += score;
    }
  }
  for (const [k, scores] of bySection) {
    scores.sort((a, b) => b - a);
    total += scores.slice(0, rm.get(k)).reduce((s, p) => s + p, 0);
  }
  return total;
}

// For a set of exam ids, returns Map(examId -> { rules, questions }) containing ONLY
// the exams that actually have section rules, so callers can leave every other exam on
// its existing plain-SUM path.
export async function loadChoiceExams(examIds) {
  const out = new Map();
  if (!examIds || examIds.length === 0) return out;
  await ensureChoiceColumns();
  await autoSectionsFor(examIds);
  const ex = await pool.query(
    "SELECT id, section_rules FROM exams WHERE id = ANY($1) AND section_rules IS NOT NULL AND jsonb_array_length(section_rules) > 0",
    [examIds]
  );
  if (ex.rowCount === 0) return out;
  const ids = ex.rows.map((r) => r.id);
  const qs = await pool.query("SELECT id, exam_id, section, points FROM questions WHERE exam_id = ANY($1)", [ids]);
  for (const r of ex.rows) out.set(r.id, { rules: r.section_rules, questions: [] });
  for (const q of qs.rows) out.get(q.exam_id).questions.push(q);
  return out;
}

// Per-session earned marks for exams that have rules: Map(sessionId -> earned)
export async function earnedBySession(choiceExams, examIds) {
  const ids = examIds.filter((id) => choiceExams.has(id));
  const out = new Map();
  if (ids.length === 0) return out;
  const res = await pool.query(
    `SELECT s.id AS session_id, s.exam_id, a.question_id, a.score
     FROM exam_sessions s JOIN answers a ON a.session_id = s.id
     WHERE s.exam_id = ANY($1) AND a.submitted = true`,
    [ids]
  );
  const grouped = new Map();
  for (const r of res.rows) {
    if (!grouped.has(r.session_id)) grouped.set(r.session_id, { examId: r.exam_id, answers: [] });
    grouped.get(r.session_id).answers.push(r);
  }
  for (const [sid, g] of grouped) {
    const def = choiceExams.get(g.examId);
    out.set(sid, earnedMarks(def.questions, def.rules, g.answers));
  }
  return out;
}
