// Manuscript checker (2026-11-23): the shape of a journal's requirements, the JSON schema OpenAI fills in, and the
// tidy-up applied to anything saved or sent back by a person editing them.

const ART = {
  type: "object",
  additionalProperties: false,
  required: ["name", "abstractMaxWords", "abstractStructured", "abstractHeadings", "mainTextMaxWords", "maxTables", "maxFigures", "maxReferences", "keywordsMin", "keywordsMax", "titleMaxWords"],
  properties: {
    name: { type: "string" },
    abstractMaxWords: { type: ["integer", "null"] },
    abstractStructured: { type: ["boolean", "null"] },
    abstractHeadings: { type: "array", items: { type: "string" } },
    mainTextMaxWords: { type: ["integer", "null"] },
    maxTables: { type: ["integer", "null"] },
    maxFigures: { type: ["integer", "null"] },
    maxReferences: { type: ["integer", "null"] },
    keywordsMin: { type: ["integer", "null"] },
    keywordsMax: { type: ["integer", "null"] },
    titleMaxWords: { type: ["integer", "null"] },
  },
};

// What OpenAI must return. Every field is required (strict mode); "unknown" is null or an empty list.
export const REQUIREMENTS_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["found", "sourceUrl", "sourceTitle", "articleTypes", "sections", "declarations", "referenceStyle", "referenceExample", "citationExample", "layout", "titlePage", "tablesFigures", "reportingGuidelines", "aiPolicy", "scope", "impactFactor", "acceptanceRate", "decisionTime", "apc", "fileFormat", "checklist", "draftingTips"],
  properties: {
    found: { type: "boolean", description: "true only if you found the journal's own author/submission guidelines" },
    sourceUrl: { type: "string" },
    sourceTitle: { type: "string" },
    articleTypes: { type: "array", items: ART, description: "Research/original article first" },
    sections: { type: "array", items: { type: "string" }, description: "Main-text headings in order for a research article" },
    declarations: { type: "array", items: { type: "string" }, description: "End-matter statements with the journal's own headings, e.g. Ethics approval and consent to participate" },
    referenceStyle: { type: "string", enum: ["Vancouver", "AMA", "APA7", "Harvard", "Other", "Unknown"] },
    referenceExample: { type: "string" },
    citationExample: { type: "string" },
    layout: {
      type: "object",
      additionalProperties: false,
      required: ["lineSpacing", "lineNumbers", "pageNumbers", "font", "fontSize"],
      properties: {
        lineSpacing: { type: ["number", "null"], description: "1, 1.5 or 2" },
        lineNumbers: { type: ["boolean", "null"] },
        pageNumbers: { type: ["boolean", "null"] },
        font: { type: ["string", "null"] },
        fontSize: { type: ["number", "null"] },
      },
    },
    titlePage: {
      type: "object",
      additionalProperties: false,
      required: ["items", "runningTitle", "orcid"],
      properties: { items: { type: "array", items: { type: "string" } }, runningTitle: { type: ["boolean", "null"] }, orcid: { type: ["boolean", "null"] } },
    },
    tablesFigures: {
      type: "object",
      additionalProperties: false,
      required: ["placement", "notes"],
      properties: { placement: { type: "string", enum: ["in text", "end of manuscript", "separate files", "unknown"] }, notes: { type: "string" } },
    },
    reportingGuidelines: { type: "array", items: { type: "string" } },
    aiPolicy: { type: "string", description: "What the journal says about AI use and how to declare it, or empty" },
    scope: { type: "string", description: "Aims and scope in 2-4 sentences" },
    impactFactor: {
      type: "object",
      additionalProperties: false,
      required: ["value", "year", "source"],
      properties: { value: { type: ["number", "null"] }, year: { type: ["integer", "null"] }, source: { type: "string", description: "Who the journal credits, e.g. Clarivate; empty if none" } },
    },
    acceptanceRate: { type: ["number", "null"], description: "Percent, only if the journal states it" },
    decisionTime: { type: "string", description: "e.g. 'First decision in 30 days' if stated, else empty" },
    apc: {
      type: "object",
      additionalProperties: false,
      required: ["amount", "currency", "notes"],
      properties: { amount: { type: ["number", "null"] }, currency: { type: "string" }, notes: { type: "string" } },
    },
    fileFormat: { type: "string" },
    checklist: { type: "array", items: { type: "string" }, description: "Short 'before you submit' items" },
    draftingTips: { type: "array", items: { type: "string" }, description: "Other rules that matter while drafting" },
  },
};

