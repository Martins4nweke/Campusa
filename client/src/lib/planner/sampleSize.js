// Study planner (2026-11-23): sample-size calculators. Each one has its fields (with a "why" note for learning), the
// calculation with its working shown, a paragraph to adapt for a proposal (future tense) or manuscript (past tense),
// its reference and what reviewers usually ask. Power mode works for every calculator with a power field: the power
// is found by bisection so that the formula gives the sample you have.
import { qnorm, pnorm, powerF } from "./stats.js";

const up = Math.ceil;
const r2 = (x) => Math.round(x * 100) / 100;
const r3 = (x) => Math.round(x * 1000) / 1000;
const zA = (v) => qnorm(1 - (v.sided === "one" ? v.alpha : v.alpha / 2));
const zB = (v) => qnorm(v.power / 100);
const pc = (x) => `${r2(x * 100)}%`;
const T = (tense, fut, past) => (tense === "past" ? past : fut);

// The calculator's name, cited in every write-up like any statistical software (owner's choice, 2026-11-23).
export const SOFTWARE = { name: "Innokoye", version: "1.0", cite: "Innokoye sample size calculator, version 1.0 [software]. Varsitor Study Planner; 2026." };

// Shared fields.
const ALPHA = { k: "alpha", label: "Significance level (α)", type: "select", def: 0.05, options: [[0.05, "0.05"], [0.01, "0.01"], [0.1, "0.10"]], why: "The chance of a false positive you accept. 0.05 is the convention in health research." };
const SIDED = { k: "sided", label: "Test", type: "select", def: "two", options: [["two", "Two-sided"], ["one", "One-sided"]], why: "Two-sided unless the difference can only go one way and the other direction would not matter. Reviewers usually expect two-sided." };
const POWER = { k: "power", label: "Power (%)", def: 80, min: 50, max: 99, why: "The chance of detecting the difference if it is real. 80% is the usual minimum; 90% is stronger." };
const DROP = { k: "dropout", label: "Expected drop-out / non-response (%)", def: 10, min: 0, max: 60, why: "Recruit more so that enough remain for analysis. Base it on similar studies in your setting." };
const CONF = { k: "conf", label: "Confidence level", type: "select", def: 95, options: [[95, "95%"], [99, "99%"], [90, "90%"]], why: "95% is the convention." };
const zC = (v) => qnorm(1 - (1 - v.conf / 100) / 2);

