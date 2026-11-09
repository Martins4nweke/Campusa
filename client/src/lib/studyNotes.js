// Ossevia Study notes live in the browser (IndexedDB), not on the server: no storage cost, and the person can
// keep working on the same device. Every note comes back in the same shape the lecture documents use
// ({ id, name, kind: "html" | "pdf" | "images", url | urls }), so the note viewer and the tap-a-sentence-to-3D
// engine work unchanged.
const DB = "medvr-study";
const STORE = "notes";
const MAX_BYTES = 25 * 1024 * 1024;

function open() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("This browser cannot keep notes on this device (private mode?)."));
    const r = indexedDB.open(DB, 1);
    r.onupgradeneeded = () => r.result.createObjectStore(STORE, { keyPath: "id" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error || new Error("Could not open the notes store."));
  });
}
async function run(mode, fn) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode);
    const out = fn(tx.objectStore(STORE));
    tx.oncomplete = () => {
      db.close();
      resolve(out && "result" in out ? out.result : undefined);
    };
    tx.onerror = tx.onabort = () => {
      db.close();
      reject(tx.error || new Error("Could not save the note."));
    };
  });
}

const escapeHtml = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

// Typed or pasted notes -> simple HTML ("# Heading", "- item", "1. item", **bold**, blank-line paragraphs).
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

const titleFrom = (name, fallback) => (String(name || "").replace(/\.[a-z0-9]+$/i, "").replace(/_+/g, " ").trim() || fallback).slice(0, 120);
const uid = () => (crypto.randomUUID ? crypto.randomUUID() : `${Date.now()}-${Math.random().toString(16).slice(2)}`);
const isImage = (f) => /^image\/(jpeg|png|webp)$/.test(f.type) || /\.(jpe?g|png|webp)$/i.test(f.name);
const isPdf = (f) => f.type === "application/pdf" || /\.pdf$/i.test(f.name);
const isLesson = (f) => /\.medvr$/i.test(f.name);
const b64 = (blob) => new Promise((res, rej) => { const r = new FileReader(); r.onload = () => res(String(r.result).split(",")[1] || ""); r.onerror = () => rej(r.error); r.readAsDataURL(blob); });
const unb64 = (data, type) => { const bin = atob(data); const a = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) a[i] = bin.charCodeAt(i); return new Blob([a], { type }); };
// Imported notes are someone else's HTML: drop scripts, frames, event handlers and javascript: links.
function cleanHtml(h) {
  const d = new DOMParser().parseFromString(String(h || ""), "text/html");
  d.querySelectorAll("script,iframe,object,embed,link,meta,style,form").forEach((n) => n.remove());
  d.body.querySelectorAll("*").forEach((n) => {
    for (const a of [...n.attributes]) {
      if (/^on/i.test(a.name) || (/^(href|src|xlink:href)$/i.test(a.name) && /^\s*(javascript|data:text)/i.test(a.value))) n.removeAttribute(a.name);
    }
  });
  return d.body.innerHTML;
}
const isDocx = (f) => /\.docx$/i.test(f.name);

export async function listNotes() {
  const all = await run("readonly", (s) => s.getAll());
  return (all || [])
    .map(({ id, name, kind, pages, createdAt }) => ({ id, name, kind, pages, createdAt }))
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
}

// A note -> what the viewer expects. Blob links are made on demand.
export async function getNote(id) {
  const rec = await run("readonly", (s) => s.get(id));
  if (!rec) throw new Error("not found");
  const base = { id: rec.id, name: rec.name, kind: rec.kind, pages: rec.pages, createdAt: rec.createdAt };
  if (rec.kind === "html") return { ...base, url: URL.createObjectURL(new Blob([rec.html], { type: "text/plain" })) };
  if (rec.kind === "pdf") return { ...base, url: URL.createObjectURL(new Blob([rec.blob], { type: "application/pdf" })) };
  return { ...base, urls: rec.blobs.map((b) => URL.createObjectURL(b)) };
}

// A lesson file (.medvr) is one JSON file: the note itself plus "views", the phrase-to-3D-view list
// (empty for now; "Make 3D-ready" fills it later). Anyone can open it in Ossevia Study.
// The file exactly as it was uploaded (Word or PDF), when this device still has it.
export async function exportOriginal(id) {
  const rec = await run("readonly", (s) => s.get(id));
  if (!rec) throw new Error("not found");
  const blob = rec.original || (rec.kind === "pdf" ? rec.blob : null);
  if (!blob) throw new Error("The original file was not kept for this note. Use Save lesson file, or add the file again.");
  const ext = rec.kind === "pdf" ? ".pdf" : ".docx";
  return { blob, filename: rec.originalName || `${String(rec.name || "document").replace(/[^\w\- ]+/g, "").trim() || "document"}${ext}` };
}
export async function hasOriginal(id) {
  const rec = await run("readonly", (s) => s.get(id));
  return !!(rec && (rec.original || rec.kind === "pdf"));
}

export async function exportNote(id) {
  const rec = await run("readonly", (s) => s.get(id));
  if (!rec) throw new Error("not found");
  const out = { format: "medvr-lesson", version: 1, name: rec.name, kind: rec.kind, views: rec.views || [] };
  if (rec.kind === "html") {
    out.html = rec.html;
    if (rec.original) { out.original = await b64(rec.original); out.originalName = rec.originalName || ""; }
  } else if (rec.kind === "pdf") out.data = await b64(rec.blob);
  else {
    out.pages = [];
    for (const b of rec.blobs) out.pages.push({ type: b.type || "image/png", data: await b64(b) });
  }
  return { blob: new Blob([JSON.stringify(out)], { type: "application/json" }), filename: `${String(rec.name || "lesson").replace(/[^\w\- ]+/g, "").trim().replace(/\s+/g, "-") || "lesson"}.medvr` };
}

