// Jesse (2026-11-24): bulk upload of extracted data from Excel, for reviews whose extraction was done outside Jesse.
//  - Templates by study type (trials, observational associations, prevalence/incidence, before-after, all layouts). Each
//    has a Studies sheet, one sheet per data layout that study type needs, an outcome dictionary, time windows, the
//    allowed values, and a Read me. Every sheet has an EXAMPLE row (ignored on upload).
//  - One parser reads any of the templates (sheets are recognised by name, columns by header), so a workbook can mix
//    layouts: different studies report results differently.
//  - Readiness report: harmonisation run on the data, with a verdict and next steps per outcome.
import * as XLSX from "xlsx";
import { cleanExtraction } from "./logic.js";
import { cleanDict, harmonise, UNIT_GROUPS } from "./harmonise.js";

const KINDS = ["continuous", "dichotomous", "proportion", "effect", "correlation", "rate", "mean", "change"];
const FORMAT_CODES = { meansd: "mean_sd", meanse: "mean_se", meanci: "mean_ci", mean95ci: "mean_ci", medianiqr: "median_iqr", medianrange: "median_range", medianiqrrange: "median_iqr_range", medianiqrandrange: "median_iqr_range" };
const ES_TYPES = ["OR", "RR", "HR", "IRR", "MD", "SMD", "RD"];
const key = (x) => String(x ?? "").toLowerCase().replace(/[^a-z0-9]+/g, "");
const txt = (x) => String(x ?? "").trim();

// ---------------- layouts (sheet name, outcome kind, columns: [header, outcome field or special, help])
// A/B are the two groups: "intervention"/"control" in trial templates, "exposed"/"unexposed" in observational ones.
const armCols = (A, prefix, words) => [
  [`${A}_n`, `${prefix}_n`, `Number analysed in the ${words} group`],
  [`${A}_mean_or_median`, `${prefix}_mean`, "Mean (or median, if reported_as is a median format)"],
  [`${A}_sd_or_se`, `${prefix}_sd`, "SD (or SE when reported_as = mean_se). Leave blank for CI or median formats"],
  [`${A}_lower`, `${prefix}_lo`, "Lower 95% CI (mean_ci) or Q1 (median formats)"],
  [`${A}_upper`, `${prefix}_hi`, "Upper 95% CI (mean_ci) or Q3 (median formats)"],
  [`${A}_min`, `${prefix}_min`, "Minimum (median_range or median_iqr_range)"],
  [`${A}_max`, `${prefix}_max`, "Maximum (median_range or median_iqr_range)"],
];
const COMMON = [
  ["study_id", "_study", "Must match a study_id on the Studies sheet"],
  ["outcome", "outcome", "Outcome name, e.g. Systolic blood pressure (use the same name across studies)"],
  ["timepoint", "timepoint", "When measured, e.g. 12 weeks, 6 months, 1 year (decides the time window)"],
];
const TAIL = [
  ["comparison", "comparison", "Only when a study reports this outcome for several comparisons (e.g. subgroups, intensities, conditions): a short label for each. All are kept and analysed with a three-level model (comparisons within studies)"],
  ["definition", "definition", "Optional: which definition of the outcome this study used (from the dictionary)"],
  ["cluster_size", "cluster_m", "Cluster trials not adjusted for clustering: average cluster size"],
  ["icc", "icc", "Cluster trials: intra-cluster correlation (ICC)"],
  ["notes", "notes", "Anything worth knowing (e.g. adjusted for age and sex; read from a figure)"],
];
function layouts(A = "intervention", B = "control") {
  const wA = A, wB = B;
  return {
    cont2: { sheet: "Continuous (2 groups)", kind: "continuous", cols: [...COMMON, ["unit", "unit", "e.g. mmHg, mmol/L, kg, points"], ["reported_as", "format", "mean_sd, mean_se, mean_ci, median_iqr, median_range or median_iqr_range"], ...armCols(A, "i", wA), ...armCols(B, "c", wB), ["reverse_scale", "reverse", "yes if on this instrument a higher score means the opposite of the others"], ["paired", "paired", "yes for crossover / within-participant comparisons (the same people in both conditions); no for separate groups; blank = from the study design"], ["within_r", "prepost_r", "Within-participant correlation, if reported (paired data only; 0.5 is assumed when blank)"], ...TAIL] },
    events2: { sheet: "Events (2 groups)", kind: "dichotomous", cols: [...COMMON, [`${A}_events`, "i_events", `People with the outcome, ${wA} group`], [`${A}_total`, "i_total", `People analysed, ${wA} group`], [`${B}_events`, "c_events", `People with the outcome, ${wB} group`], [`${B}_total`, "c_total", `People analysed, ${wB} group`], ...TAIL] },
    effect: { sheet: "Reported effects", kind: "effect", cols: [...COMMON, ["effect_type", "es_type", "OR, RR, HR, IRR, MD, SMD or RD"], ["estimate", "es", "The effect as reported (e.g. adjusted OR 1.85)"], ["ci_lower", "es_lo", "Lower 95% CI"], ["ci_upper", "es_hi", "Upper 95% CI"], ["unit", "unit", "For MD only"], ["baseline_risk_percent", "base_risk", "Optional, for converting OR/HR to RR: % of the reference (unexposed or control) group who had the outcome over follow-up"], ...TAIL] },
    prop: { sheet: "Proportion (1 group)", kind: "proportion", cols: [...COMMON, ["cases", "i_events", "Number with the condition"], ["sample_size", "i_total", "Number assessed"], ["definition", "definition", "Optional: definition or threshold used (e.g. BP ≥ 140/90)"], ["cluster_size", "cluster_m", "Cluster sampling without adjustment: average cluster size"], ["icc", "icc", "Intra-cluster correlation"], ["notes", "notes", ""]] },
    mean1: { sheet: "Mean (1 group)", kind: "mean", cols: [...COMMON, ["unit", "unit", "e.g. mmHg"], ["reported_as", "format", "mean_sd, mean_se, mean_ci, median_iqr, median_range or median_iqr_range"], ...armCols("group", "i", "study"), ["notes", "notes", ""]] },
    prepost: { sheet: "Before-after", kind: "change", cols: [...COMMON, ["unit", "unit", "e.g. mmHg"], ["reported_as", "format", "mean_sd, mean_se, mean_ci, median_iqr, median_range or median_iqr_range"], ["n", "i_n", "Number with both measurements"], ["before_mean_or_median", "i_mean", ""], ["before_sd_or_se", "i_sd", ""], ["before_lower", "i_lo", ""], ["before_upper", "i_hi", ""], ["after_mean_or_median", "c_mean", ""], ["after_sd_or_se", "c_sd", ""], ["after_lower", "c_lo", ""], ["after_upper", "c_hi", ""], ["prepost_correlation", "prepost_r", "Before-after correlation if reported (0.5 is assumed if blank)"], ["reverse_scale", "reverse", "yes if a higher score means the opposite of the other studies"], ["notes", "notes", ""]] },
    corr: { sheet: "Correlation", kind: "correlation", cols: [...COMMON, ["r", "es", "Pearson correlation coefficient (−1 to 1)"], ["n", "i_n", "Sample size"], ["notes", "notes", ""]] },
    rate: { sheet: "Incidence rate", kind: "rate", cols: [...COMMON, ["events", "i_events", "Number of new cases"], ["person_time", "i_total", "Total person-time at risk"], ["unit", "unit", "e.g. person-years"], ["notes", "notes", ""]] },
  };
}
export const TEMPLATES = {
  trials: { label: "Randomised and controlled trials (interventions)", arms: ["intervention", "control"], sheets: ["cont2", "events2", "effect", "prepost"] },
  observational: { label: "Observational studies: associations and risk factors", arms: ["exposed", "unexposed"], sheets: ["effect", "events2", "cont2", "corr"] },
  prevalence: { label: "Prevalence and incidence studies", arms: ["intervention", "control"], sheets: ["prop", "rate", "mean1"] },
  prepost: { label: "Before-after (single-group) studies", arms: ["intervention", "control"], sheets: ["prepost", "mean1"] },
  all: { label: "All layouts (mixed study types)", arms: ["group1", "group2"], sheets: ["cont2", "events2", "effect", "prop", "mean1", "prepost", "corr", "rate"] },
};
const EXAMPLES = {
  cont2: ["Systolic blood pressure", "12 weeks", "mmHg", "mean_sd", 40, 128.4, 11.2, "", "", "", "", 38, 136.1, 12.5, "", "", "", "", "no"],
  events2: ["Controlled blood pressure", "6 months", 22, 40, 12, 38],
  effect: ["Hypertension", "", "OR", 1.85, 1.21, 2.83, ""],
  prop: ["Hypertension", "", 312, 1040],
  mean1: ["Systolic blood pressure", "", "mmHg", "median_iqr", 210, 132, "", 121, 145, "", ""],
  prepost: ["Systolic blood pressure", "8 weeks", "mmHg", "mean_sd", 30, 142.0, 14.1, "", "", 133.5, 12.8, "", "", "", "no"],
  corr: ["Physical activity and systolic BP", "", -0.32, 180],
  rate: ["Stroke", "", 18, 4520, "person-years"],
};

