// Journal finder (2026-11-23). Journals for a topic, with what is known about each, so people can filter by indexing,
// impact factor, acceptance rate, publishing model and fee, then pick one for the manuscript checker.
//  - Topic match: OpenAlex (free) - journals that published the most articles on the topic in the last 5 years.
//  - DOAJ, open access, fee (APC in US$), citations per paper: OpenAlex.
//  - PubMed: NCBI E-utilities (free) - articles with the journal's ISSN in PubMed in the last 3 years.
//  - Scopus, Web of Science, DHET, AJOL: the lists the platform admin uploads; otherwise a "Check" button (one OpenAI
//    web search per journal, saved for everyone). AJOL also when the journal's homepage is on ajol.info.
//  - Google Scholar: "likely" for any journal with articles online (Scholar indexes almost all of them).
//  - Impact factor and acceptance rate: only from the journal's own guidelines page once it has been read (Clarivate
//    impact factors only); otherwise "not known yet".
import { pool } from "../../db/pool.js";
import { ensureJournalTables } from "./store.js";
import { normalizeRequirements, isClarivate } from "./requirements.js";
import { openAlexKey } from "./openalex.js";

export const LISTS = { scopus: "Scopus", wos: "Web of Science", dhet: "DHET", ajol: "AJOL" };
const cache = new Map();
const DAY = 86400000;
const mail = () => openAlexKey() + (process.env.OPENALEX_EMAIL ? `&mailto=${encodeURIComponent(process.env.OPENALEX_EMAIL)}` : "");
const normIssn = (x) => {
  const m = /(\d{4})-?(\d{3}[\dXx])/.exec(String(x || ""));
  return m ? `${m[1]}-${m[2].toUpperCase()}` : null;
};
export { normIssn };

async function getJson(url, ms = 15000) {
  try {
    const r = await fetch(url, { signal: AbortSignal.timeout(ms) });
    if (!r.ok) console.warn("[journal finder]", url.split("?")[0], r.status);
    return r.ok ? await r.json() : null;
  } catch {
    return null;
  }
}

// Journals that publish on the topic, most articles first.
async function topicJournals(topic) {
  const key = topic.toLowerCase();
  const hit = cache.get(key);
  if (hit && Date.now() - hit.at < DAY) return hit.list;
  const since = `${new Date().getFullYear() - 5}-01-01`;
  const g = await getJson(
    `https://api.openalex.org/works?search=${encodeURIComponent(topic)}&filter=from_publication_date:${since},primary_location.source.type:journal&group_by=primary_location.source.id${mail()}`,
    20000
  );
  if (!g)
    throw Object.assign(new Error(process.env.OPENALEX_API_KEY ? "The journal database (OpenAlex) couldn't be reached or its daily allowance is used up. Try again later." : "Journal search isn't set up yet: the server needs an OpenAlex key (OPENALEX_API_KEY). Ask the platform admin."), { status: 503 });
  const groups = (g.group_by || []).filter((x) => x.key && /S\d+/.test(x.key)).slice(0, 50);
  if (!groups.length) return [];
  const ids = groups.map((x) => String(x.key).replace("https://openalex.org/", ""));
  const s = await getJson(
    `https://api.openalex.org/sources?per-page=50&filter=openalex:${ids.join("|")}&select=id,display_name,issn_l,issn,host_organization_name,homepage_url,is_oa,is_in_doaj,apc_usd,works_count,summary_stats,country_code${mail()}`
  );
  const byId = new Map((s?.results || []).map((x) => [String(x.id).replace("https://openalex.org/", ""), x]));
  const list = groups
    .map((x) => {
      const id = String(x.key).replace("https://openalex.org/", "");
      const src = byId.get(id) || {};
      return {
        openalexId: id,
        name: src.display_name || x.key_display_name,
        issn: src.issn_l || (src.issn || [])[0] || null,
        issns: (src.issn || []).concat(src.issn_l || []).map(normIssn).filter(Boolean),
        publisher: src.host_organization_name || null,
        homepage: src.homepage_url || null,
        country: src.country_code || null,
        isOa: !!src.is_oa,
        inDoaj: !!src.is_in_doaj,
        apcUsd: src.apc_usd ?? null,
        works: src.works_count || 0,
        citedness: src.summary_stats?.["2yr_mean_citedness"] != null ? Math.round(src.summary_stats["2yr_mean_citedness"] * 10) / 10 : null,
        hIndex: src.summary_stats?.h_index ?? null,
        onTopic: x.count,
      };
    })
    .filter((j) => j.name);
  cache.set(key, { at: Date.now(), list });
  if (cache.size > 500) cache.delete(cache.keys().next().value);
  return list;
}

