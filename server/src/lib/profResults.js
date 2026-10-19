// Results engine for professional programmes. Pure calculation lives in computeLines(); the loaders gather
// what it needs. A missing score is "Incomplete", never zero.
//
// Per student, per course in the subject:
//   CAT %      = the course's own CAT parts, each scaled out of its maximum and weighted
//   Exam %     = the subject's shared main exam parts, same way
//   Course     = CAT weight x CAT % + exam weight x exam %          (weights from the programme, or the subject override)
// Subject total = credit-weighted mean of the course totals.
// Pass rules (all from the programme's settings): subject pass mark, optional exam minimum, optional CAT
// minimum, optional part minimums, and the course floor (a course below it must be cleared by resit even
// though the subject is passed).

import { pool } from "../db/pool.js";
import { settingsFromRow, loadOfferingStudents } from "./profProgrammes.js";

const r2 = (n) => (n === null || n === undefined ? null : Math.round(n * 100) / 100);

// parts: [{ id, name, maxScore, weightPercent, minPercent }]; score(partId) -> number | null
export function partsPercent(parts, score) {
  let total = 0;
  const missing = [];
  const below = [];
  for (const p of parts) {
    const v = score(p.id);
    if (v === null || v === undefined) { missing.push(p.name); continue; }
    const pc = (v / p.maxScore) * 100;
    if (p.minPercent !== null && p.minPercent !== undefined && pc < p.minPercent) below.push(p.name);
    total += (pc * p.weightPercent) / 100;
  }
  return { value: missing.length || parts.length === 0 ? null : total, missing, below };
}

// input: { settings, catParts, mainParts, courses:[{id,code,creditUnits}], students:[{matricNumber,fullName}],
//          courseRoster: Map(courseId -> Set(MATRIC)), catScores: Map(`${courseId}|${MATRIC}|${partId}` -> n),
//          mainScores: Map(`${MATRIC}|${partId}` -> n) }
export function computeLines(input) {
  const { settings, catParts, mainParts, courses, students, courseRoster, catScores, mainScores } = input;
  const catW = settings.catWeight;
  const examW = 100 - catW;
  return students.map((st) => {
    const M = String(st.matricNumber).toUpperCase();
    const main = partsPercent(mainParts, (pid) => mainScores.has(`${M}|${pid}`) ? mainScores.get(`${M}|${pid}`) : null);
    const rows = [];
    for (const c of courses) {
      if (!courseRoster.get(c.id)?.has(M)) continue;
      const cat = partsPercent(catParts, (pid) => catScores.has(`${c.id}|${M}|${pid}`) ? catScores.get(`${c.id}|${M}|${pid}`) : null);
      const total = cat.value !== null && main.value !== null ? (catW * cat.value + examW * main.value) / 100 : null;
      rows.push({ courseId: c.id, code: c.code, credit: c.creditUnits || 1, catPercent: r2(cat.value), total: r2(total), catMissing: cat.missing, catBelow: cat.below });
    }
    const credits = rows.reduce((a, x) => a + x.credit, 0);
    const wavg = (get) => (rows.length && rows.every((x) => get(x) !== null) ? r2(rows.reduce((a, x) => a + get(x) * x.credit, 0) / credits) : null);
    const catAvg = wavg((x) => x.catPercent);
    const total = wavg((x) => x.total);
    const reasons = [];
    let outcome;
    if (rows.length === 0 || total === null) {
      outcome = "incomplete";
      if (rows.length === 0) reasons.push("Not on any course of this subject");
      if (main.value === null) reasons.push(`Main exam score missing${main.missing.length ? ` (${main.missing.join(", ")})` : ""}`);
      for (const x of rows) if (x.catPercent === null) reasons.push(`${x.code}: CAT score missing`);
    } else {
      if (total < settings.subjectPassMark) reasons.push(`Subject total ${total}% is below the pass mark ${settings.subjectPassMark}%`);
      if (settings.examMinPercent !== null && main.value < settings.examMinPercent) reasons.push(`Main exam ${r2(main.value)}% is below its minimum ${settings.examMinPercent}%`);
      if (settings.catMinPercent !== null && catAvg < settings.catMinPercent) reasons.push(`CAT ${catAvg}% is below its minimum ${settings.catMinPercent}%`);
      if (main.below.length) reasons.push(`Below the minimum for: ${main.below.join(", ")}`);
      for (const x of rows) if (x.catBelow.length) reasons.push(`${x.code}: below the CAT minimum for ${x.catBelow.join(", ")}`);
      outcome = reasons.length ? "fail" : "pass";
    }
    const resit = outcome === "pass" && settings.courseFloor !== null ? rows.filter((x) => x.total < settings.courseFloor).map((x) => x.code) : [];
    if (resit.length) outcome = "pass_resit";
    return {
      matricNumber: st.matricNumber, fullName: st.fullName, catPercent: catAvg, mainPercent: r2(main.value), totalPercent: total,
      outcome, distinction: (outcome === "pass" || outcome === "pass_resit") && settings.distinctionMark !== null && total >= settings.distinctionMark,
      reasons, resitCourses: resit, courses: rows.map(({ catMissing, catBelow, ...x }) => x),
    };
  });
}

