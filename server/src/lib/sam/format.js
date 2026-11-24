// Sam (2026-11-24): writing a reference from the real record, in APA 7, Vancouver or Harvard.
// Returns plain text and "parts" (runs with italics), so the Word download can set italics where the style wants them.
// Titles are kept as the publisher recorded them (changing case automatically would break names such as "Nigeria").

const initials = (given, { dots = true, space = true } = {}) =>
  String(given || "")
    .split(/[\s\-]+/)
    .filter(Boolean)
    .map((g) => (/^[A-Z]\.?$/.test(g) ? g[0] : g[0]?.toUpperCase() || ""))
    .filter(Boolean)
    .map((c) => (dots ? c + "." : c))
    .join(dots && space ? " " : "");
const pagesRange = (p, { short = false } = {}) => {
  const m = String(p || "").match(/^\s*([A-Za-z]?\d+)\s*[-–]\s*([A-Za-z]?\d+)\s*$/);
  if (!m) return String(p || "").replace(/-/g, "–");
  if (!short) {
    // APA and Harvard give the full second number: 327-40 -> 327–340
    let b = m[2];
    if (/^\d+$/.test(m[1]) && /^\d+$/.test(b) && b.length < m[1].length) b = m[1].slice(0, m[1].length - b.length) + b;
    return `${m[1]}–${b}`;
  }
  // Vancouver (NLM): 1690-1 rather than 1690-1691
  let [a, b] = [m[1], m[2]];
  if (/^\d+$/.test(a) && /^\d+$/.test(b) && a.length === b.length) {
    let k = 0;
    while (k < a.length - 1 && a[k] === b[k]) k++;
    b = b.slice(k);
  }
  return `${a}-${b}`;
};
const endDot = (s) => (/[.?!]$/.test(s) ? s : s + ".");

function apaAuthors(A) {
  const one = (a) => (a.family ? `${a.family}, ${initials(a.given)}` : a.name);
  const list = A.map(one).filter(Boolean);
  if (!list.length) return "";
  if (list.length === 1) return list[0];
  if (list.length <= 20) return `${list.slice(0, -1).join(", ")}, & ${list[list.length - 1]}`;
  return `${list.slice(0, 19).join(", ")}, . . . ${list[list.length - 1]}`;
}
function harvardAuthors(A) {
  const one = (a) => (a.family ? `${a.family}, ${initials(a.given, { space: false })}` : a.name);
  const list = A.map(one).filter(Boolean);
  if (list.length <= 1) return list[0] || "";
  if (list.length > 3) return `${list[0]} et al.`;
  return `${list.slice(0, -1).join(", ")} and ${list[list.length - 1]}`;
}
function vancAuthors(A) {
  const one = (a) => (a.family ? `${a.family} ${a.initials || initials(a.given, { dots: false })}` : a.name);
  const list = A.map(one).filter(Boolean);
  if (list.length > 6) return `${list.slice(0, 6).join(", ")}, et al.`;
  return list.join(", ") + (list.length ? "." : "");
}

// -> { text, parts: [{ t, i }] }
export function formatReference(r, style) {
  if (!r) return null;
  const P = [];
  const add = (t, i = false) => t && P.push({ t, i });
  const isArticle = /article|journal/.test(r.type || "") || !!r.journal;
  const doiUrl = r.doi ? `https://doi.org/${r.doi}` : "";
  if (style === "Vancouver") {
    add(vancAuthors(r.authors) + " ");
    add(endDot(r.title) + " ");
    if (isArticle) {
      add(`${(r.journalAbbr || r.journal).replace(/\./g, "")}. `);
      add(`${r.year || "n.d."}${r.volume ? `;${r.volume}` : ""}${r.issue ? `(${r.issue})` : ""}${r.pages ? `:${pagesRange(r.pages, { short: true })}` : ""}.`);
    } else add(`${r.publisher ? r.publisher + "; " : ""}${r.year || ""}.`);
    if (r.doi) add(` doi:${r.doi}`);
    if (r.pmid) add(` PMID: ${r.pmid}`);
  } else if (style === "Harvard") {
    add(`${harvardAuthors(r.authors)} (${r.year || "n.d."}) `);
    if (isArticle) {
      add(`'${r.title.replace(/[.]$/, "")}', `);
      add(r.journal, true);
      add(`${r.volume ? `, ${r.volume}` : ""}${r.issue ? `(${r.issue})` : ""}${r.pages ? `, pp. ${pagesRange(r.pages)}` : ""}.`);
    } else {
      add(endDot(r.title), true);
      add(r.publisher ? ` ${r.publisher}.` : "");
    }
    if (doiUrl) add(` doi:${r.doi}.`);
  } else {
    // APA 7
    add(`${endDot(apaAuthors(r.authors))} (${r.year || "n.d."}). `);
    if (isArticle) {
      add(endDot(r.title) + " ");
      add(r.journal, true);
      if (r.volume) {
        add(", ");
        add(r.volume, true);
      }
      add(`${r.issue ? `(${r.issue})` : ""}${r.pages ? `, ${pagesRange(r.pages)}` : ""}.`);
    } else {
      add(endDot(r.title), true);
      add(r.publisher ? ` ${r.publisher}.` : "");
    }
    if (doiUrl) add(` ${doiUrl}`);
  }
  const parts = P.reduce((acc, x) => (acc.length && acc[acc.length - 1].i === x.i ? ((acc[acc.length - 1].t += x.t), acc) : [...acc, { ...x }]), []);
  return { text: parts.map((x) => x.t).join("").replace(/\s+/g, " ").trim(), parts };
}
