// Thesis format checker (2026-11-23): the two PDFs.
//  - rulesPdf:  the department's rules in plain language, made from the rules themselves, so it can never
//               disagree with what the checker enforces.
//  - reportPdf: a student's check report, to keep or show a supervisor.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import qrcode from "./qrcode.mjs";
import { chapterLabelFor, fmtLength, ALIGN_WORD, NUMFMT_WORD, POSITION_WORD, spacingWord } from "./rules.js";

const A4 = [595.28, 841.89];
const M = 56; // page margin, points
const INK = rgb(0.12, 0.12, 0.12);
const GREY = rgb(0.42, 0.42, 0.42);
const LINE = rgb(0.85, 0.85, 0.85);
const TONE = { must: rgb(0.64, 0.18, 0.18), format: rgb(0.52, 0.31, 0.04), advice: rgb(0.3, 0.3, 0.3) };

// Standard PDF fonts only know Western European letters; anything else is swapped for a near equivalent.
const SWAP = { "→": "->", "≥": ">=", "≤": "<=", "✓": "", "✗": "x", " ": " ", "\t": " ", "−": "-", "‐": "-", "‑": "-" };
export function safe(s) {
  return String(s ?? "")
    .replace(/[→≥≤✓✗ \t−‐‑]/g, (c) => SWAP[c])
    .replace(/[^\x20-\x7E -ÿ‘’“”•–—…›‹€™ŠšŽžŒœŸ]/g, "");
}

export class Writer {
  async init(doc) {
    this.doc = doc;
    this.font = await doc.embedFont(StandardFonts.Helvetica);
    this.bold = await doc.embedFont(StandardFonts.HelveticaBold);
    this.italic = await doc.embedFont(StandardFonts.HelveticaOblique);
    this.newPage();
    return this;
  }
  newPage() {
    this.page = this.doc.addPage(A4);
    this.y = A4[1] - M;
  }
  need(h) {
    if (this.y - h < M + 20) this.newPage();
  }
  lines(text, font, size, width) {
    const out = [];
    for (const para of safe(text).split("\n")) {
      let line = "";
      for (const word of para.split(/\s+/)) {
        const t = line ? line + " " + word : word;
        if (font.widthOfTextAtSize(t, size) > width && line) {
          out.push(line);
          line = word;
        } else line = t;
      }
      out.push(line);
    }
    return out;
  }
  text(text, { size = 10, font, color = INK, indent = 0, gap = 3, lead = 1.35 } = {}) {
    const f = font || this.font;
    const ls = this.lines(text, f, size, A4[0] - 2 * M - indent);
    for (const l of ls) {
      this.need(size * lead);
      this.page.drawText(l, { x: M + indent, y: this.y - size, size, font: f, color });
      this.y -= size * lead;
    }
    this.y -= gap;
  }
  bullet(text, opts = {}) {
    const mark = opts.mark || "•";
    const indent = (opts.indent || 0) + (mark.length > 1 ? 18 : 12);
    this.need(14);
    const mw = this.font.widthOfTextAtSize(mark, opts.size || 10);
    this.page.drawText(mark, { x: M + indent - 5 - mw, y: this.y - (opts.size || 10), size: opts.size || 10, font: this.font, color: opts.markColor || GREY });
    this.text(text, { ...opts, indent, gap: opts.gap ?? 2 });
  }
  heading(text, size = 13) {
    this.need(size * 3);
    this.y -= 8;
    this.text(text, { size, font: this.bold, gap: 4 });
  }
  rule() {
    this.need(10);
    this.page.drawLine({ start: { x: M, y: this.y - 2 }, end: { x: A4[0] - M, y: this.y - 2 }, thickness: 0.5, color: LINE });
    this.y -= 10;
  }
  box(text) {
    const ls = this.lines(text, this.italic, 9.5, A4[0] - 2 * M - 20);
    const h = ls.length * 13 + 12;
    this.need(h);
    this.page.drawRectangle({ x: M, y: this.y - h, width: A4[0] - 2 * M, height: h, color: rgb(0.96, 0.96, 0.95) });
    let y = this.y - 16;
    for (const l of ls) {
      this.page.drawText(l, { x: M + 10, y, size: 9.5, font: this.italic, color: INK });
      y -= 13;
    }
    this.y -= h + 6;
  }
  async header({ logo, institution, department, title, sub }) {
    let x = M;
    if (logo) {
      try {
        const img = await (logo[0] === 0x89 ? this.doc.embedPng(logo) : this.doc.embedJpg(logo));
        const s = Math.min(48 / img.height, 48 / img.width);
        this.page.drawImage(img, { x: M, y: this.y - img.height * s, width: img.width * s, height: img.height * s });
        x = M + img.width * s + 12;
      } catch {
        /* a logo that can't be read is left out */
      }
    }
    const top = this.y;
    this.page.drawText(safe(institution || ""), { x, y: top - 13, size: 12, font: this.bold, color: INK });
    if (department) this.page.drawText(safe(department), { x, y: top - 29, size: 10, font: this.font, color: GREY });
    this.y = top - 58;
    this.text(title, { size: 16, font: this.bold, gap: 2 });
    if (sub) this.text(sub, { size: 9.5, color: GREY, gap: 6 });
    this.rule();
  }
  footer(label) {
    const pages = this.doc.getPages();
    pages.forEach((p, k) => {
      const t = safe(`${label}  ·  Page ${k + 1} of ${pages.length}`);
      p.drawText(t, { x: M, y: 30, size: 8, font: this.font, color: GREY });
    });
  }
}

