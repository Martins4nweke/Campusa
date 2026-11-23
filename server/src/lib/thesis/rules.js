// Thesis format checker (2026-11-23): what a department's rules look like, the starting templates, and the
// tidy-up that makes any saved rules safe to check against. Nothing here is fixed to one country: paper size,
// spelling, the words used ("thesis", "dissertation") and chapter labels are all the department's choice.

export const SECTION_CATALOG = {
  title_page: { title: "Title page", aliases: [] },
  certification: { title: "Certification", aliases: ["certification", "approval page", "approval", "certificate of approval", "supervisor's certification", "certification page"] },
  declaration: { title: "Declaration of originality", aliases: ["declaration", "declaration of originality", "student's declaration", "declaration by candidate", "plagiarism declaration"] },
  ai_declaration: {
    title: "AI use declaration",
    aliases: ["ai use declaration", "declaration of ai use", "declaration on the use of ai", "declaration on use of artificial intelligence", "use of artificial intelligence", "use of generative ai", "generative ai declaration", "artificial intelligence declaration", "ai statement", "ai declaration", "statement on the use of ai", "declaration of the use of generative ai", "use of ai tools"],
  },
  ethics_statement: { title: "Ethics approval statement", aliases: ["ethics statement", "ethical approval", "ethics approval", "ethical clearance", "statement of ethical approval"] },
  similarity_statement: { title: "Similarity (Turnitin) statement", aliases: ["similarity report", "similarity statement", "turnitin report", "turnitin statement", "originality report", "plagiarism report", "similarity index"] },
  dedication: { title: "Dedication", aliases: ["dedication"] },
  acknowledgements: { title: "Acknowledgements", aliases: ["acknowledgements", "acknowledgement", "acknowledgments", "acknowledgment"] },
  abstract: { title: "Abstract", aliases: ["abstract", "summary", "executive summary"] },
  toc: { title: "Table of contents", aliases: ["table of contents", "contents", "table of content"] },
  list_tables: { title: "List of tables", aliases: ["list of tables"] },
  list_figures: { title: "List of figures", aliases: ["list of figures", "list of figures and illustrations"] },
  abbreviations: { title: "List of abbreviations", aliases: ["list of abbreviations", "abbreviations", "abbreviations and acronyms", "list of acronyms", "acronyms"] },
};

const S = (key, required = true, extra = {}) => ({ key, title: SECTION_CATALOG[key].title, aliases: SECTION_CATALOG[key].aliases, required, ...extra });
const sub = (title, aliases = [], required = true) => ({ title, aliases: [title.toLowerCase(), ...aliases], required });

export const DEFAULT_AI_WORDING =
  "State which AI tools you used (for example ChatGPT, Gemini, Grammarly, QuillBot), what you used them for (language editing, analysis, coding, finding sources) and confirm that the ideas, analysis and conclusions are your own. If you used none, write: \"No AI tools were used in preparing this work.\"";

const HEALTH_CHAPTERS = [
  {
    n: 1,
    title: "Introduction",
    subsections: [
      sub("Background to the study", ["background", "background of the study", "introduction"]),
      sub("Statement of the problem", ["problem statement", "research problem"]),
      sub("Aim of the study", ["aim", "purpose of the study", "general objective"]),
      sub("Objectives of the study", ["objectives", "specific objectives", "research objectives"]),
      sub("Research questions", ["research question"]),
      sub("Hypotheses", ["hypothesis", "research hypotheses", "null hypotheses"], false),
      sub("Significance of the study", ["significance", "justification", "rationale", "justification of the study"]),
      sub("Scope of the study", ["scope", "delimitation", "delimitations", "scope and delimitation"], false),
      sub("Operational definition of terms", ["definition of terms", "operational definitions", "operational definition"]),
    ],
  },
  { n: 2, title: "Literature review", subsections: [] },
  {
    n: 3,
    title: "Methodology",
    subsections: [
      sub("Research design", ["study design", "design"]),
      sub("Study setting", ["setting", "study area", "area of study", "research setting"]),
      sub("Study population", ["population", "target population", "population of the study", "participants"]),
      sub("Sampling technique", ["sampling", "sampling procedure", "sampling method", "sampling techniques"]),
      sub("Sample size", ["sample size determination", "sample size calculation"]),
      sub("Instruments", ["instrument", "research instrument", "data collection instrument", "instrumentation", "measures", "outcome measures"]),
      sub("Validity and reliability", ["validity", "reliability", "validity of the instrument", "reliability of the instrument"]),
      sub("Procedure for data collection", ["data collection", "data collection procedure", "procedure"]),
      sub("Data analysis", ["method of data analysis", "statistical analysis", "data analysis technique"]),
      sub("Ethical considerations", ["ethical consideration", "ethics", "ethical approval", "ethical issues"]),
    ],
  },
  { n: 4, title: "Results", subsections: [] },
  {
    n: 5,
    title: "Discussion",
    subsections: [sub("Discussion", ["discussion of findings"]), sub("Conclusion", ["conclusions"]), sub("Recommendations", ["recommendation"])],
  },
];

