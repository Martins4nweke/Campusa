// Jesse, package 4 (2026-11-24): meta-analysis of the harmonised data.
//  - Runs on one outcome and time window from the Harmonise tab: fixed or random effects (REML, DerSimonian-Laird,
//    Paule-Mandel), Hartung-Knapp, prediction interval, heterogeneity; subgroups (by any extraction field, design,
//    risk of bias or definition); meta-regression on a numeric field (e.g. year, sample size, intervention length);
//    leave-one-out, cumulative (by year), Egger's test; sensitivity presets (leave out high risk of bias, means and
//    SDs estimated from medians, crosswalked results, chosen studies).
//  - Saved versions keep the settings and the full result as they were, so a manuscript can cite "analysis v3".
// Registered from review.js, so the same sign-in, tool lock and permissions apply.
import { pool as db } from "../db/pool.js";
import { pool, subgroups, metaReg, leaveOneOut, cumulative, egger, pchisqUpper } from "../lib/review/meta.js";
import { poolML, metaRegML, eggerML } from "../lib/review/multilevel.js";
import { pairedEffect } from "../lib/review/harmonise.js";
import { buildR, JESSE_VERSION } from "../lib/review/rexport.js";

// How each measure is shown: pooled on the analysis scale, then transformed back for reading.
export function scaleOf(g) {
  if (g.kind === "proportion") return "logit";
  if (g.kind === "correlation") return "fisher";
  if (g.kind === "rate") return "log";
  if (g.kind === "dichotomous") return g.measure === "RD" ? "identity" : "log";
  if (g.kind === "effect") return /OR|RR|HR|IRR/.test(g.measure) ? "log" : "identity";
  return "identity";
}

