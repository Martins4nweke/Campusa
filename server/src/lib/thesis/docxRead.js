// Thesis format checker (2026-11-23): reads a Word (.docx) file into a plain model the checker can measure.
// No AI: everything comes from the file's own settings (styles, paragraphs, runs, sections, headers and footers).
// Word does not store page numbers, so each paragraph gets an estimated page ("about page 21") worked out from
// its length, font size, line spacing, the page size and margins, and the page breaks in the file.
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";

const TWIP = 1440; // twips per inch

export class NotADocxError extends Error {}

// Attaches a value that JSON.stringify and object spreads leave out.
const hide = (o, k, v) => (Object.defineProperty(o, k, { value: v, enumerable: false, writable: true }), o);

const kids = (el) => {
  const out = [];
  for (let n = el?.firstChild; n; n = n.nextSibling) if (n.nodeType === 1) out.push(n);
  return out;
};
const kid = (el, name) => kids(el).find((k) => k.nodeName === name) || null;
const attr = (el, name) => (el ? el.getAttribute(name) || el.getAttribute(name.replace(/^w:/, "")) || null : null);
const num = (v) => (v == null || v === "" ? null : Number(v));
const onOff = (el) => {
  if (!el) return null;
  const v = attr(el, "w:val");
  return !(v === "0" || v === "false" || v === "off" || v === "none");
};

function parseXml(text) {
  return new DOMParser({ onError: () => {} }).parseFromString(text, "text/xml");
}

// ---- properties ----
function readRPr(rPr, theme) {
  if (!rPr) return {};
  const o = {};
  const f = kid(rPr, "w:rFonts");
  if (f) {
    const name = attr(f, "w:ascii") || attr(f, "w:hAnsi");
    const th = attr(f, "w:asciiTheme") || attr(f, "w:hAnsiTheme");
    // as in Word, a theme font wins over a named one when both are given
    if (th) o.font = /major/i.test(th) ? theme.major : theme.minor;
    else if (name) o.font = name;
  }
  const sz = kid(rPr, "w:sz");
  if (sz && attr(sz, "w:val")) o.size = Number(attr(sz, "w:val")) / 2;
  const b = kid(rPr, "w:b");
  if (b) o.bold = onOff(b);
  const i = kid(rPr, "w:i");
  if (i) o.italic = onOff(i);
  const caps = kid(rPr, "w:caps");
  if (caps) o.caps = onOff(caps);
  const hl = kid(rPr, "w:highlight");
  if (hl && attr(hl, "w:val") && attr(hl, "w:val") !== "none") o.highlight = true;
  const va = kid(rPr, "w:vertAlign");
  if (va) o.superscript = attr(va, "w:val") === "superscript";
  const vanish = kid(rPr, "w:vanish");
  if (vanish) o.hidden = onOff(vanish);
  return o;
}

function readPPr(pPr) {
  if (!pPr) return {};
  const o = {};
  const sp = kid(pPr, "w:spacing");
  if (sp) {
    if (attr(sp, "w:line") != null) {
      o.line = num(attr(sp, "w:line"));
      o.lineRule = attr(sp, "w:lineRule") || "auto";
    }
    if (attr(sp, "w:before") != null) o.before = num(attr(sp, "w:before"));
    if (attr(sp, "w:after") != null) o.after = num(attr(sp, "w:after"));
  }
  const jc = kid(pPr, "w:jc");
  if (jc) o.jc = attr(jc, "w:val");
  const ind = kid(pPr, "w:ind");
  if (ind) {
    o.indLeft = num(attr(ind, "w:left") ?? attr(ind, "w:start"));
    o.indFirst = num(attr(ind, "w:firstLine"));
    o.indHanging = num(attr(ind, "w:hanging"));
  }
  const ol = kid(pPr, "w:outlineLvl");
  if (ol) o.outline = num(attr(ol, "w:val"));
  if (kid(pPr, "w:numPr")) o.numbered = true;
  const pbb = kid(pPr, "w:pageBreakBefore");
  if (pbb) o.pageBreakBefore = onOff(pbb);
  return o;
}

