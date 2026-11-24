// Jesse (2026-11-24): converting between ratio measures (OR, RR, HR, IRR) so that studies reporting different ratios
// can be pooled, with each conversion recorded and a sensitivity analysis without the converted studies.
//
// Every conversion goes through the risk ratio:  source -> RR -> target.  The point estimate and both 95% CI limits
// are passed through the same (increasing) function, and the SE is taken from the converted CI on the log scale.
//
// With the baseline risk p0 (the outcome's cumulative risk in the reference, i.e. unexposed or control, group over
// follow-up) known, from the study or set for the outcome:
//   OR -> RR   RR = OR / (1 - p0 + p0 x OR)                          Zhang & Yu, JAMA 1998
//   RR -> OR   OR = RR (1 - p0) / (1 - RR x p0)                      (the same relation, inverted)
//   HR -> RR   RR = (1 - (1 - p0)^HR) / p0                           proportional hazards over the same follow-up
//   RR -> HR   HR = ln(1 - RR x p0) / ln(1 - p0)                     (the same relation, inverted)
// Without it, by how common the outcome is (set by the review lead for the outcome):
//   rare (< 10% in the reference group): OR ≈ RR ≈ HR                  VanderWeele 2020; Cochrane Handbook ch. 6
//   common (>= 10%):  RR ≈ sqrt(OR);  RR ≈ (1 - 0.5^sqrt(HR)) / (1 - 0.5^sqrt(1/HR))   VanderWeele, Biometrics 2020
// IRR is treated as an HR (constant hazard), and flagged.

export const RATIOS = ["OR", "RR", "HR", "IRR"];
const Z = 1.959963984540054;

function toRR(t, x, p0, freq) {
  if (t === "RR") return { v: x, how: null };
  if (t === "OR") {
    if (p0 != null) return { v: x / (1 - p0 + p0 * x), how: "zhang" };
    if (freq === "rare") return { v: x, how: "rare" };
    return { v: Math.sqrt(x), how: "vw" };
  }
  // HR (and IRR)
  if (p0 != null) return { v: (1 - Math.pow(1 - p0, x)) / p0, how: "ph" };
  if (freq === "rare") return { v: x, how: "rare" };
  return { v: (1 - Math.pow(0.5, Math.sqrt(x))) / (1 - Math.pow(0.5, Math.sqrt(1 / x))), how: "vw" };
}
// the common-outcome HR -> RR formula has no closed-form inverse: solve it (it increases with HR)
function hrFromRRcommon(rr) {
  const f = (h) => (1 - Math.pow(0.5, Math.sqrt(h))) / (1 - Math.pow(0.5, Math.sqrt(1 / h)));
  let lo = Math.log(1e-6);
  let hi = Math.log(1e6);
  for (let i = 0; i < 200; i++) {
    const mid = (lo + hi) / 2;
    if (f(Math.exp(mid)) < rr) lo = mid;
    else hi = mid;
  }
  return Math.exp((lo + hi) / 2);
}
function fromRR(t, rr, p0, freq) {
  if (t === "RR") return { v: rr, how: null };
  if (t === "OR") {
    if (p0 != null) return rr * p0 >= 1 ? { error: true } : { v: (rr * (1 - p0)) / (1 - rr * p0), how: "zhang" };
    if (freq === "rare") return { v: rr, how: "rare" };
    return { v: rr * rr, how: "vw" };
  }
  if (p0 != null) return rr * p0 >= 1 ? { error: true } : { v: Math.log(1 - rr * p0) / Math.log(1 - p0), how: "ph" };
  if (freq === "rare") return { v: rr, how: "rare" };
  return { v: hrFromRRcommon(rr), how: "vw" };
}

const METHOD = {
  zhang: "with the reference-group risk (Zhang & Yu 1998)",
  ph: "with the reference-group risk, assuming proportional hazards over follow-up",
  rare: "rare outcome (< 10%): the ratios are taken as approximately equal",
  vw: "common outcome (≥ 10%), risk not known: VanderWeele's square-root approximation (2020)",
};
export const CONVERT_CITE = {
  zhang: "Zhang J, Yu KF. What's the relative risk? A method of correcting the odds ratio in cohort studies of common outcomes. JAMA 1998;280:1690-1.",
  vw: "VanderWeele TJ. Optimal approximate conversions of odds ratios and hazard ratios to risk ratios. Biometrics 2020;76:746-52.",
  rare: "VanderWeele TJ. Optimal approximate conversions of odds ratios and hazard ratios to risk ratios. Biometrics 2020;76:746-52 (rare outcomes: OR ≈ HR ≈ RR); Cochrane Handbook for Systematic Reviews of Interventions, chapter 6.",
  ph: "VanderWeele TJ. Optimal approximate conversions of odds ratios and hazard ratios to risk ratios. Biometrics 2020;76:746-52 (RR = (1 − (1 − p0)^HR) / p0 under proportional hazards).",
};

// One reported ratio (on the natural scale, with its 95% CI) to the target ratio.
// opts: { p0: 0-1 or null, freq: "rare" | "common" | "" }
// -> { es (log), se, lo, hi, est (natural), how: [...], text } or { error }
export function convertRatio(from, to, est, lo, hi, { p0 = null, freq = "" } = {}) {
  const src = from === "IRR" ? "HR" : from;
  const dst = to === "IRR" ? "HR" : to;
  if (!RATIOS.includes(from) || !RATIOS.includes(to)) return { error: `${from} can't be converted to ${to}` };
  if (p0 != null && !(p0 > 0 && p0 < 1)) p0 = null;
  if (src !== dst && p0 == null && freq !== "rare" && freq !== "common")
    return { error: `${from} can't be converted to ${to} without knowing how common the outcome is: enter the reference group's risk for this study, or set the outcome as rare or common in Harmonise` };
  const one = (x) => {
    const a = toRR(src, x, p0, freq);
    const b = fromRR(dst, a.v, p0, freq);
    return b.error || !(b.v > 0) || !Number.isFinite(b.v) ? null : { v: b.v, how: [a.how, b.how].filter(Boolean) };
  };
  const [m, l, h] = [est, lo, hi].map(one);
  if (!m || !l || !h) return { error: `the ${from} can't be converted to ${to} with a reference-group risk of ${Math.round(p0 * 1000) / 10}% (the converted risk would exceed 100%)` };
  const how = [...new Set(m.how)];
  const se = (Math.log(h.v) - Math.log(l.v)) / (2 * Z);
  return {
    es: Math.log(m.v),
    se: se > 0 ? se : 1e-6,
    est: m.v,
    lo: l.v,
    hi: h.v,
    how,
    text: from === to ? "" : `${from} ${r3(est)} (${r3(lo)} to ${r3(hi)}) → ${to} ${r3(m.v)} (${r3(l.v)} to ${r3(h.v)}), ${how.length ? how.map((k) => METHOD[k]).join("; ") : "same measure"}${p0 != null ? ` (reference-group risk ${Math.round(p0 * 1000) / 10}%)` : ""}${from === "IRR" || to === "IRR" ? "; incidence rate ratio treated as a hazard ratio (constant hazard)" : ""}`,
  };
}
const r3 = (x) => (Math.abs(x) >= 10 ? x.toFixed(1) : x.toFixed(2));
