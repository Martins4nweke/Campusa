// Study planner (2026-11-23): study design from fixed rules (a decision tree), so the same answers always give the
// same design and every reason can be traced to an answer. No AI.

// Guess the kind of question from the objective's wording; the student confirms it.
export function guessKind(objective) {
  const o = String(objective || "").toLowerCase();
  if (/systematic review|meta-?analys|scoping review|synthesi[sz]e the evidence|pool(ed)? (the )?(evidence|studies)/.test(o)) return "synthesis";
  if (/lived experience|experiences? of|perceptions?|perspectives?|views? of|explore|understand how|meaning|barriers and facilitators/.test(o)) return "experiences";
  if (/accuracy|sensitivity|specificity|diagnostic|validity of|validate|reliability of|screening tool/.test(o)) return "diagnostic";
  if (/effect of|effects of|effectiveness|efficacy|impact of|influence of .* (programme|program|training|intervention|exercise|therapy)|compare the effect|intervention/.test(o)) return "intervention";
  if (/predict|prognos|risk score|develop a model/.test(o)) return "prognosis";
  if (/associat|factors|determinants?|predictors?|relationship|correlat|risk factors?|link between/.test(o)) return "association";
  if (/prevalence|proportion|level of|knowledge|attitude|practice|describe|assess|determine the (level|pattern|pattern)|pattern|burden|profile/.test(o)) return "describe";
  return null;
}

export const KINDS = [
  ["describe", "Describe / how common"],
  ["association", "Association or risk factors"],
  ["intervention", "Effect of an intervention"],
  ["prognosis", "Predict an outcome"],
  ["diagnostic", "Accuracy of a test or tool"],
  ["experiences", "Experiences, views, meanings"],
  ["mixed", "Both numbers and explanations"],
  ["synthesis", "Combine existing studies"],
];

// The follow-up questions; each shows only when it matters.
export const QUESTIONS = [
  { id: "kind", q: "What kind of question is it?", opts: KINDS },
  { id: "deliver", q: "Will you (or your team) give the intervention?", opts: [["yes", "Yes, I deliver it"], ["no", "No, people already receive it; I only observe"]], show: (a) => a.kind === "intervention" },
  { id: "feas", q: "Is the main aim to test whether a full trial would be possible (recruitment, acceptability)?", opts: [["no", "No, to measure the effect"], ["yes", "Yes, feasibility first"]], show: (a) => a.kind === "intervention" && a.deliver === "yes" },
  { id: "rand", q: "Can participants be randomly allocated?", opts: [["ind", "Yes, individuals"], ["clu", "Only whole groups (clinics, schools, wards)"], ["no", "No (ethics, policy or practicality)"]], show: (a) => a.kind === "intervention" && a.deliver === "yes" && a.feas !== "yes" },
  { id: "ctrl", q: "Can you have a comparison group that doesn't get it (or gets usual care)?", opts: [["yes", "Yes"], ["no", "No, everyone gets it"]], show: (a) => a.kind === "intervention" && (a.rand === "no" || a.deliver === "no") },
  { id: "series", q: "Can the outcome be measured many times before and after (e.g. monthly records)?", opts: [["no", "No, once before and once after"], ["yes", "Yes, many time points"]], show: (a) => a.kind === "intervention" && a.ctrl === "no" },
  { id: "cross", q: "Is the condition stable and does the intervention's effect wear off quickly?", opts: [["no", "No / not sure"], ["yes", "Yes (e.g. a short-acting treatment for a chronic condition)"]], show: (a) => a.kind === "intervention" && a.rand === "ind" },
  { id: "rare", q: "How common is the outcome in your population?", opts: [["common", "Common (over about 10%)"], ["rare", "Rare"], ["unknown", "Not sure"]], show: (a) => a.kind === "association" },
  { id: "temporal", q: "Must you show that the exposure came before the outcome?", opts: [["no", "No, an association at one point in time is enough"], ["yes", "Yes"]], show: (a) => a.kind === "association" && a.rare !== "rare" },
  { id: "records", q: "Do good records of exposure and outcome already exist (files, registers, a dataset)?", opts: [["no", "No, I'll collect new data"], ["yes", "Yes"]], show: (a) => (a.kind === "association" && a.temporal === "yes") || a.kind === "prognosis" },
  { id: "time", q: "How long can you collect data?", opts: [["short", "Under 6 months"], ["mid", "6–12 months"], ["long", "Over a year"]], show: (a) => (a.kind === "association" && a.temporal === "yes" && a.records === "no") || (a.kind === "intervention" && a.deliver === "yes") || (a.kind === "prognosis" && a.records === "no") },
  { id: "change", q: "Do you need to see change over time in the same people?", opts: [["no", "No, one point in time"], ["yes", "Yes"]], show: (a) => a.kind === "describe" },
  { id: "few", q: "How many people have the condition you're describing?", opts: [["many", "Many (a population or sample)"], ["few", "Very few, unusual cases"]], show: (a) => a.kind === "describe" && a.change === "no" },
  { id: "refstd", q: "Is there an accepted reference standard ('gold standard') to compare the test with?", opts: [["yes", "Yes"], ["no", "No"]], show: (a) => a.kind === "diagnostic" },
  { id: "aim", q: "What do you want to understand?", opts: [["lived", "What an experience is like for people"], ["process", "How a process works, to build a theory"], ["culture", "A group's culture or everyday practices"], ["case", "One programme, setting or case in depth"], ["views", "People's views, plainly described"]], show: (a) => a.kind === "experiences" },
  { id: "order", q: "Which comes first?", opts: [["quant", "Numbers first, then interviews to explain them"], ["qual", "Interviews first, then build and test a tool"], ["same", "Both at the same time, then compare"]], show: (a) => a.kind === "mixed" },
  { id: "pool", q: "Are there similar studies with numerical results you could pool?", opts: [["yes", "Yes"], ["no", "No, I want to map what exists"], ["unknown", "Not sure yet"]], show: (a) => a.kind === "synthesis" },
];
export const visibleQuestions = (a) => QUESTIONS.filter((q) => !q.show || q.show(a));
export const complete = (a) => visibleQuestions(a).every((q) => a[q.id]);

