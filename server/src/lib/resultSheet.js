// Result Sheet PDF — the visible "stamped on the result before it moves
// to the right person" document (see varsitor-pending-corrections.md
// "D. Departmental Seal (HOD) / Faculty Seal (Dean)", 2026-09-29). One
// per course: the full CA%/Main%/Combined%/Grade roster, generated on
// demand — same approach as lib/transcript.js (nothing pre-rendered or
// stored, so it always reflects the course's current scores) — carrying
// whichever seal(s) were snapshotted onto the course at HOD/Dean
// approval time (courses.hod_seal_key/dean_seal_key, alongside
// hod_decided_by/at and dean_decided_by/at so each seal can be
// correctly labelled "Approved by <name>, <date>" even after the course
// has since moved past that stage).
//
// Available once HOD has approved — see resultSheetAvailable() below,
// used by the download routes in routes/hod.js, routes/dean.js and
// routes/signatory.js so a course still with the coordinator, or
// currently bounced back to hod_returned, has nothing to generate yet.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pool } from "../db/pool.js";
import { courseGradesSummary } from "../routes/grading.js";
import { getGradeBands, scoreToGrade } from "./grading.js";
import { institutionAssets } from "./storage.js";

// A course still with the coordinator, or currently kicked back to
// hod_returned for correction, has no settled HOD approval to stamp —
// same "hasn't cleared HOD yet" set the raw-score-editable routes use,
// inverted.
export function resultSheetAvailable(course) {
  return !["draft", "submitted_to_hod", "hod_returned"].includes(course.result_status);
}

async function embedScaledImage(doc, buffer, maxWidth, maxHeight) {
  if (!buffer) return null;
  let image;
  try {
    image = await doc.embedPng(buffer);
  } catch {
    image = await doc.embedJpg(buffer);
  }
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
  return { image, width: image.width * scale, height: image.height * scale };
}

// Gathers everything the PDF needs for one course. Institution-scoped
// (courseId must belong to institutionId) so a caller can't reach across
// institutions with this. Returns null if the course doesn't exist (or
// belongs to a different institution) or hasn't cleared HOD yet — the
// caller decides what error to show for each case.
export async function loadResultSheetContext(courseId, institutionId) {
  const courseRes = await pool.query(
    `SELECT c.*, d.name AS department_name, f.name AS faculty_name,
            s.name AS session_name, ex.full_name AS coordinator_name,
            i.name AS institution_name, i.letterhead_key,
            hod.full_name AS hod_name, dean.full_name AS dean_name
     FROM courses c
     JOIN departments d ON d.id = c.department_id
     JOIN faculties f ON f.id = d.faculty_id
     JOIN institutions i ON i.id = c.institution_id
     LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
     JOIN staff ex ON ex.id = c.coordinator_id
     LEFT JOIN staff hod ON hod.id = c.hod_decided_by
     LEFT JOIN staff dean ON dean.id = c.dean_decided_by
     WHERE c.id = $1 AND c.institution_id = $2`,
    [courseId, institutionId]
  );
  const course = courseRes.rows[0];
  if (!course) return null;
  if (!resultSheetAvailable(course)) return { course, notYetApproved: true };

  const rawRows = await courseGradesSummary(course);
  const bands = await getGradeBands(institutionId);
  const rows = rawRows.map((r) => {
    const grade = scoreToGrade(bands, r.combined);
    return { ...r, letterGrade: grade ? grade.letterGrade : "—" };
  });

  const [letterheadBuffer, hodSealBuffer, deanSealBuffer] = await Promise.all([
    course.letterhead_key ? institutionAssets.downloadObject(course.letterhead_key).catch(() => null) : null,
    course.hod_seal_key ? institutionAssets.downloadObject(course.hod_seal_key).catch(() => null) : null,
    course.dean_seal_key ? institutionAssets.downloadObject(course.dean_seal_key).catch(() => null) : null,
  ]);

  return { course, rows, letterheadBuffer, hodSealBuffer, deanSealBuffer };
}