const clean = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined && v !== null && !(typeof v === "number" && Number.isNaN(v))));

function readStyles(xml, theme) {
  const styles = new Map();
  let defaults = { p: {}, r: {} };
  let defaultPara = null;
  if (!xml) return { styles, defaults, defaultPara, resolve: () => ({ p: {}, r: {} }) };
  const doc = parseXml(xml);
  const root = doc.documentElement;
  const dd = kid(root, "w:docDefaults");
  if (dd) {
    defaults = {
      r: clean(readRPr(kid(kid(dd, "w:rPrDefault"), "w:rPr"), theme)),
      p: clean(readPPr(kid(kid(dd, "w:pPrDefault"), "w:pPr"))),
    };
  }
  for (const s of kids(root)) {
    if (s.nodeName !== "w:style") continue;
    const id = attr(s, "w:styleId");
    const st = {
      id,
      type: attr(s, "w:type"),
      name: attr(kid(s, "w:name"), "w:val") || id,
      basedOn: attr(kid(s, "w:basedOn"), "w:val"),
      p: clean(readPPr(kid(s, "w:pPr"))),
      r: clean(readRPr(kid(s, "w:rPr"), theme)),
    };
    styles.set(id, st);
    if (st.type === "paragraph" && (attr(s, "w:default") === "1" || attr(s, "w:default") === "true")) defaultPara = id;
  }
  const cache = new Map();
  function resolve(id, seen = new Set()) {
    if (!id || !styles.has(id) || seen.has(id)) return { p: {}, r: {}, name: null, headingLevel: null };
    if (cache.has(id)) return cache.get(id);
    seen.add(id);
    const st = styles.get(id);
    const base = resolve(st.basedOn, seen);
    const name = st.name || id;
    const hm = /^heading\s*(\d)$/i.exec(name);
    const out = {
      p: { ...base.p, ...st.p },
      r: { ...base.r, ...st.r },
      name,
      headingLevel: hm ? Number(hm[1]) : st.p.outline != null && st.p.outline < 9 ? st.p.outline + 1 : base.headingLevel,
    };
    if (/^title$/i.test(name)) out.isTitle = true;
    if (/^toc\s*\d|^toc heading$/i.test(name)) out.isToc = true;
    if (/^caption$/i.test(name)) out.isCaption = true;
    cache.set(id, out);
    return out;
  }
  return { styles, defaults, defaultPara, resolve };
}

function readTheme(xml) {
  const theme = { minor: "Calibri", major: "Calibri Light" };
  if (!xml) return theme;
  const mi = /<a:minorFont>\s*<a:latin typeface="([^"]*)"/.exec(xml);
  const ma = /<a:majorFont>\s*<a:latin typeface="([^"]*)"/.exec(xml);
  if (mi && mi[1]) theme.minor = mi[1];
  if (ma && ma[1]) theme.major = ma[1];
  return theme;
}

function readSectPr(sp) {
  const pgSz = kid(sp, "w:pgSz");
  const pgMar = kid(sp, "w:pgMar");
  const pgNum = kid(sp, "w:pgNumType");
  const type = attr(kid(sp, "w:type"), "w:val") || "nextPage";
  const refs = (name) => {
    const o = {};
    for (const r of kids(sp)) if (r.nodeName === name) o[attr(r, "w:type") || "default"] = attr(r, "r:id");
    return o;
  };
  const w = num(attr(pgSz, "w:w")) || 11906;
  const h = num(attr(pgSz, "w:h")) || 16838;
  return {
    widthIn: w / TWIP,
    heightIn: h / TWIP,
    landscape: attr(pgSz, "w:orient") === "landscape" || w > h,
    margins: {
      top: (num(attr(pgMar, "w:top")) ?? 1440) / TWIP,
      bottom: (num(attr(pgMar, "w:bottom")) ?? 1440) / TWIP,
      left: (num(attr(pgMar, "w:left")) ?? 1440) / TWIP,
      right: (num(attr(pgMar, "w:right")) ?? 1440) / TWIP,
      gutter: (num(attr(pgMar, "w:gutter")) ?? 0) / TWIP,
    },
    pageNumFormat: attr(pgNum, "w:fmt") || "decimal",
    pageNumStart: num(attr(pgNum, "w:start")),
    breakType: type,
    footers: refs("w:footerReference"),
    headers: refs("w:headerReference"),
    titlePage: !!kid(sp, "w:titlePg") && onOff(kid(sp, "w:titlePg")) !== false,
    lineNumbers: !!kid(sp, "w:lnNumType"), // journals often ask for continuous line numbers
  };
}