// PubMed: saved per ISSN for 60 days. NCBI allows 3 requests a second without a key.
async function pubmedFor(journals) {
  const issns = journals.map((j) => j.issns[0]).filter(Boolean);
  if (!issns.length) return new Map();
  const r = await pool.query("SELECT issn, pubmed FROM journal_flags WHERE issn = ANY($1) AND pubmed_at > now() - interval '60 days'", [issns]);
  const known = new Map(r.rows.map((x) => [x.issn, x.pubmed]));
  const todo = journals.filter((j) => j.issns.length && !j.issns.some((i) => known.has(i))).slice(0, 30);
  const y = new Date().getFullYear();
  for (const j of todo) {
    const term = j.issns.map((i) => `${i}[is]`).join(" OR ");
    const d = await getJson(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=0&term=${encodeURIComponent(`(${term}) AND ${y - 3}:${y}[dp]`)}`, 8000);
    if (d?.esearchresult?.count != null) {
      const yes = Number(d.esearchresult.count) > 0;
      known.set(j.issns[0], yes);
      await pool.query(
        "INSERT INTO journal_flags (issn, pubmed, pubmed_at) VALUES ($1,$2,now()) ON CONFLICT (issn) DO UPDATE SET pubmed = EXCLUDED.pubmed, pubmed_at = now()",
        [j.issns[0], yes]
      );
    }
    await new Promise((ok) => setTimeout(ok, 350));
  }
  return known;
}

// What is known about indexing for each journal: yes / no / unknown per index, with where it came from.
export async function describe(list) {
  await ensureJournalTables();
  const allIssn = [...new Set(list.flatMap((j) => j.issns))];
  const [lists, uploads, flags, saved, pubmed] = await Promise.all([
    pool.query("SELECT list, issn FROM journal_index_lists WHERE issn = ANY($1)", [allIssn]),
    pool.query("SELECT list FROM journal_index_uploads"),
    pool.query("SELECT issn, indexing FROM journal_flags WHERE issn = ANY($1) AND indexing IS NOT NULL", [allIssn]),
    pool.query("SELECT id, openalex_id, requirements, read_status FROM journals WHERE openalex_id = ANY($1)", [list.map((j) => j.openalexId)]),
    pubmedFor(list),
  ]);
  const have = new Set(uploads.rows.map((x) => x.list));
  const inList = new Set(lists.rows.map((x) => `${x.list}|${x.issn}`));
  const ai = new Map(flags.rows.map((x) => [x.issn, x.indexing]));
  const sv = new Map(saved.rows.map((x) => [x.openalex_id, x]));
  return list.map((j) => {
    const any = (l) => j.issns.some((i) => inList.has(`${l}|${i}`));
    const a = j.issns.map((i) => ai.get(i)).find(Boolean);
    const fromList = (l, aiKey) => {
      if (have.has(l)) return { status: any(l) ? "yes" : "no", how: "list" };
      if (any(l)) return { status: "yes", how: "list" };
      const x = a?.[aiKey];
      if (x && x.status !== "unknown") return { status: x.status, how: "search", detail: x.detail, url: x.evidenceUrl };
      return { status: "unknown", how: a ? "searched" : "" };
    };
    const p = j.issns.map((i) => pubmed.get(i)).find((v) => v != null);
    const ajol = /ajol\.info/i.test(j.homepage || "") ? { status: "yes", how: "homepage" } : fromList("ajol", "ajol");
    const s = sv.get(j.openalexId);
    const req = s?.requirements ? normalizeRequirements(s.requirements) : null;
    return {
      ...j,
      index: {
        scopus: fromList("scopus", "scopus"),
        wos: fromList("wos", "webOfScience"),
        pubmed: { status: p == null ? "unknown" : p ? "yes" : "no", how: "pubmed" },
        doaj: { status: j.inDoaj ? "yes" : "no", how: "openalex" },
        dhet: have.has("dhet") || any("dhet") ? { status: any("dhet") ? "yes" : "no", how: "list" } : { status: "unknown", how: "" },
        ajol,
        scholar: { status: j.works > 0 ? "likely" : "unknown", how: "" },
      },
      checked: !!a,
      impactFactor: req && isClarivate(req.impactFactor) ? { value: req.impactFactor.value, year: req.impactFactor.year } : null,
      impactFactorOther: req?.impactFactor?.value != null && !isClarivate(req.impactFactor) ? `${req.impactFactor.source || "Impact factor"} ${req.impactFactor.value}` : null,
      acceptanceRate: req?.acceptanceRate ?? null,
      apcStated: req?.apc?.amount != null ? req.apc : null,
      saved: s ? { id: s.id, ready: s.read_status === "ready" } : null,
    };
  });
}

export async function findJournals(topic) {
  const t = String(topic || "").trim().slice(0, 200);
  if (t.length < 3) return [];
  return describe(await topicJournals(t));
}

// Save the result of a "Check" search under each ISSN of the journal.
export async function saveIndexing(issns, indexing) {
  for (const i of issns)
    await pool.query(
      "INSERT INTO journal_flags (issn, indexing, indexing_at) VALUES ($1,$2,now()) ON CONFLICT (issn) DO UPDATE SET indexing = EXCLUDED.indexing, indexing_at = now()",
      [i, indexing]
    );
}

// Replace one index list from an uploaded spreadsheet/CSV: every ISSN in each row (print and electronic), with the
// row's longest text cell as the title.
export async function replaceList(list, rows, fileName) {
  await ensureJournalTables();
  const seen = new Map();
  for (const row of rows) {
    const cells = (row || []).map((c) => String(c ?? "").trim());
    const issns = [...new Set(cells.flatMap((c) => (c.match(/\b\d{4}-?\d{3}[\dXx]\b/g) || []).map(normIssn)))];
    if (!issns.length) continue;
    const title = cells.filter((c) => /[a-z]{3}/i.test(c)).sort((a, b) => b.length - a.length)[0] || null;
    for (const i of issns) if (!seen.has(i)) seen.set(i, title ? title.slice(0, 300) : null);
  }
  if (seen.size < 5) throw Object.assign(new Error("No ISSNs were found in this file. Upload the list with its ISSN column(s)."), { status: 400 });
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM journal_index_lists WHERE list = $1", [list]);
    const all = [...seen];
    for (let k = 0; k < all.length; k += 5000) {
      const part = all.slice(k, k + 5000);
      await c.query("INSERT INTO journal_index_lists (list, issn, title) SELECT $1, * FROM unnest($2::text[], $3::text[]) ON CONFLICT DO NOTHING", [list, part.map((x) => x[0]), part.map((x) => x[1])]);
    }
    await c.query(
      "INSERT INTO journal_index_uploads (list, file_name, rows, uploaded_at) VALUES ($1,$2,$3,now()) ON CONFLICT (list) DO UPDATE SET file_name = EXCLUDED.file_name, rows = EXCLUDED.rows, uploaded_at = now()",
      [list, String(fileName || "").slice(0, 200), seen.size]
    );
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK");
    throw e;
  } finally {
    c.release();
  }
  return seen.size;
}
