// Manuscript checker (2026-11-23): the author-guide summary, the manuscript report and the pre-submission certificate.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import qrcode from "../thesis/qrcode.mjs";
import { Writer, safe } from "../thesis/pdf.js";
import { isClarivate } from "./requirements.js";

const A4 = [595.28, 841.89];
const GREY = rgb(0.42, 0.42, 0.42);
const INK = rgb(0.12, 0.12, 0.12);
const TONE = { must: rgb(0.64, 0.18, 0.18), format: rgb(0.52, 0.31, 0.04), advice: rgb(0.3, 0.3, 0.3) };
const date = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const STYLE = { Vancouver: "Vancouver (numbered)", AMA: "AMA (numbered)", APA7: "APA 7th edition", Harvard: "Harvard", Other: "The journal's own style", Unknown: "Not stated" };
const yn = (v) => (v === true ? "required" : v === false ? "not required" : "not stated");

// 2-3 page summary of what matters while drafting, made from the saved requirements.
export async function guidePdf(journal) {
  const r = journal.requirements;
  const doc = await PDFDocument.create();
  doc.setTitle(`${journal.name} – author guide summary`);
  const w = await new Writer().init(doc);
  await w.header({
    institution: "Varsitor · Author guide summary",
    department: [journal.publisher, journal.issn && `ISSN ${journal.issn}`].filter(Boolean).join(" · "),
    title: journal.name,
    sub: `Summarised from the journal's guidelines${r.sourceUrl ? ` (${r.sourceUrl})` : ""}, read ${date(journal.read_at || new Date())}. A summary by Varsitor, not by the journal: check the journal's page before submitting.`,
  });
  if (r.scope) {
    w.heading("Aims and scope", 12);
    w.text(r.scope, { size: 10 });
  }
  w.heading("Article types and limits", 12);
  for (const a of r.articleTypes) {
    w.text(a.name, { font: w.bold, size: 10.5, gap: 1 });
    const bits = [
      a.titleMaxWords && `title up to ${a.titleMaxWords} words`,
      a.abstractMaxWords && `abstract up to ${a.abstractMaxWords} words${a.abstractStructured ? ` (structured: ${a.abstractHeadings.join(", ") || "headings"})` : a.abstractStructured === false ? " (unstructured)" : ""}`,
      (a.keywordsMin || a.keywordsMax) && `${a.keywordsMin || 1}–${a.keywordsMax || "?"} keywords`,
      a.mainTextMaxWords && `main text up to ${a.mainTextMaxWords.toLocaleString("en")} words`,
      a.maxTables != null && `up to ${a.maxTables} tables`,
      a.maxFigures != null && `up to ${a.maxFigures} figures`,
      a.maxReferences && `up to ${a.maxReferences} references`,
    ].filter(Boolean);
    w.text(bits.length ? bits.join(" · ") : "No limits stated.", { size: 9.5, color: GREY, indent: 10 });
  }
  if (r.titlePage.items.length || r.titlePage.runningTitle || r.titlePage.orcid) {
    w.heading("Title page", 12);
    for (const t of r.titlePage.items) w.bullet(t);
    if (r.titlePage.runningTitle) w.bullet("Running title");
    if (r.titlePage.orcid) w.bullet("Authors' ORCID iDs");
  }
  if (r.sections.length) {
    w.heading("Main text headings, in order", 12);
    r.sections.forEach((s, k) => w.bullet(s, { mark: `${k + 1}.` }));
  }
  if (r.reportingGuidelines.length) w.text(`Reporting guidelines: ${r.reportingGuidelines.join(", ")} (follow it and include the checklist).`, { size: 10 });
  if (r.declarations.length) {
    w.heading("Declarations (with the journal's headings)", 12);
    for (const d of r.declarations) w.bullet(d);
  }
  if (r.aiPolicy) {
    w.heading("Use of AI", 12);
    w.text(r.aiPolicy, { size: 10 });
  }
  w.heading("References", 12);
  w.bullet(`Style: ${STYLE[r.referenceStyle] || r.referenceStyle}`);
  if (r.citationExample) w.bullet(`In the text: ${r.citationExample}`);
  if (r.referenceExample) w.box(r.referenceExample);
  w.heading("Layout and files", 12);
  w.bullet(`Line spacing: ${r.layout.lineSpacing ? (r.layout.lineSpacing === 2 ? "double" : r.layout.lineSpacing) : "not stated"} · line numbers: ${yn(r.layout.lineNumbers)} · page numbers: ${yn(r.layout.pageNumbers)}`);
  if (r.layout.font || r.layout.fontSize) w.bullet(`Font: ${[r.layout.font, r.layout.fontSize && `${r.layout.fontSize} pt`].filter(Boolean).join(", ")}`);
  w.bullet(`Tables and figures: ${r.tablesFigures.placement === "unknown" ? "placement not stated" : r.tablesFigures.placement}${r.tablesFigures.notes ? `. ${r.tablesFigures.notes}` : ""}`);
  if (r.fileFormat) w.bullet(`File: ${r.fileFormat}`);
  const facts = [
    isClarivate(r.impactFactor) && `Impact factor ${r.impactFactor.value}${r.impactFactor.year ? ` (${r.impactFactor.year})` : ""}, as stated by the journal`,
    r.acceptanceRate && `acceptance rate ${r.acceptanceRate}% (stated by the journal)`,
    r.decisionTime,
    r.apc.amount != null ? `article processing charge ${r.apc.currency || ""} ${r.apc.amount}${r.apc.notes ? ` (${r.apc.notes})` : ""}` : r.apc.notes,
  ].filter(Boolean);
  if (facts.length) {
    w.heading("Publishing facts", 12);
    for (const f of facts) w.bullet(f);
  }
  if (r.draftingTips.length) {
    w.heading("While drafting", 12);
    for (const t of r.draftingTips) w.bullet(t);
  }
  if (r.checklist.length) {
    w.heading("Before you submit", 12);
    for (const t of r.checklist) w.bullet(t, { mark: "[ ]" });
  }
  w.footer(`${journal.name} · author guide summary by Varsitor (not the journal) · read ${date(journal.read_at || new Date())}`);
  return Buffer.from(await doc.save());
}

