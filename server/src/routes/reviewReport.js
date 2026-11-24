// Jesse, package 5 (2026-11-24): reporting and certainty.
//  - Reporting checklists chosen by review type (PRISMA 2020, PRISMA-P, PRISMA-ScR, SWiM), with a status, location and
//    note per item, and a hint from what Jesse already holds for the item. CSV export.
//  - Certainty of evidence (GRADE) per saved analysis version: Jesse suggests each domain, the reviewers decide;
//    Summary of Findings table (relative and absolute effects, participants and studies, certainty, footnotes).
//  - Integrity check: things that are easy to miss before submitting (unscreened records, unresolved conflicts,
//    exclusions without reasons, studies without data or risk of bias, saved analyses that no longer match the data,
//    implausible effect sizes, possible duplicate studies, outcomes without a certainty rating).
// Registered from review.js, so the same sign-in, tool lock and permissions apply.
import { pool } from "../db/pool.js";
import { REVIEW_TYPES, CHECKLISTS } from "../lib/review/checklists.js";
import { suggest, certainty, absolute, LEVELS } from "../lib/review/grade.js";
import { suggestLinks } from "../lib/review/harmonise.js";
import { robToolsInUse } from "../lib/review/logic.js";

const TABLES = `
CREATE TABLE IF NOT EXISTS review_reporting (
  review_id   UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  checklist   TEXT NOT NULL,
  item        TEXT NOT NULL,
  status      TEXT NOT NULL DEFAULT 'todo' CHECK (status IN ('todo', 'done', 'na')),
  location    TEXT,
  note        TEXT,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (review_id, checklist, item)
);
CREATE TABLE IF NOT EXISTS review_grade (
  analysis_id UUID PRIMARY KEY REFERENCES review_analyses(id) ON DELETE CASCADE,
  review_id   UUID NOT NULL REFERENCES review_projects(id) ON DELETE CASCADE,
  data        JSONB NOT NULL,
  updated_by  TEXT,
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_review_grade_review ON review_grade (review_id);
`;
const DOMAINS = ["rob", "inconsistency", "indirectness", "imprecision", "pubbias"];
const UPS = ["large", "dose", "confounding"];
const DOMAIN_LABEL = { rob: "Risk of bias", inconsistency: "Inconsistency", indirectness: "Indirectness", imprecision: "Imprecision", pubbias: "Publication bias" };

