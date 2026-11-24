// Sam (2026-11-24), Tools > Sam: the reference checker. Every reference is looked up in Crossref and PubMed: does it
// exist, are its details right (authors, year, title, journal, volume, pages, DOI), has it been retracted, is it
// listed twice; with the correct version in APA 7, Vancouver or Harvard. A Word file also gets the citation checks
// shared with the thesis and manuscript checkers (every citation in the list, every reference cited, order).
// Nothing is stored except public bibliographic records (cache). Same routes for staff and students:
//  POST /sam/split       { text }                    the entries of a pasted reference list
//  POST /sam/split-file  (file .docx, style)         the entries of the document's reference list, and citation checks
//  POST /sam/verify      { refs: [{ i, raw }], style } up to 25 references at a time (the page sends them in batches)
//  POST /sam/word        { items: [{ parts }], style, title }   the corrected list as a Word file
// Open to all Varsitor staff and students unless the platform admin turns Sam off (tool lock "sam").
import { Router } from "express";
import multer from "multer";
import JSZip from "jszip";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { requireTool } from "../lib/toolLocks.js";
import { readDocx, NotADocxError } from "../lib/thesis/docxRead.js";
import { classify, referenceChecks } from "../lib/thesis/check.js";
import { splitReferences, readReference } from "../lib/sam/parse.js";
import { verifyReference, duplicates } from "../lib/sam/verify.js";

export const SAM_VERSION = "1.0";
export const samRouter = Router();
samRouter.use("/staff/sam", requireStaff, requireTool("sam"));
samRouter.use("/student/sam", requireStudent, requireTool("sam"));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 30 * 1024 * 1024 } });
const bad = (status, message) => Object.assign(new Error(message), { status });
const STYLES = ["APA7", "Vancouver", "Harvard"];
const styleOf = (s) => (STYLES.includes(s) ? s : "APA7");

function both(method, path, ...fns) {
  const fn = fns.pop();
  for (const kind of ["staff", "student"]) samRouter[method](`/${kind}/sam${path}`, ...fns, ah((req, res) => fn(req, res, kind)));
}
async function me(req, kind) {
  const r = kind === "staff" ? await pool.query("SELECT id FROM staff WHERE id = $1", [req.staff.staffId]) : await pool.query("SELECT id FROM students WHERE id = $1", [req.student.studentId]);
  if (!r.rows[0]) throw bad(401, "Sign in required.");
}
const entry = (raw, i) => {
  const r = readReference(raw, i);
  return { i, n: r.n, raw: r.raw };
};

both("post", "/split", async (req, res, kind) => {
  await me(req, kind);
  const text = String(req.body?.text || "").slice(0, 400000);
  const list = splitReferences(text);
  if (!list.length) throw bad(400, "No references found. Paste the reference list, one reference per line (or numbered).");
  res.json({ entries: list.map(entry), version: SAM_VERSION });
});

both("post", "/split-file", upload.single("file"), async (req, res, kind) => {
  await me(req, kind);
  if (!req.file) throw bad(400, "Choose the Word file.");
  if (!/\.docx$/i.test(req.file.originalname || "")) throw bad(400, "Upload a Word file (.docx). For a PDF, copy the reference list and paste it instead.");
  let model;
  try {
    model = await readDocx(req.file.buffer);
  } catch (e) {
    if (e instanceof NotADocxError) throw bad(400, "This file couldn't be read as a Word document. Save it again as .docx and retry.");
    throw e;
  }
  const P = model.paragraphs;
  const st = classify(model);
  if (st.refsStart == null) throw bad(400, 'No reference list was found. Sam looks for a heading such as "References" or "Bibliography"; or paste the list instead.');
  // the list ends at the next heading (tables, figure legends or appendices after the references)
  const list = [];
  for (const p of P.slice(st.refsStart + 1, st.refsEnd + 1)) {
    if (p.tableIndex != null || p.inToc) continue;
    if (list.length && p.trim && (p.heading || (p.allBold && p.words <= 6))) break;
    if (p.trim && p.words >= 3) list.push(p.trim);
  }
  if (!list.length) throw bad(400, "The reference list is empty.");
  // citation checks shared with the thesis and manuscript checkers
  const style = styleOf(req.body?.style);
  const found = [];
  const check = (group, level, ok, title, detail) => {
    if (!ok && group === "references") found.push({ level, title: detail?.title || title, detail: detail?.text || "" });
    return ok;
  };
  const fail = (group, level, title, text) => check(group, level, false, null, { title, text });
  const body = P.filter((p) => p.i < st.refsStart && p.trim && !p.heading && !p.inToc && !p.caption && p.tableIndex == null);
  try {
    referenceChecks({ P, st, rules: { references: { style, recency: null, crossCheck: true }, text: { references: { spacing: 1, hanging: false } } }, check, fail, now: new Date(), body });
  } catch (e) {
    console.warn("[sam] citation checks", e.message);
  }
  res.json({ entries: list.slice(0, 600).map(entry), citations: found, file: req.file.originalname, version: SAM_VERSION });
});

