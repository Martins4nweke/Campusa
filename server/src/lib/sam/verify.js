// Sam (2026-11-24): checking one reference against the real record.
//  1. A DOI in the reference: look it up (Crossref, then PubMed). The record must be the same paper (title, first author).
//  2. A PMID: look it up in PubMed.
//  3. Otherwise search Crossref with the whole reference, then PubMed with the title; a result counts only when the title
//     matches (>= 80% of its words in the reference), the first author matches (or the title is a near-exact match),
//     and the year is within 2.
//  4. Compare: year, first author, title, journal, volume, pages, DOI. Look for retraction notices.
// Status: retracted > not found > differs > verified ("unchecked" for websites and other grey literature).
import { norm, words, readReference } from "./parse.js";
import { crossrefByDoi, crossrefNotices, crossrefSearch, pubmedById, pubmedSearch, pubmedByDoi, LookupError } from "./lookup.js";
import { formatReference } from "./format.js";

const STOP = new Set("a an and the of in on for to with by from at as or is are was were be its their into among between versus vs".split(" "));
const content = (s) => words(s).filter((w) => w.length > 2 && !STOP.has(w));
// share of the record title's words found in the reference
function titleCover(recTitle, refText) {
  const t = content(recTitle);
  if (!t.length) return 0;
  const have = new Set(words(refText));
  return t.filter((w) => have.has(w)).length / t.length;
}
const firstFamily = (r) => r.authors.find((a) => a.family)?.family || r.authors[0]?.name || "";
function authorMatch(rec, ref) {
  const f = norm(firstFamily(rec));
  if (!f) return null;
  const refW = norm(ref.raw.slice(0, 200));
  return (" " + refW + " ").includes(" " + f + " ") || (ref.surname && norm(ref.surname) === f) || (f.length >= 5 && refW.includes(f));
}
const bareTitle = (t) => String(t || "").replace(/^\s*(retracted|withdrawn)\s*(article)?\s*[:.\-–]\s*/i, "");
// loose: a near-exact title is accepted even when the author or year is wrong (then both are reported as errors)
function accept(rec, ref, { loose = false } = {}) {
  if (!rec?.title) return null;
  const cover = titleCover(bareTitle(rec.title), ref.raw);
  const au = authorMatch(rec, ref);
  const yd = ref.year && rec.year ? Math.abs(ref.year - rec.year) : null;
  const ok = loose ? cover >= 0.95 && content(bareTitle(rec.title)).length >= 4 : cover >= 0.8 && (au !== false || cover >= 0.95) && (yd == null || yd <= 2);
  return ok ? { rec, cover, au, yd } : null;
}
const numbersIn = (s) => new Set((String(s).match(/[A-Za-z]?\d+/g) || []).map((x) => x.toLowerCase()));