// Designs: what each is, its reasons, alternatives, weaknesses with fixes, reporting guideline, sample-size calculator.
const D = {
  rct: { name: "Randomised controlled trial (parallel groups)", level: "High (level 2 for a single trial)", guide: "CONSORT 2025", reg: "Register before recruiting (e.g. Pan African Clinical Trials Registry, PACTR).", calc: "two_means",
    weak: [["Participants and therapists can't always be blinded", "Blind the outcome assessor and the statistician."], ["Drop-outs bias the result", "Allow for drop-out in the sample size and analyse by intention-to-treat."], ["Groups talk to each other (contamination)", "Separate the groups in time or place, or randomise clusters."]] },
  crossover: { name: "Randomised crossover trial", level: "High", guide: "CONSORT 2025 (crossover extension)", reg: "Register before recruiting (e.g. PACTR).", calc: "paired",
    weak: [["Carry-over of the first treatment's effect", "Include a wash-out period long enough for the effect to disappear."], ["Drop-out after the first period", "Keep periods short; plan for drop-out."]] },
  crct: { name: "Cluster randomised controlled trial", level: "High", guide: "CONSORT 2025 (cluster extension)", reg: "Register before recruiting (e.g. PACTR).", calc: "cluster",
    weak: [["People in a cluster are alike, reducing information", "Inflate the sample with the design effect (ICC) and analyse with multilevel/GEE models."], ["Few clusters make groups unbalanced", "Use at least 4–6 clusters per arm; stratify or match clusters."], ["Recruitment bias after clusters are known", "Recruit participants before the allocation is revealed."]] },
  pilot: { name: "Pilot / feasibility study (randomised)", level: "Not for effect - for feasibility", guide: "CONSORT extension for pilot and feasibility trials", reg: "Register if it is randomised.", calc: null,
    weak: [["Too small to show an effect", "Don't test effectiveness; report feasibility outcomes (recruitment, retention, adherence) with confidence intervals."], ["Unclear success criteria", "Set progression criteria in advance (e.g. ≥70% retention)."]] },
  quasi: { name: "Quasi-experimental design with a non-equivalent control group (pre-test/post-test)", level: "Moderate", guide: "TREND", reg: "Registering is recommended.", calc: "two_means",
    weak: [["Groups may differ at the start (selection bias)", "Match groups, measure baseline characteristics and adjust for them (ANCOVA/regression)."], ["Other events affect one group", "Choose comparable sites and record co-interventions."]] },
  its: { name: "Interrupted time series", level: "Moderate", guide: "STROBE (with time-series reporting)", reg: null, calc: null,
    weak: [["Other changes at the same time", "Use many time points before and after and, if possible, a control series."], ["Seasonal patterns", "Model seasonality and autocorrelation (segmented regression)."]] },
  prepost: { name: "One-group pre-test/post-test design", level: "Low", guide: "TREND", reg: null, calc: "paired",
    weak: [["No control: change may be due to time, maturation or regression to the mean", "Add a comparison group if at all possible; take more than one baseline measurement."], ["Learning from the first test", "Use parallel forms of questionnaires or a long enough gap."]] },
  cohortp: { name: "Prospective cohort study", level: "Moderate-high for observational", guide: "STROBE (cohort)", reg: null, calc: "cohort",
    weak: [["Loss to follow-up", "Collect several contact details and plan reminders; report losses."], ["Confounding", "Measure known confounders and adjust (multivariable regression)."]] },
  cohortr: { name: "Retrospective cohort study (record review)", level: "Moderate", guide: "STROBE (cohort); RECORD for routinely collected data", reg: null, calc: "cohort",
    weak: [["Missing or poor-quality records", "Pilot the extraction form, use two extractors for a sample, report missing data."], ["Confounders not recorded", "Adjust for what is recorded; discuss what is not."]] },
  casecontrol: { name: "Case-control study", level: "Moderate", guide: "STROBE (case-control)", reg: null, calc: "case_control",
    weak: [["Recall bias (cases remember exposure better)", "Use records where possible; ask cases and controls in the same way."], ["Choosing the wrong controls", "Take controls from the same population as the cases; consider matching."]] },
  xsa: { name: "Analytical cross-sectional study", level: "Low-moderate", guide: "STROBE (cross-sectional)", reg: null, calc: "logreg",
    weak: [["Can't tell which came first (exposure or outcome)", "Describe findings as associations, not causes."], ["Confounding", "Adjust in multivariable logistic regression."]] },
  xsd: { name: "Descriptive cross-sectional survey", level: "Descriptive", guide: "STROBE (cross-sectional)", reg: null, calc: "one_prop",
    weak: [["Sample doesn't represent the population", "Use random (probability) sampling and report the response rate."], ["Questionnaire not valid", "Use a validated tool or pre-test it and report reliability (Cronbach's α)."]] },
  longit: { name: "Longitudinal (panel) study", level: "Descriptive-analytical", guide: "STROBE (cohort)", reg: null, calc: "one_mean",
    weak: [["Attrition over time", "Plan retention strategies and handle missing data (mixed models)."]] },
  caseseries: { name: "Case series / case report", level: "Low (hypothesis-generating)", guide: "CARE (case reports)", reg: null, calc: null,
    weak: [["No comparison; can't generalise", "Describe cases in full detail and avoid causal claims."]] },
  prognostic: { name: "Prognostic / prediction model study (cohort)", level: "Moderate", guide: "TRIPOD+AI", reg: null, calc: "logreg",
    weak: [["Overfitting (the model fits your data but not new data)", "Enough events per predictor; internal validation (bootstrapping); external validation later."]] },
  dta: { name: "Diagnostic accuracy study (cross-sectional, against a reference standard)", level: "High for diagnostic questions", guide: "STARD 2015", reg: null, calc: "diagnostic",
    weak: [["Not everyone gets the reference standard (verification bias)", "Give everyone both tests."], ["Assessors know the other result", "Read the two tests blind to each other."]] },
  validity: { name: "Validation (psychometric) study", level: "Measurement", guide: "COSMIN", reg: null, calc: "factor",
    weak: [["No gold standard", "Assess construct validity (factor analysis, convergent/divergent correlations) and reliability (ICC, Cronbach's α)."]] },
  phenom: { name: "Qualitative: phenomenology", level: "Qualitative", guide: "COREQ or SRQR", reg: null, calc: "qual",
    weak: [["Researcher's own views shape the findings", "Keep a reflexive journal (bracketing); have a second coder."]] },
  grounded: { name: "Qualitative: grounded theory", level: "Qualitative", guide: "COREQ or SRQR", reg: null, calc: "qual",
    weak: [["A theory that isn't grounded in data", "Use constant comparison and theoretical sampling until saturation."]] },
  ethno: { name: "Qualitative: ethnography", level: "Qualitative", guide: "SRQR", reg: null, calc: "qual",
    weak: [["People behave differently when watched", "Spend enough time in the field; triangulate observation with interviews and documents."]] },
  casestudy: { name: "Qualitative case study", level: "Qualitative", guide: "SRQR", reg: null, calc: "qual",
    weak: [["Findings tied to one case", "Describe the context richly; use several data sources."]] },
  qualdesc: { name: "Qualitative descriptive study (thematic analysis)", level: "Qualitative", guide: "COREQ or SRQR", reg: null, calc: "qual",
    weak: [["Shallow description", "Use a clear analysis method (e.g. Braun and Clarke's six phases) and member checking."]] },
  mmexpl: { name: "Mixed methods: explanatory sequential", level: "Mixed methods", guide: "GRAMMS", reg: null, calc: "one_prop",
    weak: [["The two parts don't connect", "Use the survey results to choose whom to interview and what to ask; integrate in a joint display."]] },
  mmexplor: { name: "Mixed methods: exploratory sequential", level: "Mixed methods", guide: "GRAMMS", reg: null, calc: "qual",
    weak: [["The tool built from interviews isn't valid", "Validate the tool (factor analysis, reliability) before the survey."]] },
  mmconv: { name: "Mixed methods: convergent parallel", level: "Mixed methods", guide: "GRAMMS", reg: null, calc: "one_prop",
    weak: [["Results disagree and it's unclear why", "Plan how you'll compare them (joint display) and discuss disagreements."]] },
  srma: { name: "Systematic review with meta-analysis", level: "Highest (level 1)", guide: "PRISMA 2020", reg: "Register the protocol on PROSPERO before screening.", calc: null,
    weak: [["Studies differ (heterogeneity)", "Use random-effects models, report I², and explore with subgroup or sensitivity analyses."], ["Publication bias", "Search grey literature; use funnel plots and Egger's test (10 or more studies)."]] },
  scoping: { name: "Scoping review", level: "Evidence mapping", guide: "PRISMA-ScR", reg: "Register the protocol on OSF.", calc: null,
    weak: [["Mistaken for a systematic review", "State that it maps evidence and does not assess effects or quality."]] },
};

