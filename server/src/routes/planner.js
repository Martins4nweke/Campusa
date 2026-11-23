// Study planner (2026-11-23), under Tools for staff and students. The design and sample-size work happens in the
// browser (fixed rules and formulas, no AI); the server only turns the plan into a PDF or Word file with the person's name and
// institution, so it looks the same as Varsitor's other documents.
import { Router } from "express";
import { PDFDocument, rgb } from "pdf-lib";
import JSZip from "jszip";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { requireTool } from "../lib/toolLocks.js"; // platform admin can turn the tool off (2026-11-23)
import { Writer, safe } from "../lib/thesis/pdf.js";

export const plannerRouter = Router();
plannerRouter.use("/staff/planner", requireStaff, requireTool("planner"));
plannerRouter.use("/student/planner", requireStudent, requireTool("planner"));
const bad = (status, message) => Object.assign(new Error(message), { status });
// The PDF's built-in font has no Greek letters, sub/superscripts or maths signs: write them out instead.
const GREEK = [[/Zα\/2/g, "Z(alpha/2)"], [/Zβ\/2/g, "Z(beta/2)"], [/Zα/g, "Z(alpha)"], [/Zβ/g, "Z(beta)"], [/α/g, "alpha"], [/β/g, "beta"], [/σd/g, "SD(diff)"], [/σ/g, "SD"], [/ρ/g, "rho"], [/λ/g, "lambda"], [/η/g, "eta"], [/χ/g, "chi"], [/√/g, "sqrt"], [/p̄/g, "p-bar"], [/q̄/g, "q-bar"], [/²/g, "^2"], [/³/g, "^3"], [/₀/g, "0"], [/₁/g, "1"], [/₂/g, "2"], [/×/g, "x"], [/−/g, "-"], [/≥/g, ">="], [/≤/g, "<="], [/★/g, "*"], [/±/g, "+/-"]];
const str = (x, n = 4000) => GREEK.reduce((t, [re, to]) => t.replace(re, to), String(x ?? "").slice(0, n));

async function who(req, kind) {
  const r =
    kind === "staff"
      ? await pool.query("SELECT s.full_name, i.name AS institution FROM staff s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1", [req.staff.staffId])
      : await pool.query("SELECT s.full_name, i.name AS institution FROM students s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1", [req.student.studentId]);
  if (!r.rows[0]) throw bad(401, "Sign in required.");
  return r.rows[0];
}

// Body: { title, subtitle, sections: [{ heading, text, bullets: [], steps: [], box, note }] }
async function planPdf(body, person) {
  const sections = Array.isArray(body.sections) ? body.sections.slice(0, 30) : [];
  if (!sections.length) throw bad(400, "There's nothing in the plan yet.");
  const doc = await PDFDocument.create();
  doc.setTitle(safe(str(body.title, 200)) || "Study plan");
  const w = await new Writer().init(doc);
  await w.header({
    institution: person.institution,
    department: `Study planner · ${person.full_name}`,
    title: str(body.title, 200) || "Study plan",
    sub: `${str(body.subtitle, 600)}${body.subtitle ? " " : ""}Made with Varsitor on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. Check every value and fill in the [brackets] before using the text.`,
  });
  for (const s of sections) {
    if (s.heading) w.heading(str(s.heading, 200), s.level === 2 ? 11 : 12.5);
    if (s.label) w.text(str(s.label, 300), { font: w.bold, size: 10, gap: 1 });
    if (s.text) w.text(str(s.text), { size: 10 });
    for (const b of (s.bullets || []).slice(0, 40)) w.bullet(str(b, 1000), { size: 10 });
    for (const b of (s.steps || []).slice(0, 20)) w.text(str(b, 600), { size: 9.5, font: w.font, indent: 12, gap: 1 });
    if (s.code) w.box(str(s.code, 2000));
    if (s.table) pdfTable(w, s.table);
    if (s.box) w.box(str(s.box, 3000));
    if (s.note) w.text(str(s.note, 1000), { size: 8.5, font: w.italic, gap: 4 });
  }
  w.footer(`${safe(str(body.title, 80))} · ${safe(person.full_name)}`);
  return Buffer.from(await doc.save());
}