const LEVEL = { must: "Must fix", format: "Auto-fix", advice: "Advice" };
export async function manuscriptReportPdf({ report, journal, owner, fileName }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Manuscript check: ${fileName}`);
  const w = await new Writer().init(doc);
  await w.header({ institution: "Varsitor · Manuscript check", department: `${journal.name} · ${report.articleType}`, title: report.stats.title || fileName, sub: `${owner} · ${fileName} · checked ${date(report.checkedAt)}` });
  w.text(`Ready for submission: ${report.score}%`, { size: 15, font: w.bold, gap: 2 });
  w.text(`${report.counts.must} must fix · ${report.counts.format} auto-fixable · ${report.counts.advice} advice · abstract ${report.stats.abstractWords} words · main text about ${report.stats.mainWords.toLocaleString("en")} words · ${report.stats.tables} tables · ${report.stats.figures} figures · ${report.stats.references} references`, { size: 9.5, color: GREY, gap: 6 });
  for (const g of report.groups) {
    w.heading(g.label, 12);
    for (const it of g.items) {
      w.need(30);
      w.page.drawText(safe(LEVEL[it.level]), { x: 56, y: w.y - 10, size: 8, font: w.bold, color: TONE[it.level] });
      w.text(it.title, { font: w.bold, size: 10, indent: 54, gap: 0 });
      if (it.detail) w.text(it.detail, { size: 9.5, indent: 54, gap: 0 });
      w.text(it.where.map((x) => x.label + (x.page ? `, about page ${x.page}` : "")).join("; "), { size: 8.5, color: GREY, indent: 54, gap: 6 });
    }
    if (g.passed.length) w.text("Passed: " + g.passed.join(" · "), { size: 8.5, color: GREY, gap: 4 });
  }
  w.footer(`Varsitor manuscript check · ${journal.name} · ${fileName}`);
  return Buffer.from(await doc.save());
}

// One page: the manuscript matched the journal's requirements as read on a date. Not from the journal.
export async function manuscriptCertificatePdf({ journal, title, owner, articleType, score, hash, code, verifyUrl, issuedAt, readAt }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Pre-submission check ${code}`);
  const page = doc.addPage(A4);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifB = await doc.embedFont(StandardFonts.TimesRomanBold);
  const W = A4[0], H = A4[1];
  page.drawRectangle({ x: 28, y: 28, width: W - 56, height: H - 56, borderColor: rgb(0.24, 0.42, 0.62), borderWidth: 1.2 });
  const center = (t, y, f, size, color = INK) => {
    const lines = [];
    let line = "";
    for (const word of safe(t).split(/\s+/)) {
      const x = line ? line + " " + word : word;
      if (f.widthOfTextAtSize(x, size) > W - 150 && line) (lines.push(line), (line = word));
      else line = x;
    }
    lines.push(line);
    for (const l of lines) {
      page.drawText(l, { x: (W - f.widthOfTextAtSize(l, size)) / 2, y, size, font: f, color });
      y -= size * 1.35;
    }
    return y;
  };
  let y = H - 100;
  y = center("Varsitor", y, bold, 13);
  y -= 30;
  y = center("Pre-submission check certificate", y, serifB, 24);
  y -= 16;
  y = center("This certifies that the manuscript", y, serif, 13, GREY);
  y -= 6;
  y = center(title ? `"${title}"` : "(title not detected)", y, serifB, 15);
  y -= 4;
  y = center(`by ${owner}`, y, serif, 13, GREY);
  y -= 6;
  y = center(`met the author guidelines of ${journal.name} (${articleType}) as read on ${date(readAt)}.`, y, serif, 13, GREY);
  y -= 24;
  const rows = [
    ["Journal", `${journal.name}${journal.issn ? `, ISSN ${journal.issn}` : ""}`],
    ["Check", `${score}%, nothing left to must-fix`],
    ["File fingerprint", `${hash.slice(0, 16)}…${hash.slice(-8)}`],
    ["Certificate code", code],
    ["Issued", date(issuedAt)],
  ];
  for (const [k, v] of rows) {
    page.drawText(safe(k), { x: 110, y, size: 10, font, color: GREY });
    page.drawText(safe(v), { x: 250, y, size: 10, font: k === "Certificate code" ? bold : font, color: INK });
    y -= 20;
  }
  const qr = qrcode(0, "M");
  qr.addData(verifyUrl);
  qr.make();
  const n = qr.getModuleCount(), size = 96, cell = size / n, qx = 110, qy = y - 30 - size;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) page.drawRectangle({ x: qx + c * cell, y: qy + (n - 1 - r) * cell, width: cell + 0.2, height: cell + 0.2, color: INK });
  let ty = qy + size - 14;
  for (const t of ["Check this certificate:", "scan the code, or open", verifyUrl.replace(/\/[^/]*$/, ""), `and enter ${code}.`]) {
    page.drawText(safe(t), { x: qx + size + 16, y: ty, size: 10, font: /^(and|http)/.test(t) ? bold : font, color: INK });
    ty -= 15;
  }
  page.drawText(safe("Issued by Varsitor, not by the journal. It confirms format and completeness against the guidelines as read on that date, not acceptance or quality."), { x: 50, y: 52, size: 8, font, color: GREY });
  return Buffer.from(await doc.save());
}