// ---------------- template workbook
export function buildTemplate(type, { fields, robTool, robDomains, robLevels, tools = [], dict, studies = [] }) {
  if (tools.length > 1) robDomains = []; // several tools: domain judgements go in the Risk-of-bias template
  const T = TEMPLATES[type] || TEMPLATES.all;
  const L = layouts(...T.arms);
  const wb = XLSX.utils.book_new();
  const fieldCols = fields.filter((f) => f.id !== "study_id");
  const readme = [
    ["Jesse data upload template", T.label],
    [],
    ["How to use"],
    ["1", "Studies sheet: one row per study. study_id (e.g. Okafor 2021) is the key that links every sheet; it must be unique."],
    ["2", "If the study is already in Jesse, put its Jesse record number in jesse_record (or give its DOI); otherwise Jesse can add it as a new included study."],
    ["3", "Enter each result on the sheet that matches how the paper reports it. A study can have rows on several sheets (e.g. means for one outcome, events for another)."],
    ["4", "Enter numbers exactly as reported: Jesse converts SE, 95% CI, medians, units and clusters, and logs every step."],
    ["5", "Use the same outcome name for the same outcome across studies, or list the other names as synonyms on the Outcome dictionary sheet."],
    ["6", "Rows whose study_id starts with EXAMPLE are ignored; delete or overwrite them. Leave cells blank when not reported."],
    ["7", "Upload in Jesse: Extraction > Upload from Excel > Check. Nothing is saved until you confirm, and the readiness report says whether each outcome is ready for meta-analysis."],
    [],
    ["Sheet", "Column", "What to enter"],
    ["Studies", "study_id", "Required. Short unique name, e.g. Okafor 2021 (add a, b for two papers from the same author and year)."],
    ["Studies", "jesse_record", "Optional. The record number shown in Jesse (Records tab)."],
    ["Studies", "doi / title / authors / year / journal", "Used to match the study in Jesse, or to add it if it isn't there."],
    ...fieldCols.map((f) => ["Studies", f.label, f.type === "choice" ? `One of: ${f.options.join(", ")}` : f.type === "yesno" ? "yes, no or unclear" : f.type === "number" ? "A number" : "Text"]),
    tools.length > 1
      ? ["Studies", "rob_overall", `Optional overall risk of bias, on the scale of the tool for the study's design (${tools.map((t) => `${t.name}${t.designs ? ` for ${t.designs.join(", ")}` : " otherwise"}: ${t.levels.join(", ")}`).join("; ")}). Domain judgements: use Jesse's Risk-of-bias template (Risk of bias tab).`]
      : ["Studies", "rob_overall", `Overall risk of bias (${robTool}): ${robLevels.join(", ")}`],
    ...robDomains.map((d) => ["Studies", `rob: ${d}`, /newcastle/i.test(robTool) ? "Stars (0 to 4)" : robLevels.join(", ")]),
    ...T.sheets.flatMap((k) => L[k].cols.filter((c) => c[2]).map((c) => [L[k].sheet, c[0], c[2]])),
    ...fields.filter((f) => f.type === "number" && f.id !== "n").map((f) => ["Data sheets", f.label, "Optional: the value for this comparison when it differs from the study's (e.g. each arm's temperature contrast); used in meta-regression"]),
    ["Outcome dictionary", "outcome", "Outcome name as used on the data sheets"],
    ["Outcome dictionary", "type", `One of: ${KINDS.join(", ")} (continuous and dichotomous compare two groups; effect = reported OR, RR, HR, etc.)`],
    ["Outcome dictionary", "effect", "Dichotomous: RR, OR or RD. Continuous: MD or SMD (Jesse switches to SMD when units can't be converted)."],
    ["Outcome dictionary", "unit", "Reference unit, e.g. mmHg"],
    ["Outcome dictionary", "synonyms", "Other names used for this outcome, separated by ;"],
    ["Outcome dictionary", "definitions", "Optional: definitions used across studies, separated by ; (the first is the reference)"],
    ["Time windows", "label / up_to_weeks", "Optional: time windows for pooling (leave up_to_weeks blank for the last one). Defaults: up to 3, 6, 12 months, over 12 months."],
  ];
  const ws0 = XLSX.utils.aoa_to_sheet(readme);
  ws0["!cols"] = [{ wch: 22 }, { wch: 34 }, { wch: 100 }];
  XLSX.utils.book_append_sheet(wb, ws0, "Read me");
  // Studies
  const sHead = ["study_id", "jesse_record", "doi", "title", "authors", "year", "journal", ...fieldCols.map((f) => f.label), "rob_overall", ...robDomains.map((d) => `rob: ${d}`), "rob_note"];
  const sRows = studies.length
    ? studies.map((s) => [s.studyId || "", s.id, s.doi || "", s.title || "", s.authors || "", s.year || "", s.journal || ""])
    : [["EXAMPLE Okafor 2021", "", "10.1234/example", "Effect of aerobic exercise on blood pressure", "Okafor C; Bello M", 2021, "BMC Public Health"]];
  const ws1 = XLSX.utils.aoa_to_sheet([sHead, ...sRows]);
  ws1["!cols"] = sHead.map((h, i) => ({ wch: i === 3 ? 50 : Math.min(40, Math.max(12, h.length + 2)) }));
  XLSX.utils.book_append_sheet(wb, ws1, "Studies");
  const numCols = fields.filter((f) => f.type === "number" && f.id !== "n").map((f) => f.label);
  for (const k of T.sheets) {
    const lay = L[k];
    const head = [...lay.cols.map((c) => c[0]), ...numCols]; // optional: a comparison's own value of a numeric study field
    const ex = ["EXAMPLE Okafor 2021", ...EXAMPLES[k]];
    const ws = XLSX.utils.aoa_to_sheet([head, ex]);
    ws["!cols"] = head.map((h) => ({ wch: Math.max(11, h.length + 2) }));
    XLSX.utils.book_append_sheet(wb, ws, lay.sheet);
  }
  const dHead = ["outcome", "type", "effect", "unit", "synonyms", "definitions", "higher_is_better"];
  const dRows = (dict.outcomes || []).map((o) => [o.name, o.kind, o.effect || "", o.unit || "", (o.synonyms || []).join("; "), (o.definitions || []).map((d) => d.label).join("; "), o.higherIsBetter == null ? "" : o.higherIsBetter ? "yes" : "no"]);
  const wsD = XLSX.utils.aoa_to_sheet([dHead, ...(dRows.length ? dRows : [["EXAMPLE Systolic blood pressure", "continuous", "MD", "mmHg", "SBP; systolic BP", "", "no"]])]);
  wsD["!cols"] = [{ wch: 32 }, { wch: 14 }, { wch: 8 }, { wch: 10 }, { wch: 40 }, { wch: 40 }, { wch: 16 }];
  XLSX.utils.book_append_sheet(wb, wsD, "Outcome dictionary");
  const wsW = XLSX.utils.aoa_to_sheet([["label", "up_to_weeks"], ...(dict.windows || []).map((w) => [w.label, w.upToWeeks ?? ""])]);
  wsW["!cols"] = [{ wch: 26 }, { wch: 12 }];
  XLSX.utils.book_append_sheet(wb, wsW, "Time windows");
  const lists = [["reported_as", "effect_type", "type", "rob_overall", "yes/no"]];
  const cols = [Object.values({ a: "mean_sd", b: "mean_se", c: "mean_ci", d: "median_iqr", e: "median_range", f: "median_iqr_range" }), ES_TYPES, KINDS, robLevels, ["yes", "no", "unclear"]];
  for (let i = 0; i < Math.max(...cols.map((c) => c.length)); i++) lists.push(cols.map((c) => c[i] ?? ""));
  XLSX.utils.book_append_sheet(wb, XLSX.utils.aoa_to_sheet(lists), "Allowed values");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}

