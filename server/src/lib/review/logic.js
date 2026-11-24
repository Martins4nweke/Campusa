// Review workspace (2026-11-24): pure functions (no database) so they can be tested on their own.
//  - duplicate keys for references (DOI, and title + year)
//  - the decision a record gets from the reviewers' votes at a stage
//  - Cohen's kappa and percentage agreement between two reviewers
//  - the PRISMA 2020 flow counts

// ---------------- duplicates
export function doiKey(doi) {
  const d = String(doi || "")
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\/(dx\.)?doi\.org\//, "")
    .replace(/^doi:\s*/, "")
    .replace(/[.,;\s]+$/, "");
  return /^10\.\d{4,9}\/\S+$/.test(d) ? d : null;
}
// Letters and digits only, accents removed, so "Effect of exercise: an RCT." and "effect of exercise an rct" match.
export function titleKey(title) {
  const t = String(title || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/<[^>]+>/g, "")
    .replace(/[^a-z0-9]+/g, "");
  return t.length >= 20 ? t : null; // very short titles ("Editorial") are not safe to match on
}
// Is b a duplicate of a? Same DOI; or same title with the same year (or a missing year).
export function sameRecord(a, b) {
  if (a.doiKey && b.doiKey) return a.doiKey === b.doiKey;
  if (a.titleKey && b.titleKey && a.titleKey === b.titleKey) return !a.year || !b.year || Math.abs(a.year - b.year) <= 1;
  return false;
}
// Mark duplicates in a list of new records against those already kept. Returns, for each new record, the index of the
// earlier record it duplicates: { existingId } for a kept record already in the review, { batchIndex } for an earlier
// record in the same list, or null when it is new.
export function findDuplicates(newRecs, existing) {
  const byDoi = new Map();
  const byTitle = new Map();
  const add = (r, ref) => {
    if (r.doiKey && !byDoi.has(r.doiKey)) byDoi.set(r.doiKey, { r, ref });
    if (r.titleKey) {
      const l = byTitle.get(r.titleKey) || [];
      l.push({ r, ref });
      byTitle.set(r.titleKey, l);
    }
  };
  for (const e of existing) add(e, { existingId: e.id });
  return newRecs.map((r, i) => {
    let hit = r.doiKey ? byDoi.get(r.doiKey) : null;
    if (hit && !sameRecord(hit.r, r)) hit = null;
    if (!hit && r.titleKey) hit = (byTitle.get(r.titleKey) || []).find((x) => sameRecord(x.r, r)) || null;
    if (hit) return hit.ref;
    add(r, { batchIndex: i });
    return null;
  });
}

// ---------------- decisions
// votes: [{ vote: "include"|"exclude"|"maybe", reason }] from different reviewers.
// stage "ta" (title/abstract): "maybe" counts as include (it goes on to full text).
// stage "ft" (full text): only include or exclude (with a reason).
// Returns { decision: "include"|"exclude"|null, conflict: bool, reason }.
export function decide(votes, needed, stage) {
  const v = votes.map((x) => ({ ...x, side: x.vote === "exclude" ? "exclude" : "include" }));
  if (v.length < needed) return { decision: null, conflict: false, reason: null };
  const sides = new Set(v.map((x) => x.side));
  if (sides.size > 1) return { decision: null, conflict: true, reason: null };
  const side = v[0].side;
  let reason = null;
  if (stage === "ft" && side === "exclude") {
    const rs = new Set(v.map((x) => x.reason || ""));
    reason = rs.size === 1 ? v[0].reason || null : null;
    if (rs.size > 1) return { decision: null, conflict: true, reason: null }; // both exclude but for different reasons
  }
  return { decision: side, conflict: false, reason };
}

// ---------------- agreement
// pairs: [[a, b], ...] where a and b are "include"|"exclude" (maybe already turned into include).
export function kappa(pairs) {
  const n = pairs.length;
  if (!n) return { n: 0, agreement: null, kappa: null };
  let agree = 0;
  let aInc = 0;
  let bInc = 0;
  for (const [a, b] of pairs) {
    if (a === b) agree++;
    if (a === "include") aInc++;
    if (b === "include") bInc++;
  }
  const po = agree / n;
  const pe = (aInc / n) * (bInc / n) + (1 - aInc / n) * (1 - bInc / n);
  return { n, agreement: po, kappa: pe >= 1 ? null : (po - pe) / (1 - pe) };
}
// Landis and Koch (1977) labels, the ones most journals expect.
export function kappaLabel(k) {
  if (k == null) return "not defined (every decision was the same)";
  if (k < 0) return "poor";
  if (k <= 0.2) return "slight";
  if (k <= 0.4) return "fair";
  if (k <= 0.6) return "moderate";
  if (k <= 0.8) return "substantial";
  return "almost perfect";
}