export function registerReport({ both, me, access, bad, str, cleanSettings, csvCell, fileName, build, analyse, counts, UUID }) {
  let ready = null;
  const ensure = () => (ready ||= pool.query(TABLES).catch((e) => ((ready = null), Promise.reject(e))));
  const settingsOf = (p) => cleanSettings(p.settings || {}, p.settings || {});
  const typeOf = (st) => (REVIEW_TYPES[st.reviewType] ? st.reviewType : "intervention");

  // ---------------- what Jesse already holds (for checklist hints and the integrity check)
  async function facts(p) {
    const st = settingsOf(p);
    const q = (sql, a = [p.id]) => pool.query(sql, a).then((r) => r.rows);
    const flow = await counts(p);
    const [sources, analyses, grades, links] = await Promise.all([
      q("SELECT name, count FROM review_sources WHERE review_id = $1 ORDER BY created_at"),
      q("SELECT id, outcome_key, time_window, name, settings, result, created_at FROM review_analyses WHERE review_id = $1 ORDER BY created_at"),
      q("SELECT analysis_id, data FROM review_grade WHERE review_id = $1"),
      q("SELECT id, title, abstract, keywords, authors, year, study_of FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'include' ORDER BY id"),
    ]);
    const { studies, pending, result } = await build(p);
    const robDone = studies.filter((s) => s.rob).length;
    return { st, flow, sources, analyses, grades, links, studies, pending, result, robDone };
  }
  function hintFor(auto, f) {
    const n = (x, w) => `${x} ${x === 1 ? w : w === "study" ? "studies" : w + "s"}`;
    const an = f.analyses;
    switch (auto) {
      case "sources":
        return f.sources.length ? { ok: true, text: `${n(f.sources.length, "source")} imported (${f.sources.map((s) => s.name).join(", ")}). Add the date each was last searched.` } : { ok: false, text: "No sources imported yet." };
      case "screened":
        return f.flow.screened ? { ok: true, text: `${f.flow.screened} records screened by ${f.st.reviewersPerRecord === 2 ? "two independent reviewers" : "one reviewer"}${f.st.blind ? " (blinded)" : ""}; ${f.flow.included} studies included. The Write-up tab drafts this text.` } : { ok: false, text: "No records screened yet." };
      case "planSelection":
        return { ok: true, text: `Planned: ${f.st.reviewersPerRecord === 2 ? "two reviewers screen each record independently; disagreements resolved by a lead" : "one reviewer screens each record"}.` };
      case "extracted":
        return f.studies.length ? { ok: true, text: `Data available for ${n(f.studies.length, "study")}${f.pending ? `; ${f.pending} still waiting for extraction` : ""} (${f.st.extractionMode === "double" ? "double extraction with a final version" : "single extraction"}).` } : { ok: false, text: "No data extracted yet." };
      case "dictionary":
        return f.result.groups?.length ? { ok: true, text: `${n(f.result.groups.length, "outcome and time window")} harmonised.` } : { ok: false, text: "No outcomes harmonised yet (Harmonise tab)." };
      case "harmonised":
        return f.result.groups?.length ? { ok: true, text: `Harmonisation log available (${f.result.log?.length || 0} steps). Export it from the Harmonise tab.` } : { ok: false, text: "Nothing harmonised yet." };
      case "rob":
        return f.robDone ? { ok: f.robDone === f.studies.length, text: `Overall risk of bias recorded for ${f.robDone} of ${n(f.studies.length, "study")} using ${robToolsInUse(f.st).map((t) => t.name).join(" / ")}.` } : { ok: false, text: "No risk-of-bias judgements yet." };
      case "analysed":
        return an.length ? { ok: true, text: `${n(an.length, "saved analysis version")}: ${[...new Set(an.map((a) => a.result?.outcome?.name))].join(", ")}.` } : { ok: false, text: "No saved analysis versions yet." };
      case "explored": {
        const x = an.filter((a) => a.settings?.subgroup || a.settings?.moderator);
        return x.length ? { ok: true, text: `${n(x.length, "version")} with subgroups or meta-regression.` } : { ok: false, text: "No subgroup analysis or meta-regression saved (say so if none was planned)." };
      }
      case "sensitivity": {
        const x = an.filter((a) => { const e = a.settings?.exclude || {}; return e.highRob || e.fromMedian || e.crosswalked || e.studies?.length || a.settings?.loo; });
        return x.length ? { ok: true, text: `${n(x.length, "version")} with sensitivity analyses (leave-one-out or exclusions).` } : { ok: false, text: "No sensitivity analysis saved yet." };
      }
      case "pubbias": {
        const x = an.filter((a) => a.result?.egger);
        return x.length ? { ok: true, text: `Funnel plot and Egger's test available for ${n(x.length, "version")}${x.some((a) => (a.result?.pooled?.k || 0) < 10) ? " (some with fewer than 10 studies: say the test has low power)" : ""}.` } : { ok: false, text: "No funnel plot / Egger's test saved yet." };
      }
      case "grade":
        return f.grades.length ? { ok: true, text: `Certainty rated for ${n(f.grades.length, "outcome")} (Certainty tab).` } : { ok: false, text: "No certainty ratings yet (Certainty tab)." };
      case "ftExcluded": {
        const r = f.flow.ftExcludedByReason || {};
        const total = Object.values(r).reduce((a, b) => a + b, 0);
        return total ? { ok: !r["Reason not recorded"], text: `${total} full texts excluded: ${Object.entries(r).map(([k, v]) => `${k} (${v})`).join("; ")}. Export the list from Records.` } : { ok: false, text: "No full-text exclusions recorded." };
      }
      default:
        return null;
    }
  }

  // ---------------- reporting checklists
  both("get", "/projects/:id/report", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    const f = await facts(p);
    const type = typeOf(f.st);
    const saved = (await pool.query("SELECT checklist, item, status, location, note, updated_by, updated_at FROM review_reporting WHERE review_id = $1", [p.id])).rows;
    const lists = REVIEW_TYPES[type].checklists.map((key) => {
      const c = CHECKLISTS[key];
      return {
        key,
        name: c.name,
        cite: c.cite,
        url: c.url,
        items: c.items.map((it) => {
          const s = saved.find((x) => x.checklist === key && x.item === it.id);
          return { ...it, hint: it.auto ? hintFor(it.auto, f) : null, status: s?.status || "todo", location: s?.location || "", note: s?.note || "", updatedBy: s?.updated_by || null, updatedAt: s?.updated_at || null };
        }),
      };
    });
    res.json({ type, types: Object.fromEntries(Object.entries(REVIEW_TYPES).map(([k, v]) => [k, { label: v.label, certainty: v.certainty, also: v.also || [] }])), also: REVIEW_TYPES[type].also || [], checklists: lists });
  });
  both("post", "/projects/:id/report/item", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    const key = str(req.body?.checklist, 20);
    const item = str(req.body?.item, 10);
    if (!CHECKLISTS[key]?.items.some((x) => x.id === item)) throw bad(400, "Unknown checklist item.");
    const status = ["todo", "done", "na"].includes(req.body?.status) ? req.body.status : "todo";
    await pool.query(
      `INSERT INTO review_reporting (review_id, checklist, item, status, location, note, updated_by) VALUES ($1,$2,$3,$4,$5,$6,$7)
       ON CONFLICT (review_id, checklist, item) DO UPDATE SET status = $4, location = $5, note = $6, updated_by = $7, updated_at = now()`,
      [p.id, key, item, status, str(req.body?.location, 200) || null, str(req.body?.note, 1000) || null, who.name]
    );
    res.json({ ok: true });
  });
  both("get", "/projects/:id/report/export", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    const key = str(req.query.checklist, 20);
    const c = CHECKLISTS[key];
    if (!c) throw bad(404, "Unknown checklist.");
    const saved = (await pool.query("SELECT item, status, location, note FROM review_reporting WHERE review_id = $1 AND checklist = $2", [p.id, key])).rows;
    const lab = { todo: "Not yet", done: "Reported", na: "Not applicable" };
    const lines = [["Section", "Item", "Checklist item (paraphrased; see the official checklist)", "Status", "Location where reported", "Note"]];
    for (const it of c.items) {
      const s = saved.find((x) => x.item === it.id);
      lines.push([it.section, it.id, it.text, lab[s?.status || "todo"], s?.location || "", s?.note || ""]);
    }
    lines.push([], ["Official checklist", c.url], ["Cite", c.cite]);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - ${c.name} checklist.csv"`);
    res.send("﻿" + lines.map((l) => l.map(csvCell).join(",")).join("\r\n"));
  });

  // ---------------- certainty (GRADE) and Summary of Findings
  const outGrade = (a, g) => {
    const r = a.result;
    const sg = suggest(r);
    const d = g?.data || null;
    const start = d?.start ?? sg.start;
    const domains = Object.fromEntries(DOMAINS.map((k) => [k, { down: d?.domains?.[k]?.down ?? sg.domains[k].down, note: d?.domains?.[k]?.note ?? "", suggested: sg.domains[k] }]));
    const up = Object.fromEntries(UPS.map((k) => [k, d?.up?.[k] ?? sg.up[k]]));
    return {
      analysis: { id: a.id, name: a.name, outcome: r.outcome, k: r.pooled?.k, studies: sg.studies, savedAt: a.created_at },
      pooled: r.pooled ? { est: r.pooled.est, lo: r.pooled.lo, hi: r.pooled.hi, I2: r.pooled.I2, p: r.pooled.p } : null,
      participants: sg.participants,
      events: sg.events,
      absolute: absolute(r),
      suggested: { start: sg.start, startWhy: sg.startWhy, up: sg.up, upWhy: sg.upWhy },
      saved: !!d,
      outcomeLabel: d?.outcomeLabel || r.outcome?.name || a.name,
      importance: d?.importance || "critical",
      start,
      domains,
      up,
      comments: d?.comments || "",
      certainty: certainty(start, DOMAINS.map((k) => domains[k].down), UPS.map((k) => up[k])),
      updatedBy: g?.updated_by || null,
      updatedAt: g?.updated_at || null,
    };
  };
  both("get", "/projects/:id/certainty", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    const an = (await pool.query("SELECT id, name, result, created_at FROM review_analyses WHERE review_id = $1 ORDER BY created_at", [p.id])).rows;
    const gs = (await pool.query("SELECT analysis_id, data, updated_by, updated_at FROM review_grade WHERE review_id = $1", [p.id])).rows;
    res.json({
      type: typeOf(settingsOf(p)),
      levels: LEVELS,
      versions: an.map((a, i) => ({ id: a.id, number: i + 1, name: a.name, outcome: a.result?.outcome?.name, window: a.result?.outcome?.window, k: a.result?.pooled?.k, rated: gs.some((g) => g.analysis_id === a.id) })),
      rated: gs.map((g) => an.find((a) => a.id === g.analysis_id)).filter(Boolean).map((a) => outGrade(a, gs.find((g) => g.analysis_id === a.id))),
    });
  });
  both("get", "/projects/:id/certainty/:aid", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    if (!UUID.test(req.params.aid)) throw bad(404, "Not found.");
    const a = (await pool.query("SELECT id, name, result, created_at FROM review_analyses WHERE id = $1 AND review_id = $2", [req.params.aid, p.id])).rows[0];
    if (!a) throw bad(404, "That analysis version no longer exists.");
    const g = (await pool.query("SELECT data, updated_by, updated_at FROM review_grade WHERE analysis_id = $1", [a.id])).rows[0];
    res.json(outGrade(a, g));
  });
  both("put", "/projects/:id/certainty/:aid", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    if (!UUID.test(req.params.aid)) throw bad(404, "Not found.");
    const a = (await pool.query("SELECT id FROM review_analyses WHERE id = $1 AND review_id = $2", [req.params.aid, p.id])).rows[0];
    if (!a) throw bad(404, "That analysis version no longer exists.");
    const b = req.body || {};
    const lvl = (x, max) => Math.max(0, Math.min(max, Math.round(Number(x) || 0)));
    const data = {
      outcomeLabel: str(b.outcomeLabel, 160) || null,
      importance: ["critical", "important", "limited"].includes(b.importance) ? b.importance : "critical",
      start: Number(b.start) === 2 ? 2 : 4,
      domains: Object.fromEntries(DOMAINS.map((k) => [k, { down: lvl(b.domains?.[k]?.down, 2), note: str(b.domains?.[k]?.note, 600) || "" }])),
      up: Object.fromEntries(UPS.map((k) => [k, lvl(b.up?.[k], k === "large" ? 2 : 1)])),
      comments: str(b.comments, 1500) || "",
    };
    for (const k of DOMAINS) if (data.domains[k].down && !data.domains[k].note) throw bad(400, `Give a reason for rating down for ${DOMAIN_LABEL[k].toLowerCase()} (it becomes a footnote in the Summary of Findings table).`);
    if (data.start === 4 && UPS.some((k) => data.up[k])) throw bad(400, "Rating up is only for evidence from non-randomised studies (starting at low certainty).");
    await pool.query(
      `INSERT INTO review_grade (analysis_id, review_id, data, updated_by) VALUES ($1,$2,$3,$4)
       ON CONFLICT (analysis_id) DO UPDATE SET data = $3, updated_by = $4, updated_at = now()`,
      [a.id, p.id, data, who.name]
    );
    res.json({ ok: true });
  });
  both("delete", "/projects/:id/certainty/:aid", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    if (!UUID.test(req.params.aid)) throw bad(404, "Not found.");
    await pool.query("DELETE FROM review_grade WHERE analysis_id = $1 AND review_id = $2", [req.params.aid, p.id]);
    res.json({ ok: true });
  });

  // ---------------- integrity check
  both("get", "/projects/:id/integrity", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    await ensure();
    const f = await facts(p);
    const st = f.st;
    const type = typeOf(st);
    const need = st.reviewersPerRecord || 2;
    const q = (sql, a = [p.id]) => pool.query(sql, a).then((r) => r.rows[0]);
    const out = [];
    const add = (level, area, text, where) => out.push({ level, area, text, where: where || null });
    const [ta, ft, noReason] = await Promise.all([
      q(`SELECT count(*) FILTER (WHERE r.ta_decision IS NULL AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = 'ta') < $2)::int AS open,
                count(*) FILTER (WHERE r.ta_decision IS NULL AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = 'ta') >= $2)::int AS conflicts
           FROM review_records r WHERE r.review_id = $1 AND r.duplicate_of IS NULL`, [p.id, need]),
      q(`SELECT count(*) FILTER (WHERE r.ft_decision IS NULL AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = 'ft') < $2)::int AS open,
                count(*) FILTER (WHERE r.ft_decision IS NULL AND (SELECT count(*) FROM review_votes v WHERE v.record_id = r.id AND v.stage = 'ft') >= $2)::int AS conflicts
           FROM review_records r WHERE r.review_id = $1 AND r.duplicate_of IS NULL AND r.ta_decision = 'include'`, [p.id, need]),
      q("SELECT count(*)::int AS n FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND ft_decision = 'exclude' AND (ft_reason IS NULL OR ft_reason = '')"),
    ]);
    // searching and screening
    if (!f.sources.length) add("fail", "Search", "No search results imported.", "Import");
    else add("pass", "Search", `${f.sources.length} source${f.sources.length > 1 ? "s" : ""} imported; ${f.flow.duplicatesRemoved || 0} duplicate${f.flow.duplicatesRemoved === 1 ? "" : "s"} removed.`);
    if (ta.open) add("warn", "Screening", `${ta.open} record${ta.open > 1 ? "s" : ""} not yet screened on title and abstract.`, "Title & abstract");
    if (ta.conflicts) add("warn", "Screening", `${ta.conflicts} title/abstract conflict${ta.conflicts > 1 ? "s" : ""} not resolved.`, "Conflicts");
    if (ft.open) add("warn", "Screening", `${ft.open} record${ft.open > 1 ? "s" : ""} waiting for full-text screening.`, "Full text");
    if (ft.conflicts) add("warn", "Screening", `${ft.conflicts} full-text conflict${ft.conflicts > 1 ? "s" : ""} not resolved.`, "Conflicts");
    if (noReason.n) add("warn", "Screening", `${noReason.n} full-text exclusion${noReason.n > 1 ? "s have" : " has"} no reason (PRISMA item 16b).`, "Records");
    if (f.flow.screened && !ta.open && !ta.conflicts && !ft.open && !ft.conflicts && !noReason.n) add("pass", "Screening", `Screening complete: ${f.flow.included} stud${f.flow.included === 1 ? "y" : "ies"} included${f.flow.includedReports > f.flow.included ? ` (${f.flow.includedReports} reports)` : ""}.`);
    if (need === 1 && f.flow.screened) add("info", "Screening", "Each record was screened by one reviewer. Say so in the methods; reviewers and editors may ask for a second reviewer on a sample.", "Settings");
    // possible duplicate studies among included reports
    const unlinked = f.links.filter((r) => !r.study_of);
    const sugg = suggestLinks(unlinked);
    if (sugg.length) add("warn", "Studies", `${sugg.length} pair${sugg.length > 1 ? "s" : ""} of included reports may describe the same study (shared registration number or similar title and authors). Link them so the study is counted once.`, "Harmonise › Studies and reports");
    // extraction and risk of bias
    if (f.flow.included) {
      if (f.pending) add("warn", "Extraction", `${f.pending} included stud${f.pending === 1 ? "y has" : "ies have"} no finished${st.extractionMode === "double" ? " final" : ""} extraction.`, "Extraction");
      else add("pass", "Extraction", `Data extracted for all ${f.studies.length} included studies.`);
      const noRob = f.studies.filter((s) => !s.rob).length;
      if (!["scoping", "realist"].includes(type)) {
        if (noRob) add("warn", "Risk of bias", `${noRob} stud${noRob === 1 ? "y has" : "ies have"} no overall risk-of-bias judgement.`, "Risk of bias");
        else if (f.studies.length) add("pass", "Risk of bias", `Overall risk of bias recorded for every study (${robToolsInUse(st).map((t) => t.name).join(" / ")}).`);
      }
      const noOutcome = f.studies.filter((s) => !s.rows.length).length;
      if (noOutcome && !["scoping", "realist", "qualitative"].includes(type)) add("info", "Extraction", `${noOutcome} stud${noOutcome === 1 ? "y has" : "ies have"} no outcome data entered.`, "Extraction");
    }
    // implausible effect sizes (common extraction errors: SE entered as SD, wrong units, events and totals swapped)
    const odd = [];
    for (const g of f.result.groups || [])
      for (const x of g.rows || []) {
        if (!x.used || !Number.isFinite(x.es)) continue;
        const isRatio = g.kind === "dichotomous" ? g.measure !== "RD" : g.kind === "effect" && /OR|RR|HR|IRR/.test(g.measure);
        const smd = g.measure === "SMD";
        if ((isRatio && Math.abs(x.es) > Math.log(20)) || (smd && Math.abs(x.es) > 2.5)) odd.push(`${x.label} (${g.name}: ${isRatio ? `ratio ${Math.exp(x.es).toFixed(1)}` : `SMD ${x.es.toFixed(2)}`})`);
      }
    if (odd.length) add("warn", "Data", `Unusually large effect${odd.length > 1 ? "s" : ""}: ${odd.slice(0, 8).join("; ")}${odd.length > 8 ? ` and ${odd.length - 8} more` : ""}. Check for SE entered as SD, wrong units or swapped groups.`, "Harmonise");
    else if ((f.result.groups || []).length) add("pass", "Data", "No implausibly large effect sizes in the harmonised data.");
    const red = (f.result.groups || []).filter((g) => g.poolability?.level === "red");
    if (red.length) add("info", "Data", `${red.length} outcome${red.length > 1 ? "s are" : " is"} rated red for poolability (${red.map((g) => g.name).join(", ")}). Report these narratively (SWiM) rather than pooling.`, "Harmonise");
    // saved analyses that no longer match the data
    let changed = [];
    for (const a of f.analyses.slice(-30)) {
      try {
        const now = await analyse(p, a.outcome_key, a.time_window, a.settings);
        const was = a.result?.pooled;
        if (!now.pooled || !was || now.pooled.k !== was.k || Math.abs(now.pooled.est - was.est) > 1e-6 || Math.abs((now.pooled.se || 0) - (was.se || 0)) > 1e-6) changed.push(a.name);
      } catch {
        changed.push(a.name);
      }
    }
    if (changed.length) add("warn", "Analysis", `${changed.length} saved version${changed.length > 1 ? "s" : ""} no longer match${changed.length > 1 ? "" : "es"} the current data (${changed.slice(0, 6).join(", ")}${changed.length > 6 ? "…" : ""}). Save a new version and update the manuscript.`, "Analysis › Versions");
    else if (f.analyses.length) add("pass", "Analysis", f.analyses.length === 1 ? "The saved analysis version still matches the data." : `All ${f.analyses.length} saved analysis versions still match the data.`);
    const median = f.analyses.filter((a) => { const s = a.result?.studies || []; return s.length >= 3 && s.filter((x) => x.fromMedian).length / s.length > 0.5; });
    if (median.length) add("info", "Analysis", `Over half the studies in ${median.map((a) => a.name).join(", ")} had means and SDs estimated from medians; run a sensitivity analysis without them.`, "Analysis");
    // certainty
    if (REVIEW_TYPES[type].certainty !== "none" && REVIEW_TYPES[type].certainty !== "planned") {
      const outcomes = new Map();
      for (const a of f.analyses) outcomes.set(`${a.outcome_key}|${a.time_window}`, { name: a.result?.outcome?.name, rated: (outcomes.get(`${a.outcome_key}|${a.time_window}`)?.rated) || f.grades.some((g) => g.analysis_id === a.id) });
      const unrated = [...outcomes.values()].filter((o) => !o.rated);
      if (unrated.length) add("warn", "Certainty", `No certainty rating for ${unrated.map((o) => o.name).join(", ")}.`, "Certainty");
      else if (outcomes.size) add("pass", "Certainty", `Certainty rated for every analysed outcome (${outcomes.size}).`);
    }
    // reporting checklist
    const lists = REVIEW_TYPES[type].checklists;
    if (lists.length) {
      const saved = (await pool.query("SELECT checklist, status FROM review_reporting WHERE review_id = $1 AND checklist = ANY($2)", [p.id, lists])).rows;
      for (const key of lists) {
        const total = CHECKLISTS[key].items.length;
        const done = saved.filter((s) => s.checklist === key && s.status !== "todo").length;
        add(done === total ? "pass" : "info", "Reporting", `${CHECKLISTS[key].name}: ${done} of ${total} items marked reported or not applicable.`, "Report › checklist");
      }
    } else add("info", "Reporting", `Jesse doesn't hold a checklist for this review type yet. Use ${(REVIEW_TYPES[type].also || []).map((x) => x[0]).join(" or ") || "the relevant EQUATOR guideline"}.`);
    const order = { fail: 0, warn: 1, info: 2, pass: 3 };
    out.sort((a, b) => order[a.level] - order[b.level]);
    res.json({ checkedAt: new Date().toISOString(), type, items: out, summary: { fail: out.filter((x) => x.level === "fail").length, warn: out.filter((x) => x.level === "warn").length, pass: out.filter((x) => x.level === "pass").length } });
  });
}
