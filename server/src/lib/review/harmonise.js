// Jesse package 3 (2026-11-24): data harmonisation, following the Global Burden of Disease (GBD) idea of bringing every
// data point to a common reference before synthesis. Pure functions (no database), so every step can be tested.
//  1. Summary statistics as reported -> mean/SD (SE, 95% CI, median with IQR and/or range)
//  2. Units -> the outcome's reference unit; scales that run the other way -> reversed
//  3. Cluster trials -> effective sample size (design effect)
//  4. Time points -> the review's time windows (one result per study per window)
//  5. Alternative outcome definitions -> the reference definition (crosswalk: from studies that report both, or from
//     the literature), with the crosswalk's uncertainty added
//  6. Per-study effect size and its standard error (MD, Hedges' g, log RR/OR, RD, logit proportion, reported effects)
//  7. Poolability check per outcome and time window (green / amber / red) with reasons and the recommended measure
// Every change is written to a log with its method and citation, for the methods section and the appendix.
//  8. (2026-11-24) Reported ratios in different measures (OR, RR, HR, IRR) -> the outcome's measure, when the lead turns
//     conversion on for that outcome (see convert.js); converted results are flagged and left out in a sensitivity analysis
import { convertRatio, RATIOS, CONVERT_CITE } from "./convert.js";

export const CITE = {
  se: "Cochrane Handbook for Systematic Reviews of Interventions, chapter 6, section 6.5.2 (obtaining standard deviations from standard errors and confidence intervals)",
  luo: "Luo D, Wan X, Liu J, Tong T. Optimally estimating the sample mean from the sample size, median, mid-range, and/or mid-quartile range. Stat Methods Med Res. 2018;27(6):1785-1805",
  wan: "Wan X, Wang W, Liu J, Tong T. Estimating the sample mean and standard deviation from the sample size, median, range and/or interquartile range. BMC Med Res Methodol. 2014;14:135",
  cluster: "Cochrane Handbook for Systematic Reviews of Interventions, chapter 23, section 23.1 (approximate analysis of cluster-randomised trials using a design effect)",
  hedges: "Hedges LV, Olkin I. Statistical Methods for Meta-Analysis. Academic Press; 1985 (Hedges' g with small-sample correction)",
  dl: "DerSimonian R, Laird N. Meta-analysis in clinical trials. Control Clin Trials. 1986;7(3):177-88",
  fisher: "Fisher RA. On the probable error of a coefficient of correlation deduced from a small sample. Metron. 1921;1:3-32 (Fisher's z transformation)",
  smc: "Becker BJ. Synthesizing standardized mean-change measures. Br J Math Stat Psychol. 1988;41(2):257-78",
  crossover: "Cochrane Handbook for Systematic Reviews of Interventions, chapter 23, section 23.2.7 (crossover trials: paired analysis with an imputed within-participant correlation)",
  multilevel: "Cheung MW-L. Modeling dependent effect sizes with three-level meta-analyses: a structural equation modeling approach. Psychol Methods. 2014;19(2):211-29",
  cv_zhang: CONVERT_CITE.zhang,
  cv_vw: CONVERT_CITE.vw,
  cv_rare: CONVERT_CITE.rare,
  cv_ph: CONVERT_CITE.ph,
  gbd: "GBD approach to crosswalking alternative case definitions to a reference definition (e.g. Zheng P, et al. Trimmed constrained mixed effects models: formulations and algorithms. J Comput Graph Stat. 2021;30(3):544-56)",
};