// ---------------- PRISMA 2020
// sources: [{ name, kind: "database"|"register"|"other", count }]
// counts: { duplicates, screened, taExcluded, sought, notRetrieved, assessed, ftExcludedByReason: { reason: n }, included }
export function prisma(sources, c) {
  const sum = (k) => sources.filter((s) => s.kind === k).reduce((a, s) => a + s.count, 0);
  return {
    identified: {
      databases: sum("database"),
      registers: sum("register"),
      other: sum("other"),
      bySource: sources.map((s) => ({ name: s.name, kind: s.kind, count: s.count })),
    },
    duplicatesRemoved: c.duplicates,
    screened: c.screened,
    excludedScreening: c.taExcluded,
    awaitingScreening: c.screened - c.taExcluded - c.sought,
    sought: c.sought,
    notRetrieved: c.notRetrieved,
    assessed: c.assessed,
    excludedFullText: c.ftExcludedByReason,
    awaitingFullText: c.assessed - Object.values(c.ftExcludedByReason).reduce((a, b) => a + b, 0) - (c.includedReports ?? c.included),
    included: c.included,
    includedReports: c.includedReports ?? c.included, // package 3: one study can have several reports
  };
}

// ---------------- package 2: data extraction and risk of bias
// The extraction form a review starts with (the lead can rename, add, remove and reorder fields).
export const DEFAULT_FIELDS = [
  { id: "study_id", label: "Study ID (first author, year)", type: "text" },
  { id: "country", label: "Country", type: "text" },
  { id: "setting", label: "Setting (e.g. community, clinic; urban or rural)", type: "text" },
  { id: "design", label: "Study design", type: "choice", options: ["RCT", "Cluster RCT", "Quasi-experimental", "Cohort", "Case-control", "Cross-sectional", "Other"] },
  { id: "n", label: "Sample size (randomised or enrolled)", type: "number" },
  { id: "population", label: "Participants (age, sex, condition)", type: "long" },
  { id: "intervention", label: "Intervention (type, frequency, intensity, duration)", type: "long" },
  { id: "comparator", label: "Comparator", type: "long" },
  { id: "outcomes", label: "Outcomes and how they were measured", type: "long" },
  { id: "followup", label: "Follow-up", type: "text" },
  { id: "findings", label: "Main findings (as reported)", type: "long" },
  { id: "funding", label: "Funding and conflicts of interest", type: "text" },
  { id: "notes", label: "Notes", type: "long" },
];
const FIELD_TYPES = ["text", "long", "number", "choice", "yesno"];
const s = (x, n) => String(x ?? "").trim().slice(0, n);
export function cleanFields(list) {
  if (!Array.isArray(list)) return DEFAULT_FIELDS;
  const seen = new Set();
  const out = [];
  for (const f of list.slice(0, 60)) {
    const label = s(f?.label, 150);
    if (!label) continue;
    let id = s(f?.id, 40).toLowerCase().replace(/[^a-z0-9_]/g, "_") || label.toLowerCase().replace(/[^a-z0-9]+/g, "_").slice(0, 40);
    while (seen.has(id)) id += "_";
    seen.add(id);
    const type = FIELD_TYPES.includes(f?.type) ? f.type : "text";
    out.push({ id, label, type, ...(type === "choice" ? { options: [...new Set((Array.isArray(f.options) ? f.options : []).map((o) => s(o, 80)).filter(Boolean))].slice(0, 30) } : {}), ...(f?.help ? { help: s(f.help, 300) } : {}) });
  }
  return out.length ? out : DEFAULT_FIELDS;
}

