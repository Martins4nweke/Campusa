// Review workspace (2026-11-24): read reference files in the browser, so big exports never have to be uploaded whole.
// Formats: RIS (.ris: Scopus, Web of Science, EBSCO/CINAHL, Cochrane CENTRAL, Embase, AJOL, EndNote, Zotero, Mendeley),
// PubMed/MEDLINE (.nbib or .txt), Web of Science plain text (.txt/.ciw), EndNote tagged (.enw), BibTeX (.bib: Google
// Scholar, Scopus) and CSV (Scopus, PubMed, or any spreadsheet with a Title column).
// Each reader returns [{ title, abstract, authors: [], year, journal, volume, issue, pages, doi, pmid, url, keywords: [] }].

const clean = (s) => String(s ?? "").replace(/\s+/g, " ").trim();
const firstDoi = (s) => {
  const m = /10\.\d{4,9}\/[^\s"<>]+/i.exec(String(s || ""));
  return m ? m[0].replace(/[.,;)\]]+$/, "") : "";
};
const blank = () => ({ title: "", abstract: "", authors: [], year: "", journal: "", volume: "", issue: "", pages: "", doi: "", pmid: "", url: "", keywords: [] });
const finish = (r) => ({ ...r, title: clean(r.title), abstract: clean(r.abstract), journal: clean(r.journal), doi: firstDoi(r.doi) || firstDoi(r.url), year: (/(1[89]\d\d|20\d\d)/.exec(r.year) || [""])[0], authors: r.authors.map(clean).filter(Boolean), keywords: r.keywords.map(clean).filter(Boolean) });

// ---------------- RIS
export function parseRis(text) {
  const out = [];
  let r = null;
  let last = null;
  let sp = "";
  let ep = "";
  for (const raw of text.split(/\r?\n/)) {
    const m = /^([A-Z][A-Z0-9])  -( (.*))?$/.exec(raw);
    if (!m) {
      if (r && last && raw.trim()) r[last] = (Array.isArray(r[last]) ? r[last] : r[last] + " " + raw.trim());
      continue;
    }
    const [, tag, , val = ""] = m;
    const v = val.trim();
    if (tag === "TY") {
      r = blank();
      sp = ep = "";
      last = null;
      continue;
    }
    if (!r) continue;
    if (tag === "ER") {
      r.pages = sp && ep ? `${sp}-${ep}` : sp || r.pages;
      out.push(finish(r));
      r = null;
      continue;
    }
    last = null;
    if (["TI", "T1"].includes(tag)) (r.title = r.title ? r.title : v), (last = "title");
    else if (tag === "CT" && !r.title) r.title = v;
    else if (["AB", "N2"].includes(tag)) (r.abstract = r.abstract ? r.abstract + " " + v : v), (last = "abstract");
    else if (["AU", "A1", "A2"].includes(tag) && tag !== "A2") r.authors.push(v);
    else if (["PY", "Y1", "DA"].includes(tag)) r.year = r.year || v;
    else if (["T2", "JO", "JF", "JA", "J2"].includes(tag)) r.journal = r.journal || v;
    else if (tag === "VL") r.volume = v;
    else if (tag === "IS") r.issue = v;
    else if (tag === "SP") sp = v;
    else if (tag === "EP") ep = v;
    else if (tag === "DO") r.doi = v;
    else if (tag === "UR" || tag === "L2") (r.url = r.url || v), !r.doi && firstDoi(v) && (r.doi = firstDoi(v));
    else if (tag === "KW") r.keywords.push(v);
    else if (tag === "AN" && /^\d{5,9}$/.test(v)) r.pmid = v;
    else if (tag === "M1" && /pmid|pubmed/i.test(v)) r.pmid = (/\d{5,9}/.exec(v) || [""])[0];
  }
  if (r && (r.title || r.abstract)) out.push(finish(r)); // a last record with no ER
  return out;
}