export const CALCS = [
  // ---------------- comparing groups
  {
    key: "two_means", group: "Compare groups", label: "Compare 2 means",
    when: "Two independent groups, outcome is a number (e.g. blood pressure, pain score).",
    fields: [
      { k: "d", label: "Difference to detect", def: 5, why: "The smallest difference that would matter clinically (minimal clinically important difference), from literature or experts - not the difference you hope for." },
      { k: "sd", label: "Standard deviation", def: 10, why: "How spread out the outcome is, from a similar published study or a pilot. Cite where it came from." },
      { k: "ratio", label: "Allocation ratio (group 2 : group 1)", def: 1, why: "1 = equal groups, the most efficient choice." },
      ALPHA, SIDED, POWER, DROP,
    ],
    calc(v) {
      const k = v.ratio || 1, za = zA(v), zb = zB(v);
      const n1 = (1 + 1 / k) * ((za + zb) ** 2 * v.sd ** 2) / v.d ** 2;
      return {
        groups: [up(n1), up(n1 * k)],
        steps: [
          `n₁ = (1 + 1/k) × (Zα + Zβ)² × σ² / d²`,
          `= (1 + 1/${k}) × (${r3(za)} + ${r3(zb)})² × ${v.sd}² / ${v.d}² = ${r2(n1)} → ${up(n1)}${k !== 1 ? `; n₂ = ${k} × n₁ = ${up(n1 * k)}` : " per group"}`,
          `Effect size (Cohen's d) = ${v.d} / ${v.sd} = ${r2(v.d / v.sd)} (${v.d / v.sd >= 0.8 ? "large" : v.d / v.sd >= 0.5 ? "medium" : "small"}).`,
        ],
      };
    },
    write: (v, r, t) => `The sample size ${T(t, "was", "was")} calculated to detect a difference of ${v.d} in the mean [outcome] between the two groups, assuming a standard deviation of ${v.sd} [Author, year], with ${v.power}% power at a ${v.sided === "one" ? "one" : "two"}-sided significance level of ${v.alpha}. This gave ${r.groups[0]}${r.groups[0] !== r.groups[1] ? ` and ${r.groups[1]}` : ""} participants per group; allowing for ${v.dropout}% drop-out, ${r.recruit} participants ${T(t, "will be", "were")} recruited.`,
    ref: "Chow SC, Shao J, Wang H. Sample Size Calculations in Clinical Research. 2nd ed. Chapman & Hall/CRC; 2008.",
    asks: ["Where did the standard deviation come from?", "Why is this difference clinically important?", "Is the drop-out allowance realistic for your setting?"],
  },
  {
    key: "paired", group: "Compare groups", label: "Paired / pre-post (1 group)",
    when: "The same people measured twice (before and after), outcome is a number.",
    fields: [
      { k: "d", label: "Mean change to detect", def: 5, why: "The smallest change that would matter clinically." },
      { k: "sdd", label: "SD of the change", def: 8, why: "The SD of the before-after differences (not of the raw scores), from a similar study. If only the SD of scores is known, SD of change ≈ SD × √(2(1 − r))." },
      ALPHA, SIDED, POWER, DROP,
    ],
    calc(v) {
      const za = zA(v), zb = zB(v);
      const n = ((za + zb) ** 2 * v.sdd ** 2) / v.d ** 2;
      return { groups: [up(n)], steps: [`n = (Zα + Zβ)² × σd² / d²`, `= (${r3(za)} + ${r3(zb)})² × ${v.sdd}² / ${v.d}² = ${r2(n)} → ${up(n)}`] };
    },
    write: (v, r, t) => `A sample of ${r.groups[0]} participants ${T(t, "is", "was")} required to detect a mean change of ${v.d} in [outcome] (SD of change ${v.sdd} [Author, year]) with ${v.power}% power at a significance level of ${v.alpha}. Allowing for ${v.dropout}% drop-out, ${r.recruit} participants ${T(t, "will be", "were")} recruited.`,
    ref: "Chow SC, Shao J, Wang H. Sample Size Calculations in Clinical Research. 2nd ed. Chapman & Hall/CRC; 2008.",
    asks: ["Is the SD for the change, not for the scores?", "Without a control group, how will you rule out other causes of the change?"],
  },
  {
    key: "two_props", group: "Compare groups", label: "Compare 2 proportions",
    when: "Two independent groups, outcome is yes/no (e.g. controlled BP or not).",
    fields: [
      { k: "p1", label: "Expected proportion, group 1 (%)", def: 40, why: "From the literature for the control / usual-care group." },
      { k: "p2", label: "Expected proportion, group 2 (%)", def: 60, why: "The smallest improvement worth detecting." },
      ALPHA, SIDED, POWER, DROP,
    ],
    calc(v) {
      const p1 = v.p1 / 100, p2 = v.p2 / 100, pb = (p1 + p2) / 2, za = zA(v), zb = zB(v);
      const n = (za * Math.sqrt(2 * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + p2 * (1 - p2))) ** 2 / (p1 - p2) ** 2;
      return { groups: [up(n), up(n)], steps: [`n = [Zα√(2p̄q̄) + Zβ√(p₁q₁ + p₂q₂)]² / (p₁ − p₂)²,  p̄ = (p₁ + p₂)/2 = ${r3(pb)}`, `= [${r3(za)}√(2×${r3(pb)}×${r3(1 - pb)}) + ${r3(zb)}√(${p1}×${r3(1 - p1)} + ${p2}×${r3(1 - p2)})]² / (${p1} − ${p2})² = ${r2(n)} → ${up(n)} per group`] };
    },
    write: (v, r, t) => `Assuming that ${v.p1}% of the [control] group and ${v.p2}% of the [intervention] group achieve [outcome] [Author, year], ${r.groups[0]} participants per group ${T(t, "are", "were")} required for ${v.power}% power at a ${v.sided === "one" ? "one" : "two"}-sided significance level of ${v.alpha}. Allowing for ${v.dropout}% drop-out, the total sample ${T(t, "will be", "was")} ${r.recruit}.`,
    ref: "Fleiss JL, Levin B, Paik MC. Statistical Methods for Rates and Proportions. 3rd ed. Wiley; 2003.",
    asks: ["Where does the control-group proportion come from?", "Is the expected improvement realistic?"],
  },
  {
    key: "anova", group: "Compare groups", label: "Compare 3 or more groups (ANOVA)",
    when: "Three or more independent groups, outcome is a number.",
    fields: [
      { k: "k", label: "Number of groups", def: 3, min: 3, max: 10 },
      { k: "f", label: "Effect size (Cohen's f)", def: 0.25, why: "0.10 small, 0.25 medium, 0.40 large (Cohen). Better: work it out from expected group means and SD (f = SD of the group means / within-group SD)." },
      { ...ALPHA }, POWER, DROP,
    ],
    calc(v) {
      let per = 2;
      while (powerF(v.f * v.f * per * v.k, v.k - 1, per * v.k - v.k, v.alpha) < v.power / 100 && per < 1e5) per++;
      const N = per * v.k;
      return { groups: Array(v.k).fill(per), steps: [`Noncentrality λ = f² × N; the smallest N with power ≥ ${v.power}% in an F test with ${v.k - 1} and N − ${v.k} degrees of freedom.`, `N = ${N} → ${per} per group (λ = ${r2(v.f * v.f * N)}).`] };
    },
    write: (v, r, t) => `For a one-way ANOVA comparing ${v.k} groups, a total of ${r.analysed} participants (${r.groups[0]} per group) ${T(t, "is", "was")} required to detect a ${v.f >= 0.4 ? "large" : v.f >= 0.25 ? "medium" : "small"} effect (Cohen's f = ${v.f}) with ${v.power}% power at α = ${v.alpha}. Allowing for ${v.dropout}% drop-out, ${r.recruit} participants ${T(t, "will be", "were")} recruited.`,
    ref: "Cohen J. Statistical Power Analysis for the Behavioral Sciences. 2nd ed. Lawrence Erlbaum; 1988.",
    asks: ["Why this effect size? (A study-based estimate is stronger than Cohen's conventions.)"],
  },
  {
    key: "noninf_means", group: "Compare groups", label: "Non-inferiority / equivalence (means)",
    when: "Showing a new treatment is not worse (or about the same) than the standard, outcome is a number.",
    fields: [
      { k: "kind", label: "Type", type: "select", def: "ni", options: [["ni", "Non-inferiority"], ["eq", "Equivalence"]] },
      { k: "margin", label: "Margin", def: 3, why: "The largest difference you would still call 'not worse'. Must be justified clinically and set before the study." },
      { k: "diff", label: "Expected true difference", def: 0, why: "Usually 0 (the treatments are expected to be equal)." },
      { k: "sd", label: "Standard deviation", def: 10 },
      { k: "alpha", label: "Significance level (one-sided)", type: "select", def: 0.025, options: [[0.025, "0.025"], [0.05, "0.05"]] },
      POWER, DROP,
    ],
    calc(v) {
      const za = qnorm(1 - v.alpha);
      const zb = v.kind === "eq" ? qnorm(1 - (1 - v.power / 100) / 2) : zB(v);
      const gap = v.margin - Math.abs(v.diff);
      const n = (2 * (za + zb) ** 2 * v.sd ** 2) / gap ** 2;
      return { groups: [up(n), up(n)], steps: [`n = 2(Z${"α"} + Z${v.kind === "eq" ? "β/2" : "β"})² σ² / (margin − |difference|)²`, `= 2(${r3(za)} + ${r3(zb)})² × ${v.sd}² / (${v.margin} − ${Math.abs(v.diff)})² = ${r2(n)} → ${up(n)} per group`] };
    },
    write: (v, r, t) => `With a ${v.kind === "eq" ? "equivalence" : "non-inferiority"} margin of ${v.margin} [units], chosen because [clinical justification], a standard deviation of ${v.sd} [Author, year], an expected difference of ${v.diff}, a one-sided α of ${v.alpha} and ${v.power}% power, ${r.groups[0]} participants per group ${T(t, "are", "were")} required (${r.recruit} in total after allowing for ${v.dropout}% drop-out).`,
    ref: "Julious SA. Sample sizes for clinical trials with normal data. Stat Med. 2004;23(12):1921-86.",
    asks: ["How was the margin justified?", "Will you analyse per protocol as well as intention-to-treat?"],
  },
  // ---------------- one group / surveys
  {
    key: "one_prop", group: "Describe one group", label: "Prevalence / one proportion (Cochran)",
    when: "Estimating how common something is (prevalence, knowledge level, coverage) in a survey.",
    fields: [
      { k: "p", label: "Expected proportion (%)", def: 50, why: "From a previous study in a similar population. 50% gives the largest (safest) sample when nothing is known." },
      { k: "e", label: "Margin of error (± %)", def: 5, why: "How precise the estimate must be. 5% is common; use a smaller margin when the proportion is small (e.g. ±1–2% for a prevalence of 5%)." },
      CONF,
      { k: "N", label: "Population size (optional)", def: "", why: "Only if the whole population is small and known (e.g. 600 nurses in one hospital). Leave blank otherwise." },
      { ...DROP, label: "Expected non-response (%)" },
    ],
    calc(v) {
      const z = zC(v), p = v.p / 100, e = v.e / 100;
      const n0 = (z * z * p * (1 - p)) / (e * e);
      const steps = [`n₀ = Z² × p(1 − p) / e² = ${r3(z)}² × ${p} × ${r3(1 - p)} / ${e}² = ${r2(n0)} → ${up(n0)}`];
      let n = n0;
      if (v.N) {
        n = n0 / (1 + (n0 - 1) / v.N);
        steps.push(`Finite population correction: n = n₀ / (1 + (n₀ − 1)/N) = ${r2(n0)} / (1 + ${r2(n0 - 1)}/${v.N}) = ${r2(n)} → ${up(n)}`);
      }
      return { groups: [up(n)], steps };
    },
    write: (v, r, t) => `The sample size ${T(t, "was", "was")} calculated with Cochran's formula, n = Z²p(1 − p)/e², using an expected proportion of ${v.p}% [Author, year], a ${v.conf}% confidence level and a margin of error of ±${v.e}%${v.N ? `, with a finite population correction for a population of ${v.N}` : ""}. This gave ${r.groups[0]}; allowing for ${v.dropout}% non-response, ${r.recruit} participants ${T(t, "will be", "were")} sampled.`,
    ref: "Cochran WG. Sampling Techniques. 3rd ed. Wiley; 1977.",
    asks: ["Where does the expected proportion come from?", "Is ±5% precise enough for a small prevalence?", "If you sample clusters (wards, villages), did you multiply by a design effect?"],
  },
  {
    key: "yamane", group: "Describe one group", label: "Yamane (known population)",
    when: "A survey of a known, finite population. Common in Nigerian theses, but see the note.",
    fields: [
      { k: "N", label: "Population size", def: 1200 },
      { k: "e", label: "Margin of error (± %)", def: 5 },
      { ...DROP, label: "Expected non-response (%)" },
    ],
    calc(v) {
      const e = v.e / 100, n = v.N / (1 + v.N * e * e);
      return { groups: [up(n)], steps: [`n = N / (1 + N e²) = ${v.N} / (1 + ${v.N} × ${e}²) = ${r2(n)} → ${up(n)}`], note: "Yamane's formula assumes 95% confidence and p = 50%. Many reviewers prefer Cochran's formula with a finite population correction, which shows these assumptions." };
    },
    write: (v, r, t) => `Using Yamane's formula, n = N/(1 + Ne²), for a population of ${v.N} and a margin of error of ${v.e}%, the minimum sample ${T(t, "is", "was")} ${r.groups[0]}. Allowing for ${v.dropout}% non-response, ${r.recruit} participants ${T(t, "will be", "were")} sampled.`,
    ref: "Yamane T. Statistics: An Introductory Analysis. 2nd ed. Harper and Row; 1967.",
    asks: ["Why Yamane and not Cochran with a finite population correction?"],
  },
  {
    key: "one_mean", group: "Describe one group", label: "Estimate a mean",
    when: "Estimating an average (e.g. mean BMI, mean score) with a chosen precision.",
    fields: [
      { k: "sd", label: "Standard deviation", def: 4, why: "From a similar study." },
      { k: "e", label: "Margin of error (± units)", def: 1, why: "How close to the true mean the estimate must be." },
      CONF, { ...DROP, label: "Expected non-response (%)" },
    ],
    calc(v) {
      const z = zC(v), n = (z * v.sd / v.e) ** 2;
      return { groups: [up(n)], steps: [`n = (Z × σ / e)² = (${r3(z)} × ${v.sd} / ${v.e})² = ${r2(n)} → ${up(n)}`] };
    },
    write: (v, r, t) => `To estimate the mean [outcome] within ±${v.e} [units] with ${v.conf}% confidence, assuming a standard deviation of ${v.sd} [Author, year], ${r.groups[0]} participants ${T(t, "are", "were")} required; allowing for ${v.dropout}% non-response, ${r.recruit} ${T(t, "will be", "were")} sampled.`,
    ref: "Cochran WG. Sampling Techniques. 3rd ed. Wiley; 1977.",
    asks: ["Where does the SD come from?"],
  },
  // ---------------- relationships
  {
    key: "correlation", group: "Relationships", label: "Correlation",
    when: "The relationship between two numeric variables (Pearson or Spearman).",
    fields: [{ k: "r", label: "Expected correlation (r)", def: 0.3, why: "From a similar study. 0.1 small, 0.3 medium, 0.5 large." }, ALPHA, SIDED, POWER, DROP],
    calc(v) {
      const za = zA(v), zb = zB(v), C = 0.5 * Math.log((1 + v.r) / (1 - v.r));
      const n = ((za + zb) / C) ** 2 + 3;
      return { groups: [up(n)], steps: [`C = ½ ln[(1 + r)/(1 − r)] = ${r3(C)} (Fisher's z)`, `n = [(Zα + Zβ) / C]² + 3 = [(${r3(za)} + ${r3(zb)}) / ${r3(C)}]² + 3 = ${r2(n)} → ${up(n)}`] };
    },
    write: (v, r, t) => `To detect a correlation of r = ${v.r} [Author, year] with ${v.power}% power at a ${v.sided === "one" ? "one" : "two"}-sided α of ${v.alpha}, ${r.groups[0]} participants ${T(t, "are", "were")} required (Fisher's z method); allowing for ${v.dropout}% non-response, ${r.recruit} ${T(t, "will be", "were")} recruited.`,
    ref: "Hulley SB, Cummings SR, Browner WS, Grady DG, Newman TB. Designing Clinical Research. 4th ed. Lippincott Williams & Wilkins; 2013.",
    asks: ["Where does the expected r come from?"],
  },
  {
    key: "linreg", group: "Relationships", label: "Multiple linear regression",
    when: "Predicting a numeric outcome from several variables.",
    fields: [
      { k: "m", label: "Number of predictors", def: 5 },
      { k: "f2", label: "Effect size (Cohen's f²)", def: 0.15, why: "0.02 small, 0.15 medium, 0.35 large. From an expected R²: f² = R² / (1 − R²)." },
      { ...ALPHA }, POWER, DROP,
    ],
    calc(v) {
      let N = v.m + 3;
      while (powerF(v.f2 * N, v.m, N - v.m - 1, v.alpha) < v.power / 100 && N < 1e6) N++;
      const green = 50 + 8 * v.m;
      return { groups: [Math.max(N, green)], steps: [`F test of R² with ${v.m} predictors: λ = f² × N; smallest N with power ≥ ${v.power}% is ${N}.`, `Rule of thumb (Green 1991): N ≥ 50 + 8m = ${green}.`, `The larger of the two is used: ${Math.max(N, green)}.`] };
    },
    write: (v, r, t) => `For a multiple linear regression with ${v.m} predictors, a sample of ${r.groups[0]} ${T(t, "is", "was")} required to detect a ${v.f2 >= 0.35 ? "large" : v.f2 >= 0.15 ? "medium" : "small"} effect (f² = ${v.f2}) with ${v.power}% power at α = ${v.alpha}, which also meets Green's rule of N ≥ 50 + 8m. Allowing for ${v.dropout}% non-response, ${r.recruit} participants ${T(t, "will be", "were")} recruited.`,
    ref: "Cohen J. Statistical Power Analysis for the Behavioral Sciences. 2nd ed. 1988; Green SB. How many subjects does it take to do a regression analysis? Multivariate Behav Res. 1991;26(3):499-510.",
    asks: ["Is the number of predictors fixed in advance?"],
  },
  {
    key: "logreg", group: "Relationships", label: "Logistic regression (events per variable)",
    when: "Factors associated with a yes/no outcome; also prediction models.",
    fields: [
      { k: "m", label: "Number of predictor variables (parameters)", def: 6, why: "Count each category of a categorical variable minus one." },
      { k: "p", label: "Expected proportion with the less common outcome (%)", def: 25, why: "From a similar study: the proportion with whichever outcome (yes or no) is rarer." },
      { k: "epv", label: "Events per variable", def: 10, why: "10 is the classic minimum (Peduzzi 1996); 20 is safer. For prediction models use Riley's method." },
      { ...DROP, label: "Expected non-response (%)" },
    ],
    calc(v) {
      const n = (v.epv * v.m) / (v.p / 100);
      return { groups: [up(n)], steps: [`n = EPV × k / p = ${v.epv} × ${v.m} / ${v.p / 100} = ${r2(n)} → ${up(n)}`, `This gives about ${v.epv * v.m} people with the less common outcome.`] };
    },
    write: (v, r, t) => `Following the rule of ${v.epv} events per variable (Peduzzi et al., 1996), with ${v.m} candidate predictors and an expected ${v.p}% with [outcome] [Author, year], a minimum of ${r.groups[0]} participants ${T(t, "is", "was")} required; allowing for ${v.dropout}% non-response, ${r.recruit} ${T(t, "will be", "were")} recruited.`,
    ref: "Peduzzi P, Concato J, Kemper E, Holford TR, Feinstein AR. A simulation study of the number of events per variable in logistic regression analysis. J Clin Epidemiol. 1996;49(12):1373-9.",
    asks: ["How many predictors will actually enter the model?"],
  },
  // ---------------- epidemiological designs
  {
    key: "case_control", group: "Epidemiological designs", label: "Case-control (odds ratio)",
    when: "Cases with the outcome compared with controls without it, looking back at exposure.",
    fields: [
      { k: "p0", label: "Exposure among controls (%)", def: 20, why: "How common the exposure is in people without the outcome, from the literature." },
      { k: "or", label: "Odds ratio to detect", def: 2, why: "The smallest odds ratio worth detecting, from previous studies." },
      { k: "r", label: "Controls per case", def: 1, why: "Up to 4 controls per case adds power; more adds little." },
      ALPHA, POWER, DROP,
    ],
    calc(v) {
      const p0 = v.p0 / 100, p1 = (v.or * p0) / (1 + p0 * (v.or - 1)), r = v.r || 1, pb = (p1 + r * p0) / (1 + r), za = qnorm(1 - v.alpha / 2), zb = zB(v);
      const n = (za * Math.sqrt((1 + 1 / r) * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + (p0 * (1 - p0)) / r)) ** 2 / (p1 - p0) ** 2;
      return { groups: [up(n), up(n * r)], steps: [`Exposure among cases p₁ = OR·p₀ / [1 + p₀(OR − 1)] = ${r3(p1)}`, `n(cases) = [Zα√((1 + 1/r)p̄q̄) + Zβ√(p₁q₁ + p₀q₀/r)]² / (p₁ − p₀)² = ${r2(n)} → ${up(n)}; controls = ${up(n * r)}`] };
    },
    write: (v, r, t) => `Assuming ${v.p0}% exposure among controls [Author, year], ${v.r} control(s) per case, ${v.power}% power and a two-sided α of ${v.alpha}, ${r.groups[0]} cases and ${r.groups[1]} controls ${T(t, "are", "were")} required to detect an odds ratio of ${v.or}. Allowing for ${v.dropout}% non-response, ${r.recruit} participants ${T(t, "will be", "were")} recruited.`,
    ref: "Kelsey JL, Whittemore AS, Evans AS, Thompson WD. Methods in Observational Epidemiology. 2nd ed. Oxford University Press; 1996.",
    asks: ["How will controls be selected so they come from the same population as the cases?"],
  },
  {
    key: "cohort", group: "Epidemiological designs", label: "Cohort (relative risk)",
    when: "Exposed and unexposed people followed to see who develops the outcome.",
    fields: [
      { k: "p0", label: "Outcome among the unexposed (%)", def: 10 },
      { k: "rr", label: "Relative risk to detect", def: 2 },
      { k: "r", label: "Unexposed per exposed", def: 1 },
      ALPHA, POWER, { ...DROP, label: "Expected loss to follow-up (%)", def: 15 },
    ],
    calc(v) {
      const p0 = v.p0 / 100, p1 = Math.min(0.999, v.rr * p0), r = v.r || 1, pb = (p1 + r * p0) / (1 + r), za = qnorm(1 - v.alpha / 2), zb = zB(v);
      const n = (za * Math.sqrt((1 + 1 / r) * pb * (1 - pb)) + zb * Math.sqrt(p1 * (1 - p1) + (p0 * (1 - p0)) / r)) ** 2 / (p1 - p0) ** 2;
      return { groups: [up(n), up(n * r)], steps: [`Outcome among the exposed p₁ = RR × p₀ = ${r3(p1)}`, `n(exposed) = [Zα√((1 + 1/r)p̄q̄) + Zβ√(p₁q₁ + p₀q₀/r)]² / (p₁ − p₀)² = ${r2(n)} → ${up(n)}; unexposed = ${up(n * r)}`] };
    },
    write: (v, r, t) => `Assuming an outcome incidence of ${v.p0}% among the unexposed [Author, year], ${r.groups[0]} exposed and ${r.groups[1]} unexposed participants ${T(t, "are", "were")} required to detect a relative risk of ${v.rr} with ${v.power}% power (two-sided α = ${v.alpha}). Allowing for ${v.dropout}% loss to follow-up, ${r.recruit} ${T(t, "will be", "were")} enrolled.`,
    ref: "Kelsey JL, Whittemore AS, Evans AS, Thompson WD. Methods in Observational Epidemiology. 2nd ed. Oxford University Press; 1996.",
    asks: ["How will loss to follow-up be minimised and handled?"],
  },
  {
    key: "survival", group: "Epidemiological designs", label: "Survival / time to event (log-rank)",
    when: "Comparing time until an event (death, relapse, recovery) between two groups.",
    fields: [
      { k: "hr", label: "Hazard ratio to detect", def: 0.6 },
      { k: "pe", label: "Proportion expected to have the event during the study (%)", def: 40 },
      ALPHA, POWER, { ...DROP, label: "Expected loss to follow-up (%)" },
    ],
    calc(v) {
      const za = qnorm(1 - v.alpha / 2), zb = zB(v);
      const d = (4 * (za + zb) ** 2) / Math.log(v.hr) ** 2;
      const N = d / (v.pe / 100);
      return { groups: [up(N / 2), up(N / 2)], extra: `${up(d)} events needed`, steps: [`Events d = 4(Zα + Zβ)² / (ln HR)² = 4(${r3(za)} + ${r3(zb)})² / (ln ${v.hr})² = ${r2(d)} → ${up(d)}`, `N = d / P(event) = ${up(d)} / ${v.pe / 100} = ${r2(N)} → ${up(N / 2)} per group`] };
    },
    write: (v, r, t) => `To detect a hazard ratio of ${v.hr} with ${v.power}% power at a two-sided α of ${v.alpha} (log-rank test, Schoenfeld's method), ${r.extra} ${T(t, "are", "were")} required. With ${v.pe}% of participants expected to have the event [Author, year], ${r.analysed} participants ${T(t, "are", "were")} needed; allowing for ${v.dropout}% loss to follow-up, ${r.recruit} ${T(t, "will be", "were")} enrolled.`,
    ref: "Schoenfeld DA. Sample-size formula for the proportional-hazards regression model. Biometrics. 1983;39(2):499-503.",
    asks: ["Is the follow-up long enough for that proportion to have the event?"],
  },
  {
    key: "diagnostic", group: "Epidemiological designs", label: "Diagnostic accuracy (sensitivity, specificity)",
    when: "How well a test identifies people with and without a condition, against a reference standard.",
    fields: [
      { k: "se", label: "Expected sensitivity (%)", def: 85 },
      { k: "sp", label: "Expected specificity (%)", def: 80 },
      { k: "e", label: "Precision (± %)", def: 7 },
      { k: "prev", label: "Prevalence in the study population (%)", def: 30 },
      CONF, { ...DROP, label: "Expected unusable results (%)", def: 5 },
    ],
    calc(v) {
      const z = zC(v), e = v.e / 100, se = v.se / 100, sp = v.sp / 100, pr = v.prev / 100;
      const ns = (z * z * se * (1 - se)) / (e * e) / pr, nn = (z * z * sp * (1 - sp)) / (e * e) / (1 - pr);
      return { groups: [up(Math.max(ns, nn))], steps: [`For sensitivity: n = Z²·Se(1 − Se)/e² / prevalence = ${r2(ns)}`, `For specificity: n = Z²·Sp(1 − Sp)/e² / (1 − prevalence) = ${r2(nn)}`, `The larger is used: ${up(Math.max(ns, nn))}`] };
    },
    write: (v, r, t) => `Assuming a sensitivity of ${v.se}% and specificity of ${v.sp}% [Author, year], a precision of ±${v.e}% at ${v.conf}% confidence and a prevalence of ${v.prev}%, ${r.groups[0]} participants ${T(t, "are", "were")} required (Buderer's method); allowing for ${v.dropout}% unusable results, ${r.recruit} ${T(t, "will be", "were")} recruited.`,
    ref: "Buderer NM. Statistical methodology: I. Incorporating the prevalence of disease into the sample size calculation for sensitivity and specificity. Acad Emerg Med. 1996;3(9):895-900.",
    asks: ["What is the reference standard, and will everyone receive it?"],
  },
  // ---------------- measurement and others
  {
    key: "icc", group: "Measurement", label: "Reliability (ICC)",
    when: "Test-retest or inter-rater reliability of a measure.",
    fields: [
      { k: "r1", label: "Expected ICC", def: 0.85 },
      { k: "r0", label: "Lowest acceptable ICC", def: 0.7 },
      { k: "kr", label: "Raters or repeated measurements", def: 2 },
      { k: "alpha", label: "Significance level (one-sided)", type: "select", def: 0.05, options: [[0.05, "0.05"], [0.025, "0.025"]] },
      POWER, DROP,
    ],
    calc(v) {
      const za = qnorm(1 - v.alpha), zb = zB(v), k = v.kr;
      const C0 = (1 + (k * v.r0) / (1 - v.r0)) / (1 + (k * v.r1) / (1 - v.r1));
      const n = 1 + (2 * (za + zb) ** 2 * k) / (Math.log(C0) ** 2 * (k - 1));
      return { groups: [up(n)], steps: [`C₀ = [1 + kρ₀/(1 − ρ₀)] / [1 + kρ₁/(1 − ρ₁)] = ${r3(C0)}`, `n = 1 + 2(Zα + Zβ)²k / [(ln C₀)²(k − 1)] = ${r2(n)} → ${up(n)}`] };
    },
    write: (v, r, t) => `To show that the ICC (expected ${v.r1}) exceeds ${v.r0} with ${v.kr} ratings per participant, ${v.power}% power and a one-sided α of ${v.alpha}, ${r.groups[0]} participants ${T(t, "are", "were")} required (Walter et al., 1998); allowing for ${v.dropout}% drop-out, ${r.recruit} ${T(t, "will be", "were")} recruited.`,
    ref: "Walter SD, Eliasziw M, Donner A. Sample size and optimal designs for reliability studies. Stat Med. 1998;17(1):101-10.",
    asks: ["Which ICC form (model, type) will you report?"],
  },
  {
    key: "factor", group: "Measurement", label: "Factor analysis / SEM (rules of thumb)",
    when: "Validating a questionnaire (EFA/CFA) or a structural equation model.",
    fields: [{ k: "items", label: "Number of items (or free parameters for SEM)", def: 20 }, { k: "per", label: "Participants per item", def: 10, why: "5–10 per item is common; 10 is safer (Nunnally)." }, { ...DROP, label: "Expected incomplete responses (%)" }],
    calc(v) {
      const n = Math.max(v.items * v.per, 200);
      return { groups: [n], steps: [`${v.per} × ${v.items} items = ${v.items * v.per}`, `Absolute minimum often cited: 200 (Comrey & Lee: 200 fair, 300 good). The larger is used: ${n}.`], note: "These are rules of thumb; with strong loadings and few factors smaller samples can work (MacCallum et al., 1999)." };
    },
    write: (v, r, t) => `Following the recommendation of ${v.per} participants per item and a minimum of 200 for factor analysis (Comrey & Lee, 1992), ${r.groups[0]} participants ${T(t, "are", "were")} required for the ${v.items}-item scale; allowing for ${v.dropout}% incomplete responses, ${r.recruit} ${T(t, "will be", "were")} recruited.`,
    ref: "Comrey AL, Lee HB. A First Course in Factor Analysis. 2nd ed. Lawrence Erlbaum; 1992.",
    asks: ["Will EFA and CFA be done on different samples?"],
  },
  {
    key: "cluster", group: "Measurement", label: "Cluster design (design effect)",
    when: "When groups (clinics, schools, villages) are sampled or randomised instead of individuals.",
    fields: [
      { k: "n", label: "Sample needed if individuals were sampled", def: 128, why: "Work it out first with the right calculator (e.g. Compare 2 means), then enter the total here." },
      { k: "m", label: "Average people per cluster", def: 20 },
      { k: "icc", label: "Intracluster correlation (ICC)", def: 0.02, why: "How alike people in the same cluster are; usually 0.01–0.05 in health studies. From a similar study." },
      { ...DROP },
    ],
    calc(v) {
      const de = 1 + (v.m - 1) * v.icc, n = v.n * de;
      return { groups: [up(n)], extra: `${up(n / v.m)} clusters`, steps: [`Design effect = 1 + (m − 1) × ICC = 1 + (${v.m} − 1) × ${v.icc} = ${r3(de)}`, `n = ${v.n} × ${r3(de)} = ${r2(n)} → ${up(n)}, i.e. ${up(n / v.m)} clusters of ${v.m}`] };
    },
    write: (v, r, t) => `To account for clustering, the sample of ${v.n} ${T(t, "was", "was")} multiplied by a design effect of ${r3(1 + (v.m - 1) * v.icc)} (average cluster size ${v.m}, ICC ${v.icc} [Author, year]), giving ${r.groups[0]} participants in ${r.extra}. Allowing for ${v.dropout}% drop-out, ${r.recruit} participants ${T(t, "will be", "were")} recruited.`,
    ref: "Donner A, Klar N. Design and Analysis of Cluster Randomization Trials in Health Research. Arnold; 2000.",
    asks: ["Where does the ICC come from?", "Are there at least 4–6 clusters per arm?"],
  },
  {
    key: "qual", group: "Measurement", label: "Qualitative studies (saturation)",
    when: "Interviews or focus groups. No formula: the sample is guided by saturation.",
    noPower: true,
    fields: [{ k: "approach", label: "Approach", type: "select", def: "interviews", options: [["interviews", "Individual interviews (homogeneous group)"], ["phenomenology", "Phenomenology"], ["grounded", "Grounded theory"], ["fgd", "Focus groups"], ["ethnography", "Ethnography"]] }],
    calc(v) {
      const G = { interviews: [12, 20, "12 interviews (about 9–17 often reach saturation)", 12], phenomenology: [6, 12, "6–12 participants", 6], grounded: [20, 30, "20–30 interviews", 20], fgd: [3, 6, "3–6 focus groups of 6–10 people per type of participant", 3], ethnography: [25, 50, "25–50 informants, plus observation", 25] }[v.approach];
      return { groups: [G[3]], range: `${G[0]}–${G[1]}`, steps: [`Guide for ${v.approach === "fgd" ? "focus groups" : v.approach}: ${G[2]}.`, "Recruit until no new themes appear (data saturation), and say how saturation was judged."], qualitative: true };
    },
    write: (v, r, t) => `Consistent with ${v.approach === "fgd" ? "evidence that most themes emerge within 2–3 focus groups (Guest et al., 2017)" : "evidence that saturation is often reached within 9–17 interviews in fairly homogeneous groups (Hennink & Kaiser, 2022)"}, ${T(t, "an estimated", "")} ${r.range} ${v.approach === "fgd" ? "focus groups" : "participants"} ${T(t, "will be", "were")} included. Recruitment ${T(t, "will continue", "continued")} until no new themes ${T(t, "emerge", "emerged")} in [two/three] consecutive ${v.approach === "fgd" ? "groups" : "interviews"} (data saturation).`,
    ref: "Hennink M, Kaiser BN. Sample sizes for saturation in qualitative research: a systematic review of empirical tests. Soc Sci Med. 2022;292:114523; Guest G, Namey E, McKenna K. How many focus groups are enough? Field Methods. 2017;29(1):3-22.",
    asks: ["How will you decide that saturation has been reached?"],
  },
];
export const CALC = Object.fromEntries(CALCS.map((c) => [c.key, c]));

