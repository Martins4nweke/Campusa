// Keeps "answer any N" exams from silently going out of 200 instead of 100.
// 1) A question whose prompt carries a label like "[Section A, Question 1 - 10 marks]" gets that
//    section automatically (only when its section is blank).
// 2) When the exam has no section rules yet, they are read from the instructions (or, if the
//    instructions are empty, from the first question's prompt, where the CSV template puts
//    them): "Answer any five questions in section A and any four questions in section B".
// 3) Before publishing, an exam that says "answer any N" but has no usable rules is refused with a
//    plain explanation. Nothing the lecturer set by hand is ever overwritten.
import { pool } from "../db/pool.js";
import { ensureChoiceColumns, sectionKey } from "./choice.js";

const WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20 };
const toNumber = (w) => (/^\d+$/.test(w) ? Number(w) : WORDS[String(w).toLowerCase()]);
const sectionName = (s) => `Section ${String(s).toUpperCase()}`;

export function sectionFromPrompt(prompt) {
  const m = /\[\s*section\s+([A-Za-z0-9]{1,3})\s*[,\-\u2013:\]]/i.exec(String(prompt || ""));
  return m ? sectionName(m[1]) : null;
}

export function rulesFromText(text) {
  const t = String(text || "").replace(/\s+/g, " ");
  const re = /\bany\s+(\d{1,2}|[a-z]+)(?:\s*\(\s*\d+\s*\))?\s*(?:questions?|ones?)?\s*(?:in|from|of)\s+section\s+([A-Za-z0-9]{1,3})\b/gi;
  const out = [];
  const seen = new Set();
  let m;
  while ((m = re.exec(t))) {
    const n = toNumber(m[1]);
    const name = sectionName(m[2]);
    if (!Number.isInteger(n) || n < 1 || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    out.push({ section: name, answerAny: n });
  }
  return out;
}

export const mentionsChoice = (text) => /\b(?:answer|attempt|choose)\s+any\b/i.test(String(text || ""));

async function load(examId) {
  await ensureChoiceColumns();
  const ex = (await pool.query("SELECT id, instructions, section_rules FROM exams WHERE id = $1", [examId])).rows[0];
  const qs = (await pool.query("SELECT id, position, prompt, section FROM questions WHERE exam_id = $1 ORDER BY position", [examId])).rows;
  return { ex, qs };
}
const hasRules = (ex) => Array.isArray(ex.section_rules) && ex.section_rules.length > 0;
const instructionText = (ex, qs) => (ex.instructions && ex.instructions.trim() ? ex.instructions : (qs[0]?.prompt || ""));

export async function autoApplySections(examId) {
  const { ex, qs } = await load(examId);
  if (!ex) return { sectionsSet: 0, rulesSet: false };
  let sectionsSet = 0;
  for (const q of qs) {
    if (q.section && String(q.section).trim()) continue;
    const s = sectionFromPrompt(q.prompt);
    if (s) { await pool.query("UPDATE questions SET section = $1 WHERE id = $2", [s, q.id]); sectionsSet++; }
  }
  let rulesSet = false;
  if (!hasRules(ex)) {
    const rules = rulesFromText(instructionText(ex, qs));
    if (rules.length) {
      await pool.query("UPDATE exams SET section_rules = $1::jsonb WHERE id = $2", [JSON.stringify(rules), examId]);
      rulesSet = true;
    }
  }
  return { sectionsSet, rulesSet };
}

// Returns { error } when the exam must not be published as it is; otherwise {}.
export async function prepareSectionsForPublish(examId) {
  await autoApplySections(examId);
  const { ex, qs } = await load(examId);
  if (!ex) return {};
  const text = instructionText(ex, qs);
  if (!hasRules(ex)) {
    if (mentionsChoice(text)) {
      return {
        error: "The instructions say students can \"answer any\" of the questions, but no \"answer any N\" rules are set, so every question would be counted in full and the exam total would be too high. Open Edit exam, give the questions a Section (for example Section A and Section B) and set how many to answer in each. If students should answer every question, remove the \"answer any\" wording from the instructions.",
      };
    }
    return {};
  }
  const key = sectionKey;
  for (const r of ex.section_rules) {
    const n = qs.filter((q) => key(q.section) === key(r.section)).length;
    if (n === 0) {
      return { error: `The rule \"${r.section}: answer any ${r.answerAny}\" has no questions in that section. Check the section names in Edit exam (the Section box on each question) so they match the rule.` };
    }
    if (n < Number(r.answerAny)) {
      return { error: `The rule \"${r.section}: answer any ${r.answerAny}\" needs at least ${r.answerAny} questions in that section, but only ${n} ${n === 1 ? "has" : "have"} that section. Add questions or lower the number in Edit exam.` };
    }
  }
  return {};
}
// For the grading page and the grades download (2026-11-07): a plain warning when an exam that lets students choose
// ("answer any") is not set up so that only the chosen answers count. Returns null when all is well.
export async function sectionSetupWarning(examId) {
  await autoApplySections(examId);
  const { ex, qs } = await load(examId);
  if (!ex) return null;
  const text = instructionText(ex, qs);
  const fix = "Open the exam builder, set the rules under the exam's \u22EE menu \u2192 Edit (for example \"Section A: 2\"), and give each question its Section.";
  if (!hasRules(ex)) {
    return mentionsChoice(text)
      ? `These totals may be wrong. The instructions let students "answer any" of the questions, but no "answer any N" rules are set, so every question counts in full and the exam is out of too many marks. ${fix}`
      : null;
  }
  for (const r of ex.section_rules) {
    const n = qs.filter((q) => sectionKey(q.section) === sectionKey(r.section)).length;
    if (n === 0) return `These totals may be wrong. No question is in "${r.section}", so the rule "${r.section}: answer any ${r.answerAny}" does nothing. ${fix}`;
    if (n < Number(r.answerAny)) return `These totals may be wrong. The rule "${r.section}: answer any ${r.answerAny}" needs at least ${r.answerAny} questions in that section, but only ${n} ${n === 1 ? "is" : "are"} in it. ${fix}`;
  }
  const ruled = new Set(ex.section_rules.map((r) => sectionKey(r.section)));
  const loose = qs.filter((q) => !ruled.has(sectionKey(q.section))).length;
  if (loose && mentionsChoice(text)) {
    return `Please check: ${loose} question${loose === 1 ? " is" : "s are"} in no "answer any" section, so ${loose === 1 ? "it counts" : "they count"} in full on top of the sections. If ${loose === 1 ? "it belongs" : "they belong"} to a section, give ${loose === 1 ? "it" : "them"} that Section in the exam builder.`;
  }
  return null;
}
