// Subject result sheet (PDF) for Professional programmes: one sheet per subject offering and home programme,
// in the same style as the course result sheet (lib/resultSheet.js) but with the subject's approval chain
// and the CAT / main exam / total columns. Generated on demand from the stored result, so it always shows
// what was confirmed, together with the seals snapshotted when the head of department and Dean approved.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { pool } from "../db/pool.js";
import { institutionAssets } from "./storage.js";

const OUTCOME = { pass: "Pass", pass_resit: "Pass (resit)", fail: "Fail", incomplete: "Incomplete" };
const STATUS = {
  pending_home_hod: "With the head of department", pending_dean: "With the Dean", pending_exams_records: "With Exams and Records",
  pending_registrar: "With the Registrar / VC", final_approved: "FINAL",
};

async function embedScaledImage(doc, buffer, maxWidth, maxHeight) {
  if (!buffer) return null;
  let image;
  try { image = await doc.embedPng(buffer); } catch { image = await doc.embedJpg(buffer); }
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height, 1);
  return { image, width: image.width * scale, height: image.height * scale };
}

// Returns null when the result does not exist; { notConfirmed: true } before the owner has confirmed it.
export async function loadSubjectSheetContext(resultId, institutionId) {
  const r = (await pool.query(
    `SELECT r.*, s.code AS subject_code, s.name AS subject_name, sd.name AS subject_department_name,
            a.name AS session_name, o.term, p.name AS programme_name, pd.name AS programme_department_name,
            f.name AS faculty_name, i.name AS institution_name, i.letterhead_key, i.registrar_signature_key
     FROM subject_programme_results r
     JOIN subject_offerings o ON o.id = r.offering_id
     JOIN subjects s ON s.id = o.subject_id
     JOIN departments sd ON sd.id = s.department_id
     JOIN academic_sessions a ON a.id = o.academic_session_id
     JOIN programmes p ON p.id = r.programme_id
     JOIN departments pd ON pd.id = p.department_id
     JOIN faculties f ON f.id = pd.faculty_id
     JOIN institutions i ON i.id = o.institution_id
     WHERE r.id = $1 AND o.institution_id = $2`, [resultId, institutionId])).rows[0];
  if (!r) return null;
  if (["draft", "returned"].includes(r.status)) return { result: r, notConfirmed: true };
  const lines = (await pool.query("SELECT * FROM subject_result_lines WHERE result_id = $1 ORDER BY full_name, matric_number", [r.id])).rows;
  // Who decided at each stage and when (the latest decision per stage wins, so a stage that was sent back and approved again shows the final decision).
  const ev = (await pool.query(
    `SELECT e.stage, e.action, e.created_at, st.full_name FROM subject_result_events e LEFT JOIN staff st ON st.id = e.staff_id
     WHERE e.result_id = $1 AND e.action IN ('confirmed','approved','finalised') ORDER BY e.created_at`, [r.id])).rows;
  const by = {};
  for (const e of ev) by[e.stage] = { name: e.full_name, at: e.created_at };
  const [letterhead, hodSeal, deanSeal, regSig] = await Promise.all([
    r.letterhead_key ? institutionAssets.downloadObject(r.letterhead_key).catch(() => null) : null,
    r.hod_seal_key ? institutionAssets.downloadObject(r.hod_seal_key).catch(() => null) : null,
    r.dean_seal_key ? institutionAssets.downloadObject(r.dean_seal_key).catch(() => null) : null,
    r.status === "final_approved" && r.registrar_signature_key ? institutionAssets.downloadObject(r.registrar_signature_key).catch(() => null) : null,
  ]);
  return { result: r, lines, by, letterheadBuffer: letterhead, hodSealBuffer: hodSeal, deanSealBuffer: deanSeal, signatureBuffer: regSig };
}

