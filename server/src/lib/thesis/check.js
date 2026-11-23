// Thesis format checker (2026-11-23): measures a thesis (read by docxRead.js) against a department's rules and
// returns the student's report. No AI: fixed rules only, so the same file and rules always give the same report.
//
// Each problem is one of:
//   must   - only the student can fix it (a missing section, a missing ethics number, references not cited)
//   format - margins, fonts, sizes, spacing, captions, page numbers: the automatic fix will correct these
//   advice - worth a look, not counted against the score (spelling variants, a chapter titled differently)
import { chapterLabelFor, fmtLength, ALIGN_WORD, NUMFMT_WORD, POSITION_WORD, spacingWord, NUMBER_WORDS } from "./rules.js";

const GROUPS = [
  ["front", "Front pages"],
  ["page", "Page layout"],
  ["text", "Text"],
  ["chapters", "Chapters"],
  ["captions", "Tables and figures"],
  ["references", "References"],
  ["appendices", "Appendices"],
  ["cleanup", "Clean-up"],
  ["language", "Language"],
];
const WEIGHT = { must: 3, format: 1, advice: 0 };
const MAX_WHERE = 6;

export const normT = (s) =>
  String(s || "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[’`]/g, "'")
    .replace(/^\s*(\d+(\.\d+)*\.?|[ivx]+\.)\s+/, "")
    .replace(/[^a-z0-9' ]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

function aliasScore(text, aliases, mode) {
  const t = normT(text);
  let best = 0;
  for (const a of aliases || []) {
    const an = normT(a);
    if (!an) continue;
    if (t === an || (mode !== "exact" && t.startsWith(an + " ")) || (mode === "contains" && (" " + t + " ").includes(" " + an + " "))) best = Math.max(best, an.length);
  }
  return best;
}

const CH_RE = /^chapter\s+([a-z]+|\d+|[ivxlc]+)\b\s*[:.\-–—]?\s*(.*)$/i;
const CAP_RE = /^(table|tab\.|figure|fig\.?|chart|plate|graph)\s*([0-9]+(?:[.\-][0-9]+)*)\s*([:.\-–—]?)\s*(.*)$/i;
const KEYWORDS_RE = /^\s*key\s*-?\s*words?\s*[:\-–]/i;
const REFS_TITLES = new Set(["references", "reference list", "bibliography", "works cited", "literature cited", "list of references", "references and bibliography"]);
const ROMAN = { i: 1, ii: 2, iii: 3, iv: 4, v: 5, vi: 6, vii: 7, viii: 8, ix: 9, x: 10, xi: 11, xii: 12 };

function chapterNumber(tok) {
  const t = tok.toLowerCase();
  if (/^\d+$/.test(t)) return Number(t);
  const w = NUMBER_WORDS.indexOf(t);
  if (w > 0) return w;
  return ROMAN[t] || null;
}

const sameFont = (a, b) => {
  const k = (s) => String(s || "").toLowerCase().replace(/(ps)?mt$|,.*$|\s+/g, "");
  return k(a) === k(b);
};
const plural = (k, one, many) => `${k} ${k === 1 ? one : many || one + "s"}`;

// ---------------------------------------------------------------- structure
export function classify(model) {
  const P = model.paragraphs;
  const long = P.filter((p) => p.tableIndex == null && !p.inToc && p.words >= 25);
  const sizeCount = new Map();
  for (const p of long) sizeCount.set(p.size, (sizeCount.get(p.size) || 0) + p.words);
  let bodySize = 12, bw = -1;
  for (const [s, w] of sizeCount) if (w > bw) (bodySize = s), (bw = w);

  // manual table of contents: after a "contents" heading, lines ending in a page number
  let inManualToc = false;
  for (const p of P) {
    if (p.tableIndex != null) continue;
    const t = normT(p.trim);
    if (/^(table of contents|contents|table of content)$/.test(t)) {
      inManualToc = true;
      p.isTocHeading = true;
      continue;
    }
    if (inManualToc) {
      const prev = P[p.i - 1];
      // the contents end at a real heading or where a new page or section starts
      if (p.styleHeading || p.pageBreakBefore || (prev && (prev.pageBreak || prev.section !== p.section))) {
        inManualToc = false;
        continue;
      }
      if (!p.trim) continue;
      if (/(\.{3,}|\t|\s{2,})\s*[ivxlcdm\d]+\s*$/i.test(p.text) || (/\s[ivxlcdm\d]{1,4}$/i.test(p.trim) && !CH_RE.test(p.trim) && p.words > 2)) p.inToc = true;
      else if (p.words <= 6) inManualToc = false;
      else inManualToc = false;
    }
  }

  for (const p of P) {
    p.caption = null;
    p.heading = null;
    if (!p.trim || p.inToc) continue;
    const cm = p.tableIndex == null && p.words <= 45 ? CAP_RE.exec(p.trim) : null;
    if (cm && (p.isCaptionStyle || cm[3] || /^[A-Z]/.test(cm[4] || "") || !cm[4])) {
      p.caption = { kind: /^tab/i.test(cm[1]) ? "table" : "figure", word: cm[1], num: cm[2], sep: cm[3], rest: cm[4] };
      continue;
    }
    if (p.tableIndex != null) continue;
    const chm = CH_RE.exec(p.trim);
    if (p.styleHeading) {
      p.heading = { level: Math.min(p.styleHeading, 6), guessed: false };
    } else if (p.words <= 14 && p.trim.length <= 140 && !KEYWORDS_RE.test(p.trim)) {
      const strong = p.allBold || p.allCaps || p.size >= bodySize + 1.5;
      if ((chm && p.words <= 12) || (strong && !/[.;,]$/.test(p.trim))) p.heading = { level: 2, guessed: true };
    }
    if (p.heading && p.heading.guessed) {
      if (chm) p.heading.level = 1;
      else if (/^\d+\.\d+\.\d+/.test(p.trim)) p.heading.level = 3;
      else if (/^\d+\.\d+/.test(p.trim)) p.heading.level = 2;
      else if (/^\d+\.?\s+[A-Za-z]/.test(p.trim) || p.allCaps) p.heading.level = 1;
    }
  }

  // chapters
  const chapters = [];
  let last = 0;
  for (const p of P) {
    if (p.tableIndex != null || p.inToc || !p.trim) continue;
    const m = CH_RE.exec(p.trim);
    if (!m || p.words > 15) continue;
    if (!p.heading && p.words > 6) continue;
    const k = chapterNumber(m[1]);
    if (!k || k <= last) continue;
    last = k;
    let title = m[2].trim();
    let titleP = null;
    if (!title) {
      for (let j = p.i + 1; j < Math.min(P.length, p.i + 4); j++) {
        if (!P[j].trim) continue;
        if (P[j].heading || P[j].words <= 12) {
          title = P[j].trim;
          titleP = P[j];
          titleP.heading = titleP.heading || { level: 1, guessed: true };
          titleP.heading.level = 1;
          titleP.isChapterTitle = true;
        }
        break;
      }
    }
    p.heading = p.heading || { level: 1, guessed: true };
    p.heading.level = 1;
    p.isChapterLabel = true;
    chapters.push({ n: k, labelP: p, titleP, title, label: title ? p.trim.slice(0, p.trim.length - m[2].length).trim() : p.trim, start: p.i, end: P.length - 1 });
  }
  if (!chapters.length) {
    // no "Chapter ..." lines: numbered top-level headings ("1 INTRODUCTION")
    for (const p of P) {
      if (!p.heading || p.heading.level !== 1 || p.inToc) continue;
      const m = /^(\d+)\.?\s+([A-Za-z].*)$/.exec(p.trim);
      if (!m) continue;
      const k = Number(m[1]);
      if (k !== last + 1) continue;
      last = k;
      p.isChapterLabel = true;
      chapters.push({ n: k, labelP: p, titleP: null, title: m[2], label: m[1], start: p.i, end: P.length - 1, numberedOnly: true });
    }
  }

  // references and appendices come after the last chapter starts
  const after = chapters.length ? chapters[chapters.length - 1].start : 0;
  let refsStart = null;
  for (const p of P) {
    if (p.i <= after || p.inToc || p.tableIndex != null || p.words > 5) continue;
    if (REFS_TITLES.has(normT(p.trim))) {
      refsStart = p.i;
      p.heading = p.heading || { level: 1, guessed: true };
      break;
    }
  }
  const appendices = [];
  for (const p of P) {
    if (p.i <= (refsStart ?? after) || p.inToc || p.tableIndex != null || p.words > 25) continue;
    if (/^appendi(x|ces)\b/i.test(p.trim)) {
      let title = p.trim;
      const nx = P.slice(p.i + 1, p.i + 4).find((q) => q.trim);
      if (nx && nx.words <= 15 && (nx.heading || nx.allBold || nx.allCaps)) title += " " + nx.trim;
      appendices.push({ p, title, start: p.i });
    }
  }
  appendices.forEach((a, k) => (a.end = (appendices[k + 1]?.start ?? P.length) - 1));
  const refsEnd = refsStart == null ? null : (appendices[0]?.start ?? P.length) - 1;
  chapters.forEach((c, k) => (c.end = (chapters[k + 1]?.start ?? refsStart ?? appendices[0]?.start ?? P.length) - 1));

  const frontEnd = chapters.length ? chapters[0].start - 1 : -1;
  for (const p of P) {
    p.region = p.i <= frontEnd ? "front" : refsStart != null && p.i >= refsStart && p.i <= refsEnd ? "refs" : appendices.length && p.i >= appendices[0].start ? "appendix" : chapters.length ? "chapter" : "unknown";
    p.chapter = chapters.find((c) => p.i >= c.start && p.i <= c.end) || null;
  }
  return { bodySize, chapters, refsStart, refsEnd, appendices, frontEnd };
}

// "Chapter 2 › 2.3 Theoretical framework, about page 21"
function whereOf(model, st, p) {
  if (!p) return { label: "Whole document" };
  const P = model.paragraphs;
  let label;
  if (p.region === "front") label = p.frontSection ? p.frontSection : "Front pages";
  else if (p.region === "refs") label = "References";
  else if (p.region === "appendix") label = st.appendices.filter((a) => a.start <= p.i).pop()?.title.slice(0, 60) || "Appendices";
  else if (p.chapter) {
    label = `Chapter ${p.chapter.n}`;
    for (let j = p.i; j > p.chapter.start; j--) {
      const q = P[j];
      if (q.heading && !q.isChapterTitle && !q.isChapterLabel && q.trim) {
        label += ` › ${q.trim.slice(0, 60)}`;
        break;
      }
    }
  } else label = "Document";
  return { label, page: p.page || null, para: p.i };
}

// ---------------------------------------------------------------- the check
export function checkThesis(model, rules, { now = new Date() } = {}) {
  const P = model.paragraphs;
  const st = classify(model);
  const unit = rules.terms.unit;
  const groups = Object.fromEntries(GROUPS.map(([k, label]) => [k, { key: k, label, items: [], passed: [] }]));
  let total = 0, lost = 0;
  const where = (p) => whereOf(model, st, p);
  const wheres = (list) => {
    const out = [];
    const seen = new Set();
    for (const p of list) {
      const w = where(p);
      const key = w.label;
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(w);
      if (out.length >= MAX_WHERE) break;
    }
    return out;
  };
  // one rule checked: ok = passed; level is what a failure counts as
  function check(group, level, ok, title, detail, places, extra) {
    total += WEIGHT[level];
    if (ok) {
      if (title && level !== "advice") groups[group].passed.push(title);
      return true;
    }
    lost += WEIGHT[level];
    const whole = { front: "Front pages", references: "References", appendices: "Appendices", chapters: "Chapters" }[group] || "Whole document";
    groups[group].items.push({ level, title: detail?.title || title, detail: detail?.text || "", where: places && places.length ? wheres(places) : [{ label: whole }], more: places && places.length > MAX_WHERE ? places.length - MAX_WHERE : 0, ...(extra || {}) });
    return false;
  }
  const fail = (group, level, title, text, places, extra) => check(group, level, false, null, { title, text }, places, extra);

  const front = P.filter((p) => p.region === "front");
  const body = P.filter((p) => p.region === "chapter");
  let hasTocField = false;
  const W = rules.terms.work;

  // ---------------- front pages
  const found = new Map();
  const frontRules = rules.front.sections.filter((s) => s.key !== "title_page");
  for (const p of front) {
    if (!p.trim || p.inToc || p.words > 12 || p.tableIndex != null) continue;
    let best = null, bs = 0;
    for (const s of frontRules) {
      const sc = aliasScore(p.trim, s.aliases, "start");
      if (sc > bs) (bs = sc), (best = s);
    }
    if (best && !found.has(best.key + best.title)) {
      found.set(best.key + best.title, { s: best, p });
    }
  }
  // label the front paragraphs with their section, for "where"
  const foundList = [...found.values()].sort((a, b) => a.p.i - b.p.i);
  for (const f of foundList) {
    const next = foundList.find((g) => g.p.i > f.p.i);
    for (let j = f.p.i; j < (next ? next.p.i : st.frontEnd + 1); j++) P[j].frontSection = f.s.title;
    f.end = (next ? next.p.i : st.frontEnd + 1) - 1;
  }
  const titlePageEnd = foundList.length ? foundList[0].p.i - 1 : Math.min(st.frontEnd, 25);
  for (let j = 0; j <= titlePageEnd && j < P.length; j++) P[j].frontSection = "Title page";
  const tp = P.slice(0, Math.max(0, titlePageEnd + 1)).map((p) => p.trim).join("\n");
  // the thesis title, for the certificate: the longest prominent line on the title page that is not the
  // university, the author, the degree statement or the date
  const titleLine = P.slice(0, Math.max(0, titlePageEnd + 1))
    .filter((p) => p.trim && p.words >= 4 && p.words <= 40 && (p.allBold || p.allCaps || p.size > 12 || p.isTitleStyle))
    .filter((p) => !/\b(university|college|polytechnic|institute|faculty|department|school of|submitted|presented|fulfil|degree|reg(istration)?\.? ?no|matric)\b/i.test(p.trim))
    .sort((a, b) => b.words - a.words)[0];

  if (!st.chapters.length) {
    fail("chapters", "must", "Chapters weren't found", `Varsitor looks for chapter headings such as "${chapterLabelFor(rules.terms.chapterLabel, 1)}". Check that each chapter starts with its own heading line.`, null);
  }

  for (const s of rules.front.sections) {
    if (s.key === "title_page") {
      if (!s.required) continue;
      const hasDegree = /(submitted|presented)\b[\s\S]{0,200}\b(degree|award|fulfil|requirement)/i.test(tp) || /partial\s+fulfil/i.test(tp);
      const hasId = /\b(reg(istration)?\.?\s*(no|number)|matric(ulation)?\.?\s*(no|number)?|student\s*(no|number|id)|index\s*(no|number))\b/i.test(tp) || /\b[A-Z]{2,}[\/\-]\d{2,}[\/\-]?[A-Z0-9]*\b|\b\d{2,4}[\/\-][A-Z]{2,}[\/\-]?\d+\b/.test(tp);
      const hasDate = /\b(january|february|march|april|may|june|july|august|september|october|november|december)\b[ ,]*(19|20)\d{2}\b/i.test(tp);
      const missing = [!hasDegree && "the degree statement (for example \"submitted in partial fulfilment of the requirements for the award of…\")", !hasId && "your registration or student number", !hasDate && "the month and year of submission"].filter(Boolean);
      check("front", "must", missing.length === 0, "Title page", { title: "Title page is missing " + (missing.length === 1 ? "one item" : `${missing.length} items`), text: "Add " + missing.join("; ") + "." }, P.slice(0, 1));
      continue;
    }
    const f = found.get(s.key + s.title);
    if (s.key === "ai_declaration" && !f) {
      // a statement inside another section still counts, but should have its own heading
      const inside = front.find((p) => /\b(artificial intelligence|generative ai|ai tools?|chatgpt|large language model)/i.test(p.text) && /\b(use|used|using)\b/i.test(p.text));
      if (inside) {
        if (s.required) check("front", "must", true, s.title);
        fail("front", "advice", "AI use statement has no heading of its own", `It was found inside "${inside.frontSection || "front pages"}". Give it its own heading, "${s.title}", so examiners can find it.`, [inside]);
        continue;
      }
    }
    if (!f) {
      if (s.required) fail("front", "must", `${s.title} is missing`, s.key === "ai_declaration" ? s.wording || "" : `Add a "${s.title}" page to the front pages.`, null);
      continue;
    }
    if (s.required) check("front", "must", true, s.title);
    const text = P.slice(f.p.i + 1, f.end + 1).map((p) => p.trim).join(" ");
    if (s.key === "ai_declaration") {
      const none = /\b(no|not|did not|didn't|without)\b[^.]{0,60}\b(ai|artificial intelligence|tools?)\b|\bno ai\b/i.test(text);
      const tools = /\b(chatgpt|gpt|gemini|claude|copilot|grammarly|quillbot|deepl|perplexity|elicit|scite|consensus|bard|llama|deepseek|writefull|paperpal|jenni|scholarcy|research rabbit)\b/i.test(text);
      const purpose = /\b(edit|editing|proofread|grammar|language|translat|analys|analyz|cod(e|ing)|summar|search|literature|paraphras|draft|brainstorm|idea|figure|image|reference)/i.test(text);
      check("front", "must", none || (tools && purpose), null, { title: "AI use declaration doesn't say enough", text: none || tools ? "Say what each AI tool was used for." : "Name the AI tools used and what for, or state that none were used." }, [f.p]);
    }
    if (s.key === "abstract") {
      const paras = P.slice(f.p.i + 1, f.end + 1).filter((p) => p.trim && !p.inToc);
      const kw = paras.find((p) => KEYWORDS_RE.test(p.trim)) || paras.find((p) => /key\s*-?\s*words?\s*[:\-–]/i.test(p.trim));
      const words = paras.filter((p) => p !== kw).reduce((a, p) => a + p.words, 0);
      const ab = rules.abstract;
      if (ab.maxWords) check("front", "must", words <= ab.maxWords, `Abstract length (${words} of ${ab.maxWords} words)`, { title: `Abstract is ${words} words; the limit is ${ab.maxWords}`, text: `Shorten it by ${words - ab.maxWords} words.` }, [f.p]);
      if (ab.minWords) check("front", "must", words >= ab.minWords, null, { title: `Abstract is ${words} words; the minimum is ${ab.minWords}`, text: "" }, [f.p]);
      if (ab.keywords.max) {
        const kwN = kw ? kw.trim.replace(/^[\s\S]*?key\s*-?\s*words?\s*[:\-–]/i, "").split(/[;,]/).map((x) => x.trim()).filter(Boolean).length : 0;
        check("front", "must", kw && kwN >= ab.keywords.min && kwN <= ab.keywords.max, `Keywords (${kwN})`, { title: kw ? `Abstract has ${kwN} keywords; ${ab.keywords.min}–${ab.keywords.max} are needed` : "Abstract has no keywords", text: kw ? "" : `Add a "Keywords:" line with ${ab.keywords.min}–${ab.keywords.max} keywords after the abstract.` }, [kw || f.p]);
      }
      if (ab.structured) {
        const all = paras.map((p) => p.trim).join("\n");
        const lab = (re) => new RegExp(`(^|\\n|[.]\\s)\\s*(${re})\\w*\\s*(and\\s+\\w+\\s*)?[:\\-–]`, "i").test(all) || paras.some((p) => p.words <= 4 && new RegExp(`^(${re})`, "i").test(p.trim));
        const parts = [["Background", "background|introduction|context"], ["Aim", "aim|objective|purpose"], ["Methods", "method|materials|design"], ["Results", "result|finding"], ["Conclusion", "conclusion"]];
        const miss = parts.filter(([, re]) => !lab(re)).map(([n]) => n);
        check("front", "must", miss.length === 0, "Structured abstract", { title: `Abstract is missing ${miss.length === 1 ? "a part" : "parts"}: ${miss.join(", ")}`, text: "A structured abstract needs labelled parts: Background, Aim, Methods, Results and Conclusion." }, [f.p]);
      }
    }
  }
  if (rules.front.order) {
    const order = rules.front.sections.filter((s) => s.key !== "title_page").map((s) => s.key + s.title);
    const seq = foundList.map((f) => order.indexOf(f.s.key + f.s.title)).filter((x) => x >= 0);
    let bad = null;
    for (let k = 1; k < seq.length; k++) if (seq[k] < seq[k - 1]) { bad = foundList.filter((f) => order.includes(f.s.key + f.s.title))[k]; break; }
    check("front", "must", !bad, "Front pages in the required order", { title: "Front pages aren't in the required order", text: bad ? `"${bad.s.title}" comes too late or too early. Required order: ${rules.front.sections.map((s) => s.title).join(", ")}.` : "" }, bad ? [bad.p] : null);
  }

  // ---------------- ethics
  const eth = rules.integrity.ethics;
  if (eth.required) {
    const idRe = /(approv\w*|clearance|reference|ref\.?|protocol|certificate|permit|number|no\.?)\s*(number|no\.?|code)?\s*[:#\-–]?\s*\(?([A-Z0-9][A-Z0-9\/\-\.]*\d[A-Z0-9\/\-\.]*)/i;
    const ethP = P.filter((p) => !p.inToc && /ethic|\birb\b|institutional review|\bhrec\b|\brec\b|review board/i.test(p.text));
    const withNum = ethP.find((p) => {
      const m = idRe.exec(p.text);
      return m && (m[3].length >= 5 || /[\/\-]/.test(m[3])) && !/^(19|20)\d{2}$/.test(m[3]);
    });
    const committee = ethP.find((p) => /committee|board|\birb\b|\brec\b|\bhrec\b|council/i.test(p.text));
    if (eth.numberRequired) check("front", "must", !!withNum, "Ethics approval number", { title: "Ethics approval number not found", text: "State the ethics committee's name and the approval (reference) number, for example in Chapter 3 under Ethical considerations." }, ethP.length ? [ethP[0]] : null);
    else check("front", "must", !!committee, "Ethics approval statement", { title: "Ethics approval isn't mentioned", text: "State which ethics committee approved the study." }, null);
    if (eth.appendixRequired) {
      const ok = st.appendices.some((a) => /ethic|clearance|approval/i.test(a.title));
      check("appendices", "must", ok, "Ethics approval letter in the appendices", { title: "Ethics approval letter isn't in the appendices", text: "Add the letter as an appendix, for example \"Appendix I: Ethical approval\"." }, st.appendices[0] ? [st.appendices[0].p] : null);
    }
  }

  // ---------------- page layout
  const SIZE = { A4: [8.27, 11.69], Letter: [8.5, 11] };
  const want = SIZE[rules.page.size];
  const secs = model.sections;
  const wrongSize = secs.filter((s) => {
    const [a, b] = [Math.min(s.widthIn, s.heightIn), Math.max(s.widthIn, s.heightIn)];
    return Math.abs(a - want[0]) > 0.1 || Math.abs(b - want[1]) > 0.1;
  });
  const sizeName = (s) => {
    const [a, b] = [Math.min(s.widthIn, s.heightIn), Math.max(s.widthIn, s.heightIn)];
    for (const [k, [x, y]] of Object.entries(SIZE)) if (Math.abs(a - x) < 0.1 && Math.abs(b - y) < 0.1) return k;
    return `${fmtLength(a, unit)} × ${fmtLength(b, unit)}`;
  };
  const secFirstP = (s, k) => P[(k === 0 ? 0 : secs[k - 1].endParagraph + 1)] || P[0];
  check("page", "format", wrongSize.length === 0, `Paper size ${rules.page.size}`, { title: `Paper size is ${wrongSize[0] ? sizeName(wrongSize[0]) : ""}; the rule is ${rules.page.size}`, text: "" }, wrongSize.map((s) => secFirstP(s, secs.indexOf(s))));

  const landscape = secs.filter((s) => s.landscape);
  if (!rules.page.allowLandscape) check("page", "format", landscape.length === 0, null, { title: "Landscape pages aren't allowed", text: "" }, landscape.map((s) => secFirstP(s, secs.indexOf(s))));
  const portrait = secs.filter((s) => !s.landscape);
  for (const side of ["top", "bottom", "left", "right"]) {
    const target = rules.page.margins[side];
    const bad = portrait.filter((s) => Math.abs(s.margins[side] + (side === "left" ? s.margins.gutter : 0) - target) > 0.06);
    const val = bad[0] ? bad[0].margins[side] + (side === "left" ? bad[0].margins.gutter : 0) : 0;
    check("page", "format", bad.length === 0, `${side[0].toUpperCase() + side.slice(1)} margin ${fmtLength(target, unit)}`, { title: `${side[0].toUpperCase() + side.slice(1)} margin is ${fmtLength(val, unit)}; the rule is ${fmtLength(target, unit)}${side === "left" && target > rules.page.margins.right ? " (binding)" : ""}`, text: "" }, bad.length === portrait.length ? null : bad.map((s) => secFirstP(s, secs.indexOf(s))));
  }

  // length (optional). Pages are estimated, so a file within 3% of a limit gets advice to check in Word, not a fail.
  const lim = rules.page.limit;
  if (lim && (lim.maxPages || lim.minPages)) {
    const lastMain = st.refsEnd ?? (st.chapters.length ? st.chapters[st.chapters.length - 1].end : P.length - 1);
    const first = lim.scope === "main" && st.chapters[0] ? P[st.chapters[0].start].page || 1 : 1;
    const last = lim.scope === "main" ? P[lastMain]?.page || model.estimatedPages : model.estimatedPages;
    const pages = Math.max(1, last - first + 1);
    const what = lim.scope === "main" ? `from ${chapterLabelFor(rules.terms.chapterLabel, 1)} to the end of the references` : "in the whole document";
    const how = "Pages are estimated; Word's status bar shows the exact count.";
    if (lim.maxPages) {
      if (pages > lim.maxPages * 1.03) fail("page", "must", `About ${pages} pages ${what}; the limit is ${lim.maxPages}`, `Shorten it by about ${pages - lim.maxPages} pages. ${how}`, st.chapters[0] ? [st.chapters[0].labelP] : null);
      else if (pages > lim.maxPages * 0.97 && pages > lim.maxPages) fail("page", "advice", `About ${pages} pages ${what}, close to the limit of ${lim.maxPages}`, how, null);
      else check("page", "must", true, `Length: about ${pages} of ${lim.maxPages} pages`);
    }
    if (lim.minPages) {
      if (pages < lim.minPages * 0.97) fail("page", "must", `About ${pages} pages ${what}; the minimum is ${lim.minPages}`, how, st.chapters[0] ? [st.chapters[0].labelP] : null);
      else check("page", "must", true, `At least ${lim.minPages} pages`);
    }
  }

  // page numbers
  const pn = rules.page.pageNumbers;
  const ch1 = st.chapters[0];
  const secOfP = (i) => secs.findIndex((s) => s.endParagraph >= i);
  const numbered = secs.filter((s) => s.pageNumberAt);
  check("page", "format", numbered.length > 0, "Page numbers", { title: "No page numbers found", text: `Add page numbers at the ${POSITION_WORD(pn.position)}.` }, null);
  if (numbered.length) {
    const badPos = numbered.filter((s) => s.pageNumberAt !== pn.position);
    check("page", "format", badPos.length === 0, `Page numbers at the ${POSITION_WORD(pn.position)}`, { title: `Page numbers are at the ${POSITION_WORD(badPos[0]?.pageNumberAt)}; the rule is ${POSITION_WORD(pn.position)}`, text: "" }, badPos.length === numbered.length ? null : badPos.map((s) => secFirstP(s, secs.indexOf(s))));
  }
  if (ch1 && numbered.length) {
    const k1 = secOfP(ch1.start);
    const frontSecs = secs.slice(0, Math.max(0, k1)).filter((s) => s.pageNumberAt);
    const mainSec = secs[k1];
    if (k1 <= 0 || secs[k1 - 1].endParagraph < 0) {
      fail("page", "format", "Front pages and chapters share one page numbering", `Front pages should be numbered ${NUMFMT_WORD[pn.front]} and ${chapterLabelFor(rules.terms.chapterLabel, 1)} should start again at ${pn.main === "decimal" ? "1" : "i"}. This needs a section break before ${chapterLabelFor(rules.terms.chapterLabel, 1)}.`, [ch1.labelP]);
    } else {
      const badFront = frontSecs.filter((s) => s.pageNumFormat !== pn.front);
      check("page", "format", badFront.length === 0, `Front pages numbered ${NUMFMT_WORD[pn.front]}`, { title: `Front pages are numbered ${NUMFMT_WORD[badFront[0]?.pageNumFormat] || badFront[0]?.pageNumFormat}; the rule is ${NUMFMT_WORD[pn.front]}`, text: "" }, [P[0]]);
      check("page", "format", mainSec.pageNumFormat === pn.main && mainSec.pageNumStart === 1, `Chapters numbered ${NUMFMT_WORD[pn.main]} from 1`, { title: mainSec.pageNumFormat !== pn.main ? `Chapters are numbered ${NUMFMT_WORD[mainSec.pageNumFormat] || mainSec.pageNumFormat}; the rule is ${NUMFMT_WORD[pn.main]}` : `${chapterLabelFor(rules.terms.chapterLabel, 1)} doesn't restart the page numbers at 1`, text: "" }, [ch1.labelP]);
    }
  }

  // ---------------- text
  const T = rules.text;
  const isBody = (p) => p.trim && !p.heading && !p.caption && !p.inToc && p.tableIndex == null && p.words >= 8 && !KEYWORDS_RE.test(p.trim) && (p.region === "chapter" || (p.region === "front" && p.frontSection && p.frontSection !== "Title page"));
  const bodyP = P.filter(isBody);
  const quote = (p) => p.indLeft >= 0.4;
  const tallyWrong = (list, valueOf) => {
    const m = new Map();
    for (const p of list) m.set(valueOf(p), (m.get(valueOf(p)) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
  };
  const badFont = bodyP.filter((p) => !sameFont(p.font, T.body.font));
  check("text", "format", badFont.length === 0, `Body text in ${T.body.font}`, { title: `Body text is in ${tallyWrong(badFont, (p) => p.font)} in ${plural(badFont.length, "paragraph")}; the rule is ${T.body.font}`, text: "" }, badFont);
  const badSize = bodyP.filter((p) => !quote(p) && Math.abs(p.size - T.body.size) > 0.25);
  check("text", "format", badSize.length === 0, `Body text ${T.body.size} pt`, { title: `Body text is ${tallyWrong(badSize, (p) => p.size)} pt in ${plural(badSize.length, "paragraph")}; the rule is ${T.body.size} pt`, text: "" }, badSize);
  const badSp = bodyP.filter((p) => !quote(p) && (p.spacing == null || Math.abs(p.spacing - T.body.spacing) > 0.06));
  check("text", "format", badSp.length === 0, `Line spacing ${spacingWord(T.body.spacing)}`, { title: `Line spacing is ${tallyWrong(badSp, (p) => (p.spacing == null ? "fixed" : spacingWord(p.spacing)))} in ${plural(badSp.length, "paragraph")}; the rule is ${spacingWord(T.body.spacing)}`, text: "" }, badSp);
  const jcOk = (jc, want) => (want === "justify" ? jc === "both" || jc === "distribute" : want === "left" ? !jc || jc === "left" || jc === "start" : jc === want || (want === "right" && jc === "end"));
  const badAl = bodyP.filter((p) => !quote(p) && !jcOk(p.jc, T.body.align));
  check("text", "format", badAl.length === 0, `Body text ${ALIGN_WORD[T.body.align]}`, { title: `${plural(badAl.length, "paragraph is", "paragraphs are")} not ${ALIGN_WORD[T.body.align]}`, text: "" }, badAl);

  for (const lvl of [1, 2, 3]) {
    const h = T.headings[lvl];
    const hs = P.filter((p) => p.heading && p.heading.level === lvl && (p.region === "chapter") && p.trim);
    if (!hs.length) continue;
    const issues = [];
    const bad = new Set();
    const add = (list, text) => {
      if (!list.length) return;
      issues.push(`${list.length} ${text}`);
      list.forEach((p) => bad.add(p));
    };
    add(hs.filter((p) => Math.abs(p.size - h.size) > 0.25), `not ${h.size} pt`);
    if (h.bold) add(hs.filter((p) => !p.allBold), "not bold");
    if (h.caps) add(hs.filter((p) => !p.allCaps), "not in capitals");
    add(hs.filter((p) => !jcOk(p.jc, h.align)), `not ${ALIGN_WORD[h.align]}`);
    add(hs.filter((p) => !sameFont(p.font, T.body.font)), `not in ${T.body.font}`);
    check("text", "format", bad.size === 0, `Level ${lvl} headings`, { title: `Level ${lvl} headings: ${issues.join(", ")}`, text: `Rule: ${h.size} pt${h.bold ? ", bold" : ""}${h.caps ? ", capitals" : ""}, ${ALIGN_WORD[h.align]}.` }, [...bad]);
  }
  const tableP = P.filter((p) => p.tableIndex != null && p.words > 0);
  if (tableP.length) {
    const bad = tableP.filter((p) => p.size < T.tables.size - 0.25 || p.size > T.tables.sizeMax + 0.25);
    const range = T.tables.size === T.tables.sizeMax ? `${T.tables.size} pt` : `${T.tables.size}–${T.tables.sizeMax} pt`;
    check("text", "format", bad.length === 0, `Table text ${range}`, { title: `Text in ${new Set(bad.map((p) => p.tableIndex)).size} tables isn't ${range}`, text: "" }, bad);
  }

  // ---------------- chapters
  for (const rc of rules.chapters.list) {
    const c = st.chapters.find((x) => x.n === rc.n);
    if (!st.chapters.length) break;
    if (!check("chapters", "must", !!c, `${chapterLabelFor("Chapter 1", rc.n)}: ${rc.title}`, { title: `${chapterLabelFor("Chapter 1", rc.n)} (${rc.title}) wasn't found`, text: "" }, null)) continue;
    if (rc.title && normT(c.title) && !normT(c.title).includes(normT(rc.title)) && !normT(rc.title).includes(normT(c.title)))
      fail("chapters", "advice", `Chapter ${rc.n} is titled "${c.title}"`, `The rules call it "${rc.title}". Check with your supervisor if the title can differ.`, [c.labelP]);
    const words = P.slice(c.start, c.end + 1).reduce((a, p) => a + (p.inToc ? 0 : p.words), 0);
    if (rc.maxWords) check("chapters", "must", words <= rc.maxWords, null, { title: `Chapter ${rc.n} is ${words.toLocaleString("en")} words; the limit is ${rc.maxWords.toLocaleString("en")}`, text: "" }, [c.labelP]);
    if (rc.minWords) check("chapters", "must", words >= rc.minWords, null, { title: `Chapter ${rc.n} is ${words.toLocaleString("en")} words; the minimum is ${rc.minWords.toLocaleString("en")}`, text: "" }, [c.labelP]);
    if (rules.chapters.subsectionsRequired) {
      const heads = P.slice(c.start, c.end + 1).filter((p) => p.trim && !p.inToc && (p.heading || (p.words <= 12 && (p.allBold || p.allItalic))));
      const missing = rc.subsections.filter((s) => s.required && !heads.some((h) => aliasScore(h.trim, s.aliases, "contains")));
      check("chapters", "must", missing.length === 0, `Chapter ${rc.n} sections`, { title: `Chapter ${rc.n} is missing ${missing.length === 1 ? "a section" : `${missing.length} sections`}: ${missing.map((s) => s.title).join(", ")}`, text: "Each needs its own heading. If you used a different wording, use the department's wording." }, [c.labelP]);
    }
  }
  if (st.chapters.length && !st.chapters[0].numberedOnly) {
    const badLabel = st.chapters.filter((c) => c.label.replace(/\s+/g, " ").replace(/[:.\-–—]\s*$/, "") !== chapterLabelFor(rules.terms.chapterLabel, c.n));
    check("chapters", "format", badLabel.length === 0, `Chapter labels like "${chapterLabelFor(rules.terms.chapterLabel, 1)}"`, { title: `Chapter labels should read like "${chapterLabelFor(rules.terms.chapterLabel, 1)}"`, text: `Found "${badLabel[0]?.label}".` }, badLabel.map((c) => c.labelP));
  }
  if (rules.chapters.numbering === "decimal" && st.chapters.length) {
    const bad = [];
    const skipped = [];
    for (const c of st.chapters) {
      let seen2 = new Set();
      for (const p of P.slice(c.start + 1, c.end + 1)) {
        if (!p.heading || p.isChapterTitle || p.inToc || p.heading.level < 2 || p.heading.level > 3 || p.numbered) continue;
        const m = /^(\d+)\.(\d+)(?:\.(\d+))?/.exec(p.trim);
        if (!m || Number(m[1]) !== c.n) bad.push(p);
        else if (m[3] && !seen2.has(`${m[1]}.${m[2]}`)) skipped.push(p);
        if (m) seen2.add(`${m[1]}.${m[2]}`);
      }
    }
    check("chapters", "format", bad.length === 0, "Headings numbered by chapter (2.1, 2.1.1)", { title: `${plural(bad.length, "heading isn't", "headings aren't")} numbered by chapter`, text: "In Chapter 2, headings should be numbered 2.1, 2.2, 2.2.1 and so on." }, bad);
    if (skipped.length) fail("chapters", "advice", `${plural(skipped.length, "heading skips", "headings skip")} a level`, 'For example "3.2.1" appears with no "3.2" heading before it.', skipped);
  }

  // ---------------- captions
  const caps = P.filter((p) => p.caption);
  const blockOf = new Map();
  model.blocks.forEach((b, k) => {
    if (b.kind === "p") blockOf.set(b.p.i, k);
  });
  const neighbour = (p, dir) => {
    let k = blockOf.get(p.i);
    if (k == null) return null;
    for (let s = 0; s < 4; s++) {
      k += dir;
      const b = model.blocks[k];
      if (!b) return null;
      if (b.kind === "tbl") return b;
      if (b.p.trim || b.p.hasImage) return b;
    }
    return null;
  };
  if (caps.length) {
    const C = rules.captions;
    const wrongWord = caps.filter((p) => p.caption.word !== (p.caption.kind === "table" ? C.table.label : C.figure.label));
    check("captions", "format", wrongWord.length === 0, `Captions start "${C.table.label}" and "${C.figure.label}"`, { title: `${plural(wrongWord.length, "caption doesn't", "captions don't")} start with "${C.table.label}" or "${C.figure.label}"`, text: `Found "${wrongWord[0]?.caption.word}".` }, wrongWord);
    const numOk = (p) => {
      const nm = p.caption.num.replace("-", ".");
      if (C.numbering === "chapter") return p.chapter ? new RegExp(`^${p.chapter.n}\\.\\d+$`).test(nm) : /^\d+\.\d+$/.test(nm);
      return /^\d+$/.test(nm);
    };
    const wrongNum = caps.filter((p) => !numOk(p) && p.region !== "appendix");
    check("captions", "format", wrongNum.length === 0, C.numbering === "chapter" ? 'Captions numbered by chapter ("Table 2.1")' : "Captions numbered 1, 2, 3", { title: `${plural(wrongNum.length, "caption is", "captions are")} numbered wrongly`, text: C.numbering === "chapter" ? `In Chapter 2, number them ${C.table.label} 2.1, ${C.table.label} 2.2 and so on.` : "Number them 1, 2, 3 through the whole document." }, wrongNum);
    const sepWant = C.separator === "none" ? "" : C.separator.trim();
    const wrongSep = caps.filter((p) => (sepWant === "-" ? !/^[-–—]$/.test(p.caption.sep) : p.caption.sep !== sepWant));
    check("captions", "format", wrongSep.length === 0, null, { title: `${plural(wrongSep.length, "caption", "captions")} should have ${sepWant ? `"${sepWant}"` : "nothing"} after the number`, text: `For example "${C.table.label} 2.1${sepWant === "-" ? " -" : sepWant} Characteristics of participants".` }, wrongSep);
    const badPos = [];
    const noSource = [];
    for (const p of caps) {
      const before = neighbour(p, -1), after = neighbour(p, 1);
      const pos = p.caption.kind === "table" ? C.table.position : C.figure.position;
      const isTarget = (b) => b && (p.caption.kind === "table" ? b.kind === "tbl" : b.kind === "p" && b.p.hasImage);
      if (isTarget(before) || isTarget(after)) {
        if ((pos === "above" && !isTarget(after)) || (pos === "below" && !isTarget(before))) badPos.push(p);
      }
      if (C.sourceRequired) {
        const target = isTarget(after) ? after : isTarget(before) ? before : null;
        let ok = /\bsource\s*[:\-–]/i.test(p.text);
        if (!ok && target) {
          const k = model.blocks.indexOf(target);
          const n1 = model.blocks.slice(k + 1, k + 4).find((b) => b.kind === "p" && b.p.trim);
          if (n1 && /^\s*(source|adapted from|reproduced from|note)\b/i.test(n1.p.trim)) ok = true;
        }
        if (!ok) noSource.push(p);
      }
    }
    check("captions", "format", badPos.length === 0, `Table captions ${C.table.position}, figure captions ${C.figure.position}`, { title: `${plural(badPos.length, "caption is", "captions are")} on the wrong side`, text: `Table captions go ${C.table.position} the table; figure captions go ${C.figure.position} the figure.` }, badPos);
    if (C.sourceRequired) check("captions", "must", noSource.length === 0, "Sources given for tables and figures", { title: `${plural(noSource.length, "table or figure has", "tables and figures have")} no source line`, text: 'Add a line such as "Source: Field survey (2026)" under each.' }, noSource);
    if (C.mentionedInText) {
      const text = body.filter((p) => !p.caption && !p.inToc).map((p) => p.text).join("\n");
      const notMentioned = caps.filter((p) => {
        if (p.region === "appendix" || p.region === "front") return false;
        const nm = p.caption.num.replace(/\./g, "\\.");
        const w = p.caption.kind === "table" ? "(table|tab\\.)" : "(figure|fig\\.?|chart|plate|graph)";
        return !new RegExp(`\\b${w}s?\\s*${nm}\\b`, "i").test(text);
      });
      check("captions", "must", notMentioned.length === 0, "Every table and figure is mentioned in the text", { title: `${plural(notMentioned.length, "table or figure isn't", "tables and figures aren't")} mentioned in the text`, text: notMentioned.slice(0, 6).map((p) => `${p.caption.word} ${p.caption.num}`).join(", ") }, notMentioned);
    }
  }

  // ---------------- references
  if (st.chapters.length) referenceChecks({ P, st, rules, check, fail, now, body });

  // ---------------- appendices
  for (const a of rules.appendices.required) {
    if (rules.integrity.ethics.appendixRequired && a.aliases.some((x) => /ethic/.test(x))) continue; // checked with ethics above
    const ok = st.appendices.some((ap) => {
      const txt = normT(ap.title + " " + P.slice(ap.start, Math.min(ap.end, ap.start + 4) + 1).map((p) => p.trim).join(" "));
      return a.aliases.some((x) => (" " + txt + " ").includes(" " + normT(x) + " "));
    });
    check("appendices", "must", ok, a.title, { title: `${a.title} isn't in the appendices`, text: `Add it as an appendix, for example "Appendix II: ${a.title}".` }, null);
  }

  // ---------------- clean-up
  const tc = model.trackedChanges + model.formatChanges;
  check("cleanup", "must", tc === 0, "No tracked changes left", { title: `${plural(tc, "tracked change is", "tracked changes are")} still in the file`, text: "In Word: Review > Accept > Accept All Changes (after checking them), then turn off Track Changes." }, null);
  check("cleanup", "must", model.comments === 0, "No comments left", { title: `${plural(model.comments, "comment is", "comments are")} still in the file`, text: "In Word: Review > Delete > Delete All Comments in Document (after dealing with them)." }, null);
  const broken = P.filter((p) => /Error!\s*(Reference source not found|Bookmark not defined|No text of specified style)/i.test(p.text));
  check("cleanup", "must", broken.length === 0, "No broken cross-references", { title: `${plural(broken.length, "broken cross-reference", "broken cross-references")} ("Error! Reference source not found")`, text: "Insert the cross-reference again, or type the text." }, broken);
  const ph = P.filter((p) => /\[(insert|add|cite|ref|citation needed|tbd|todo)[^\]]*\]|\bX{3,}\b|\?{3,}|lorem ipsum|\bTBD\b|\bTODO\b/i.test(p.text));
  check("cleanup", "must", ph.length === 0, "No placeholder text", { title: `Placeholder text left in ${plural(ph.length, "place")}`, text: 'Such as "[insert]", "XXX" or "???".' }, ph);
  const hl = P.filter((p) => p.highlight);
  check("cleanup", "format", hl.length === 0, "No highlighting", { title: `Highlighting left in ${plural(hl.length, "paragraph")}`, text: "" }, hl);
  const emptyH = P.filter((p) => p.styleHeading && !p.trim && !p.hasImage);
  check("cleanup", "format", emptyH.length === 0, "No empty headings", { title: `${plural(emptyH.length, "empty heading")}`, text: "Empty heading lines show up as blank lines in the table of contents." }, emptyH);
  const tocP = P.filter((p) => p.inToc && p.trim);
  hasTocField = P.some((p) => p.fields.some((f) => /^\s*TOC\b/i.test(f)));
  if (tocP.length) {
    const tocTexts = tocP.map((p) => normT(p.trim.replace(/(\.{2,}|\t|\s{2,})\s*[ivxlcdm\d]+\s*$/i, "").replace(/\s[ivxlcdm\d]{1,4}$/i, "")));
    const heads = P.filter((p) => p.heading && !p.guessedOnly && p.region !== "front" && p.trim && p.heading.level <= 2 && !p.inToc);
    const missing = heads.filter((h) => {
      const t = normT(h.trim);
      return t.length > 2 && !tocTexts.some((x) => x.includes(t) || t.includes(x) && x.length > 3);
    });
    check("cleanup", "format", missing.length === 0, "Table of contents up to date", { title: `Table of contents is out of date: ${plural(missing.length, "heading isn't", "headings aren't")} in it`, text: hasTocField ? "In Word: right-click the table of contents > Update Field > Update entire table." : "" }, missing);
    if (!hasTocField) fail("cleanup", "advice", "Table of contents was typed by hand", "Use Word's automatic table of contents (References > Table of Contents) so headings and page numbers stay correct.", [tocP[0]]);
  }

  // ---------------- language
  if (T.checkSpelling && rules.terms.spelling !== "any") spellingCheck({ P, rules, fail, check });

  // ---------------- result
  const items = Object.values(groups).flatMap((g) => g.items);
  for (const it of items) if (it.level === "format") it.fix = fixOf(it, hasTocField); // which part of the automatic fix corrects it (null: do it in Word)
  const counts = { must: 0, format: 0, advice: 0 };
  for (const it of items) counts[it.level]++;
  const uncertain = P.filter((p) => p.heading?.guessed && p.region === "chapter" && !p.isChapterLabel && !p.isChapterTitle)
    .slice(0, 40)
    .map((p) => ({ text: p.trim.slice(0, 90), ...where(p) }));
  const order = { must: 0, format: 1, advice: 2 };
  for (const g of Object.values(groups)) g.items.sort((a, b) => order[a.level] - order[b.level]);
  return {
    version: 1,
    checkedAt: now.toISOString(),
    work: W,
    score: total ? Math.max(0, Math.round((100 * (total - lost)) / total)) : 100,
    counts,
    stats: {
      title: titleLine ? titleLine.trim.slice(0, 300) : null,
      words: P.filter((p) => p.region === "chapter").reduce((a, p) => a + p.words, 0),
      pages: model.estimatedPages,
      chapters: st.chapters.map((c) => ({ n: c.n, title: c.title })),
      tables: caps.filter((p) => p.caption.kind === "table").length,
      figures: caps.filter((p) => p.caption.kind === "figure").length,
      references: st.refsStart == null ? 0 : P.slice(st.refsStart + 1, st.refsEnd + 1).filter((p) => p.words >= 3).length,
    },
    groups: GROUPS.map(([k]) => groups[k]).filter((g) => g.items.length || g.passed.length),
    uncertain,
  };
}

// Which group of the automatic fix (fix.js) corrects a formatting problem. null = it has to be done in Word.
function fixOf(it, hasTocField) {
  const t = it.title;
  if (/^Paper size|margin is/i.test(t)) return "page";
  if (/landscape/i.test(t)) return null;
  if (/page number|pages are numbered|Chapters are numbered|restart the page numbers|share one page numbering/i.test(t)) return "pagenum";
  if (/^Body text|^Line spacing is|not (justified|left-aligned|centred|right-aligned)$/i.test(t)) return "body";
  if (/^Level \d headings/.test(t)) return "headings";
  if (/^Text in \d+ tables/.test(t)) return "tables";
  if (/^Chapter labels/.test(t)) return "labels";
  if (/caption/i.test(t)) return "captions";
  if (/hanging indent|^Reference list spacing/i.test(t)) return "refs";
  if (/^Highlighting/.test(t)) return "highlight";
  if (/empty heading/i.test(t)) return "empty";
  if (/^Table of contents is out of date/.test(t)) return hasTocField ? "toc" : null;
  return null;
}

// ---------------------------------------------------------------- references
const YEAR = "(?:1[89]\\d{2}|20\\d{2})[a-z]?";
const NOT_NAMES = new Set(["Table", "Figure", "Fig", "Chapter", "In", "See", "Section", "Appendix", "Page", "Since", "From", "Between", "By", "And", "The", "During", "Before", "After", "Until", "January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December", "Act", "Vol"]);

export function referenceChecks({ P, st, rules, check, fail, now, body }) {
  const style = rules.references.style;
  if (st.refsStart == null) {
    fail("references", "must", "References section wasn't found", 'Add a heading "References" after the last chapter.', null);
    return;
  }
  const heading = P[st.refsStart];
  const entries = P.slice(st.refsStart + 1, st.refsEnd + 1).filter((p) => p.trim && p.words >= 3 && !p.heading);
  if (!entries.length) {
    fail("references", "must", "References section is empty", "", [heading]);
    return;
  }
  const text = body.filter((p) => !p.inToc && !p.caption).map((p) => p.text).join("\n");
  const numeric = style === "Vancouver";

  // author-year citations in the text
  const ay = [];
  for (const m of text.matchAll(/\(([^()]*?\b(?:1[89]\d{2}|20\d{2})[a-z]?[^()]*)\)/g)) {
    for (const part of m[1].split(";")) {
      const pm = new RegExp(`([A-Z][A-Za-z'’\\-]+)(?:\\s+(?:et al\\.?|and|&)\\s*(?:[A-Z][A-Za-z'’\\-]+)?)?,?\\s*(${YEAR})`).exec(part);
      if (pm && !NOT_NAMES.has(pm[1])) ay.push({ name: pm[1], year: pm[2] });
    }
  }
  for (const m of text.matchAll(new RegExp(`\\b([A-Z][A-Za-z'’\\-]+)(?:\\s+et al\\.?|\\s+(?:and|&)\\s+[A-Z][A-Za-z'’\\-]+)?\\s*\\((${YEAR})\\)`, "g"))) {
    if (!NOT_NAMES.has(m[1])) ay.push({ name: m[1], year: m[2] });
  }
  // numeric citations
  const nums = [];
  const expand = (s) => {
    const out = [];
    for (const part of s.split(",")) {
      const r = part.split(/[-–]/).map((x) => Number(x.trim()));
      if (r.length === 2 && r[0] && r[1] && r[1] >= r[0] && r[1] - r[0] < 40) for (let k = r[0]; k <= r[1]; k++) out.push(k);
      else if (r[0]) out.push(r[0]);
    }
    return out;
  };
  for (const m of text.matchAll(/\[(\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)\]/g)) nums.push(...expand(m[1]));
  for (const p of body) for (const s of p.superDigits) if (/^[\d,\s\-–]+$/.test(s)) nums.push(...expand(s));
  if (numeric && nums.length < 3) for (const m of text.matchAll(/\((\d{1,3}(?:\s*[-–,]\s*\d{1,3})*)\)/g)) nums.push(...expand(m[1]));

  if (numeric) {
    check("references", "must", ay.length < 5 || nums.length > ay.length, "Numbered citations (Vancouver)", { title: `The text uses author–year citations (${ay.length}); the rule is Vancouver numbers`, text: "Cite with numbers in order of first use, for example [1] or superscript ¹." }, null);
  } else {
    check("references", "must", nums.length < 5 || ay.length > nums.length, `Author–year citations (${style === "APA7" ? "APA 7" : "Harvard"})`, { title: `The text uses numbered citations (${nums.length}); the rule is ${style === "APA7" ? "APA 7" : "Harvard"} author–year`, text: "Cite as (Author, Year)." }, null);
  }

  const yearOf = (p) => (new RegExp(`\\b(${YEAR}|n\\.d\\.)`).exec(p.trim) || [])[1] || null;
  const missingYear = entries.filter((p) => !yearOf(p));
  check("references", "must", missingYear.length === 0, "Every reference has a year", { title: `${plural(missingYear.length, "reference has", "references have")} no year`, text: "" }, missingYear);

  if (numeric) {
    const numberedEntries = entries.filter((p) => p.numbered || /^\s*\[?\d{1,3}[.\])]\s/.test(p.text));
    check("references", "must", numberedEntries.length >= entries.length * 0.8, "References numbered", { title: "References aren't numbered", text: "In Vancouver style, number the list 1, 2, 3 in the order the sources are first cited." }, [entries[0]]);
    const firsts = [];
    for (const n of nums) if (!firsts.includes(n)) firsts.push(n);
    let outOfOrder = 0, max = 0;
    for (const n of firsts) {
      if (n > max + 1) outOfOrder++;
      max = Math.max(max, n);
    }
    check("references", "must", outOfOrder === 0, "Numbers in order of first citation", { title: "Citation numbers aren't in order of first use", text: `${plural(outOfOrder, "number appears", "numbers appear")} before the numbers below it. The first source cited is [1], the next new one [2], and so on.` }, null);
    if (rules.references.crossCheck) {
      const N = entries.length;
      const tooHigh = [...new Set(nums.filter((n) => n > N))].sort((a, b) => a - b);
      check("references", "must", tooHigh.length === 0, "Every citation is in the list", { title: `${plural(tooHigh.length, "citation has", "citations have")} no reference (the list has ${N})`, text: tooHigh.slice(0, 10).map((n) => `[${n}]`).join(", ") }, null);
      const cited = new Set(nums);
      const never = [];
      for (let k = 1; k <= N; k++) if (!cited.has(k)) never.push(k);
      check("references", "must", never.length === 0, "Every reference is cited", { title: `${plural(never.length, "reference is", "references are")} never cited in the text`, text: never.slice(0, 12).map((n) => `${n}`).join(", ") }, never.slice(0, 6).map((n) => entries[n - 1]).filter(Boolean));
    }
  } else {
    const authorsOf = (p) => {
      const y = yearOf(p);
      return (y ? p.trim.slice(0, p.trim.indexOf(y)) : p.trim.slice(0, 80)).toLowerCase();
    };
    // alphabetical order
    let unordered = [];
    for (let k = 1; k < entries.length; k++) {
      const a = authorsOf(entries[k - 1]).replace(/[^a-z]/g, ""), b = authorsOf(entries[k]).replace(/[^a-z]/g, "");
      if (a && b && a.localeCompare(b) > 0 && a.slice(0, 3) !== b.slice(0, 3)) unordered.push(entries[k]);
    }
    check("references", "must", unordered.length === 0, "References in alphabetical order", { title: `${plural(unordered.length, "reference is", "references are")} out of alphabetical order`, text: "Sort the list by the first author's surname." }, unordered);
    if (style === "APA7") {
      const noParen = entries.filter((p) => yearOf(p) && !new RegExp(`\\((${YEAR}|n\\.d\\.)(,[^)]*)?\\)`).test(p.trim));
      check("references", "must", noParen.length === 0, "Year in brackets after the authors", { title: `${plural(noParen.length, "reference doesn't", "references don't")} have the year in brackets after the authors`, text: "APA 7: Author, A. A., & Author, B. B. (2024). Title. Journal, 12(3), 45–67. https://doi.org/…" }, noParen);
      const oldDoi = entries.filter((p) => /\bdoi:\s*10\.|dx\.doi\.org/i.test(p.trim));
      check("references", "must", oldDoi.length === 0, "DOIs written as https://doi.org/…", { title: `${plural(oldDoi.length, "DOI is", "DOIs are")} in the old form`, text: 'Write DOIs as "https://doi.org/10.…", not "doi:10.…".' }, oldDoi);
      const etal = entries.filter((p) => /\bet al\b/i.test(authorsOf(p)));
      check("references", "must", etal.length === 0, 'No "et al." in the reference list', { title: `${plural(etal.length, "reference uses", "references use")} "et al." in the list`, text: "APA 7 lists up to 20 authors in the reference list; use et al. only in the text." }, etal);
      const and = entries.filter((p) => /,\s+and\s+[A-Z]/.test(authorsOf(p).replace(/(^|\s)([a-z])/g, (m, s, c) => s + c.toUpperCase())));
      check("references", "must", and.length === 0, 'Ampersand ("&") before the last author', { title: `${plural(and.length, "reference uses", "references use")} "and" before the last author`, text: 'APA 7 uses "&": Okafor, C., & Eze, N. (2024).' }, and);
    }
    if (rules.text.references.hanging) {
      const noHang = entries.filter((p) => p.indHanging < 0.2 && !(p.indFirst < 0));
      check("text", "format", noHang.length === 0, "References with a hanging indent", { title: `${plural(noHang.length, "reference has", "references have")} no hanging indent`, text: "" }, noHang);
    }
    if (rules.references.crossCheck) {
      const keyed = entries.map((p) => ({ p, a: authorsOf(p), y: (yearOf(p) || "").toLowerCase() }));
      const unlisted = new Map();
      const citedEntries = new Set();
      for (const c of ay) {
        const hit = keyed.filter((e) => e.y === c.year.toLowerCase() && e.a.includes(c.name.toLowerCase()));
        if (hit.length) hit.forEach((e) => citedEntries.add(e.p));
        else unlisted.set(`${c.name} (${c.year})`, 1);
      }
      const ul = [...unlisted.keys()];
      check("references", "must", ul.length === 0, "Every citation is in the list", { title: `${plural(ul.length, "citation isn't", "citations aren't")} in the reference list`, text: ul.slice(0, 10).join("; ") + (ul.length > 10 ? `; and ${ul.length - 10} more` : "") }, null);
      const never = entries.filter((p) => !citedEntries.has(p));
      check("references", "must", never.length === 0, "Every reference is cited", { title: `${plural(never.length, "reference is", "references are")} never cited in the text`, text: never.slice(0, 6).map((p) => p.trim.slice(0, 50) + "…").join("; ") }, never);
    }
  }
  const sp = rules.text.references.spacing;
  const badSp = entries.filter((p) => p.spacing == null || Math.abs(p.spacing - sp) > 0.06);
  check("text", "format", badSp.length === 0, `Reference list spacing ${spacingWord(sp)}`, { title: `Reference list spacing isn't ${spacingWord(sp)} in ${plural(badSp.length, "entry", "entries")}`, text: "" }, badSp);
  if (rules.references.recency) {
    const { years, percent } = rules.references.recency;
    const ys = entries.map((p) => Number((yearOf(p) || "").slice(0, 4))).filter((y) => y > 1800);
    if (ys.length) {
      const recent = ys.filter((y) => y >= now.getFullYear() - years).length;
      const pc = Math.round((100 * recent) / ys.length);
      check("references", "must", pc >= percent, `Recent sources (${pc}% from the last ${years} years)`, { title: `Only ${pc}% of references are from the last ${years} years; at least ${percent}% are needed`, text: `${recent} of ${ys.length} references are from ${now.getFullYear() - years} or later.` }, [heading]);
    }
  }
}

// ---------------------------------------------------------------- spelling
const PAIRS = [
  ["organisation", "organization"], ["organisations", "organizations"], ["organised", "organized"], ["recognise", "recognize"], ["recognised", "recognized"], ["utilise", "utilize"], ["utilised", "utilized"], ["utilisation", "utilization"],
  ["minimise", "minimize"], ["maximise", "maximize"], ["emphasise", "emphasize"], ["characterised", "characterized"], ["randomised", "randomized"], ["randomisation", "randomization"], ["standardised", "standardized"],
  ["analyse", "analyze"], ["analysed", "analyzed"], ["analysing", "analyzing"], ["behaviour", "behavior"], ["behaviours", "behaviors"], ["behavioural", "behavioral"], ["colour", "color"], ["favour", "favor"], ["favourable", "favorable"],
  ["labour", "labor"], ["centre", "center"], ["centres", "centers"], ["fibre", "fiber"], ["litre", "liter"], ["paediatric", "pediatric"], ["haemoglobin", "hemoglobin"], ["anaemia", "anemia"], ["oedema", "edema"], ["oestrogen", "estrogen"],
  ["orthopaedic", "orthopedic"], ["haemorrhage", "hemorrhage"], ["ageing", "aging"], ["modelling", "modeling"], ["counselling", "counseling"], ["enrolment", "enrollment"], ["defence", "defense"], ["hospitalised", "hospitalized"],
  ["categorised", "categorized"], ["generalised", "generalized"], ["summarise", "summarize"], ["summarised", "summarized"], ["prioritise", "prioritize"], ["optimise", "optimize"], ["mobilisation", "mobilization"], ["realise", "realize"],
  ["travelled", "traveled"],
];
const IZE_OK = new Set(["size", "sizes", "sized", "prize", "prizes", "seize", "seized", "maize", "capsize", "downsize", "oversize", "oversized", "resize", "resized", "outsize", "baize", "citizen"]);

function spellingCheck({ P, rules, fail, check }) {
  const uk = rules.terms.spelling === "UK";
  const text = P.filter((p) => (p.region === "chapter" || (p.region === "front" && p.frontSection !== "Title page")) && !p.inToc && p.tableIndex == null).map((p) => p.text).join("\n");
  const counts = new Map();
  for (const [u, a] of PAIRS) {
    const wrong = uk ? a : u;
    const n = (text.match(new RegExp(`\\b${wrong}\\b`, "g")) || []).length; // lower case only: "World Health Organization" is a name
    if (n) counts.set(wrong, { n, right: uk ? u : a });
  }
  if (uk)
    for (const m of text.matchAll(/\b([a-z]{3,}(?:iz(?:e|ed|es|ing|ation|ations)))\b/g)) {
      const w = m[1].toLowerCase();
      if (IZE_OK.has(w) || counts.has(w)) continue;
      counts.set(w, { n: (counts.get(w)?.n || 0) + 1, right: w.replace(/iz(e|ed|es|ing|ation|ations)$/, "is$1") });
    }
  const list = [...counts.entries()].sort((a, b) => b[1].n - a[1].n);
  const n = list.reduce((a, [, v]) => a + v.n, 0);
  check("language", "advice", n === 0, null, { title: `${plural(n, "word uses", "words use")} ${uk ? "US" : "UK"} spelling; the rule is ${uk ? "UK" : "US"} English`, text: list.slice(0, 8).map(([w, v]) => `${w} → ${v.right}${v.n > 1 ? ` (${v.n})` : ""}`).join(", ") }, null);
}
