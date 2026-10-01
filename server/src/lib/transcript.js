// Official transcript PDF generation (see DECISIONS.md "Transcript:
// eligibility-gated request + sign-off"). Same pdf-lib approach as
// lib/offerLetter.js (letterhead across the top, signature image above
// a typed name, graceful fallback to plain text when an asset hasn't
// been uploaded yet) plus one addition: the institution's "stamp" asset
// (see routes/institutionAdmin.js's ASSET_SLOTS) is drawn semi-
// transparently across every page as a watermark, per the user's
// original spec for this feature.
//
// Deliberately shows ONLY letterGrade/gradePoint/creditUnits per course
// — never the CA%/exam%/combined% breakdown. That raw-score detail
// stays on the student portal's ongoing "Semester Results" view; the
// official transcript is the permanent record and, per the user's
// explicit decision, doesn't carry component scores — same convention
// most real transcripts follow.

import { PDFDocument, StandardFonts, rgb } from "pdf-lib";

// Derives a course's level (100/200/300/400/…) from its own code rather
// than trusting one level label for the whole semester — a semester can
// legitimately mix levels (a carryover course sitting alongside the
// student's current-level courses), and printing one wrong level for
// everything would be worse than printing none, which is what the
// transcript did before this fix (2026-09-29, from Uchay's review of a
// live sample — "it does not have the student's department" plus this).
function levelFromCourseCode(code) {
  const match = String(code || "").match(/(\d{3,})/);
  if (!match) return null;
  return `${match[1][0]}00`;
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

export async function generateTranscriptPdf({
  institutionName,
  studentName,
  matricNumber,
  departmentName, // 2026-09-29 fix — was missing entirely; null renders as "Not on record"
  facultyName,
  programmeName, // 2026-09-29 addition — the degree title (e.g. "B.Sc. Mathematics"); students.programme_id is manual-only (see its schema.sql comment), so this is commonly null until staff set it

  referenceCode, // 2026-09-29 addition — a printed identifier the Registrar/verification desk can check a request against (see routes/academicVerification.js); derived from the transcript_requests row id, not generated fresh per download
  semesterGpas, // from lib/grading.js's computeSemesterGpas — only .letterGrade/.gradePoint/.creditUnits read per course, everything else (caPercent/mainPercent/combined) is deliberately ignored here
  cgpa,
  totalCreditUnits,
  classification,
  registrarName,
  signedAt,
  letterheadBuffer,
  signatureBuffer,
  stampBuffer,
}) {
  const doc = await PDFDocument.create();
  const pageWidth = 595.28;
  const pageHeight = 841.89; // A4
  const left = 55;
  const right = pageWidth - 55;
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const letterhead = await embedScaledImage(doc, letterheadBuffer, pageWidth - 2 * left, 80);
  const signature = await embedScaledImage(doc, signatureBuffer, 150, 46);
  const stamp = await embedScaledImage(doc, stampBuffer, 260, 260);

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

  // ---- Header (letterhead or fallback, every first page only) ----
  if (letterhead) {
    page.drawImage(letterhead.image, { x: (pageWidth - letterhead.width) / 2, y: y - letterhead.height + 20, width: letterhead.width, height: letterhead.height });
    y -= letterhead.height + 14;
  } else {
    draw(institutionName.toUpperCase(), { size: 16, useFont: bold, gap: 22 });
  }
  draw("OFFICIAL ACADEMIC TRANSCRIPT", { size: 13, useFont: bold, gap: 24 });

  draw(`Name: ${studentName}`, { gap: 16 });
  draw(`Matric Number: ${matricNumber}`, { gap: 16 });
  draw(`Programme: ${programmeName || "Not on record"}`, { gap: 16 });
  draw(`Department: ${departmentName || "Not on record"}`, { gap: 16 });
  draw(`Faculty: ${facultyName || "Not on record"}`, { gap: 16 });
  draw(`Issued: ${new Date().toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}`, { gap: 16 });
  if (referenceCode) {
    draw(`Transcript Ref: ${referenceCode}`, { size: 9, color: rgb(0.4, 0.4, 0.4), gap: 26 });
  } else {
    y -= 10;
  }

  // ---- Semester-by-semester tables ----
  for (const sem of semesterGpas) {
    newPageIfNeeded(140);
    draw(`${sem.sessionName} — ${sem.term}`, { size: 12, useFont: bold, gap: 18 });

    draw("Course", { size: 9, useFont: bold, x: left, gap: 0 });
    page.drawText("Level", { x: left + 260, y: y + 16, size: 9, font: bold });
    page.drawText("Grade", { x: left + 320, y: y + 16, size: 9, font: bold });
    page.drawText("Point", { x: left + 380, y: y + 16, size: 9, font: bold });
    page.drawText("Units", { x: left + 440, y: y + 16, size: 9, font: bold });
    y -= 14;
    page.drawLine({ start: { x: left, y: y + 4 }, end: { x: right, y: y + 4 }, thickness: 0.5, color: rgb(0.6, 0.6, 0.6) });
    y -= 8;

    for (const c of sem.courses) {
      newPageIfNeeded(60);
      const title = `${c.code} — ${c.title}`;
      page.drawText(title.length > 38 ? title.slice(0, 35) + "…" : title, { x: left, y, size: 9.5, font });
      page.drawText(levelFromCourseCode(c.code) || "—", { x: left + 260, y, size: 9.5, font });
      page.drawText(c.letterGrade, { x: left + 320, y, size: 9.5, font });
      page.drawText(String(c.gradePoint), { x: left + 380, y, size: 9.5, font });
      page.drawText(String(c.creditUnits), { x: left + 440, y, size: 9.5, font });
      y -= 15;
    }
    y -= 6;
    draw(`Semester GPA: ${sem.gpa === null ? "—" : sem.gpa.toFixed(2)} (${sem.totalCreditUnits} credit units)`, { size: 10, useFont: bold, gap: 22 });
  }

  // ---- Cumulative summary ----
  newPageIfNeeded(160);
  page.drawLine({ start: { x: left, y: y + 8 }, end: { x: right, y: y + 8 }, thickness: 0.75, color: rgb(0.3, 0.3, 0.3) });
  y -= 10;
  draw("CUMULATIVE RECORD", { size: 12, useFont: bold, gap: 20 });
  draw(`Total credit units: ${totalCreditUnits}`, { gap: 16 });
  draw(`CGPA: ${cgpa === null ? "—" : cgpa.toFixed(2)}`, { size: 13, useFont: bold, gap: 18 });
  draw(`Classification: ${classification || "Not yet classified"}`, { gap: 30 });

  // ---- Sign-off ----
  newPageIfNeeded(120);
  draw("Certified correct,", { gap: 12 });
  if (signature) {
    page.drawImage(signature.image, { x: left, y: y - signature.height + 6, width: signature.width, height: signature.height });
    y -= signature.height + 4;
  } else {
    y -= 28;
  }
  draw(registrarName || "The Registrar", { useFont: bold, gap: 14 });
  draw("Registrar / VC", { size: 10, gap: 14 });
  draw(`Signed: ${new Date(signedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" })}`, { size: 9, color: rgb(0.4, 0.4, 0.4) });

  // ---- Stamp watermark on every page (see module comment) ----
  if (stamp) {
    for (const p of doc.getPages()) {
      p.drawImage(stamp.image, {
        x: (pageWidth - stamp.width) / 2,
        y: (pageHeight - stamp.height) / 2,
        width: stamp.width,
        height: stamp.height,
        opacity: 0.12,
      });
    }
  }

  const bytes = await doc.save();
  return Buffer.from(bytes);
}