const date = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const cap = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);
const EXAMPLE_REF = {
  APA7: "Okafor, C. G., & Eze, N. A. (2024). Balance training after stroke: A randomised trial. Journal of Physiotherapy, 70(2), 112–119. https://doi.org/10.xxxx/xxxxx",
  Vancouver: "1. Okafor CG, Eze NA. Balance training after stroke: a randomised trial. J Physiother. 2024;70(2):112-9.",
  Harvard: "Okafor, C.G. and Eze, N.A. (2024) 'Balance training after stroke: a randomised trial', Journal of Physiotherapy, 70(2), pp. 112–119.",
};
const STYLE_NAME = { APA7: "APA 7th edition", Vancouver: "Vancouver", Harvard: "Harvard" };

export async function rulesPdf({ rules: r, institution, department, label, version, approvedBy, approvedAt, logo, draft }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`${label} format rules`);
  const w = await new Writer().init(doc);
  const u = r.terms.unit;
  const work = r.terms.work;
  await w.header({
    logo,
    institution,
    department,
    title: `${cap(work)} format rules: ${label}`,
    sub: draft ? `DRAFT (not yet published) · ${date(new Date())}` : `Version ${version} · approved by ${approvedBy || "the department"} · ${date(approvedAt || new Date())}`,
  });
  w.text(`Your ${work} must follow these rules. Before you submit, check your Word file in Varsitor (My account > Tools > Thesis format checker): it finds anything that doesn't follow them and tells you where.`, { size: 10 });

  w.heading("1. Page layout");
  const m = r.page.margins;
  w.bullet(`Paper: ${r.page.size}, portrait.${r.page.allowLandscape ? " Landscape pages are allowed for wide tables and figures." : " No landscape pages."}`);
  w.bullet(`Margins: top ${fmtLength(m.top, u)}, bottom ${fmtLength(m.bottom, u)}, left ${fmtLength(m.left, u)}${m.left > m.right ? " (binding side)" : ""}, right ${fmtLength(m.right, u)}.`);
  const lim = r.page.limit;
  if (lim && (lim.maxPages || lim.minPages))
    w.bullet(`Length: ${lim.minPages && lim.maxPages ? `${lim.minPages}–${lim.maxPages}` : lim.maxPages ? `at most ${lim.maxPages}` : `at least ${lim.minPages}`} pages ${lim.scope === "main" ? `from ${chapterLabelFor(r.terms.chapterLabel, 1)} to the end of the references (front pages and appendices not counted)` : "in the whole document"}.`);
  w.bullet(`Page numbers: at the ${POSITION_WORD(r.page.pageNumbers.position)}. Front pages numbered ${NUMFMT_WORD[r.page.pageNumbers.front]}; from ${chapterLabelFor(r.terms.chapterLabel, 1)} numbered ${NUMFMT_WORD[r.page.pageNumbers.main]}, starting again at 1.`);

  w.heading("2. Text and language");
  const b = r.text.body;
  w.bullet(`Body text: ${b.font}, ${b.size} pt, ${spacingWord(b.spacing)} spacing, ${ALIGN_WORD[b.align]}.`);
  for (const lvl of [1, 2, 3]) {
    const h = r.text.headings[lvl];
    w.bullet(`Level ${lvl} headings${lvl === 1 ? " (chapter titles)" : lvl === 2 ? " (for example 2.1)" : " (for example 2.1.1)"}: ${h.size} pt${h.bold ? ", bold" : ""}${h.caps ? ", CAPITALS" : ""}, ${ALIGN_WORD[h.align]}.`);
  }
  w.bullet(`Text in tables: ${r.text.tables.size === r.text.tables.sizeMax ? r.text.tables.size : `${r.text.tables.size}–${r.text.tables.sizeMax}`} pt.`);
  w.bullet(`Reference list: ${spacingWord(r.text.references.spacing)} spacing${r.text.references.hanging ? ", hanging indent" : ""}.`);
  if (r.terms.spelling !== "any") w.bullet(`Spelling: ${r.terms.spelling === "UK" ? "UK English (organisation, behaviour, analyse)" : "US English (organization, behavior, analyze)"}.`);

  w.heading("3. Front pages, in this order");
  const sections = r.front.sections;
  sections.forEach((s, k) => {
    w.bullet(`${s.title}${s.required ? "" : " (optional)"}${s.key === "title_page" ? ": title, your full name, registration number, the degree statement (\"submitted in partial fulfilment of the requirements for the award of…\"), department, faculty, month and year." : ""}`, { mark: `${k + 1}.` });
    if (s.key === "ai_declaration" && s.wording) w.box(s.wording);
    if (s.key === "abstract") {
      const a = r.abstract;
      w.text(`${a.maxWords ? `At most ${a.maxWords} words.` : ""}${a.structured ? " Structured, with labelled parts: Background, Aim, Methods, Results, Conclusion." : ""}${a.keywords.max ? ` Followed by ${a.keywords.min}–${a.keywords.max} keywords ("Keywords: …").` : ""}`, { size: 9.5, color: GREY, indent: 12 });
    }
  });
  if (r.integrity.ethics.required) {
    w.text(`Ethics: state the ethics committee's name${r.integrity.ethics.numberRequired ? " and the approval (reference) number" : ""} in the methods chapter${r.integrity.ethics.appendixRequired ? ", and include the approval letter as an appendix" : ""}.`, { size: 10 });
  }

  w.heading("4. Chapters");
  w.text(`Each chapter starts on a new page with a label such as "${chapterLabelFor(r.terms.chapterLabel, 1)}" and its title.${r.chapters.numbering === "decimal" ? " Headings are numbered by chapter: 2.1, 2.2, 2.2.1." : ""}`);
  for (const c of r.chapters.list) {
    w.text(`${chapterLabelFor(r.terms.chapterLabel, c.n)}: ${c.title.toUpperCase()}${c.minWords || c.maxWords ? `  (${c.minWords ? `${c.minWords.toLocaleString("en")}` : "up to "}${c.minWords && c.maxWords ? "–" : ""}${c.maxWords ? `${c.maxWords.toLocaleString("en")}` : "+"} words)` : ""}`, { font: w.bold, size: 10, gap: 1 });
    if (c.subsections.length) for (const s of c.subsections) w.bullet(`${s.title}${s.required ? "" : " (if applicable)"}`, { size: 9.5, indent: 8, gap: 0 });
    w.y -= 4;
  }

  w.heading("5. Tables and figures");
  const C = r.captions;
  const ex = (lbl) => `${lbl} ${C.numbering === "chapter" ? "2.1" : "3"}${C.separator === "none" ? "" : C.separator}`;
  w.bullet(`Table captions go ${C.table.position} the table, for example: "${ex(C.table.label)} Characteristics of participants".`);
  w.bullet(`Figure captions go ${C.figure.position} the figure, for example: "${ex(C.figure.label)} Flow of participants".`);
  w.bullet(C.numbering === "chapter" ? "Numbered by chapter: Table 2.1, 2.2 in Chapter 2; Table 3.1 in Chapter 3." : "Numbered 1, 2, 3 through the whole document.");
  if (C.sourceRequired) w.bullet('Give a source line under each, for example "Source: Field survey (2026)".');
  if (C.mentionedInText) w.bullet("Mention every table and figure in the text before it appears.");

  w.heading("6. References");
  w.bullet(`Style: ${STYLE_NAME[r.references.style]}. Example:`);
  w.box(EXAMPLE_REF[r.references.style]);
  if (r.references.style === "Vancouver") w.bullet("Cite with numbers in the order sources are first used: [1], [2] or superscript. Number the list in the same order.");
  else w.bullet("Cite as (Author, Year) or Author (Year). List references in alphabetical order of the first author's surname.");
  if (r.references.crossCheck) w.bullet("Every source cited must be in the list, and every source in the list must be cited.");
  if (r.references.recency) w.bullet(`At least ${r.references.recency.percent}% of references must be from the last ${r.references.recency.years} years.`);

  w.heading("7. Appendices");
  if (r.integrity.ethics.appendixRequired) w.bullet("Ethical approval letter");
  for (const a of r.appendices.required) if (!(r.integrity.ethics.appendixRequired && a.aliases.some((x) => /ethic/.test(x)))) w.bullet(a.title);

  w.heading("8. Similarity");
  const s = r.similarity;
  if (s.turnitinRequired) w.bullet(`Submit a Turnitin similarity report with your ${work}. The overall similarity must be ${s.max}% or less${s.exclude ? ` (excluding ${s.exclude})` : ""}, and the report must be less than ${s.maxAgeDays} days old.`);
  if (s.library.on) w.bullet(`Your ${work} is also compared with earlier theses in this department. Any passage that closely matches an earlier thesis must be quoted and cited.`);
  if (!s.turnitinRequired && !s.library.on) w.bullet("No similarity report is required.");

  w.heading("9. Before you submit");
  for (const t of ["Accept or reject all tracked changes and delete all comments.", "Update the table of contents and the lists of tables and figures.", "Remove highlighting and placeholder text such as \"[insert]\" or \"XXX\".", 'Check that no cross-reference shows "Error! Reference source not found".']) w.bullet(t);

  w.footer(`${institution} · ${label} rules ${draft ? "(draft)" : `v${version}`} · made by Varsitor from the rules the checker uses`);
  return Buffer.from(await doc.save());
}

