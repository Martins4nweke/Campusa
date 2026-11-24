// Sam (2026-11-24): looking references up in free scholarly databases. No key is needed for either:
//   Crossref  https://api.crossref.org  (DOIs for most journals; retraction notices, including Retraction Watch's)
//   PubMed    https://eutils.ncbi.nlm.nih.gov  (biomedical; "Retracted Publication" publication type)
// Only the reference text goes out, never the document. Answers are cached in the database (sam_cache) so the same
// reference costs nothing the next time. Env (optional): SAM_EMAIL (contact address sent to Crossref's polite pool and
// to NCBI; defaults to info@divinetech.africa), NCBI_API_KEY (10 PubMed requests a second instead of 3).
import { pool } from "../../db/pool.js";
import { norm } from "./parse.js";

const EMAIL = () => process.env.SAM_EMAIL || "info@divinetech.africa";
const UA = () => `Varsitor-Sam/1.0 (https://varsitor.divinetech.africa; mailto:${EMAIL()})`;
let doFetch = (url, opts) => fetch(url, opts);
export const __test = { setFetch: (f) => (doFetch = f), noCache: false };

// ---------------- cache
let ready = null;
const ensure = () =>
  (ready ||= pool.query("CREATE TABLE IF NOT EXISTS sam_cache (key TEXT PRIMARY KEY, value JSONB, at TIMESTAMPTZ NOT NULL DEFAULT now())").catch((e) => ((ready = null), Promise.reject(e))));
async function cached(key, days, fn) {
  if (__test.noCache) return fn();
  await ensure();
  const hit = (await pool.query("SELECT value FROM sam_cache WHERE key = $1 AND at > now() - ($2 || ' days')::interval", [key, String(days)])).rows[0];
  if (hit) return hit.value;
  const v = await fn();
  if (v !== undefined) await pool.query("INSERT INTO sam_cache (key, value, at) VALUES ($1, $2, now()) ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, at = now()", [key, JSON.stringify(v)]).catch(() => {});
  return v;
}

// ---------------- HTTP, politely
export class LookupError extends Error {}
async function getJson(url, { tries = 2 } = {}) {
  for (let t = 0; t < tries; t++) {
    let res;
    try {
      res = await doFetch(url, { headers: { "User-Agent": UA(), Accept: "application/json" }, signal: AbortSignal.timeout(15000) });
    } catch {
      if (t === tries - 1) throw new LookupError("unreachable");
      await sleep(800);
      continue;
    }
    if (res.status === 404) return null;
    if (res.ok) return res.json();
    if ((res.status === 429 || res.status >= 500) && t < tries - 1) {
      await sleep(1500);
      continue;
    }
    throw new LookupError(`HTTP ${res.status}`);
  }
}
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
// PubMed allows 3 requests a second without a key: one at a time, spaced out
let ncbiChain = Promise.resolve();
function ncbi(url) {
  const gap = process.env.NCBI_API_KEY ? 110 : 360;
  const run = ncbiChain.then(() => getJson(`${url}&tool=varsitor-sam&email=${encodeURIComponent(EMAIL())}${process.env.NCBI_API_KEY ? `&api_key=${process.env.NCBI_API_KEY}` : ""}`));
  ncbiChain = run.catch(() => {}).then(() => sleep(gap));
  return run;
}

// ---------------- one record shape for both sources
const RETRACT = /retract|withdraw|remov/i;
function fromCrossref(m) {
  if (!m) return null;
  const dp = (m.issued || m["published-print"] || m["published-online"] || m.published)?.["date-parts"]?.[0] || [];
  const title = (m.title || [])[0] || "";
  const upd = m["updated-by"] || [];
  return {
    source: "Crossref",
    doi: String(m.DOI || "").toLowerCase() || null,
    pmid: null,
    type: m.type || "",
    title: title.replace(/\s+/g, " ").trim(),
    authors: (m.author || []).map((a) => (a.family ? { family: a.family, given: a.given || "" } : { name: a.name || "" })).filter((a) => a.family || a.name),
    journal: (m["container-title"] || [])[0] || "",
    journalAbbr: (m["short-container-title"] || [])[0] || "",
    year: dp[0] || null,
    volume: m.volume || "",
    issue: m.issue || "",
    pages: m.page || m["article-number"] || "",
    publisher: m.publisher || "",
    retracted: upd.some((u) => RETRACT.test(u.type || "")) || /^(retracted|withdrawn)\b/i.test(title),
    concern: upd.some((u) => /concern/i.test(u.type || "")),
    notice: upd.find((u) => RETRACT.test(u.type || ""))?.DOI || null,
  };
}
function fromPubmed(r) {
  if (!r || !r.uid) return null;
  const ids = Object.fromEntries((r.articleids || []).map((a) => [a.idtype, a.value]));
  const pt = r.pubtype || [];
  return {
    source: "PubMed",
    doi: ids.doi ? String(ids.doi).toLowerCase() : null,
    pmid: String(r.uid),
    type: pt.includes("Journal Article") ? "journal-article" : pt[0] || "",
    title: String(r.title || "").replace(/\.$/, "").replace(/\s+/g, " ").trim(),
    // PubMed gives "Zhang J" (surname and initials)
    authors: (r.authors || []).filter((a) => a.authtype !== "CollectiveName" || a.name).map((a) => {
      const m = String(a.name || "").match(/^(.*?)\s+([A-Z]{1,4})$/);
      return a.authtype === "CollectiveName" || !m ? { name: a.name } : { family: m[1], given: m[2].split("").join(". ") + ".", initials: m[2] };
    }),
    journal: titleCase(r.fulljournalname) || r.source || "",
    journalAbbr: r.source || "",
    year: Number(String(r.pubdate || r.epubdate || "").slice(0, 4)) || null,
    volume: r.volume || "",
    issue: r.issue || "",
    pages: r.pages || "",
    publisher: "",
    retracted: pt.includes("Retracted Publication"),
    concern: pt.includes("Expression of Concern"),
    notice: null,
  };
}