// ---------------- PubMed / MEDLINE (.nbib) and Web of Science plain text: tag, then the value, continuation lines indented
function parseTagged(text, tagRe, start, end) {
  const out = [];
  let r = null;
  let tag = null;
  const take = (t, v) => {
    if (!r) r = { _: {} };
    (r._[t] = r._[t] || []).push(v);
  };
  for (const raw of text.split(/\r?\n/)) {
    const m = tagRe.exec(raw);
    if (m) {
      tag = m[1].trim();
      if (start(tag) && r && Object.keys(r._).length) out.push(r), (r = null);
      take(tag, m[2] || "");
      if (end && end(tag)) out.push(r), (r = null), (tag = null);
    } else if (raw.trim() && r && tag) {
      const l = r._[tag];
      l[l.length - 1] += (tag === "AU" || tag === "AF" || tag === "DE" || tag === "ID" ? "\n" : " ") + raw.trim();
    } else if (!raw.trim() && r && Object.keys(r._).length && !end) out.push(r), (r = null), (tag = null);
  }
  if (r && Object.keys(r._).length) out.push(r);
  return out.map((x) => x._);
}
export function parseMedline(text) {
  return parseTagged(text, /^([A-Z]{2,4}) {0,3}- (.*)$/, (t) => t === "PMID", null).map((f) => {
    const g = (t) => (f[t] || []).join(" ");
    const r = blank();
    r.title = g("TI") || g("BTI");
    r.abstract = g("AB");
    r.authors = f.FAU?.length ? f.FAU : f.AU || [];
    r.year = g("DP") || g("DEP");
    r.journal = g("JT") || g("TA");
    r.volume = g("VI");
    r.issue = g("IP");
    r.pages = g("PG");
    r.pmid = (f.PMID || [""])[0].trim();
    r.doi = (f.LID || []).concat(f.AID || []).find((x) => /\[doi\]/.test(x)) || "";
    r.keywords = [...(f.OT || []), ...(f.MH || [])];
    r.url = r.pmid ? `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/` : "";
    return finish(r);
  });
}
export function parseWos(text) {
  return parseTagged(text, /^([A-Z][A-Z0-9])(?: (.*))?$/, (t) => t === "PT", (t) => t === "ER")
    .filter((f) => f.TI || f.AB)
    .map((f) => {
      const g = (t) => (f[t] || []).join(" ");
      const list = (t) => (f[t] || []).flatMap((x) => x.split(/\n|;\s*/));
      const r = blank();
      r.title = g("TI");
      r.abstract = g("AB");
      r.authors = list("AF").length ? list("AF") : list("AU");
      r.year = g("PY");
      r.journal = g("SO");
      r.volume = g("VL");
      r.issue = g("IS");
      r.pages = [g("BP"), g("EP")].filter(Boolean).join("-") || g("AR");
      r.doi = g("DI");
      r.pmid = g("PM");
      r.keywords = [...list("DE"), ...list("ID")];
      return finish(r);
    });
}

// ---------------- EndNote tagged (.enw): %T title, %A author ...
export function parseEnw(text) {
  const out = [];
  let r = null;
  for (const raw of text.split(/\r?\n/)) {
    const m = /^%(\S) (.*)$/.exec(raw);
    if (!m) {
      if (!raw.trim() && r) out.push(finish(r)), (r = null);
      continue;
    }
    if (m[1] === "0" && r) out.push(finish(r)), (r = null);
    r = r || blank();
    const v = m[2].trim();
    ({ T: () => (r.title = v), A: () => r.authors.push(v), D: () => (r.year = v), J: () => (r.journal = v), B: () => (r.journal = r.journal || v), V: () => (r.volume = v), N: () => (r.issue = v), P: () => (r.pages = v), X: () => (r.abstract = v), R: () => (r.doi = v), U: () => (r.url = v), K: () => r.keywords.push(...v.split(/;\s*/)), M: () => /^\d{5,9}$/.test(v) && (r.pmid = v) })[m[1]]?.();
  }
  if (r) out.push(finish(r));
  return out.filter((x) => x.title || x.abstract);
}

