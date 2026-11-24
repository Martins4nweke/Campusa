// Review workspace (2026-11-24): pure functions (no database) so they can be tested on their own.
//  - duplicate keys for references (DOI, and title + year)
//  - the decision a record gets from the reviewers' votes at a stage
//  - Cohen's kappa and percentage agreement between two reviewers
//  - the PRISMA 2020 flow counts

// ---------------- duplicates
export function doiKey(doi) {
  const d = String(doi || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, "")
    .replace(/^doi:\s*/, "")
    .replace(/[.,;\s]+$/, "");
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : null;
}
// Letters and digits only, accents removed, so "Effect of exercise: an RCT." and "effect of exercise an rct" match.
export function titleKey(title) {
  const t = String(title || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9]+/g, "");
  return t.length >= 20 ? t : null; // very short titles ("Editorial") are not safe to match on
}
// Is b a duplicate of a? Same DOI; or same title with the same year (or a missing year).
export function sameRecord(a, b) {
  if (a.doiKey && b.doiKey) return a.doiKey === b.doiKey;
  if (a.titleKey && b.titleKey && a.titleKey === b.titleKey) return !a.year || !b.year || Math.abs(a.year - b.year) <= 1;
  return false;
}
// Mark duplicates in a list of new records against those already kept. Returns, for each new record, the index of the
// earlier record it duplicates: { existingId } for a kept record already in the review, { batchIndex } for an earlier
// record in the same list, or null when it is new.
export function findDuplicates(newRecs, existing) {
  const byDoi = new Map();
  const byTitle = new Map();
  const add = (r, ref) => {
    if (r.doiKey && !byDoi.has(r.doiKey)) byDoi.set(r.doiKey, { r, ref });
    if (r.titleKey) {
      const l = byTitle.get(r.titleKey) || [];
      l.push({ r, ref });
      byTitle.set(r.titleKey, l);
    }
  };
  for (const e of existing) add(e, { existingId: e.id });
  return newRecs.map((r, i) => {
    let hit = r.doiKey ? byDoi.get(r.doiKey) : null;
    if (hit && !sameRecord(hit.r, r)) hit = null;
    if (!hit && r.titleKey) hit = (byTitle.get(r.titleKey) || []).find((x) => sameRecord(x.r, r)) || null;
    if (hit) return hit.ref;
    add(r, { batchIndex: i });
    return null;
  });
}

// ---------------- decisions
// votes: [{ vote: "include"|"exclude"|"maybe", reason }] from different reviewers.
// stage "ta" (title/abstract): "maybe" counts as include (it goes on to full text).
// stage "ft" (full text): only include or exclude (with a reason).
// Returns { decision: "include"|"exclude"|null, conflict: bool, reason }.
export function decide(votes, needed, stage) {
  const v = votes.map((x) => ({ ...x, side: x.vote === "exclude" ? "exclude" : "include" }));
  if (v.length < needed) return { decision: null, conflict: false, reason: null };
  const sides = new Set(v.map((x) => x.side));
  if (sides.size > 1) return { decision: null, conflict: true, reason: null };
  const side = v[0].side;
  let reason = null;
  if (stage === "ft" && side === "exclude") {
    const rs = new Set(v.map((x) => x.reason || ""));
    reason = rs.size === 1 ? v[0].reason || null : null;
    if (rs.size > 1) return { decision: null, conflict: true, reason: null }; // both exclude but for different reasons
  }
  return { decision: side, conflict: false, reason };
}

// ---------------- agreement
// pairs: [[a, b], ...] where a and b are "include"|"exclude" (maybe already turned into include).
export function kappa(pairs) {
  const n = pairs.length;
  if (!n) return { n: 0, agreement: null, kappa: null };
  let agree = 0;
  let aInc = 0;
  let bInc = 0;
  for (const [a, b] of pairs) {
    if (a === b) agree++;
    if (a === "include") aInc++;
    if (b === "include") bInc++;
  }
  const po = agree / n;
  const pe = (aInc / n) * (bInc / n) + (1 - aInc / n) * (1 - bInc / n);
  return { n, agreement: po, kappa: pe >= 1 ? null : (po - pe) / (1 - pe) };
}
// Landis and Koch (1977) labels, the ones most journals expect.
export function kappaLabel(k) {
  if (k == null) return "not defined (every decision was the same)";
  if (k < 0) return "poor";
  if (k <= 0.2) return "slight";
  if (k <= 0.4) return "fair";
  if (k <= 0.6) return "moderate";
  if (k <= 0.8) return "substantial";
  return "almost perfect";
}

// ---------------- PRISMA 2020
// sources: [{ name, kind: "database"|"register"|"other", count }]
// counts: { duplicates, screened, taExcluded, sought, notRetrieved, assessed, ftExcludedByReason: { reason: n }, included }
export function prisma(sources, c) {
  const sum = (k) => sources.filter((s) => s.kind === k).reduce((a, s) => a + s.count, 0);
  return {
    identified: {
      databases: sum("database"),
      registers: sum("register"),
      other: sum("other"),
      bySource: sources.map((s) => ({ name: s.name, kind: s.kind, count: s.count })),
    },
    duplicatesRemoved: c.duplicates,
    screened: c.screened,
    excludedScreening: c.taExcluded,
    awaitingScreening: c.screened - c.taExcluded - c.sought,
    sought: c.sought,
    notRetrieved: c.notRetrieved,
    assessed: c.assessed,
    excludedFullText: c.ftExcludedByReason,
    awaitingFullText: c.assessed - Object.values(c.ftExcludedByReason).reduce((a, b) => a + b, 0) - c.included,
    included: c.included,
  };
}