// ---------------- parsing
const yes = (v) => /^(y|yes|true|1|x)$/i.test(txt(v));
const isNum = (v) => v === "" || v == null || Number.isFinite(Number(String(v).replace(",", ".").replace(/\s/g, "")));
function sheetRows(ws) {
  const aoa = XLSX.utils.sheet_to_json(ws, { header: 1, defval: "", raw: true, blankrows: false });
  const hi = aoa.findIndex((r) => r.some((c) => key(c) === "studyid" || key(c) === "outcome" || key(c) === "label"));
  if (hi < 0) return { head: [], rows: [] };
  return { head: aoa[hi].map((h) => txt(h)), rows: aoa.slice(hi + 1).map((r, i) => ({ row: hi + i + 2, cells: r })) };
}
// header text -> outcome field, for any arm wording
// control words first, so "group2_" is never read as "group"
const ARM_WORDS = { c: ["control", "unexposed", "group2", "comparator", "comparison"], i: ["intervention", "exposed", "group1", "group", "treatment", "experimental", "cases"] };
function colField(h, lay) {
  const k = key(h);
  for (const c of lay.cols) if (key(c[0]) === k) return c[1];
  for (const [p, words] of Object.entries(ARM_WORDS))
    for (const w of words)
      if (k.startsWith(w)) {
        const rest = k.slice(w.length);
        const m = { n: "n", meanormedian: "mean", mean: "mean", median: "mean", sdorse: "sd", sd: "sd", se: "sd", lower: "lo", upper: "hi", q1: "lo", q3: "hi", min: "min", max: "max", events: "events", total: "total" }[rest];
        if (m) return `${p}_${m}`;
      }
  return null;
}
function findLayout(name) {
  const k = key(name);
  const all = layouts();
  for (const [id, lay] of Object.entries(all)) if (key(lay.sheet) === k) return { id, lay };
  const loose = { continuous: "cont2", events: "events2", dichotomous: "events2", effects: "effect", reportedeffects: "effect", proportion: "prop", prevalence: "prop", mean: "mean1", beforeafter: "prepost", prepost: "prepost", correlation: "corr", incidence: "rate", rate: "rate" };
  for (const [w, id] of Object.entries(loose)) if (k.startsWith(w)) return { id, lay: all[id] };
  return null;
}