const FRONT_FULL = [
  S("title_page"),
  S("certification"),
  S("declaration"),
  S("ai_declaration", true, { wording: DEFAULT_AI_WORDING }),
  S("dedication", false),
  S("acknowledgements", false),
  S("abstract"),
  S("toc"),
  S("list_tables", false),
  S("list_figures", false),
  S("abbreviations", false),
];

const H = (size, bold, caps, align) => ({ size, bold, caps, align });

function base() {
  return {
    schema: 1,
    terms: { work: "thesis", chapterLabel: "CHAPTER ONE", spelling: "UK", unit: "in" },
    page: {
      size: "A4",
      margins: { top: 1, bottom: 1, left: 1.5, right: 1 },
      allowLandscape: true,
      pageNumbers: { front: "lowerRoman", main: "decimal", position: "bottom-center" },
    },
    text: {
      body: { font: "Times New Roman", size: 12, spacing: 1.5, align: "justify" },
      headings: { 1: H(14, true, true, "center"), 2: H(12, true, false, "left"), 3: H(12, true, false, "left") },
      tables: { size: 10, sizeMax: 12 },
      references: { spacing: 1, hanging: true },
      checkSpelling: true,
    },
    front: { order: true, sections: FRONT_FULL.map((s) => ({ ...s })) },
    abstract: { maxWords: 300, minWords: 0, structured: true, keywords: { min: 3, max: 6 } },
    chapters: { numbering: "decimal", subsectionsRequired: true, list: HEALTH_CHAPTERS.map((c) => ({ ...c, minWords: null, maxWords: null })) },
    captions: {
      table: { label: "Table", position: "above" },
      figure: { label: "Figure", position: "below" },
      numbering: "chapter",
      separator: ":",
      sourceRequired: false,
      mentionedInText: true,
    },
    references: { style: "APA7", recency: { years: 10, percent: 70 }, crossCheck: true },
    integrity: { ethics: { required: true, numberRequired: true, appendixRequired: true } },
    appendices: {
      required: [
        { title: "Ethical approval letter", aliases: ["ethical approval", "ethics approval", "ethical clearance", "ethics committee", "approval letter"] },
        { title: "Informed consent form", aliases: ["informed consent", "consent form", "participant information"] },
        { title: "Data collection instrument", aliases: ["questionnaire", "instrument", "interview guide", "data collection", "proforma", "data extraction", "checklist"] },
      ],
    },
    similarity: { turnitinRequired: false, max: 20, maxAgeDays: 30, exclude: "references, quotes, matches under 8 words", library: { on: true, flagOver: 10 } },
  };
}

export const TEMPLATES = {
  vancouver: {
    label: "Vancouver (health sciences)",
    make() {
      const r = base();
      r.references.style = "Vancouver";
      r.text.references = { spacing: 1, hanging: false };
      return r;
    },
  },
  apa7: {
    label: "APA 7 thesis",
    make() {
      const r = base();
      r.terms.spelling = "US";
      r.terms.chapterLabel = "Chapter 1";
      r.page.size = "Letter";
      r.page.margins = { top: 1, bottom: 1, left: 1, right: 1 };
      r.page.pageNumbers.position = "top-right";
      r.text.body = { font: "Times New Roman", size: 12, spacing: 2, align: "left" };
      r.text.headings = { 1: H(12, true, false, "center"), 2: H(12, true, false, "left"), 3: H(12, true, false, "left") };
      r.text.references = { spacing: 2, hanging: true };
      r.references.style = "APA7";
      r.abstract.maxWords = 250;
      r.abstract.structured = false;
      return r;
    },
  },
  harvard: {
    label: "Harvard (UK)",
    make() {
      const r = base();
      r.terms.chapterLabel = "Chapter 1";
      r.terms.unit = "cm";
      r.page.margins = { top: 2.5 / 2.54, bottom: 2.5 / 2.54, left: 4 / 2.54, right: 2.5 / 2.54 };
      r.text.body = { font: "Arial", size: 11, spacing: 1.5, align: "left" };
      r.text.headings = { 1: H(14, true, false, "left"), 2: H(12, true, false, "left"), 3: H(11, true, false, "left") };
      r.references.style = "Harvard";
      r.abstract.structured = false;
      return r;
    },
  },
};

export const REFERENCE_STYLES = ["APA7", "Vancouver", "Harvard"];
const SIZES = ["A4", "Letter"];
const ALIGNS = ["justify", "left", "center", "right"];
const NUMFMTS = ["lowerRoman", "upperRoman", "decimal"];
const POSITIONS = ["bottom-center", "bottom-right", "bottom-left", "top-center", "top-right", "top-left"];
const LABELS = ["CHAPTER ONE", "Chapter One", "CHAPTER 1", "Chapter 1", "1"];

