// Lecture documents: files a lecturer presents inside the live lecture, beside the Ossevia 3D lab, instead
// of sharing a screen. Every student's device downloads the document once and then only follows "page 7"
// (sent over the lecture's data channel by the lab), so pages are sharp and cost almost no data.
//
// Kinds:
//   pdf     shown exactly, page by page (rendered in the browser with pdf.js)
//   images  JPG / PNG / WebP pictures (e.g. slides exported as images), one per page
//   html    a Word file (.docx, converted with mammoth: headings, lists, tables, pictures) or typed /
//           pasted notes, shown as a readable document that scrolls together for everyone
// PowerPoint must be saved as PDF first: showing it exactly needs a converter on the server.
//
// Storage: the lecture-media bucket, under <institution>/<lecture>/docs/. A small docs/index.json lists the
// documents (no database table, so nothing to migrate). Students reach a document only through their
// attendance record for that lecture (same trust boundary as the watch page).

import { Router } from "express";
import multer from "multer";
import mammoth from "mammoth";
import { randomUUID } from "crypto";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadOwnedOrCoordinatedLecture } from "../lib/courseAccess.js";
import { lectureMedia } from "../lib/storage.js";
import { sniffKind } from "../lib/uploadRules.js";

export const lectureDocumentsRouter = Router();

const MB = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * MB, files: 60 } });
const MAX_DOCS = 30;
const URL_SECONDS = 4 * 60 * 60; // long enough for a whole lecture

const dir = (lecture) => `${lecture.institution_id}/${lecture.id}/docs`;

async function readIndex(lecture) {
  try {
    const buf = await lectureMedia.downloadObject(`${dir(lecture)}/index.json`);
    const j = JSON.parse(buf.toString("utf8"));
    return Array.isArray(j.docs) ? j.docs : [];
  } catch {
    return []; // no documents yet
  }
}