export async function generateResultSheetPdf({ course, rows, letterheadBuffer, hodSealBuffer, deanSealBuffer }) {
  const doc = await PDFDocument.create();
  const pageWidth = 595.28;
  const pageHeight = 841.89; // A4
  const left = 50;
  const right = pageWidth - 50;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const letterhead = await embedScaledImage(doc, letterheadBuffer, pageWidth - 2 * left, 70);
  const hodSeal = await embedScaledImage(doc, hodSealBuffer, 80, 80);
  const deanSeal = await embedScaledImage(doc, deanSealBuffer, 80, 80);

  let page = doc.addPage([pageWidth, pageHeight]);
  let y = 800;

  function newPageIfNeeded(minSpace) {
    if (y < minSpace) {
      page = doc.addPage([pageWidth, pageHeight]);
      y = 800;
    }
  }

  function draw(text, { size = 11, useFont = font, color = rgb(0, 0, 0), x = left, gap = 16 } = {}) {
    page.drawText(text, { x, y, size, font: useFont, color });
    y -= gap;
  }

  const formatDate = (d) =>
    d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : "—";

  // ---- Header ----
  if (letterhead) {
    page.drawImage(letterhead.image, { x: (pageWidth - letterhead.width) / 2, y: y - letterhead.height + 16, width: letterhead.width, height: letterhead.height });
    y -= letterhead.height + 12;
  } else {
    draw(course.institution_name.toUpperCase(), { size: 16, useFont: bold, gap: 22 });
  }
  draw("COURSE RESULT SHEET", { size: 13, useFont: bold, gap: 24 });

  draw(`${course.code} — ${course.title}`, { size: 12, useFont: bold, gap: 16 });
  draw(`${course.department_name} · ${course.faculty_name}`, { gap: 14 });
  draw(`${course.session_name || "Session not set"} — Level ${course.level ?? "—"}, ${course.term || "—"} term`, { gap: 14 });
  draw(`Course coordinator: ${course.coordinator_name}`, { gap: 14 });
  draw(`Generated: ${formatDate(new Date())}`, { size: 9, color: rgb(0.4, 0.4, 0.4), gap: 24 });

  // ---- Roster table ----
  newPageIfNeeded(140);
  const cols = { matric: left, name: left + 90, ca: left + 260, main: left + 330, combined: left + 400, grade: left + 470 };
  function tableHeader() {
    page.drawText("Matric No.", { x: cols.matric, y, size: 9, font: bold });
    page.drawText("Name", { x: cols.name, y, size: 9, font: bold });
    page.drawText("CA %", { x: cols.ca, y, size: 9, font: bold });
    page.drawText("Main %", { x: cols.main, y, size: 9, font: bold });
    page.drawText("Combined", { x: cols.combined, y, size: 9, font: bold });
    page.drawText("Grade", { x: cols.grade, y, size: 9, font: bold });
    y -= 12;
    page.drawLine({ start: { x: left, y: y + 4 }, end: { x: right, y: y + 4 }, thickness: 0.5, color: rgb(0.6, 0.6, 0.6) });
    y -= 8;
  }
  tableHeader();
  for (const r of rows) {
    newPageIfNeeded(140); // keep the bottom margin clear for the per-page seal stamps below
    if (y > 780) tableHeader(); // just landed on a fresh page from newPageIfNeeded
    const name = r.fullName.length > 26 ? r.fullName.slice(0, 23) + "…" : r.fullName;
    page.drawText(r.matricNumber, { x: cols.matric, y, size: 9.5, font });
    page.drawText(name, { x: cols.name, y, size: 9.5, font });
    page.drawText(r.caPercent.toFixed(1), { x: cols.ca, y, size: 9.5, font });
    page.drawText(r.mainPercent.toFixed(1), { x: cols.main, y, size: 9.5, font });
    page.drawText(r.combined.toFixed(1), { x: cols.combined, y, size: 9.5, font, color: rgb(0.1, 0.1, 0.1) });
    page.drawText(r.letterGrade, { x: cols.grade, y, size: 9.5, font: bold });
    y -= 15;
  }

  // ---- Approval record (names/dates, once, at the end) ----
  newPageIfNeeded(150); // same bottom-margin reasoning as the roster loop above
  y -= 10;
  page.drawLine({ start: { x: left, y: y + 8 }, end: { x: right, y: y + 8 }, thickness: 0.75, color: rgb(0.3, 0.3, 0.3) });
  y -= 16;
  draw("APPROVALS", { size: 12, useFont: bold, gap: 20 });
  draw(`Head of Department: ${course.hod_name || "Not yet decided"} — ${formatDate(course.hod_decided_at)}`, { size: 10, gap: 15 });
  draw(`Dean of Faculty: ${course.dean_name || "Not yet decided"} — ${formatDate(course.dean_decided_at)}`, { size: 10, gap: 15 });

  // ---- Seals, stamped on EVERY page (not just the last) — a roster of
  // many students can run to several physical sheets, per Uchay's
  // 2026-09-29 correction ("a course can span over sheets if there are
  // many students"), and each sheet needs to carry the stamp, not only
  // the final one. Bottom corners, side by side, at near-full opacity —
  // a real seal, not a faint watermark (that's the institution-level
  // transcript stamp's job, a separate and deliberately faint pattern).
  const stampY = 40;
  for (const p of doc.getPages()) {
    if (hodSeal) {
      p.drawImage(hodSeal.image, { x: left, y: stampY, width: hodSeal.width, height: hodSeal.height, opacity: 0.9 });
      p.drawText("HOD seal", { x: left, y: stampY - 10, size: 7, font, color: rgb(0.45, 0.45, 0.45) });
    }
    if (deanSeal) {
      const x = right - deanSeal.width;
      p.drawImage(deanSeal.image, { x, y: stampY, width: deanSeal.width, height: deanSeal.height, opacity: 0.9 });
      p.drawText("Dean seal", { x, y: stampY - 10, size: 7, font, color: rgb(0.45, 0.45, 0.45) });
    }
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}

// ---- Bulk download (2026-09-29, Uchay: "there should be option for
// bulk downloading... for each department, Level/session by
// level/session. for faculty for each department, level by level") ----
// One combined PDF instead of a zip of many small ones — simplest thing
// that actually opens/prints as a single document, and pdf-lib already
// gives us page-copying for free. Each route below resolves its own
// list of eligible course IDs (institution/faculty/department-scoped,
// resultSheetAvailable() only) sorted department → level → code (so a
// faculty-wide bundle reads "for each department, level by level" the
// way it was asked for), then hands them to this.
export async function generateBulkResultSheetPdf(courseIds, institutionId) {
  const merged = await PDFDocument.create();
  for (const courseId of courseIds) {
    const context = await loadResultSheetContext(courseId, institutionId);
    if (!context || context.notYetApproved) continue; // skip silently — a bulk run shouldn't fail over one straggler
    const pdfBytes = await generateResultSheetPdf(context);
    const src = await PDFDocument.load(pdfBytes);
    const copied = await merged.copyPages(src, src.getPageIndices());
    copied.forEach((p) => merged.addPage(p));
  }
  const bytes = await merged.save();
  return Buffer.from(bytes);
}
