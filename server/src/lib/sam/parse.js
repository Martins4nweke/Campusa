// Sam (2026-11-24): reference checker. Splitting a pasted reference list into entries, and reading what each entry
// says (DOI, PMID, year, first author, a title guess), so it can be looked up and compared with the real record.

export const norm = (s) =>
  String(s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
export const words = (s) => norm(s).split(" ").filter(Boolean);

const NUM_START = /^\s*(?:\[(\d{1,4})\]|(\d{1,4})[.)]\s|(\d{1,4})\s+(?=[A-Z]))/;
// A line that starts a new APA/Harvard entry: "Okafor, C." / "Okafor C," / "World Health Organization." / "van der Berg, A."
const AUTHOR_START = /^\s*(?:(?:van|von|de|der|da|di|le|la|el|al)\s+)*[A-Z][A-Za-z'’\-]+(?:\s+[A-Z][A-Za-z'’\-]+){0,3},?\s+(?:[A-Z]\.|[A-Z]{1,3}[,.\s]|[A-Z][a-z]+)/;

// Pasted text -> entries. Numbered lists split at the numbers; otherwise one paragraph (line) per entry, joining lines
// that continue the previous one (a reference broken over two lines).
export function splitReferences(text) {
  const lines = String(text || "")
    .replace(/\r/g, "")
    .split("\n")
    .map((l) => l.replace(/\s+/g, " ").trim())
    .filter((l) => l && !/^(references|reference list|bibliography|works cited|literature cited)$/i.test(l));
  if (!lines.length) return [];
  const numbered = lines.filter((l) => NUM_START.test(l)).length >= Math.max(2, lines.length * 0.4);
  const out = [];
  for (const l of lines) {
    const starts = numbered ? NUM_START.test(l) : AUTHOR_START.test(l) || /^\s*[A-Z]/.test(l);
    const prev = out[out.length - 1];
    const author = AUTHOR_START.test(l);
    const continues = prev && (numbered ? !starts : !starts || /[,;:&]$|\b(and|&)$/.test(prev) || (/^[a-z(\d]/.test(l) && !author) || /^(https?:|doi)/i.test(l));
    if (continues) out[out.length - 1] = `${prev} ${l}`;
    else out.push(l);
  }
  return out.filter((x) => words(x).length >= 3).slice(0, 600);
}

const DOI_RE = /\b(10\.\d{4,9}\/[^\s"<>]+)/i;
export function cleanDoi(d) {
  return String(d || "")
    .trim()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//i, "")
    .replace(/^doi:\s*/i, "")
    .replace(/[.,;)\]]+$/, "")
    .toLowerCase();
}

// One entry -> what it claims.
export function readReference(raw, i) {
  const text = String(raw || "").trim();
  const m = text.match(NUM_START);
  const n = m ? Number(m[1] || m[2] || m[3]) : null;
  const body = m ? text.slice(m[0].length).trim() : text;
  const doiM = body.match(DOI_RE);
  const doi = doiM ? cleanDoi(doiM[1]) : null;
  const pmid = (body.match(/\bPMID:?\s*(\d{5,9})\b/i) || [])[1] || null;
  const years = [...body.matchAll(/(?:^|[^\d])((?:1[89]|20)\d{2})(?=[a-z]?[^\d]|$)/g)].map((x) => Number(x[1])).filter((y) => y <= new Date().getFullYear() + 1);
  // APA/Harvard: (2021) right after the authors; Vancouver: "Journal. 2021;12(3)"
  const yParen = body.match(/\(((?:1[89]|20)\d{2})[a-z]?(?:,[^)]*)?\)/);
  const yVanc = body.match(/[.?]\s*((?:1[89]|20)\d{2})(?:\s+[A-Z][a-z]{2}(?:\s+\d{1,2})?)?\s*;/);
  const year = yParen ? Number(yParen[1]) : yVanc ? Number(yVanc[1]) : years[0] || null;
  // first author's surname: "Okafor, C." / "Okafor C," / "Okafor CN."
  const fa = body.match(/^\s*((?:(?:van|von|de|der|da|di|le|la|el|al)\s+)*[A-Z][A-Za-z'’\-]+(?:\s+[A-Z][a-z'’\-]+)?)(?=,|\s+[A-Z]{1,3}\b|\s+[A-Z]\.)/);
  const surname = fa ? fa[1] : null;
  const web = !doi && !pmid && /(https?:\/\/|www\.)/i.test(body) && /(retrieved|available (from|at)|accessed|cited \d{4}|\[internet\]|website)/i.test(body);
  return { i, n, raw: text, doi, pmid, year, surname, title: titleGuess(body, year), web };
}

// The title is usually the sentence after the authors (Vancouver) or after "(Year)." (APA/Harvard).
function titleGuess(body, year) {
  let t = body;
  const ap = body.match(/\((?:1[89]|20)\d{2}[a-z]?(?:,[^)]*)?\)\.?\s*(.+)/);
  if (ap) t = ap[1];
  else {
    // Vancouver: authors end at the first ". " after a run of initials
    const v = body.match(/^(?:[^.]{0,400}?\b[A-Z]{1,3}(?:,?\s*et al)?)\.\s+(.+)/);
    if (v) t = v[1];
  }
  t = t.replace(/^['"‘“]/, "");
  const end = t.search(/(?<=[a-z0-9)\]'"’”?])[.?!]['"’”]?\s+(?=[A-Z0-9])|['"’”],\s/);
  t = end > 15 ? t.slice(0, end + 1) : t.slice(0, 250);
  return t.replace(/[.'"’”]+$/, "").trim();
}
