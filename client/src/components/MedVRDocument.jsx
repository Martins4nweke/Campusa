import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { getToken } from "../lib/staffApi.js";
import { reportStaleBuild } from "../lib/staleBuild.js";
import * as studyNotes from "../lib/studyNotes.js";
import { studyApi, getStudyUser } from "../lib/studyApi.js";
import { meetingDocsApi } from "../lib/meetingDocs.js";
import { locate, place, scroller } from "../lib/docPointer.js";
import { isPrepareMode, staffMake3d, MAKE_3D_READY } from "../lib/prepareMode.js";

// A document shown in the live lecture's left pane, beside the 3D lab: a PDF (page by page), pictures
// (one per page), or a Word file / typed notes (one readable page that scrolls). The lecturer turns pages
// or scrolls; students' screens follow (the lab sends { id, page, scroll } with its view messages). Each
// device downloads the document once, so the text is sharp and following it costs almost no data.

// The PDF reader (pdf.js) is large, so it is fetched only the first time a PDF is opened.
let pdfjsLoading;
function loadPdfjs() {
  pdfjsLoading ??= Promise.all([import("pdfjs-dist"), import("pdfjs-dist/build/pdf.worker.min.mjs?url")])
    .then(([pdfjs, worker]) => {
      pdfjs.GlobalWorkerOptions.workerSrc = worker.default;
      return pdfjs;
    })
    .catch((e) => {
      pdfjsLoading = undefined; // try again next time (after a reload it loads from the new version)
      reportStaleBuild();
      throw e;
    });
  return pdfjsLoading;
}

const BASE = import.meta.env.VITE_API_URL || "/api";
const docCache = new Map(); // id -> Promise<document with signed url(s)>

// Ossevia Study has no lecture: its notes live in the browser (lib/studyNotes.js) and use this special id.
export const STUDY_ID = "study";

export function fetchDocument(id, { lectureId, attendanceId }) {
  if (lectureId === STUDY_ID) {
    if (!docCache.has(id)) docCache.set(id, studyNotes.getNote(id).catch((e) => { docCache.delete(id); throw e; }));
    return docCache.get(id);
  }
  if (!lectureId && String(attendanceId || "").startsWith("study-live:")) {
    // A student in an Ossevia Study live lecture: the note the lecturer shared, kept on the server for the lecture.
    const code = String(attendanceId).slice(11);
    const key = `${code}/${id}`;
    if (!docCache.has(key)) {
      docCache.set(
        key,
        studyApi.liveNote(code, id).then((n) => {
          const base = { id: n.id, name: n.name, kind: n.kind };
          if (n.kind === "pdf") return { ...base, url: `${BASE}/study/live/${encodeURIComponent(code)}/note/${encodeURIComponent(id)}?file=1` };
          return { ...base, url: URL.createObjectURL(new Blob([n.html || ""], { type: "text/plain" })) };
        }).catch((e) => {
          docCache.delete(key);
          throw e;
        })
      );
    }
    return docCache.get(key);
  }
  if (!lectureId && String(attendanceId || "").startsWith("meeting:")) {
    // Document share in a meeting (2026-11-17): fetched with the meeting's room key.
    const code = String(attendanceId).slice(8);
    const key = `meeting:${code}/${id}`;
    if (!docCache.has(key)) docCache.set(key, meetingDocsApi.get(code, id).then((j) => j.document).catch((e) => { docCache.delete(key); throw e; }));
    return docCache.get(key);
  }
  if (!docCache.has(id)) {
    const url = lectureId ? `${BASE}/staff/lectures/${lectureId}/documents/${id}` : `${BASE}/lectures/attendance/${attendanceId}/documents/${id}`;
    docCache.set(
      id,
      fetch(url, lectureId ? { headers: { Authorization: `Bearer ${getToken()}` } } : undefined)
        .then((r) => (r.ok ? r.json() : Promise.reject(new Error("not found"))))
        .then((j) => j.document)
        .catch((e) => {
          docCache.delete(id);
          throw e;
        })
    );
  }
  return docCache.get(id);
}

export async function listDocuments(lectureId) {
  if (lectureId === STUDY_ID) return studyNotes.listNotes();
  const r = await fetch(`${BASE}/staff/lectures/${lectureId}/documents`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "Could not load the documents.");
  return j.documents || [];
}

export async function uploadDocument(lectureId, { files, notesText, name }) {
  if (lectureId === STUDY_ID) {
    const d = await studyNotes.addNote({ files, notesText, name });
    docCache.set(d.id, Promise.resolve(d));
    return d;
  }
  const fd = new FormData();
  for (const f of files || []) fd.append("files", f);
  if (notesText) fd.append("notesText", notesText);
  if (name) fd.append("name", name);
  const r = await fetch(`${BASE}/staff/lectures/${lectureId}/documents`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body: fd });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || "The upload did not work.");
  docCache.set(j.document.id, Promise.resolve(j.document));
  return j.document;
}

export async function removeDocument(lectureId, id) {
  if (lectureId === STUDY_ID) {
    await studyNotes.deleteNote(id);
    docCache.delete(id);
    return;
  }
  await fetch(`${BASE}/staff/lectures/${lectureId}/documents/${id}`, { method: "DELETE", headers: { Authorization: `Bearer ${getToken()}` } });
  docCache.delete(id);
}

// Word and typed notes become HTML on the server; it is cleaned again here before it is shown:
// only plain document tags, pictures embedded in the file or on https, and https links.
const KEEP = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "STRONG", "B", "EM", "I", "U", "UL", "OL", "LI", "TABLE", "THEAD", "TBODY", "TR", "TD", "TH", "BR", "IMG", "A", "SPAN", "SUP", "SUB", "BLOCKQUOTE", "PRE", "CODE", "HR"]);
const DROP = new Set(["SCRIPT", "STYLE", "IFRAME", "OBJECT", "EMBED", "FORM", "INPUT", "BUTTON", "LINK", "META", "SVG", "MATH", "TEMPLATE"]);
function cleanHtml(html) {
  const doc = new DOMParser().parseFromString(`<div>${html}</div>`, "text/html");
  const walk = (node) => {
    for (const el of [...node.children]) {
      if (DROP.has(el.tagName)) {
        el.remove();
        continue;
      }
      walk(el);
      if (!KEEP.has(el.tagName)) {
        el.replaceWith(...el.childNodes);
        continue;
      }
      for (const a of [...el.attributes]) {
        const v = a.value.trim();
        const ok =
          (el.tagName === "IMG" && a.name === "src" && /^(data:image\/(png|jpe?g|gif|webp);|https:)/i.test(v)) ||
          (el.tagName === "IMG" && a.name === "alt") ||
          (el.tagName === "A" && a.name === "href" && /^https:/i.test(v)) ||
          ((el.tagName === "TD" || el.tagName === "TH") && (a.name === "colspan" || a.name === "rowspan"));
        if (!ok) el.removeAttribute(a.name);
      }
      if (el.tagName === "A") {
        el.setAttribute("target", "_blank");
        el.setAttribute("rel", "noopener noreferrer");
      }
    }
  };
  const root = doc.body.firstElementChild;
  walk(root);
  return root.innerHTML;
}

