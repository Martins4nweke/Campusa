// Jesse (2026-11-24): possible duplicates that the automatic check (same DOI, or same title + year) can't catch:
// typos, a subtitle in one database only, a cut-short title, a preprint and its published version (different DOIs),
// or a wrong DOI in one database. Nothing is merged here; the pairs are listed for a lead to confirm.
//
// A pair is listed when the titles are near-identical (Dice similarity of letter pairs >= 0.90) or one title is the
// other with words added or cut off, AND the years are within 1 (or one is missing), AND the first authors' surnames
// agree (or one record has no authors). Pairs a lead marked "not duplicates" are left out.

const STOP = new Set("the and for with from into over under among between during after before about than that this these those their there which while were was are has have had been being its our not but can may of in on at to by as or an a is be".split(" "));

function norm(s) {
  return String(s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, " ");
}
export function titleWords(t) {
  return norm(t).split(/[^a-z0-9]+/).filter(Boolean);
}
// First author's surname: "Okafor, C." / "Okafor C" / "C. Okafor" / "van der Berg, A" -> letters only.
export function firstSurname(authors) {
  const first = String(authors || "").split(/;|\band\b|\n/)[0].trim();
  if (!first) return "";
  const part = first.includes(",") ? first.split(",")[0] : (() => {
    const w = first.split(/\s+/).filter(Boolean);
    // "Okafor C" or "Okafor CM": the surname comes first; "Chidi Okafor": it comes last
    return w.length > 1 && /^[A-Z]{1,3}\.?$/.test(w[w.length - 1].replace(/\./g, "")) ? w.slice(0, -1).join(" ") : w[w.length - 1];
  })();
  return norm(part).replace(/[^a-z]/g, "");
}
function bigrams(s) {
  const m = new Map();
  for (let i = 0; i < s.length - 1; i++) {
    const g = s.slice(i, i + 2);
    m.set(g, (m.get(g) || 0) + 1);
  }
  return m;
}
export function dice(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const A = bigrams(a);
  const B = bigrams(b);
  let both = 0;
  for (const [g, n] of A) if (B.has(g)) both += Math.min(n, B.get(g));
  return (2 * both) / (a.length - 1 + (b.length - 1));
}
const pairKey = (a, b) => (Number(a) < Number(b) ? `${a}-${b}` : `${b}-${a}`);

// records: [{ id, title, authors, year, doi, ... }]; ignored: Set of "a-b" keys (smaller id first)
export function possibleDuplicates(records, ignored = new Set(), { limit = 500 } = {}) {
  const recs = records
    .map((r) => {
      const words = titleWords(r.title);
      const key = words.join("");
      return { r, words, key, toks: [...new Set(words.filter((w) => w.length >= 3 && !STOP.has(w)))], sur: firstSurname(r.authors), doi: String(r.doi || "").trim().toLowerCase().replace(/^https?:\/\/(dx\.)?doi\.org\//, "").replace(/^doi:\s*/, "") };
    })
    .filter((x) => x.key.length >= 20 && x.toks.length >= 2);
  // index on title words; words that appear in very many records ("hypertension") don't help find pairs
  const index = new Map();
  recs.forEach((x, i) => x.toks.forEach((t) => (index.get(t) || index.set(t, []).get(t)).push(i)));
  const common = Math.max(60, Math.ceil(recs.length * 0.05));
  const pairs = [];
  recs.forEach((x, i) => {
    const shared = new Map();
    for (const t of x.toks) {
      const list = index.get(t);
      if (list.length > common) continue;
      for (const j of list) if (j > i) shared.set(j, (shared.get(j) || 0) + 1);
    }
    const rare = x.toks.filter((t) => index.get(t).length <= common).length;
    for (const [j, n] of shared) {
      const y = recs[j];
      const rareY = y.toks.filter((t) => index.get(t).length <= common).length;
      if (n < Math.min(3, rare, rareY) || n < 1) continue;
      if (ignored.has(pairKey(x.r.id, y.r.id))) continue;
      const yx = x.r.year && y.r.year ? Math.abs(x.r.year - y.r.year) : null;
      if (yx != null && yx > 1) continue;
      const sameAuthor = !x.sur || !y.sur ? null : x.sur === y.sur || (Math.min(x.sur.length, y.sur.length) >= 4 && (x.sur.includes(y.sur) || y.sur.includes(x.sur))) || dice(x.sur, y.sur) >= 0.8;
      if (sameAuthor === false) continue;
      const sim = dice(x.key, y.key);
      const [s, l] = x.key.length <= y.key.length ? [x, y] : [y, x];
      const cut = s.key.length >= 30 && (l.key.startsWith(s.key) || l.key.endsWith(s.key) || (l.key.includes(s.key) && s.key.length / l.key.length >= 0.5));
      if (sim < 0.9 && !cut) continue;
      const reasons = [];
      if (x.key === y.key) reasons.push("Same title");
      else if (sim >= 0.9) reasons.push(`Titles ${Math.round(sim * 100)}% alike`);
      if (cut && x.key !== y.key) reasons.push("One title is the other with words added or cut off (a subtitle, or a title cut short)");
      reasons.push(yx == null ? "A year is missing" : yx === 0 ? "Same year" : "Years 1 apart (online first vs print?)");
      reasons.push(sameAuthor ? "Same first author" : "A record has no authors");
      if (x.doi && y.doi && x.doi !== y.doi) reasons.push("Different DOIs: a preprint and the published paper, a correction, or a wrong DOI in one database?");
      else if (!!x.doi !== !!y.doi) reasons.push("Only one has a DOI");
      const score = Math.max(sim, cut ? 0.9 : 0) + (sameAuthor ? 0.05 : 0) + (yx === 0 ? 0.03 : 0) - (x.doi && y.doi && x.doi !== y.doi ? 0.05 : 0);
      const level = sim >= 0.95 && sameAuthor && yx != null && yx <= 1 ? "very likely" : "possible";
      pairs.push({ a: x.r, b: y.r, similarity: Math.round(sim * 100) / 100, level, reasons, score });
    }
  });
  pairs.sort((p, q) => q.score - p.score || Number(p.a.id) - Number(q.a.id));
  return { pairs: pairs.slice(0, limit), total: pairs.length, checked: recs.length };
}
export { pairKey };
