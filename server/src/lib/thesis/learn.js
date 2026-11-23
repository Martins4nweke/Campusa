// Thesis format checker (2026-11-23): "Upload a sample thesis". Reads a correctly formatted thesis (or the
// department's Word template) and fills in the rules from it. The coordinator reviews everything before
// publishing, so each finding comes back with a note saying what was read.
import { classify, normT } from "./check.js";
import { normalizeRules, SECTION_CATALOG, fmtLength, spacingWord, ALIGN_WORD } from "./rules.js";

const mode = (arr) => {
  const m = new Map();
  for (const v of arr) if (v != null) m.set(v, (m.get(v) || 0) + 1);
  return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0];
};
const share = (arr, f) => (arr.length ? arr.filter(f).length / arr.length : 0);
// "BACKGROUND TO THE STUDY" -> "Background to the study"; words in capitals inside mixed text (HIV) are kept
const titleCase = (s) => {
  const allCaps = s === s.toUpperCase();
  const t = s.split(/\s+/).map((w) => (!allCaps && /^[A-Z0-9]{2,}$/.test(w) ? w : w.toLowerCase())).join(" ");
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export function learnRules(model, start) {
  const rules = normalizeRules(start);
  const notes = [];
  const P = model.paragraphs;
  const st = classify(model);
  const unit = rules.terms.unit;

  // page
  const k1 = st.chapters[0] ? Math.max(0, model.sections.findIndex((s) => s.endParagraph >= st.chapters[0].start)) : 0;
  const main = model.sections[k1] && !model.sections[k1].landscape ? model.sections[k1] : model.sections.find((s) => !s.landscape);
  if (main) {
    const a = Math.min(main.widthIn, main.heightIn), b = Math.max(main.widthIn, main.heightIn);
    rules.page.size = Math.abs(a - 8.5) < 0.1 && Math.abs(b - 11) < 0.1 ? "Letter" : "A4";
    rules.page.margins = { top: main.margins.top, bottom: main.margins.bottom, left: main.margins.left + main.margins.gutter, right: main.margins.right };
    for (const k of Object.keys(rules.page.margins)) rules.page.margins[k] = Math.round(rules.page.margins[k] * 100) / 100;
    const m = rules.page.margins;
    notes.push(`Paper ${rules.page.size}; margins top ${fmtLength(m.top, unit)}, bottom ${fmtLength(m.bottom, unit)}, left ${fmtLength(m.left, unit)}, right ${fmtLength(m.right, unit)}.`);
    if (main.pageNumberAt) {
      rules.page.pageNumbers.position = main.pageNumberAt;
      rules.page.pageNumbers.main = main.pageNumFormat;
      const fr = model.sections.slice(0, k1).find((s) => s.pageNumberAt);
      if (fr) rules.page.pageNumbers.front = fr.pageNumFormat;
      notes.push(`Page numbers ${main.pageNumberAt.replace("-", " ")}; front pages ${rules.page.pageNumbers.front}, chapters ${rules.page.pageNumbers.main}.`);
    } else notes.push("No page numbers found in the sample; the page number settings were left as they were.");
  }

  // body text
  const body = P.filter((p) => p.region === "chapter" && p.trim && !p.heading && !p.caption && !p.inToc && p.tableIndex == null && p.words >= 15 && p.indLeft < 0.4);
  if (body.length >= 3) {
    rules.text.body.font = mode(body.map((p) => p.font)) || rules.text.body.font;
    rules.text.body.size = mode(body.map((p) => p.size)) || rules.text.body.size;
    const sp = mode(body.map((p) => p.spacing));
    if (sp) rules.text.body.spacing = sp;
    const jc = mode(body.map((p) => (p.jc === "both" ? "justify" : p.jc === "start" ? "left" : p.jc)));
    if (["justify", "left", "center", "right"].includes(jc)) rules.text.body.align = jc;
    notes.push(`Body text ${rules.text.body.font} ${rules.text.body.size} pt, ${spacingWord(rules.text.body.spacing)}, ${ALIGN_WORD[rules.text.body.align]} (from ${body.length} paragraphs).`);
  } else notes.push("Too little body text to read the font and spacing; check the Text settings.");

  for (const lvl of [1, 2, 3]) {
    const hs = P.filter((p) => p.region === "chapter" && p.heading?.level === lvl && p.trim);
    if (hs.length < 2) continue;
    const jc = mode(hs.map((p) => (p.jc === "both" ? "justify" : p.jc === "start" ? "left" : p.jc)));
    rules.text.headings[lvl] = { size: mode(hs.map((p) => p.size)), bold: share(hs, (p) => p.allBold) > 0.6, caps: share(hs, (p) => p.allCaps) > 0.6, align: ["left", "center", "right", "justify"].includes(jc) ? jc : "left" };
    const h = rules.text.headings[lvl];
    notes.push(`Level ${lvl} headings: ${h.size} pt${h.bold ? ", bold" : ""}${h.caps ? ", capitals" : ""}, ${ALIGN_WORD[h.align]}.`);
  }
  const tp = P.filter((p) => p.tableIndex != null && p.words > 0);
  if (tp.length >= 4) {
    const sizes = tp.map((p) => p.size).sort((a, b) => a - b);
    rules.text.tables = { size: sizes[Math.floor(sizes.length * 0.1)], sizeMax: sizes[Math.floor(sizes.length * 0.9)] };
  }

  // chapters
  if (st.chapters.length) {
    const c0 = st.chapters[0];
    const lab = c0.numberedOnly ? "1" : /^CHAPTER [A-Z]+$/.test(c0.label) ? "CHAPTER ONE" : /^Chapter [A-Z][a-z]+$/.test(c0.label) ? "Chapter One" : /^CHAPTER \d+$/.test(c0.label) ? "CHAPTER 1" : "Chapter 1";
    rules.terms.chapterLabel = lab;
    const last = st.chapters[st.chapters.length - 1].n;
    rules.chapters.list = st.chapters.map((c) => {
      const keepSubs = c.n === 1 || c.n === 3 || c.n === last; // introduction, methods, discussion: the same in every thesis
      const subs = keepSubs
        ? P.slice(c.start + 1, c.end + 1)
            .filter((p) => p.heading?.level === 2 && !p.isChapterTitle && !p.inToc)
            .map((p) => {
              const t = p.trim.replace(/^\d+(\.\d+)*\.?\s*/, "");
              const old = (start?.chapters?.list || []).find((x) => x.n === c.n)?.subsections?.find((s) => (s.aliases || []).some((a) => normT(a) === normT(t)));
              return { title: titleCase(t).replace(/^./, (x) => x.toUpperCase()), aliases: old ? old.aliases : [t.toLowerCase()], required: true };
            })
        : [];
      return { n: c.n, title: titleCase(c.title || `Chapter ${c.n}`), minWords: null, maxWords: null, subsections: subs };
    });
    rules.chapters.numbering = P.some((p) => p.region === "chapter" && p.heading?.level === 2 && /^\d+\.\d+/.test(p.trim)) ? "decimal" : "none";
    notes.push(`${st.chapters.length} chapters labelled like "${c0.label}". Required sections were read from Chapters 1, 3 and ${last}; Chapters in between have none (their sections depend on the topic).`);
  } else notes.push('No chapter headings were found; the chapter list was left as it was. The sample should have lines such as "CHAPTER ONE".');

  // front pages
  const front = P.filter((p) => p.region === "front" && p.trim && !p.inToc && p.words <= 12 && p.tableIndex == null);
  const order = [];
  for (const p of front) {
    let best = null, bs = 0;
    for (const [key, cat] of Object.entries(SECTION_CATALOG)) {
      for (const a of cat.aliases) {
        const an = normT(a), t = normT(p.trim);
        if ((t === an || t.startsWith(an + " ")) && an.length > bs) (bs = an.length), (best = key);
      }
    }
    if (best && !order.includes(best)) order.push(best);
  }
  if (order.length >= 2) {
    const old = new Map(rules.front.sections.map((s) => [s.key, s]));
    rules.front.sections = [
      old.get("title_page") || { key: "title_page", title: "Title page", aliases: [], required: true },
      ...order.map((k) => old.get(k) || { key: k, title: SECTION_CATALOG[k].title, aliases: SECTION_CATALOG[k].aliases, required: true }),
    ].map((s) => ({ ...s, required: true }));
    if (!order.includes("ai_declaration") && old.get("ai_declaration")) {
      const at = rules.front.sections.findIndex((s) => s.key === "declaration");
      rules.front.sections.splice(at >= 0 ? at + 1 : 1, 0, { ...old.get("ai_declaration"), required: true });
      notes.push("The sample has no AI use declaration; it was kept as required after the declaration. Untick it if you don't want it.");
    }
    notes.push(`Front pages in this order: ${rules.front.sections.map((s) => s.title).join(", ")}.`);
  }

  // captions
  const caps = P.filter((p) => p.caption);
  if (caps.length) {
    const t = caps.filter((p) => p.caption.kind === "table"), f = caps.filter((p) => p.caption.kind === "figure");
    if (t.length) rules.captions.table.label = mode(t.map((p) => p.caption.word));
    if (f.length) rules.captions.figure.label = mode(f.map((p) => p.caption.word));
    rules.captions.numbering = share(caps, (p) => /\d+[.\-]\d+/.test(p.caption.num)) > 0.5 ? "chapter" : "continuous";
    const sep = mode(caps.map((p) => p.caption.sep || "none"));
    rules.captions.separator = sep === ":" || sep === "." ? sep : sep === "none" ? "none" : " -";
    const tblAbove = t.filter((p) => {
      const k = model.blocks.findIndex((b) => b.kind === "p" && b.p === p);
      return model.blocks.slice(k + 1, k + 3).some((b) => b.kind === "tbl");
    }).length;
    if (t.length) rules.captions.table.position = tblAbove >= t.length / 2 ? "above" : "below";
    notes.push(`Captions like "${rules.captions.table.label} ${rules.captions.numbering === "chapter" ? "2.1" : "3"}${rules.captions.separator === "none" ? "" : rules.captions.separator.trim()}", table captions ${rules.captions.table.position} the table.`);
  }

  // references
  if (st.refsStart != null) {
    const entries = P.slice(st.refsStart + 1, st.refsEnd + 1).filter((p) => p.words >= 3);
    const text = P.filter((p) => p.region === "chapter").map((p) => p.text).join("\n");
    const numeric = (text.match(/\[\d{1,3}(?:[,\-–]\s*\d{1,3})*\]/g) || []).length + P.reduce((a, p) => a + p.superDigits.length, 0);
    const ay = (text.match(/\([A-Z][^()]*?(1[89]|20)\d{2}[a-z]?\)/g) || []).length;
    if (numeric > ay) rules.references.style = "Vancouver";
    else rules.references.style = share(entries, (p) => /\((1[89]|20)\d{2}[a-z]?\)\./.test(p.trim)) > 0.6 ? "APA7" : "Harvard";
    rules.text.references.hanging = share(entries, (p) => p.indHanging >= 0.2) > 0.5;
    const sp = mode(entries.map((p) => p.spacing));
    if (sp) rules.text.references.spacing = sp;
    notes.push(`References look like ${rules.references.style === "APA7" ? "APA 7" : rules.references.style} (${entries.length} entries), ${spacingWord(rules.text.references.spacing)}${rules.text.references.hanging ? ", hanging indent" : ""}.`);
  }

  // appendices
  if (st.appendices.length) {
    notes.push(`Appendices found: ${st.appendices.map((a) => a.title.slice(0, 50)).join("; ")}. The required appendices were not changed; check them.`);
  }

  // spelling
  const words = P.filter((p) => p.region === "chapter").map((p) => p.text).join(" ");
  const uk = (words.match(/\b[a-z]{3,}(is(ed|ing|ation))\b|\b(behaviour|colour|favour|labour|centre|paediatric|analyse|analysed)\b/g) || []).length;
  const us = (words.match(/\b[a-z]{3,}(iz(ed|ing|ation))\b|\b(behavior|color|favor|labor|center|pediatric|analyze|analyzed)\b/g) || []).length;
  if (uk + us >= 5) rules.terms.spelling = uk >= us ? "UK" : "US";
  return { rules: normalizeRules(rules), notes };
}