// Read a workbook into studies (characteristics, risk of bias, outcomes), a dictionary and time windows, with issues.
export function parseWorkbook(buffer, { fields, robTool, robDomains, robLevels, toolFor }) {
  let wb;
  try {
    wb = XLSX.read(buffer, { type: "buffer" });
  } catch {
    return { fatal: "This file couldn't be read as a spreadsheet. Save it as .xlsx and try again." };
  }
  const issues = [];
  const err = (sheet, row, col, msg) => issues.push({ level: "error", sheet, row, col, msg });
  const warn = (sheet, row, col, msg) => issues.push({ level: "warning", sheet, row, col, msg });
  const byKey = new Map();
  const studies = [];
  const sheets = [];
  // Studies
  const sName = wb.SheetNames.find((n) => key(n) === "studies");
  if (!sName) return { fatal: 'The workbook has no "Studies" sheet. Download a template from Jesse and fill it in.' };
  {
    const { head, rows } = sheetRows(wb.Sheets[sName]);
    const col = (pred) => head.findIndex(pred);
    const iId = col((h) => key(h) === "studyid");
    if (iId < 0) return { fatal: 'The Studies sheet has no "study_id" column.' };
    const fixed = { jesse_record: col((h) => ["jesserecord", "record", "recordid"].includes(key(h))), doi: col((h) => key(h) === "doi"), title: col((h) => key(h) === "title"), authors: col((h) => key(h) === "authors"), year: col((h) => key(h) === "year"), journal: col((h) => key(h) === "journal"), rob_overall: col((h) => ["roboverall", "overallriskofbias", "riskofbias"].includes(key(h))), rob_note: col((h) => key(h) === "robnote") };
    const fCols = fields.filter((f) => f.id !== "study_id").map((f) => [f, col((h) => key(h) === key(f.label) || key(h) === key(f.id))]);
    const dCols = robDomains.map((d) => [d, col((h) => key(h) === key("rob: " + d) || key(h) === key(d))]);
    let used = 0;
    for (const { row, cells } of rows) {
      const id = txt(cells[iId]);
      if (!id || /^example/i.test(id)) continue;
      if (byKey.has(key(id))) {
        err(sName, row, "study_id", `"${id}" appears twice. Each study needs its own study_id.`);
        continue;
      }
      used++;
      const s = { studyId: id, row, record: fixed.jesse_record >= 0 ? Number(cells[fixed.jesse_record]) || null : null, data: { study_id: id }, rob: { domains: {} }, outcomes: [] };
      for (const k of ["doi", "title", "authors", "journal"]) s[k] = fixed[k] >= 0 ? txt(cells[fixed[k]]) : "";
      s.year = fixed.year >= 0 && Number(cells[fixed.year]) ? Math.round(Number(cells[fixed.year])) : null;
      for (const [f, i] of fCols) {
        if (i < 0) continue;
        const v = cells[i];
        if (v === "" || v == null) continue;
        if (f.type === "number" && !isNum(v)) err(sName, row, f.label, `"${v}" isn't a number.`);
        else if (f.type === "choice" && !f.options.some((o) => key(o) === key(v))) warn(sName, row, f.label, `"${v}" isn't one of the options (${f.options.join(", ")}); kept as text.`), (s.data[f.id] = txt(v));
        else if (f.type === "choice") s.data[f.id] = f.options.find((o) => key(o) === key(v));
        else if (f.type === "yesno") s.data[f.id] = /^y/i.test(txt(v)) ? "yes" : /^n/i.test(txt(v)) ? "no" : "unclear";
        else s.data[f.id] = f.type === "number" ? Number(String(v).replace(",", ".")) : txt(v);
      }
      if (fixed.rob_overall >= 0 && txt(cells[fixed.rob_overall])) {
        const t = toolFor ? toolFor(s.data.design) : { name: robTool, levels: robLevels };
        const lv = t.levels.find((l) => key(l) === key(cells[fixed.rob_overall]));
        if (lv) s.rob.overall = lv;
        else err(sName, row, "rob_overall", `"${cells[fixed.rob_overall]}" isn't a ${t.name} level (${t.levels.join(", ")})${toolFor ? ` (the tool for ${s.data.design || "studies without a design"} in this review)` : ""}.`);
      }
      const t0 = toolFor ? toolFor(s.data.design) : { domains: robDomains, levels: robLevels, stars: robTool === "nos" || /newcastle/i.test(robTool) };
      let skipped = false;
      for (const [d, i] of dCols) {
        if (i < 0 || !txt(cells[i])) continue;
        if (!t0.domains.includes(d)) {
          if (!skipped) warn(sName, row, `rob: ${d}`, `${id} is assessed with ${t0.name} (its design), so these domain columns were ignored. Use the Risk-of-bias template.`);
          skipped = true;
          continue;
        }
        if (t0.stars) s.rob.domains[d] = Number(cells[i]);
        else {
          const lv = t0.levels.find((l) => key(l) === key(cells[i]));
          if (lv) s.rob.domains[d] = lv;
          else err(sName, row, `rob: ${d}`, `"${cells[i]}" isn't one of ${t0.levels.join(", ")}.`);
        }
      }
      if (fixed.rob_note >= 0) s.rob.note = txt(cells[fixed.rob_note]);
      byKey.set(key(id), s);
      studies.push(s);
    }
    sheets.push({ sheet: sName, rows: used });
    if (!used) issues.push({ level: "error", sheet: sName, row: null, col: null, msg: "No studies listed (rows starting with EXAMPLE are ignored)." });
  }
  // data sheets
  for (const name of wb.SheetNames) {
    const found = findLayout(name);
    if (!found || key(name) === "studies") continue;
    const { lay } = found;
    const { head, rows } = sheetRows(wb.Sheets[name]);
    const map = head.map((h) => colField(h, lay) || (key(h) === "studyid" ? "_study" : null));
    if (!map.includes("_study")) {
      err(name, 1, "study_id", "This sheet has no study_id column, so it was skipped.");
      continue;
    }
    const numF = fields.filter((f) => f.type === "number" && f.id !== "n");
    head.forEach((h, i) => {
      if (!h || map[i]) return;
      const f = numF.find((x) => key(x.label) === key(h) || key(x.id) === key(h));
      if (f) map[i] = `cov:${f.id}`;
      else warn(name, 1, h, "Column not recognised; ignored.");
    });
    let used = 0;
    for (const { row, cells } of rows) {
      const get = (f) => {
        const i = map.indexOf(f);
        return i < 0 ? "" : cells[i];
      };
      const sid = txt(get("_study"));
      if (!sid || /^example/i.test(sid)) continue;
      if (cells.every((c, i) => c === "" || ["_study"].includes(map[i]))) continue;
      const s = byKey.get(key(sid));
      if (!s) {
        err(name, row, "study_id", `"${sid}" isn't on the Studies sheet.`);
        continue;
      }
      const o = { outcome: txt(get("outcome")), timepoint: txt(get("timepoint")), measure: lay.kind, unit: txt(get("unit")), notes: txt(get("notes")), definition: txt(get("definition")) };
      if (!o.outcome) {
        err(name, row, "outcome", "Outcome name missing.");
        continue;
      }
      if (map.includes("format")) {
        const f = txt(get("format"));
        o.format = f ? FORMAT_CODES[key(f).replace(/and|with|\(|\)/g, "")] || FORMAT_CODES[key(f)] : "mean_sd";
        if (!o.format) {
          err(name, row, "reported_as", `"${f}" isn't a format Jesse knows (mean_sd, mean_se, mean_ci, median_iqr, median_range, median_iqr_range).`);
          continue;
        }
      }
      if (map.includes("es_type")) {
        const t = txt(get("es_type")).toUpperCase();
        if (!ES_TYPES.includes(t)) {
          err(name, row, "effect_type", t ? `"${t}" isn't one of ${ES_TYPES.join(", ")}.` : "effect_type missing (OR, RR, HR, IRR, MD, SMD or RD).");
          continue;
        }
        o.es_type = t;
      }
      if (map.includes("reverse")) o.reverse = yes(get("reverse"));
      if (map.includes("comparison")) o.comparison = txt(get("comparison"));
      if (map.includes("paired") && txt(get("paired"))) o.paired = yes(get("paired")) ? true : /^(n|no|false|0)$/i.test(txt(get("paired"))) ? false : null;
      let bad = false;
      map.forEach((f, i) => {
        if (!f || ["_study", "outcome", "timepoint", "unit", "notes", "definition", "format", "es_type", "reverse", "comparison", "paired"].includes(f)) return;
        const v = cells[i];
        if (v === "" || v == null) return;
        if (f.startsWith("cov:")) {
          if (isNum(v)) (o.covars ||= {})[f.slice(4)] = Number(String(v).replace(",", "."));
          else warn(name, row, head[i], `"${v}" isn't a number; ignored.`);
          return;
        }
        if (!isNum(v)) {
          err(name, row, head[i], `"${v}" isn't a number. Enter numbers only (put text in notes).`);
          bad = true;
        } else o[f] = Number(String(v).replace(",", ".").replace(/\s/g, ""));
      });
      if (bad) continue;
      // quick sense checks (harmonisation does the full check)
      if (o.i_events != null && o.i_total != null && o.i_events > o.i_total && lay.kind !== "rate") err(name, row, "events", "More events than people in a group.");
      if (o.c_events != null && o.c_total != null && o.c_events > o.c_total) err(name, row, "events", "More events than people in a group.");
      if (o.format === "mean_sd" && (o.i_sd < 0 || o.c_sd < 0)) err(name, row, "sd", "SD can't be negative.");
      if (o.es_lo != null && o.es_hi != null && o.es_lo > o.es_hi) err(name, row, "ci_lower", "Lower CI is above the upper CI.");
      if (o.prepost_r != null && !(o.prepost_r > -1 && o.prepost_r < 1)) err(name, row, map.includes("prepost_r") ? head[map.indexOf("prepost_r")] : "correlation", `A correlation must be between −1 and 1 (got ${o.prepost_r}).`);
      if (o.icc != null && !(o.icc >= 0 && o.icc < 1)) err(name, row, "icc", `The ICC must be between 0 and 1 (got ${o.icc}).`);
      if (o.base_risk != null && !(o.base_risk > 0 && o.base_risk < 100)) err(name, row, "baseline_risk_percent", `The reference group's risk is a percentage between 0 and 100 (got ${o.base_risk}); enter 12 for 12%.`);
      if (o.es != null && o.es_lo != null && o.es_hi != null && (o.es < o.es_lo || o.es > o.es_hi)) warn(name, row, "estimate", "The estimate is outside its CI: check the numbers.");
      if (["OR", "RR", "HR", "IRR"].includes(o.es_type) && (o.es <= 0 || o.es_lo <= 0)) err(name, row, "estimate", "Ratios and their CIs must be above 0 (enter the ratio, not its log).");
      if (!o.timepoint && ["continuous", "dichotomous", "change"].includes(lay.kind)) warn(name, row, "timepoint", "No time point: Jesse can't put this result in a time window.");
      s.outcomes.push({ ...o, _sheet: name, _row: row });
      used++;
    }
    sheets.push({ sheet: name, rows: used });
  }
  if (studies.length && !studies.some((s) => s.outcomes.length))
    issues.push({ level: "warning", sheet: null, row: null, col: null, msg: "No results were read: the outcome sheets (Continuous, Events, Reported effects…) are empty or hold only the EXAMPLE row, which is ignored. Only the study details were read. Add one row per result (study_id, outcome, time point, then the numbers) and upload again." });
  // dictionary and windows (optional)
  let dict = null;
  const dName = wb.SheetNames.find((n) => key(n).includes("dictionary"));
  if (dName) {
    const { head, rows } = sheetRows(wb.Sheets[dName]);
    const c = (k) => head.findIndex((h) => key(h) === k);
    const out = [];
    for (const { row, cells } of rows) {
      const name = txt(cells[c("outcome")]);
      if (!name || /^example/i.test(name)) continue;
      const kind = KINDS.find((k) => key(k) === key(cells[c("type")])) || ({ binary: "dichotomous", events: "dichotomous", prevalence: "proportion", effects: "effect", beforeafter: "change" }[key(cells[c("type")])] || null);
      if (!kind) {
        err(dName, row, "type", `"${cells[c("type")]}" isn't a type (${KINDS.join(", ")}).`);
        continue;
      }
      const defs = txt(cells[c("definitions")]).split(/;/).map(txt).filter(Boolean);
      out.push({ name, kind, effect: txt(cells[c("effect")]).toUpperCase(), unit: txt(cells[c("unit")]), synonyms: txt(cells[c("synonyms")]).split(/;/).map(txt).filter(Boolean), definitions: defs.map((l, i) => ({ key: `d${i + 1}`, label: l, reference: i === 0 })), higherIsBetter: c("higherisbetter") >= 0 && txt(cells[c("higherisbetter")]) ? yes(cells[c("higherisbetter")]) : undefined });
    }
    if (out.length) dict = { outcomes: out };
  }
  const wName = wb.SheetNames.find((n) => key(n) === "timewindows");
  if (wName) {
    const { head, rows } = sheetRows(wb.Sheets[wName]);
    const iL = head.findIndex((h) => key(h) === "label");
    const iW = head.findIndex((h) => key(h) === "uptoweeks");
    const w = rows.map(({ cells }) => ({ label: txt(cells[iL]), upToWeeks: txt(cells[iW]) === "" ? null : Number(cells[iW]) })).filter((x) => x.label);
    if (w.length) (dict ||= {}).windows = w;
  }
  return { studies, dict, issues, sheets };
}

