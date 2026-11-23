// Thesis format checker, package 2 (2026-11-23): the automatic fix. Writes a corrected copy of the student's Word
// file. Only formatting changes: margins, paper size, page numbers, fonts, sizes, line spacing, alignment, heading
// looks, chapter labels, caption wording/numbering/position, reference spacing and indent, highlighting, empty
// headings, and asking Word to update the table of contents. The student's words are never changed (the only text
// touched is a chapter label, a caption's label and number, and the matching "Table 2.1" mentions in the text).
// With "tracked" on, every change is a tracked change in Word, so it can be accepted or rejected one by one.
import { DOMParser, XMLSerializer } from "@xmldom/xmldom";
import { checkThesis } from "./check.js";
import { chapterLabelFor } from "./rules.js";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const R = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
export const FIX_GROUPS = ["page", "pagenum", "body", "headings", "tables", "labels", "captions", "refs", "highlight", "empty", "toc", "linenums"];

// Word is strict about the order of these elements.
const RPR_ORDER = ["w:rStyle", "w:rFonts", "w:b", "w:bCs", "w:i", "w:iCs", "w:caps", "w:smallCaps", "w:strike", "w:dstrike", "w:outline", "w:shadow", "w:emboss", "w:imprint", "w:noProof", "w:snapToGrid", "w:vanish", "w:webHidden", "w:color", "w:spacing", "w:w", "w:kern", "w:position", "w:sz", "w:szCs", "w:highlight", "w:u", "w:effect", "w:bdr", "w:shd", "w:fitText", "w:vertAlign", "w:rtl", "w:cs", "w:em", "w:lang", "w:eastAsianLayout", "w:specVanish", "w:oMath", "w:rPrChange"];
const PPR_ORDER = ["w:pStyle", "w:keepNext", "w:keepLines", "w:pageBreakBefore", "w:framePr", "w:widowControl", "w:numPr", "w:suppressLineNumbers", "w:pBdr", "w:shd", "w:tabs", "w:suppressAutoHyphens", "w:kinsoku", "w:wordWrap", "w:overflowPunct", "w:topLinePunct", "w:autoSpaceDE", "w:autoSpaceDN", "w:bidi", "w:adjustRightInd", "w:snapToGrid", "w:spacing", "w:ind", "w:contextualSpacing", "w:mirrorIndents", "w:suppressOverlap", "w:jc", "w:textDirection", "w:textAlignment", "w:textboxTightWrap", "w:outlineLvl", "w:divId", "w:cnfStyle", "w:rPr", "w:sectPr", "w:pPrChange"];
const SECT_ORDER = ["w:headerReference", "w:footerReference", "w:footnotePr", "w:endnotePr", "w:type", "w:pgSz", "w:pgMar", "w:paperSrc", "w:pgBorders", "w:lnNumType", "w:pgNumType", "w:cols", "w:formProt", "w:vAlign", "w:noEndnote", "w:titlePg", "w:textDirection", "w:bidi", "w:rtlGutter", "w:docGrid", "w:printerSettings", "w:sectPrChange"];
const SETTINGS_AFTER_UPDATEFIELDS = ["w:hdrShapeDefaults", "w:footnotePr", "w:endnotePr", "w:compat", "w:docVars", "w:rsids", "m:mathPr", "w:attachedSchema", "w:themeFontLang", "w:clrSchemeMapping", "w:doNotIncludeSubdocsInStats", "w:doNotAutoCompressPictures", "w:forceUpgrade", "w:captions", "w:readModeInkLockDown", "w:smartTagType", "sl:schemaLibrary", "w:shapeDefaults", "w:doNotEmbedSmartTags", "w:decimalSymbol", "w:listSeparator"];

const kids = (el) => {
  const out = [];
  for (let n = el?.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) out.push(n);
  return out;
};
const kid = (el, name) => kids(el).find((k) => k.nodeName === name) || null;
const KEYWORDS_RE = /^\s*key\s*-?\s*words?\s*[:\-–]/i;
const SIZES = { A4: [11906, 16838], Letter: [12240, 15840] };
const JC = { justify: "both", left: "left", center: "center", right: "right" };

