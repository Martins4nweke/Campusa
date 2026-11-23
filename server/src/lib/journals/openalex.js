// Manuscript checker (2026-11-23): finding a journal by name or ISSN in OpenAlex, the free open database of
// research (no key needed). Results are cached for a day so typing the same name again costs nothing.
// Env: OPENALEX_API_KEY (required by OpenAlex since Feb 2026; free at openalex.org/settings/api, $1 of free use a day,
// a name search costs about $0.001). OPENALEX_EMAIL is optional.
const cache = new Map(); // query -> { at, list }
const DAY = 24 * 3600 * 1000;

export class OpenAlexError extends Error {}
export const openAlexKey = () => (process.env.OPENALEX_API_KEY ? `&api_key=${encodeURIComponent(process.env.OPENALEX_API_KEY)}` : "");

export async function searchJournals(q) {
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