export async function verifyReference(raw, i = 0, opts = {}) {
  const ref = typeof raw === "string" ? readReference(raw, i) : raw;
  const out = { i: ref.i, n: ref.n, raw: ref.raw, status: "notfound", how: null, record: null, issues: [], notes: [] };
  if (ref.web) {
    out.status = "unchecked";
    out.notes.push("A website or online document: Sam can't verify these. Check that the link works and the access date is given.");
    return out;
  }
  let hit = null;
  let doiBad = false;
  try {
    if (ref.doi) {
      let rec = await crossrefByDoi(ref.doi);
      if (!rec) {
        const pm = await pubmedSearch(ref.title, { surname: ref.surname, year: ref.year });
        rec = pm.find((x) => x.doi === ref.doi) || null;
      }
      if (rec) {
        const a = accept(rec, ref);
        if (a) (hit = a), (out.how = `DOI (${rec.source})`);
        else {
          out.issues.push({ field: "DOI", level: "error", have: ref.doi, should: null, text: `This DOI belongs to a different paper: "${rec.title.slice(0, 140)}"${rec.authors.length ? ` by ${firstFamily(rec)}` : ""}${rec.year ? ` (${rec.year})` : ""}.` });
          doiBad = true;
        }
      } else {
        out.issues.push({ field: "DOI", level: "error", have: ref.doi, should: null, text: "This DOI doesn't exist (no record in Crossref)." });
        doiBad = true;
      }
    }
    if (!hit && ref.pmid) {
      const [rec] = await pubmedById([ref.pmid]);
      const a = rec ? accept(rec, ref) : null;
      if (a) (hit = a), (out.how = "PMID (PubMed)");
      else if (rec) out.issues.push({ field: "PMID", level: "error", have: ref.pmid, should: null, text: `This PMID belongs to a different paper: "${rec.title.slice(0, 140)}".` });
      else out.issues.push({ field: "PMID", level: "error", have: ref.pmid, should: null, text: "This PMID doesn't exist in PubMed." });
    }
    const pool = [];
    if (!hit) {
      const cands = await crossrefSearch(ref.raw.replace(/\bdoi:?\s*\S+|https?:\/\/\S+/gi, ""));
      pool.push(...cands.map((r) => [r, "title search (Crossref)"]));
      const best = cands.map((r) => accept(r, ref)).filter(Boolean).sort((a, b) => b.cover - a.cover)[0];
      if (best) (hit = best), (out.how = "title search (Crossref)");
    }
    if (!hit && ref.title) {
      const cands = await pubmedSearch(ref.title, { surname: ref.surname, year: ref.year });
      pool.push(...cands.map((r) => [r, "title search (PubMed)"]));
      const best = cands.map((r) => accept(r, ref)).filter(Boolean).sort((a, b) => b.cover - a.cover)[0];
      if (best) (hit = best), (out.how = "title search (PubMed)");
    }
    if (!hit) {
      // the title exists, but under other authors or another year
      const best = pool.map(([r, how]) => [accept(r, ref, { loose: true }), how]).filter((x) => x[0]).sort((a, b) => b[0].cover - a[0].cover)[0];
      if (best) (hit = best[0]), (out.how = best[1] + ", title only");
    }
    // Vancouver uses the journal abbreviations of the NLM catalogue: get them (and the PMID) from PubMed
    if (hit && opts.nlm && hit.rec.source === "Crossref" && hit.rec.doi && /article|journal/.test(hit.rec.type)) {
      const [pm] = await pubmedByDoi(hit.rec.doi);
      if (pm) hit.rec = { ...hit.rec, pmid: pm.pmid, journalAbbr: pm.journalAbbr || hit.rec.journalAbbr, retracted: hit.rec.retracted || pm.retracted };
    }
  } catch (e) {
    if (!(e instanceof LookupError)) throw e;
    out.status = "error";
    out.notes.push("The databases couldn't be reached for this reference. Check again later.");
    return out;
  }
  if (!hit) {
    out.status = "notfound";
    out.notes.push(
      /\b(press|publisher|edition|ed\.|eds\.|isbn|thesis|dissertation|report|ministry|organi[sz]ation|guideline|act\b|policy)\b/i.test(ref.raw)
        ? "Not found in Crossref or PubMed. It looks like a book, report, thesis or official document, which these databases often don't hold: check it by hand."
        : "Not found in Crossref or PubMed. Check that it exists (search its title in Google Scholar). If it can't be found anywhere, it may be a wrong or invented reference."
    );
    return out;
  }
  // a second source fills gaps (PubMed for the PMID, Crossref for notices)
  const rec = { ...hit.rec };
  try {
    if (rec.doi) {
      const nts = await crossrefNotices(rec.doi);
      if (nts.some((n) => RETRACTED(n.type))) (rec.retracted = true), (rec.notice ||= nts.find((n) => RETRACTED(n.type)).notice);
      if (nts.some((n) => /concern/i.test(n.type))) rec.concern = true;
    }
  } catch {
    /* notices are a bonus */
  }
  rec.title = bareTitle(rec.title);
  out.record = rec;
  out.formatted = { APA7: formatReference(rec, "APA7"), Vancouver: formatReference(rec, "Vancouver"), Harvard: formatReference(rec, "Harvard") };

  // ---------------- compare
  const I = out.issues;
  if (doiBad && rec.doi) I.find((x) => x.field === "DOI").should = rec.doi;
  else if (doiBad) I.find((x) => x.field === "DOI").text += " The paper itself was found by its title.";
  if (ref.year && rec.year && ref.year !== rec.year) I.push({ field: "Year", level: Math.abs(ref.year - rec.year) > 1 ? "error" : "minor", have: String(ref.year), should: String(rec.year), text: Math.abs(ref.year - rec.year) === 1 ? "Off by one year: often the online-first year against the print year. Use the year of the issue." : "" });
  if (hit.au === false) I.push({ field: "First author", level: "error", have: ref.surname || "?", should: firstFamily(rec), text: out.how?.endsWith("title only") ? "A paper with this exact title exists, but by other authors: check that this is the paper you mean." : "" });
  if (hit.cover < 0.95) I.push({ field: "Title", level: "minor", have: null, should: bareTitle(rec.title), text: "Some words of the title differ from the published title." });
  const j = norm(rec.journal);
  const ja = norm(rec.journalAbbr);
  const refN = " " + norm(ref.raw) + " ";
  if (rec.journal && /article|journal/.test(rec.type) && !(j && refN.includes(" " + j + " ")) && !(ja && refN.includes(" " + ja + " ")) && titleCover(rec.journal, ref.raw) < 0.75)
    I.push({ field: "Journal", level: "minor", have: null, should: rec.journal + (rec.journalAbbr && rec.journalAbbr !== rec.journal ? ` (abbreviated ${rec.journalAbbr})` : ""), text: "The journal name doesn't match the record." });
  const nums = numbersIn(ref.raw.replace(/\b10\.\d{4,9}\/\S+/g, ""));
  if (rec.volume && /^\d+$/.test(rec.volume) && !nums.has(rec.volume.toLowerCase())) I.push({ field: "Volume", level: "error", have: null, should: rec.volume, text: "" });
  const first = String(rec.pages || "").split(/[-–]/)[0].trim().toLowerCase();
  if (first && /\d/.test(first) && !nums.has(first)) I.push({ field: "Pages", level: "error", have: null, should: String(rec.pages).replace(/-/g, "–"), text: "" });
  if (!ref.doi && rec.doi) out.notes.push(`Add the DOI: https://doi.org/${rec.doi}`);
  if (rec.concern) out.notes.push("The publisher has issued an expression of concern about this paper.");
  out.status = rec.retracted ? "retracted" : I.some((x) => x.level === "error" || x.level === "minor") ? "differs" : "verified";
  if (rec.retracted) out.notes.unshift(`This paper has been retracted${rec.notice ? ` (notice: https://doi.org/${rec.notice})` : ""}. Remove it, or cite it only as a retracted paper.`);
  return out;
}
const RETRACTED = (t) => /retract|withdraw|remov/i.test(t || "");

// Same paper listed more than once: same DOI or PMID, or near-identical titles.
export function duplicates(results) {
  const key = (r) => r.record?.doi || (r.record?.pmid ? "pm" + r.record.pmid : null);
  const seen = new Map();
  const out = [];
  for (const r of results) {
    const k = key(r);
    if (!k) continue;
    if (seen.has(k)) out.push({ a: seen.get(k), b: r.i, why: r.record.doi ? `same DOI (${r.record.doi})` : "same PubMed record" });
    else seen.set(k, r.i);
  }
  return out;
}