const str = (v, n = 400) => (typeof v === "string" ? v.trim().slice(0, n) : "");
const int = (v, lo = 0, hi = 100000) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Math.min(hi, Math.max(lo, Math.round(Number(v)))));
const num = (v) => (v === null || v === undefined || v === "" || !Number.isFinite(Number(v)) ? null : Number(v));
const bool = (v) => (typeof v === "boolean" ? v : null);
const list = (v, n = 30, len = 200) => (Array.isArray(v) ? v.map((x) => str(x, len)).filter(Boolean).slice(0, n) : []);
const STYLES = ["Vancouver", "AMA", "APA7", "Harvard", "Other", "Unknown"];

export function normalizeRequirements(r) {
  r = r && typeof r === "object" ? r : {};
  const arts = (Array.isArray(r.articleTypes) ? r.articleTypes : []).slice(0, 12).map((a) => ({
    name: str(a?.name, 80) || "Research article",
    abstractMaxWords: int(a?.abstractMaxWords, 0, 2000),
    abstractStructured: bool(a?.abstractStructured),
    abstractHeadings: list(a?.abstractHeadings, 10, 60),
    mainTextMaxWords: int(a?.mainTextMaxWords, 0, 100000),
    maxTables: int(a?.maxTables, 0, 100),
    maxFigures: int(a?.maxFigures, 0, 100),
    maxReferences: int(a?.maxReferences, 0, 1000),
    keywordsMin: int(a?.keywordsMin, 0, 30),
    keywordsMax: int(a?.keywordsMax, 0, 30),
    titleMaxWords: int(a?.titleMaxWords, 0, 100),
  }));
  if (!arts.length) arts.push(normalizeRequirements({ articleTypes: [{ name: "Research article" }] }).articleTypes[0]);
  const L = r.layout || {};
  const ifs = r.impactFactor || {};
  return {
    found: r.found !== false,
    sourceUrl: str(r.sourceUrl, 500),
    sourceTitle: str(r.sourceTitle, 200),
    articleTypes: arts,
    sections: list(r.sections, 20, 80),
    declarations: list(r.declarations, 20, 120),
    referenceStyle: STYLES.includes(r.referenceStyle) ? r.referenceStyle : "Unknown",
    referenceExample: str(r.referenceExample, 600),
    citationExample: str(r.citationExample, 200),
    layout: {
      lineSpacing: [1, 1.15, 1.5, 2].includes(num(L.lineSpacing)) ? num(L.lineSpacing) : null,
      lineNumbers: bool(L.lineNumbers),
      pageNumbers: bool(L.pageNumbers),
      font: str(L.font, 60) || null,
      fontSize: num(L.fontSize) && num(L.fontSize) >= 6 && num(L.fontSize) <= 24 ? num(L.fontSize) : null,
    },
    titlePage: { items: list(r.titlePage?.items, 15, 120), runningTitle: bool(r.titlePage?.runningTitle), orcid: bool(r.titlePage?.orcid) },
    tablesFigures: {
      placement: ["in text", "end of manuscript", "separate files", "unknown"].includes(r.tablesFigures?.placement) ? r.tablesFigures.placement : "unknown",
      notes: str(r.tablesFigures?.notes, 400),
    },
    reportingGuidelines: list(r.reportingGuidelines, 10, 60),
    aiPolicy: str(r.aiPolicy, 600),
    scope: str(r.scope, 1200),
    // an impact factor counts only when the journal credits Clarivate; anything else is kept to warn about it
    impactFactor: { value: num(ifs.value), year: int(ifs.year, 1990, 2100), source: str(ifs.source, 80) },
    acceptanceRate: num(r.acceptanceRate) !== null && num(r.acceptanceRate) > 0 && num(r.acceptanceRate) <= 100 ? num(r.acceptanceRate) : null,
    decisionTime: str(r.decisionTime, 120),
    apc: { amount: num(r.apc?.amount), currency: str(r.apc?.currency, 8), notes: str(r.apc?.notes, 300) },
    fileFormat: str(r.fileFormat, 120),
    checklist: list(r.checklist, 25, 200),
    draftingTips: list(r.draftingTips, 25, 250),
  };
}

export const isClarivate = (ifs) => !!ifs && ifs.value !== null && /clarivate|journal citation reports|\bjcr\b|web of science/i.test(ifs.source || "");
