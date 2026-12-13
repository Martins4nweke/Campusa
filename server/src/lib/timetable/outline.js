// Timetable (2026-11-25): reading a course outline's weekly topics from a Word file or pasted text.
// Word: a table with a "Week" column and a "Topic" column (and, if present, a "Lecturer(s)" column) is used, as in the
// department's course outline template; otherwise lines such as "Week 3: Gait analysis" or "3. Gait analysis".
// Pasted text copied from a Word table arrives as tab-separated columns and is read the same way.
import JSZip from "jszip";
import { DOMParser } from "@xmldom/xmldom";

const W = "http://schemas.openxmlformats.org/wordprocessingml/2006/main";
const textOf = (el) => {
  let s = "";
  const walk = (n) => {
    for (let c = n.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (c.localName === "t") s += c.textContent;
      else if (c.localName === "tab") s += " ";
      else if (c.localName === "br" || c.localName === "cr") s += "\n";
      else if (c.localName === "p" && s && !s.endsWith("\n")) (walk(c), (s += "\n"));
      else walk(c);
    }
  };
  walk(el);
  return s.replace(/[ \t]+/g, " ").trim();
};
const kids = (el, name) => {
  const out = [];
  for (let c = el?.firstChild; c; c = c.nextSibling) if (c.nodeType === 1 && c.localName === name) out.push(c);
  return out;
};

export class NotAnOutlineFile extends Error {}
// Word file -> { tables: [[[cell text]]], lines: [paragraph text] }
export async function readDocxText(buffer) {
  let xml;
  try {
    const zip = await JSZip.loadAsync(buffer);
    xml = await zip.file("word/document.xml")?.async("string");
  } catch {
    xml = null;
  }
  if (!xml) throw new NotAnOutlineFile("This file couldn't be read as a Word document (.docx).");
  const doc = new DOMParser().parseFromString(xml, "text/xml");
  const body = doc.getElementsByTagNameNS(W, "body")[0];
  const tables = [];
  const lines = [];
  const walk = (el) => {
    for (let c = el.firstChild; c; c = c.nextSibling) {
      if (c.nodeType !== 1) continue;
      if (c.localName === "tbl") tables.push(kids(c, "tr").map((tr) => kids(tr, "tc").map(textOf)));
      else if (c.localName === "p") {
        const t = textOf(c);
        if (t) lines.push(t);
      } else if (c.localName === "sdt" || c.localName === "sdtContent" || c.localName === "customXml") walk(c);
    }
  };
  walk(body);
  return { tables, lines };
}

const firstInt = (s) => {
  const m = String(s || "").match(/\d{1,2}/);
  return m ? Number(m[0]) : null;
};
const splitNames = (s) =>
  String(s || "")
    .split(/[,;&\n/]|\band\b/i)
    .map((x) => x.trim())
    .filter((x) => x && !/^(all|all lecturers|tba|tbd|-|–)$/i.test(x));
const topicOf = (s) => String(s || "").split("\n")[0].replace(/^[-–•\s]+/, "").trim().slice(0, 200);

// -> [{ week, topic, lecturerNames: [] }] sorted by week, one per week (the first one found)
export function outlineWeeks({ tables = [], lines = [] }) {
  // Every table with a Week and a Topic column is read and the one with the most weeks wins: the department's template
  // also has a short "Course Distribution" table (Block | Weeks | Main Themes) that must not be mistaken for the schedule.
  let found = [];
  for (const t of tables) {
    const hi = t.findIndex((row) => row.some((c) => /^\s*week/i.test(c)) && row.some((c) => /topic|content|title|lecture|theme/i.test(c)));
    if (hi < 0) continue;
    const h = t[hi];
    const cW = h.findIndex((c) => /^\s*week\b/i.test(c)) >= 0 ? h.findIndex((c) => /^\s*week\b/i.test(c)) : h.findIndex((c) => /^\s*week/i.test(c));
    const cT = h.findIndex((c, k) => k !== cW && /topic|content|title|theme/i.test(c));
    const cL = h.findIndex((c, k) => k !== cW && k !== cT && /lecturer|facilitator|staff|tutor|teacher|instructor/i.test(c));
    const here = [];
    for (const row of t.slice(hi + 1)) {
      const week = firstInt(row[cW]);
      const topic = topicOf(row[cT >= 0 ? cT : cW + 1]);
      if (week && topic) here.push({ week, topic, lecturerNames: cL >= 0 ? splitNames(row[cL]) : [] });
    }
    if (new Set(here.map((f) => f.week)).size > new Set(found.map((f) => f.week)).size) found = here;
  }
  if (!found.length)
    for (const l of lines) {
      const cells = l.split("\t");
      let m;
      if (cells.length >= 2 && firstInt(cells[0]) && /^\s*(week\s*)?\d{1,2}\s*$/i.test(cells[0])) found.push({ week: firstInt(cells[0]), topic: topicOf(cells[1]), lecturerNames: cells.length >= 3 ? splitNames(cells[cells.length - 1]) : [] });
      else if ((m = l.match(/^\s*week\s*(\d{1,2})\s*[:.\-–)]?\s*(.+)$/i))) found.push({ week: Number(m[1]), topic: topicOf(m[2]), lecturerNames: [] });
      else if ((m = l.match(/^\s*(\d{1,2})[.)]\s+(.{4,})$/))) found.push({ week: Number(m[1]), topic: topicOf(m[2]), lecturerNames: [] });
    }
  const byWeek = new Map();
  for (const f of found) if (f.week >= 1 && f.week <= 30 && f.topic && !byWeek.has(f.week)) byWeek.set(f.week, f);
  return [...byWeek.values()].sort((a, b) => a.week - b.week);
}

// A name as written in an outline ("Dr. C. Okafor", "Prof Eze") -> the staff member it means, when only one fits.
const TITLES = /^(dr|prof|professor|mr|mrs|ms|miss|engr|rev|pharm|physio|pt|sir|arc|barr)\.?$/i;
const tokens = (s) =>
  String(s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z\s.]/g, " ")
    .split(/[\s.]+/)
    .filter((w) => w && !TITLES.test(w));
export function matchStaff(name, staff) {
  const t = tokens(name);
  const full = t.filter((w) => w.length > 1);
  if (!full.length) return null;
  const hits = staff.filter((s) => {
    const st = tokens(s.name);
    // every full word in the outline's name is one of the staff member's names; initials must fit too
    return full.every((w) => st.includes(w)) && t.filter((w) => w.length === 1).every((i) => st.some((x) => x[0] === i));
  });
  return hits.length === 1 ? hits[0].id : null;
}

// The course coordinator: the one name marked with an asterisk in the outline's "Lecturers:" line, e.g. "Lecturers: Dr Nweke*; PT Helen".
// Returns the name without the asterisk, or null when no name or more than one name is marked.
export function outlineCoordinator(src) {
  for (const line of src?.lines || [])
    for (const part of String(line).split("\n")) {
      const m = part.match(/^\s*Lecturers?\s*:\s*(.+)$/i);
      if (!m) continue;
      const marked = m[1].split(/[;,]/).map((x) => x.trim()).filter((x) => x.endsWith("*")).map((x) => x.replace(/\*+$/, "").trim()).filter(Boolean);
      return marked.length === 1 ? marked[0] : null;
    }
  return null;
}