const n = (v, lo, hi, d) => {
  const x = Number(v);
  return Number.isFinite(x) ? Math.min(hi, Math.max(lo, x)) : d;
};
const pick = (v, list, d) => (list.includes(v) ? v : d);
const str = (v, max = 200, d = "") => (typeof v === "string" ? v.slice(0, max) : d);
const bool = (v, d) => (typeof v === "boolean" ? v : d);
const strList = (v, max = 20) => (Array.isArray(v) ? v.filter((x) => typeof x === "string" && x.trim()).slice(0, max).map((x) => x.trim().slice(0, 120)) : []);

// Whatever arrives from the setup form, this returns complete, safe rules (missing parts filled from the default).
export function normalizeRules(input) {
  const d = base();
  const r = input && typeof input === "object" ? input : {};
  const t = r.terms || {};
  const pg = r.page || {};
  const m = pg.margins || {};
  const pn = pg.pageNumbers || {};
  const tx = r.text || {};
  const head = (lvl) => {
    const h = (tx.headings || {})[lvl] || {};
    const dh = d.text.headings[lvl];
    return { size: n(h.size, 6, 36, dh.size), bold: bool(h.bold, dh.bold), caps: bool(h.caps, dh.caps), align: pick(h.align, ALIGNS, dh.align) };
  };
  const ab = r.abstract || {};
  const ch = r.chapters || {};
  const cap = r.captions || {};
  const ref = r.references || {};
  const eth = (r.integrity || {}).ethics || {};
  const sim = r.similarity || {};
  const section = (s) => {
    const cat = SECTION_CATALOG[s?.key];
    const out = {
      key: cat ? s.key : "custom",
      title: str(s?.title, 120, cat?.title || "Section"),
      aliases: [...new Set([...(cat?.aliases || []), ...strList(s?.aliases), str(s?.title, 120).toLowerCase()].filter(Boolean))],
      required: bool(s?.required, true),
    };
    if (s?.wording) out.wording = str(s.wording, 2000);
    return out;
  };
  return {
    schema: 1,
    terms: {
      work: str(t.work, 40, d.terms.work) || d.terms.work,
      chapterLabel: pick(t.chapterLabel, LABELS, d.terms.chapterLabel),
      spelling: pick(t.spelling, ["UK", "US", "any"], d.terms.spelling),
      unit: pick(t.unit, ["in", "cm"], d.terms.unit),
    },
    page: {
      size: pick(pg.size, SIZES, d.page.size),
      margins: {
        top: n(m.top, 0.2, 3, d.page.margins.top),
        bottom: n(m.bottom, 0.2, 3, d.page.margins.bottom),
        left: n(m.left, 0.2, 3, d.page.margins.left),
        right: n(m.right, 0.2, 3, d.page.margins.right),
      },
      allowLandscape: bool(pg.allowLandscape, true),
      // optional length limit, in pages (2026-11-23); "main" = Chapter One to the end of the references
      limit: {
        minPages: pg.limit?.minPages ? n(pg.limit.minPages, 1, 2000, null) : null,
        maxPages: pg.limit?.maxPages ? n(pg.limit.maxPages, 1, 2000, null) : null,
        scope: pick(pg.limit?.scope, ["main", "all"], "main"),
      },
      pageNumbers: {
        front: pick(pn.front, NUMFMTS, d.page.pageNumbers.front),
        main: pick(pn.main, NUMFMTS, d.page.pageNumbers.main),
        position: pick(pn.position, POSITIONS, d.page.pageNumbers.position),
      },
    },
    text: {
      body: {
        font: str(tx.body?.font, 60, d.text.body.font) || d.text.body.font,
        size: n(tx.body?.size, 6, 24, d.text.body.size),
        spacing: n(tx.body?.spacing, 1, 3, d.text.body.spacing),
        align: pick(tx.body?.align, ALIGNS, d.text.body.align),
      },
      headings: { 1: head(1), 2: head(2), 3: head(3) },
      tables: { size: n(tx.tables?.size, 6, 14, d.text.tables.size), sizeMax: n(tx.tables?.sizeMax, 6, 16, d.text.tables.sizeMax) },
      references: { spacing: n(tx.references?.spacing, 1, 3, d.text.references.spacing), hanging: bool(tx.references?.hanging, d.text.references.hanging) },
      checkSpelling: bool(tx.checkSpelling, true),
    },
    front: {
      order: bool(r.front?.order, true),
      sections: Array.isArray(r.front?.sections) ? r.front.sections.slice(0, 30).map(section) : d.front.sections,
    },
    abstract: {
      maxWords: n(ab.maxWords, 0, 5000, d.abstract.maxWords),
      minWords: n(ab.minWords, 0, 5000, 0),
      structured: bool(ab.structured, d.abstract.structured),
      keywords: { min: n(ab.keywords?.min, 0, 20, 3), max: n(ab.keywords?.max, 0, 30, 6) },
    },
    chapters: {
      numbering: pick(ch.numbering, ["decimal", "none"], "decimal"),
      subsectionsRequired: bool(ch.subsectionsRequired, true),
      list: Array.isArray(ch.list)
        ? ch.list.slice(0, 15).map((c, i) => ({
            n: n(c?.n, 1, 20, i + 1),
            title: str(c?.title, 120, `Chapter ${i + 1}`),
            minWords: c?.minWords ? n(c.minWords, 0, 200000, null) : null,
            maxWords: c?.maxWords ? n(c.maxWords, 0, 200000, null) : null,
            subsections: Array.isArray(c?.subsections)
              ? c.subsections.slice(0, 40).map((s) => ({
                  title: str(s?.title, 120, "Section"),
                  aliases: [...new Set([str(s?.title, 120).toLowerCase(), ...strList(s?.aliases)].filter(Boolean))],
                  required: bool(s?.required, true),
                }))
              : [],
          }))
        : d.chapters.list,
    },
    captions: {
      table: { label: str(cap.table?.label, 30, "Table") || "Table", position: pick(cap.table?.position, ["above", "below"], "above") },
      figure: { label: str(cap.figure?.label, 30, "Figure") || "Figure", position: pick(cap.figure?.position, ["above", "below"], "below") },
      numbering: pick(cap.numbering, ["chapter", "continuous"], "chapter"),
      separator: pick(cap.separator, [":", ".", " -", "none"], ":"),
      sourceRequired: bool(cap.sourceRequired, false),
      mentionedInText: bool(cap.mentionedInText, true),
    },
    references: {
      style: pick(ref.style, REFERENCE_STYLES, d.references.style),
      recency: ref.recency === null || ref.recency?.off ? null : { years: n(ref.recency?.years, 1, 50, 10), percent: n(ref.recency?.percent, 0, 100, 70) },
      crossCheck: bool(ref.crossCheck, true),
    },
    integrity: {
      ethics: { required: bool(eth.required, true), numberRequired: bool(eth.numberRequired, true), appendixRequired: bool(eth.appendixRequired, true) },
    },
    appendices: {
      required: Array.isArray(r.appendices?.required)
        ? r.appendices.required.slice(0, 20).map((a) => ({ title: str(a?.title, 120, "Appendix"), aliases: [...new Set([str(a?.title, 120).toLowerCase(), ...strList(a?.aliases)].filter(Boolean))] }))
        : d.appendices.required,
    },
    similarity: {
      turnitinRequired: bool(sim.turnitinRequired, false),
      max: n(sim.max, 0, 100, 20),
      maxAgeDays: n(sim.maxAgeDays, 1, 3650, 30),
      exclude: str(sim.exclude, 200, d.similarity.exclude),
      library: { on: bool(sim.library?.on, true), flagOver: n(sim.library?.flagOver, 1, 100, 10) },
    },
  };
}

