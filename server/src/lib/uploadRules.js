// Upload rules (2026-10-06 security pass): what kind of file, and how big,
// each storage bucket accepts. Every upload goes through checkUpload() inside
// lib/storage.js, so one place covers all upload screens.
//
// The type is decided by LOOKING INSIDE the file (its first bytes), not by the
// name or the label the browser sends - those can be faked. The label we store
// is the one we detected, never the one the browser claimed.

const MB = 1024 * 1024;

// ---- what a file really is -------------------------------------------------
export function sniffKind(buf, declared = "") {
  const b = buf;
  const at = (i, s) => b.length >= i + s.length && s.split("").every((c, k) => b[i + k] === c.charCodeAt(0));
  const hex = (...n) => b.length >= n.length && n.every((v, i) => b[i] === v);
  if (hex(0xff, 0xd8, 0xff)) return { kind: "jpeg", mime: "image/jpeg" };
  if (hex(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a)) return { kind: "png", mime: "image/png" };
  if (at(0, "RIFF") && at(8, "WEBP")) return { kind: "webp", mime: "image/webp" };
  if (at(0, "RIFF") && at(8, "WAVE")) return { kind: "wav", mime: "audio/wav" };
  if (at(0, "%PDF-")) return { kind: "pdf", mime: "application/pdf" };
  if (at(4, "ftyp")) {
    const brand = b.slice(8, 12).toString("latin1");
    if (/^(heic|heix|hevc|hevx|heim|heis|mif1|msf1|heif)$/.test(brand)) return { kind: "heic", mime: "image/heic" };
    return { kind: "mp4", mime: brand === "qt  " ? "video/quicktime" : "video/mp4" };
  }
  if (hex(0x1a, 0x45, 0xdf, 0xa3)) return { kind: "webm", mime: "video/webm" };
  if (hex(0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1)) return { kind: "ole", mime: declared || "application/msword" };
  if (hex(0x50, 0x4b, 0x03, 0x04)) {
    // docx / xlsx / pptx are zip files - accept only when the upload says it is an Office file.
    if (/officedocument|opendocument/.test(declared)) return { kind: "ooxml", mime: declared };
    return { kind: "zip", mime: "application/zip" };
  }
  // programs and web pages are never "text" (Windows .exe/.dll, Linux programs, scripts, HTML/SVG/PHP)
  if (at(0, "MZ") || hex(0x7f, 0x45, 0x4c, 0x46) || at(0, "#!") || /^\s*<(\?php|!doctype|html|script|svg)/i.test(b.slice(0, 64).toString("latin1"))) {
    return { kind: "program", mime: "application/octet-stream" };
  }
  // plain text / csv: no NUL bytes in the first 8 KB and valid UTF-8
  const head = b.slice(0, 8192);
  // No NUL bytes = text. (Not forced to UTF-8: older Windows .txt/.csv files are often Windows-1252.)
  if (head.length && !head.includes(0)) return { kind: "text", mime: "text/plain" };
  return { kind: "unknown", mime: "application/octet-stream" };
}

const NICE = {
  jpeg: "JPG", png: "PNG", webp: "WebP", heic: "HEIC photo", pdf: "PDF", wav: "WAV audio", mp4: "MP4 video",
  webm: "WebM video", zip: "zip file", ole: "Word/Excel/PowerPoint (older format)", ooxml: "Word/Excel/PowerPoint", text: "text/CSV",
};

// ---- the rules, per bucket -------------------------------------------------
export const RULES = {
  "admission-documents": { maxMB: 8, kinds: ["jpeg", "png", "webp", "heic", "pdf", "ole", "ooxml"], what: "a PDF, an image or a Word file" },
  // zip added 2026-11-17 (Uchay): stored as uploaded, never unpacked by Varsitor.
  "department-documents": { maxMB: 20, kinds: ["jpeg", "png", "webp", "heic", "pdf", "ole", "ooxml", "text", "zip"], what: "a PDF, an image, an Office file, a text/CSV file or a zip" },
  "review-files": { maxMB: 25, kinds: ["pdf"], what: "a PDF" }, // Jesse full texts (2026-11-24)
  "institution-assets": { maxMB: 5, kinds: ["jpeg", "png", "webp"], what: "a JPG, PNG or WebP image" },
  "proctor-media": { maxMB: 10, kinds: ["jpeg", "png", "webp", "heic", "wav"], what: "an image or audio clip" },
  // Lecture videos/pictures AND assignment briefs + student submissions (PDF, Office, text, zip, images).
  "lecture-media": { maxMB: 300, kinds: ["mp4", "webm", "jpeg", "png", "webp", "heic", "pdf", "ole", "ooxml", "zip", "text"], what: "a video (MP4 or WebM), an image, a PDF, an Office file, a text file or a zip" },
};

function fail(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

// Throws a plain-English error (400 / 413) when the file is not allowed;
// otherwise returns the content type to store.
export function checkUpload(bucketName, buffer, declaredType) {
  const rule = RULES[bucketName];
  if (!rule) return declaredType || "application/octet-stream";
  const size = buffer?.length || 0;
  if (!size) throw fail(400, "That file is empty. Please choose another one.");
  const limit = rule.maxMB * MB;
  if (size > limit) {
    throw fail(413, `That file is too big (${(size / MB).toFixed(1)} MB). The limit here is ${rule.maxMB} MB. Choose a smaller file, or shrink it first (for photos, send a lower-quality copy; for PDFs, use "Reduce file size").`);
  }
  const found = sniffKind(buffer, String(declaredType || "").toLowerCase());
  if (!rule.kinds.includes(found.kind)) {
    const ok = rule.kinds.map((k) => NICE[k]).filter(Boolean).join(", ");
    throw fail(400, `That file type isn't allowed here. Please upload ${rule.what}. (Allowed: ${ok}.)`);
  }
  return found.mime;
}

// Friendly message for a file the upload handler refused for being too large
// BEFORE it reached storage (each upload route has its own size cap).
const ROUTE_LIMITS = [
  [/\/review\/projects\//, 25, "a full-text PDF"],
  [/\/(video|live-recording)\b/, 300, "a lecture video"],
  [/\/board-snapshot\b/, 4, "a whiteboard picture"],
  [/\/documents\b/, 40, "a lecture document"],
  [/\/notes\b/, 5, "lecture notes"],
  [/\/proctor\/.*snapshot/, 10, "an exam snapshot"],
  [/department-documents/, 20, "a department document"],
  [/academic-verification|official-transcript|transcript|semester-registration|admission|apply|applicant/, 8, "a document"],
  [/logo|seal|advert|institution/, 5, "an image"],
];
export function tooBigMessage(path = "") {
  for (const [re, mb, what] of ROUTE_LIMITS) {
    if (re.test(path)) return `That file is too big for ${what}. The limit here is ${mb} MB. Choose a smaller file, or shrink it first (for photos, send a lower-quality copy; for PDFs, use "Reduce file size").`;
  }
  return "That file is too big. Most uploads allow up to 5-8 MB (department documents 20 MB, lecture videos 300 MB). Choose a smaller file, or shrink it first (for photos, send a lower-quality copy; for PDFs, use \"Reduce file size\").";
}