// ---- Words in the note and structures in 3D (lecturer only) ----
// Tap a sentence in the note: the 3D lab shows what it names, as the strip above does. Tap a structure in 3D: the
// note scrolls to where it is named. Nothing here moves on students' screens: the highlights are drawn only on the
// lecturer's device, and the scroll that a jump causes is not sent to students (see `quiet`).
const BLOCK_SEL = ".medvr-doc h1, .medvr-doc h2, .medvr-doc h3, .medvr-doc h4, .medvr-doc p, .medvr-doc li, .medvr-doc td, .medvr-doc th";
const norm = (t) => t.replace(/\s+/g, " ").trim();
/** A PDF page's text with line ends turned into spaces, except after a short line that is not a sentence (a heading): "¶". Same length. */
function pdfFlat(text) {
  const lines = text.split("\n");
  let out = "";
  lines.forEach((ln, i) => {
    out += ln;
    if (i === lines.length - 1) return;
    const t = ln.trim();
    const head = t.length > 0 && t.length < 60 && !/[.!?;:,]$/.test(t) && /^[A-Z0-9•▪●]/.test((lines[i + 1] || "").trim());
    out += head ? "¶" : " ";
  });
  return out;
}
/** Sentences of a text with their positions: cut after . ! ? ; : and at bullets (same cuts as the strip uses). */
// The word under a tap, with its neighbours, so one sentence naming several structures shows the one tapped.
function wordsAt(text, pos) {
  const re = /[A-Za-z][A-Za-z'’-]*/g;
  const ws = [];
  let m;
  while ((m = re.exec(text))) ws.push({ w: m[0], s: m.index, e: m.index + m[0].length });
  let i = ws.findIndex((x) => pos >= x.s && pos <= x.e);
  if (i < 0) return null;
  return { word: ws[i].w, prev: i > 0 ? ws[i - 1].w : "", next: i + 1 < ws.length ? ws[i + 1].w : "" };
}

/** Stage 63a: where each underlined part sits in a sentence (offsets in the sentence as written). With no parts given,
 *  the whole sentence. */
function partSpans(sentence, parts) {
  if (!Array.isArray(parts) || !parts.length) return [[0, sentence.length]];
  const out = [];
  for (const p of [...new Set(parts)]) {
    if (!p || !p.trim()) continue;
    const re = new RegExp(escapeRe(p.trim()), "gi");
    let m;
    while ((m = re.exec(sentence))) {
      if (!m[0].length) break;
      out.push([m.index, m.index + m[0].length]);
    }
  }
  return out.length ? out : [[0, sentence.length]];
}

export function sentenceSpans(text) {
  const out = [];
  const re = /(?<=[.!?;:])\s+|\s*[•▪●¶]\s*/g;
  let last = 0;
  const push = (a, b) => {
    const raw = text.slice(a, b);
    const t = raw.trim();
    if (t.length > 3) {
      const lead = raw.length - raw.trimStart().length;
      out.push({ s: a + lead, e: a + lead + t.length, t });
    }
  };
  let m;
  while ((m = re.exec(text))) {
    push(last, m.index);
    last = m.index + m[0].length;
  }
  push(last, text.length);
  return out;
}
const GENERIC_FIRST = /^(anterior|posterior|superior|inferior|lateral|medial|middle|deep|superficial|internal|external|long|short|great|greater|lesser|common|left|right|first|second|third|upper|lower|major|minor|proper|accessory)$/i;
/** How the note might name a structure: "Biceps brachii muscle (right)" -> biceps brachii muscle, biceps brachii, biceps. */
export function nameVariants(name) {
  const full = String(name || "").replace(/\s*\((left|right)\)\s*$/i, "").replace(/\s*\([^)]*\)/g, "").trim();
  const bare = full.replace(/\s+(muscle|nerve|artery|vein|ligament|bone|tendon)$/i, "");
  const out = new Set([full, bare]);
  const w = bare.split(/\s+/);
  if (w.length >= 2) out.add(w.slice(0, 2).join(" "));
  if (w.length >= 2 && w[0].length >= 6 && !GENERIC_FIRST.test(w[0])) out.add(w[0]);
  return [...out].filter((x) => x.length >= 4).sort((a, b) => b.length - a.length);
}
const escapeRe = (x) => x.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
const termRe = (term) => new RegExp(`\\b${escapeRe(term)}s?\\b`, "gi");
function setHL(name, ranges) {
  try {
    if (typeof CSS === "undefined" || !CSS.highlights || typeof Highlight === "undefined") return;
    if (!ranges?.length) CSS.highlights.delete(name);
    else {
      const h = new Highlight(...ranges);
      h.priority = { "medvr-hit": 1, "medvr-known": 2, "medvr-found": 3 }[name] ?? 0; // stage 63a: the parts' underline shows over the tapped sentence's
      CSS.highlights.set(name, h);
    }
  } catch {
    /* no highlighting in this browser: tapping still works */
  }
}
function rangeIn(block, s, e) {
  const w = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  const r = document.createRange();
  let pos = 0;
  let started = false;
  let n;
  while ((n = w.nextNode())) {
    const len = n.nodeValue.length;
    if (!started && s < pos + len) {
      r.setStart(n, s - pos);
      started = true;
    }
    if (started && e <= pos + len) {
      r.setEnd(n, e - pos);
      return r;
    }
    pos += len;
  }
  return null;
}
const leafBlocks = (root) => [...root.querySelectorAll(BLOCK_SEL)].filter((b) => !b.querySelector(BLOCK_SEL));
const topIn = (el, root) => el.getBoundingClientRect().top - root.getBoundingClientRect().top + root.scrollTop;

const READING_CSS = `
.medvr-doc { font: 16px/1.6 system-ui, sans-serif; color: #1d2433; }
.medvr-doc h1, .medvr-doc h2, .medvr-doc h3 { line-height: 1.25; margin: 1em 0 0.4em; }
.medvr-doc h1 { font-size: 1.6em; } .medvr-doc h2 { font-size: 1.35em; } .medvr-doc h3 { font-size: 1.15em; }
.medvr-doc p { margin: 0 0 0.8em; } .medvr-doc ul, .medvr-doc ol { margin: 0 0 0.8em 1.3em; padding: 0; }
.medvr-doc table { border-collapse: collapse; margin: 0 0 1em; } .medvr-doc td, .medvr-doc th { border: 1px solid #cfd5dd; padding: 4px 8px; vertical-align: top; }
.medvr-doc td p, .medvr-doc th p { margin: 0; } .medvr-doc img { max-width: 100%; height: auto; }
::highlight(medvr-known) { text-decoration: underline solid #000 3px; text-underline-offset: 3px; }
::highlight(medvr-hit) { text-decoration: underline solid #000 3px; text-underline-offset: 3px; } /* stage 79: the tapped sentence, the same bold line (not dotted) */
::highlight(medvr-found) { text-decoration: underline double #000 2px; text-underline-offset: 3px; }
`;

