// Jesse package 5 (2026-11-24): certainty of evidence (GRADE) and Summary of Findings, from a saved analysis version.
// Jesse SUGGESTS each domain from what it knows; the reviewers decide (GRADE judgements are always theirs).
//  - start: high for randomised trials, low for observational studies
//  - risk of bias: share of the analysis weight from studies at high risk
//  - inconsistency: I² and whether the prediction interval crosses the line of no effect
//  - indirectness: not judged by Jesse (population, intervention, comparator or outcome differ from the question)
//  - imprecision: confidence interval crossing no effect; optimal information size (rule of thumb: 400 participants
//    for continuous outcomes, 300 events for dichotomous)
//  - publication bias: Egger's test when at least 10 studies
//  - upgrading (observational evidence only): large effect; dose-response and plausible confounding are the reviewers'
export const LEVELS = ["Very low", "Low", "Moderate", "High"];
const comparative = (o) => ["continuous", "dichotomous", "effect", "change"].includes(o.kind);
const ratio = (o) => o.scale === "log" && o.kind !== "rate";

export function suggest(res) {
  const o = res.outcome;
  const P = res.pooled;
  const S = res.studies || [];
  const isRand = (d) => /\brct\b|random/i.test(d || "") && !/non-?\s?random|quasi-?\s?random|not random/i.test(d || "");
  const randomised = S.length > 0 && S.every((s) => isRand(s.design));
  const mixed = S.some((s) => isRand(s.design)) && !randomised;
  const start = randomised || mixed ? 4 : 2;
  const out = { start, startWhy: randomised ? "All studies are randomised trials (start high)." : mixed ? "Randomised and non-randomised studies are pooled together (start high; consider rating them separately)." : "Observational / non-randomised studies (start low).", domains: {} };
  // risk of bias
  const w = (s) => s.weight || 0;
  const highW = S.filter((s) => /high|serious|critical|poor|exclude/i.test(s.rob || "")).reduce((a, s) => a + w(s), 0);
  const someW = S.filter((s) => /some concerns|moderate|fair|unclear/i.test(s.rob || "")).reduce((a, s) => a + w(s), 0);
  const noRob = S.filter((s) => !s.rob).length;
  // GRADE rates down when the limitations are serious enough to lower confidence in this result: Jesse suggests it when
  // most of the weight is at high risk; "some concerns" alone is flagged for the reviewers to judge (GRADE 2011, part 4)
  out.domains.rob =
    highW >= 50
      ? { down: highW >= 80 ? 2 : 1, why: `${highW.toFixed(0)}% of the weight comes from studies at high risk of bias.` }
      : highW + someW >= 50
        ? { down: 0, consider: true, why: `${(highW + someW).toFixed(0)}% of the weight comes from studies with some concerns${highW ? " or high risk" : ""} of bias. Rate down if those concerns could plausibly change this result (e.g. unblinded self-reported outcomes); objective outcomes are often not rated down.` }
        : { down: 0, why: `Most of the weight comes from studies at low risk of bias${noRob ? ` (${noRob} stud${noRob === 1 ? "y has" : "ies have"} no judgement yet)` : ""}.` };
  // inconsistency
  const nv = comparative(o) ? 0 : null;
  const piCross = P.piLo != null && nv != null && P.piLo < nv && P.piHi > nv;
  const I2 = P.I2;
  if (P.k < 2) out.domains.inconsistency = { down: 0, why: "Single study: inconsistency can't be assessed." };
  else if (I2 >= 0.75 && piCross) out.domains.inconsistency = { down: 2, why: `Considerable heterogeneity (I² = ${(I2 * 100).toFixed(0)}%) and the prediction interval includes effects in both directions.` };
  else if (I2 >= 0.5 || piCross) out.domains.inconsistency = { down: 1, why: `${I2 >= 0.5 ? `Substantial heterogeneity (I² = ${(I2 * 100).toFixed(0)}%)` : `I² = ${(I2 * 100).toFixed(0)}%`}${piCross ? "; the prediction interval includes no effect" : ""}.` };
  else out.domains.inconsistency = { down: 0, why: `Little heterogeneity (I² = ${(I2 * 100).toFixed(0)}%).` };
  out.domains.indirectness = { down: 0, why: "Judge whether the populations, interventions, comparators or outcomes differ from your review question." };
  // imprecision
  const crosses = nv != null && P.lo < nv && P.hi > nv;
  // participants: crossover comparisons count each person once; several comparisons from one study count the study's
  // largest comparison (they usually share participants), unless they were analysed as independent subgroups
  const nOf = (s) => s.n || (s.events ? (s.events[1] || 0) + (s.events[3] || 0) : 0);
  const byStudy = new Map();
  for (const s of S) {
    const id = s.study ?? s.label;
    byStudy.set(id, res.nesting === "independent" ? (byStudy.get(id) || 0) + nOf(s) : Math.max(byStudy.get(id) || 0, nOf(s)));
  }
  const n = [...byStudy.values()].reduce((a, b) => a + b, 0);
  out.studies = byStudy.size;
  const events = S.reduce((a, s) => a + (s.events ? (s.events[0] || 0) + (s.events[2] || 0) : 0), 0);
  const small = o.kind === "dichotomous" ? events > 0 && events < 300 : n > 0 && n < 400;
  const why = [crosses ? "the 95% CI includes no effect" : null, small ? (o.kind === "dichotomous" ? `only ${events} events (fewer than about 300)` : `only ${n} participants (fewer than about 400)`) : null].filter(Boolean);
  // the optimal-information-size rule of thumb matters when the CI is borderline; a CI clearly away from no effect with a
  // small sample is flagged for judgement (does the CI include effects too small to matter?)
  out.domains.imprecision = crosses
    ? { down: small ? 2 : 1, why: `Imprecise: ${why.join("; ")}.` }
    : small
      ? { down: 0, consider: true, why: `The 95% CI excludes no effect, but the evidence is below the optimal information size (${why.filter((w) => !/CI/.test(w)).join("")}). Rate down only if the CI includes effects too small to matter.` }
      : { down: 0, why: "The confidence interval excludes no effect and the sample is adequate." };
  // publication bias
  out.domains.pubbias =
    P.k >= 10 && res.egger
      ? res.egger.p < 0.1
        ? { down: 1, why: `Funnel plot asymmetry (Egger's test p = ${res.egger.p.toFixed(3)}).` }
        : { down: 0, why: `No clear funnel plot asymmetry (Egger's test p = ${res.egger.p.toFixed(3)}).` }
      : { down: 0, why: `Fewer than 10 studies: small-study effects can't be tested reliably; consider whether unpublished studies are likely.` };
  // upgrading (observational evidence only)
  out.up = { large: 0, dose: 0, confounding: 0 };
  out.upWhy = "";
  if (start === 2 && ratio(o) && Number.isFinite(P.est)) {
    const r = Math.exp(Math.abs(P.est));
    const lower = Math.exp(Math.min(Math.abs(P.lo), Math.abs(P.hi)));
    if (r >= 5 && lower >= 2) (out.up.large = 2), (out.upWhy = "Very large effect (ratio of 5 or more).");
    else if (r >= 2 && !crosses) (out.up.large = 1), (out.upWhy = "Large effect (ratio of 2 or more).");
  }
  out.participants = n || null;
  out.events = events || null;
  return out;
}
export function certainty(start, downs, ups) {
  const v = start - downs.reduce((a, b) => a + (Number(b) || 0), 0) + ups.reduce((a, b) => a + (Number(b) || 0), 0);
  return LEVELS[Math.max(0, Math.min(3, v - 1))];
}