// Subgroups when studies contribute several comparisons: a three-level model within each subgroup; test of
// subgroup differences on the subgroup estimates (as meta.js subgroups()).
function subgroupsML(y, v, labels, cl, opts) {
  const groups = new Map();
  labels.forEach((g, i) => {
    const key = g == null || g === "" ? "Not recorded" : String(g);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(i);
  });
  const res = [...groups.entries()].map(([label, idx]) => {
    const yy = idx.map((i) => y[i]);
    const vv = idx.map((i) => v[i]);
    const cc = idx.map((i) => cl[i]);
    const r = new Set(cc).size < cc.length ? poolML(yy, vv, cc, opts) : pool(yy, vv, opts);
    return { label, idx, ...r };
  });
  const ok = res.filter((g) => g.k >= 1 && Number.isFinite(g.est) && g.se > 0);
  const w = ok.map((g) => 1 / g.se ** 2);
  const mu = ok.reduce((a, g, i) => a + w[i] * g.est, 0) / w.reduce((a, b) => a + b, 0);
  const Q = ok.reduce((a, g, i) => a + w[i] * (g.est - mu) ** 2, 0);
  const df = ok.length - 1;
  return { groups: res, test: df > 0 ? { Q, df, p: pchisqUpper(Q, df) } : null };
}
export function registerPackage4({ both, me, access, bad, str, cleanSettings, build, UUID }) {
  function cleanAnalysis(b = {}) {
    const ex = b.exclude || {};
    return {
      method: ["REML", "DL", "PM", "FE"].includes(b.method) ? b.method : "REML",
      hk: b.hk === undefined ? true : !!b.hk,
      subgroup: str(b.subgroup, 60) || "",
      moderator: str(b.moderator, 60) || "",
      loo: b.loo === undefined ? true : !!b.loo,
      cumulative: !!b.cumulative,
      // several comparisons from one study: three-level model (default), or treat them as independent (e.g. subgroups of
      // different participants), which pools every comparison as if it were a separate study
      independent: !!b.independent,
      // sensitivity: the within-participant correlation assumed for crossover results that didn't report one
      assumedR: [0.3, 0.5, 0.7].includes(Number(b.assumedR)) ? Number(b.assumedR) : 0.5,
      exclude: { highRob: !!ex.highRob, fromMedian: !!ex.fromMedian, crosswalked: !!ex.crosswalked, studies: (Array.isArray(ex.studies) ? ex.studies : []).map(Number).filter(Number.isFinite).slice(0, 500) },
    };
  }
  async function analyse(p, outcome, window, settings) {
    const { st, studies, result } = await build(p);
    const g = result.groups.find((x) => x.key === outcome && x.window === window);
    if (!g) throw bad(404, "That outcome and time window has no harmonised data. Check the Harmonise tab.");
    const cov = new Map(studies.map((s) => [s.id, s.covars || {}]));
    const s = cleanAnalysis(settings);
    let rows = g.rows.filter((x) => x.used && !x.error && Number.isFinite(x.es) && Number.isFinite(x.se) && x.se > 0);
    if (s.assumedR !== 0.5)
      rows = rows.map((x) => {
        if (!x.pairing?.assumed || !x.arms) return x;
        const r = pairedEffect(x.arms[0], x.arms[1], g.measure, s.assumedR);
        return r.error ? x : { ...x, es: r.es, se: r.se };
      });
    const excluded = [];
    const keep = rows.filter((x) => {
      const why = s.exclude.studies.includes(x.study) ? "left out by choice" : s.exclude.highRob && /high|serious|critical|poor|exclude/i.test(x.rob || "") ? "high risk of bias" : s.exclude.fromMedian && x.fromMedian ? "mean and SD estimated from median" : s.exclude.crosswalked && x.crosswalked ? "adjusted by crosswalk" : null;
      if (why) excluded.push({ study: x.study, label: x.label, why });
      return !why;
    });
    const unusable = g.rows.filter((x) => x.used && (x.error || !Number.isFinite(x.es))).map((x) => ({ study: x.study, label: x.label, why: x.error || "no usable data" }));
    const out = { outcome: { key: g.key, name: g.name, kind: g.kind, measure: g.measure, unit: g.unit, window: g.window, scale: scaleOf(g) }, settings: s, excluded, unusable, poolability: g.poolability };
    const y = keep.map((x) => x.es);
    const v = keep.map((x) => x.se ** 2);
    out.studies = keep.map((x, i) => ({ study: x.study, label: x.label, es: x.es, se: x.se, year: cov.get(x.study)?.year ?? null, rob: x.rob || "", design: x.design || "", n: x.n ?? (x.arms ? (x.pairing ? Math.max(x.arms[0].n, x.arms[1].n) : x.arms[0].n + x.arms[1].n) : null), arms: x.arms || null, events: x.events || null, fromMedian: !!x.fromMedian, crosswalked: !!x.crosswalked, paired: !!x.pairing, assumedR: x.pairing?.assumed ? s.assumedR : null }));
    if (!keep.length) return { ...out, error: "No study is left to analyse." };
    const opts = { method: s.method, hk: s.hk };
    // several comparisons from one study -> three-level model (comparisons nested in studies)
    const cl = keep.map((x) => x.study);
    const ml = new Set(cl).size < cl.length && s.method !== "FE" && !s.independent;
    out.multilevel = ml ? { studies: new Set(cl).size, comparisons: cl.length } : null;
    out.nesting = new Set(cl).size < cl.length ? (ml ? "three-level" : "independent") : null;
    const poolAny = (yy, vv, cc) => (cc && new Set(cc).size < cc.length ? poolML(yy, vv, cc, opts) : pool(yy, vv, opts));
    out.pooled = ml ? poolML(y, v, cl, opts) : pool(y, v, opts);
    out.studies.forEach((x, i) => (x.weight = out.pooled.weights[i]));
    if (keep.length >= 2 && s.method !== "FE") out.fixed = pool(y, v, { method: "FE" }); // shown alongside, for transparency
    // subgroups
    if (s.subgroup) {
      const lab = keep.map((x) => (s.subgroup === "design" ? x.design : s.subgroup === "rob" ? x.rob : s.subgroup === "definition" ? x.definitionLabel || "Reference" : cov.get(x.study)?.[s.subgroup]));
      const sg = ml ? subgroupsML(y, v, lab, cl, opts) : subgroups(y, v, lab, opts);
      out.studies.forEach((x, i) => (x.group = lab[i] == null || lab[i] === "" ? null : String(lab[i]))); // for the R export
      out.subgroups = { by: s.subgroup, test: sg.test, groups: sg.groups.map((gg) => ({ label: gg.label, studies: gg.idx.map((i) => keep[i].study), ...strip(gg) })) };
    }
    // meta-regression on a numeric field
    if (s.moderator) {
      // a comparison's own value (e.g. its temperature contrast) when given, otherwise the study's
      const vals = keep.map((x) => Number(String(x.covars?.[s.moderator] ?? cov.get(x.study)?.[s.moderator] ?? "").replace(",", ".")));
      const ok = vals.map(Number.isFinite);
      out.studies.forEach((x, i) => (x.mod = ok[i] ? vals[i] : null)); // for the R export
      const yy = y.filter((_, i) => ok[i]);
      const vv = v.filter((_, i) => ok[i]);
      const xx = vals.filter((_, i) => ok[i]);
      const cc = cl.filter((_, i) => ok[i]);
      const r = yy.length >= 3 ? (ml ? metaRegML(yy, vv, cc, xx.map((x) => [x]), { hk: s.hk }) : metaReg(yy, vv, xx.map((x) => [x]), { hk: s.hk && s.method !== "FE" })) : { error: "Meta-regression needs at least 3 studies with a value for this field." };
      out.metareg = { moderator: s.moderator, used: yy.length, missing: keep.filter((_, i) => !ok[i]).map((x) => x.label), points: xx.map((x, i) => ({ x, y: yy[i], v: vv[i] })), ...r };
    }
    if (s.loo && keep.length >= 3) {
      if (ml) {
        // leave one study out (all its comparisons)
        out.loo = [...new Set(cl)].map((id) => {
          const ix = cl.map((c, i) => (c === id ? -1 : i)).filter((i) => i >= 0);
          const r = ix.length ? poolAny(ix.map((i) => y[i]), ix.map((i) => v[i]), ix.map((i) => cl[i])) : null;
          const lab = String(keep[cl.indexOf(id)].label).split(" · ")[0];
          return r ? { omitted: lab, ...strip(r) } : null;
        }).filter(Boolean);
      } else out.loo = leaveOneOut(y, v, opts).map((r) => ({ omitted: keep[r.omitted].label, ...strip(r) }));
    }
    if (s.cumulative && keep.length >= 2) {
      const order = keep.map((x, i) => [cov.get(x.study)?.year ?? 9999, i]).sort((a, b) => a[0] - b[0]).map((x) => x[1]);
      out.cumulative = cumulative(y, v, order, opts).map((r) => ({ added: keep[r.added].label, year: cov.get(keep[r.added].study)?.year ?? null, ...strip(r) }));
    }
    if (keep.length >= 3 && ml) out.egger = { ...eggerML(y, v, cl), method: "Multilevel Egger test (SE as a moderator in the three-level model; Rodgers & Pustejovsky 2021)", caution: new Set(cl).size < 10 ? `Only ${new Set(cl).size} studies: tests for funnel-plot asymmetry have low power below 10 studies (Cochrane Handbook 13.3.5.4).` : null };
    else if (keep.length >= 3) out.egger = { ...egger(y, v), caution: keep.length < 10 ? `Only ${keep.length} studies: tests for funnel-plot asymmetry have low power below 10 studies (Cochrane Handbook 13.3.5.4).` : null };
    out.jesseVersion = JESSE_VERSION;
    out.fields = st.fields.filter((f) => !["study_id", "notes"].includes(f.id)).map((f) => ({ id: f.id, label: f.label, type: f.type }));
    return out;
  }
  const strip = (r) => {
    const { weights, ...rest } = r;
    return rest;
  };

  both("post", "/projects/:id/analyse", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    res.json(await analyse(p, str(req.body?.outcome, 40), str(req.body?.window, 80), req.body?.settings || {}));
  });
  both("get", "/projects/:id/analyses", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const r = await db.query("SELECT id, outcome_key, time_window, name, note, settings, result, created_by, created_at FROM review_analyses WHERE review_id = $1 ORDER BY created_at", [p.id]);
    res.json({ analyses: r.rows.map((a, i) => ({ id: a.id, number: i + 1, outcome: a.outcome_key, window: a.time_window, name: a.name, note: a.note, settings: a.settings, result: a.result, createdBy: a.created_by, createdAt: a.created_at })) });
  });
  // Save a version: run the analysis again on the server (so what is saved is exactly what the data give now).
  both("post", "/projects/:id/analyses", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const name = str(req.body?.name, 120);
    if (!name) throw bad(400, "Name this analysis version (e.g. 'Main analysis', 'Excluding high risk of bias').");
    const result = await analyse(p, str(req.body?.outcome, 40), str(req.body?.window, 80), req.body?.settings || {});
    if (result.error) throw bad(400, result.error);
    const a = (await db.query("INSERT INTO review_analyses (review_id, outcome_key, time_window, name, note, settings, result, created_kind, created_id, created_by) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id", [p.id, result.outcome.key, result.outcome.window, name, str(req.body?.note, 1000) || null, result.settings, result, who.kind, who.id, who.name])).rows[0];
    res.json({ id: a.id });
  });
  // R script (metafor) reproducing a saved version, or the current settings
  const sendR = (res, p, text, name) => {
    res.setHeader("Content-Type", "text/plain; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${String(name).replace(/[^\w\- ]+/g, "").slice(0, 80) || "analysis"}.R"`);
    res.send(text);
  };
  both("get", "/projects/:id/analyses/:aid/r", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    if (!UUID.test(req.params.aid)) throw bad(404, "Not found.");
    const a = (await db.query("SELECT name, result, created_by, created_at FROM review_analyses WHERE id = $1 AND review_id = $2", [req.params.aid, p.id])).rows[0];
    if (!a) throw bad(404, "That analysis version no longer exists.");
    sendR(res, p, buildR(a.result, { review: p.title, version: a.name, by: a.created_by, savedAt: a.created_at }), `${a.name} - metafor`);
  });
  both("post", "/projects/:id/analyse/r", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p } = await access(req.params.id, who);
    const result = await analyse(p, str(req.body?.outcome, 40), str(req.body?.window, 80), req.body?.settings || {});
    if (result.error) throw bad(400, result.error);
    sendR(res, p, buildR(result, { review: p.title }), `${result.outcome.name} - metafor`);
  });
  both("delete", "/projects/:id/analyses/:aid", async (req, res, kind) => {
    const who = await me(req, kind);
    const { p, role } = await access(req.params.id, who);
    if (!UUID.test(req.params.aid)) throw bad(404, "Not found.");
    const a = (await db.query("SELECT * FROM review_analyses WHERE id = $1 AND review_id = $2", [req.params.aid, p.id])).rows[0];
    if (!a) throw bad(404, "Not found.");
    if (role !== "lead" && !(a.created_kind === who.kind && a.created_id === who.id)) throw bad(403, "Only the person who saved this version, or a lead, can delete it.");
    await db.query("DELETE FROM review_analyses WHERE id = $1", [a.id]);
    res.json({ ok: true });
  });
  return { analyse }; // used by package 5 (integrity check)
}