export function defaults(c) {
  return Object.fromEntries(c.fields.map((f) => [f.k, f.def]));
}
function clean(c, raw) {
  const v = {};
  for (const f of c.fields) {
    const x = raw[f.k];
    v[f.k] = f.type === "select" ? (typeof f.def === "number" ? Number(x) : x) : x === "" || x == null ? (f.def === "" ? null : NaN) : Number(x);
  }
  return v;
}
function check(c, v) {
  for (const f of c.fields) if (f.type !== "select" && f.def !== "" && !Number.isFinite(v[f.k])) return `Enter ${f.label.toLowerCase()}.`;
  if (c.key === "two_means" && v.d <= 0) return "The difference must be more than 0.";
  if (c.key === "two_props" && v.p1 === v.p2) return "The two proportions must differ.";
  if (["one_prop", "two_props"].includes(c.key) && [v.p, v.p1, v.p2].some((p) => p != null && (p <= 0 || p >= 100))) return "Proportions must be between 0 and 100%.";
  if (c.key === "correlation" && (v.r <= 0 || v.r >= 1)) return "The correlation must be between 0 and 1.";
  if (c.key === "noninf_means" && v.margin <= Math.abs(v.diff)) return "The margin must be larger than the expected difference.";
  if (c.key === "icc" && !(v.r1 > v.r0 && v.r1 < 1 && v.r0 > 0)) return "The expected ICC must be higher than the lowest acceptable one, and both between 0 and 1.";
  if (c.key === "survival" && (v.hr <= 0 || v.hr === 1)) return "The hazard ratio must be above 0 and not 1.";
  if (c.key === "cohort" && v.rr * v.p0 >= 100) return "Relative risk × outcome among the unexposed must stay under 100%.";
  if (c.key === "diagnostic" && (v.prev <= 0 || v.prev >= 100)) return "Prevalence must be between 0 and 100%.";
  return null;
}