// Absolute effects for the Summary of Findings (dichotomous outcomes): assumed comparator risk = median of the
// studies' control-group risks; corresponding risk from the pooled RR or OR.
export function absolute(res) {
  const o = res.outcome;
  const P = res.pooled;
  if (!(o.kind === "dichotomous" || (o.kind === "effect" && /OR|RR/.test(o.measure)))) return null;
  const risks = (res.studies || []).map((s) => (s.events && s.events[3] > 0 ? s.events[2] / s.events[3] : null)).filter((x) => x != null).sort((a, b) => a - b);
  if (!risks.length) return null;
  const acr = risks.length % 2 ? risks[(risks.length - 1) / 2] : (risks[risks.length / 2 - 1] + risks[risks.length / 2]) / 2;
  const m = o.measure;
  const conv = (x) => {
    if (m === "RD") return acr + x;
    const e = Math.exp(x);
    return /OR/.test(m) ? (acr * e) / (1 - acr + acr * e) : Math.min(1, acr * e);
  };
  const per = (x) => Math.round(x * 1000);
  return { assumed: per(acr), corresponding: per(conv(P.est)), difference: per(conv(P.est) - acr), lo: per(Math.min(conv(P.lo), conv(P.hi)) - acr), hi: per(Math.max(conv(P.lo), conv(P.hi)) - acr) };
}
