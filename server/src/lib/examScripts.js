// Full student scripts (MCQ choices, typed essays, handwritten page photos) as
// PDFs built on demand (nothing is stored), plus deleting the answer content
// once it has been downloaded: by hand, or automatically N days after the
// appeal window. Scores, notes and the audit trail are never deleted.
import { pool } from "../db/pool.js";
import { examRosterCourseIds, examRosterSql } from "./subjectExam.js";
import { downloadObject, removeObject } from "./storage.js";
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { ensureChoiceColumns, possibleMarks, earnedMarks, sectionKey, autoSectionsFor } from "./choice.js";

let ready = null;
export function ensureScriptSchema() {
  if (!ready) {
    ready = pool
      .query(`
        ALTER TABLE exams ADD COLUMN IF NOT EXISTS scripts_downloaded_at TIMESTAMPTZ;
        ALTER TABLE exams ADD COLUMN IF NOT EXISTS scripts_deleted_at TIMESTAMPTZ;
        ALTER TABLE exams ADD COLUMN IF NOT EXISTS scripts_purge_days INTEGER;
      `)
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  return ready;
}

// Everything submitted by each student, one entry per student, questions in order.
export async function collectScripts(exam, { sessionId = null, onlyAuthoredBy = null } = {}) {
  await ensureChoiceColumns();
  await autoSectionsFor([exam.id]); // fill empty Section boxes from the question labels first (lib/choice.js)
  exam.section_rules = undefined; // read the rules fresh below (they may have just been filled in)
  const params = [exam.id, await examRosterCourseIds(exam.course_id)];
  let extra = "";
  if (sessionId) {
    params.push(sessionId);
    extra = "AND s.id = $3";
  }
  const rows = await pool.query(
    `SELECT s.id AS session_id, st.matric_number, coalesce(r.full_name, st.full_name) AS full_name,
            q.id AS question_id, q.position, q.type, q.prompt, q.points, q.section, q.created_by AS question_created_by,
            a.id AS answer_id, a.typed_text, a.score,
            so.label AS selected_label, co.label AS correct_label
       FROM exam_sessions s
       JOIN students st ON st.id = s.student_id
       LEFT JOIN ${examRosterSql("$2")} r ON r.matric_number = st.matric_number
       JOIN questions q ON q.exam_id = s.exam_id
       LEFT JOIN answers a ON a.session_id = s.id AND a.question_id = q.id
       LEFT JOIN mcq_options so ON so.id = a.selected_option_id
       LEFT JOIN LATERAL (SELECT label FROM mcq_options WHERE question_id = q.id AND is_correct LIMIT 1) co ON true
      WHERE s.exam_id = $1 AND s.status IN ('submitted','auto_submitted') ${extra}
      ORDER BY st.matric_number, q.position`,
    params
  );
  const answerIds = rows.rows.map((x) => x.answer_id).filter(Boolean);
  const pagesByAnswer = {};
  if (answerIds.length) {
    const pr = await pool.query(
      `SELECT answer_id, page_number, image_path FROM answer_pages WHERE answer_id = ANY($1) AND image_path <> '' ORDER BY page_number`,
      [answerIds]
    );
    for (const p of pr.rows) (pagesByAnswer[p.answer_id] ??= []).push(p);
  }
  const byStudent = new Map();
  for (const x of rows.rows) {
    if (onlyAuthoredBy && x.question_created_by && x.question_created_by !== onlyAuthoredBy) continue;
    if (!byStudent.has(x.session_id)) byStudent.set(x.session_id, { sessionId: x.session_id, matric: x.matric_number, name: x.full_name, questions: [] });
    byStudent.get(x.session_id).questions.push({ ...x, pages: pagesByAnswer[x.answer_id] || [] });
  }
  return [...byStudent.values()];
}

// Standard PDF fonts only cover Latin-1; swap common symbols, then '?' for the rest.
function clean(t) {
  return String(t ?? "")
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    .replace(/[–—]/g, "-")
    .replace(/…/g, "...")
    .replace(/\t/g, "    ")
    .replace(/[^\n\x20-\x7E\xA0-\xFF]/g, "?");
}

export async function buildScriptPdf(exam, student) {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 40, LH = 14;
  let page = pdf.addPage([W, H]);
  let y = H - M;

  const need = (h) => {
    if (y - h < M) {
      page = pdf.addPage([W, H]);
      y = H - M;
    }
  };
  const write = (text, { f = font, size = 10.5, color = rgb(0.1, 0.1, 0.1), indent = 0 } = {}) => {
    const maxW = W - 2 * M - indent;
    for (const para of clean(text).split("\n")) {
      let line = "";
      for (const word of para.split(" ")) {
        const t = line ? `${line} ${word}` : word;
        if (f.widthOfTextAtSize(t, size) > maxW && line) {
          need(LH);
          page.drawText(line, { x: M + indent, y: y - size, size, font: f, color });
          y -= LH;
          line = word;
        } else line = t;
      }
      need(LH);
      page.drawText(line, { x: M + indent, y: y - size, size, font: f, color });
      y -= LH;
    }
  };

  let total = 0, max = 0;
  // "Answer any N" sections: only the best N answers of a section count, and the exam is
  // out of the marks of those N (same rule as the grades summary, see lib/choice.js).
  let rules = exam.section_rules;
  if (rules === undefined) {
    rules = (await pool.query("SELECT section_rules FROM exams WHERE id = $1", [exam.id])).rows[0]?.section_rules;
  }
  if (typeof rules === "string") { try { rules = JSON.parse(rules); } catch { rules = null; } }
  rules = Array.isArray(rules) ? rules : [];
  const extraIds = new Set();
  let ruleNote = "";
  if (rules.length) {
    const qs = student.questions.map((q) => ({ id: q.question_id, section: q.section, points: q.points }));
    const ans = student.questions.filter((q) => q.answer_id).map((q) => ({ question_id: q.question_id, score: q.score }));
    total = earnedMarks(qs, rules, ans);
    max = possibleMarks(qs, rules);
    const keyOf = sectionKey;
    const notes = [];
    for (const r of rules) {
      const inSection = student.questions.filter((q) => keyOf(q.section) === keyOf(r.section));
      if (!inSection.length) continue;
      notes.push(`${r.section}: best ${r.answerAny} of ${inSection.length} count`);
      const answered = inSection.filter((q) => q.answer_id);
      // Say which extras were left out only once every answer in the section has a mark.
      if (answered.length > Number(r.answerAny) && answered.every((q) => q.score !== null && q.score !== undefined)) {
        const ranked = [...answered].sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0) || a.position - b.position);
        for (const q of ranked.slice(Number(r.answerAny))) extraIds.add(q.question_id);
      }
    }
    ruleNote = notes.join("   |   ");
  } else {
    for (const q of student.questions) {
      total += Number(q.score) || 0;
      max += Number(q.points) || 0;
    }
  }
  write(`${exam.code} - ${exam.title}`, { f: bold, size: 14 });
  write(`${student.name || ""}   ${student.matric || ""}`, { f: bold, size: 11 });
  // Out of 100 as well (2026-11-07), when the exam is out of some other number of marks.
  const of100 = max > 0 && Number(max) !== 100 ? `   (${Math.round((total / max) * 1000) / 10} out of 100)` : "";
  write(`Total score: ${total} / ${max}${of100}`, { size: 11 });
  if (ruleNote) write(ruleNote, { size: 9.5, color: rgb(0.35, 0.35, 0.35) });
  y -= 8;

  for (const q of student.questions) {
    need(60);
    write(`Q${q.position}  (${q.type === "mcq" ? "multiple choice" : "essay"}, ${q.points} pt)   Score: ${q.score ?? "not scored"}${extraIds.has(q.question_id) ? "   [extra answer - not counted]" : ""}`, { f: bold });
    write(q.prompt, { indent: 12, color: rgb(0.25, 0.25, 0.25) });
    if (q.type === "mcq") {
      write(`Chosen: ${q.selected_label ?? "(no answer)"}`, { indent: 12 });
      write(`Correct: ${q.correct_label ?? "-"}`, { indent: 12 });
    } else {
      write(q.typed_text ? q.typed_text : "(no typed answer)", { indent: 12 });
      if (q.pages.length) write(`Handwritten: ${q.pages.length} page${q.pages.length === 1 ? "" : "s"} follow at the end.`, { indent: 12, color: rgb(0.35, 0.35, 0.35) });
    }
    y -= 8;
  }

  for (const q of student.questions) {
    for (const p of q.pages) {
      const bytes = new Uint8Array(await downloadObject(p.image_path)); // plain copy: pdf-lib misreads pooled Buffers
      const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
      const img = isPng ? await pdf.embedPng(bytes) : await pdf.embedJpg(bytes);
      const scale = (W - 2 * M) / img.width;
      const h = img.height * scale;
      const pg = pdf.addPage([W, h + 70]);
      pg.drawText(clean(`${exam.code} - ${student.name || ""} - ${student.matric || ""} - Q${q.position}, page ${p.page_number}`).slice(0, 110), { x: M, y: h + 48, size: 9, font, color: rgb(0.25, 0.25, 0.25) });
      pg.drawImage(img, { x: M, y: 20, width: W - 2 * M, height: h });
    }
  }
  return Buffer.from(await pdf.save());
}

// Removes the answer CONTENT for every student of the exam: typed text, MCQ
// choices and handwritten photos. Scores, graders, staff notes and the audit
// trail stay. Returns how many photo files were removed.
export async function deleteExamScripts(examId) {
  await ensureScriptSchema();
  const pages = await pool.query(
    `SELECT ap.id, ap.image_path FROM answer_pages ap
       JOIN answers a ON a.id = ap.answer_id
       JOIN exam_sessions s ON s.id = a.session_id
      WHERE s.exam_id = $1 AND ap.image_path <> ''`,
    [examId]
  );
  for (const p of pages.rows) {
    await removeObject(p.image_path);
    await pool.query("UPDATE answer_pages SET image_path = '' WHERE id = $1", [p.id]);
  }
  await pool.query(
    `UPDATE answers SET typed_text = NULL, selected_option_id = NULL, word_count = 0
      WHERE session_id IN (SELECT id FROM exam_sessions WHERE exam_id = $1)`,
    [examId]
  );
  await pool.query("UPDATE exams SET scripts_deleted_at = now() WHERE id = $1", [examId]);
  return pages.rowCount;
}
