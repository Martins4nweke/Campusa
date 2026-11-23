// Manuscript checker (2026-11-23): measures a Word manuscript (read by thesis/docxRead.js) against a journal's
// requirements. No AI: fixed rules, so the same file and requirements always give the same report. Same levels as the
// thesis checker: must (only the author can fix), format (the Fix button corrects it), advice (not scored).
import { classify, normT, referenceChecks } from "../thesis/check.js";

const GROUPS = [
  ["front", "Title and abstract"],
  ["sections", "Sections"],
  ["limits", "Length and limits"],
  ["declarations", "Declarations"],
  ["captions", "Tables and figures"],
  ["references", "References"],
  ["text", "Layout"],
  ["cleanup", "Clean-up"],
];
const WEIGHT = { must: 3, format: 1, advice: 0 };
const KEYWORDS_RE = /^\s*key\s*-?\s*words?\s*[:\-–]/i;
const plural = (k, one, many) => `${k} ${k === 1 ? one : many || one + "s"}`;

// Other wordings that count as the same heading.
const SYNONYMS = [
  ["introduction", "background"],
  ["methods", "materials and methods", "methodology", "method", "methods and materials", "patients and methods", "subjects and methods"],
  ["results", "findings"],
  ["discussion"],
  ["conclusion", "conclusions", "concluding remarks"],
  ["ethics approval", "ethical approval", "ethics", "ethics statement", "ethical considerations", "ethics approval and consent to participate"],
  ["consent for publication", "patient consent"],
  ["data availability", "availability of data", "availability of data and materials", "data availability statement", "data sharing"],
  ["competing interests", "conflict of interest", "conflicts of interest", "declaration of interest", "declaration of competing interest", "disclosure"],
  ["funding", "funding statement", "financial support", "sources of funding"],
  ["authors contributions", "author contributions", "authors' contributions", "contributions", "credit authorship contribution statement"],
  ["acknowledgements", "acknowledgments", "acknowledgement"],
];
function aliasesOf(title) {
  const t = normT(title);
  const set = new Set([t]);
  for (const g of SYNONYMS) if (g.some((x) => t.includes(normT(x)) || normT(x).includes(t))) g.forEach((x) => set.add(normT(x)));
  return [...set].filter((x) => x.length > 2);
}
const matches = (text, aliases) => {
  const t = " " + normT(text) + " ";
  return aliases.some((a) => t.includes(" " + a + " "));
};