// Unit group for an outcome added automatically: from its name first (mg/dL means different things for glucose and
// cholesterol), otherwise the one group that holds every unit used.
const NAME_GROUP = [[/glucose|sugar|fpg|fbg/i, "glucose"], [/hba1c|glycated|a1c/i, "hba1c"], [/triglycer/i, "triglycerides"], [/cholesterol|ldl|hdl/i, "cholesterol"], [/creatinine/i, "creatinine"], [/pressure|\bs?d?bp\b|systolic|diastolic|map\b/i, "pressure"]];
export function guessGroup(name, units) {
  const u = [...new Set(units.map((x) => String(x).trim().toLowerCase().replace(/\s+/g, "").replace("μ", "µ")).filter(Boolean))];
  for (const [re, g] of NAME_GROUP) if (re.test(name) && UNIT_GROUPS[g] && u.every((x) => UNIT_GROUPS[g].units[x])) return g;
  const fits = Object.entries(UNIT_GROUPS).filter(([, g]) => u.length && u.every((x) => g.units[x]));
  return fits.length === 1 && u.length > 1 ? fits[0][0] : "";
}
// "SBP" vs "Systolic blood pressure", "QoL" vs "Quality of life": likely the same outcome.
const initials = (x, all) => String(x).toLowerCase().replace(/[^a-z ]+/g, " ").split(/\s+/).filter((w) => w && (all || !["of", "and", "the", "in", "on", "to", "a"].includes(w))).map((w) => w[0]).join("");
const words = (x) => new Set(String(x).toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2));
export function sameOutcome(a, b) {
  const ka = key(a), kb = key(b);
  if (ka === kb) return false;
  const acro = (short, long) => short.length >= 2 && short.length <= 6 && !/\s/.test(String(short).trim()) && (initials(long) === key(short) || initials(long, true) === key(short));
  if (acro(a, b) || acro(b, a)) return true;
  const A = words(a), B = words(b);
  const inter = [...A].filter((w) => B.has(w)).length;
  return inter >= 2 && inter / Math.max(A.size, B.size) >= 0.75;
}