// Manuscripts (2026-11-23): pass label (a function that marks the main text as region "chapter", e.g. the manuscript
// checker) and manuscript: true. Then a null font, size, spacing or alignment in rules.text.body means "leave as is",
// existing page numbers are left alone, and "linenums" adds continuous line numbers.
export async function fixDocx(model, rules, { groups = FIX_GROUPS, tracked = false, now = new Date(), label = null, manuscript = false } = {}) {
  const { zip, docRoot, body, rels, parseXml } = model.files;
  const doc = docRoot.ownerDocument;
  const want = new Set(groups);
  if (label) label(model);
  else checkThesis(model, rules, { now }); // labels each paragraph: heading, caption, region, chapter, front section
  const P = model.paragraphs;
  const done = {}; // group -> count of changes
  const notes = []; // what couldn't be done
  const count = (g, n = 1) => (done[g] = (done[g] || 0) + n);
  let revId = 900000;
  const stamp = now.toISOString().replace(/\.\d+Z$/, "Z");
  const changedR = new Set(), changedP = new Set();

  const mk = (name, attrs = {}) => {
    const e = doc.createElementNS(name.startsWith("w:") ? W : R, name);
    for (const [k, v] of Object.entries(attrs)) e.setAttributeNS(k.startsWith("r:") ? R : k.startsWith("xml:") ? "http://www.w3.org/XML/1998/namespace" : W, k, String(v));
    return e;
  };
  function place(parent, child, order) {
    const i = order.indexOf(child.nodeName);
    const after = kids(parent).find((c) => order.indexOf(c.nodeName) > i);
    if (after) parent.insertBefore(child, after);
    else parent.appendChild(child);
    return child;
  }
  function ensure(parent, name, order) {
    return kid(parent, name) || place(parent, mk(name), order);
  }
  const pPrOf = (pEl) => kid(pEl, "w:pPr") || pEl.insertBefore(mk("w:pPr"), pEl.firstChild);
  const rPrOf = (rEl) => kid(rEl, "w:rPr") || rEl.insertBefore(mk("w:rPr"), rEl.firstChild);
  const revAttrs = () => ({ "w:id": revId++, "w:author": "Varsitor format fix", "w:date": stamp });

  // tracked formatting: keep a copy of the old properties the first time an element is changed
  function trackR(rPr) {
    if (!tracked || changedR.has(rPr)) return;
    changedR.add(rPr);
    if (kid(rPr, "w:rPrChange")) return;
    const ch = mk("w:rPrChange", revAttrs());
    const old = mk("w:rPr");
    for (const c of kids(rPr)) old.appendChild(c.cloneNode(true));
    ch.appendChild(old);
    rPr.appendChild(ch);
  }
  function trackP(pPr) {
    if (!tracked || changedP.has(pPr)) return;
    changedP.add(pPr);
    if (kid(pPr, "w:pPrChange")) return;
    const ch = mk("w:pPrChange", revAttrs());
    const old = mk("w:pPr");
    for (const c of kids(pPr)) if (!["w:rPr", "w:sectPr", "w:pPrChange"].includes(c.nodeName)) old.appendChild(c.cloneNode(true));
    ch.appendChild(old);
    pPr.appendChild(ch);
  }

  function runsOf(pEl) {
    const out = [];
    (function walk(el) {
      for (const c of kids(el)) {
        const n = c.nodeName;
        if (n === "w:pPr" || n === "w:del" || n === "w:moveFrom") continue;
        if (n === "w:r") out.push(c);
        else walk(c); // hyperlink, ins, smartTag, sdt, fldSimple...
      }
    })(pEl);
    return out;
  }
  const textRuns = (pEl) => runsOf(pEl).filter((r) => kids(r).some((c) => c.nodeName === "w:t"));

  // ---- run and paragraph setters (return true if something changed)
  function setFont(r, font) {
    const rPr = rPrOf(r);
    let f = kid(rPr, "w:rFonts");
    const theme = f && (f.getAttribute("w:asciiTheme") || f.getAttribute("w:hAnsiTheme"));
    if (f && !theme && f.getAttribute("w:ascii") === font && f.getAttribute("w:hAnsi") === font) return false;
    trackR(rPr);
    f = f || place(rPr, mk("w:rFonts"), RPR_ORDER);
    for (const a of ["w:asciiTheme", "w:hAnsiTheme", "w:cstheme"]) if (f.getAttribute(a)) f.removeAttribute(a);
    f.setAttributeNS(W, "w:ascii", font);
    f.setAttributeNS(W, "w:hAnsi", font);
    f.setAttributeNS(W, "w:cs", font);
    return true;
  }
  function setSize(r, pt) {
    const rPr = rPrOf(r);
    const v = String(Math.round(pt * 2));
    const sz = kid(rPr, "w:sz");
    if (sz && sz.getAttribute("w:val") === v) return false;
    trackR(rPr);
    for (const n of ["w:sz", "w:szCs"]) ensure(rPr, n, RPR_ORDER).setAttributeNS(W, "w:val", v);
    return true;
  }
  function setOnOff(r, name, on) {
    const rPr = rPrOf(r);
    const e = kid(rPr, name);
    const cur = e ? !/^(0|false|off)$/.test(e.getAttribute("w:val") || "") : null;
    if (cur === on || (cur === null && !on)) return false;
    trackR(rPr);
    const x = ensure(rPr, name, RPR_ORDER);
    if (on) x.removeAttribute("w:val");
    else x.setAttributeNS(W, "w:val", "0");
    return true;
  }
  function setSpacing(pEl, mult) {
    const pPr = pPrOf(pEl);
    const line = String(Math.round(240 * mult));
    const sp = kid(pPr, "w:spacing");
    if (sp && sp.getAttribute("w:line") === line && (sp.getAttribute("w:lineRule") || "auto") === "auto") return false;
    trackP(pPr);
    const x = sp || place(pPr, mk("w:spacing"), PPR_ORDER);
    x.setAttributeNS(W, "w:line", line);
    x.setAttributeNS(W, "w:lineRule", "auto");
    return true;
  }
  function setJc(pEl, align) {
    const pPr = pPrOf(pEl);
    const v = JC[align] || "left";
    const jc = kid(pPr, "w:jc");
    if (jc && jc.getAttribute("w:val") === v) return false;
    trackP(pPr);
    (jc || place(pPr, mk("w:jc"), PPR_ORDER)).setAttributeNS(W, "w:val", v);
    return true;
  }
  function setHanging(pEl) {
    const pPr = pPrOf(pEl);
    const ind = kid(pPr, "w:ind");
    if (ind && ind.getAttribute("w:hanging") === "720" && ind.getAttribute("w:left") === "720") return false;
    trackP(pPr);
    const x = ind || place(pPr, mk("w:ind"), PPR_ORDER);
    for (const a of ["w:firstLine", "w:start"]) if (x.getAttribute(a)) x.removeAttribute(a);
    x.setAttributeNS(W, "w:left", "720");
    x.setAttributeNS(W, "w:hanging", "720");
    return true;
  }

  // Replaces the start of a paragraph's text (a chapter label or a caption's "Table 2.1:"). Works when the old text
  // starts the first text run; returns false otherwise (the student does it in Word).
  function replaceStart(pEl, oldStart, newStart) {
    if (oldStart === newStart) return false;
    const runs = textRuns(pEl);
    let acc = "";
    const parts = [];
    for (const r of runs) {
      for (const t of kids(r).filter((c) => c.nodeName === "w:t")) {
        parts.push({ r, t, from: acc.length, text: t.textContent || "" });
        acc += t.textContent || "";
      }
      if (acc.length >= oldStart.length + 2) break;
    }
    const lead = acc.length - acc.trimStart().length;
    if (acc.slice(lead, lead + oldStart.length) !== oldStart) return false;
    const end = lead + oldStart.length;
    // cut the old text out of the runs that hold it, put the new text in the first one
    const first = parts[0];
    for (const pt of parts) {
      const a = Math.max(0, lead - pt.from), b = Math.min(pt.text.length, end - pt.from);
      if (b <= a) continue;
      const keep = pt.text.slice(0, a) + (pt === first || pt.from <= lead ? "" : "") + pt.text.slice(b);
      if (tracked) {
        // deleted part as a tracked deletion before the run
        const del = mk("w:del", revAttrs());
        const dr = pt.r.cloneNode(true);
        for (const c of kids(dr)) if (c.nodeName !== "w:rPr") dr.removeChild(c);
        const dt = mk("w:delText", { "xml:space": "preserve" });
        dt.appendChild(doc.createTextNode(pt.text.slice(a, b)));
        dr.appendChild(dt);
        del.appendChild(dr);
        pt.r.parentNode.insertBefore(del, pt.r);
      }
      pt.t.textContent = keep;
      pt.t.setAttributeNS("http://www.w3.org/XML/1998/namespace", "xml:space", "preserve");
    }
    const startRun = parts.find((pt) => pt.from + pt.text.length > lead) || first;
    if (tracked) {
      const ins = mk("w:ins", revAttrs());
      const ir = startRun.r.cloneNode(true);
      for (const c of kids(ir)) if (c.nodeName !== "w:rPr") ir.removeChild(c);
      const it = mk("w:t", { "xml:space": "preserve" });
      it.appendChild(doc.createTextNode(newStart));
      ir.appendChild(it);
      ins.appendChild(ir);
      startRun.r.parentNode.insertBefore(ins, startRun.r);
    } else {
      startRun.t.textContent = newStart + startRun.t.textContent;
    }
    return true;
  }

  const isBody = (p) => p.trim && !p.heading && !p.caption && !p.inToc && p.tableIndex == null && p.words >= 8 && !KEYWORDS_RE.test(p.trim) && (p.region === "chapter" || (p.region === "front" && p.frontSection && p.frontSection !== "Title page"));
  const T = rules.text;

  // ---------------- body text
  if (want.has("body")) {
    for (const p of P.filter(isBody)) {
      let c = 0;
      for (const r of textRuns(p.el)) {
        if (T.body.font) c += setFont(r, T.body.font) ? 1 : 0;
        if (T.body.size) c += setSize(r, T.body.size) ? 1 : 0;
      }
      if (p.indLeft < 0.4) {
        if (T.body.spacing) c += setSpacing(p.el, T.body.spacing) ? 1 : 0;
        if (T.body.align) c += setJc(p.el, T.body.align) ? 1 : 0;
      }
      if (c) count("body");
    }
  }
  // ---------------- headings
  if (want.has("headings")) {
    for (const p of P.filter((x) => x.heading && x.heading.level <= 3 && x.region === "chapter" && x.trim)) {
      const h = T.headings[p.heading.level];
      let c = 0;
      for (const r of textRuns(p.el)) {
        c += setFont(r, T.body.font) ? 1 : 0;
        c += setSize(r, h.size) ? 1 : 0;
        c += setOnOff(r, "w:b", h.bold) ? 1 : 0;
        if (h.caps) c += setOnOff(r, "w:caps", true) ? 1 : 0;
      }
      c += setJc(p.el, h.align) ? 1 : 0;
      if (c) count("headings");
    }
  }
  // ---------------- tables
  if (want.has("tables")) {
    for (const p of P.filter((x) => x.tableIndex != null && x.words > 0)) {
      if (p.size >= T.tables.size - 0.25 && p.size <= T.tables.sizeMax + 0.25) continue;
      const target = p.size < T.tables.size ? T.tables.size : T.tables.sizeMax;
      let c = 0;
      for (const r of textRuns(p.el)) c += setSize(r, target) ? 1 : 0;
      if (c) count("tables");
    }
  }
  // ---------------- references
  const refEntries = P.filter((p) => p.region === "refs" && p.trim && p.words >= 3 && !p.heading);
  if (want.has("refs")) {
    for (const p of refEntries) {
      let c = setSpacing(p.el, T.references.spacing) ? 1 : 0;
      if (T.references.hanging && rules.references.style !== "Vancouver") c += setHanging(p.el) ? 1 : 0;
      if (c) count("refs");
    }
  }
  // ---------------- highlighting
  if (want.has("highlight")) {
    for (const p of P.filter((x) => x.highlight)) {
      for (const r of runsOf(p.el)) {
        const rPr = kid(r, "w:rPr");
        const hl = rPr && kid(rPr, "w:highlight");
        if (hl) {
          trackR(rPr);
          rPr.removeChild(hl);
          count("highlight");
        }
      }
    }
  }
  // ---------------- chapter labels
  const chapters = model.paragraphs.filter((p) => p.isChapterLabel);
  if (want.has("labels")) {
    for (const p of chapters) {
      const c = p.chapter;
      if (!c || c.numberedOnly) continue;
      const wantL = chapterLabelFor(rules.terms.chapterLabel, c.n);
      const found = (c.label || "").replace(/[:.\-–—]\s*$/, "").trim();
      if (found === wantL) continue;
      if (replaceStart(p.el, found, wantL)) count("labels");
      else notes.push(`Chapter ${c.n}'s label couldn't be changed automatically; type "${wantL}".`);
    }
  }
  // ---------------- captions
  if (want.has("captions")) {
    const C = rules.captions;
    const sep = C.separator === "none" ? "" : C.separator.trim();
    const blocks = model.blocks;
    const blockOf = new Map();
    blocks.forEach((b, k) => b.kind === "p" && blockOf.set(b.p.i, k));
    const neighbour = (p, dir) => {
      let k = blockOf.get(p.i);
      for (let s = 0; k != null && s < 4; s++) {
        k += dir;
        const b = blocks[k];
        if (!b) return null;
        if (b.kind === "tbl" || b.p.trim || b.p.hasImage) return b;
      }
      return null;
    };
    const seq = { table: new Map(), figure: new Map() };
    const renumber = new Map(); // chapter n (or "all") -> [{ kind, old, neu }]
    for (const p of P.filter((x) => x.caption && x.region !== "appendix" && x.region !== "front")) {
      const kind = p.caption.kind;
      const key = C.numbering === "chapter" ? p.chapter?.n ?? 0 : "all";
      const k = (seq[kind].get(key) || 0) + 1;
      seq[kind].set(key, k);
      const num = C.numbering === "chapter" && p.chapter ? `${p.chapter.n}.${k}` : String(k);
      const label = kind === "table" ? C.table.label : C.figure.label;
      const m = /^(\S+\s*[0-9]+(?:[.\-][0-9]+)*\s*[:.\-–—]?)/.exec(p.trim);
      const oldStart = m ? m[1] : null;
      const newStart = `${label} ${num}${sep === "-" ? " -" : sep}`;
      const same = oldStart && oldStart.replace(/\s+/g, " ") === newStart;
      if (oldStart && !same) {
        if (replaceStart(p.el, oldStart, newStart)) {
          count("captions");
          if (p.caption.num !== num) {
            const list = renumber.get(key) || [];
            list.push({ kind, old: p.caption.num, neu: num });
            renumber.set(key, list);
          }
        } else notes.push(`The caption "${p.trim.slice(0, 40)}" couldn't be changed automatically.`);
      }
      // position: move the caption to the right side of its table or figure
      const pos = kind === "table" ? C.table.position : C.figure.position;
      const isTarget = (b) => b && (kind === "table" ? b.kind === "tbl" : b.kind === "p" && b.p.hasImage);
      const before = neighbour(p, -1), after = neighbour(p, 1);
      const targetEl = (b) => (b.kind === "tbl" ? b.table.el : b.p.el);
      if (pos === "above" && isTarget(before) && !isTarget(after)) {
        targetEl(before).parentNode.insertBefore(p.el, targetEl(before));
        count("captions");
      } else if (pos === "below" && isTarget(after) && !isTarget(before)) {
        const t = targetEl(after);
        t.parentNode.insertBefore(p.el, t.nextSibling);
        count("captions");
      }
    }
    // the text's "Table 3" mentions follow their captions' new numbers
    if (renumber.size) {
      for (const p of P.filter((x) => (x.region === "chapter" || x.region === "unknown") && !x.caption && !x.inToc)) {
        const list = renumber.get(C.numbering === "chapter" ? p.chapter?.n ?? 0 : "all");
        if (!list) continue;
        for (const r of textRuns(p.el)) {
          for (const t of kids(r).filter((c) => c.nodeName === "w:t")) {
            const before = t.textContent || "";
            const after = before.replace(/\b(Table|Tab\.|Figure|Fig\.?)(s?\s*)([0-9]+(?:[.\-][0-9]+)*)\b/g, (all, w, gap, n) => {
              const kind = /^tab/i.test(w) ? "table" : "figure";
              const hit = list.find((x) => x.kind === kind && x.old === n);
              return hit ? `${kind === "table" ? C.table.label : C.figure.label}${gap}${hit.neu}` : all;
            });
            if (after !== before) {
              t.textContent = after;
              count("captions");
            }
          }
        }
      }
    }
  }
  // ---------------- empty headings
  if (want.has("empty")) {
    for (const p of P.filter((x) => x.styleHeading && !x.trim && !x.hasImage)) {
      const pPr = kid(p.el, "w:pPr");
      if (pPr && kid(pPr, "w:sectPr")) continue;
      if (tracked) {
        const rPr = kid(pPrOf(p.el), "w:rPr") || place(pPrOf(p.el), mk("w:rPr"), PPR_ORDER);
        if (!kid(rPr, "w:del")) rPr.appendChild(mk("w:del", revAttrs()));
      } else p.el.parentNode.removeChild(p.el);
      count("empty");
    }
  }

  // ---------------- page size and margins
  const secs = model.sections;
  const twip = (inches) => String(Math.round(inches * 1440));
  if (want.has("page")) {
    const [w, h] = SIZES[rules.page.size];
    for (const s of secs) {
      if (!s.el) continue;
      const pgSz = ensure(s.el, "w:pgSz", SECT_ORDER);
      const pgMar = ensure(s.el, "w:pgMar", SECT_ORDER);
      const before = pgSz.toString() + pgMar.toString();
      pgSz.setAttributeNS(W, "w:w", String(s.landscape ? h : w));
      pgSz.setAttributeNS(W, "w:h", String(s.landscape ? w : h));
      if (!s.landscape) {
        const m = rules.page.margins;
        for (const [a, v] of [["w:top", m.top], ["w:bottom", m.bottom], ["w:left", m.left], ["w:right", m.right]]) pgMar.setAttributeNS(W, a, twip(v));
        pgMar.setAttributeNS(W, "w:gutter", "0");
        for (const [a, v] of [["w:header", "720"], ["w:footer", "720"]]) if (!pgMar.getAttribute(a)) pgMar.setAttributeNS(W, a, v);
      }
      if (pgSz.toString() + pgMar.toString() !== before) count("page");
    }
  }

  // ---------------- page numbers
  const extraParts = new Map(); // zip path -> xml text
  let relsXml = model.files.relsXml;
  let ctXml = zip.file("[Content_Types].xml") ? await zip.file("[Content_Types].xml").async("string") : null;
  // ---------------- line numbers (manuscripts)
  if (want.has("linenums")) {
    for (const s of secs) {
      if (!s.el || kid(s.el, "w:lnNumType")) continue;
      place(s.el, mk("w:lnNumType", { "w:countBy": 1, "w:restart": "continuous" }), SECT_ORDER);
      count("linenums");
    }
  }
  if (manuscript && secs.some((s) => s.pageNumberAt)) want.delete("pagenum"); // a manuscript's own page numbers stay
  if (want.has("pagenum")) {
    const pn = rules.page.pageNumbers;
    const ch1 = chapters[0];
    let sectEls = secs.filter((s) => s.el).map((s) => ({ el: s.el, end: s.endParagraph }));
    // one numbering for everything: put a section break just before Chapter One
    if (ch1 && sectEls.length) {
      const k1 = sectEls.findIndex((s) => s.end >= ch1.i);
      if (k1 === 0 && ch1.i > 0) {
        let prev = null;
        for (let j = ch1.i - 1; j >= 0; j--) if (P[j].tableIndex == null && P[j].el.parentNode === ch1.el.parentNode) { prev = P[j]; break; }
        if (prev) {
          const copy = sectEls[0].el.cloneNode(true);
          for (const c of kids(copy)) if (c.nodeName === "w:pgNumType" || c.nodeName === "w:sectPrChange") copy.removeChild(c);
          place(pPrOf(prev.el), copy, PPR_ORDER);
          sectEls = [{ el: copy, end: prev.i }, ...sectEls];
          count("pagenum");
        } else notes.push("A section break before Chapter One couldn't be added; add one in Word (Layout > Breaks > Next Page).");
      }
      const first = sectEls.findIndex((s) => s.end >= ch1.i);
      sectEls.forEach((s, k) => {
        const t = ensure(s.el, "w:pgNumType", SECT_ORDER);
        const before = t.toString();
        t.setAttributeNS(W, "w:fmt", k < first ? pn.front : pn.main);
        if (k === first) t.setAttributeNS(W, "w:start", "1");
        else if (k === 0) t.setAttributeNS(W, "w:start", "1");
        else if (t.getAttribute("w:start")) t.removeAttribute("w:start");
        if (t.toString() !== before) count("pagenum");
      });
    }
    // position: [vertical, horizontal]
    const [vert, horiz] = pn.position.split("-");
    const wantKind = vert === "top" ? "header" : "footer";
    const jcV = horiz === "center" ? "center" : horiz === "right" ? "right" : "left";
    const refsByKind = { header: new Set(), footer: new Set() };
    for (const s of sectEls) for (const r of kids(s.el)) {
      if (r.nodeName === "w:footerReference") refsByKind.footer.add(r.getAttributeNS(R, "id") || r.getAttribute("r:id"));
      if (r.nodeName === "w:headerReference") refsByKind.header.add(r.getAttributeNS(R, "id") || r.getAttribute("r:id"));
    }
    const loaded = new Map(); // rel id -> { path, root }
    const loadPart = async (id) => {
      if (loaded.has(id)) return loaded.get(id);
      const path = rels.get(id) ? "word/" + rels.get(id) : null;
      const xml = path && zip.file(path) ? await zip.file(path).async("string") : null;
      const v = xml ? { path, root: parseXml(xml).documentElement } : null;
      loaded.set(id, v);
      return v;
    };
    const pageParas = (root) => {
      const out = [];
      const list = root.getElementsByTagName("w:p");
      for (let k = 0; k < list.length; k++) {
        const p = list.item(k);
        if (/\bPAGE\b/.test(p.toString().replace(/NUMPAGES/g, ""))) out.push(p);
      }
      return out;
    };
    let placed = false;
    for (const kind of ["footer", "header"]) {
      for (const id of refsByKind[kind]) {
        const part = await loadPart(id);
        if (!part) continue;
        for (const p of pageParas(part.root)) {
          if (kind === wantKind) {
            // drop leading tabs that pushed the number across, then align it
            for (const r of kids(p)) {
              if (r.nodeName !== "w:r") continue;
              if (kids(r).some((c) => c.nodeName === "w:fldChar" || c.nodeName === "w:instrText")) break;
              for (const c of kids(r)) if (c.nodeName === "w:tab") r.removeChild(c);
            }
            const pPr = kid(p, "w:pPr") || p.insertBefore(part.root.ownerDocument.createElementNS(W, "w:pPr"), p.firstChild);
            let jc = kid(pPr, "w:jc");
            if (!jc) {
              jc = part.root.ownerDocument.createElementNS(W, "w:jc");
              place(pPr, jc, PPR_ORDER);
            }
            if (jc.getAttribute("w:val") !== jcV) {
              jc.setAttributeNS(W, "w:val", jcV);
              count("pagenum");
            }
            part.changed = true;
            placed = true;
          } else {
            // a number at the wrong edge: remove it when the line holds nothing else
            const text = (p.textContent || "").replace(/\s+/g, "");
            if (/^(page)?\d*$/i.test(text)) {
              p.parentNode.removeChild(p);
              part.changed = true;
              count("pagenum");
            } else notes.push(`The page number in the ${kind} shares its line with other text; move it to the ${vert} in Word.`);
          }
        }
      }
    }
    if (!placed && sectEls.length && ctXml) {
      // no page number where the rule wants it: add a header or footer that has one
      const name = `${wantKind}Varsitor${Date.now() % 100000}.xml`;
      const id = `rIdVarsitor${wantKind[0]}${Date.now() % 100000}`;
      const tag = wantKind === "footer" ? "w:ftr" : "w:hdr";
      extraParts.set(
        "word/" + name,
        `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><${tag} xmlns:w="${W}" xmlns:r="${R}"><w:p><w:pPr><w:jc w:val="${jcV}"/></w:pPr><w:r><w:fldChar w:fldCharType="begin"/></w:r><w:r><w:instrText xml:space="preserve"> PAGE </w:instrText></w:r><w:r><w:fldChar w:fldCharType="separate"/></w:r><w:r><w:t>1</w:t></w:r><w:r><w:fldChar w:fldCharType="end"/></w:r></w:p></${tag}>`
      );
      relsXml = relsXml.replace("</Relationships>", `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/${wantKind}" Target="${name}"/></Relationships>`);
      ctXml = ctXml.replace("</Types>", `<Override PartName="/word/${name}" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.${wantKind}+xml"/></Types>`);
      for (const s of sectEls) {
        const refName = wantKind === "footer" ? "w:footerReference" : "w:headerReference";
        for (const r of kids(s.el)) if (r.nodeName === refName && (r.getAttribute("w:type") || "default") === "default") s.el.removeChild(r);
        const ref = mk(refName, { "w:type": "default" });
        ref.setAttributeNS(R, "r:id", id);
        place(s.el, ref, SECT_ORDER);
      }
      count("pagenum");
    }
    for (const [, part] of loaded) if (part?.changed) extraParts.set(part.path, new XMLSerializer().serializeToString(part.root.ownerDocument));
  }

  // ---------------- table of contents: Word updates it when the file is opened
  if (want.has("toc") && P.some((p) => p.fields.some((f) => /^\s*TOC\b/i.test(f)))) {
    const f = zip.file("word/settings.xml");
    if (f) {
      const sdoc = parseXml(await f.async("string"));
      const root = sdoc.documentElement;
      if (!kid(root, "w:updateFields")) {
        const u = sdoc.createElementNS(W, "w:updateFields");
        u.setAttributeNS(W, "w:val", "true");
        const after = kids(root).find((c) => SETTINGS_AFTER_UPDATEFIELDS.includes(c.nodeName));
        if (after) root.insertBefore(u, after);
        else root.appendChild(u);
        extraParts.set("word/settings.xml", new XMLSerializer().serializeToString(sdoc));
      }
      count("toc");
    }
  }

  // ---------------- write the corrected copy
  zip.file("word/document.xml", new XMLSerializer().serializeToString(doc));
  for (const [path, xml] of extraParts) zip.file(path, xml);
  if (relsXml !== model.files.relsXml) zip.file("word/_rels/document.xml.rels", relsXml);
  if (ctXml) zip.file("[Content_Types].xml", ctXml);
  const buffer = await zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
  return { buffer, done, notes };
}