export function effectiveSettings(programmeRow, settingsRow, catWeightOverride) {
  const s = settingsFromRow(programmeRow, settingsRow);
  const catWeight = catWeightOverride === null || catWeightOverride === undefined ? s.catWeight : Number(catWeightOverride);
  return { ...s, catWeight, examWeight: 100 - catWeight };
}

// Everything computeLines needs for one offering and one home programme.
export async function loadComputeInput(offeringId, institutionId, programmeId, settingsOverride) {
  const o = (await pool.query("SELECT * FROM subject_offerings WHERE id = $1 AND institution_id = $2", [offeringId, institutionId])).rows[0];
  if (!o) return null;
  const prog = (await pool.query("SELECT * FROM programmes WHERE id = $1", [programmeId])).rows[0];
  const sRow = (await pool.query("SELECT * FROM programme_assessment_settings WHERE programme_id = $1", [programmeId])).rows[0] || null;
  const settings = settingsOverride || effectiveSettings(prog, sRow, o.cat_weight_override);
  const partRows = (await pool.query("SELECT * FROM subject_exam_parts WHERE offering_id = $1 ORDER BY position, name", [offeringId])).rows;
  const mk = (p) => ({ id: p.id, name: p.name, mode: p.mode, maxScore: Number(p.max_score), weightPercent: Number(p.weight_percent), minPercent: p.min_percent === null ? null : Number(p.min_percent) });
  const catParts = partRows.filter((p) => p.component === "cat").map(mk);
  const mainParts = partRows.filter((p) => p.component === "main").map(mk);
  const courses = (await pool.query(
    `SELECT c.id, c.code, c.title, c.credit_units FROM subject_offering_courses soc JOIN courses c ON c.id = soc.course_id
     WHERE soc.offering_id = $1 ORDER BY c.code`, [offeringId])).rows.map((c) => ({ id: c.id, code: c.code, title: c.title, creditUnits: c.credit_units === null ? null : Number(c.credit_units) }));
  const { students: all } = await loadOfferingStudents(offeringId, institutionId);
  const students = all.filter((s) => s.programmeId === programmeId);
  const courseRoster = new Map();
  if (courses.length) {
    const ro = await pool.query("SELECT course_id, matric_number FROM course_roster WHERE course_id = ANY($1)", [courses.map((c) => c.id)]);
    for (const r of ro.rows) {
      if (!courseRoster.has(r.course_id)) courseRoster.set(r.course_id, new Set());
      courseRoster.get(r.course_id).add(String(r.matric_number).toUpperCase());
    }
  }
  const catScores = new Map();
  const mainScores = new Map();
  const sc = await pool.query("SELECT part_id, course_id, matric_number, score FROM subject_scores WHERE offering_id = $1 AND score IS NOT NULL", [offeringId]);
  for (const r of sc.rows) {
    const M = String(r.matric_number).toUpperCase();
    if (r.course_id) catScores.set(`${r.course_id}|${M}|${r.part_id}`, Number(r.score));
    else mainScores.set(`${M}|${r.part_id}`, Number(r.score));
  }
  return { offering: o, programme: prog, settings, catParts, mainParts, courses, students, courseRoster, catScores, mainScores };
}

export function snapshotOf(input) {
  return {
    takenAt: new Date().toISOString(), settings: input.settings,
    catParts: input.catParts, mainParts: input.mainParts,
    courses: input.courses.map((c) => ({ id: c.id, code: c.code, creditUnits: c.creditUnits })),
  };
}