// A results table: caption, header row, rows; columns share the width, text wraps.
function pdfTable(w, t) {
  const cols = (t.cols || []).slice(0, 8).map((c) => str(c, 80));
  const rows = (t.rows || []).slice(0, 20).map((r) => cols.map((_, j) => str(r?.[j] ?? "", 120)));
  if (!cols.length) return;
  w.text(`Table [x]. ${str(t.caption, 300)}`, { size: 9.5, font: w.bold, gap: 2 });
  const W = 595.28 - 2 * 56, cw = W / cols.length, size = 8.5, pad = 3;
  const line = (y) => w.page.drawLine({ start: { x: 56, y }, end: { x: 56 + W, y }, thickness: 0.6, color: rgb(0.3, 0.3, 0.3) });
  const drawRow = (cells, font) => {
    const wrapped = cells.map((c) => w.lines(c, font, size, cw - 2 * pad));
    const h = Math.max(1, ...wrapped.map((l) => l.length)) * (size + 2) + 2 * pad + 4;
    w.need(h);
    wrapped.forEach((ls, j) => ls.forEach((l, i) => w.page.drawText(l, { x: 56 + j * cw + pad, y: w.y - pad - size - i * (size + 2), size, font })));
    w.y -= h;
  };
  w.need(30);
  line(w.y);
  drawRow(cols, w.bold);
  line(w.y + 2);
  for (const r of rows) drawRow(r, w.font);
  line(w.y + 2);
  w.y -= 8;
}