// ---------------- BibTeX
const unTex = (s) =>
  String(s || "")
    .replace(/\\[`'^"~=.uvHtcdbk]\{?([A-Za-z])\}?/g, "$1")
    .replace(/\\&/g, "&")
    .replace(/\\%/g, "%")
    .replace(/\\_/g, "_")
    .replace(/[{}]/g, "")
    .replace(/~/g, " ");
export function parseBibtex(text) {
  const out = [];
  const re = /@(\w+)\s*\{/g;
  let m;
  while ((m = re.exec(text))) {
    if (/^(comment|string|preamble)$/i.test(m[1])) continue;
    let i = re.lastIndex;
    let depth = 1;
    while (i < text.length && depth) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      i++;
    }
    const body = text.slice(re.lastIndex, i - 1);
    re.lastIndex = i;
    const fields = {};
    const fr = /,\s*([A-Za-z_-]+)\s*=\s*/g;
    let f;
    const b = "," + body.slice(body.indexOf(",") + 1);
    while ((f = fr.exec(b))) {
      let j = fr.lastIndex;
      let val = "";
      if (b[j] === "{") {
        let d = 0;
        const s = j;
        for (; j < b.length; j++) {
          if (b[j] === "{") d++;
          else if (b[j] === "}" && --d === 0) break;
        }
        val = b.slice(s + 1, j);
        j++;
      } else if (b[j] === '"') {
        const e = b.indexOf('"', j + 1);
        val = b.slice(j + 1, e);
        j = e + 1;
      } else {
        const e = b.slice(j).search(/,|$/);
        val = b.slice(j, j + e);
        j += e;
      }
      fields[f[1].toLowerCase()] = unTex(val);
      fr.lastIndex = j;
    }
    const r = blank();
    r.title = fields.title || "";
    r.abstract = fields.abstract || "";
    r.authors = (fields.author || "").split(/\s+and\s+/i);
    r.year = fields.year || fields.date || "";
    r.journal = fields.journal || fields.journaltitle || fields.booktitle || "";
    r.volume = fields.volume || "";
    r.issue = fields.number || fields.issue || "";
    r.pages = (fields.pages || "").replace(/--/g, "-");
    r.doi = fields.doi || "";
    r.pmid = fields.pmid || "";
    r.url = fields.url || "";
    r.keywords = (fields.keywords || "").split(/[;,]\s*/);
    out.push(finish(r));
  }
  return out.filter((x) => x.title || x.abstract);
}

// ---------------- CSV
export function csvRows(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let q = false;
  const sep = (() => {
    const first = text.slice(0, text.search(/\r?\n/) >>> 0 || text.length);
    return (first.match(/\t/g) || []).length > (first.match(/,/g) || []).length ? "\t" : (first.match(/;/g) || []).length > (first.match(/,/g) || []).length ? ";" : ",";
  })();
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (q) {
      if (ch === '"') {
        if (text[i + 1] === '"') (cell += '"'), i++;
        else q = false;
      } else cell += ch;
    } else if (ch === '"') q = true;
    else if (ch === sep) row.push(cell), (cell = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && text[i + 1] === "\n") i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = "";
    } else cell += ch;
  }
  if (cell || row.length) row.push(cell), rows.push(row);
  return rows.filter((r) => r.some((c) => c.trim()));
}
const COLS = {
  title: ["title", "article title", "document title", "ti"],
  abstract: ["abstract", "ab"],
  authors: ["authors", "author", "author full names", "author(s)", "au"],
  year: ["year", "publication year", "pubyear", "py", "create date", "date"],
  journal: ["source title", "journal", "journal/book", "journal title", "publication", "source", "so"],
  volume: ["volume", "vl"],
  issue: ["issue", "number", "is"],
  pages: ["pages", "page range"],
  pageStart: ["page start", "start page", "bp"],
  pageEnd: ["page end", "end page", "ep"],
  doi: ["doi", "di"],
  pmid: ["pubmed id", "pmid", "pm"],
  url: ["link", "url"],
  keywords: ["author keywords", "keywords", "index keywords", "de"],
};
export function parseCsv(text) {
  const rows = csvRows(text.replace(/^﻿/, ""));
  if (rows.length < 2) return [];
  const head = rows[0].map((h) => h.trim().toLowerCase());
  const at = (k) => head.findIndex((h) => COLS[k].includes(h));
  const ix = Object.fromEntries(Object.keys(COLS).map((k) => [k, at(k)]));
  if (ix.title < 0) throw new Error('This CSV has no "Title" column. Export it again with titles, or rename the column to Title.');
  return rows.slice(1).map((c) => {
    const g = (k) => (ix[k] >= 0 ? c[ix[k]] || "" : "");
    const r = blank();
    r.title = g("title");
    r.abstract = /^\[no abstract available\]$/i.test(g("abstract").trim()) ? "" : g("abstract");
    const au = g("authors");
    r.authors = au.includes(";") ? au.split(";") : au.split(/,\s(?=[A-Z][^,]*\.?(,|$))/);
    r.year = g("year");
    r.journal = g("journal");
    r.volume = g("volume");
    r.issue = g("issue");
    r.pages = g("pages") || [g("pageStart"), g("pageEnd")].filter(Boolean).join("-");
    r.doi = g("doi");
    r.pmid = g("pmid").replace(/\D/g, "");
    r.url = g("url");
    r.keywords = g("keywords").split(/;\s*/);
    return finish(r);
  }).filter((x) => x.title || x.abstract);
}

// ---------------- pick the reader from the file name and its first lines
export function detectFormat(name, text) {
  const n = String(name || "").toLowerCase();
  const head = text.replace(/^﻿/, "").slice(0, 3000);
  if (/^\s*TY  - /m.test(head)) return "ris";
  if (/^PMID- ?\d/m.test(head)) return "medline";
  if (/^(FN |PT [A-Z])/m.test(head) && /^TI /m.test(head)) return "wos";
  if (/^%0 /m.test(head) || n.endsWith(".enw")) return "enw";
  if (/^\s*@\w+\s*\{/m.test(head) || n.endsWith(".bib")) return "bibtex";
  if (n.endsWith(".csv") || n.endsWith(".tsv") || /^[^\n]*title[^\n]*[,;\t]/i.test(head)) return "csv";
  if (n.endsWith(".ris")) return "ris";
  if (n.endsWith(".nbib")) return "medline";
  return null;
}
export const FORMAT_NAMES = { ris: "RIS", medline: "PubMed / MEDLINE", wos: "Web of Science", enw: "EndNote", bibtex: "BibTeX", csv: "CSV" };
export function parseReferences(name, text) {
  const t = String(text || "").replace(/^﻿/, "");
  const f = detectFormat(name, t);
  if (!f) throw new Error("This file isn't in a format Varsitor can read. Export from the database as RIS, PubMed (MEDLINE/.nbib), BibTeX or CSV.");
  const records = { ris: parseRis, medline: parseMedline, wos: parseWos, enw: parseEnw, bibtex: parseBibtex, csv: parseCsv }[f](t);
  return { format: f, records };
}
// Split records into parts small enough for one request each (the server accepts up to about 2 MB per request).
export function parts(records, maxBytes = 1_200_000, maxCount = 500) {
  const out = [];
  let cur = [];
  let size = 0;
  for (const r of records) {
    const s = JSON.stringify(r).length;
    if (cur.length && (size + s > maxBytes || cur.length >= maxCount)) out.push(cur), (cur = []), (size = 0);
    cur.push(r);
    size += s;
  }
  if (cur.length) out.push(cur);
  return out;
}
