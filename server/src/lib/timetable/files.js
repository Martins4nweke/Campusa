// Timetable (2026-11-25, package 2): files to print and share.
//  timetablePdf: the timetable drawn as a weekly grid (landscape A4), one page per level (or one for a student),
//                with each session's course, time, venue and lecturer, and a key of courses and lecturers.
//  outlineTemplate: a Word course outline with the schedule table Varsitor reads back (Week | Topic | Expanded focal
//                areas | Lecturer(s) | Assessment), already filled with the saved topics and lecturers.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import JSZip from "jszip";
import { safe } from "../thesis/pdf.js";
import { DAYS, hhmm, toMin } from "./schedule.js";

const FILL = [rgb(0.86, 0.94, 0.9), rgb(0.98, 0.94, 0.84), rgb(0.89, 0.93, 0.98), rgb(0.96, 0.88, 0.91), rgb(0.91, 0.89, 0.97), rgb(0.88, 0.95, 0.95), rgb(0.99, 0.91, 0.85), rgb(0.93, 0.95, 0.84)];
// held / missed / coming up, on a block and in a table cell (the progress report)
const MARK = { held: rgb(0.78, 0.92, 0.8), live: rgb(0.78, 0.92, 0.8), missed: rgb(0.97, 0.78, 0.78), upcoming: rgb(0.93, 0.93, 0.92), none: rgb(0.99, 0.91, 0.7), nooutline: rgb(0.88, 0.86, 0.82) };
const INK = rgb(0.13, 0.15, 0.17), SOFT = rgb(0.42, 0.45, 0.5), LINE = rgb(0.86, 0.87, 0.85), GREEN = rgb(0.08, 0.31, 0.23);