async function writeIndex(lecture, docs) {
  await lectureMedia.uploadBuffer(`${dir(lecture)}/index.json`, Buffer.from(JSON.stringify({ docs })), "text/plain");
}

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Typed or pasted notes -> simple HTML: "# Heading", "- item" / "1. item" lists, **bold**, blank-line paragraphs.
export function notesToHtml(text) {
  const out = [];
  let list = null;
  const close = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  const inline = (s) => escapeHtml(s).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>").replace(/(^|\W)\*(\S.*?\S|\S)\*(?=\W|$)/g, "$1<em>$2</em>");
  for (const raw of String(text).replace(/\r/g, "").split("\n")) {
    const line = raw.trimEnd();
    const h = line.match(/^(#{1,3})\s+(.*)$/);
    const ul = line.match(/^\s*[-*•]\s+(.*)$/);
    const ol = line.match(/^\s*\d+[.)]\s+(.*)$/);
    if (h) {
      close();
      out.push(`<h${h[1].length + 1}>${inline(h[2])}</h${h[1].length + 1}>`);
    } else if (ul || ol) {
      const want = ul ? "ul" : "ol";
      if (list !== want) {
        close();
        out.push(`<${want}>`);
        list = want;
      }
      out.push(`<li>${inline((ul || ol)[1])}</li>`);
    } else if (!line.trim()) {
      close();
    } else {
      close();
      out.push(`<p>${inline(line)}</p>`);
    }
  }
  close();
  return out.join("\n");
}

function titleFrom(name, fallback) {
  return (String(name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").trim() || fallback).slice(0, 120);
}

async function signDoc(lecture, doc) {
  if (doc.kind === "images") {
    const map = await lectureMedia.signedUrls(doc.keys, URL_SECONDS);
    return { ...doc, urls: doc.keys.map((k) => map[k] || null), keys: undefined };
  }
  return { ...doc, url: await lectureMedia.signedUrl(doc.key, URL_SECONDS), key: undefined };
}

// ---- Lecturer ----------------------------------------------------------------------------------------

lectureDocumentsRouter.get(
  "/staff/lectures/:id/documents",
  requireStaff,
  ah(async (req, res) => {
    const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    const docs = await readIndex(lecture);
    res.json({ documents: docs.map(({ id, name, kind, pages, createdAt }) => ({ id, name, kind, pages, createdAt })) });
  })
);

lectureDocumentsRouter.get(
  "/staff/lectures/:id/documents/:docId",
  requireStaff,
  ah(async (req, res) => {
    const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    const doc = (await readIndex(lecture)).find((d) => d.id === req.params.docId);
    if (!doc) return res.status(404).json({ error: "Document not found." });
    res.json({ document: await signDoc(lecture, doc) });
  })
);

// One upload: a PDF, a Word file, one or more pictures (one document, a page each), or typed notes.
lectureDocumentsRouter.post(
  "/staff/lectures/:id/documents",
  requireStaff,
  upload.array("files", 60),
  ah(async (req, res) => {
    const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    const docs = await readIndex(lecture);
    if (docs.length >= MAX_DOCS) return res.status(400).json({ error: `A lecture can hold up to ${MAX_DOCS} documents. Remove one first.` });
    const id = randomUUID();
    const base = `${dir(lecture)}/${id}`;
    const files = req.files || [];
    const text = typeof req.body?.notesText === "string" ? req.body.notesText : "";
    let doc;

    if (!files.length) {
      if (text.trim().length < 2) return res.status(400).json({ error: "Choose a file, or type or paste your notes." });
      await lectureMedia.uploadBuffer(`${base}.html`, Buffer.from(notesToHtml(text.slice(0, 400000))), "text/plain");
      doc = { id, name: titleFrom(req.body?.name, "Lecture notes"), kind: "html", key: `${base}.html` };
    } else {
      const kinds = files.map((f) => sniffKind(f.buffer, String(f.mimetype || "").toLowerCase()).kind);
      const isImage = (k) => k === "jpeg" || k === "png" || k === "webp";
      if (kinds.every(isImage)) {
        const ordered = files
          .map((f, i) => ({ f, k: kinds[i] }))
          .sort((a, b) => a.f.originalname.localeCompare(b.f.originalname, undefined, { numeric: true }));
        const keys = [];
        for (let i = 0; i < ordered.length; i++) {
          const ext = { jpeg: "jpg", png: "png", webp: "webp" }[ordered[i].k];
          const key = `${base}-${String(i + 1).padStart(3, "0")}.${ext}`;
          await lectureMedia.uploadBuffer(key, ordered[i].f.buffer, ordered[i].f.mimetype);
          keys.push(key);
        }
        doc = { id, name: titleFrom(req.body?.name || (files.length === 1 ? files[0].originalname : ""), "Pictures"), kind: "images", keys, pages: keys.length };
      } else if (files.length !== 1) {
        return res.status(400).json({ error: "Upload one PDF or Word file at a time (several files at once must all be pictures)." });
      } else if (kinds[0] === "pdf") {
        await lectureMedia.uploadBuffer(`${base}.pdf`, files[0].buffer, "application/pdf");
        doc = { id, name: titleFrom(req.body?.name || files[0].originalname, "Document"), kind: "pdf", key: `${base}.pdf` };
      } else if (/\.docx$/i.test(files[0].originalname) && (kinds[0] === "ooxml" || kinds[0] === "zip")) {
        // Word: converted to clean HTML once, here, so every device shows the same readable document.
        const { value } = await mammoth.convertToHtml({ buffer: files[0].buffer });
        await lectureMedia.uploadBuffer(`${base}.html`, Buffer.from(value || "<p>(This Word file has no text.)</p>"), "text/plain");
        doc = { id, name: titleFrom(req.body?.name || files[0].originalname, "Document"), kind: "html", key: `${base}.html` };
      } else if (/\.pptx?$/i.test(files[0].originalname)) {
        return res.status(400).json({ error: "PowerPoint can't be shown directly yet. In PowerPoint choose File → Save As → PDF, then upload the PDF." });
      } else if (kinds[0] === "text") {
        await lectureMedia.uploadBuffer(`${base}.html`, Buffer.from(notesToHtml(files[0].buffer.toString("utf8").slice(0, 400000))), "text/plain");
        doc = { id, name: titleFrom(req.body?.name || files[0].originalname, "Notes"), kind: "html", key: `${base}.html` };
      } else {
        return res.status(400).json({ error: "Upload a PDF, a Word file (.docx), pictures (JPG, PNG, WebP) or a text file." });
      }
    }
    doc.createdAt = new Date().toISOString();
    await writeIndex(lecture, [...docs, doc]);
    res.json({ document: await signDoc(lecture, doc) });
  })
);

lectureDocumentsRouter.delete(
  "/staff/lectures/:id/documents/:docId",
  requireStaff,
  ah(async (req, res) => {
    const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    const docs = await readIndex(lecture);
    const doc = docs.find((d) => d.id === req.params.docId);
    if (!doc) return res.status(404).json({ error: "Document not found." });
    await writeIndex(lecture, docs.filter((d) => d.id !== doc.id));
    for (const k of doc.keys || [doc.key]) await lectureMedia.removeObject(k);
    res.json({ ok: true });
  })
);

// ---- Students (through their attendance record for this lecture) --------------------------------------

lectureDocumentsRouter.get(
  "/lectures/attendance/:attendanceId/documents/:docId",
  ah(async (req, res) => {
    const att = await pool.query(
      `SELECT l.* FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id WHERE a.id = $1`,
      [req.params.attendanceId]
    );
    if (att.rowCount === 0) return res.status(404).json({ error: "Not found." });
    const lecture = att.rows[0];
    const doc = (await readIndex(lecture)).find((d) => d.id === req.params.docId);
    if (!doc) return res.status(404).json({ error: "Document not found." });
    res.json({ document: await signDoc(lecture, doc) });
  })
);