export async function addNote({ files, notesText, name }) {
  const list = Array.from(files || []);
  const rec = { id: uid(), createdAt: new Date().toISOString() };
  if (list.length === 1 && isLesson(list[0])) {
    let j;
    try { j = JSON.parse(await list[0].text()); } catch { throw new Error("That lesson file looks damaged."); }
    if (!j || j.format !== "medvr-lesson") throw new Error("That is not an Ossevia lesson file.");
    const views = Array.isArray(j.views) ? j.views.slice(0, 500).filter((v) => v && typeof v.phrase === "string" && typeof v.conceptId === "string") : [];
    Object.assign(rec, { name: titleFrom(j.name, "Lesson"), kind: j.kind, views });
    if (j.kind === "html") {
      rec.html = cleanHtml(j.html);
      if (typeof j.original === "string" && j.original) {
        rec.original = unb64(j.original, "application/vnd.openxmlformats-officedocument.wordprocessingml.document");
        rec.originalName = String(j.originalName || "").slice(0, 150) || undefined;
      }
    }
    else if (j.kind === "pdf" && typeof j.data === "string") rec.blob = unb64(j.data, "application/pdf");
    else if (j.kind === "images" && Array.isArray(j.pages) && j.pages.length) {
      rec.blobs = j.pages.slice(0, 200).map((p) => unb64(p.data, /^image\/(jpeg|png|webp)$/.test(p.type) ? p.type : "image/png"));
      rec.pages = rec.blobs.length;
    } else throw new Error("That lesson file has no readable content.");
  } else if (notesText && String(notesText).trim()) {
    Object.assign(rec, { name: titleFrom(name, "My notes"), kind: "html", html: notesToHtml(String(notesText).slice(0, 400000)) });
  } else {
    if (!list.length) throw new Error("Choose a file or type some notes.");
    if (list.some((f) => f.size > MAX_BYTES)) throw new Error("That file is over 25 MB. Please use a smaller one.");
    if (list.every(isImage)) {
      const sorted = list.slice().sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
      Object.assign(rec, { name: titleFrom(name || (sorted.length === 1 ? sorted[0].name : ""), "Pictures"), kind: "images", blobs: sorted.map((f) => new Blob([f], { type: f.type || "image/png" })), pages: sorted.length });
    } else if (list.length !== 1) {
      throw new Error("Add one PDF or Word file at a time (several files at once must all be pictures).");
    } else if (isPdf(list[0])) {
      Object.assign(rec, { name: titleFrom(name || list[0].name, "Document"), kind: "pdf", blob: new Blob([list[0]], { type: "application/pdf" }), originalName: list[0].name });
    } else if (isDocx(list[0])) {
      const mammoth = await import("mammoth/mammoth.browser.js");
      const { value } = await (mammoth.default || mammoth).convertToHtml({ arrayBuffer: await list[0].arrayBuffer() });
      Object.assign(rec, { name: titleFrom(name || list[0].name, "Document"), kind: "html", html: value || "<p>(This Word file has no text.)</p>", original: new Blob([list[0]], { type: list[0].type || "application/vnd.openxmlformats-officedocument.wordprocessingml.document" }), originalName: list[0].name });
    } else if (/\.(txt|md)$/i.test(list[0].name) || list[0].type.startsWith("text/")) {
      Object.assign(rec, { name: titleFrom(name || list[0].name, "Notes"), kind: "html", html: notesToHtml((await list[0].text()).slice(0, 400000)) });
    } else {
      throw new Error("That file type is not supported. Use a PDF, Word (.docx), text file, or pictures.");
    }
  }
  await run("readwrite", (s) => s.put(rec));
  return getNote(rec.id);
}

// The words of a note (typed or Word notes only: a PDF or pictures have no text to read here).
export async function getNoteText(id) {
  const rec = await run("readonly", (s) => s.get(id));
  if (!rec || rec.kind !== "html") return null;
  const d = new DOMParser().parseFromString(`<body>${rec.html}</body>`, "text/html");
  d.querySelectorAll("li,p,h1,h2,h3,h4,h5,h6,tr,br,div").forEach((n) => n.append("\n\n"));
  return (d.body.textContent || "").replace(/[ \t]+/g, " ").replace(/\n\s*\n\s*/g, "\n\n").trim();
}
// A note as bytes to copy into a live lecture (typed/Word notes and PDFs only).
export async function getShareable(id) {
  const rec = await run("readonly", (s) => s.get(id));
  if (!rec) throw new Error("not found");
  if (rec.kind === "html") return { name: rec.name, kind: "html", body: new Blob([rec.html], { type: "text/html" }) };
  if (rec.kind === "pdf") return { name: rec.name, kind: "pdf", body: rec.blob };
  throw new Error("Pictures cannot be shared in a live lecture yet. Use a Word file, a PDF or typed notes.");
}
// Phrase -> 3D view list made by "Make 3D-ready" (kept with the note and in its lesson file).
export async function getViews(id) {
  const rec = await run("readonly", (s) => s.get(id));
  return (rec && Array.isArray(rec.views) ? rec.views : []).filter((v) => v && v.phrase && v.conceptId);
}
export async function setViews(id, views) {
  const rec = await run("readonly", (s) => s.get(id));
  if (!rec) throw new Error("not found");
  rec.views = views;
  await run("readwrite", (s) => s.put(rec));
}

export async function deleteNote(id) {
  await run("readwrite", (s) => s.delete(id));
}