export async function generateSubjectSheetPdf(ctx) {
  const { result: r, lines, by } = ctx;
  const doc = await PDFDocument.create();
  const W = 595.28, H = 841.89, left = 50, right = W - 50;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const letterhead = await embedScaledImage(doc, ctx.letterheadBuffer, W - 2 * left, 70);
  const hodSeal = await embedScaledImage(doc, ctx.hodSealBuffer, 80, 80);
  const deanSeal = await embedScaledImage(doc, ctx.deanSealBuffer, 80, 80);
  const sig = await embedScaledImage(doc, ctx.signatureBuffer, 120, 40);
  let page = doc.addPage([W, H]);
  let y = 800;
  const np = (min) => { if (y < min) { page = doc.addPage([W, H]); y = 800; return true; } return false; };
  const draw = (text, { size = 11, f = font, color = rgb(0, 0, 0), x = left, gap = 16 } = {}) => { page.drawText(text, { x, y, size, font: f, color }); y -= gap; };
  const fmtDate = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : "—");
  const pc = (n) => (n === null || n === undefined ? "—" : Number(n).toFixed(1));

  if (letterhead) {
    page.drawImage(letterhead.image, { x: (W - letterhead.width) / 2, y: y - letterhead.height + 16, width: letterhead.width, height: letterhead.height });
    y -= letterhead.height + 12;
  } else draw(r.institution_name.toUpperCase(), { size: 16, f: bold, gap: 22 });
  draw("SUBJECT RESULT SHEET", { size: 13, f: bold, gap: 22 });
  draw(`${r.subject_code} — ${r.subject_name}`, { size: 12, f: bold, gap: 16 });
  draw(`Programme: ${r.programme_name}`, { gap: 14 });
  draw(`${r.programme_department_name} · ${r.faculty_name}`, { gap: 14 });
  draw(`${r.session_name}${r.term ? ` — ${r.term}` : ""} · Subject taught by ${r.subject_department_name}`, { gap: 14 });
  const st = r.policy_snapshot?.settings;
  if (st) draw(`Rules: CAT ${st.catWeight}% / exam ${st.examWeight}% · pass mark ${st.subjectPassMark}%${st.courseFloor !== null && st.courseFloor !== undefined ? ` · each course at least ${st.courseFloor}%` : ""}`, { size: 9.5, gap: 14 });
  const codes = (r.policy_snapshot?.courses || []).map((c) => c.code).join(", ");
  if (codes) draw(`Courses: ${codes}`, { size: 9.5, gap: 14 });
  draw(`Status: ${STATUS[r.status] || r.status} · Generated ${fmtDate(new Date())}`, { size: 9, color: rgb(0.4, 0.4, 0.4), gap: 22 });

  const cols = { matric: left, name: left + 105, cat: left + 265, main: left + 315, total: left + 370, outcome: left + 420 };
  const header = () => {
    for (const [k, t] of [["matric", "Matric No."], ["name", "Name"], ["cat", "CAT %"], ["main", "Exam %"], ["total", "Total %"], ["outcome", "Outcome"]]) page.drawText(t, { x: cols[k], y, size: 9, font: bold });
    y -= 12;
    page.drawLine({ start: { x: left, y: y + 4 }, end: { x: right, y: y + 4 }, thickness: 0.5, color: rgb(0.6, 0.6, 0.6) });
    y -= 8;
  };
  header();
  for (const l of lines) {
    if (np(150)) header();
    const name = l.full_name && l.full_name.length > 24 ? l.full_name.slice(0, 21) + "…" : l.full_name || "";
    const d = l.detail || {};
    page.drawText(l.matric_number, { x: cols.matric, y, size: 9, font });
    page.drawText(name, { x: cols.name, y, size: 9, font });
    page.drawText(pc(l.cat_percent), { x: cols.cat, y, size: 9, font });
    page.drawText(pc(l.main_percent), { x: cols.main, y, size: 9, font });
    page.drawText(pc(l.total_percent), { x: cols.total, y, size: 9, font: bold });
    page.drawText(`${OUTCOME[l.outcome] || l.outcome}${d.distinction ? " *" : ""}`, { x: cols.outcome, y, size: 9, font: bold });
    y -= 13;
    if (d.resitCourses?.length) { page.drawText(`Resit: ${d.resitCourses.join(", ")}`, { x: cols.name, y, size: 7.5, font, color: rgb(0.35, 0.35, 0.35) }); y -= 11; }
    else if (l.outcome === "incomplete" && d.reasons?.length) { page.drawText(String(d.reasons[0]).slice(0, 90), { x: cols.name, y, size: 7.5, font, color: rgb(0.35, 0.35, 0.35) }); y -= 11; }
  }
  np(60); y -= 4;
  draw("* distinction.  Incomplete: a score is missing; it is never counted as zero.", { size: 8, color: rgb(0.4, 0.4, 0.4), gap: 14 });

  np(230); y -= 6;
  page.drawLine({ start: { x: left, y: y + 8 }, end: { x: right, y: y + 8 }, thickness: 0.75, color: rgb(0.3, 0.3, 0.3) });
  y -= 16;
  draw("APPROVALS", { size: 12, f: bold, gap: 20 });
  const row = (label, s) => draw(`${label}: ${s ? `${s.name || "—"} — ${fmtDate(s.at)}` : "Not yet decided"}`, { size: 10, gap: 15 });
  row(`Confirmed by ${r.subject_department_name}`, by.owner);
  row("Head of Department", by.pending_home_hod);
  row("Dean of Faculty", by.pending_dean);
  row("Exams and Records (recorded)", by.pending_exams_records);
  row("Registrar / VC", by.pending_registrar);
  if (sig) { y -= 4; page.drawImage(sig.image, { x: left, y: y - sig.height, width: sig.width, height: sig.height }); y -= sig.height + 6; }

  const stampY = 40;
  for (const p of doc.getPages()) {
    if (hodSeal) { p.drawImage(hodSeal.image, { x: left, y: stampY, width: hodSeal.width, height: hodSeal.height, opacity: 0.9 }); p.drawText("HOD seal", { x: left, y: stampY - 10, size: 7, font, color: rgb(0.45, 0.45, 0.45) }); }
    if (deanSeal) { const x = right - deanSeal.width; p.drawImage(deanSeal.image, { x, y: stampY, width: deanSeal.width, height: deanSeal.height, opacity: 0.9 }); p.drawText("Dean seal", { x, y: stampY - 10, size: 7, font, color: rgb(0.45, 0.45, 0.45) }); }
  }
  return Buffer.from(await doc.save());
}

export async function generateBulkSubjectSheetPdf(resultIds, institutionId) {
  const merged = await PDFDocument.create();
  for (const id of resultIds) {
    const ctx = await loadSubjectSheetContext(id, institutionId);
    if (!ctx || ctx.notConfirmed) continue;
    const src = await PDFDocument.load(await generateSubjectSheetPdf(ctx));
    (await merged.copyPages(src, src.getPageIndices())).forEach((pg) => merged.addPage(pg));
  }
  return Buffer.from(await merged.save());
}