export function checkManuscript(model, req, articleTypeName, { now = new Date() } = {}) {
  const P = model.paragraphs;
  const st = classify(model);
  const art = req.articleTypes.find((a) => a.name === articleTypeName) || req.articleTypes[0];
  const groups = Object.fromEntries(GROUPS.map(([k, label]) => [k, { key: k, label, items: [], passed: [] }]));
  let total = 0, lost = 0;
  const where = (p) => (p ? { label: nearestHeading(p), page: p.page || null } : { label: "Whole document" });
  function nearestHeading(p) {
    for (let j = p.i; j >= 0; j--) if (P[j].heading && P[j].trim && !P[j].inToc) return P[j].trim.slice(0, 60);
    return "Start of the manuscript";
  }
  const wheres = (list) => {
    const out = [], seen = new Set();
    for (const p of list || []) {
      const w = where(p);
      if (seen.has(w.label)) continue;
      seen.add(w.label);
      out.push(w);
      if (out.length >= 6) break;
    }
    return out;
  };
  function check(group, level, ok, title, detail, places, extra) {
    total += WEIGHT[level];
    if (ok) {
      if (title && level !== "advice") groups[group].passed.push(title);
      return true;
    }
    lost += WEIGHT[level];
    groups[group].items.push({ level, title: detail?.title || title, detail: detail?.text || "", where: places && places.length ? wheres(places) : [{ label: "Whole document" }], more: places && places.length > 6 ? places.length - 6 : 0, ...(extra || {}) });
    return false;
  }
  const fail = (group, level, title, text, places, extra) => check(group, level, false, null, { title, text }, places, extra);

  // ---------------- parts of the manuscript
  const heads = P.filter((p) => p.trim && !p.inToc && p.tableIndex == null && (p.heading || (p.words <= 10 && p.allBold && !/[.;]$/.test(p.trim))));
  const isAbstractHead = (p) => p.words <= 4 && /^(abstract|summary|structured abstract)\b/i.test(p.trim);
  const absHead = heads.find(isAbstractHead) || P.find((p) => p.tableIndex == null && isAbstractHead(p));
  const firstText = P.find((p) => p.trim && p.tableIndex == null);
  const titleP = (() => {
    const before = P.slice(0, absHead ? absHead.i : 15).filter((p) => p.trim && p.tableIndex == null && p.words >= 3);
    return before.find((p) => p.isTitleStyle || p.styleHeading === 1 || p.allBold || p.size >= 13) || before[0] || firstText;
  })();
  const kwP = P.find((p) => KEYWORDS_RE.test(p.trim) || (p.words <= 40 && /^\s*key\s*words?\b/i.test(p.trim)));
  const mainHeads = new Set(["introduction", "background", "methods", "materials and methods", "methodology"].map(normT));
  let absEnd = null;
  if (absHead) {
    let words = 0;
    for (let j = absHead.i + 1; j < P.length; j++) {
      const p = P[j];
      if (kwP && j >= kwP.i) { absEnd = kwP.i - 1; break; }
      if (p.trim && (p.heading || (p.allBold && p.words <= 6)) && mainHeads.has(normT(p.trim)) && words >= 80) { absEnd = j - 1; break; }
      if (p.pageBreak || p.pageBreakBefore) { if (words >= 80) { absEnd = j; break; } }
      words += p.words;
      if (words > 1500) { absEnd = j; break; }
    }
    if (absEnd == null) absEnd = Math.min(P.length - 1, absHead.i + 12);
  }
  const absParas = absHead ? P.slice(absHead.i + 1, absEnd + 1).filter((p) => p.trim && !KEYWORDS_RE.test(p.trim)) : [];
  const absWords = absParas.reduce((a, p) => a + p.words, 0);
  const startMain = Math.max(kwP ? kwP.i + 1 : 0, absEnd != null ? absEnd + 1 : 0, titleP ? titleP.i + 1 : 0);
  const declAliases = req.declarations.map(aliasesOf);
  const isDeclHead = (p) => declAliases.some((a) => matches(p.trim.split(/[:.]/)[0], a)) || /^(acknowledg|funding|competing|conflicts? of interest|author'?s'? contributions|data availability|ethics)/i.test(p.trim);
  const firstDecl = heads.find((p) => p.i > startMain && isDeclHead(p));
  const endMain = Math.min(st.refsStart ?? P.length, firstDecl ? firstDecl.i : P.length) - 1;
  const mainP = P.slice(startMain, endMain + 1).filter((p) => p.trim && p.tableIndex == null && !p.caption && !p.heading && !p.inToc && !(p.allBold && p.words <= 10));
  const mainWords = mainP.reduce((a, p) => a + p.words, 0);
  // so the shared reference checks and the Fix button see the main text as body text
  for (const p of mainP) p.region = "chapter";
  for (const p of absParas) if (p.words >= 8) p.region = "chapter"; // spacing rules cover the abstract too

  // ---------------- title and abstract
  const tWords = titleP ? titleP.words : 0;
  if (art.titleMaxWords) check("front", "must", tWords <= art.titleMaxWords, `Title length (${tWords} words)`, { title: `Title is ${tWords} words; the limit is ${art.titleMaxWords}`, text: "" }, [titleP]);
  const tp = P.slice(0, absHead ? absHead.i : 20).map((p) => p.text).join("\n");
  if (req.titlePage.runningTitle) check("front", "must", /\b(running (title|head)|short title)\b/i.test(tp), "Running title", { title: "No running title found", text: 'Add a line such as "Running title: …" to the title page.' }, null);
  if (req.titlePage.orcid) check("front", "must", /orcid|\b\d{4}-\d{4}-\d{4}-\d{3}[\dX]\b/i.test(P.map((p) => p.text).join("\n")), "ORCID iDs", { title: "No ORCID iDs found", text: "The journal asks for authors' ORCID iDs, for example 0000-0002-1825-0097." }, null);
  check("front", "must", !!absHead, "Abstract", { title: "No abstract heading found", text: 'Start the abstract with a heading "Abstract".' }, null);
  if (absHead && art.abstractMaxWords) check("front", "must", absWords <= art.abstractMaxWords, `Abstract length (${absWords} of ${art.abstractMaxWords} words)`, { title: `Abstract is ${absWords} words; the limit is ${art.abstractMaxWords}`, text: `Shorten it by ${absWords - art.abstractMaxWords} words.` }, [absHead]);
  if (absHead && art.abstractStructured && art.abstractHeadings.length) {
    const all = absParas.map((p) => p.trim).join("\n");
    const miss = art.abstractHeadings.filter((h) => {
      const a = aliasesOf(h);
      return !absParas.some((p) => matches(p.trim.split(/[:\-–]/)[0], a) && (p.words <= 4 || /[:\-–]/.test(p.trim.slice(0, 40)))) && !new RegExp(`(^|\\n)\\s*${h.replace(/[^\w ]/g, ".")}\\s*[:\\-–]`, "i").test(all);
    });
    check("front", "must", miss.length === 0, "Structured abstract headings", { title: `Abstract is missing ${miss.length === 1 ? "a heading" : "headings"}: ${miss.join(", ")}`, text: `The journal's abstract headings are: ${art.abstractHeadings.join(", ")}.` }, [absHead]);
  }
  if (art.keywordsMax || art.keywordsMin) {
    const n = kwP ? kwP.trim.replace(/^[\s\S]*?key\s*-?\s*words?\s*[:\-–]?/i, "").split(/[;,]/).map((x) => x.trim()).filter(Boolean).length : 0;
    const lo = art.keywordsMin || 1, hi = art.keywordsMax || 99;
    check("front", "must", kwP && n >= lo && n <= hi, `Keywords (${n})`, { title: kwP ? `${plural(n, "keyword")}; the journal asks for ${lo}–${hi}` : "No keywords found", text: kwP ? "" : `Add a "Keywords:" line after the abstract with ${lo}–${hi} keywords.` }, [kwP || absHead].filter(Boolean));
  }

  // ---------------- sections
  const mainHeadsFound = heads.filter((p) => p.i >= startMain && p.i <= endMain + 1);
  const missingSec = req.sections.filter((s) => !mainHeadsFound.some((h) => matches(h.trim, aliasesOf(s))));
  if (req.sections.length) check("sections", "must", missingSec.length === 0, `Sections: ${req.sections.join(", ")}`, { title: `${plural(missingSec.length, "section is", "sections are")} missing: ${missingSec.join(", ")}`, text: "Use the journal's headings for the main text." }, null);
  if (req.reportingGuidelines.length) fail("sections", "advice", `Reporting guideline: ${req.reportingGuidelines.join(", ")}`, "The journal asks you to follow and usually upload a completed checklist for your study design.", null);

  // ---------------- limits
  if (art.mainTextMaxWords) check("limits", "must", mainWords <= art.mainTextMaxWords, `Main text ${mainWords.toLocaleString("en")} of ${art.mainTextMaxWords.toLocaleString("en")} words`, { title: `Main text is about ${mainWords.toLocaleString("en")} words; the limit is ${art.mainTextMaxWords.toLocaleString("en")}`, text: "Counted from the introduction to the end of the conclusion, without the abstract, tables, figure legends, declarations or references. Journals count slightly differently." }, null);
  const tables = model.blocks.filter((b) => b.kind === "tbl" && b.table.rows > 1).length;
  const figures = Math.max(P.filter((p) => p.caption?.kind === "figure").length, P.filter((p) => p.hasImage && p.tableIndex == null).length);
  if (art.maxTables != null) check("limits", "must", tables <= art.maxTables, `Tables ${tables} of ${art.maxTables}`, { title: `${plural(tables, "table")}; the limit is ${art.maxTables}`, text: "Move extra tables to supplementary material." }, null);
  if (art.maxFigures != null) check("limits", "must", figures <= art.maxFigures, `Figures ${figures} of ${art.maxFigures}`, { title: `${plural(figures, "figure")}; the limit is ${art.maxFigures}`, text: "" }, null);
  const refEntries = st.refsStart == null ? [] : P.slice(st.refsStart + 1, (st.refsEnd ?? P.length - 1) + 1).filter((p) => p.trim && p.words >= 3 && !p.heading);
  if (art.maxReferences) check("limits", "must", refEntries.length <= art.maxReferences, `References ${refEntries.length} of ${art.maxReferences}`, { title: `${plural(refEntries.length, "reference")}; the limit is ${art.maxReferences}`, text: "" }, null);

  // ---------------- declarations
  for (let k = 0; k < req.declarations.length; k++) {
    const d = req.declarations[k], a = declAliases[k];
    const ok = P.some((p) => p.trim && p.tableIndex == null && (p.heading || p.allBold || p.words <= 12 || /^[^:]{3,60}:/.test(p.trim)) && matches(p.trim.split(/[:.]/)[0], a));
    check("declarations", "must", ok, d, { title: `"${d}" is missing`, text: "Add it with the journal's heading, at the end of the main text before the references." }, null);
  }
  if (req.aiPolicy && /declar|disclos|statement|acknowledg/i.test(req.aiPolicy)) {
    const ai = P.some((p) => /\b(artificial intelligence|generative ai|chatgpt|large language model|ai tools?|ai-assisted)\b/i.test(p.text));
    check("declarations", "must", ai, "AI use statement", { title: "No statement about AI use found", text: `The journal says: ${req.aiPolicy.slice(0, 220)}${req.aiPolicy.length > 220 ? "…" : ""}` }, null);
  }

  // ---------------- tables and figures
  if (req.tablesFigures.placement === "end of manuscript" && st.refsStart != null) {
    const early = model.blocks.filter((b) => b.kind === "tbl" && b.table.paragraphs[0] && b.table.paragraphs[0].i < st.refsStart).length;
    check("captions", "must", early === 0, "Tables at the end", { title: `${plural(early, "table is", "tables are")} inside the text`, text: "This journal wants tables (and figure legends) after the references, one per page." }, null);
  }
  if (req.tablesFigures.placement === "separate files") {
    const imgs = P.filter((p) => p.hasImage && p.tableIndex == null);
    check("captions", "advice", imgs.length === 0, null, { title: `${plural(imgs.length, "figure is", "figures are")} inside the file`, text: "This journal wants figures uploaded as separate files; keep only the legends in the manuscript." }, imgs);
  }

  // ---------------- references
  const style = req.referenceStyle === "AMA" ? "Vancouver" : ["Vancouver", "APA7", "Harvard"].includes(req.referenceStyle) ? req.referenceStyle : null;
  if (style) {
    referenceChecks({
      P,
      st,
      rules: { references: { style, recency: null, crossCheck: true }, text: { references: { spacing: req.layout.lineSpacing || 1, hanging: false } } },
      check: (g, ...a) => check(g === "text" ? "text" : "references", ...a),
      fail: (g, ...a) => fail(g === "text" ? "text" : "references", ...a),
      now,
      body: mainP,
    });
    // the shared check also tests reference-list spacing; only keep it when the journal sets spacing
    if (!req.layout.lineSpacing) groups.text.items = groups.text.items.filter((i) => !/Reference list spacing/.test(i.title));
  } else if (st.refsStart == null) fail("references", "must", "References section wasn't found", 'Add a heading "References".', null);

  // ---------------- layout
  const L = req.layout;
  const sameFont = (a, b) => String(a || "").toLowerCase().replace(/(ps)?mt$|\s+/g, "") === String(b || "").toLowerCase().replace(/(ps)?mt$|\s+/g, "");
  const bodyP = [...absParas, ...mainP].filter((p) => p.words >= 8 && p.indLeft < 0.4);
  if (L.lineSpacing) {
    const bad = bodyP.filter((p) => p.spacing == null || Math.abs(p.spacing - L.lineSpacing) > 0.06);
    check("text", "format", bad.length === 0, `Line spacing ${L.lineSpacing === 2 ? "double" : L.lineSpacing === 1.5 ? "1.5 lines" : L.lineSpacing}`, { title: `Line spacing is wrong in ${plural(bad.length, "paragraph")}; the journal wants ${L.lineSpacing === 2 ? "double" : L.lineSpacing === 1.5 ? "1.5 lines" : L.lineSpacing}`, text: "" }, bad, { fix: "body" });
  }
  if (L.font) {
    const bad = bodyP.filter((p) => !sameFont(p.font, L.font));
    check("text", "format", bad.length === 0, `Font ${L.font}`, { title: `${plural(bad.length, "paragraph is", "paragraphs are")} not in ${L.font}`, text: "" }, bad, { fix: "body" });
  }
  if (L.fontSize) {
    const bad = bodyP.filter((p) => Math.abs(p.size - L.fontSize) > 0.25);
    check("text", "format", bad.length === 0, `Text ${L.fontSize} pt`, { title: `${plural(bad.length, "paragraph is", "paragraphs are")} not ${L.fontSize} pt`, text: "" }, bad, { fix: "body" });
  }
  if (L.lineNumbers) check("text", "format", model.sections.every((s) => s.lineNumbers), "Line numbers", { title: "No line numbers", text: "The journal asks for continuous line numbers." }, null, { fix: "linenums" });
  if (L.pageNumbers) check("text", "format", model.sections.some((s) => s.pageNumberAt), "Page numbers", { title: "No page numbers", text: "" }, null, { fix: "pagenum" });

  // ---------------- clean-up
  const tc = model.trackedChanges + model.formatChanges;
  check("cleanup", "must", tc === 0, "No tracked changes left", { title: `${plural(tc, "tracked change is", "tracked changes are")} still in the file`, text: "In Word: Review > Accept > Accept All Changes, then turn off Track Changes." }, null);
  check("cleanup", "must", model.comments === 0, "No comments left", { title: `${plural(model.comments, "comment is", "comments are")} still in the file`, text: "In Word: Review > Delete > Delete All Comments in Document." }, null);
  const broken = P.filter((p) => /Error!\s*(Reference source not found|Bookmark not defined)/i.test(p.text));
  check("cleanup", "must", broken.length === 0, "No broken cross-references", { title: `${plural(broken.length, "broken cross-reference")}`, text: "" }, broken);
  const ph = P.filter((p) => /\[(insert|add|cite|ref|citation needed|tbd|todo)[^\]]*\]|\bX{3,}\b|\?{3,}|lorem ipsum|\bTBD\b|\bTODO\b/i.test(p.text));
  check("cleanup", "must", ph.length === 0, "No placeholder text", { title: `Placeholder text left in ${plural(ph.length, "place")}`, text: "" }, ph);
  const hl = P.filter((p) => p.highlight);
  check("cleanup", "format", hl.length === 0, "No highlighting", { title: `Highlighting left in ${plural(hl.length, "paragraph")}`, text: "" }, hl, { fix: "highlight" });

  const items = Object.values(groups).flatMap((g) => g.items);
  const counts = { must: 0, format: 0, advice: 0 };
  for (const it of items) counts[it.level]++;
  for (const it of items) if (it.level === "format" && it.fix === undefined) it.fix = /Reference list spacing/.test(it.title) ? "refs" : null;
  const order = { must: 0, format: 1, advice: 2 };
  for (const g of Object.values(groups)) g.items.sort((a, b) => order[a.level] - order[b.level]);
  return {
    version: 1,
    kind: "manuscript",
    checkedAt: now.toISOString(),
    articleType: art.name,
    score: total ? Math.max(0, Math.round((100 * (total - lost)) / total)) : 100,
    counts,
    stats: { title: titleP ? titleP.trim.slice(0, 300) : null, abstractWords: absWords, mainWords, tables, figures, references: refEntries.length, pages: model.estimatedPages },
    groups: GROUPS.map(([k]) => groups[k]).filter((g) => g.items.length || g.passed.length),
  };
}
