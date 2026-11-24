// Jesse, package 3 (2026-11-24): data harmonisation (GBD-style) before meta-analysis.
//  - Studies and reports: several reports of one study are linked to its main report, so the study is counted,
//    extracted and analysed once (PRISMA 2020: studies vs reports). Jesse suggests links (same trial registration
//    number; same first author with similar titles); a lead confirms.
//  - Harmonised data: each study's extracted outcome data is converted to the review's reference (units, definitions,
//    summary statistics, time windows) with every step logged; per outcome and window, a poolability check and the
//    recommended analysis. The outcome dictionary and time windows are saved in the review's settings (harmonise).
//  - Exports: the analysis-ready dataset and the harmonisation log (CSV).
// Registered from review.js, so the same sign-in, tool lock and permissions apply.
import { pool } from "../db/pool.js";
import { robToolFor, robWorst } from "../lib/review/logic.js";
import { harmonise, suggestLinks, registrations, FORMATS, UNIT_GROUPS, DEFAULT_WINDOWS, CITE } from "../lib/review/harmonise.js";

export function registerPackage3({ both, me, access, needLead, bad, str, cleanSettings, csvCell, fileName, settled }) {
  const settingsOf = (p) => cleanSettings(p.settings || {}, p.settings || {});
  // A study's overall risk of bias: its whole-study judgement, or the most severe of its per-outcome judgements.
  const studyRob = (st, x) => x.rob?.overall || robWorst(robToolFor(st, x.data?.design).levels, Object.values(x.rob?.byOutcome || {}).map((v) => v?.overall)) || "";

  // ---------------- studies and reports
  both("get", "/projects/:id/links", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const recs = (await pool.query("SELECT id, title, abstract, keywords, authors, year, journal, study_of FROM review_records WHERE review_id = $1 AND duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'include' ORDER BY id", [p.id])).rows;
    const linked = new Set(recs.filter((r) => r.study_of).map((r) => String(r.id)));
    const suggestions = suggestLinks(recs.filter((r) => !linked.has(String(r.id)))).filter((x) => !recs.find((r) => String(r.id) === String(x.b))?.study_of);
    res.json({
      records: recs.map((r) => ({ id: Number(r.id), title: r.title, authors: r.authors, year: r.year, journal: r.journal, studyOf: r.study_of ? Number(r.study_of) : null, registrations: registrations([r.title, r.abstract, r.keywords].join(" ")) })),
      suggestions: suggestions.map((x) => ({ ...x, a: Number(x.a), b: Number(x.b) })),
    });
  });
  // Link a report to the main report of its study (studyOf), or unlink it (studyOf null).
  both("post", "/projects/:id/records/:rid/link", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    needLead(role);
    const rid = Number(req.params.rid) || 0;
    const inc = async (id) => (await pool.query("SELECT * FROM review_records WHERE id = $1 AND review_id = $2 AND duplicate_of IS NULL AND ta_decision = 'include' AND ft_decision = 'include'", [id, p.id])).rows[0];
    const r = await inc(rid);
    if (!r) throw bad(404, "Only included records can be linked.");
    const to = req.body?.studyOf == null ? null : Number(req.body.studyOf);
    if (to === null) {
      await pool.query("UPDATE review_records SET study_of = NULL WHERE id = $1", [rid]);
      return res.json({ ok: true });
    }
    if (to === rid) throw bad(400, "A report can't be linked to itself.");
    const main = await inc(to);
    if (!main) throw bad(400, `Record ${to} isn't an included record.`);
    if (main.study_of) throw bad(400, `Record ${to} is itself linked to record ${main.study_of}; link to that one instead.`);
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      await c.query("UPDATE review_records SET study_of = $2 WHERE study_of = $1 AND review_id = $3", [rid, to, p.id]); // its own linked reports follow it
      await c.query("UPDATE review_records SET study_of = $2 WHERE id = $1", [rid, to]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
    const had = (await pool.query("SELECT count(*)::int AS n FROM review_extractions WHERE record_id = $1", [rid])).rows[0].n;
    res.json({ ok: true, note: had ? `Record ${rid} already had ${had} extraction${had > 1 ? "s" : ""}; they are kept but no longer used. Copy anything needed into record ${to}'s extraction.` : null });
  });

  // ---------------- harmonised data
  async function build(p) {
    const st = settingsOf(p);
    const { rows } = await settled(p);
    const studies = rows
      .filter((x) => x.x)
      .map(({ r, x }) => ({
        id: Number(r.id),
        label: x.data?.study_id || `${String(r.authors || "").split(/[;,]/)[0] || "Record " + r.id}${r.year ? " " + r.year : ""}`,
        design: x.data?.design || "",
        rob: studyRob(st, x),
        // risk of bias per outcome (when judged per outcome); outcomes without their own judgement use the study's
        robByOutcome: x.rob?.byOutcome ? Object.fromEntries(Object.entries(x.rob.byOutcome).filter(([, v]) => v?.overall).map(([k, v]) => [k.trim().toLowerCase().replace(/\s+/g, " "), v.overall])) : null,
        rows: x.outcomes || [],
        covars: { ...(x.data || {}), year: r.year || null, rob: studyRob(st, x) }, // package 4: for subgroups and meta-regression
      }));
    const pending = rows.filter((x) => !x.x).length;
    return { st, studies, pending, result: harmonise(studies, st.harmonise) };
  }
  both("get", "/projects/:id/harmonise", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const { st, studies, pending, result } = await build(p);
    // every outcome name used in extraction, with how many studies use it (for building the dictionary)
    const names = new Map();
    for (const s0 of studies) for (const o of s0.rows) {
      const k = o.outcome.trim();
      const e = names.get(k.toLowerCase()) || { name: k, studies: new Set(), measures: new Set() };
      e.studies.add(s0.id);
      e.measures.add(o.measure);
      names.set(k.toLowerCase(), e);
    }
    res.json({
      dict: st.harmonise,
      studies: studies.length,
      pending,
      names: [...names.values()].map((e) => ({ name: e.name, studies: e.studies.size, measures: [...e.measures] })).sort((a, b) => b.studies - a.studies),
      ...result,
      formats: FORMATS,
      unitGroups: Object.fromEntries(Object.entries(UNIT_GROUPS).map(([k, g]) => [k, { label: g.label, base: g.base, units: [...new Set(Object.values(g.units).map((u) => u[0]))] }])),
      defaultWindows: DEFAULT_WINDOWS,
      citations: CITE,
    });
  });
  both("get", "/projects/:id/harmonise-export", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const { result } = await build(p);
    const part = req.query.part === "log" ? "log" : "data";
    let head;
    let lines;
    if (part === "data") {
      head = ["outcome", "time_window", "measure", "poolability", "study", "record", "design", "risk_of_bias", "time_point", "definition", "used", "effect", "se", "proportion", "n", "intervention_n", "intervention_mean", "intervention_sd", "control_n", "control_mean", "control_sd", "flags", "problem"];
      lines = result.groups.flatMap((g) =>
        g.rows.map((x) => [g.name, g.window, g.measure, g.poolability.level, x.label, x.study, x.design, x.rob, x.timepoint, x.definitionLabel, x.used ? "yes" : "no", x.es, x.se, x.p, x.n, x.arms?.[0]?.n, x.arms?.[0]?.mean, x.arms?.[0]?.sd, x.arms?.[1]?.n, x.arms?.[1]?.mean, x.arms?.[1]?.sd, (x.flags || []).join("; "), x.error || ""])
      );
    } else {
      head = ["study", "outcome", "time_window", "step", "detail", "citation"];
      lines = result.log.map((l) => [l.study, l.outcome, l.window, l.step, l.detail, l.citation]);
    }
    const round = (v) => (typeof v === "number" ? Math.round(v * 1e6) / 1e6 : v);
    const csv = [head.map(csvCell).join(","), ...lines.map((l) => l.map((v) => csvCell(round(v))).join(","))].join("\r\n");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${fileName(p.title)} - ${part === "log" ? "harmonisation log" : "analysis-ready data"}.csv"`);
    res.send("﻿" + csv);
  });
  return { build }; // used by package 4 (analysis)
}