export function templateRules(key) {
  const t = TEMPLATES[key] || TEMPLATES.vancouver;
  return normalizeRules(t.make());
}

// ---- wording shared by the checker, the student report and the rules PDF ----
export const NUMBER_WORDS = ["", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine", "ten", "eleven", "twelve", "thirteen", "fourteen", "fifteen"];

export function chapterLabelFor(style, k) {
  const w = NUMBER_WORDS[k] || String(k);
  if (style === "CHAPTER ONE") return `CHAPTER ${w.toUpperCase()}`;
  if (style === "Chapter One") return `Chapter ${w[0].toUpperCase()}${w.slice(1)}`;
  if (style === "CHAPTER 1") return `CHAPTER ${k}`;
  if (style === "Chapter 1") return `Chapter ${k}`;
  return `${k}`;
}

export const fmtLength = (inches, unit) => (unit === "cm" ? `${(inches * 2.54).toFixed(1)} cm` : `${Math.round(inches * 100) / 100}"`);
export const ALIGN_WORD = { justify: "justified", left: "left-aligned", center: "centred", right: "right-aligned", both: "justified" };
export const NUMFMT_WORD = { lowerRoman: "i, ii, iii", upperRoman: "I, II, III", decimal: "1, 2, 3" };
export const POSITION_WORD = (p) => {
  const [v, h] = String(p || "").split("-");
  return `${v === "top" ? "top" : "bottom"} ${h === "center" ? "centre" : h || "centre"}`;
};
export const spacingWord = (s) => (s === 1 ? "single" : s === 1.5 ? "1.5 lines" : s === 2 ? "double" : `${s} lines`);
