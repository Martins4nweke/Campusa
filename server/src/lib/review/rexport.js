// Jesse (2026-11-24): export an analysis as an R script (metafor) that reproduces it, so authors can report
// "analysed in Jesse; verified in R" and reviewers can rerun it. The data are the effect sizes and sampling variances
// Jesse computed (every conversion is in the harmonisation log); the model calls are the metafor equivalents of
// Jesse's settings. Jesse's own results are printed in comments beside each call for comparison.
export const JESSE_VERSION = "1.1";

const q = (s) => `"${String(s ?? "").replace(/\\/g, "\\\\").replace(/"/g, '\\"')}"`;
const n = (x) => (x == null || !Number.isFinite(Number(x)) ? "NA" : Number(x).toPrecision(12).replace(/\.?0+(e|$)/, "$1"));
const r4 = (x) => (x == null || !Number.isFinite(x) ? "–" : Number(x).toFixed(4));
const vec = (xs, f) => {
  const parts = xs.map(f);
  const lines = [];
  for (let i = 0; i < parts.length; i += 6) lines.push(parts.slice(i, i + 6).join(", "));
  return `c(${lines.join(",\n           ")})`;
};
const TRANSF = { log: "exp", logit: "transf.ilogit", fisher: "transf.ztor" };

export function buildR(res, { review = "", version = null, by = null, savedAt = null } = {}) {
  const o = res.outcome;
  const s = res.settings || {};
  const S = res.studies || [];
  const P = res.pooled || {};
  const ml = !!res.multilevel;
  const method = s.method === "FE" ? "EE" : s.method || "REML";
  const tr = TRANSF[o.scale];
  const transf = tr ? `, transf = ${tr}` : "";
  const studyId = (x) => String(x.label || "").split(" · ")[0];
  const hasGroup = S.some((x) => x.group != null && x.group !== "");
  const hasMod = S.some((x) => x.mod != null);
  const hasConv = S.some((x) => x.converted);
  const L = [];
  const add = (...x) => L.push(...x);
  add(
    "# ------------------------------------------------------------------------------------------------",
    `# Jesse (Varsitor) ${JESSE_VERSION}: R script reproducing an analysis`,
    `# Review:   ${review}`,
    `# Analysis: ${version ? `${version}` : "current settings (not saved as a version)"}${by ? ` · saved by ${by}` : ""}${savedAt ? ` · ${new Date(savedAt).toISOString().slice(0, 10)}` : ""}`,
    `# Outcome:  ${o.name} · ${o.window} · ${o.measure}${o.unit ? ` (${o.unit})` : ""}${tr ? ` · analysed on the ${o.scale} scale` : ""}`,
    "#",
    "# yi and vi (= SE²) are the effect sizes and sampling variances Jesse computed from the extracted data.",
    "# Every conversion (SE/CI/median to SD, units, crossover pairing, cluster adjustment, ratio conversions) is listed in Jesse's",
    "# harmonisation log: Harmonise tab > Export log. Jesse's own results are shown as '# Jesse:' comments.",
    "# Needs R and metafor 4.0 or later (Viechtbauer W. J Stat Softw. 2010;36(3):1-48).",
    '# Open or source it as UTF-8: source("this-file.R", encoding = "UTF-8").',
    "# ------------------------------------------------------------------------------------------------",
    "",
    'if (!requireNamespace("metafor", quietly = TRUE)) install.packages("metafor")',
    "library(metafor)",
    "",
    "dat <- data.frame(",
    `  label = ${vec(S, (x) => q(x.label))},`,
    `  study = ${vec(S, (x) => q(studyId(x)))},`,
    `  yi    = ${vec(S, (x) => n(x.es))},`,
    `  vi    = ${vec(S, (x) => n(x.se * x.se))}${hasGroup || hasMod || hasConv ? "," : ""}`,
    ...(hasGroup ? [`  group = ${vec(S, (x) => (x.group == null || x.group === "" ? "NA" : q(x.group)))}${hasMod || hasConv ? "," : ""}`] : []),
    ...(hasMod ? [`  mod   = ${vec(S, (x) => n(x.mod))}${hasConv ? "," : ""}   # ${s.moderator}`] : []),
    ...(hasConv ? [`  converted = ${vec(S, (x) => q(x.converted || ""))}   # the measure the study reported, when Jesse converted it`] : []),
    ")"
  );
  if (res.excluded?.length) {
    add("# Left out of this analysis in Jesse:");
    for (const e of res.excluded) add(`#   ${e.label}: ${e.why}`);
  }
  if (S.some((x) => x.paired)) add(`# Crossover (paired) effects: within-participant r as reported, otherwise ${s.assumedR ?? 0.5} assumed.`);
  add("");
  // ---------------- main model
  if (ml) {
    const test = s.hk ? '"t"' : '"z"';
    add(
      `# Three-level random-effects model: ${res.multilevel.comparisons} comparisons nested in ${res.multilevel.studies} studies (Cheung 2014)`,
      "dat$es_id <- seq_len(nrow(dat))",
      `res <- rma.mv(yi, vi, random = ~ 1 | study/es_id, data = dat, method = "REML", test = ${test})`,
      "print(res)",
      `predict(res${transf})`,
      `# Jesse: estimate ${r4(P.est)} (95% CI ${r4(P.lo)} to ${r4(P.hi)}), sigma2 between studies ${r4(P.sigma2?.[0])}, within ${r4(P.sigma2?.[1])}`,
      `#        prediction interval ${r4(P.piLo)} to ${r4(P.piHi)}; Q = ${P.Q?.toFixed(2)} (df ${P.Qdf}); I² = ${(P.I2 * 100).toFixed(1)}%  (all on the analysis scale)`,
      "",
      "# I² for multilevel models (Cheung 2014; metafor FAQ), total and by level",
      "W <- diag(1 / dat$vi); X <- model.matrix(res)",
      "P <- W - W %*% X %*% solve(t(X) %*% W %*% X) %*% t(X) %*% W",
      "typical <- (res$k - res$p) / sum(diag(P))",
      "round(100 * c(total = sum(res$sigma2), between = res$sigma2[1], within = res$sigma2[2]) / (sum(res$sigma2) + typical), 1)"
    );
  } else {
    const test = s.method === "FE" ? '"z"' : s.hk ? '"adhoc"' : '"z"';
    add(
      s.method === "FE" ? "# Common-effect (fixed-effect) inverse-variance model" : `# Random-effects model, tau² by ${method}${s.hk ? '; Hartung-Knapp with the "never narrower" modification (test = "adhoc")' : ""}`,
      ...(s.independent && res.nesting === "independent" ? ["# Comparisons from the same study were treated as independent subgroups (as chosen in Jesse)."] : []),
      `res <- rma(yi, vi, data = dat, method = ${q(method)}, test = ${test})`,
      "print(res)",
      `predict(res${transf})`,
      `# Jesse: estimate ${r4(P.est)} (95% CI ${r4(P.lo)} to ${r4(P.hi)}), tau² ${r4(P.tau2)}, Q = ${P.Q?.toFixed(2)} (df ${P.Qdf}), I² = ${(P.I2 * 100).toFixed(1)}%  (analysis scale)`
    );
    if (s.method !== "FE" && P.piLo != null)
      add(
        "",
        "# Prediction interval as Jesse reports it (Higgins et al. 2009: t distribution with k - 2 df)",
        "pi_half <- qt(0.975, res$k - 2) * sqrt(res$se^2 + res$tau2)",
        `pred_int <- c(lower = coef(res)[[1]] - pi_half, upper = coef(res)[[1]] + pi_half)${tr ? `; ${tr}(pred_int)` : "; pred_int"}`,
        `# Jesse: ${r4(P.piLo)} to ${r4(P.piHi)} (analysis scale)`
      );
  }
  add("", `forest(res, slab = dat$label, header = TRUE${transf})`);
  // ---------------- subgroups
  if (res.subgroups && hasGroup) {
    const fit = ml
      ? `function(d) if (length(unique(d$study)) < nrow(d)) rma.mv(yi, vi, random = ~ 1 | study/es_id, data = d, method = "REML", test = ${s.hk ? '"t"' : '"z"'}) else rma(yi, vi, data = d, method = ${q(method)}, test = ${s.method === "FE" ? '"z"' : s.hk ? '"adhoc"' : '"z"'})`
      : `function(d) rma(yi, vi, data = d, method = ${q(method)}, test = ${s.method === "FE" ? '"z"' : s.hk ? '"adhoc"' : '"z"'})`;
    add(
      "",
      `# Subgroups by ${res.subgroups.by}; test for subgroup differences = Q between the subgroup estimates`,
      "dsg <- dat[!is.na(dat$group), ]",
      `sg <- lapply(split(dsg, dsg$group), ${fit})`,
      "est <- sapply(sg, function(m) coef(m)[[1]]); se <- sapply(sg, function(m) m$se)",
      "cbind(estimate = est, lower = sapply(sg, function(m) m$ci.lb), upper = sapply(sg, function(m) m$ci.ub), k = sapply(sg, function(m) m$k))",
      "Qb <- sum((est - weighted.mean(est, 1 / se^2))^2 / se^2)",
      "c(Q_between = Qb, df = length(sg) - 1, p = pchisq(Qb, length(sg) - 1, lower.tail = FALSE))",
      res.subgroups.test ? `# Jesse: Q between = ${res.subgroups.test.Q.toFixed(2)}, df ${res.subgroups.test.df}, p = ${res.subgroups.test.p.toPrecision(3)}` : "# Jesse: one subgroup only, no test"
    );
  }
  // ---------------- meta-regression
  if (res.metareg && hasMod && !res.metareg.error) {
    const m = res.metareg;
    add(
      "",
      `# Meta-regression on ${s.moderator}${S.some((x) => x.mod != null) ? " (each comparison's own value where given, otherwise the study's)" : ""}`,
      "dmr <- dat[!is.na(dat$mod), ]",
      ml
        ? `mr <- rma.mv(yi, vi, mods = ~ mod, random = ~ 1 | study/es_id, data = dmr, method = "REML", test = ${s.hk ? '"t"' : '"z"'})`
        : `mr <- rma(yi, vi, mods = ~ mod, data = dmr, method = ${q(method)}, test = ${s.hk && s.method !== "FE" ? '"knha"' : '"z"'})`,
      "print(mr)",
      `# Jesse: slope ${r4(m.coef?.[1]?.est)} (SE ${r4(m.coef?.[1]?.se)}, p = ${m.coef?.[1]?.p?.toPrecision(3)}), ${m.used} results`
    );
  }
  // ---------------- sensitivity analysis without converted ratios
  if (hasConv) {
    const W = res.withoutConverted || {};
    const sub = 'dat[dat$converted == "", ]';
    add(
      "",
      `# Sensitivity analysis: without the results converted to ${o.measure} from another ratio measure`,
      "dsens <- " + sub,
      ml
        ? `sens <- if (length(unique(dsens$study)) < nrow(dsens)) rma.mv(yi, vi, random = ~ 1 | study/es_id, data = transform(dsens, es_id = seq_len(nrow(dsens))), method = "REML", test = ${s.hk ? '"t"' : '"z"'}) else rma(yi, vi, data = dsens, method = "REML", test = ${s.hk ? '"adhoc"' : '"z"'})`
        : `sens <- rma(yi, vi, data = dsens, method = ${q(method)}, test = ${s.method === "FE" ? '"z"' : s.hk ? '"adhoc"' : '"z"'})`,
      "print(sens)",
      `predict(sens${transf})`,
      W.error ? `# Jesse: ${W.error}` : `# Jesse: estimate ${r4(W.est)} (95% CI ${r4(W.lo)} to ${r4(W.hi)}) from ${W.studies} studies (analysis scale)`
    );
  }
  // ---------------- leave-one-out
  if (res.loo) {
    add("", ml ? "# Leave one study out (all of its comparisons)" : "# Leave-one-out");
    if (ml)
      add(
        "loo <- t(sapply(unique(dat$study), function(s) {",
        "  d <- dat[dat$study != s, ]",
        '  m <- if (length(unique(d$study)) < nrow(d)) rma.mv(yi, vi, random = ~ 1 | study/es_id, data = d, method = "REML", test = ' + (s.hk ? '"t"' : '"z"') + ") else rma(yi, vi, data = d, method = \"REML\")",
        "  c(estimate = coef(m)[[1]], lower = m$ci.lb, upper = m$ci.ub)",
        "}))",
        "loo"
      );
    else add(`leave1out(res${transf})`);
  }
  // ---------------- small-study effects
  if (res.egger && res.egger.p != null) {
    add("", "# Small-study effects");
    if (ml) add('egg <- rma.mv(yi, vi, mods = ~ sqrt(vi), random = ~ 1 | study/es_id, data = dat, method = "REML")', "print(egg)   # the sqrt(vi) slope tests funnel asymmetry (Rodgers & Pustejovsky 2021)");
    else add('regtest(dat$yi, dat$vi, model = "lm")   # Egger\'s regression test');
    add(`# Jesse: p = ${res.egger.p.toPrecision(3)}`, "funnel(res)");
  }
  add("");
  return L.join("\n");
}
