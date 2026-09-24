// Shared "turn an uploaded lecture-notes file into plain text" helper —
// used by both routes/lectures.js (Classroom notes) and routes/builder.js
// (question-builder "generate from notes"), same spirit as
// parseTable.js's shared CSV/Excel handling. Previously both call sites
// just did `buffer.toString("utf-8")` and rejected anything that wasn't
// .txt/.md, which meant a coordinator's actual lecture slides (PDF,
// Word, PowerPoint) had to be hand-copied into the notes box first. This
// extracts real text from those formats instead.
//
// A scanned/image-only PDF (no embedded text layer) will still come
// back with little or no text — that's a real limitation of text
// extraction, not something worth solving here with OCR; the resulting
// "too short to generate from" error from generateQuestionsFromNotes is
// the honest signal for that case.

import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";
import { fileURLToPath } from "url";
import { dirname, join } from "path";
import mammoth from "mammoth";
import JSZip from "jszip";

// pdfjs-dist ships its own fallback glyph-width data for PDFs that
// reference a standard font (Helvetica, Times, etc.) without embedding
// it — pointing at it avoids a console warning and keeps text-position
// extraction accurate for the (common) case of a non-embedded font.
const STANDARD_FONT_DATA_URL = join(dirname(fileURLToPath(import.meta.resolve("pdfjs-dist/package.json"))), "standard_fonts") + "/";

export class UnsupportedNotesFileTypeError extends Error {
  constructor(filename) {
    super(`Unsupported notes file type for "${filename}" — upload a .txt, .md, .pdf, .docx, or .pptx file, or paste the notes text directly.`);
    this.status = 400;
  }
}

function extOf(filename) {
  return (filename || "").toLowerCase().split(".").pop();
}

// Minimal XML entity decoding — the handful of entities PowerPoint's
// own XML writer actually uses in text runs. Not a general XML/HTML
// decoder (no numeric entity support beyond these), which is fine here:
// this only ever reads back PowerPoint's own machine-generated markup,
// never arbitrary untrusted XML.
function decodeXmlEntities(text) {
  return text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");
}

// .pptx is a zip of per-slide XML parts (ppt/slides/slide1.xml, slide2.xml,
// ...); each run of visible text sits inside an <a:t>...</a:t> tag. Pulling
// those out with a regex (rather than a full XML/OOXML parser) is enough
// to get a lecture's actual slide content — speaker notes and any
// non-text content (images, charts) are intentionally not included,
// mirroring what a coordinator would type in by hand from the slides.
// pdfjs-dist (Mozilla's own PDF.js, the same engine behind Chrome/
// Firefox's built-in PDF viewer) rather than the smaller `pdf-parse`
// package — worth calling out because that was the first thing tried
// here, and it choked ("bad XRef entry") on an otherwise perfectly
// valid PDF (reportlab-generated, in testing) because it bundles a
// long-unmaintained, ~2017-era copy of pdf.js internally. Real lecture
// notes will come from all kinds of PDF producers (Word's "Save as
// PDF," PowerPoint's export, Google Docs, scanners), so the actively-
// maintained engine is the safer bet here, not a premature swap.
async function extractPdfText(buffer) {
  const loadingTask = pdfjsLib.getDocument({
    data: new Uint8Array(buffer),
    standardFontDataUrl: STANDARD_FONT_DATA_URL,
    // No canvas/DOM in this server process — text extraction never
    // needs to actually render a page, only walk its text content.
    isEvalSupported: false,
  });
  const doc = await loadingTask.promise;
  const pageTexts = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    pageTexts.push(content.items.map((item) => item.str).join(" "));
  }
  await doc.destroy();
  return pageTexts.join("\n\n");
}

async function extractPptxText(buffer) {
  const zip = await JSZip.loadAsync(buffer);
  const slideFiles = Object.keys(zip.files)
    .filter((path) => /^ppt\/slides\/slide\d+\.xml$/.test(path))
    .sort((a, b) => {
      const na = Number(a.match(/slide(\d+)\.xml$/)[1]);
      const nb = Number(b.match(/slide(\d+)\.xml$/)[1]);
      return na - nb;
    });

  const slideTexts = [];
  for (const path of slideFiles) {
    const xml = await zip.files[path].async("string");
    const runs = [...xml.matchAll(/<a:t>([^<]*)<\/a:t>/g)].map((m) => decodeXmlEntities(m[1]));
    if (runs.length) slideTexts.push(runs.join(" "));
  }
  return slideTexts.join("\n\n");
}

// Turns an uploaded notes file into plain text. `buffer` is the raw
// upload (multer memoryStorage), `filename` is its original name (used
// only to pick an extractor by extension, same trust level as every
// other upload handler in this codebase — see parseTable.js).
export async function extractNotesText(buffer, filename) {
  const ext = extOf(filename);
  if (ext === "txt" || ext === "md") {
    return buffer.toString("utf-8");
  }
  if (ext === "pdf") {
    return extractPdfText(buffer);
  }
  if (ext === "docx") {
    const { value } = await mammoth.extractRawText({ buffer });
    return value;
  }
  if (ext === "pptx") {
    return extractPptxText(buffer);
  }
  throw new UnsupportedNotesFileTypeError(filename);
}