// ---------------- distributions
// Inverse standard normal (Acklam's algorithm, relative error < 1.2e-9).
export function qnorm(p) {
  if (!(p > 0 && p < 1)) return NaN;
  const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
  const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
  const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
  const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
  const lo = 0.02425;
  if (p < lo) {
    const q = Math.sqrt(-2 * Math.log(p));
    return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1);
  }
  if (p > 1 - lo) return -qnorm(1 - p);
  const q = p - 0.5;
  const r = q * q;
  return ((((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q) / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
}
// Student's t: exact CDF through the regularised incomplete beta function, inverted by bisection (to 1e-10).
function lgamma(x) {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  let y = x;
  const t = x + 5.5 - (x + 0.5) * Math.log(x + 5.5);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -t + Math.log((2.5066282746310005 * ser) / x);
}
function betacf(a, b, x) {
  let qab = a + b;
  let qap = a + 1;
  let qam = a - 1;
  let c = 1;
  let d = 1 - (qab * x) / qap;
  if (Math.abs(d) < 1e-30) d = 1e-30;
  d = 1 / d;
  let h = d;
  for (let m = 1; m <= 300; m++) {
    const m2 = 2 * m;
    let aa = (m * (b - m) * x) / ((qam + m2) * (a + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    h *= d * c;
    aa = (-(a + m) * (qab + m) * x) / ((a + m2) * (qap + m2));
    d = 1 + aa * d;
    if (Math.abs(d) < 1e-30) d = 1e-30;
    c = 1 + aa / c;
    if (Math.abs(c) < 1e-30) c = 1e-30;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 3e-14) break;
  }
  return h;
}
function ibeta(a, b, x) {
  if (x <= 0) return 0;
  if (x >= 1) return 1;
  const bt = Math.exp(lgamma(a + b) - lgamma(a) - lgamma(b) + a * Math.log(x) + b * Math.log(1 - x));
  return x < (a + 1) / (a + b + 2) ? (bt * betacf(a, b, x)) / a : 1 - (bt * betacf(b, a, 1 - x)) / b;
}
export function pt(t, df) {
  const x = df / (df + t * t);
  const tail = 0.5 * ibeta(df / 2, 0.5, x);
  return t >= 0 ? 1 - tail : tail;
}
export function qt(p, df) {
  let lo = -1e3;
  let hi = 1e3;
  for (let i = 0; i < 200 && hi - lo > 1e-10; i++) {
    const mid = (lo + hi) / 2;
    if (pt(mid, df) < p) lo = mid;
    else hi = mid;
  }
  return (lo + hi) / 2;
}
const Z975 = 1.959963984540054;

// ---------------- summary statistics -> mean and SD
// arm: { mean, sd, lo, hi, min, max, n } in the meaning given by `format`:
//  mean_sd          mean, sd
//  mean_se          mean, sd = SE
//  mean_ci          mean, lo/hi = 95% CI of the mean
//  median_iqr       mean = median, lo/hi = Q1/Q3
//  median_range     mean = median, min/max
//  median_iqr_range mean = median, lo/hi = Q1/Q3, min/max
export const FORMATS = {
  mean_sd: "Mean and SD",
  mean_se: "Mean and SE",
  mean_ci: "Mean and 95% CI",
  median_iqr: "Median and IQR (Q1, Q3)",
  median_range: "Median and range (min, max)",
  median_iqr_range: "Median, IQR and range",
};
const ok = (x) => typeof x === "number" && Number.isFinite(x);
export function toMeanSd(arm, format = "mean_sd") {
  const n = arm.n;
  const steps = [];
  if (!ok(n) || n < 1) return { error: "sample size missing" };
  const { mean: m } = arm;
  if (format === "mean_sd") return ok(m) && ok(arm.sd) ? { mean: m, sd: arm.sd, steps } : { error: "mean or SD missing" };
  if (format === "mean_se") {
    if (!ok(m) || !ok(arm.sd)) return { error: "mean or SE missing" };
    steps.push({ step: "SD from SE", detail: `SD = SE × √n = ${r4(arm.sd)} × √${n}`, cite: "se" });
    return { mean: m, sd: arm.sd * Math.sqrt(n), steps };
  }
  if (format === "mean_ci") {
    if (!ok(m) || !ok(arm.lo) || !ok(arm.hi)) return { error: "mean or CI missing" };
    const t = n < 60 && n > 1 ? qt(0.975, n - 1) : Z975;
    steps.push({ step: "SD from 95% CI", detail: `SD = √n × (upper − lower) / (2 × ${r4(t)})${n < 60 ? " (t distribution, n < 60)" : ""}`, cite: "se" });
    return { mean: m, sd: (Math.sqrt(n) * (arm.hi - arm.lo)) / (2 * t), steps };
  }
  // median-based (Luo 2018 for the mean, Wan 2014 for the SD)
  const med = m;
  const hasIqr = ok(arm.lo) && ok(arm.hi);
  const hasRange = ok(arm.min) && ok(arm.max);
  if (!ok(med)) return { error: "median missing" };
  const zr = qnorm((n - 0.375) / (n + 0.25));
  const zq = qnorm((0.75 * n - 0.125) / (n + 0.25));
  let mean;
  let sd;
  if (format === "median_iqr_range" && hasIqr && hasRange) {
    const w1 = 2.2 / (2.2 + n ** 0.75);
    const w2 = 0.7 - 0.72 / n ** 0.55;
    mean = w1 * ((arm.min + arm.max) / 2) + w2 * ((arm.lo + arm.hi) / 2) + (1 - w1 - w2) * med;
    sd = (arm.max - arm.min) / (4 * zr) + (arm.hi - arm.lo) / (4 * zq);
  } else if ((format === "median_iqr" || format === "median_iqr_range") && hasIqr) {
    const w = 0.7 + 0.39 / n;
    mean = w * ((arm.lo + arm.hi) / 2) + (1 - w) * med;
    sd = (arm.hi - arm.lo) / (2 * zq);
  } else if ((format === "median_range" || format === "median_iqr_range") && hasRange) {
    const w = 4 / (4 + n ** 0.75);
    mean = w * ((arm.min + arm.max) / 2) + (1 - w) * med;
    sd = (arm.max - arm.min) / (2 * zr);
  } else return { error: "IQR or range missing" };
  steps.push({ step: "Mean from median", detail: `estimated from the median${hasIqr && format !== "median_range" ? ", IQR" : ""}${hasRange && format !== "median_iqr" ? " and range" : ""} (n = ${n})`, cite: "luo" });
  steps.push({ step: "SD from median", detail: "estimated assuming an approximately normal distribution", cite: "wan" });
  return { mean, sd, steps, fromMedian: true };
}
const r4 = (x) => (ok(x) ? Math.round(x * 10000) / 10000 : x);

// ---------------- units (factor = how many base units in one of this unit)
export const UNIT_GROUPS = {
  pressure: { label: "Blood pressure", base: "mmHg", units: { mmhg: ["mmHg", 1], kpa: ["kPa", 7.50062], cmh2o: ["cmH2O", 0.735559] } },
  glucose: { label: "Glucose", base: "mmol/L", units: { "mmol/l": ["mmol/L", 1], "mg/dl": ["mg/dL", 1 / 18.016] } },
  cholesterol: { label: "Cholesterol (total, LDL, HDL)", base: "mmol/L", units: { "mmol/l": ["mmol/L", 1], "mg/dl": ["mg/dL", 1 / 38.67] } },
  triglycerides: { label: "Triglycerides", base: "mmol/L", units: { "mmol/l": ["mmol/L", 1], "mg/dl": ["mg/dL", 1 / 88.57] } },
  creatinine: { label: "Creatinine", base: "µmol/L", units: { "µmol/l": ["µmol/L", 1], "umol/l": ["µmol/L", 1], "mg/dl": ["mg/dL", 88.4] } },
  hba1c: { label: "HbA1c", base: "mmol/mol", units: { "mmol/mol": ["mmol/mol", 1], "%": ["%", 10.929] }, offset: { "%": -23.5 } },
  mass: { label: "Body weight / mass", base: "kg", units: { kg: ["kg", 1], g: ["g", 0.001], lb: ["lb", 0.45359237], lbs: ["lb", 0.45359237] } },
  length: { label: "Height / length / circumference", base: "cm", units: { cm: ["cm", 1], m: ["m", 100], mm: ["mm", 0.1], in: ["in", 2.54], inch: ["in", 2.54], inches: ["in", 2.54] } },
  distance: { label: "Walking distance", base: "m", units: { m: ["m", 1], km: ["km", 1000], ft: ["ft", 0.3048], feet: ["ft", 0.3048], yd: ["yd", 0.9144] } },
  time: { label: "Time", base: "min", units: { min: ["min", 1], mins: ["min", 1], minutes: ["min", 1], s: ["s", 1 / 60], sec: ["s", 1 / 60], seconds: ["s", 1 / 60], h: ["h", 60], hr: ["h", 60], hours: ["h", 60] } },
  speed: { label: "Speed (e.g. gait speed)", base: "m/s", units: { "m/s": ["m/s", 1], "km/h": ["km/h", 1 / 3.6], "cm/s": ["cm/s", 0.01] } },
};
const ukey = (u) => String(u || "").trim().toLowerCase().replace(/\s+/g, "").replace("μ", "µ");
// Convert mean and SD from one unit to another in the same group. Returns null when they can't be converted.
export function convertUnit(group, from, to, mean, sd) {
  const g = UNIT_GROUPS[group];
  if (!g) return null;
  const a = g.units[ukey(from)];
  const b = g.units[ukey(to)];
  if (!a || !b) return null;
  const off = g.offset || {};
  const toBase = (x) => x * a[1] + (off[ukey(from)] || 0);
  const fromBase = (x) => (x - (off[ukey(to)] || 0)) / b[1];
  return { mean: ok(mean) ? fromBase(toBase(mean)) : mean, sd: ok(sd) ? (sd * a[1]) / b[1] : sd, from: a[0], to: b[0] };
}

// ---------------- time points
export function weeksOf(text) {
  const t = String(text || "").toLowerCase();
  const m = /(\d+(?:[.,]\d+)?)\s*-?\s*(min|mins|minute|minutes|h|hr|hrs|hour|hours|d|day|days|w|wk|wks|week|weeks|m|mo|mos|month|months|y|yr|yrs|year|years)\b/.exec(t);
  if (!m) return null;
  const v = Number(m[1].replace(",", "."));
  const u = m[2];
  if (/^min/.test(u)) return v / 10080; // acute studies: minutes and hours
  if (/^h/.test(u)) return v / 168;
  if (/^d/.test(u)) return v / 7;
  if (/^w/.test(u)) return v;
  if (/^m/.test(u)) return v * 4.345;
  return v * 52.18;
}
export const DEFAULT_WINDOWS = [
  { label: "Up to 3 months", upToWeeks: 13 },
  { label: "Over 3 to 6 months", upToWeeks: 26 },
  { label: "Over 6 to 12 months", upToWeeks: 52.2 },
  { label: "Over 12 months", upToWeeks: null },
];
export function windowOf(weeks, windows) {
  // one open-ended window (e.g. acute studies: "During or immediately after exercise"): every result belongs to it
  if (windows.length === 1 && windows[0].upToWeeks == null) return windows[0].label;
  if (weeks == null) return "Time point not stated";
  for (const w of windows) if (w.upToWeeks == null || weeks <= w.upToWeeks + 0.6) return w.label; // 0.6 week leeway: "3 months" = 13.04 weeks
  return windows[windows.length - 1]?.label || "All time points";
}

// ---------------- pooling helper (random effects, DerSimonian-Laird), used for crosswalks
export function poolDL(est, vars) {
  const k = est.length;
  if (!k) return null;
  const w = vars.map((v) => 1 / v);
  const sw = w.reduce((a, b) => a + b, 0);
  const fe = est.reduce((a, y, i) => a + w[i] * y, 0) / sw;
  const Q = est.reduce((a, y, i) => a + w[i] * (y - fe) ** 2, 0);
  const c = sw - w.reduce((a, b) => a + b * b, 0) / sw;
  const tau2 = k > 1 ? Math.max(0, (Q - (k - 1)) / c) : 0;
  const wr = vars.map((v) => 1 / (v + tau2));
  const swr = wr.reduce((a, b) => a + b, 0);
  const re = est.reduce((a, y, i) => a + wr[i] * y, 0) / swr;
  return { estimate: re, se: Math.sqrt(1 / swr), tau2, k, Q, I2: Q > 0 && k > 1 ? Math.max(0, (Q - (k - 1)) / Q) : 0 };
}
const logit = (p) => Math.log(p / (1 - p));
const expit = (x) => 1 / (1 + Math.exp(-x));

// ---------------- effect sizes
// Crossover (paired) comparisons: the same participants in both conditions, so the SE uses the within-participant
// correlation r (Cochrane Handbook 23.2.7). MD: SE = sqrt((SD1² + SD2² − 2 r SD1 SD2) / n). SMD: standardised by the
// average SD of the two conditions, Hedges-corrected (df = n − 1), SE = sqrt((1/n + g²/(2n)) × 2(1 − r)).
export function pairedEffect(a, b, measure, r) {
  const n = Math.min(a.n, b.n);
  if (!(n > 1)) return { error: "sample size missing" };
  const steps = [];
  if (a.n !== b.n) steps.push({ step: "Paired sample size", detail: `the two conditions report different n (${r4(a.n)} and ${r4(b.n)}); the smaller was used`, cite: null });
  if (measure === "SMD") {
    const sav = Math.sqrt((a.sd ** 2 + b.sd ** 2) / 2);
    if (!(sav > 0)) return { error: "SD is zero" };
    const d = (a.mean - b.mean) / sav;
    const J = 1 - 3 / (4 * (n - 1) - 1);
    const g = J * d;
    steps.push({ step: "Paired SMD (crossover)", detail: `Hedges' g from the average SD of the two conditions; SE uses the within-participant correlation r = ${r}`, cite: "crossover" });
    return { es: g, se: Math.sqrt((1 / n + (g * g) / (2 * n)) * 2 * (1 - r)), steps };
  }
  const sdiff = Math.sqrt(Math.max(0, a.sd ** 2 + b.sd ** 2 - 2 * r * a.sd * b.sd));
  if (!(sdiff > 0)) return { error: "SD of the paired difference is zero" };
  steps.push({ step: "Paired MD (crossover)", detail: `SE = √((SD₁² + SD₂² − 2·r·SD₁·SD₂) / n) with r = ${r}, n = ${r4(n)}`, cite: "crossover" });
  return { es: a.mean - b.mean, se: sdiff / Math.sqrt(n), steps };
}
function continuousEffect(a, b, measure) {
  if (measure === "SMD") {
    const sp = Math.sqrt(((a.n - 1) * a.sd ** 2 + (b.n - 1) * b.sd ** 2) / (a.n + b.n - 2));
    if (!(sp > 0)) return { error: "pooled SD is zero" };
    const d = (a.mean - b.mean) / sp;
    const J = 1 - 3 / (4 * (a.n + b.n) - 9);
    const g = J * d;
    return { es: g, se: Math.sqrt((a.n + b.n) / (a.n * b.n) + g ** 2 / (2 * (a.n + b.n))), steps: [{ step: "Hedges' g", detail: "standardised mean difference with small-sample correction", cite: "hedges" }] };
  }
  return { es: a.mean - b.mean, se: Math.sqrt(a.sd ** 2 / a.n + b.sd ** 2 / b.n), steps: [] };
}
function binaryEffect(e1, n1, e2, n2, measure) {
  const steps = [];
  if (![e1, n1, e2, n2].every(ok) || n1 <= 0 || n2 <= 0 || e1 < 0 || e2 < 0 || e1 > n1 || e2 > n2) return { error: "events or totals missing or impossible" };
  if (measure === "RD") {
    const p1 = e1 / n1;
    const p2 = e2 / n2;
    return { es: p1 - p2, se: Math.sqrt((p1 * (1 - p1)) / n1 + (p2 * (1 - p2)) / n2) || 1e-6, steps };
  }
  if (e1 === 0 && e2 === 0) return { error: "no events in either group (not estimable as a ratio; included in a risk-difference sensitivity analysis only)" };
  let a = e1;
  let b = n1 - e1;
  let c = e2;
  let d = n2 - e2;
  if ([a, b, c, d].some((x) => x === 0)) {
    a += 0.5;
    b += 0.5;
    c += 0.5;
    d += 0.5;
    steps.push({ step: "Zero-cell correction", detail: "0.5 added to every cell (a group had no events or all events)", cite: null });
  }
  if (measure === "OR") return { es: Math.log((a * d) / (b * c)), se: Math.sqrt(1 / a + 1 / b + 1 / c + 1 / d), steps };
  return { es: Math.log(a / (a + b) / (c / (c + d))), se: Math.sqrt(1 / a - 1 / (a + b) + 1 / c - 1 / (c + d)), steps };
}

// ---------------- the whole pipeline
// studies: [{ id, label, design, rob, rows: [outcome rows from extraction] }]
// dict: { outcomes: [...], windows: [...] } (cleaned by cleanDict)
export function harmonise(studies, dict) {
  const windows = dict.windows?.length ? dict.windows : DEFAULT_WINDOWS;
  const byName = new Map();
  for (const o of dict.outcomes || []) for (const nm of [o.name, ...(o.synonyms || [])]) byName.set(norm(nm), o);
  const unmapped = new Map();
  const groups = new Map(); // `${key}|${window}` -> { outcome, window, rows: [] }
  const log = [];

  for (const s of studies) {
    for (const row of s.rows || []) {
      const o = byName.get(norm(row.outcome));
      if (!o) {
        unmapped.set(row.outcome, (unmapped.get(row.outcome) || 0) + 1);
        continue;
      }
      const weeks = weeksOf(row.timepoint);
      const win = ["proportion", "correlation", "rate", "mean"].includes(o.kind) ? "All time points" : windowOf(weeks, windows);
      const def = (o.definitions || []).find((d) => d.key === row.definition) || (o.definitions || []).find((d) => d.reference) || null;
      const r = harmoniseRow(row, o, s);
      const item = { study: s.id, label: row.comparison ? `${s.label} · ${row.comparison}` : s.label, comparison: row.comparison || "", unit: row.unit || "", covars: row.covars || null, design: s.design, rob: (s.robByOutcome && s.robByOutcome[norm(row.outcome)]) || s.rob, timepoint: row.timepoint, weeks, definition: def?.key || null, definitionLabel: def?.label || null, isReference: !def || !!def.reference, ...r };
      const key = `${o.key}|${win}`;
      if (!groups.has(key)) groups.set(key, { outcome: o, window: win, rows: [] });
      groups.get(key).rows.push(item);
    }
  }

  const out = [];
  for (const g of groups.values()) {
    const o = g.outcome;
    // continuous: MD when every study is on the reference unit, otherwise SMD (or what the lead chose)
    if (o.kind === "continuous") {
      const allRef = g.rows.every((x) => x.inRefUnit);
      const measure = o.effect === "MD" || o.effect === "SMD" ? o.effect : allRef ? "MD" : "SMD";
      g.measure = measure;
      for (const x of g.rows) if (x.arms && !x.error) Object.assign(x, finishContinuous(x, measure));
      // results reported only as a difference (e.g. a paired MD with its 95% CI) join the outcome when they are on its scale
      for (const x of g.rows) {
        if (x.arms || x.error || !x.esType) continue;
        if (x.esType !== measure) {
          x.error = `reported as ${x.esType}; can't be combined with the ${measure} for this outcome without the group means and SDs`;
          continue;
        }
        if (measure === "MD" && o.unit && x.unit && ukey(x.unit) !== ukey(o.unit)) {
          const a0 = convertUnit(o.unitGroup, x.unit, o.unit, 0, 0);
          const a1 = convertUnit(o.unitGroup, x.unit, o.unit, 1, 0);
          if (!a0 || !a1) {
            x.error = `unit ${x.unit} can't be converted to ${o.unit}, so it can't be included in a mean difference`;
            continue;
          }
          const f = a1.mean - a0.mean;
          x.es *= f;
          x.se *= Math.abs(f);
          x.steps.push({ step: "Unit conversion", detail: `${x.unit} → ${o.unit} (reported difference rescaled)`, cite: null });
        }
        x.steps.push({ step: "Reported effect used", detail: `${x.esType} as reported; SE from its 95% CI`, cite: "se" });
      }
    } else if (o.kind === "dichotomous") g.measure = ["RR", "OR", "RD"].includes(o.effect) ? o.effect : "RR";
    else if (o.kind === "proportion") g.measure = "Proportion (logit)";
    else if (o.kind === "correlation") g.measure = "Correlation (Fisher's z)";
    else if (o.kind === "rate") g.measure = "Incidence rate (log)";
    else if (o.kind === "mean") g.measure = "Mean";
    else if (o.kind === "change") g.measure = "Standardised mean change";
    else {
      // reported effects: convert ratios to one measure when the lead allows it for this outcome
      const ratios = g.rows.filter((x) => !x.error && RATIOS.includes(x.esType));
      const count = new Map();
      for (const x of ratios) count.set(x.esType, (count.get(x.esType) || 0) + 1);
      const target = RATIOS.includes(o.effect) ? o.effect : [...count.entries()].sort((a, b) => b[1] - a[1] || ["RR", "OR", "HR", "IRR"].indexOf(a[0]) - ["RR", "OR", "HR", "IRR"].indexOf(b[0]))[0]?.[0];
      g.target = target || null;
      if (o.convert?.on && target)
        for (const x of ratios) {
          if (x.esType === target) continue;
          const p0 = x.baseRisk != null ? x.baseRisk / 100 : o.convert.baselineRisk != null ? o.convert.baselineRisk / 100 : null;
          const c = convertRatio(x.esType, target, x.raw.est, x.raw.lo, x.raw.hi, { p0, freq: o.convert.frequency });
          if (c.error) {
            x.error = c.error;
            continue;
          }
          x.converted = { from: x.esType, how: c.how, p0, source: x.baseRisk != null ? "study" : p0 != null ? "outcome" : "frequency" };
          x.esType = target;
          x.es = c.es;
          x.se = c.se;
          for (const h of c.how.length ? c.how : ["rare"]) x.steps.push({ step: "Ratio conversion", detail: c.text, cite: `cv_${h}` });
          x.flags.push(`converted from ${x.converted.from} (left out in the sensitivity analysis)`);
        }
      g.measure = [...new Set(g.rows.filter((x) => !x.error).map((x) => x.esType).filter(Boolean))].join(", ") || target || "Reported effect";
    }

    // crosswalks (proportions): from studies reporting both the reference and an alternative definition
    g.crosswalks = [];
    if (o.kind === "proportion" && (o.definitions || []).some((d) => !d.reference)) {
      for (const d of o.definitions.filter((x) => !x.reference)) {
        const pairs = [];
        const bySt = groupBy(g.rows.filter((x) => !x.error), (x) => x.study);
        for (const rows of bySt.values()) {
          const ref = rows.find((x) => x.isReference);
          const alt = rows.find((x) => x.definition === d.key);
          if (ref && alt) pairs.push({ y: alt.es - ref.es, v: alt.se ** 2 + ref.se ** 2 });
        }
        const manual = o.crosswalks?.[d.key];
        let cw = null;
        if (pairs.length) {
          const p = poolDL(pairs.map((x) => x.y), pairs.map((x) => x.v));
          cw = { definition: d.key, label: d.label, source: "paired", k: p.k, delta: p.estimate, se: p.se, I2: p.I2, oddsRatio: Math.exp(p.estimate) };
        } else if (manual && ok(manual.delta) && ok(manual.se)) cw = { definition: d.key, label: d.label, source: "literature", k: null, delta: manual.delta, se: manual.se, oddsRatio: Math.exp(manual.delta), note: manual.note };
        g.crosswalks.push(cw || { definition: d.key, label: d.label, source: "none" });
        if (cw)
          for (const x of g.rows)
            if (x.definition === d.key && !x.error) {
              x.esBeforeCrosswalk = x.es;
              x.es -= cw.delta;
              x.se = Math.sqrt(x.se ** 2 + cw.se ** 2);
              x.p = expit(x.es);
              x.steps.push({ step: "Crosswalk to reference definition", detail: `${d.label} → reference: logit shifted by ${r4(-cw.delta)} (odds ratio ${r4(cw.oddsRatio)}${cw.source === "paired" ? `, from ${cw.k} stud${cw.k === 1 ? "y" : "ies"} reporting both` : ", from the literature"}); its uncertainty added`, cite: "gbd" });
              x.crosswalked = true;
            }
      }
    }

    // one result per study per window (per comparison, when a study reports several comparisons, e.g. subgroups or
    // exercise intensities: those are kept together and analysed with a three-level model): the reference definition
    // first, then the latest time point in the window
    const chosen = [];
    for (const rows of groupBy(g.rows, (x) => `${x.study}|${x.comparison || ""}`).values()) {
      const good = rows.filter((x) => !x.error);
      if (!good.length) {
        chosen.push({ ...rows[0], used: false });
        continue;
      }
      good.sort((a, b) => Number(b.isReference) - Number(a.isReference) || (b.weeks ?? -1) - (a.weeks ?? -1));
      const pick = good[0];
      if (good.length > 1) {
        const defs = new Set(good.map((x) => x.definition));
        pick.flags.push(`${good.length} results in this window; used ${defs.size > 1 ? (pick.isReference ? "the reference definition" : pick.definitionLabel) : pick.timepoint || "the one without a time point"}`);
      }
      chosen.push({ ...pick, used: true });
      for (const x of rows) if (x !== pick) chosen.push({ ...x, used: false, flags: [...(x.flags || []), x.error ? x.error : "not used (another result from this study was used)"] });
    }
    g.rows = chosen;
    g.poolability = poolability(g, o);
    for (const x of g.rows) for (const st of x.steps || []) log.push({ study: x.label, outcome: o.name, window: g.window, step: st.step, detail: st.detail, citation: st.cite ? CITE[st.cite] : "" });
    out.push({ key: o.key, name: o.name, kind: o.kind, unit: o.unit, window: g.window, measure: g.measure, target: g.target || null, convert: o.kind === "effect" ? o.convert || null : undefined, crosswalks: g.crosswalks, poolability: g.poolability, rows: g.rows.map(clip) });
  }
  const order = [...windows.map((w) => w.label), "All time points", "Time point not stated"];
  out.sort((a, b) => a.name.localeCompare(b.name) || order.indexOf(a.window) - order.indexOf(b.window));
  return { groups: out, unmapped: [...unmapped.entries()].map(([name, rows]) => ({ name, rows })), log };
}
const clip = (x) => {
  const { arms, inRefUnit, ...rest } = x;
  return { ...rest, arms: arms ? arms.map((a) => ({ label: a.label, n: a.n, mean: a.mean, sd: a.sd })) : undefined };
};
const norm = (s) => String(s || "").trim().toLowerCase().replace(/\s+/g, " ");
const groupBy = (list, f) => {
  const m = new Map();
  for (const x of list) {
    const k = f(x);
    if (!m.has(k)) m.set(k, []);
    m.get(k).push(x);
  }
  return m;
};

// Harmonise one extracted row up to (not including) the choice of MD/SMD. Returns { es?, se?, arms?, steps, flags, error? }
function harmoniseRow(row, o, study = {}) {
  const steps = [];
  const flags = [];
  const num = (k) => (ok(row[k]) ? row[k] : null);
  // design effect for cluster trials
  let de = 1;
  if (ok(row.cluster_m) && row.cluster_m > 1 && ok(row.icc) && row.icc >= 0) {
    de = 1 + (row.cluster_m - 1) * row.icc;
    steps.push({ step: "Cluster adjustment", detail: `design effect = 1 + (${row.cluster_m} − 1) × ${row.icc} = ${r4(de)}; sample sizes${o.kind === "continuous" ? "" : " and events"} divided by it`, cite: "cluster" });
  }
  if (o.kind === "effect" || row.measure === "effect") {
    const t = row.es_type;
    if (!ok(row.es) || !ok(row.es_lo) || !ok(row.es_hi) || !t) return { steps, flags, error: "effect, 95% CI or type missing" };
    const ratio = ["OR", "RR", "HR", "IRR"].includes(t);
    if (ratio && (row.es <= 0 || row.es_lo <= 0)) return { steps, flags, error: "ratio and CI must be above 0" };
    const es = ratio ? Math.log(row.es) : row.es;
    const se = ratio ? (Math.log(row.es_hi) - Math.log(row.es_lo)) / (2 * Z975) : (row.es_hi - row.es_lo) / (2 * Z975);
    steps.push({ step: "SE from 95% CI", detail: `SE = (${ratio ? "ln upper − ln lower" : "upper − lower"}) / 3.92`, cite: "se" });
    return { es, se, esType: t, raw: ratio ? { est: row.es, lo: row.es_lo, hi: row.es_hi } : null, baseRisk: ok(row.base_risk) && row.base_risk > 0 && row.base_risk < 100 ? row.base_risk : null, steps, flags };
  }
  if (o.kind === "proportion") {
    let x = num("i_events");
    let n = num("i_total");
    if (x == null || n == null || n <= 0 || x < 0 || x > n) return { steps, flags, error: "cases or sample size missing or impossible" };
    if (de > 1) (x /= de), (n /= de);
    if (x === 0 || x === n) {
      x += 0.5;
      n += 1;
      steps.push({ step: "Zero-cell correction", detail: "0.5 added (0% or 100% prevalence)", cite: null });
    }
    return { es: logit(x / n), se: Math.sqrt(1 / x + 1 / (n - x)), p: x / n, n: num("i_total"), steps, flags };
  }
  if (o.kind === "correlation") {
    const r = num("es");
    const n = num("i_n");
    if (r == null || n == null || Math.abs(r) >= 1 || n < 4) return { steps, flags, error: "correlation (between −1 and 1) or sample size (at least 4) missing" };
    steps.push({ step: "Fisher's z", detail: "z = atanh(r), SE = 1/√(n − 3)", cite: "fisher" });
    return { es: Math.atanh(r), se: 1 / Math.sqrt(n / de - 3), steps, flags };
  }
  if (o.kind === "rate") {
    let x = num("i_events");
    const t = num("i_total");
    if (x == null || t == null || t <= 0 || x < 0) return { steps, flags, error: "events or person-time missing" };
    if (x === 0) {
      x = 0.5;
      steps.push({ step: "Zero-cell correction", detail: "0.5 added (no events)", cite: null });
    }
    return { es: Math.log(x / t), se: Math.sqrt(1 / x), steps, flags };
  }
  if (o.kind === "mean" || o.kind === "change") {
    const n0 = num("i_n");
    const pre = toMeanSd({ mean: num("i_mean"), sd: num("i_sd"), lo: num("i_lo"), hi: num("i_hi"), min: num("i_min"), max: num("i_max"), n: n0 }, row.format || "mean_sd");
    if (pre.error) return { steps, flags, error: `${o.kind === "change" ? "before" : "group"}: ${pre.error}` };
    steps.push(...pre.steps);
    let { mean, sd } = pre;
    let unitOk = true;
    const conv = (m, s0) => {
      if (o.unit && row.unit && ukey(row.unit) !== ukey(o.unit)) {
        const cv = convertUnit(o.unitGroup, row.unit, o.unit, m, s0);
        if (cv) return cv;
        unitOk = false;
      }
      return { mean: m, sd: s0 };
    };
    ({ mean, sd } = conv(mean, sd));
    if (o.kind === "mean") {
      if (o.unit && row.unit && ukey(row.unit) !== ukey(o.unit)) unitOk ? steps.push({ step: "Unit conversion", detail: `${row.unit} → ${o.unit}`, cite: null }) : flags.push(`unit ${row.unit} can't be converted to ${o.unit}`);
      return { es: mean, se: sd / Math.sqrt(n0 / de), steps, flags, fromMedian: !!pre.fromMedian };
    }
    const post = toMeanSd({ mean: num("c_mean"), sd: num("c_sd"), lo: num("c_lo"), hi: num("c_hi"), min: num("c_min"), max: num("c_max"), n: n0 }, row.format || "mean_sd");
    if (post.error) return { steps, flags, error: `after: ${post.error}` };
    const after = conv(post.mean, post.sd);
    let r = num("prepost_r");
    if (r == null || r <= -1 || r >= 1) {
      r = 0.5;
      flags.push("before-after correlation not reported: 0.5 assumed (check in a sensitivity analysis)");
    }
    const n = n0 / de;
    const d = ((after.mean - mean) * (row.reverse ? -1 : 1)) / sd;
    const J = 1 - 3 / (4 * (n - 1) - 1);
    const g = J * d;
    steps.push({ step: "Standardised mean change", detail: `(after − before) / SD before, small-sample corrected; before-after correlation ${r}`, cite: "smc" });
    return { es: g, se: Math.sqrt((2 * (1 - r)) / n + (g * g) / (2 * n)), steps, flags, fromMedian: !!pre.fromMedian || !!post.fromMedian };
  }
  if (o.kind === "dichotomous") {
    let [e1, n1, e2, n2] = ["i_events", "i_total", "c_events", "c_total"].map(num);
    if (de > 1 && [e1, n1, e2, n2].every(ok)) [e1, n1, e2, n2] = [e1, n1, e2, n2].map((v) => v / de);
    const r = binaryEffect(e1, n1, e2, n2, ["RR", "OR", "RD"].includes(o.effect) ? o.effect : "RR");
    return { ...r, steps: [...steps, ...(r.steps || [])], flags, events: [num("i_events"), num("i_total"), num("c_events"), num("c_total")] };
  }
  // continuous: each arm to mean/SD, then units, direction, cluster
  const arms = [];
  let fromMedian = false;
  let inRefUnit = true;
  for (const [p, label] of [
    ["i", "Intervention"],
    ["c", "Control"],
  ]) {
    const n0 = num(`${p}_n`);
    const res = toMeanSd({ mean: num(`${p}_mean`), sd: num(`${p}_sd`), lo: num(`${p}_lo`), hi: num(`${p}_hi`), min: num(`${p}_min`), max: num(`${p}_max`), n: n0 }, row.format || "mean_sd");
    if (res.error) return { steps, flags, error: `${label.toLowerCase()} group: ${res.error}` };
    if (p === "i") steps.push(...res.steps.map((s) => ({ ...s, detail: s.detail + " (each group)" })));
    fromMedian = fromMedian || !!res.fromMedian;
    let { mean, sd } = res;
    arms.push({ label, n: n0 / de, mean, sd });
  }
  // units
  let unitMismatch = null;
  if (o.unit && row.unit && ukey(row.unit) !== ukey(o.unit)) {
    const cv = convertUnit(o.unitGroup, row.unit, o.unit, 0, 0);
    if (cv) {
      for (const a of arms) Object.assign(a, convertUnit(o.unitGroup, row.unit, o.unit, a.mean, a.sd));
      steps.push({ step: "Unit conversion", detail: `${cv.from} → ${cv.to}`, cite: null });
    } else {
      inRefUnit = false;
      unitMismatch = `unit ${row.unit} can't be converted to ${o.unit}`;
      flags.push(unitMismatch);
    }
  } else if (o.unit && !row.unit) flags.push(`unit not recorded (assumed ${o.unit})`);
  if (row.reverse) {
    for (const a of arms) a.mean = -a.mean;
    steps.push({ step: "Direction reversed", detail: "this scale runs the other way; means multiplied by −1 so that all studies point the same way", cite: null });
    inRefUnit = false; // a reversed scale is a different instrument: use SMD
  }
  if (fromMedian) flags.push("mean and SD estimated from median");
  // crossover / within-participant comparisons: the same people in both conditions (paired)
  const paired = row.paired === true || (row.paired !== false && PAIRED_DESIGN.test(study.design || ""));
  let pairing = null;
  if (paired) {
    const given = ok(row.prepost_r) && row.prepost_r > -1 && row.prepost_r < 1;
    pairing = { r: given ? row.prepost_r : 0.5, assumed: !given };
    if (!given) flags.push("within-participant correlation not reported: 0.5 assumed (check with 0.3 and 0.7 in a sensitivity analysis)");
  }
  return { arms, steps, flags, inRefUnit, fromMedian, pairing, unitMismatch };
}
export const PAIRED_DESIGN = /cross-?over|within[- ]?(participant|subject)|repeated[- ]measures|counterbalanced|paired/i;
function finishContinuous(x, measure) {
  // a mean difference needs every study on the same unit: a unit that can't be converted is left out (use SMD instead)
  if (measure === "MD" && x.unitMismatch) return { error: `${x.unitMismatch}, so it can't be included in a mean difference (set the outcome to SMD to include it)` };
  const [a, b] = x.arms;
  const r = x.pairing ? pairedEffect(a, b, measure, x.pairing.r) : continuousEffect(a, b, measure);
  if (r.error) return { error: r.error };
  return { es: r.es, se: r.se, steps: [...x.steps, ...r.steps] };
}

// ---------------- poolability
export function poolability(g, o) {
  const used = g.rows.filter((x) => x.used && !x.error && ok(x.es) && ok(x.se));
  const k = used.length;
  const red = [];
  const amber = [];
  const info = [];
  const nSt = new Set(used.map((x) => x.study)).size;
  if (nSt < 2) red.push(nSt === 1 ? (k > 1 ? `Only one study has usable data (${k} comparisons from the same study): report it narratively.` : "Only one study has usable data: report it narratively.") : "No study has usable data yet.");
  if (o.kind === "effect") {
    const types = new Set(used.map((x) => x.esType));
    if (types.size > 1)
      red.push(
        [...types].every((t) => RATIOS.includes(t))
          ? `Different ratio measures (${[...types].join(", ")}) can't be pooled together as they are. Turn on "Convert ratios" for this outcome in Harmonise (and say whether the outcome is rare or common, or give the reference group's risk), or analyse each measure separately.`
          : `Different effect measures (${[...types].join(", ")}) can't be pooled together: analyse each separately.`
      );
    const conv = used.filter((x) => x.converted);
    if (conv.length) {
      const how = new Set(conv.flatMap((x) => x.converted.how));
      amber.push(`${conv.length} of ${k} results were converted to ${g.target} (from ${[...new Set(conv.map((x) => x.converted.from))].join(", ")}). Report the sensitivity analysis without them (Jesse runs it with the main analysis).`);
      if (how.has("vw")) info.push("Some conversions used VanderWeele's approximation for common outcomes because the reference group's risk wasn't known; entering each study's risk (baseline_risk) gives a more exact conversion.");
      if (how.has("zhang")) info.push("Confidence intervals converted with the Zhang & Yu formula can be slightly too narrow when the estimate was adjusted for confounders (McNutt et al., Am J Epidemiol 2003).");
      if (how.has("rare") && conv.some((x) => x.converted.p0 == null)) info.push("Ratios were treated as equal because the outcome was set as rare (< 10% in the reference group); check that this holds for these studies.");
    }
  }
  const designs = new Set(used.map((x) => (/\brct\b|random/i.test(x.design || "") && !/non-?\s?random|quasi-?\s?random|not random/i.test(x.design || "") ? "randomised" : x.design ? "non-randomised" : "")).filter(Boolean));
  if (designs.size > 1) amber.push("Randomised and non-randomised studies are mixed: pool them separately or as a subgroup by design.");
  if (nSt >= 2 && nSt < 5) amber.push(`Only ${nSt} studies: heterogeneity (τ², I²) will be imprecise; use a random-effects model with the Hartung-Knapp adjustment.`);
  const med = used.filter((x) => x.fromMedian).length;
  if (med && med / k > 0.3) amber.push(`${med} of ${k} studies had means and SDs estimated from medians: run a sensitivity analysis without them.`);
  const noCw = (g.crosswalks || []).filter((c) => c.source === "none");
  const altNoCw = used.filter((x) => !x.isReference && noCw.some((c) => c.definition === x.definition)).length;
  if (altNoCw) amber.push(`${altNoCw} stud${altNoCw === 1 ? "y uses" : "ies use"} an alternative definition with no crosswalk: add a crosswalk from the literature, or analyse them separately.`);
  for (const c of g.crosswalks || []) if (c.source === "paired" && c.k < 3) amber.push(`The crosswalk for "${c.label}" rests on ${c.k === 1 ? "only one study" : "only two studies"} reporting both definitions: compare it with published estimates, and run a sensitivity analysis without the adjusted studies.`);
  const nStudies = nSt;
  if (nStudies < k) info.push(`${k} comparisons from ${nStudies} studies: some studies contribute several comparisons, so a three-level model (comparisons within studies) is used to avoid double-counting.`);
  const assumedR = used.filter((x) => (x.flags || []).some((f) => /within-participant correlation not reported/.test(f))).length;
  if (assumedR) amber.push(`${assumedR} crossover result${assumedR === 1 ? "" : "s"} used an assumed within-participant correlation of 0.5: run sensitivity analyses with 0.3 and 0.7.`);
  const cw = used.filter((x) => x.crosswalked).length;
  if (cw) info.push(`${cw} stud${cw === 1 ? "y was" : "ies were"} adjusted to the reference definition by crosswalk.`);
  const high = used.filter((x) => /high|serious|critical|poor|exclude/i.test(x.rob || "")).length;
  if (high && high / k > 0.5) amber.push(`${high} of ${k} studies are at high risk of bias: consider a sensitivity analysis restricted to lower risk.`);
  if (g.window === "Time point not stated") amber.push("Time points weren't recorded for these results: check them before pooling.");
  if (g.measure === "SMD") info.push("Studies used different scales or units that can't be converted, so the standardised mean difference (Hedges' g) is recommended.");
  const unusable = g.rows.filter((x) => x.error).length;
  if (unusable) info.push(`${unusable} result${unusable === 1 ? " is" : "s are"} missing data needed for pooling (see the rows marked in red).`);
  const level = red.length ? "red" : amber.length ? "amber" : "green";
  const recommend =
    level === "red"
      ? "Narrative synthesis (structured, e.g. SWiM) for this outcome."
      : `Random-effects meta-analysis (REML${k < 5 ? " with Hartung-Knapp" : ""}) of ${g.measure === "MD" ? "the mean difference" : g.measure === "SMD" ? "the standardised mean difference (Hedges' g)" : g.measure === "Proportion (logit)" ? "logit-transformed proportions" : g.measure === "Correlation (Fisher's z)" ? "Fisher's z-transformed correlations" : g.measure === "Incidence rate (log)" ? "log incidence rates" : g.measure === "Mean" ? "means" : g.measure === "Standardised mean change" ? "the standardised mean change" : g.measure === "RR" ? "the risk ratio" : g.measure === "OR" ? "the odds ratio" : g.measure === "RD" ? "the risk difference" : `the ${g.measure}`}.`;
  return { level, k, studies: nSt, reasons: [...red, ...amber], info, recommend };
}

// ---------------- the outcome dictionary as saved in the review's settings
const s = (x, n) => String(x ?? "").trim().slice(0, n);
export function cleanDict(b = {}) {
  const outcomes = (Array.isArray(b.outcomes) ? b.outcomes : []).slice(0, 80).map((o, i) => {
    const kind = ["continuous", "dichotomous", "proportion", "effect", "correlation", "rate", "mean", "change"].includes(o?.kind) ? o.kind : "continuous";
    const unitGroup = UNIT_GROUPS[o?.unitGroup] ? o.unitGroup : "";
    const defs = (Array.isArray(o?.definitions) ? o.definitions : []).slice(0, 12).map((d, j) => ({ key: s(d?.key, 30).replace(/[^a-z0-9_-]/gi, "") || `d${j + 1}`, label: s(d?.label, 120), reference: !!d?.reference })).filter((d) => d.label);
    if (defs.length && !defs.some((d) => d.reference)) defs[0].reference = true;
    if (defs.filter((d) => d.reference).length > 1) defs.forEach((d, j) => (d.reference = j === defs.findIndex((x) => x.reference)));
    const crosswalks = {};
    for (const d of defs) {
      const c = o?.crosswalks?.[d.key];
      if (!d.reference && c && Number.isFinite(Number(c.delta)) && Number(c.se) > 0) crosswalks[d.key] = { delta: Number(c.delta), se: Number(c.se), note: s(c.note, 300) };
    }
    return {
      key: s(o?.key, 30).replace(/[^a-z0-9_-]/gi, "") || `o${i + 1}`,
      name: s(o?.name, 120) || `Outcome ${i + 1}`,
      synonyms: [...new Set((Array.isArray(o?.synonyms) ? o.synonyms : []).map((x) => s(x, 120)).filter(Boolean))].slice(0, 30),
      kind,
      unitGroup,
      unit: s(o?.unit, 60),
      effect: s(o?.effect, 10),
      higherIsBetter: o?.higherIsBetter === undefined ? null : !!o.higherIsBetter,
      definitions: defs,
      crosswalks,
      ...(kind === "effect"
        ? {
            convert: {
              on: !!o?.convert?.on,
              frequency: ["rare", "common"].includes(o?.convert?.frequency) ? o.convert.frequency : "",
              baselineRisk: Number(o?.convert?.baselineRisk) > 0 && Number(o?.convert?.baselineRisk) < 100 ? Number(o.convert.baselineRisk) : null,
            },
          }
        : {}),
    };
  });
  const seen = new Set();
  for (const o of outcomes) {
    while (seen.has(o.key)) o.key += "_";
    seen.add(o.key);
  }
  const windows = (Array.isArray(b.windows) ? b.windows : []).slice(0, 10).map((w) => ({ label: s(w?.label, 60), upToWeeks: w?.upToWeeks === null || w?.upToWeeks === "" || w?.upToWeeks === undefined ? null : Number(w.upToWeeks) })).filter((w) => w.label && (w.upToWeeks === null || Number.isFinite(w.upToWeeks)));
  windows.sort((a, b) => (a.upToWeeks ?? Infinity) - (b.upToWeeks ?? Infinity));
  return { outcomes, windows: windows.length ? windows : DEFAULT_WINDOWS };
}
// Literature crosswalk entered as an odds ratio (alternative vs reference) with its 95% CI -> logit shift and SE.
export function crosswalkFromOR(or, lo, hi) {
  if (!(or > 0 && lo > 0 && hi > lo)) return null;
  return { delta: Math.log(or), se: (Math.log(hi) - Math.log(lo)) / (2 * Z975) };
}

// ---------------- reports of the same study
const REG = /\b(NCT\d{8}|PACTR\d{15}|ISRCTN\d{8}|CTRI\/\d{4}\/\d{2,3}\/\d{6}|ChiCTR[-A-Z0-9]{6,20}|ACTRN\d{14}|DRKS\d{8}|IRCT\d{8,20}N\d{1,3}|EUCTR\d{4}-\d{6}-\d{2}|KCT\d{7}|JPRN-[A-Z]+\d{5,10}|TCTR\d{11}|SLCTR\/\d{4}\/\d{3}|CRD\d{11})\b/gi;
export function registrations(text) {
  return [...new Set((String(text || "").match(REG) || []).map((x) => x.toUpperCase()))];
}
const words = (t) => new Set(String(t || "").toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 3));
export function titleSimilarity(a, b) {
  const A = words(a);
  const B = words(b);
  if (!A.size || !B.size) return 0;
  let inter = 0;
  for (const w of A) if (B.has(w)) inter++;
  return inter / (A.size + B.size - inter);
}
// Suggest which included records are reports of the same study: same trial registration number, or similar titles with
// the same first author. records: [{ id, title, abstract, keywords, authors, year }]
export function suggestLinks(records) {
  const out = [];
  const regs = records.map((r) => registrations([r.title, r.abstract, r.keywords].join(" ")));
  const first = (r) => String(r.authors || "").split(/[;,]/)[0].trim().toLowerCase();
  for (let i = 0; i < records.length; i++)
    for (let j = i + 1; j < records.length; j++) {
      const shared = regs[i].filter((x) => regs[j].includes(x));
      const sim = titleSimilarity(records[i].title, records[j].title);
      const sameAuthor = first(records[i]) && first(records[i]) === first(records[j]);
      if (shared.length) out.push({ a: records[i].id, b: records[j].id, why: `same registration number ${shared.join(", ")}`, strength: "strong" });
      else if (sim >= 0.6 && sameAuthor) out.push({ a: records[i].id, b: records[j].id, why: `same first author and similar titles (${Math.round(sim * 100)}% of words shared)`, strength: "possible" });
    }
  return out;
}