// Risk-of-bias judgements only (Varsitor never shows a tool's questions; reviewers use the official tool and record here).
export const ROB_TOOLS = {
  rob2: { name: "RoB 2", levels: ["Low", "Some concerns", "High", "No information"], domains: ["Randomisation process", "Deviations from intended interventions", "Missing outcome data", "Measurement of the outcome", "Selection of the reported result"] },
  robins_i: { name: "ROBINS-I", levels: ["Low", "Moderate", "Serious", "Critical", "No information"], domains: ["Confounding", "Selection of participants", "Classification of interventions", "Deviations from intended interventions", "Missing data", "Measurement of outcomes", "Selection of the reported result"] },
  nos: { name: "Newcastle-Ottawa Scale", levels: ["Good", "Fair", "Poor"], domains: ["Selection (stars)", "Comparability (stars)", "Outcome or exposure (stars)"] },
  robins_e: { name: "ROBINS-E", levels: ["Low", "Some concerns", "High", "Very high", "No information"], domains: ["Confounding", "Measurement of the exposure", "Selection of participants", "Post-exposure interventions", "Missing data", "Measurement of the outcome", "Selection of the reported result"] },
  quadas2: { name: "QUADAS-2", levels: ["Low", "Unclear", "High"], domains: ["Patient selection", "Index test", "Reference standard", "Flow and timing"] },
  jbi: { name: "JBI critical appraisal checklist", levels: ["Include", "Seek further information", "Exclude"], domains: [] },
  other: { name: "Other tool", levels: ["Low", "Unclear", "High"], domains: [] },
};
export function cleanRobSettings(b = {}, old = {}) {
  const tool = ROB_TOOLS[b.robTool] ? b.robTool : ROB_TOOLS[old.robTool] ? old.robTool : "rob2";
  const toolChanged = tool !== old.robTool;
  const domains = Array.isArray(b.robDomains) ? b.robDomains : toolChanged || !Array.isArray(old.robDomains) ? ROB_TOOLS[tool].domains : old.robDomains;
  // 2026-11-24: a tool per study design (e.g. RCT -> RoB 2, Cohort -> ROBINS-I); designs not listed use the default tool.
  const byDesignIn = b.robByDesign === undefined ? old.robByDesign || {} : b.robByDesign || {};
  const robByDesign = {};
  for (const [d, t] of Object.entries(byDesignIn).slice(0, 30)) if (s(d, 80) && ROB_TOOLS[t] && t !== "other" && t !== tool) robByDesign[s(d, 80)] = t;
  return {
    robTool: tool,
    robToolName: tool === "other" ? s(b.robToolName ?? old.robToolName, 80) || "Other tool" : ROB_TOOLS[tool].name,
    robDomains: [...new Set(domains.map((d) => s(d, 80)).filter(Boolean))].slice(0, 12),
    robByDesign,
    // RoB 2 (and ROBINS) judge a result, not a whole study: optional judgements per outcome
    robPerOutcome: b.robPerOutcome === undefined ? !!old.robPerOutcome : !!b.robPerOutcome,
  };
}
// The tool used for a study, from its design. { key, name, levels, domains }
export function robToolFor(st, design) {
  const key = (design && st.robByDesign?.[design]) || (design && Object.entries(st.robByDesign || {}).find(([d]) => d.toLowerCase() === String(design).trim().toLowerCase())?.[1]) || st.robTool || "rob2";
  const isDefault = key === (st.robTool || "rob2");
  const T = ROB_TOOLS[key] || ROB_TOOLS.other;
  return { key, name: isDefault ? st.robToolName || T.name : T.name, levels: T.levels, domains: isDefault ? st.robDomains || T.domains : T.domains, stars: key === "nos" };
}
// The tools a review uses (default first).
export function robToolsInUse(st) {
  const def = st.robTool || "rob2";
  const out = [{ ...robToolFor({ ...st, robByDesign: {} }, null), designs: null }];
  for (const k of new Set(Object.values(st.robByDesign || {})))
    if (k !== def) out.push({ key: k, name: ROB_TOOLS[k].name, levels: ROB_TOOLS[k].levels, domains: ROB_TOOLS[k].domains, stars: k === "nos", designs: Object.entries(st.robByDesign).filter(([, t]) => t === k).map(([d]) => d) });
  return out;
}
// Most severe judgement among several (levels run from best to worst; "No information"/"Unclear" don't count as worse).
export function robWorst(levels, list) {
  const rank = (v) => (/no information/i.test(v || "") ? -1 : levels.indexOf(v));
  return list.filter(Boolean).sort((a, b) => rank(b) - rank(a))[0] || null;
}
const num = (x) => {
  if (x === "" || x == null) return null;
  const v = Number(String(x).replace(",", "."));
  return Number.isFinite(v) ? v : null;
};
const OUT_NUM = ["i_mean", "i_sd", "i_n", "c_mean", "c_sd", "c_n", "i_events", "i_total", "c_events", "c_total",
  // package 3: data as reported (CI bounds or quartiles, range), cluster design, reported effects
  "i_lo", "i_hi", "i_min", "i_max", "c_lo", "c_hi", "c_min", "c_max", "cluster_m", "icc", "es", "es_lo", "es_hi",
  // package 4: before-after correlation
  "prepost_r",
  // reported ratios: % of the reference (unexposed/control) group with the outcome over follow-up, for converting OR/HR to RR
  "base_risk"];
