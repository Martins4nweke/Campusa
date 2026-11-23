// Manuscript checker (2026-11-23): the only place OpenAI is used. It finds a journal's author guidelines with web
// search and fills in the requirements form (or reads guidelines text a person pasted). Manuscripts are never sent.
// Every call is costed and counted against the platform admin's monthly cap.
//
// Env: OPENAI_API_KEY (already used by Ossevia), JOURNAL_AI_MODEL (default gpt-5.4-mini),
// JOURNAL_AI_PRICES e.g. {"inPerM":0.75,"outPerM":4.5,"searchEach":0.01} (estimates; set them from your invoice).
import { pool } from "../../db/pool.js";
import { recordUsage } from "../usage.js";
import { REQUIREMENTS_SCHEMA, normalizeRequirements } from "./requirements.js";
import { monthSpend, spendCap } from "./store.js";

const MODEL = () => process.env.JOURNAL_AI_MODEL || "gpt-5.4-mini";
function prices() {
  const d = { inPerM: 0.75, outPerM: 4.5, searchEach: 0.01 };
  try {
    return { ...d, ...JSON.parse(process.env.JOURNAL_AI_PRICES || "{}") };
  } catch {
    return d;
  }
}

export class CapReachedError extends Error {}
export class AiUnavailableError extends Error {}

const INSTRUCTIONS = `You read academic journals' author guidelines and record the requirements that matter when drafting and formatting a manuscript.
Use only what the journal's own pages say (the journal or its publisher's site). Do not guess: use null, "" or [] for anything not stated.
Article types: include every one of these that the journal publishes, each with its own limits, using the journal's names: the original research article first, then reviews (narrative review, systematic review / meta-analysis), then protocols (study or trial protocol, systematic review protocol). Look for the journal's "article types" page, which usually lists word, abstract, figure/table and reference limits per type.
Abstract: set abstractStructured to true when the guidelines ask for headings OR list the parts the abstract must cover (for example background, methods, results, conclusions), even without the word "structured"; put those parts in abstractHeadings. Set it to false only when they ask for a single unstructured paragraph.
Layout: give the font and font size only if stated (else null), line spacing as 1, 1.5 or 2.
Keep the journal's own wording for section and declaration headings.
Impact factor: a journal "Impact Factor" shown on the journal's page is Clarivate's Journal Impact Factor (Journal Citation Reports) - give the value, the year and source "Clarivate". Never put the publisher or journal name as the source. CiteScore, SJR and h-index are not impact factors (value null). Report "Global Impact Factor", "SJIF", "Index Copernicus" and similar exactly by their own names.
Write the checklist and drafting tips as short imperative lines.`;