// pages: [{ heading, sessions: [{ day, start, len, code, title, venue, lecturer, colour }], key: [[code, title, lecturers]] }]
export async function timetablePdf({ title, subtitle, settings, pages, footer }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 842, H = 595, M = 30;
  const days = settings.days;
  const start = toMin(settings.dayStart), end = toMin(settings.dayEnd);
  const fit = (text, f, size, width) => {
    let t = safe(text);
    while (t && f.widthOfTextAtSize(t, size) > width) t = t.slice(0, -2) + "…";
    return t;
  };
  // header line with **bold** parts (the level and the start date)
  const rich = (page, text, x, y, size, maxW) => {
    const segs = String(text).split("**").map((seg, i) => ({ t: safe(seg), b: i % 2 === 1 }));
    const width = () => segs.reduce((a, g) => a + (g.b ? bold : font).widthOfTextAtSize(g.t, size), 0);
    // too long: shorten from the end, so the bold level and start date stay
    while (width() > maxW) {
      let k = segs.length - 1;
      while (k >= 0 && !segs[k].t) k--;
      if (k < 0) break;
      segs[k].t = segs[k].t.slice(0, -2) + (segs[k].t.length > 2 ? "…" : "");
      if (segs[k].t === "…") segs[k].t = "";
    }
    for (const g of segs) {
      if (!g.t) continue;
      const f = g.b ? bold : font;
      page.drawText(g.t, { x, y, size, font: f, color: g.b ? INK : SOFT });
      x += f.widthOfTextAtSize(g.t, size);
    }
  };
  // A table page (who takes each session in each week): pg.table = { head, widths, rows: [{ colour, cells }] }; more pages when it is long.
  const tb_has_subs = (t) => t.rows.some((r) => r.subs);
  const drawTable = (pg) => {
    const tb = pg.table;
    // as tall as fits so the whole table stays on ONE page: with dates under the names 22 -> 19 -> 17, without 15 -> 13 -> 12
    const room = H - 2 * M - 64, want = tb.rows.length + 1;
    const sizes = tb_has_subs(tb) ? [22, 19, 17] : [15, 13, 12];
    const rowH = sizes.find((h) => want * h <= room) || sizes[sizes.length - 1];
    const per = Math.max(1, Math.floor((H - 2 * M - 64) / rowH) - 1);
    for (let from = 0; from < Math.max(1, tb.rows.length); from += per) {
      const page = doc.addPage([W, H]);
      page.drawText(fit(title, bold, 15, W - 2 * M), { x: M, y: H - M - 8, size: 15, font: bold, color: INK });
      rich(page, [pg.heading, subtitle].filter(Boolean).join(" · "), M, H - M - 24, 10, W - 2 * M);
      let y = H - M - 50;
      const line = (cells, head, colour, marks, subs, fills) => {
        let x = M;
        if (head) page.drawRectangle({ x: M, y: y - rowH + 4, width: W - 2 * M, height: rowH, color: rgb(0.91, 0.94, 0.92) });
        else if (colour != null) page.drawRectangle({ x: M, y: y - rowH + 4, width: tb.widths[0] + tb.widths[1], height: rowH, color: FILL[colour % FILL.length] });
        cells.forEach((c, j) => {
          if (!head && fills && fills[j] != null) page.drawRectangle({ x, y: y - rowH + 4, width: tb.widths[j], height: rowH, color: FILL[fills[j] % FILL.length] }); // a coloured cell (e.g. a holiday)
          if (!head && marks && MARK[marks[j]]) page.drawRectangle({ x, y: y - rowH + 4, width: tb.widths[j], height: rowH, color: MARK[marks[j]] });
          const cf = head || j === 0 ? bold : font;
          let cz = 7.5; // a long name is made smaller (down to 5.5) before it is cut
          while (cz > 5.5 && cf.widthOfTextAtSize(safe(c), cz) > tb.widths[j] - 4) cz -= 0.5;
          page.drawText(fit(c, cf, cz, tb.widths[j] - 4), { x: x + 2, y: y - 7, size: cz, font: cf, color: INK });
          if (!head && subs && subs[j - 2]) page.drawText(fit(subs[j - 2], font, 6, tb.widths[j] - 4), { x: x + 2, y: y - 15, size: 6, font, color: SOFT });
          x += tb.widths[j];
        });
        page.drawLine({ start: { x: M, y: y - rowH + 4 }, end: { x: W - M, y: y - rowH + 4 }, thickness: 0.5, color: LINE });
        y -= rowH;
      };
      page.drawLine({ start: { x: M, y: y + 4 }, end: { x: W - M, y: y + 4 }, thickness: 0.5, color: LINE });
      line(tb.head, true);
      for (const r of tb.rows.slice(from, from + per)) line(r.cells, false, r.colour, r.marks, r.subs, r.fills);
      if (tb.legend) page.drawText(fit(tb.legend, font, 7.5, W - 2 * M), { x: M, y: M + 10, size: 7.5, font, color: SOFT });
      // a key to the coloured cells: a swatch and the holiday it stands for (tb.swatches: [{ fill, label }], or { red: true, label } for "agree a time")
      if (tb.swatches?.length) {
        let x = M, y = M + 24;
        for (const sw of tb.swatches) {
          const label = safe(sw.label);
          const w = font.widthOfTextAtSize(label, 7.5);
          if (x > M && x + 14 + w > W - M) (x = M), (y += 12);
          page.drawRectangle({ x, y: y - 1.5, width: 9, height: 9, color: sw.red ? MARK.missed : FILL[sw.fill % FILL.length], borderColor: LINE, borderWidth: 0.5 });
          page.drawText(label, { x: x + 13, y, size: 7.5, font, color: INK });
          x += 13 + w + 18;
        }
      }
      page.drawText(fit(footer, font, 7, W - 2 * M), { x: M, y: 12, size: 7, font, color: SOFT });
    }
  };
  for (const pg of pages.length ? pages : [{ heading: "", sessions: [], key: [] }]) {
    if (pg.table) {
      drawTable(pg);
      continue;
    }
    const page = doc.addPage([W, H]);
    page.drawText(fit(title, bold, 15, W - 2 * M), { x: M, y: H - M - 8, size: 15, font: bold, color: INK });
    rich(page, [pg.heading, subtitle].filter(Boolean).join(" · "), M, H - M - 24, 10, W - 2 * M);
    const keyRows = Math.min(pg.key.length, 16); // courses listed under the grid (two to a line)
    // a note under the grid (for example the courses with no outline, which are not scheduled yet)
    const noteLines = [];
    {
      let line = "";
      for (const w of safe(pg.note || "").split(" ").filter(Boolean)) {
        const t = line ? `${line} ${w}` : w;
        if (line && font.widthOfTextAtSize(t, 7.5) > W - 2 * M) (noteLines.push(line), (line = w));
        else line = t;
      }
      if (line) noteLines.push(line);
      noteLines.splice(3);
    }
    const top = H - M - 46, bottom = M + 22 + noteLines.length * 9 + (pg.foot ? 12 : 0) + (keyRows ? 14 + Math.ceil(keyRows / 2) * 12 : 0);
    const gx = M + 38, gw = W - M - gx, cw = gw / days.length;
    const extra = pg.dates ? 9 : 0; // room for the date under each weekday
    const ph = (top - 16 - extra - bottom) / Math.max(1, (end - start) / 60);
    const y = (m) => top - 16 - extra - ((m - start) / 60) * ph;
    days.forEach((d, k) => {
      page.drawText(DAYS[d], { x: gx + k * cw + cw / 2 - bold.widthOfTextAtSize(DAYS[d], 9.5) / 2, y: top - 10, size: 9.5, font: bold, color: INK });
      const dt = pg.dates?.[d];
      if (dt) {
        const t = fit(dt, font, 7.5, cw - 4);
        page.drawText(t, { x: gx + k * cw + cw / 2 - font.widthOfTextAtSize(t, 7.5) / 2, y: top - 19, size: 7.5, font, color: /holiday|before/i.test(t) ? rgb(0.71, 0.33, 0.04) : SOFT });
      }
    });
    for (let m = start; m <= end; m += 60) {
      page.drawLine({ start: { x: gx, y: y(m) }, end: { x: gx + gw, y: y(m) }, thickness: 0.5, color: LINE });
      if (m < end) page.drawText(hhmm(m), { x: M, y: y(m) - 9, size: 8, font, color: SOFT });
    }
    days.forEach((_, k) => page.drawLine({ start: { x: gx + k * cw, y: y(start) }, end: { x: gx + k * cw, y: y(end) }, thickness: 0.5, color: LINE }));
    page.drawLine({ start: { x: gx + gw, y: y(start) }, end: { x: gx + gw, y: y(end) }, thickness: 0.5, color: LINE });
    if (settings.breakStart) {
      const a = y(toMin(settings.breakStart)), b = y(toMin(settings.breakEnd));
      page.drawRectangle({ x: gx, y: b, width: gw, height: a - b, color: rgb(0.95, 0.95, 0.94) });
      page.drawText("Break", { x: gx + 4, y: b + (a - b) / 2 - 3, size: 7.5, font, color: SOFT });
    }
    // sessions that overlap in one day share the column width
    for (const [k, d] of days.entries()) {
      const list = pg.sessions.filter((s) => s.day === d).sort((a, b) => a.start - b.start);
      const lanes = [];
      for (const s of list) {
        let lane = lanes.findIndex((e) => e <= s.start);
        if (lane < 0) lane = lanes.push(0) - 1;
        lanes[lane] = s.start + s.len;
        s.lane = lane;
      }
      const n = Math.max(1, lanes.length);
      for (const s of list) {
        const w = cw / n - 3, x = gx + k * cw + 1.5 + s.lane * (cw / n), yt = y(s.start), h = (s.len / 60) * ph - 2;
        page.drawRectangle({ x, y: yt - h, width: w, height: h, color: MARK[s.status] && s.status !== "upcoming" ? MARK[s.status] : FILL[s.colour % FILL.length], borderColor: s.status === "missed" ? rgb(0.75, 0.25, 0.25) : rgb(0.75, 0.78, 0.76), borderWidth: s.status === "missed" ? 0.9 : 0.4 });
        // a narrow block (several courses side by side): the code goes on two lines ("DUFUHS-" / "PST 629") so it still shows in full
        const wide = bold.widthOfTextAtSize(safe(s.code), 8.5) <= w - 6;
        const cut = String(s.code).lastIndexOf(" ");
        const sz = (t, z) => Math.max(4.5, Math.min(z, ((w - 6) / Math.max(1, bold.widthOfTextAtSize(safe(t), z))) * z)); // shrink to fit the block
        const codeLines = wide || cut < 0 ? [[s.code, bold, sz(s.code, 8.5)]] : [String(s.code).slice(0, cut), String(s.code).slice(cut + 1)].map((t) => [t, bold, sz(t, 6.5)]);
        const lines = [...codeLines, [`${hhmm(s.start)}-${hhmm(s.start + s.len)}${s.venue ? ` · ${s.venue}` : ""}`, font, 7], [s.lecturer || "", font, 7], [{ held: "HELD", live: "HELD (live)", missed: "MISSED" }[s.status] || "", bold, 7]].filter((l) => l[0]);
        lines.forEach(([t, f, z], j) => {
          const ty = yt - 10 - j * 9;
          if (ty > yt - h + 2) page.drawText(fit(t, f, z, w - 6), { x: x + 3, y: ty, size: z, font: f, color: INK });
        });
      }
    }
    // key: course titles and lecturers
    if (keyRows) {
      page.drawText("Courses", { x: M, y: bottom - 12, size: 8.5, font: bold, color: GREEN });
      pg.key.slice(0, 16).forEach(([code, t, l], j) => {
        const col = j % 2, row = Math.floor(j / 2);
        page.drawText(fit(`${code}: ${t}${l ? ` (${l})` : ""}`, font, 7.5, (W - 2 * M) / 2 - 10), { x: M + col * ((W - 2 * M) / 2), y: bottom - 25 - row * 12, size: 7.5, font, color: INK });
      });
    }
    noteLines.forEach((l, i) => page.drawText(l, { x: M, y: M + 14 + (noteLines.length - 1 - i) * 9, size: 7.5, font, color: rgb(0.61, 0.11, 0.11) }));
    if (pg.foot) page.drawText(fit(pg.foot, font, 7.5, W - 2 * M), { x: M, y: M + 14 + noteLines.length * 9, size: 7.5, font, color: SOFT });
    page.drawText(fit(footer, font, 7, W - 2 * M), { x: M, y: 12, size: 7, font, color: SOFT });
  }
  return Buffer.from(await doc.save());
}