// Merge an uploaded dictionary (and, if asked, new outcome names from the data) into the review's dictionary.
export function mergeDict(old, up, studies, addNames) {
  const d = cleanDict(old || {});
  const added = [];
  const norm = (x) => key(x);
  const has = (name) => d.outcomes.find((o) => [o.name, ...(o.synonyms || [])].some((n) => norm(n) === norm(name)));
  for (const o of up?.outcomes || []) {
    const i = d.outcomes.findIndex((x) => norm(x.name) === norm(o.name));
    if (i >= 0) d.outcomes[i] = { ...d.outcomes[i], ...o, key: d.outcomes[i].key };
    else d.outcomes.push(o), added.push(o.name);
  }
  if (up?.windows) d.windows = up.windows;
  if (addNames) {
    const seen = new Map();
    for (const s of studies) for (const o of s.outcomes) if (!has(o.outcome)) {
      const k = norm(o.outcome);
      const e = seen.get(k) || { name: o.outcome, kinds: new Map(), units: new Map(), es: new Map() };
      e.kinds.set(o.measure, (e.kinds.get(o.measure) || 0) + 1);
      if (o.unit) e.units.set(o.unit, (e.units.get(o.unit) || 0) + 1);
      seen.set(k, e);
    }
    const top = (m) => [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
    for (const e of seen.values()) {
      if (e.kinds.size > 1) {
        // the same name entered as different kinds of data: one dictionary entry per kind
        for (const kind of e.kinds.keys()) {
          const name = `${e.name} (${kind})`;
          d.outcomes.push({ name, kind, unit: top(e.units), effect: kind === "dichotomous" ? "RR" : kind === "continuous" ? "MD" : "", synonyms: [] });
          added.push(name);
        }
        continue;
      }
      const kind = top(e.kinds);
      const cont = ["continuous", "mean", "change"].includes(kind);
      const unitGroup = cont ? guessGroup(e.name, [...e.units.keys()]) : "";
      d.outcomes.push({ name: e.name, kind, unitGroup, unit: cont ? (unitGroup && e.units.size > 1 ? UNIT_GROUPS[unitGroup].base : top(e.units)) : "", effect: kind === "dichotomous" ? "RR" : kind === "continuous" ? "MD" : "", synonyms: [] });
      added.push(e.name);
    }
    // rows whose name was split by kind get the kind suffix so they map
    const split = new Set(d.outcomes.filter((o) => / \((continuous|dichotomous|proportion|effect|correlation|rate|mean|change)\)$/.test(o.name)).map((o) => norm(o.name)));
    for (const s of studies) for (const o of s.outcomes) if (!has(o.outcome) && split.has(norm(`${o.outcome} (${o.measure})`))) o.outcome = `${o.outcome} (${o.measure})`;
  }
  // a unit group for outcomes that have none, from the units the studies used (so s -> min, kPa -> mmHg convert)
  for (const o of d.outcomes)
    if (!o.unitGroup && ["continuous", "mean", "change"].includes(o.kind)) {
      const units = [o.unit, ...studies.flatMap((s) => s.outcomes.filter((x) => [o.name, ...(o.synonyms || [])].some((n) => norm(n) === norm(x.outcome))).map((x) => x.unit))].filter(Boolean);
      const g = guessGroup(o.name, units);
      if (g) o.unitGroup = g;
    }
  const clean = cleanDict(d);
  // definitions written as labels on the data sheets -> keys
  for (const s of studies)
    for (const o of s.outcomes) {
      if (!o.definition) continue;
      const entry = clean.outcomes.find((x) => [x.name, ...(x.synonyms || [])].some((n) => norm(n) === norm(o.outcome)));
      const def = entry?.definitions.find((x) => norm(x.label) === norm(o.definition) || x.key === o.definition);
      o.definition = def ? def.key : "";
    }
  return { dict: clean, added };
}
export function toExtraction(s, base, fields, robSettings) {
  // values in the upload win; blank cells keep what Jesse already has; outcomes are replaced only if the upload has some
  const data = { ...(base?.data || {}), ...s.data };
  const rob = { overall: s.rob.overall || base?.rob?.overall || null, domains: { ...(base?.rob?.domains || {}), ...s.rob.domains }, note: s.rob.note || base?.rob?.note || "" };
  const outcomes = s.outcomes.length ? s.outcomes.map(({ _sheet, _row, ...o }) => o) : base?.outcomes || [];
  return cleanExtraction({ data, outcomes, rob }, fields, robSettings);
}

// ---------------- readiness report (after harmonisation)
export function readiness(result, { studies, pending = 0, rowSource = new Map(), results = null, dictSize = null }) {
  const outcomes = (result.groups || []).map((g) => {
    const P = g.poolability;
    const bad = g.rows.filter((x) => x.used && x.error).map((x) => ({ study: x.label, problem: x.error, where: rowSource.get(`${x.study}|${g.key}`) || null }));
    const steps = [];
    if (bad.length) steps.push(`Fix ${bad.length} result${bad.length > 1 ? "s" : ""} with missing or impossible numbers (listed below), then upload again.`);
    const reasonText = (P.reasons || []).join(" ");
    if (/Only one study|No study has usable data/.test(reasonText)) steps.push("Check whether other studies report this outcome under another name: add that name as a synonym in the Outcome dictionary sheet. If not, report this outcome narratively (SWiM).");
    if (/Different effect measures/.test(reasonText)) steps.push("Reported effects use different measures: split them into separate outcomes (e.g. 'Hypertension (OR)' and 'Hypertension (HR)'), or pool only one measure.");
    if (/mixed/.test(reasonText)) steps.push("Pool randomised and non-randomised studies separately, or analyse with a subgroup by design.");
    if (/alternative definition with no crosswalk/.test(reasonText)) steps.push("Add a crosswalk for the alternative definitions in the Harmonise tab (from the literature), or analyse them separately.");
    if (/medians/.test(reasonText)) steps.push("Plan a sensitivity analysis without the studies whose means were estimated from medians.");
    if (/Time points weren't recorded/.test(reasonText)) steps.push("Add the time point for each result (timepoint column).");
    if (/high risk of bias/.test(reasonText)) steps.push("Plan a sensitivity analysis restricted to studies at lower risk of bias.");
    if (/Only \d studies: heterogeneity/.test(reasonText)) steps.push("Use REML with the Hartung-Knapp adjustment (Jesse's default) and interpret heterogeneity cautiously.");
    const verdict = P.level === "green" ? "Ready: proceed to analysis." : P.level === "amber" ? "Can proceed to analysis, with the cautions below." : "Not ready for meta-analysis.";
    return { key: g.key, name: g.name, window: g.window, kind: g.kind, measure: g.measure, k: P.studies ?? P.k, comparisons: P.k, rows: g.rows.length, level: P.level, verdict, recommend: P.recommend, reasons: P.reasons, info: P.info, steps, problems: bad, flags: g.rows.filter((x) => x.used && x.flags?.length).map((x) => ({ study: x.label, flags: x.flags })) };
  });
  const general = [];
  for (const o of outcomes) {
    const like = outcomes.filter((x) => x !== o && x.kind === o.kind && sameOutcome(o.name, x.name));
    if (like.length && o.k <= Math.max(...like.map((x) => x.k))) o.steps.unshift(`"${o.name}" may be the same outcome as ${like.map((x) => `"${x.name}"`).join(" or ")}. If so, list "${o.name}" as a synonym of ${like.length > 1 ? "it" : `"${like[0].name}"`} in the Outcome dictionary sheet (or the Harmonise tab) and check again; the studies are then pooled together.`), (o.maybeSame = like.map((x) => x.name));
  }
  const maybe = outcomes.filter((o) => o.maybeSame);
  if (maybe.length) general.push({ level: "amber", text: `Possible duplicate outcome names: ${maybe.map((o) => `"${o.name}" / "${o.maybeSame[0]}"`).join("; ")}. Jesse doesn't merge them by itself: confirm by adding the synonym.` });
  if (result.unmapped?.length) general.push({ level: "amber", text: `${result.unmapped.length} outcome name${result.unmapped.length > 1 ? "s aren't" : " isn't"} in the outcome dictionary, so ${result.unmapped.length > 1 ? "they" : "it"} won't be analysed: ${result.unmapped.map((u) => `${u.name} (${u.rows} result${u.rows > 1 ? "s" : ""})`).join("; ")}. Add them as outcomes or as synonyms of an existing outcome.` });
  if (pending) general.push({ level: "amber", text: `${pending} included stud${pending === 1 ? "y has" : "ies have"} no data yet.` });
  if (!studies) general.push({ level: "red", text: "No study has data yet." });
  const ready = outcomes.filter((o) => o.level !== "red");
  const overall = !outcomes.length ? "red" : ready.length === outcomes.length && outcomes.every((o) => o.level === "green") ? "green" : ready.length ? "amber" : "red";
  const summary = !outcomes.length
    ? results === 0
      ? "Nothing can be analysed yet: none of the studies has any results. Fill the outcome sheets (one row per result; EXAMPLE rows are ignored) and upload again, or enter results in the Extraction tab."
      : dictSize === 0
        ? "Nothing can be analysed yet: the studies have results, but the outcome dictionary is empty. Tick \"Add new outcome names to the outcome dictionary\" and upload again, or build the dictionary in the Harmonise tab."
        : "Nothing can be analysed yet: no result maps to an outcome in the dictionary."
    : overall === "green"
      ? `All ${outcomes.length} outcome${outcomes.length > 1 ? "s are" : " is"} ready. Proceed to the Analysis tab.`
      : `${ready.length} of ${outcomes.length} outcome${outcomes.length > 1 ? "s" : ""} can go to analysis${ready.length < outcomes.length ? `; ${outcomes.length - ready.length} need${outcomes.length - ready.length === 1 ? "s" : ""} attention or narrative synthesis` : " (with cautions)"}.`;
  return { overall, summary, general, outcomes };
}
export { harmonise };

// ---------------- risk-of-bias template (one sheet per tool in use; one row per study, plus rows per outcome)
const sheetName = (x) => String(x).replace(/[\[\]:*?/\\]/g, " ").trim().slice(0, 31) || "Tool";
export function buildRobTemplate({ tools, perOutcome, studies, toolFor }) {
  const wb = XLSX.utils.book_new();
  const readme = [
    ["Jesse risk-of-bias template"],
    [],
    ["1", "Assess each study with the official tool for its design (links in Jesse's Risk of bias tab). Record only your judgements here; Jesse doesn't hold the tools' questions."],
    ["2", "Each sheet is one tool. A study goes on the sheet of the tool its design uses in this review: " + tools.map((t) => `${t.name}${t.designs ? ` (${t.designs.join(", ")})` : " (all other designs)"}`).join("; ") + "."],
    ["3", "study_id or jesse_record identifies the study (both are filled in for the studies already in Jesse). The design column is for information only."],
    perOutcome
      ? ["4", "outcome: leave blank for the whole-study judgement. Add a row per outcome when the judgement differs for that result (RoB 2 assesses results, not studies); outcomes without their own row use the whole-study judgement."]
      : ["4", "Judgements are per study. To judge per outcome, switch it on in Jesse (Settings > Risk of bias) and download the template again."],
    ["5", "Use the exact levels on the Allowed values sheet. Leave a cell blank to keep what Jesse already has. Newcastle-Ottawa domains take a number of stars."],
    ["6", "Upload in Jesse: Risk of bias > Upload from Excel > Check, then Import. The traffic-light and summary plots are drawn from the judgements."],
  ];
  const ws0 = XLSX.utils.aoa_to_sheet(readme);
  ws0["!cols"] = [{ wch: 4 }, { wch: 140 }];
  XLSX.utils.book_append_sheet(wb, ws0, "Read me");
  const used = new Set(["read me", "allowed values"]);
  for (const t of tools) {
    let name = sheetName(t.name);
    while (used.has(name.toLowerCase())) name = name.slice(0, 29) + " 2";
    used.add(name.toLowerCase());
    t.sheet = name;
    const head = ["study_id", "jesse_record", "design", ...(perOutcome ? ["outcome"] : []), ...t.domains, "overall", "support"];
    const rows = [];
    for (const s of studies.filter((x) => toolFor(x.design).key === t.key)) {
      const r0 = s.rob?.tool && s.rob.tool !== t.key ? {} : s.rob || {};
      const line = (outcome, j) => [s.studyId, s.id, s.design || "", ...(perOutcome ? [outcome] : []), ...t.domains.map((d) => j?.domains?.[d] ?? ""), j?.overall || "", j?.note || ""];
      rows.push(line("", r0));
      if (perOutcome) for (const o of s.outcomes) rows.push(line(o, r0.byOutcome?.[o] || {}));
    }
    if (!rows.length) rows.push(["EXAMPLE Okafor 2021", "", "", ...(perOutcome ? [""] : []), ...t.domains.map(() => (t.stars ? 3 : t.levels[0])), t.levels[0], "Allocation concealed with sealed envelopes (p. 4)"]);
    const ws = XLSX.utils.aoa_to_sheet([head, ...rows]);
    ws["!cols"] = head.map((h, i) => ({ wch: i === 0 ? 24 : h === "support" ? 50 : Math.max(10, Math.min(28, h.length + 2)) }));
    XLSX.utils.book_append_sheet(wb, ws, name);
  }
  // Allowed values: one column per tool (domains and overall use the same levels; Newcastle-Ottawa domains take stars)
  const colsV = tools.map((t) => [t.name, ...t.levels, ...(t.stars ? ["", "Domains: 0 to 4 stars"] : [])]);
  const lv = Array.from({ length: Math.max(...colsV.map((c) => c.length)) }, (_, i) => colsV.map((c) => c[i] ?? ""));
  const wsV = XLSX.utils.aoa_to_sheet(lv);
  wsV["!cols"] = tools.map(() => ({ wch: 26 }));
  XLSX.utils.book_append_sheet(wb, wsV, "Allowed values");
  return XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
}
export function parseRobWorkbook(buffer, { tools }) {
  let wb;
  try {
    wb = XLSX.read(buffer, { type: "buffer" });
  } catch {
    return { fatal: "This file couldn't be read as a spreadsheet. Save it as .xlsx and try again." };
  }
  const issues = [];
  const rows = [];
  const sheets = [];
  for (const name of wb.SheetNames) {
    if (["readme", "allowedvalues"].includes(key(name))) continue;
    const t = tools.find((x) => key(sheetName(x.name)) === key(name) || key(x.name) === key(name) || key(x.key) === key(name));
    if (!t) {
      issues.push({ level: "warning", sheet: name, row: null, col: null, msg: `No tool in this review is called "${name}", so the sheet was skipped. Tools in use: ${tools.map((x) => x.name).join(", ")} (Settings > Risk of bias).` });
      continue;
    }
    const { head, rows: data } = sheetRows(wb.Sheets[name]);
    const c = (k) => head.findIndex((h) => key(h) === k);
    const iId = c("studyid"), iRec = c("jesserecord"), iOut = c("outcome"), iOv = c("overall"), iNote = head.findIndex((h) => ["support", "note", "notes"].includes(key(h)));
    const dCols = t.domains.map((d) => [d, head.findIndex((h) => key(h) === key(d))]);
    dCols.filter(([, i]) => i < 0).forEach(([d]) => issues.push({ level: "warning", sheet: name, row: 1, col: d, msg: `No column for the domain "${d}".` }));
    let n = 0;
    for (const { row, cells } of data) {
      const sid = iId >= 0 ? txt(cells[iId]) : "";
      const rec = iRec >= 0 && Number(cells[iRec]) ? Number(cells[iRec]) : null;
      if ((!sid && !rec) || /^example/i.test(sid)) continue;
      const j = { sheet: name, row, tool: t, studyId: sid, record: rec, outcome: iOut >= 0 ? txt(cells[iOut]) : "", domains: {}, overall: null, note: iNote >= 0 ? txt(cells[iNote]) : "" };
      let bad = false;
      for (const [d, i] of dCols) {
        if (i < 0 || txt(cells[i]) === "") continue;
        if (t.stars) {
          const x = Number(cells[i]);
          if (!Number.isInteger(x) || x < 0 || x > 4) issues.push({ level: "error", sheet: name, row, col: d, msg: `"${cells[i]}": enter the number of stars (0 to 4).` }), (bad = true);
          else j.domains[d] = x;
        } else {
          const lv = t.levels.find((l) => key(l) === key(cells[i]));
          if (lv) j.domains[d] = lv;
          else issues.push({ level: "error", sheet: name, row, col: d, msg: `"${cells[i]}" isn't a ${t.name} judgement (${t.levels.join(", ")}).` }), (bad = true);
        }
      }
      if (iOv >= 0 && txt(cells[iOv])) {
        const lv = t.levels.find((l) => key(l) === key(cells[iOv]));
        if (lv) j.overall = lv;
        else issues.push({ level: "error", sheet: name, row, col: "overall", msg: `"${cells[iOv]}" isn't a ${t.name} judgement (${t.levels.join(", ")}).` }), (bad = true);
      }
      if (!bad && !j.overall && !Object.keys(j.domains).length && !j.note) continue; // nothing entered
      if (!bad && !j.overall && Object.keys(j.domains).length) issues.push({ level: "warning", sheet: name, row, col: "overall", msg: `${sid || "Record " + rec}${j.outcome ? ` (${j.outcome})` : ""}: domains judged but no overall judgement.` });
      if (!bad) rows.push(j), n++;
    }
    sheets.push({ sheet: name, tool: t.name, rows: n });
  }
  if (!sheets.length) return { fatal: "No sheet in this file matches a risk-of-bias tool in this review. Download the Risk-of-bias template from Jesse." };
  return { rows, issues, sheets };
}