// The design for the answers, with the reasons tied to them.
export function recommend(a, s = {}) {
  const why = [];
  const alt = [];
  let k;
  const tl = { short: "under 6 months", mid: "6–12 months", long: "over a year" }[a.time];
  switch (a.kind) {
    case "intervention":
      why.push("You want the effect of an intervention, which calls for an experimental or quasi-experimental design.");
      if (a.deliver === "no") {
        why.push("You don't control who receives it, so the design must be observational.");
        if (a.ctrl === "yes") { k = "cohortp"; why.push("You can compare those who receive it with those who don't, following them over time."); alt.push(["Retrospective cohort", "if records of who received it and their outcomes already exist."]); }
        else if (a.series === "yes") { k = "its"; why.push("Measuring the outcome many times before and after lets the trend show whether the change is real."); }
        else { k = "prepost"; why.push("Without a comparison group, only a before-after comparison is possible."); }
        break;
      }
      if (a.feas === "yes") { k = "pilot"; why.push("Your aim is to test whether a full trial is possible, not to measure the effect."); alt.push(["Full randomised trial", "once recruitment, retention and acceptability are shown."]); break; }
      if (a.rand === "ind") {
        k = a.cross === "yes" ? "crossover" : "rct";
        why.push("You can randomise individuals: randomisation balances known and unknown factors between the groups, so a difference in the outcome can be credited to the intervention.");
        if (a.cross === "yes") why.push("Your condition is stable and the effect wears off, so each person can receive both conditions, which halves the sample needed.");
        else alt.push(["Randomised crossover trial", "if the condition is stable and the effect wears off quickly (needs fewer participants)."]);
        alt.push(["Cluster randomised trial", "if participants in the same clinic or school would influence each other."]);
      } else if (a.rand === "clu") {
        k = "crct"; why.push("Only whole groups can be allocated, so clusters (not individuals) are randomised; this also prevents contamination between groups.");
        alt.push(["Individually randomised trial", "if allocation of individuals becomes possible (needs fewer participants)."]);
      } else if (a.ctrl === "yes") {
        k = "quasi"; why.push("Randomisation isn't possible but a comparison group is, so a quasi-experiment with pre- and post-tests is the strongest option.");
        alt.push(["Randomised trial", "if randomisation becomes acceptable."]);
      } else if (a.series === "yes") { k = "its"; why.push("No comparison group, but many measurements before and after let you separate the effect from the existing trend."); }
      else { k = "prepost"; why.push("No randomisation and no comparison group: a one-group pre-post design is the only option, but it is weak."); alt.push(["Quasi-experiment with a comparison group", "much stronger if any comparable group can be found."]); }
      if (tl) why.push(`Your data collection time (${tl}) ${a.time === "short" ? "limits follow-up, so choose a short-term outcome" : "allows the intervention and follow-up"}.`);
      break;
    case "association":
      why.push("You want the relationship between factors and an outcome, without intervening, so the design is observational.");
      if (a.rare === "rare") { k = "casecontrol"; why.push("The outcome is rare: starting from people who have it (cases) and comparing them with people who don't (controls) is the efficient way to collect enough cases."); alt.push(["Cohort study", "if the exposure is rare instead, or you need incidence."]); }
      else if (a.temporal === "no") { k = "xsa"; why.push("The outcome is common and an association at one point in time answers your question, so a cross-sectional study is quick and adequate."); alt.push(["Cohort study", "if you later need to show that the exposure came first."]); }
      else if (a.records === "yes") { k = "cohortr"; why.push("You need exposure to come before the outcome, and records already exist, so a retrospective cohort gives that without waiting."); alt.push(["Prospective cohort", "if the records lack key variables."]); }
      else { k = "cohortp"; why.push("You need exposure to come before the outcome, so people are followed forward from exposure to outcome."); if (a.time === "short") alt.push(["Cross-sectional or retrospective cohort", "under 6 months is usually too short to follow a cohort; consider these instead."]); }
      break;
    case "describe":
      why.push("You want to describe a situation, not test a cause.");
      if (a.change === "yes") { k = "longit"; why.push("You need change in the same people over time, so they are measured repeatedly."); alt.push(["Repeated cross-sectional surveys", "if different samples at each time are acceptable."]); }
      else if (a.few === "few") { k = "caseseries"; why.push("Only a few unusual cases exist, so each is described in detail."); }
      else { k = "xsd"; why.push("One measurement of a sample at one point in time estimates how common something is."); alt.push(["Analytical cross-sectional study", "if you also want the factors associated with it (same data, more analysis)."]); }
      break;
    case "prognosis":
      k = "prognostic"; why.push("Predicting an outcome needs predictors measured before the outcome happens, i.e. a cohort.");
      why.push(a.records === "yes" ? "Existing records allow a retrospective cohort." : "New data will be collected prospectively.");
      break;
    case "diagnostic":
      if (a.refstd === "yes") { k = "dta"; why.push("You want how accurately a test identifies the condition, and a reference standard exists, so everyone gets both tests and the results are compared (sensitivity, specificity, predictive values)."); }
      else { k = "validity"; why.push("Without a gold standard, accuracy can't be measured directly; instead show that the tool measures what it should (validity) consistently (reliability)."); }
      break;
    case "experiences":
      k = { lived: "phenom", process: "grounded", culture: "ethno", case: "casestudy", views: "qualdesc" }[a.aim];
      why.push("Your question is about experiences and meanings, which numbers can't capture: a qualitative design is needed.");
      why.push({ lived: "Phenomenology focuses on what an experience is like for those who live it.", process: "Grounded theory builds an explanation (theory) of a process from the data.", culture: "Ethnography studies a group's culture and practices in their setting.", case: "A case study examines one case in depth, in its context.", views: "A qualitative descriptive design reports people's views plainly, which suits most health-services questions." }[a.aim] || "");
      if (a.aim !== "views") alt.push(["Qualitative descriptive (thematic analysis)", "simpler and widely accepted if you don't need a specific tradition."]);
      break;
    case "mixed":
      k = { quant: "mmexpl", qual: "mmexplor", same: "mmconv" }[a.order];
      why.push("You need both numbers and explanations, so quantitative and qualitative parts are combined.");
      why.push({ quant: "The survey comes first; interviews then explain its results.", qual: "Interviews come first to build a tool, which is then tested in a survey.", same: "Both are collected at once and compared for a fuller picture." }[a.order] || "");
      break;
    case "synthesis":
      k = a.pool === "no" ? "scoping" : "srma";
      why.push(a.pool === "no" ? "You want to map what evidence exists, so a scoping review fits." : "Combining similar studies with numerical results gives the strongest evidence; meta-analysis pools them if they are similar enough.");
      if (a.pool !== "no") alt.push(["Systematic review without meta-analysis (narrative synthesis, SWiM)", "if the studies are too different to pool."]);
      break;
  }
  if (!k || !D[k]) return null;
  const d = D[k];
  const w = why.filter(Boolean);
  return { key: k, ...d, why: w, alternatives: alt, writeup: writeDesign(k, d, a, s, w) };
}