const SMALL = new Set("a an and as at but by for in nor of on or the to with de la des du et und".split(" "));
function titleCase(s) {
  s = String(s || "").replace(/\s*:\s*.*$/, (m) => m); // keep subtitles
  if (!s || /[A-Z].*[A-Z]/.test(s.slice(1))) return s; // already has capitals inside: leave it
  return s.replace(/\b([a-z])([a-z'’]*)/g, (w, a, b, off) => (off > 0 && SMALL.has(w) ? w : a.toUpperCase() + b));
}

// ---------------- lookups
export function crossrefByDoi(doi) {
  return cached(`cr:doi:${doi}`, 30, async () => fromCrossref((await getJson(`https://api.crossref.org/works/${encodeURIComponent(doi)}?mailto=${encodeURIComponent(EMAIL())}`))?.message || null));
}
// Notices (retraction, withdrawal, expression of concern) that update this DOI: catches what the record itself doesn't say.
export function crossrefNotices(doi) {
  return cached(`cr:upd:${doi}`, 14, async () => {
    const d = await getJson(`https://api.crossref.org/works?filter=updates:${encodeURIComponent(doi)}&rows=5&mailto=${encodeURIComponent(EMAIL())}`);
    const items = d?.message?.items || [];
    const kinds = items.flatMap((x) => (x["update-to"] || []).filter((u) => String(u.DOI || "").toLowerCase() === doi).map((u) => ({ type: u.type || "", notice: String(x.DOI || "").toLowerCase() })));
    return kinds;
  });
}
export function crossrefSearch(text) {
  const q = String(text).replace(/\s+/g, " ").slice(0, 600);
  return cached(`cr:q:${norm(q).slice(0, 400)}`, 30, async () => ((await getJson(`https://api.crossref.org/works?query.bibliographic=${encodeURIComponent(q)}&rows=4&mailto=${encodeURIComponent(EMAIL())}`))?.message?.items || []).map(fromCrossref));
}
export function pubmedById(pmids) {
  const ids = [...new Set(pmids.map(String))].filter((x) => /^\d{1,9}$/.test(x));
  if (!ids.length) return Promise.resolve([]);
  return cached(`pm:id:${ids.sort().join(",")}`, 30, async () => {
    const d = await ncbi(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esummary.fcgi?db=pubmed&retmode=json&id=${ids.join(",")}`);
    return (d?.result?.uids || []).map((u) => fromPubmed(d.result[u])).filter(Boolean);
  });
}
export function pubmedByDoi(doi) {
  return cached(`pm:doi:${doi}`, 30, async () => {
    const d = await ncbi(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=1&term=${encodeURIComponent(`"${doi}"[doi]`)}`);
    const ids = d?.esearchresult?.idlist || [];
    return ids.length ? pubmedById(ids) : [];
  });
}
export function pubmedSearch(title, { surname, year } = {}) {
  const t = String(title || "").replace(/[\[\]"]/g, " ").replace(/\s+/g, " ").trim().slice(0, 250);
  if (t.split(" ").length < 4) return Promise.resolve([]);
  const term = `${t}[ti]${surname ? ` AND ${surname.split(" ").pop()}[au]` : ""}`;
  return cached(`pm:q:${norm(term)}`, 30, async () => {
    let d = await ncbi(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=3&term=${encodeURIComponent(term)}`);
    let ids = d?.esearchresult?.idlist || [];
    if (!ids.length && surname) {
      // the title as written may differ a little: try the words only, without the author
      d = await ncbi(`https://eutils.ncbi.nlm.nih.gov/entrez/eutils/esearch.fcgi?db=pubmed&retmode=json&retmax=3&term=${encodeURIComponent(t)}${year ? `+AND+${year}[dp]` : ""}`);
      ids = d?.esearchresult?.idlist || [];
    }
    return ids.length ? pubmedById(ids) : [];
  });
}