const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
const run = (t, { b = false, i = false, size = 24 } = {}) => `<w:r><w:rPr><w:rFonts w:ascii="Times New Roman" w:hAnsi="Times New Roman" w:cs="Times New Roman"/>${b ? "<w:b/>" : ""}${i ? "<w:i/>" : ""}<w:sz w:val="${size}"/></w:rPr><w:t xml:space="preserve">${esc(t)}</w:t></w:r>`;
const para = (runs, { center = false, after = 80 } = {}) => `<w:p><w:pPr>${center ? '<w:jc w:val="center"/>' : ""}<w:spacing w:after="${after}"/></w:pPr>${runs}</w:p>`;
const cell = (text, w, { b = false, shade = false } = {}) =>
  `<w:tc><w:tcPr><w:tcW w:w="${w}" w:type="dxa"/>${shade ? '<w:shd w:val="clear" w:color="auto" w:fill="E8EFEA"/>' : ""}</w:tcPr>${String(text ?? "").split("\n").map((l) => para(run(l, { b, size: 22 }), { after: 0 })).join("")}</w:tc>`;
const table = (widths, rows) =>
  `<w:tbl><w:tblPr><w:tblW w:w="${widths.reduce((a, b) => a + b, 0)}" w:type="dxa"/><w:tblBorders>${["top", "left", "bottom", "right", "insideH", "insideV"].map((s) => `<w:${s} w:val="single" w:sz="4" w:space="0" w:color="808080"/>`).join("")}</w:tblBorders><w:tblCellMar><w:left w:w="80" w:type="dxa"/><w:right w:w="80" w:type="dxa"/></w:tblCellMar></w:tblPr><w:tblGrid>${widths.map((w) => `<w:gridCol w:w="${w}"/>`).join("")}</w:tblGrid>${rows
    .map((r, k) => `<w:tr>${k === 0 ? "<w:trPr><w:tblHeader/></w:trPr>" : ""}${r.map((c, j) => cell(c, widths[j], { b: k === 0, shade: k === 0 })).join("")}</w:tr>`)
    .join("")}</w:tbl>`;