// The reasons, from "you" to the third person, for the write-up.
const third = (x) =>
  x
    .replace(/^You want/, "the aim is to establish")
    .replace(/^You need/, "it is necessary")
    .replace(/^You can/, "it is possible to")
    .replace(/^You don't/, "the researcher does not")
    .replace(/^Your /, "the ")
    .replace(/\byour\b/g, "the")
    .replace(/\byou\b/g, "the researcher")
    .replace(/\bYou\b/g, "The researcher")
    .replace(/\.$/, "");
const lc = (x) => (x && !/^[A-Z]{2}/.test(x) ? x.charAt(0).toLowerCase() + x.slice(1) : x);
function writeDesign(k, d, a, s, why) {
  const t = (f, p) => ({ future: f, past: p });
  const topic = s.topic ? ` on ${lc(s.topic.replace(/\.$/, ""))}` : "";
  const pop = s.population ? ` among ${lc(s.population.replace(/\.$/, ""))}` : "";
  const because = (why.length > 1 ? why.slice(1) : why).map((x) => lc(third(x))).join("; ");
  const PH = { phenom: "a qualitative phenomenological design", grounded: "a qualitative grounded theory design", ethno: "a qualitative ethnographic design", casestudy: "a qualitative case study design", qualdesc: "a qualitative descriptive design", mmexpl: "an explanatory sequential mixed-methods design", mmexplor: "an exploratory sequential mixed-methods design", mmconv: "a convergent parallel mixed-methods design", its: "an interrupted time series design", cohortp: "a prospective cohort design", cohortr: "a retrospective cohort design", casecontrol: "a case-control design", xsa: "an analytical cross-sectional design", xsd: "a descriptive cross-sectional survey design", longit: "a longitudinal (panel) design", caseseries: "a case series design", prognostic: "a prognostic cohort design", dta: "a diagnostic accuracy design", validity: "a validation (psychometric) design", srma: "a systematic review with meta-analysis", scoping: "a scoping review", pilot: "a randomised pilot and feasibility design", quasi: "a quasi-experimental design with a non-equivalent control group", prepost: "a one-group pre-test/post-test design" };
  const phrase = PH[k] || "a " + lc(d.name);
  const reason = {
    rct: ["Participants will be randomly allocated to the intervention or control group using computer-generated random numbers in [blocks of 4], with allocation concealed in sequentially numbered opaque sealed envelopes. Outcome assessors will be blinded to group allocation.", "Participants were randomly allocated to the intervention or control group using computer-generated random numbers in [blocks of 4], with allocation concealed in sequentially numbered opaque sealed envelopes. Outcome assessors were blinded to group allocation."],
    crossover: ["Each participant will receive both conditions in random order, separated by a wash-out period of [duration].", "Each participant received both conditions in random order, separated by a wash-out period of [duration]."],
    crct: ["[Clinics/schools] will be randomly allocated to the intervention or control arm, as the intervention is delivered at [cluster] level and individual randomisation would risk contamination.", "[Clinics/schools] were randomly allocated to the intervention or control arm, as the intervention was delivered at [cluster] level and individual randomisation would have risked contamination."],
    quasi: ["Random allocation is not feasible because [reason]; a comparison group from [site] will therefore be used, with outcomes measured before and after the intervention.", "Random allocation was not feasible because [reason]; a comparison group from [site] was therefore used, with outcomes measured before and after the intervention."],
  }[k];
  const p1 = (tense) => `${tense === "future" ? "This study will use" : "This study used"} ${phrase}${topic}${pop}. `;
  return t(
    p1("future") + (reason ? reason[0] + " " : "") + `This design is appropriate because ${because}. The study will be reported according to ${d.guide}.${d.reg ? " " + d.reg.replace(/^Register/, "The protocol will be registered") : ""}`,
    p1("past") + (reason ? reason[1] + " " : "") + `This design was appropriate because ${because}. The study is reported according to ${d.guide}.`
  );
}
export { D as DESIGNS };
