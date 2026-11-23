// Manuscript checker (2026-11-23): finding a journal by name or ISSN in OpenAlex, the free open database of
// research (no key needed). Results are cached for a day so typing the same name again costs nothing.
// Env: OPENALEX_API_KEY (required by OpenAlex since Feb 2026; free at openalex.org/settings/api, $1 of free use a day,
// a name search costs about $0.001). OPENALEX_EMAIL is optional.
const cache = new Map(); // query -> { at, list }
const DAY = 24 * 3600 * 1000;

export class OpenAlexError extends Error {}
export const openAlexKey = () => (process.env.OPENALEX_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY)}` : "");

async function oaSearch(q) {
  const query = String(q || "").trim().slice(0, 120);
  if (query.length < 3) return [];
  const key = query.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.list;
  const issn = /^\d{4}-?\d{3}[\dxX]$/.test(query) ? query.replace(/^(\d{4})-?/, "$1-").toUpperCase() : null;
  const params = new URLSearchParams({
    "per-page": "8",
    select: "id,display_name,issn_l,issn,host_organization_name,homepage_url,is_oa,is_in_doaj,apc_usd,type,works_count",
  });
  if (issn) params.set("filter", `issn:${issn}`);
  else {
    params.set("search", query);
    params.set("filter", "type:journal");
  }
  if (process.env.OPENALEX_API_KEY) params.set("api_key", process.env.OPENALEX_API_KEY);
  if (process.env.OPENALEX_EMAIL) params.set("mailto", process.env.OPENALEX_EMAIL);
  let data;
  let res;
  try {
    res = await fetch(`https://api.openalex.org/sources?${params}`, { signal: AbortSignal.timeout(12000) });
  } catch {
    throw new OpenAlexError("The journal database (OpenAlex) couldn't be reached. Try again in a minute.");
  }
  if (!res.ok) {
    console.warn("[openalex] sources", res.status, (await res.text().catch(() => "")).slice(0, 200));
    throw new OpenAlexError(
      [401, 403, 429].includes(res.status)
        ? process.env.OPENALEX_API_KEY
          ? "The journal database (OpenAlex) refused the search: its daily allowance may be used up. Try again tomorrow."
          : "Journal search isn't set up yet: the server needs an OpenAlex key (OPENALEX_API_KEY). Ask the platform admin."
        : `The journal database (OpenAlex) didn't answer (${res.status}). Try again in a minute.`
    );
  }
  data = await res.json().catch(() => ({}));
  const list = (data.results || []).map((s) => ({
    openalexId: String(s.id || "").replace("https://openalex.org/", ""),
    name: s.display_name,
    issn: s.issn_l || (s.issn || [])[0] || null,
    publisher: s.host_organization_name || null,
    homepage: s.homepage_url || null,
    isOa: !!s.is_oa,
    inDoaj: !!s.is_in_doaj,
    apcUsd: s.apc_usd ?? null,
    works: s.works_count || 0,
  }));
  cache.set(key, { at: Date.now(), list });
  if (cache.size > 2000) cache.delete(cache.keys().next().value);
  return list;
}

// OpenAlex type-ahead: journals with a word starting with these letters.
async function oaStart(prefix) {
  const key = "start:" + prefix;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.list;
  try {
    const res = await fetch(`https://api.openalex.org/autocomplete/sources?q=${encodeURIComponent(prefix)}${openAlexKey()}`, { signal: AbortSignal.timeout(10000) });
    if (!res.ok) return [];
    const data = await res.json();
    const list = (data.results || []).map((s) => ({
      openalexId: String(s.id || "").replace("https://openalex.org/", ""),
      name: s.display_name,
      issn: /^\d{4}-\d{3}[\dX]$/i.test(s.external_id || "") ? s.external_id : null,
      publisher: s.hint || null,
      homepage: null,
      works: s.works_count || 0,
    }));
    cache.set(key, { at: Date.now(), list });
    return list;
  } catch {
    return [];
  }
}

// Spelling mistakes (2026-11-23). How alike two names are, 0..1 (shared 3-letter pieces), ignoring case, accents,
// punctuation, "&"/"and" and small words like "of", "in", "the".
const SMALL = new Set(["of", "in", "the", "and", "for", "on", "a", "an", "de", "la", "journal"]);
export const normName = (x) =>
  String(x || "")
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9 ]+/g, " ")
    .split(/\s+/)
    .filter((w) => w && !SMALL.has(w))
    .join(" ");
function grams(x) {
  const t = ` ${normName(x)} `;
  const g = new Set();
  for (let k = 0; k < t.length - 2; k++) g.add(t.slice(k, k + 3));
  return g;
}
export function likeness(a, b) {
  const A = grams(a), B = grams(b);
  if (!A.size || !B.size) return 0;
  let n = 0;
  for (const x of A) if (B.has(x)) n++;
  return (2 * n) / (A.size + B.size);
}

// Search by name, forgiving spelling: the name as typed first; if that finds nothing close, the same search with each
// word left out in turn (a misspelt word stops OpenAlex matching), then the closest names win. Returns
// { list, fuzzy } where fuzzy means "closest matches", not an exact hit.
export async function searchJournals(q) {
  const query = String(q || "").trim().slice(0, 120);
  const first = await oaSearch(query);
  if (/^\d{4}-?\d{3}[\dxX]$/.test(query)) return { list: first, fuzzy: false };
  const close = (l) => l.filter((j) => likeness(query, j.name) >= 0.6);
  if (close(first).length) return { list: first, fuzzy: false };
  const words = query.split(/\s+/).filter((w) => w.length > 2 && !SMALL.has(w.toLowerCase()));
  const tries = new Set();
  if (words.length > 1) for (let k = 0; k < words.length && tries.size < 6; k++) tries.add(words.filter((_, i) => i !== k).join(" "));
  if (words.length === 1 && words[0].length > 5) tries.add(words[0].slice(0, Math.ceil(words[0].length / 2))); // one long misspelt word: its start
  // Each long word cut short (the start of a word is usually spelt right), looked up in OpenAlex's type-ahead.
  const starts = [...new Set(words.filter((w) => w.length >= 5).sort((a, b) => b.length - a.length).slice(0, 4).map((w) => w.slice(0, Math.max(4, Math.ceil(w.length * 0.6))).toLowerCase()))];
  const seen = new Map(first.map((j) => [j.openalexId, j]));
  const more = await Promise.all([...[...tries].filter((t) => t.length >= 3).map((t) => oaSearch(t).catch(() => [])), ...starts.map((t) => oaStart(t))]);
  for (const l of more) for (const j of l) if (!seen.has(j.openalexId)) seen.set(j.openalexId, j);
  const ranked = [...seen.values()]
    .map((j) => ({ ...j, likeness: Math.round(likeness(query, j.name) * 100) / 100 }))
    .filter((j) => j.likeness >= 0.35)
    .sort((a, b) => b.likeness - a.likeness || b.works - a.works)
    .slice(0, 8);
  return { list: ranked, fuzzy: true };
}