const LEVEL_WORD = { must: "Must fix", format: "Auto-fix", advice: "Advice" };

export async function reportPdf({ report, institution, department, label, version, student, fileName, logo }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Format check: ${fileName}`);
  const w = await new Writer().init(doc);
  await w.header({ logo, institution, department, title: `${cap(report.work)} format check`, sub: `${student} · ${fileName} · checked ${date(report.checkedAt)} against ${label} rules v${version}` });
  w.text(`Compliance: ${report.score}%`, { size: 15, font: w.bold, gap: 2 });
  w.text(`${report.counts.must} must fix · ${report.counts.format} auto-fixable · ${report.counts.advice} advice · about ${report.stats.pages} pages, ${report.stats.words.toLocaleString("en")} words in the chapters`, { size: 9.5, color: GREY });
  w.text("Page numbers are estimates: Word works out the exact pages on screen.", { size: 8.5, color: GREY, gap: 6 });
  for (const g of report.groups) {
    w.heading(g.label, 12);
    for (const it of g.items) {
      w.need(30);
      const tag = LEVEL_WORD[it.level];
      w.page.drawText(safe(tag), { x: M, y: w.y - 10, size: 8, font: w.bold, color: TONE[it.level] });
      w.text(it.title, { font: w.bold, size: 10, indent: 54, gap: 0 });
      if (it.detail) w.text(it.detail, { size: 9.5, indent: 54, gap: 0 });
      const where = it.where.map((x) => x.label + (x.page ? `, about page ${x.page}` : "")).join("; ") + (it.more ? `; and ${it.more} more` : "");
      w.text(where, { size: 8.5, color: GREY, indent: 54, gap: 6 });
    }
    if (g.passed.length) w.text("Passed: " + g.passed.join(" · "), { size: 8.5, color: GREY, gap: 4 });
  }
  if (report.uncertain?.length) {
    w.heading("Lines treated as headings", 11);
    w.text("These lines don't use Word's heading styles, so Varsitor treated them as headings because they are bold, in capitals or larger. If one isn't a heading, ignore the heading checks for it.", { size: 9, color: GREY });
    for (const u of report.uncertain.slice(0, 25)) w.bullet(`${u.text} (${u.label}${u.page ? `, about page ${u.page}` : ""})`, { size: 9 });
  }
  w.footer(`${institution} · Varsitor thesis format check · ${fileName}`);
  return Buffer.from(await doc.save());
}

// One-page certificate of format compliance, with a QR code that opens the public verification page.
export async function certificatePdf({ institution, department, logo, work, title, student, matric, label, version, score, confirmedBy, confirmedAt, hash, code, verifyUrl, issuedAt }) {
  const doc = await PDFDocument.create();
  doc.setTitle(`Certificate of format compliance ${code}`);
  const page = doc.addPage(A4);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const serif = await doc.embedFont(StandardFonts.TimesRoman);
  const serifB = await doc.embedFont(StandardFonts.TimesRomanBold);
  const W = A4[0], H = A4[1];
  page.drawRectangle({ x: 28, y: 28, width: W - 56, height: H - 56, borderColor: rgb(0.75, 0.62, 0.35), borderWidth: 1.2 });
  page.drawRectangle({ x: 34, y: 34, width: W - 68, height: H - 68, borderColor: rgb(0.85, 0.78, 0.6), borderWidth: 0.5 });
  const center = (t, y, f, size, color = INK) => {
    const lines = [];
    let line = "";
    for (const w of safe(t).split(/\s+/)) {
      const x = line ? line + " " + w : w;
      if (f.widthOfTextAtSize(x, size) > W - 150 && line) (lines.push(line), (line = w));
      else line = x;
    }
    lines.push(line);
    for (const l of lines) {
      page.drawText(l, { x: (W - f.widthOfTextAtSize(l, size)) / 2, y, size, font: f, color });
      y -= size * 1.35;
    }
    return y;
  };
  let y = H - 90;
  if (logo) {
    try {
      const img = await (logo[0] === 0x89 ? doc.embedPng(logo) : doc.embedJpg(logo));
      const s = Math.min(64 / img.height, 64 / img.width);
      page.drawImage(img, { x: (W - img.width * s) / 2, y: y - img.height * s + 20, width: img.width * s, height: img.height * s });
      y -= img.height * s + 6;
    } catch {
      /* no logo */
    }
  }
  y = center(institution, y, bold, 13);
  y = center(department || "", y + 2, font, 10.5, GREY);
  y -= 34;
  y = center("Certificate of format compliance", y, serifB, 26);
  y -= 18;
  y = center(`This certifies that the ${work}`, y, serif, 13, GREY);
  y -= 6;
  y = center(title ? `"${title}"` : "(title not detected)", y, serifB, 15);
  y -= 4;
  y = center(`by ${student}${matric ? ` (${matric})` : ""}`, y, serif, 13, GREY);
  y -= 6;
  y = center(`meets the department's ${work} format rules.`, y, serif, 13, GREY);
  y -= 26;
  const rows = [
    ["Format rules", `${label}, version ${version}`],
    ["Format check", `${score}% compliant, nothing left to must-fix`],
    ["Confirmed by", `${confirmedBy}, ${date(confirmedAt)}`],
    ["Final file fingerprint", `${hash.slice(0, 16)}…${hash.slice(-8)}`],
    ["Certificate code", code],
    ["Issued", date(issuedAt)],
  ];
  const x0 = 110, x1 = 260;
  page.drawLine({ start: { x: x0, y: y + 14 }, end: { x: W - x0, y: y + 14 }, thickness: 0.5, color: LINE });
  for (const [k, v] of rows) {
    page.drawText(safe(k), { x: x0, y, size: 10, font, color: GREY });
    page.drawText(safe(v), { x: x1, y, size: 10, font: k === "Certificate code" ? bold : font, color: INK });
    y -= 20;
  }
  page.drawLine({ start: { x: x0, y: y + 8 }, end: { x: W - x0, y: y + 8 }, thickness: 0.5, color: LINE });
  const qr = qrcode(0, "M");
  qr.addData(verifyUrl);
  qr.make();
  const n = qr.getModuleCount();
  const size = 96, cell = size / n, qx = x0, qy = y - 30 - size;
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) if (qr.isDark(r, c)) page.drawRectangle({ x: qx + c * cell, y: qy + (n - 1 - r) * cell, width: cell + 0.2, height: cell + 0.2, color: INK });
  let ty = qy + size - 14;
  for (const t of ["Check that this certificate is genuine:", "scan the code, or open", verifyUrl.replace(/\/[^/]*$/, ""), `and enter ${code}.`]) {
    page.drawText(safe(t), { x: qx + size + 16, y: ty, size: 10, font: /^(and|http)/.test(t) ? bold : font, color: INK });
    ty -= 15;
  }
  page.drawText(safe("Issued by Varsitor for the department. It confirms the format and the confirmed final file, not the content or the grade."), { x: 60, y: 52, size: 8, font, color: GREY });
  return Buffer.from(await doc.save());
}