// A PDF as one long scroll: every page fills the pane's width, one under the other, so the lecturer just
// scrolls from page to page. Pages are drawn when they come near the screen (long PDFs stay quick).
// Students follow the scroll position (as a fraction of the whole document, so screen sizes don't matter).
function PdfPages({ url, scroll, isLecturer, onScroll, onPageText, onFail, onNoteTap, known, controlRef, quiet }) {
  const wrapRef = useRef(null);
  const [pdf, setPdf] = useState(null);
  const [sizes, setSizes] = useState([]); // page width/height ratios
  const [error, setError] = useState(null);
  const [width, setWidth] = useState(0);
  const [current, setCurrent] = useState(1);
  const [marks, setMarks] = useState({ hit: null, found: null, known: {} }); // rectangles over the pages (lecturer only)
  useEffect(() => {
    let live = true;
    let task;
    setPdf(null);
    loadPdfjs()
      .then((pdfjs) => {
        if (!live) return undefined;
        task = pdfjs.getDocument({ url });
        return task.promise;
      })
      .then(async (p) => {
        if (!live || !p) return;
        const ratios = [];
        for (let i = 1; i <= p.numPages; i++) {
          const vp = (await p.getPage(i)).getViewport({ scale: 1 });
          ratios.push(vp.height / vp.width);
        }
        if (!live) return;
        setSizes(ratios);
        setPdf(p);
      })
      .catch((e) => {
        if (!live) return;
        // Say why in the console (for support), and let the view fetch a fresh link once (links expire).
        console.error("[lecture-doc] PDF could not be opened:", e?.name || "", e?.message || e);
        if (onFail?.(e)) return;
        setError("This PDF could not be opened.");
      });
    return () => {
      live = false;
      task?.destroy();
    };
  }, [url]);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    const ro = new ResizeObserver(() => setWidth(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  // Students follow the lecturer's scroll position.
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || isLecturer || scroll == null) return;
    el.scrollTop = scroll * Math.max(0, el.scrollHeight - el.clientHeight);
  }, [scroll, isLecturer, width, sizes]);
  // Lecturer: when the document moves (lab opened or closed), carry on from the same place.
  const restored = useRef(false);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || !isLecturer || restored.current || !sizes.length || !width || !scroll) return;
    restored.current = true;
    requestAnimationFrame(() => {
      el.scrollTop = scroll * Math.max(0, el.scrollHeight - el.clientHeight);
    });
  }, [isLecturer, sizes, width, scroll]);

  // The text of a page with where each piece sits (PDF units), read once.
  const infoRef = useRef(new Map());
  const getInfo = useCallback(
    (n) => {
      if (!pdf) return Promise.resolve(null);
      const c = infoRef.current;
      if (!c.has(n)) {
        c.set(
          n,
          (async () => {
            const p = await pdf.getPage(n);
            const vp = p.getViewport({ scale: 1 });
            const tc = await p.getTextContent();
            let text = "";
            const items = [];
            for (const it of tc.items) {
              if (it.str === undefined) continue;
              const start = text.length;
              text += (it.str || "") + (it.hasEOL ? "\n" : " ");
              const tr = it.transform;
              items.push({ start, end: start + (it.str || "").length, x: tr[4], y: tr[5], w: it.width || 0, h: it.height || Math.abs(tr[3]) || 10 });
            }
            return { text, items, w: vp.width, h: vp.height };
          })().catch(() => null)
        );
      }
      return c.get(n);
    },
    [pdf]
  );
  // The rectangles (in per cent of the page) that cover characters s..e of a page's text.
  const rectsOf = (info, s, e) =>
    info.items
      .filter((it) => it.end > s && it.start < e && it.end > it.start)
      .map((it) => {
        // Only the part of a line that the sentence covers (by character count: close enough for a highlight).
        const len = it.end - it.start;
        const fa = Math.max(0, s - it.start) / len;
        const fb = Math.min(len, e - it.start) / len;
        return { l: ((it.x + it.w * fa) / info.w) * 100, t: ((info.h - it.y - it.h * 0.95) / info.h) * 100, w: (it.w * (fb - fa) / info.w) * 100, h: ((it.h * 1.2) / info.h) * 100 };
      });

  // Lecturer: the text of the page in view, so the 3D lab can offer the views it mentions.
  useEffect(() => {
    if (!pdf || !onPageText) return undefined;
    let live = true;
    const t = setTimeout(() => {
      getInfo(current).then((info) => {
        if (!live || !info) return;
        onPageText({ key: `p${current}`, label: `page ${current}`, text: pdfFlat(info.text).replace(/¶/g, "\n\n") });
      });
    }, 350);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [pdf, current, onPageText, getInfo]);
  // Lecturer: bold marks under the sentences that have a 3D view (this page and its neighbours).
  useEffect(() => {
    if (!pdf || !onNoteTap) return undefined;
    let live = true;
    (async () => {
      const next = {};
      if (known?.size) {
        for (const n of [current - 1, current, current + 1]) {
          if (n < 1 || n > sizes.length) continue;
          const info = await getInfo(n);
          if (!info) continue;
          const rects = [];
          for (const sp of sentenceSpans(pdfFlat(info.text))) {
            if (!known.has(norm(sp.t))) continue;
            for (const [s0, e0] of partSpans(sp.t, known.get?.(norm(sp.t)))) rects.push(...rectsOf(info, sp.s + s0, sp.s + e0));
          }
          next[n] = rects;
        }
      }
      if (live) setMarks((m) => ({ ...m, known: next }));
    })();
    return () => {
      live = false;
    };
  }, [pdf, known, current, sizes.length, onNoteTap, getInfo]);
  // Lecturer taps a sentence.
  const tapAt = useCallback(
    async (n, fx, fy) => {
      if (!onNoteTap) return;
      const info = await getInfo(n);
      if (!info) return;
      const px = fx * info.w;
      const py = info.h - fy * info.h;
      let best = null;
      let bd = 1e9;
      for (const it of info.items) {
        if (it.end <= it.start) continue;
        const dx = px < it.x ? it.x - px : px > it.x + it.w ? px - it.x - it.w : 0;
        const dy = py < it.y - it.h * 0.3 ? it.y - it.h * 0.3 - py : py > it.y + it.h * 1.1 ? py - it.y - it.h * 1.1 : 0;
        const d = dx + dy * 2;
        if (d < bd) {
          bd = d;
          best = it;
        }
      }
      if (!best || bd > best.h * 1.2) return;
      const sp = sentenceSpans(pdfFlat(info.text)).find((x) => best.start >= x.s && best.start <= x.e);
      if (!sp) return;
      setMarks((m) => ({ ...m, hit: { page: n, rects: rectsOf(info, sp.s, sp.e) } }));
      const flat = pdfFlat(info.text);
      const at = Math.round(best.start + Math.min(1, Math.max(0, (px - best.x) / (best.w || 1))) * (best.end - best.start));
      onNoteTap(norm(sp.t), { ...(wordsAt(flat, at) || {}), offset: norm(flat.slice(sp.s, at)).length });
    },
    [onNoteTap, getInfo]
  );
  // Lecturer taps a structure in 3D: scroll to where the note names it (and go on to the next mention when tapped again).
  const layout = useRef({});
  // Zoom (A- / A+ above the page number) is each viewer's own, like the text size of a Word note.
  const [zoom, setZoom] = useState(() => {
    try {
      const z = Number(window.localStorage.getItem("medvr-pdf-zoom"));
      return z >= 0.7 && z <= 2.5 ? z : 1;
    } catch {
      return 1;
    }
  });
  const keepFrac = useRef(null);
  const changeZoom = (d) => {
    const el = wrapRef.current;
    if (el && el.scrollHeight > el.clientHeight) keepFrac.current = el.scrollTop / (el.scrollHeight - el.clientHeight);
    setZoom((z) => {
      const n = Math.min(2.5, Math.max(0.7, Math.round((z + d) * 20) / 20));
      try {
        window.localStorage.setItem("medvr-pdf-zoom", String(n));
      } catch {
        /* just not remembered */
      }
      return n;
    });
  };
  useLayoutEffect(() => {
    const el = wrapRef.current;
    if (el && keepFrac.current != null) el.scrollTop = keepFrac.current * (el.scrollHeight - el.clientHeight);
    keepFrac.current = null;
  }, [zoom]);
  const pageW = Math.max(100, Math.min(width - 36, 1150)) * zoom; // full width, but not wider than a comfortable reading size
  layout.current = { pageW, sizes, current };
  const findRef = useRef({ key: "", list: [], i: -1, term: "" });
  useEffect(() => {
    if (!controlRef || !pdf) return undefined;
    controlRef.current = {
      find: async (name) => {
        const variants = nameVariants(name);
        if (!variants.length) return null;
        const fr = findRef.current;
        const key = variants.join("|");
        if (fr.key !== key) {
          fr.key = key;
          fr.list = [];
          fr.i = -1;
          fr.term = "";
          for (const term of variants) {
            const re = termRe(term);
            const list = [];
            for (let n = 1; n <= pdf.numPages; n++) {
              const info = await getInfo(n);
              if (!info) continue;
              const text = pdfFlat(info.text);
              let m;
              re.lastIndex = 0;
              while ((m = re.exec(text))) list.push({ n, s: m.index, e: m.index + m[0].length });
            }
            if (list.length) {
              fr.list = list;
              fr.term = term;
              break;
            }
          }
        }
        if (!fr.list.length) return { total: 0 };
        if (fr.i < 0) {
          const k = fr.list.findIndex((x) => x.n >= layout.current.current);
          fr.i = k < 0 ? 0 : k;
        } else fr.i = (fr.i + 1) % fr.list.length;
        const hit = fr.list[fr.i];
        const info = await getInfo(hit.n);
        const rects = rectsOf(info, hit.s, hit.e);
        setMarks((m) => ({ ...m, found: { page: hit.n, rects } }));
        const { pageW: pw, sizes: sz } = layout.current;
        let y = 12;
        for (let k = 0; k < hit.n - 1; k++) y += pw * sz[k] + 12;
        y += ((rects[0]?.t ?? 0) / 100) * pw * sz[hit.n - 1];
        if (quiet) quiet.current = Date.now() + 1500;
        wrapRef.current?.scrollTo({ top: Math.max(0, y - 90), behavior: "smooth" });
        return { total: fr.list.length, i: fr.i + 1, term: fr.term };
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef, pdf, getInfo, quiet]);

  const last = useRef(0);
  return (
    <div
      ref={wrapRef}
      data-pdf-scroll=""
      onScroll={(e) => {
        const el = e.currentTarget;
        const frac = el.scrollHeight > el.clientHeight ? el.scrollTop / (el.scrollHeight - el.clientHeight) : 0;
        // Which page is in the middle of the screen (for the page number).
        let y = 0;
        const mid = el.scrollTop + el.clientHeight / 2;
        for (let i = 0; i < sizes.length; i++) {
          y += pageW * sizes[i] + 12;
          if (mid < y) {
            setCurrent(i + 1);
            break;
          }
        }
        if (!isLecturer) return;
        if (quiet && quiet.current > Date.now()) return; // a jump to a structure's place is for the lecturer only
        const now = Date.now();
        if (now - last.current < 120) return;
        last.current = now;
        onScroll?.(frac);
      }}
      style={{ position: "absolute", inset: 0, overflowY: isLecturer ? "auto" : "hidden", overflowX: "auto", background: "#3a3f47", padding: "12px 12px 40px", textAlign: "center" }}
    >
      {error && <p style={{ color: "#fff" }}>{error}</p>}
      {pdf &&
        sizes.map((r, i) => (
          <PdfPageCanvas
            key={i}
            pdf={pdf}
            number={i + 1}
            width={pageW}
            height={pageW * r}
            root={wrapRef}
            marks={isLecturer ? { known: marks.known[i + 1], hit: marks.hit?.page === i + 1 ? marks.hit.rects : null, found: marks.found?.page === i + 1 ? marks.found.rects : null } : null}
            onTap={isLecturer && onNoteTap ? tapAt : undefined}
          />
        ))}
      {pdf && (
        <span style={{ position: "sticky", bottom: 0, float: "right", display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 4 }}>
          <span style={{ display: "inline-flex", gap: 4 }}>
            {[["A−", "Smaller pages", -0.15], ["A+", "Larger pages", 0.15]].map(([t, label, d]) => (
              <button key={t} type="button" onClick={() => changeZoom(d)} aria-label={label} title={label} style={{ minWidth: 38, height: 32, borderRadius: 6, border: "1px solid rgba(255,255,255,0.5)", background: "rgba(10,22,24,0.85)", color: "#fff", cursor: "pointer", fontSize: 15, fontWeight: 700 }}>
                {t}
              </button>
            ))}
          </span>
          <span style={{ background: "rgba(10,22,24,0.75)", color: "#fff", padding: "3px 9px", borderRadius: 6, fontSize: 12 }}>
            Page {current} / {sizes.length}
          </span>
        </span>
      )}
    </div>
  );
}

function PdfPageCanvas({ pdf, number, width, height, root, marks, onTap }) {
  const ref = useRef(null);
  const [near, setNear] = useState(false);
  useEffect(() => {
    const el = ref.current;
    if (!el) return undefined;
    const io = new IntersectionObserver((es) => es.some((x) => x.isIntersecting) && setNear(true), { root: root.current, rootMargin: "800px 0px" });
    io.observe(el);
    return () => io.disconnect();
  }, [root]);
  useEffect(() => {
    if (!near || !width) return undefined;
    let live = true;
    let render;
    pdf.getPage(number).then((p) => {
      if (!live) return;
      const base = p.getViewport({ scale: 1 });
      // Sharper text: draw each page at about twice the screen's pixel density (small type in lecture notes stays
      // crisp on ordinary 1x laptop screens and on projectors), but keep a page under ~9 million pixels so long
      // documents stay light on phones.
      const dpr = window.devicePixelRatio || 1;
      const fit = width / base.width;
      const want = fit * Math.min(3, Math.max(2, dpr * 1.5));
      const cap = Math.sqrt(9e6 / (base.width * base.height));
      const vp = p.getViewport({ scale: Math.min(want, cap) });
      const c = ref.current;
      if (!c) return;
      c.width = Math.floor(vp.width);
      c.height = Math.floor(vp.height);
      render = p.render({ canvasContext: c.getContext("2d"), viewport: vp });
      render.promise.catch(() => {});
    });
    return () => {
      live = false;
      render?.cancel();
    };
  }, [near, pdf, number, width]);
  const box = (r, i, style) => <span key={i} style={{ position: "absolute", left: `${r.l}%`, top: `${r.t}%`, width: `${r.w}%`, height: `${r.h}%`, pointerEvents: "none", ...style }} />;
  return (
    <div
      data-ptr-page={number}
      style={{ position: "relative", width, height, margin: "0 auto 12px", background: "#fff", boxShadow: "0 2px 10px rgba(0,0,0,0.35)", cursor: onTap ? "pointer" : undefined }}
      onClick={
        onTap
          ? (e) => {
              if (window.getSelection()?.toString()) return;
              const b = e.currentTarget.getBoundingClientRect();
              onTap(number, (e.clientX - b.left) / b.width, (e.clientY - b.top) / b.height);
            }
          : undefined
      }
    >
      <canvas ref={ref} style={{ display: "block", width, height, imageRendering: "auto" }} />
      {/* stage 63a: black underlines only (no colour), so the marks show for everyone, including people who see colour poorly */}
      {marks?.known?.map((r, i) => box(r, "k" + i, { borderBottom: "3px solid #000" }))}
      {marks?.hit?.map((r, i) => box(r, "h" + i, { borderBottom: "3px solid #000", transform: "translateY(5px)" }))}
      {marks?.found?.map((r, i) => box(r, "f" + i, { borderBottom: "4px double #000" }))}
    </div>
  );
}

function HtmlDoc({ url, scroll, isLecturer, onScroll, onPageText, onNoteTap, known, controlRef, quiet }) {
  const restoredHtml = useRef(false);
  const boxRef = useRef(null);
  const [html, setHtml] = useState(null);
  // Text size: each person sets their own (Word files and notes reflow; students are not moved by the lecturer's choice).
  const [zoom, setZoom] = useState(() => {
    try {
      const z = Number(window.localStorage.getItem("medvr-note-zoom"));
      return z >= 0.8 && z <= 3 ? z : 1;
    } catch {
      return 1;
    }
  });
  const changeZoom = (d) =>
    setZoom((z) => {
      const n = Math.min(3, Math.max(0.8, Math.round((z + d) * 10) / 10));
      try {
        window.localStorage.setItem("medvr-note-zoom", String(n));
      } catch {
        /* just not remembered */
      }
      return n;
    });
  useEffect(() => {
    let live = true;
    fetch(url)
      .then((r) => r.text())
      .then((t) => live && setHtml(cleanHtml(t)))
      .catch(() => live && setHtml("<p>This document could not be opened.</p>"));
    return () => {
      live = false;
    };
  }, [url]);
  // Students follow the lecturer's scroll position (as a fraction of the document, so screen sizes don't matter).
  useEffect(() => {
    const el = boxRef.current;
    if (!el || scroll == null || !html) return;
    if (isLecturer) {
      // Lecturer: only once, to carry on from the same place when the document moves.
      if (restoredHtml.current) return;
      restoredHtml.current = true;
    }
    el.scrollTop = scroll * Math.max(0, el.scrollHeight - el.clientHeight);
  }, [scroll, html, isLecturer]);
  const last = useRef(0);
  // Lecturer: the text now on screen (headings, paragraphs, list items, table cells), for the 3D lab.
  const textTimer = useRef(null);
  const reportText = useCallback(() => {
    const el = boxRef.current;
    if (!el || !onPageText) return;
    clearTimeout(textTimer.current);
    textTimer.current = setTimeout(() => {
      const top = el.scrollTop;
      const bottom = top + el.clientHeight;
      const blocks = leafBlocks(el);
      let first = -1;
      const parts = [];
      blocks.forEach((b, i) => {
        const y = topIn(b, el);
        if (y + b.offsetHeight >= top && y <= bottom) {
          if (first < 0) first = i;
          parts.push(b.textContent || "");
        }
      });
      const heading = blocks.slice(0, first + 1).reverse().find((b) => /^H[1-4]$/.test(b.tagName));
      // One blank line between blocks, so a heading never runs into the sentence after it.
      onPageText({ key: `b${first}`, label: heading ? heading.textContent.trim().slice(0, 40) : "this part", text: parts.join("\n\n") });
    }, 400);
  }, [onPageText]);
  useEffect(() => {
    if (html != null) reportText();
    return () => clearTimeout(textTimer.current);
  }, [html, reportText, zoom]);
  // Lecturer: bold underline under the sentences that have a 3D view.
  useEffect(() => {
    const el = boxRef.current;
    if (!isLecturer || !onNoteTap || !el || html == null) return undefined;
    const ranges = [];
    if (known?.size) {
      for (const b of leafBlocks(el)) {
        const text = (b.textContent || "").replace(/\n/g, " ");
        for (const sp of sentenceSpans(text)) {
          if (!known.has(norm(sp.t))) continue;
          // stage 63a: each part that opens something gets its own underline; a sentence with no parts listed, all of it
          for (const [s0, e0] of partSpans(sp.t, known.get?.(norm(sp.t)))) {
            const r = rangeIn(b, sp.s + s0, sp.s + e0);
            if (r) ranges.push(r);
          }
        }
      }
    }
    setHL("medvr-known", ranges);
    return () => setHL("medvr-known", []);
  }, [html, known, isLecturer, onNoteTap, zoom]);
  useEffect(
    () => () => {
      setHL("medvr-hit", []);
      setHL("medvr-found", []);
    },
    []
  );
  // Lecturer taps a structure in 3D: scroll to where the note names it (again: the next place).
  const findRef = useRef({ key: "", list: [], i: -1, term: "" });
  useEffect(() => {
    if (!controlRef) return undefined;
    controlRef.current = {
      find: async (name) => {
        const el = boxRef.current;
        const variants = nameVariants(name);
        if (!el || !variants.length) return null;
        const fr = findRef.current;
        const key = variants.join("|");
        if (fr.key !== key) {
          fr.key = key;
          fr.list = [];
          fr.i = -1;
          fr.term = "";
          for (const term of variants) {
            const re = termRe(term);
            const list = [];
            for (const b of leafBlocks(el)) {
              const text = (b.textContent || "").replace(/\n/g, " ");
              let m;
              re.lastIndex = 0;
              while ((m = re.exec(text))) list.push({ b, s: m.index, e: m.index + m[0].length });
            }
            if (list.length) {
              fr.list = list;
              fr.term = term;
              break;
            }
          }
        }
        if (!fr.list.length) return { total: 0 };
        if (fr.i < 0) {
          const k = fr.list.findIndex((x) => topIn(x.b, el) >= el.scrollTop - 10);
          fr.i = k < 0 ? 0 : k;
        } else fr.i = (fr.i + 1) % fr.list.length;
        const hit = fr.list[fr.i];
        const r = rangeIn(hit.b, hit.s, hit.e);
        setHL("medvr-found", r ? [r] : []);
        if (quiet) quiet.current = Date.now() + 1500;
        el.scrollTo({ top: Math.max(0, topIn(hit.b, el) - 80), behavior: "smooth" });
        return { total: fr.list.length, i: fr.i + 1, term: fr.term };
      },
    };
    return () => {
      controlRef.current = null;
    };
  }, [controlRef, quiet]);
  // Lecturer taps a sentence in the note.
  function tap(e) {
    if (!isLecturer || !onNoteTap) return;
    if (window.getSelection()?.toString()) return; // selecting text, not tapping
    let node;
    let off;
    if (document.caretPositionFromPoint) {
      const c = document.caretPositionFromPoint(e.clientX, e.clientY);
      node = c?.offsetNode;
      off = c?.offset;
    } else if (document.caretRangeFromPoint) {
      const r = document.caretRangeFromPoint(e.clientX, e.clientY);
      node = r?.startContainer;
      off = r?.startOffset;
    }
    if (!node) return;
    const elm = node.nodeType === 3 ? node.parentElement : node;
    const block = elm?.closest?.("p,li,td,th,h1,h2,h3,h4");
    if (!block || !boxRef.current?.contains(block)) return;
    const range = document.createRange();
    range.setStart(block, 0);
    range.setEnd(node, off);
    const pos = range.toString().length;
    const text = (block.textContent || "").replace(/\n/g, " ");
    const sp = sentenceSpans(text).find((x) => pos >= x.s && pos <= x.e);
    if (!sp) return;
    const hr = rangeIn(block, sp.s, sp.e);
    setHL("medvr-hit", hr ? [hr] : []);
    onNoteTap(norm(sp.t), { ...(wordsAt(text, pos) || {}), offset: norm(text.slice(sp.s, pos)).length });
  }
  const [pg, setPg] = useState({ cur: 1, total: 1 });
  const measurePg = useCallback(() => {
    const el = boxRef.current;
    if (!el) return;
    const pageH = Math.max(300, (el.clientWidth - 52) * (11 / 8.5)); // a Letter page at this width
    const total = Math.max(1, Math.ceil((el.scrollHeight - 36) / pageH));
    const cur = Math.min(total, Math.floor((el.scrollTop + el.clientHeight * 0.35) / pageH) + 1);
    setPg((p) => (p.cur === cur && p.total === total ? p : { cur, total }));
  }, []);
  useEffect(() => {
    measurePg();
  }, [html, zoom, measurePg]);
  const small = { width: 22, height: 20, borderRadius: 5, padding: 0, border: "1px solid rgba(0,0,0,0.25)", background: "rgba(255,255,255,0.92)", color: "#1d2433", cursor: "pointer", fontSize: 11, fontWeight: 700 };
  return (
    <div
      ref={boxRef}
      onScroll={(e) => {
        reportText();
        measurePg();
        if (!isLecturer) return;
        if (quiet && quiet.current > Date.now()) return; // a jump to a structure's place is for the lecturer only
        const el = e.currentTarget;
        const now = Date.now();
        if (now - last.current < 150) return;
        last.current = now;
        onScroll?.(el.scrollHeight > el.clientHeight ? el.scrollTop / (el.scrollHeight - el.clientHeight) : 0);
      }}
      onClick={tap}
      style={{ position: "absolute", inset: 0, overflowY: isLecturer ? "auto" : "hidden", background: "#fff", padding: "18px 26px", cursor: isLecturer && onNoteTap ? "pointer" : undefined }}
    >
      <style>{READING_CSS}</style>
      {html == null ? <p>Opening...</p> : <div className="medvr-doc" style={{ fontSize: 16 * zoom }} dangerouslySetInnerHTML={{ __html: html }} />}
      {(
        <span style={{ position: "sticky", bottom: 4, float: "right", marginRight: -20, display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }} onClick={(e) => e.stopPropagation()}>
          <span style={{ display: "inline-flex", gap: 4 }}>
          <button type="button" style={small} onClick={() => changeZoom(-0.1)} aria-label="Smaller text" title="Smaller text">A−</button>
          <button type="button" style={small} onClick={() => changeZoom(0.1)} aria-label="Larger text" title="Larger text">A+</button>
          </span>
          <span style={{ background: "rgba(10,22,24,0.75)", color: "#fff", padding: "1px 6px", borderRadius: 5, fontSize: 10 }} title="Estimated from the length of the note">
            Page {pg.cur} / {pg.total}
          </span>
        </span>
      )}
    </div>
  );
}

function DocError({ text, onRetry }) {
  return (
    <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", gap: 12, alignItems: "center", justifyContent: "center", color: "#fff", textAlign: "center", padding: 16 }}>
      <span>{text}</span>
      <button type="button" onClick={onRetry} style={{ padding: "8px 16px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.5)", background: "transparent", color: "#fff", cursor: "pointer", fontSize: 15 }}>
        Try again
      </button>
    </div>
  );
}

/** One document, at the page (or scroll position) the lecturer is on. */
// The red pointer over a document (2026-11-17). pointer = { on, spot, onSpot }:
//   presenter (on): the page place under the mouse (or finger) goes to onSpot about 12 times a second, and again when
//   the document scrolls under a still mouse; null when the mouse leaves. Nothing covers the document, so the wheel,
//   arrow keys and Page Up / Down keep scrolling (the arrow keys work for the presenter even when the mouse is
//   elsewhere on the screen).
//   viewers: spot = { p | b, x, y, at } from the presenter, drawn on the same place of the same page; gone 3 s after
//   the presenter stops moving.
function PointerLayer({ rootRef, pointer, presenter }) {
  const on = !!pointer.on && presenter;
  const send = useRef(pointer.onSpot);
  send.current = pointer.onSpot;
  const [mine, setMine] = useState(null);
  const [pos, setPos] = useState(null);
  useEffect(() => {
    const root = rootRef.current;
    if (!on || !root) return undefined;
    let at = null;
    let last = 0;
    let timer = null;
    const emit = (force) => {
      if (!at) return;
      const s = locate(root, at.x, at.y);
      setMine(s ? { ...s, at: Date.now() } : null);
      const now = Date.now();
      clearTimeout(timer);
      if (force || now - last >= 80) {
        last = now;
        send.current?.(s);
      } else timer = setTimeout(() => emit(true), 80 - (now - last)); // the last place is always sent
    };
    const move = (e) => {
      at = { x: e.clientX, y: e.clientY };
      emit(false);
    };
    const leave = (e) => {
      if (e.pointerType === "touch") return; // a lifted finger leaves the dot where it was (it fades)
      at = null;
      clearTimeout(timer);
      setMine(null);
      send.current?.(null);
    };
    const scrolled = () => emit(false);
    root.addEventListener("pointermove", move);
    root.addEventListener("pointerdown", move);
    root.addEventListener("pointerleave", leave);
    root.addEventListener("scroll", scrolled, true);
    root.classList.add("doc-ptr-on");
    return () => {
      root.removeEventListener("pointermove", move);
      root.removeEventListener("pointerdown", move);
      root.removeEventListener("pointerleave", leave);
      root.removeEventListener("scroll", scrolled, true);
      root.classList.remove("doc-ptr-on");
      clearTimeout(timer);
      setMine(null);
      send.current?.(null);
    };
  }, [on, rootRef]);

  // Presenter: arrow keys and Page Up / Down scroll the document wherever the mouse is (pictures turn pages above).
  useEffect(() => {
    if (!presenter) return undefined;
    const key = (e) => {
      const t = e.target;
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey) return;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      const root = rootRef.current;
      if (!root || !root.offsetParent) return;
      const sc = scroller(root);
      if (!sc || sc.contains(document.activeElement)) return; // the browser scrolls a focused document itself
      const step = { ArrowDown: 60, ArrowUp: -60, PageDown: sc.clientHeight * 0.9, PageUp: -sc.clientHeight * 0.9 }[e.key];
      if (step == null) return;
      e.preventDefault();
      sc.scrollBy({ top: step }); // at once: a smooth scroll is cut short by the page-position updates
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [presenter, rootRef]);

  // Keep the dot on its word while pages scroll, zoom or load; hide it 3 s after the last move.
  const spot = on ? mine : presenter ? null : pointer.spot;
  useEffect(() => {
    if (!spot) {
      setPos(null);
      return undefined;
    }
    let raf = 0;
    const tick = () => {
      if (Date.now() - (spot.at || 0) > 3000) {
        setPos(null);
        return;
      }
      const p = place(rootRef.current, spot);
      setPos((o) => (o && p && Math.abs(o.left - p.left) < 0.5 && Math.abs(o.top - p.top) < 0.5 ? o : p));
      raf = requestAnimationFrame(tick);
    };
    tick();
    return () => cancelAnimationFrame(raf);
  }, [spot, rootRef]);

  return (
    <>
      <style>{`.doc-ptr-on, .doc-ptr-on * { touch-action: none; } .doc-ptr-on { cursor: crosshair; }`}</style>
      {pos && <span className="doc-ptr-dot" aria-hidden="true" style={{ position: "absolute", left: pos.left, top: pos.top, zIndex: 6, width: 16, height: 16, margin: "-8px 0 0 -8px", borderRadius: "50%", background: "#e11d2a", boxShadow: "0 0 0 4px rgba(225,29,42,.25), 0 0 12px rgba(225,29,42,.7)", pointerEvents: "none" }} />}
    </>
  );
}

export function DocumentView({ docState, lectureId, attendanceId, isLecturer, onChange, onPageText, onNoteTap, known, controlRef, pointer }) {
  const rootRef = useRef(null); // red pointer (2026-11-17)
  const quiet = useRef(0); // until when the lecturer's scrolling is not sent to students (a jump to a structure's place)
  const [doc, setDoc] = useState(null);
  const [error, setError] = useState(null);
  // A failed PDF is retried once with a fresh download link (links expire; a network blip passes); after that
  // the lecturer gets a "Try again" button.
  const [attempt, setAttempt] = useState(0);
  const id = docState?.id;
  const retry = useCallback(() => {
    if (id) docCache.delete(id);
    if (id && String(attendanceId || "").startsWith("meeting:")) docCache.delete(`meeting:${String(attendanceId).slice(8)}/${id}`);
    setAttempt((a) => a + 1);
  }, [id, attendanceId]);
  const onPdfFail = useCallback(() => {
    if (attempt > 0) return false;
    retry();
    return true;
  }, [attempt, retry]);
  useEffect(() => {
    if (!id) return undefined;
    let live = true;
    setDoc(null);
    setError(null);
    fetchDocument(id, { lectureId: isLecturer ? lectureId : undefined, attendanceId })
      .then((d) => live && setDoc(d))
      .catch(() => live && setError("This document could not be opened."));
    return () => {
      live = false;
    };
  }, [id, lectureId, attendanceId, isLecturer, attempt]);
  const pages = doc?.kind === "images" ? doc.urls.length : 1;
  const page = Math.min(Math.max(1, docState?.page || 1), Math.max(1, pages));
  const go = useCallback((p) => onChange?.({ ...docState, page: Math.min(Math.max(1, p), Math.max(1, pages)), scroll: 0 }), [docState, pages, onChange]);

  // Lecturer: arrow keys and Page Up / Down turn pages (not while typing in a box).
  useEffect(() => {
    if (!isLecturer || !doc || doc.kind !== "images") return undefined;
    const key = (e) => {
      const t = e.target;
      if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
      if (e.key === "ArrowRight" || e.key === "PageDown" || e.key === "ArrowDown") go(page + 1);
      else if (e.key === "ArrowLeft" || e.key === "PageUp" || e.key === "ArrowUp") go(page - 1);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, [isLecturer, doc, page, go]);

  if (error) return <DocError text={error} onRetry={retry} />;
  if (!doc) return <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#cbd5d4" }}>Opening the document...</div>;
  const navBtn = { width: 34, height: 30, borderRadius: 6, border: "1px solid rgba(255,255,255,0.3)", background: "rgba(10,22,24,0.75)", color: "#fff", cursor: "pointer", fontSize: 15 };
  return (
    <div ref={rootRef} style={{ position: "absolute", inset: 0 }}>
      {pointer && <PointerLayer rootRef={rootRef} pointer={pointer} presenter={isLecturer} />}
      {doc.kind === "pdf" && <PdfPages key={`${doc.url}#${attempt}`} url={doc.url} scroll={docState?.scroll} isLecturer={isLecturer} onScroll={(f) => onChange?.({ ...docState, scroll: f })} onPageText={onPageText} onFail={onPdfFail} onNoteTap={onNoteTap} known={known} controlRef={controlRef} quiet={quiet} />}
      {doc.kind === "images" && (
        <div style={{ position: "absolute", inset: 0, background: "#3a3f47", display: "flex", alignItems: "center", justifyContent: "center" }}>
          <img data-ptr-page={page} src={doc.urls[page - 1]} alt={`${doc.name}, page ${page}`} style={{ maxWidth: "100%", maxHeight: "100%", objectFit: "contain", background: "#fff" }} />
        </div>
      )}
      {doc.kind === "html" && <HtmlDoc url={doc.url} scroll={docState?.scroll} isLecturer={isLecturer} onScroll={(f) => onChange?.({ ...docState, scroll: f })} onPageText={onPageText} onNoteTap={onNoteTap} known={known} controlRef={controlRef} quiet={quiet} />}
      {doc.kind === "images" && pages > 0 && (
        <div style={{ position: "absolute", left: "50%", bottom: 8, transform: "translateX(-50%)", display: "flex", alignItems: "center", gap: 6, zIndex: 2 }}>
          {isLecturer && <button type="button" style={navBtn} onClick={() => go(page - 1)} disabled={page <= 1} aria-label="Previous page">◀</button>}
          <span style={{ background: "rgba(10,22,24,0.75)", color: "#fff", padding: "4px 10px", borderRadius: 6, fontSize: 13 }}>
            {page} / {pages}
          </span>
          {isLecturer && <button type="button" style={navBtn} onClick={() => go(page + 1)} disabled={page >= pages} aria-label="Next page">▶</button>}
        </div>
      )}
    </div>
  );
}

/** Lecturer's strip above the left pane: what to show there, and adding documents. */
export function DocumentPicker({ lectureId, current, onPick, noneLabel = "Shared screen or whiteboard", extra = null }) {
  const [docs, setDocs] = useState([]);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [pasting, setPasting] = useState(false);
  const [text, setText] = useState("");
  const fileRef = useRef(null);
  const refresh = useCallback(() => {
    listDocuments(lectureId).then(setDocs).catch(() => setDocs([]));
  }, [lectureId]);
  useEffect(() => {
    refresh();
  }, [refresh]);

  async function add(payload) {
    setBusy(true);
    setNote("Uploading...");
    try {
      const d = await uploadDocument(lectureId, payload);
      setNote("");
      refresh();
      onPick({ id: d.id, page: 1, scroll: 0 });
    } catch (e) {
      setNote(e.message);
    } finally {
      setBusy(false);
    }
  }
  const sel = { padding: "4px 8px", border: "1px solid var(--border)", borderRadius: 8, background: "var(--paper)", color: "var(--ink)", fontSize: 13, maxWidth: 220 };
  const small = { fontSize: 13, padding: "4px 10px" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, padding: "6px 8px", background: "var(--surface)", borderBottom: "1px solid var(--border)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <label style={{ fontSize: 13, color: "var(--ink-soft)", display: "flex", alignItems: "center", gap: 6 }}>
          Show
          <select value={current?.id || ""} onChange={(e) => onPick(e.target.value ? { id: e.target.value, page: 1, scroll: 0 } : null)} style={sel}>
            <option value="">{noneLabel}</option>
            {docs.map((d) => (
              <option key={d.id} value={d.id}>
                {d.name}
              </option>
            ))}
          </select>
        </label>
        <button type="button" className="btn" style={small} disabled={busy} onClick={() => fileRef.current?.click()} title={lectureId === STUDY_ID ? "PDF, Word (.docx), pictures, text, or an Ossevia lesson file (.medvr)" : "PDF, Word (.docx), pictures or a text file"}>
          Add document
        </button>
        <button type="button" className="btn" style={small} disabled={busy} onClick={() => setPasting((v) => !v)}>
          Paste notes
        </button>
        {current?.id && lectureId === STUDY_ID && (
          <button
            type="button"
            className="btn"
            style={small}
            disabled={busy}
            title="Download the Word or PDF file exactly as you uploaded it"
            onClick={async () => {
              try {
                const { blob, filename } = await studyNotes.exportOriginal(current.id);
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = filename;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 2000);
              } catch (e) {
                setNote(e.message);
              }
            }}
          >
            Download original
          </button>
        )}
        {current?.id && lectureId === STUDY_ID && (
          <button
            type="button"
            className="btn"
            style={small}
            disabled={busy}
            title="Save this note as a lesson file you can share or open on another device"
            onClick={async () => {
              try {
                const { blob, filename } = await studyNotes.exportNote(current.id);
                const a = document.createElement("a");
                a.href = URL.createObjectURL(blob);
                a.download = filename;
                a.click();
                setTimeout(() => URL.revokeObjectURL(a.href), 2000);
              } catch (e) {
                setNote(e.message);
              }
            }}
          >
            Save lesson file
          </button>
        )}
        {current?.id && (
          <button
            type="button"
            className="btn"
            style={small}
            disabled={busy}
            onClick={async () => {
              const d = docs.find((x) => x.id === current.id);
              if (!d || !window.confirm(`Remove "${d.name}" from this lecture?`)) return;
              await removeDocument(lectureId, d.id);
              onPick(null);
              refresh();
            }}
          >
            Remove
          </button>
        )}
        <input
          ref={fileRef}
          type="file"
          hidden
          multiple
          accept={`.pdf,.docx,.txt,.md,image/jpeg,image/png,image/webp${lectureId === STUDY_ID ? ",.medvr" : ""}`}
          onChange={(e) => {
            const files = [...(e.target.files || [])];
            e.target.value = "";
            if (files.length) add({ files });
          }}
        />
        {note && <span style={{ fontSize: 12, color: note === "Uploading..." ? "var(--ink-soft)" : "var(--flag)" }}>{note}</span>}
        {extra && <span style={{ marginLeft: "auto", display: "flex", gap: 6 }}>{extra}</span>}
      </div>
      {pasting && (
        <form
          onSubmit={(e) => {
            e.preventDefault();
            if (!text.trim()) return;
            add({ notesText: text, name: text.trim().split("\n")[0].replace(/^#+\s*/, "").slice(0, 60) || "Lecture notes" }).then(() => {
              setText("");
              setPasting(false);
            });
          }}
          style={{ display: "flex", flexDirection: "column", gap: 6 }}
        >
          <textarea
            value={text}
            onChange={(e) => setText(e.target.value)}
            rows={5}
            placeholder={"Paste or type your notes. Tips: # Heading, - bullet point, **bold**."}
            style={{ width: "100%", padding: 8, border: "1px solid var(--border)", borderRadius: 8, fontSize: 13, background: "var(--paper)", color: "var(--ink)" }}
          />
          <div style={{ display: "flex", gap: 6 }}>
            <button type="submit" className="btn primary" style={small} disabled={busy || !text.trim()}>
              Show these notes
            </button>
            <button type="button" className="btn" style={small} onClick={() => setPasting(false)}>
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}

// A lecture document filling the lecture area (3D lab closed). Lecturer: the picker on top and a Close button.
export function DocumentStage({ docState, onDoc, lectureId, attendanceId, isLecturer, onClose, pointer, tools }) {
  return (
    <>
      {isLecturer && (
        <DocumentPicker
          lectureId={lectureId}
          current={docState}
          onPick={onDoc}
          noneLabel="Choose a document..."
          extra={
            tools || onClose ? (
              <>
                {tools}
                {onClose && (
                  <button type="button" className="btn" style={{ fontSize: 13, padding: "4px 10px" }} onClick={onClose}>
                    Close document
                  </button>
                )}
              </>
            ) : null
          }
        />
      )}
      <div style={{ position: "relative", flex: 1, minHeight: 0 }}>
        {docState?.id ? (
          <DocumentView docState={docState} lectureId={lectureId} attendanceId={attendanceId} isLecturer={isLecturer} onChange={onDoc} pointer={pointer} />
        ) : (
          <div style={{ height: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 24, textAlign: "center", color: "#e6ecec", fontSize: 15 }}>
            Choose a document above, or add one (PDF, Word, pictures or pasted notes).
          </div>
        )}
      </div>
    </>
  );
}