async function callOpenAI({ input, search, instructions = INSTRUCTIONS, schema = REQUIREMENTS_SCHEMA, name = "journal_requirements" }) {
  if (!process.env.OPENAI_API_KEY) throw new AiUnavailableError("Reading journal guidelines isn't set up yet (no OpenAI key on the server).");
  const [spent, cap] = await Promise.all([monthSpend(), spendCap()]);
  if (spent.usd >= cap) throw new CapReachedError("This month's budget for journal look-ups (reading guidelines and indexing checks) has been used up. Journals already read still work; try again next month.");
  const body = {
    model: MODEL(),
    instructions,
    input,
    text: { format: { type: "json_schema", name, schema, strict: true } },
  };
  if (search) body.tools = [{ type: "web_search" }];
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), 150000);
  let res;
  try {
    res = await fetch("https://api.openai.com/v1/responses", {
      method: "POST",
      headers: { Authorization: `Bearer ${process.env.OPENAI_API_KEY}`, "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: ctl.signal,
    });
  } catch {
    throw new AiUnavailableError("The journal's guidelines couldn't be read just now. Try again in a minute, or paste the guidelines text.");
  } finally {
    clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new AiUnavailableError(`The guidelines couldn't be read (${data?.error?.message || res.status}). Try again, or paste the guidelines text.`);
  const searches = (data.output || []).filter((o) => o.type === "web_search_call").length;
  const text = (data.output || [])
    .filter((o) => o.type === "message")
    .flatMap((o) => o.content || [])
    .filter((c) => c.type === "output_text")
    .map((c) => c.text)
    .join("");
  const usage = data.usage || {};
  const p = prices();
  const cost = ((usage.input_tokens || 0) * p.inPerM + (usage.output_tokens || 0) * p.outPerM) / 1e6 + searches * p.searchEach;
  return { text, usage, searches, cost };
}

async function logSpend(journalId, what, r) {
  await pool.query("INSERT INTO journal_ai_spend (journal_id, what, model, input_tokens, output_tokens, searches, cost_usd) VALUES ($1,$2,$3,$4,$5,$6,$7)", [
    journalId,
    what,
    MODEL(),
    r.usage.input_tokens || 0,
    r.usage.output_tokens || 0,
    r.searches,
    Math.round(r.cost * 1e6) / 1e6,
  ]);
  recordUsage({ kind: "journal_" + what, model: MODEL(), input: r.usage.input_tokens, output: r.usage.output_tokens, refId: journalId });
}

function parse(text) {
  try {
    return normalizeRequirements(JSON.parse(text));
  } catch {
    throw new AiUnavailableError("The guidelines were read but couldn't be understood. Try again, or paste the guidelines text.");
  }
}

// Find the journal's guidelines on the web and read them.
export async function readGuidelinesOnline(journal) {
  const input = `Journal: ${journal.name}${journal.issn ? ` (ISSN ${journal.issn})` : ""}${journal.publisher ? `, published by ${journal.publisher}` : ""}${journal.homepage ? `, homepage ${journal.homepage}` : ""}.
Find this journal's official author / submission guidelines (and its about or aims-and-scope page) and record the requirements.`;
  const r = await callOpenAI({ input, search: true });
  await logSpend(journal.id, "read_online", r);
  return parse(r.text);
}

// Read guidelines text a person pasted (no web search: cheaper).
export async function readGuidelinesText(journal, pasted) {
  const input = `Journal: ${journal.name}${journal.issn ? ` (ISSN ${journal.issn})` : ""}.
These are its author guidelines, pasted by a user. Record the requirements; sourceUrl can be empty.
---
${String(pasted).slice(0, 60000)}`;
  const r = await callOpenAI({ input, search: false });
  await logSpend(journal.id, "read_pasted", r);
  return parse(r.text);
}

// Journal finder (2026-11-23): is this journal in Web of Science, Scopus and African Journals Online? One web search
// call per journal, asked for only when someone presses "Check" and saved for everyone (journal_flags).
const IDX = { type: "object", additionalProperties: false, required: ["status", "detail", "evidenceUrl"], properties: { status: { type: "string", enum: ["yes", "no", "unknown"] }, detail: { type: "string" }, evidenceUrl: { type: "string" } } };
const INDEXING_SCHEMA = { type: "object", additionalProperties: false, required: ["webOfScience", "scopus", "ajol"], properties: { webOfScience: IDX, scopus: IDX, ajol: IDX } };
export async function checkIndexing(journal) {
  const input = `Journal: ${journal.name}${journal.issn ? ` (ISSN ${journal.issn})` : ""}${journal.publisher ? `, ${journal.publisher}` : ""}.
Is it currently indexed in (1) Clarivate Web of Science Core Collection (give the index in detail, e.g. SCIE, SSCI, ESCI, AHCI), (2) Scopus (currently covered, not discontinued), (3) African Journals Online (ajol.info)?`;
  const r = await callOpenAI({
    input,
    search: true,
    name: "journal_indexing",
    schema: INDEXING_SCHEMA,
    instructions: `You check where an academic journal is indexed. Prefer the indexes' own sites (mjl.clarivate.com, scopus.com sources, ajol.info) or the journal's own "indexing" page. Answer "yes" only with evidence, "no" only if the index's own list clearly lacks it, otherwise "unknown". evidenceUrl is the page you relied on, or "".`,
  });
  await logSpend(journal.id || null, "indexing", r);
  try {
    return JSON.parse(r.text);
  } catch {
    throw new AiUnavailableError("The indexing check didn't work this time. Try again later.");
  }
}