// course: { code, title, credit_units }, weeks: [{ week, topic, lecturer }], lecturers: [names]
export async function outlineTemplate({ institution, department, course, weeks, lecturers, times = new Map() }) {
  const n = Math.max(16, ...weeks.map((w) => w.week));
  const byWeek = new Map(weeks.map((w) => [w.week, w]));
  const rows = [["Week", "Date and time", "Topic", "Expanded focal areas (knowledge, clinical/lab applications)", "Lecturer(s)", "Assessment"]];
  for (let k = 1; k <= n; k++) {
    const w = byWeek.get(k);
    rows.push([String(k), times.get(k) || "", w?.topic || "", "", w?.lecturer || "", ""]);
  }
  const body = [
    para(run(institution || "University", { b: true, size: 26 }), { center: true, after: 0 }),
    department ? para(run(department, { size: 24 }), { center: true, after: 0 }) : "",
    para(run("Course Outline", { b: true, size: 26 }), { center: true, after: 0 }),
    para(run(`${course.code}: ${course.title}`, { b: true, size: 26 }), { center: true, after: 200 }),
    para(run(`Credit units: ${course.credit_units ?? ""}`)),
    para(run(`Lecturers: ${lecturers.join(", ")}`)),
    para(run("Senate-approved relevance", { b: true })),
    para(run("", {})),
    para(run("Course overview", { b: true })),
    para(run("", {})),
    para(run("Course objectives", { b: true })),
    para(run("At the end of this course, students will be able to:")),
    para(run("1. ")),
    para(run("Learning outcomes", { b: true })),
    para(run("Demonstrate ")),
    para(run("Identify ")),
    para(run("Apply ")),
    para(run("Critically appraise ")),
    para(run("Integrate ")),
    para(run("Detailed schedule", { b: true }), { after: 60 }),
    para(run("Keep the column headings: when you upload this file, Varsitor reads each week's topic and lecturer(s) from this table. Write lecturers' names as they appear in Varsitor (for example Dr Chinwe Okafor); separate two lecturers with a semicolon. The date and time come from the department timetable once the course is placed on it; a week with no date is a holiday or is not on the timetable yet.", { i: true, size: 20 })),
    table([620, 1700, 2000, 2340, 1500, 1200], rows),
    para(run(""), { after: 120 }),
    para(run("Assessment", { b: true })),
    para(run("")),
    para(run("Recommended references", { b: true })),
    para(run("1. ")),
  ].join("");
  const zip = new JSZip();
  zip.file("[Content_Types].xml", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/></Types>');
  zip.file("_rels/.rels", '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/></Relationships>');
  zip.file(
    "word/document.xml",
    `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}<w:sectPr><w:pgSz w:w="12240" w:h="15840"/><w:pgMar w:top="1440" w:right="1440" w:bottom="1440" w:left="1440" w:header="708" w:footer="708" w:gutter="0"/></w:sectPr></w:body></w:document>`
  );
  return zip.generateAsync({ type: "nodebuffer" });
}

// A course outline as a PDF for students: course, lecturers and the weekly topics (Week | Topic | Lecturer), portrait A4.
// weeks: [{ week, topic, lecturer }]
export async function outlinePdf({ institution, department, course, lecturers, weeks, footer, times = new Map() }) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595, H = 842, M = 48;
  const fit = (text, f, size, width) => {
    let t = safe(text);
    while (t && f.widthOfTextAtSize(t, size) > width) t = t.slice(0, -2) + "…";
    return t;
  };
  const wrap = (text, f, size, width) => {
    const out = [];
    let line = "";
    for (const w of safe(text).split(/\s+/).filter(Boolean)) {
      const t = line ? `${line} ${w}` : w;
      if (f.widthOfTextAtSize(t, size) > width && line) (out.push(line), (line = w));
      else line = t;
    }
    if (line) out.push(line);
    return out.length ? out : [""];
  };
  const cols = [40, 118, 200, W - 2 * M - 40 - 118 - 200]; // Week | Date and time | Topic | Lecturer
  let page = doc.addPage([W, H]);
  let y = H - M;
  const center = (t, size, f, color = INK) => {
    const s = fit(t, f, size, W - 2 * M);
    page.drawText(s, { x: (W - f.widthOfTextAtSize(s, size)) / 2, y, size, font: f, color });
    y -= size + 6;
  };
  center(institution || "University", 15, bold);
  if (department) center(department, 11, font, SOFT);
  center("Course Outline", 13, bold);
  center(`${course.code}: ${course.title}`, 13, bold, GREEN);
  y -= 8;
  const meta = [course.credit_units != null && course.credit_units !== "" ? `Credit units: ${course.credit_units}` : "", lecturers.length ? `Lecturers: ${lecturers.join(", ")}` : ""].filter(Boolean);
  for (const m of meta) for (const l of wrap(m, font, 10.5, W - 2 * M)) (page.drawText(l, { x: M, y, size: 10.5, font, color: INK }), (y -= 14));
  y -= 10;
  const header = () => {
    page.drawRectangle({ x: M, y: y - 6, width: W - 2 * M, height: 20, color: rgb(0.93, 0.95, 0.93) });
    let x = M + 6;
    ["Week", "Date and time", "Topic", "Lecturer(s)"].forEach((h, i) => (page.drawText(h, { x, y: y, size: 10, font: bold, color: INK }), (x += cols[i])));
    y -= 22;
  };
  header();
  for (const w of weeks) {
    const when = wrap(times.get(w.week) || "", font, 9, cols[1] - 8);
    const topic = wrap(w.topic || "", font, 10, cols[2] - 10);
    const lect = wrap(w.lecturer || "", font, 10, cols[3] - 10);
    const rows = Math.max(topic.length, lect.length, when.length);
    const h = rows * 13 + 8;
    if (y - h < M + 30) {
      page = doc.addPage([W, H]);
      y = H - M;
      header();
    }
    page.drawText(String(w.week), { x: M + 6, y, size: 10, font: bold, color: INK });
    when.forEach((l, i) => page.drawText(l, { x: M + 6 + cols[0], y: y - i * 13, size: 9, font, color: INK }));
    topic.forEach((l, i) => page.drawText(l, { x: M + 6 + cols[0] + cols[1], y: y - i * 13, size: 10, font, color: INK }));
    lect.forEach((l, i) => page.drawText(l, { x: M + 6 + cols[0] + cols[1] + cols[2], y: y - i * 13, size: 10, font, color: INK }));
    y -= h;
    page.drawLine({ start: { x: M, y: y + 6 }, end: { x: W - M, y: y + 6 }, thickness: 0.5, color: LINE });
  }
  doc.getPages().forEach((p, i, all) => p.drawText(fit(`${footer || "Made with Varsitor"} · page ${i + 1} of ${all.length}`, font, 8, W - 2 * M), { x: M, y: M - 18, size: 8, font, color: SOFT }));
  return Buffer.from(await doc.save());
}