both("post", "/verify", async (req, res, kind) => {
  await me(req, kind);
  const style = styleOf(req.body?.style);
  const refs = (Array.isArray(req.body?.refs) ? req.body.refs : []).slice(0, 25).map((r, k) => ({ i: Number.isInteger(r?.i) ? r.i : k, raw: String(r?.raw || "").slice(0, 3000) })).filter((r) => r.raw.trim());
  if (!refs.length) throw bad(400, "No references to check.");
  // a few at a time, so the databases aren't flooded
  const out = new Array(refs.length);
  let next = 0;
  await Promise.all(
    Array.from({ length: Math.min(4, refs.length) }, async () => {
      while (next < refs.length) {
        const k = next++;
        try {
          out[k] = await verifyReference(refs[k].raw, refs[k].i, { nlm: style === "Vancouver" });
        } catch (e) {
          console.warn("[sam] verify", e.message);
          out[k] = { i: refs[k].i, raw: refs[k].raw, status: "error", issues: [], notes: ["This reference couldn't be checked. Try again."] };
        }
      }
    })
  );
  res.json({ results: out, duplicates: duplicates(out) });
});

// The corrected list as a small Word document (italics where the style wants them).
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
both("post", "/word", async (req, res, kind) => {
  await me(req, kind);
  const style = styleOf(req.body?.style);
  const items = (Array.isArray(req.body?.items) ? req.body.items : []).slice(0, 600);
  if (!items.length) throw bad(400, "Nothing to download.");
  const numbered = style === "Vancouver";
  const run = (t, i) => `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman"/><w:sz w:val="24"/>${i ? "<w:i/>" : ""}</w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
  const para = (runs, { hang = !numbered, bold = false } = {}) =>
    `<w:p><w:pPr><w:spacing w:after="120" w:line="${numbered ? 240 : 480}" w:lineRule="auto"/>${hang ? '<w:ind w:left="720" w:hanging="720"/>' : numbered ? '<w:ind w:left="454" w:hanging="454"/>' : ""}</w:pPr>${bold ? runs.replace(/<w:rPr>/g, "<w:rPr><w:b/>") : runs}</w:p>`;
  const body = [
    para(run(String(req.body?.title || "References").slice(0, 120)), { hang: false, bold: true }),
    ...items.map((it, k) => {
      const parts = Array.isArray(it?.parts) && it.parts.length ? it.parts : [{ t: String(it?.text || ""), i: false }];
      return para((numbered ? run(`${k + 1}. `) : "") + parts.map((p) => run(String(p?.t || "").slice(0, 4000), !!p?.i)).join(""));
    }),
    para(run(`Checked with Sam ${SAM_VERSION} (Varsitor) against Crossref and PubMed. Review every change before using it.`, true), { hang: false }),
  ].join("");
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file("word/document.xml", `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="11906" w:h="16838"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`);
  const buf = await zip.generateAsync({ type: "nodebuffer" });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
  res.setHeader("Content-Disposition", `attachment; filename="References (${style === "APA7" ? "APA 7" : style}) - checked by Sam.docx"`);
  res.send(buf);
});