// ---------------- Word (.docx), written directly: headings, paragraphs, bullets, boxed text, code and tables.
const esc = (x) => String(x ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const run = (t, o = {}) => `<w:r><w:rPr>${o.b ? "<w:b/>" : ""}${o.i ? "<w:i/>" : ""}${o.mono ? '<w:rFonts w:ascii="Consolas" w:hAnsi="Consolas"/>' : ""}${o.sz ? `<w:sz w:val="${o.sz}"/>` : ""}${o.color ? `<w:color w:val="${o.color}"/>` : ""}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (inner, o = {}) =>
  `<w:p><w:pPr>${o.style ? `<w:pStyle w:val="${o.style}"/>` : ""}${o.bullet ? '<w:numPr><w:ilvl w:val="0"/><w:numId w:val="1"/></w:numPr>' : ""}${o.shade ? '<w:shd w:val="clear" w:color="auto" w:fill="F2F2EF"/><w:ind w:left="170" w:right="170"/>' : ""}<w:spacing w:after="${o.after ?? 120}"/></w:pPr>${inner}</w:p>`;
const cell = (t, b, wd) => `<w:tc><w:tcPr><w:tcW w:w="${wd}" w:type="dxa"/></w:tcPr>${para(run(t, { b, sz: 20 }), { after: 0 })}</w:tc>`;
function docxTable(t) {
  const cols = (t.cols || []).slice(0, 8).map((c) => String(c));
  const wd = Math.floor(9000 / Math.max(1, cols.length));
  const rows = (t.rows || []).slice(0, 20);
  const border = '<w:tblBorders><w:top w:val="single" w:sz="8" w:color="444444"/><w:bottom w:val="single" w:sz="8" w:color="444444"/><w:insideH w:val="single" w:sz="4" w:color="BBBBBB"/></w:tblBorders>';
  return (
    para(run(`Table [x]. `, { b: true, sz: 20 }) + run(t.caption || "", { sz: 20 }), { after: 60 }) +
    `<w:tbl><w:tblPr><w:tblW w:w="9000" w:type="dxa"/>${border}</w:tblPr><w:tblGrid>${cols.map(() => `<w:gridCol w:w="${wd}"/>`).join("")}</w:tblGrid>` +
    `<w:tr><w:trPr><w:tblHeader/></w:trPr>${cols.map((c) => cell(c, true, wd)).join("")}</w:tr>` +
    rows.map((r) => `<w:tr>${cols.map((_, j) => cell(r?.[j] ?? "", false, wd)).join("")}</w:tr>`).join("") +
    `</w:tbl>` + para("", { after: 120 })
  );
}
async function planDocx(body, person) {
  const sections = Array.isArray(body.sections) ? body.sections.slice(0, 60) : [];
  if (!sections.length) throw bad(400, "There's nothing in the plan yet.");
  const raw = (x, n = 4000) => String(x ?? "").slice(0, n);
  let x = para(run(person.institution, { b: true, sz: 22 }), { after: 0 }) + para(run(`Study planner · ${person.full_name}`, { sz: 20, color: "666666" }));
  x += para(run(raw(body.title, 200) || "Study plan"), { style: "Title" });
  x += para(run(`${raw(body.subtitle, 600)} Made with Varsitor on ${new Date().toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })}. Check every value and fill in the [brackets] before using the text.`, { i: true, sz: 19, color: "666666" }));
  for (const s of sections) {
    if (s.heading) x += para(run(raw(s.heading, 200)), { style: s.level === 2 ? "Heading2" : "Heading1" });
    if (s.label) x += para(run(raw(s.label, 300), { b: true }), { after: 40 });
    if (s.text) x += para(run(raw(s.text)));
    for (const b of (s.bullets || []).slice(0, 40)) x += para(run(raw(b, 1000)), { bullet: true, after: 40 });
    for (const b of (s.steps || []).slice(0, 20)) x += para(run(raw(b, 600), { mono: true, sz: 19 }), { after: 20 });
    if (s.code) x += para(run(raw(s.code, 2000), { mono: true, sz: 19 }), { shade: true });
    if (s.table) x += docxTable(s.table);
    if (s.box) x += para(run(raw(s.box, 3000)), { shade: true });
    if (s.note) x += para(run(raw(s.note, 1000), { i: true, sz: 18 }));
  }
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/word/numbering.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.numbering+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/_rels/document.xml.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/numbering" Target="numbering.xml"/></Relationships>');
  zip.file("word/styles.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:docDefaults><w:rPrDefault><w:rPr><w:rFonts w:ascii="Calibri" w:hAnsi="Calibri" w:cs="Calibri"/><w:sz w:val="22"/></w:rPr></w:rPrDefault></w:docDefaults><w:style w:type="paragraph" w:default="1" w:styleId="Normal"><w:name w:val="Normal"/></w:style><w:style w:type="paragraph" w:styleId="Title"><w:name w:val="Title"/><w:basedOn w:val="Normal"/><w:pPr><w:spacing w:before="240" w:after="80"/></w:pPr><w:rPr><w:b/><w:sz w:val="34"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading1"><w:name w:val="heading 1"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="280" w:after="100"/><w:outlineLvl w:val="0"/></w:pPr><w:rPr><w:b/><w:sz w:val="28"/></w:rPr></w:style><w:style w:type="paragraph" w:styleId="Heading2"><w:name w:val="heading 2"/><w:basedOn w:val="Normal"/><w:pPr><w:keepNext/><w:spacing w:before="200" w:after="80"/><w:outlineLvl w:val="1"/></w:pPr><w:rPr><w:b/><w:sz w:val="24"/></w:rPr></w:style></w:styles>');
  zip.file("word/numbering.xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:numbering xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:abstractNum w:abstractNumId="0"><w:lvl w:ilvl="0"><w:start w:val="1"/><w:numFmt w:val="bullet"/><w:lvlText w:val="•"/><w:lvlJc w:val="left"/><w:pPr><w:ind w:left="360" w:hanging="240"/></w:pPr></w:lvl></w:abstractNum><w:num w:numId="1"><w:abstractNumId w:val="0"/></w:num></w:numbering>');
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${x}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1134" w:right="1134" w:bottom="1134" w:left="1134" w:header="567" w:footer="567" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  return zip.generateAsync({ type: "nodebuffer" });
}

for (const kind of ["staff", "student"]) {
  plannerRouter.post(
    `/${kind}/planner/docx`,
    ah(async (req, res) => {
      const buf = await planDocx(req.body || {}, await who(req, kind));
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
      res.setHeader("Content-Disposition", `attachment; filename="Study plan.docx"`);
      res.send(buf);
    })
  );
}
for (const kind of ["staff", "student"]) {
  plannerRouter.post(
    `/${kind}/planner/pdf`,
    ah(async (req, res) => {
      const buf = await planPdf(req.body || {}, await who(req, kind));
      res.setHeader("Access-Control-Expose-Headers", "Content-Disposition");
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", `attachment; filename="Study plan.pdf"`);
      res.send(buf);
    })
  );
}