const MEASURES = ["continuous", "dichotomous", "proportion", "effect", "correlation", "rate", "mean", "change"];
const FORMATS = ["mean_sd", "mean_se", "mean_ci", "median_iqr", "median_range", "median_iqr_range"];
// One extraction: { data: {fieldId: value}, outcomes: [ ... ], rob: { overall, domains: {name: level}, note } }
export function cleanExtraction(b = {}, fields = DEFAULT_FIELDS, rob = { robTool: "rob2", robDomains: ROB_TOOLS.rob2.domains }) {
  const data = {};
  for (const f of fields) {
    const v = b.data?.[f.id];
    if (v == null || v === "") continue;
    if (f.type === "number") {
      const x = num(v);
      if (x != null) data[f.id] = x;
    } else if (f.type === "yesno") data[f.id] = ["yes", "no", "unclear"].includes(v) ? v : undefined;
    else data[f.id] = s(v, f.type === "long" ? 6000 : 500);
  }
  const outcomes = (Array.isArray(b.outcomes) ? b.outcomes : []).slice(0, 60).map((o) => {
    const r = { outcome: s(o?.outcome, 150), timepoint: s(o?.timepoint, 60), measure: MEASURES.includes(o?.measure) ? o.measure : "continuous", unit: s(o?.unit, 60), notes: s(o?.notes, 300) };
    r.format = FORMATS.includes(o?.format) ? o.format : "mean_sd";
    r.definition = s(o?.definition, 30) || null;
    r.reverse = !!o?.reverse;
    r.comparison = s(o?.comparison, 80); // several comparisons from one study (subgroups, intensities, conditions)
    // values of numeric study fields that differ by comparison (e.g. the temperature contrast of each arm), for meta-regression
    if (o?.covars && typeof o.covars === "object") {
      const cv = {};
      for (const f of fields || []) if (f.type === "number" && f.id !== "n" && num(o.covars[f.id]) != null) cv[f.id] = num(o.covars[f.id]);
      if (Object.keys(cv).length) r.covars = cv;
    }
    r.paired = o?.paired === true || o?.paired === "yes" ? true : o?.paired === false || o?.paired === "no" ? false : null; // crossover; null = from the design
    r.es_type = ["OR", "RR", "HR", "IRR", "MD", "SMD", "RD"].includes(o?.es_type) ? o.es_type : null;
    for (const k of OUT_NUM) r[k] = num(o?.[k]);
    return r;
  }).filter((o) => o.outcome);
  // risk of bias: the tool follows the study's design (Settings); optionally a judgement per outcome
  const tool = robToolFor(rob, data.design);
  const one = (src) => {
    const domains = {};
    for (const d of tool.domains || []) {
      const v = src?.domains?.[d];
      if (tool.stars) {
        const x = num(v);
        if (x != null) domains[d] = Math.max(0, Math.min(4, Math.round(x)));
      } else if (tool.levels.includes(v)) domains[d] = v;
    }
    return { overall: tool.levels.includes(src?.overall) ? src.overall : null, domains, note: s(src?.note, 2000) };
  };
  const r = { tool: tool.key, ...one(b.rob) };
  if (rob.robPerOutcome && b.rob?.byOutcome && typeof b.rob.byOutcome === "object") {
    const names = new Map(outcomes.map((o) => [o.outcome.toLowerCase(), o.outcome]));
    const by = {};
    for (const [k, v] of Object.entries(b.rob.byOutcome).slice(0, 60)) {
      const name = names.get(String(k).trim().toLowerCase());
      if (!name) continue;
      const x = one(v);
      if (x.overall || Object.keys(x.domains).length || x.note) by[name] = x;
    }
    if (Object.keys(by).length) r.byOutcome = by;
  }
  return { data: JSON.parse(JSON.stringify(data)), outcomes, rob: r };
}
// Fields where two extractions differ (for the lead's comparison).
export function differences(a, b, fields) {
  const out = [];
  for (const f of fields) if (String(a?.data?.[f.id] ?? "").trim().toLowerCase() !== String(b?.data?.[f.id] ?? "").trim().toLowerCase()) out.push(f.id);
  if (JSON.stringify(a?.outcomes || []) !== JSON.stringify(b?.outcomes || [])) out.push("_outcomes");
  if (JSON.stringify(a?.rob || {}) !== JSON.stringify(b?.rob || {})) out.push("_rob");
  return out;
}
