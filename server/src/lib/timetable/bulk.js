import JSZip from "jszip";
// Bulk outline upload (2026-12): find which course an outline file is for, from the "CODE: Title" line at its top.
export const normCode = (c) => String(c || "").toUpperCase().replace(/[–—]/g, "-").replace(/\s+/g, " ").replace(/\s*-\s*/g, "-").trim();
const stripPrefix = (c) => normCode(c).replace(/^[A-Z]{3,}-(?=[A-Z]{2,5} ?\d)/, ""); // DUFUHS-PST 409 -> PST 409
const HEAD = /^\s*((?:[A-Z]{2,}\s*-\s*)?[A-Z]{2,5}\s*\d{3,4})\s*[:–—-]\s*(.+?)\s*$/;

// The course code and title from the first lines of the document (looks at the first 25 lines).
export function headerCode(lines) {
  for (const raw of (lines || []).slice(0, 25)) {
    const m = HEAD.exec(String(raw || "").replace(/\s+/g, " "));
    if (m) return { code: normCode(m[1]), title: m[2].trim() };
  }
  return null;
}

// The timetable course a code belongs to: the same code, else the same code without or with a prefix such as DUFUHS-.
export function findItem(items, code) {
  if (!code) return null;
  const c = normCode(code);
  const exact = items.filter((i) => i.courseId && normCode(i.code) === c);
  if (exact.length === 1) return { item: exact[0], exact: true };
  const loose = items.filter((i) => i.courseId && stripPrefix(i.code) === stripPrefix(c));
  if (loose.length === 1) return { item: loose[0], exact: false };
  return null;
}

// The Word files from an upload: .docx files as they are, and every .docx inside a .zip (folders allowed; Mac and temp files skipped).
// At most 100 files; each is named by its file name (with its folder if two share a name).
export async function expandUploads(files) {
  const out = [];
  const seen = new Map();
  const add = (name, buffer) => {
    let n = name.split("/").pop();
    if (seen.has(n.toLowerCase())) n = name.replace(/\//g, " - ");
    seen.set(n.toLowerCase(), true);
    if (out.length < 100) out.push({ originalname: n, buffer });
  };
  for (const f of files) {
    const name = String(f.originalname || "");
    if (/\.docx$/i.test(name)) add(name, f.buffer);
    else if (/\.zip$/i.test(name)) {
      let z;
      try {
        z = await JSZip.loadAsync(f.buffer);
      } catch {
        continue; // not a readable zip
      }
      for (const e of Object.values(z.files)) {
        if (e.dir || !/\.docx$/i.test(e.name) || /(^|\/)(__MACOSX\/|~\$|\.)/.test(e.name)) continue;
        add(e.name, await e.async("nodebuffer"));
      }
    }
  }
  return out;
}