// ---- reading ----
export async function readDocx(buffer) {
  let zip;
  try {
    zip = await JSZip.loadAsync(buffer);
  } catch {
    throw new NotADocxError("This isn't a Word (.docx) file. In Word, choose File > Save As > Word Document (.docx).");
  }
  const docFile = zip.file("word/document.xml");
  if (!docFile) throw new NotADocxError("This isn't a Word (.docx) file. In Word, choose File > Save As > Word Document (.docx).");
  const read = async (p) => (zip.file(p) ? zip.file(p).async("string") : null);
  const [docXml, stylesXml, themeXml, relsXml, commentsXml] = await Promise.all([
    docFile.async("string"),
    read("word/styles.xml"),
    read("word/theme/theme1.xml"),
    read("word/_rels/document.xml.rels"),
    read("word/comments.xml"),
  ]);
  const theme = readTheme(themeXml);
  const st = readStyles(stylesXml, theme);
  const rels = new Map();
  if (relsXml) for (const m of relsXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const id = /Id="([^"]+)"/.exec(m[0]);
    const tg = /Target="([^"]+)"/.exec(m[0]);
    if (id && tg) rels.set(id[1], tg[1].replace(/^\/?word\//, ""));
  }

  const model = {
    paragraphs: [], // every paragraph, in order, including those in tables
    blocks: [], // body order: { kind: "p", p } or { kind: "tbl", table }
    tables: [],
    sections: [],
    trackedChanges: 0,
    formatChanges: 0,
    comments: commentsXml ? (commentsXml.match(/<w:comment\b/g) || []).length : 0,
    theme,
    pageNumbers: [], // per section: [{ where: "footer-center", fmt }]
  };

  const docRoot = parseXml(docXml).documentElement;
  const body = kid(docRoot, "w:body");
  if (!body) throw new NotADocxError("This Word file looks empty or damaged.");

  const fldStack = []; // fields can run across paragraphs (the table of contents does)
  let sectionIndex = 0;

  function runProps(r, base) {
    const rPr = kid(r, "w:rPr");
    let props = { ...base };
    const rs = attr(kid(rPr, "w:rStyle"), "w:val");
    if (rs) props = { ...props, ...st.resolve(rs).r };
    return { ...props, ...clean(readRPr(rPr, theme)) };
  }

  function readParagraph(pEl, tableIndex) {
    const pPr = kid(pEl, "w:pPr");
    const styleId = attr(kid(pPr, "w:pStyle"), "w:val") || st.defaultPara;
    const sty = st.resolve(styleId);
    const pp = { ...st.defaults.p, ...sty.p, ...clean(readPPr(pPr)) };
    const baseR = { ...st.defaults.r, ...sty.r };
    const pMarkR = kid(pPr, "w:rPr");
    if (pMarkR && (kid(pMarkR, "w:ins") || kid(pMarkR, "w:del"))) model.trackedChanges++;
    if (pPr && kid(pPr, "w:pPrChange")) model.formatChanges++;
    const runs = [];
    const fields = [];
    let hasImage = false;
    let pageBreak = false;
    let inToc = fldStack.some((f) => /^\s*TOC\b/i.test(f.instr));

    function walk(el, deleted) {
      for (const c of kids(el)) {
        const n = c.nodeName;
        if (n === "w:pPr") continue;
        if (n === "w:del" || n === "w:moveFrom") {
          model.trackedChanges++;
          continue;
        }
        if (n === "w:ins" || n === "w:moveTo") {
          model.trackedChanges++;
          walk(c, deleted);
          continue;
        }
        if (n === "w:fldSimple") {
          const instr = attr(c, "w:instr") || "";
          fields.push(instr.trim());
          if (/^\s*TOC\b/i.test(instr)) inToc = true;
          walk(c, deleted);
          continue;
        }
        if (n === "w:r") {
          const rPr = kid(c, "w:rPr");
          if (rPr && kid(rPr, "w:rPrChange")) model.formatChanges++;
          const props = runProps(c, baseR);
          let text = "";
          for (const t of kids(c)) {
            const tn = t.nodeName;
            if (tn === "w:t") text += t.textContent || "";
            else if (tn === "w:tab" || tn === "w:ptab") text += "\t";
            else if (tn === "w:br" || tn === "w:cr") {
              if (attr(t, "w:type") === "page") pageBreak = true;
              else text += "\n";
            } else if (tn === "w:drawing" || tn === "w:pict" || tn === "w:object") hasImage = true;
            else if (tn === "w:fldChar") {
              const ty = attr(t, "w:fldCharType");
              if (ty === "begin") fldStack.push({ instr: "" });
              else if (ty === "end") fldStack.pop();
            } else if (tn === "w:instrText") {
              if (fldStack.length) fldStack[fldStack.length - 1].instr += t.textContent || "";
              const top = fldStack[fldStack.length - 1];
              if (top && /^\s*TOC\b/i.test(top.instr)) inToc = true;
              if (top) fields.push(top.instr.trim());
            } else if (tn === "w:lastRenderedPageBreak") {
              /* Word's own last layout; not reliable enough to use */
            }
          }
          if (text && !props.hidden) runs.push({ text, ...props });
          continue;
        }
        if (n === "w:commentRangeStart" || n === "w:bookmarkStart" || n === "w:bookmarkEnd" || n === "w:proofErr") continue;
        walk(c, deleted); // hyperlink, smartTag, sdt, sdtContent, customXml...
      }
    }
    walk(pEl, false);

    const text = runs.map((r) => r.text).join("");
    const letters = text.replace(/[^A-Za-z]/g, "");
    // the font and size of most of the paragraph's characters
    const tally = (key) => {
      const m = new Map();
      for (const r of runs) {
        const k = r[key];
        const w = r.text.replace(/\s/g, "").length;
        if (!w) continue;
        m.set(k, (m.get(k) || 0) + w);
      }
      let best = undefined, bw = -1;
      for (const [k, w] of m) if (w > bw) (best = k), (bw = w);
      return { best, kinds: m.size };
    };
    const vis = runs.filter((r) => r.text.trim());
    const fontT = tally("font");
    const sizeT = tally("size");
    const line = pp.line;
    const spacing = line == null ? 1 : pp.lineRule === "auto" || !pp.lineRule ? line / 240 : null; // exact/atLeast: in points
    const p = {
      i: model.paragraphs.length,
      text,
      trim: text.replace(/\s+/g, " ").trim(),
      words: (text.match(/[A-Za-z0-9\u00C0-\u024F]+(?:['’\-][A-Za-z0-9\u00C0-\u024F]+)*/g) || []).length,
      styleId,
      styleName: sty.name,
      styleHeading: sty.headingLevel || (pp.outline != null && pp.outline < 9 ? pp.outline + 1 : null),
      isTitleStyle: !!sty.isTitle,
      isCaptionStyle: !!sty.isCaption,
      inToc: inToc || !!sty.isToc,
      jc: pp.jc || "left",
      spacing: spacing == null ? null : Math.round(spacing * 100) / 100,
      spacingPt: spacing == null && line != null ? line / 20 : null,
      before: (pp.before || 0) / 20,
      after: (pp.after || 0) / 20,
      indLeft: (pp.indLeft || 0) / TWIP,
      indFirst: (pp.indFirst || 0) / TWIP,
      indHanging: (pp.indHanging || 0) / TWIP,
      numbered: !!pp.numbered,
      font: fontT.best || st.defaults.r.font || theme.minor,
      fonts: fontT.kinds,
      size: sizeT.best || st.defaults.r.size || 11,
      sizes: sizeT.kinds,
      allBold: vis.length > 0 && vis.every((r) => r.bold),
      allItalic: vis.length > 0 && vis.every((r) => r.italic),
      allCaps: letters.length >= 2 && (letters === letters.toUpperCase() || (vis.length > 0 && vis.every((r) => r.caps))),
      highlight: runs.filter((r) => r.highlight).length,
      superDigits: runs.filter((r) => r.superscript && /\d/.test(r.text)).map((r) => r.text),
      hasImage,
      pageBreakBefore: !!pp.pageBreakBefore,
      pageBreak,
      fields,
      tableIndex: tableIndex ?? null,
      section: sectionIndex,
    };
    hide(p, "el", pEl); // the XML element, for the automatic fix (not part of any report)
    model.paragraphs.push(p);
    const sp = kid(pPr, "w:sectPr");
    if (sp) {
      model.sections.push(hide({ ...readSectPr(sp), endParagraph: p.i }, "el", sp));
      sectionIndex++;
    }
    return p;
  }

  function readTable(tbl, depth) {
    const table = hide({ index: model.tables.length, paragraphs: [], rows: 0, cols: 0, firstParagraph: null }, "el", tbl);
    model.tables.push(table);
    for (const tr of kids(tbl)) {
      if (tr.nodeName !== "w:tr") continue;
      table.rows++;
      let cols = 0;
      for (const tc of kids(tr)) {
        if (tc.nodeName !== "w:tc") continue;
        cols++;
        for (const c of kids(tc)) {
          if (c.nodeName === "w:p") table.paragraphs.push(readParagraph(c, table.index));
          else if (c.nodeName === "w:tbl" && depth < 3) readTable(c, depth + 1);
        }
      }
      table.cols = Math.max(table.cols, cols);
    }
    table.firstParagraph = table.paragraphs[0]?.i ?? null;
    return table;
  }

  function readBlocks(container) {
    for (const c of kids(container)) {
      const n = c.nodeName;
      if (n === "w:p") model.blocks.push({ kind: "p", p: readParagraph(c, null) });
      else if (n === "w:tbl") model.blocks.push({ kind: "tbl", table: readTable(c, 0) });
      else if (n === "w:sdt") readBlocks(kid(c, "w:sdtContent") || c);
      else if (n === "w:customXml") readBlocks(c);
      else if (n === "w:sectPr") model.sections.push(hide({ ...readSectPr(c), endParagraph: model.paragraphs.length - 1 }, "el", c));
    }
  }
  readBlocks(body);
  if (!model.sections.length) model.sections.push({ ...readSectPr(null), endParagraph: model.paragraphs.length - 1 });
  // what the automatic fix needs to write a corrected copy (kept out of reports)
  hide(model, "files", { zip, docRoot, body, rels, relsXml, parseXml });

  // headers and footers: where the page number is in each section (a section without its own uses the one before)
  const hfCache = new Map();
  async function pageNumberIn(relId, kind) {
    if (!relId || !rels.has(relId)) return null;
    const key = relId;
    if (hfCache.has(key)) return hfCache.get(key);
    const xml = await read("word/" + rels.get(relId));
    let found = null;
    if (xml && /\bPAGE\b/.test(xml.replace(/NUMPAGES/g, ""))) {
      const root = parseXml(xml).documentElement;
      const list = root.getElementsByTagName("w:p");
      for (let k = 0; k < list.length; k++) {
        const pEl = list.item(k);
        const s = pEl.toString();
        if (!/\bPAGE\b/.test(s.replace(/NUMPAGES/g, ""))) continue;
        const pPr = kid(pEl, "w:pPr");
        const styleId = attr(kid(pPr, "w:pStyle"), "w:val");
        const jc = attr(kid(pPr, "w:jc"), "w:val") || st.resolve(styleId).p.jc || null;
        let pos = jc === "center" ? "center" : jc === "right" || jc === "end" ? "right" : null;
        if (!pos) {
          // "\tPage" in a footer with Word's centre and right tab stops
          const before = s.split(/fldChar[^>]*begin|w:instr="\s*PAGE/)[0];
          const tabs = (before.match(/<w:tab\/>/g) || []).length;
          pos = tabs >= 2 ? "right" : tabs === 1 ? "center" : "left";
        }
        found = `${kind}-${pos}`;
        break;
      }
    }
    hfCache.set(key, found);
    return found;
  }
  let prevF = {}, prevH = {};
  for (const sec of model.sections) {
    const f = { ...prevF, ...sec.footers };
    const h = { ...prevH, ...sec.headers };
    prevF = f;
    prevH = h;
    const wantFirst = sec.titlePage;
    const where =
      (await pageNumberIn(f.default, "bottom")) || (await pageNumberIn(h.default, "top")) || (wantFirst ? (await pageNumberIn(f.first, "bottom")) || (await pageNumberIn(h.first, "top")) : null);
    sec.pageNumberAt = where; // e.g. "bottom-center", or null: no page number in this section
  }

  estimatePages(model);
  return model;
}

// Rough physical page for each paragraph. Good enough to say "about page 21"; exact pages need Word's own layout.
function estimatePages(model) {
  const secOf = (p) => model.sections[Math.min(p.section, model.sections.length - 1)];
  let page = 1;
  let used = 0; // points used on the current page
  const tableDone = new Set();
  for (const b of model.blocks) {
    if (b.kind === "tbl") {
      const t = b.table;
      if (tableDone.has(t.index)) continue;
      tableDone.add(t.index);
      const p0 = model.paragraphs[t.firstParagraph] || { section: 0 };
      const sec = secOf(p0);
      const avail = (sec.heightIn - sec.margins.top - sec.margins.bottom) * 72;
      const h = Math.max(1, t.rows) * 22;
      for (const tp of t.paragraphs) tp.page = page;
      used += h;
      while (used > avail) (used -= avail), page++;
      continue;
    }
    const p = b.p;
    const sec = secOf(p);
    const avail = (sec.heightIn - sec.margins.top - sec.margins.bottom) * 72;
    const width = (sec.widthIn - sec.margins.left - sec.margins.right - sec.margins.gutter) * 72;
    if ((p.pageBreakBefore && used > 0) || (p.i > 0 && model.paragraphs[p.i - 1]?.pageBreak)) (page++, (used = 0));
    p.page = page;
    const size = p.size || 12;
    const lineH = p.spacingPt || size * 1.17 * (p.spacing || 1);
    const charsPerLine = Math.max(20, width / (size * 0.48));
    const lines = Math.max(1, Math.ceil(p.text.length / charsPerLine)) + (p.text.match(/\n/g) || []).length;
    used += lines * lineH + p.before + p.after + (p.hasImage ? 220 : 0);
    while (used > avail) (used -= avail), page++;
    // a section that starts on a new page
    const s = model.sections.find((x) => x.endParagraph === p.i);
    if (s && p.i < model.paragraphs.length - 1) {
      const next = model.sections[model.sections.indexOf(s) + 1];
      if (!next || next.breakType !== "continuous") (page++, (used = 0));
    }
  }
  model.estimatedPages = page;
}