// Find the sample size: { groups, analysed, recruit, steps, ... } or { error }.
export function run(key, raw) {
  const c = CALC[key];
  const v = clean(c, raw);
  const err = check(c, v);
  if (err) return { error: err };
  let r;
  try {
    r = c.calc(v);
  } catch {
    return { error: "These values can't be calculated. Check them." };
  }
  if (!r.groups.every((g) => Number.isFinite(g) && g > 0)) return { error: "These values give no sensible sample size. Check them." };
  const analysed = r.groups.reduce((a, b) => a + b, 0);
  const drop = (v.dropout || 0) / 100;
  const recruitGroups = r.groups.map((g) => up(g / (1 - drop)));
  const recruit = r.qualitative ? analysed : recruitGroups.reduce((a, b) => a + b, 0);
  const steps = [...r.steps];
  if (!r.qualitative && drop > 0) steps.push(`Allowing for ${v.dropout}% drop-out: n / (1 − ${drop}) → ${recruitGroups.length > 1 ? recruitGroups.join(" + ") + " = " : ""}${recruit} to recruit.`);
  const out = { ...r, v, analysed, recruit, recruitGroups, steps };
  const sw = r.qualitative ? "" : ` The calculation was done with ${SOFTWARE.name} (version ${SOFTWARE.version}; Varsitor Study Planner).`;
  out.writeup = { future: c.write(v, out, "future") + sw, past: c.write(v, out, "past") + sw };
  out.refs = r.qualitative ? [c.ref] : [c.ref, SOFTWARE.cite];
  return out;
}

// Power for the sample you have (analysed participants, total across groups).
export function powerFor(key, raw, nHave) {
  const c = CALC[key];
  if (c.noPower || !c.fields.some((f) => f.k === "power")) return { error: "This calculation has no power: it is about precision or a rule of thumb." };
  const tot = (p) => {
    const r = run(key, { ...raw, power: p, dropout: 0 });
    return r.error ? NaN : r.analysed;
  };
  if (!Number.isFinite(tot(80))) return run(key, raw);
  if (tot(50.01) >= nHave) return { power: "under 50%", low: true };
  let lo = 50.01, hi = 99.99;
  if (tot(hi) <= nHave) return { power: "over 99%" };
  for (let k = 0; k < 40; k++) {
    const m = (lo + hi) / 2;
    if (tot(m) <= nHave) lo = m; else hi = m;
  }
  const p = Math.round(lo * 10) / 10;
  return { power: `${p}%`, value: p, low: p < 80 };
}
export { pnorm };
