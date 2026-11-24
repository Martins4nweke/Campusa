// Jesse, package 2 (2026-11-24): the screens after screening, used by Review.jsx.
//  FullTextPanel  PDFs of a record (attach, open, remove) and "Find free full text" (Unpaywall, Europe PMC)
//  Extraction     included studies, the extraction form (fields, outcome data, risk-of-bias judgements), and for
//                 leads in double extraction: the versions side by side and "use as final"
//  RiskOfBias     which official tool to use (links and citations; Varsitor shows none of the tools' questions),
//                 the traffic-light and summary figures (SVG/PNG)
//  ExtractionSettings  form editor, single/double extraction, risk-of-bias tool and domains (in Settings)
import { useEffect, useRef, useState } from "react";
import { BulkUpload, RobUpload } from "./ReviewBulk.jsx";
import { reviewApi, saveBlob } from "../lib/reviewApi.js";

const n = (x) => (x ?? 0).toLocaleString("en-GB");
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;

// ---------------- the risk-of-bias tools Varsitor recommends (links to the official versions; nothing copied)
export const ROB_GUIDE = [
  { key: "rob2", name: "RoB 2", when: "Randomised trials (individually randomised, cluster and crossover trials).", url: "https://www.riskofbias.info/", cite: "Sterne JAC, Savović J, Page MJ, et al. RoB 2: a revised tool for assessing risk of bias in randomised trials. BMJ. 2019;366:l4898." },
  { key: "robins_i", name: "ROBINS-I", when: "Non-randomised studies of interventions (e.g. quasi-experimental, controlled before-after, cohort studies comparing interventions). Version 2 was released in 2025; use the version on the website and cite it as the website says.", url: "https://www.riskofbias.info/", cite: "Sterne JA, Hernán MA, Reeves BC, et al. ROBINS-I: a tool for assessing risk of bias in non-randomised studies of interventions. BMJ. 2016;355:i4919." },
  { key: "robins_e", name: "ROBINS-E", when: "Observational studies of exposures (e.g. risk factors such as air pollution or diet).", url: "https://www.riskofbias.info/", cite: "As given on the ROBINS-E page of riskofbias.info." },
  { key: "nos", name: "Newcastle-Ottawa Scale", when: "Cohort and case-control studies, when a star-based quality score is wanted (widely used in public health meta-analyses).", url: "https://www.ohri.ca/programs/clinical_epidemiology/oxford.asp", cite: "Wells GA, Shea B, O'Connell D, et al. The Newcastle-Ottawa Scale (NOS) for assessing the quality of nonrandomised studies in meta-analyses. Ottawa Hospital Research Institute." },
  { key: "jbi", name: "JBI critical appraisal checklists", when: "Many designs, including prevalence, analytical cross-sectional, case series, qualitative studies and economic evaluations.", url: "https://jbi.global/critical-appraisal-tools", cite: "As printed on the checklist you use (each JBI checklist gives its own citation)." },
  { key: "quadas2", name: "QUADAS-2", when: "Diagnostic test accuracy studies.", url: "https://www.bristol.ac.uk/population-health-sciences/projects/quadas/quadas-2/", cite: "Whiting PF, Rutjes AWS, Westwood ME, et al. QUADAS-2: a revised tool for the quality assessment of diagnostic accuracy studies. Ann Intern Med. 2011;155(8):529-36." },
  { key: "mmat", name: "MMAT", when: "Mixed-methods reviews that include qualitative, quantitative and mixed-methods studies.", url: "http://mixedmethodsappraisaltoolpublic.pbworks.com/", cite: "Hong QN, Fàbregues S, Bartlett G, et al. The Mixed Methods Appraisal Tool (MMAT) version 2018 for information professionals and researchers. Educ Inf. 2018;34(4):285-91." },
  { key: "amstar2", name: "AMSTAR 2", when: "Systematic reviews (for an overview of reviews / umbrella review).", url: "https://amstar.ca/", cite: "Shea BJ, Reeves BC, Wells G, et al. AMSTAR 2: a critical appraisal tool for systematic reviews that include randomised or non-randomised studies of healthcare interventions, or both. BMJ. 2017;358:j4008." },
];
const TOOL_LEVELS = {
  rob2: ["Low", "Some concerns", "High", "No information"],
  robins_i: ["Low", "Moderate", "Serious", "Critical", "No information"],
  nos: ["Good", "Fair", "Poor"],
  jbi: ["Include", "Seek further information", "Exclude"],
  robins_e: ["Low", "Some concerns", "High", "Very high", "No information"],
  quadas2: ["Low", "Unclear", "High"],
  other: ["Low", "Unclear", "High"],
};
const TOOL_NAMES = { rob2: "RoB 2", robins_i: "ROBINS-I", robins_e: "ROBINS-E", nos: "Newcastle-Ottawa Scale", quadas2: "QUADAS-2", jbi: "JBI critical appraisal checklist", other: "Other tool" };
const TOOL_CHOICES = [
  ["rob2", "RoB 2 (randomised trials)"],
  ["robins_i", "ROBINS-I (non-randomised studies of interventions)"],
  ["robins_e", "ROBINS-E (observational studies of exposures)"],
  ["nos", "Newcastle-Ottawa Scale (cohort, case-control)"],
  ["quadas2", "QUADAS-2 (diagnostic accuracy)"],
  ["jbi", "JBI checklist"],
  ["other", "Another tool (name it)"],
];
const DEFAULT_DOMAINS = {
  rob2: ["Randomisation process", "Deviations from intended interventions", "Missing outcome data", "Measurement of the outcome", "Selection of the reported result"],
  robins_i: ["Confounding", "Selection of participants", "Classification of interventions", "Deviations from intended interventions", "Missing data", "Measurement of outcomes", "Selection of the reported result"],
  nos: ["Selection (stars)", "Comparability (stars)", "Outcome or exposure (stars)"],
  robins_e: ["Confounding", "Measurement of the exposure", "Selection of participants", "Post-exposure interventions", "Missing data", "Measurement of the outcome", "Selection of the reported result"],
  quadas2: ["Patient selection", "Index test", "Reference standard", "Flow and timing"],
  jbi: [],
  other: [],
};
// Colour and sign for a judgement (same order of severity across tools).
function look(level) {
  const l = String(level || "").toLowerCase();
  if (!l) return { fill: "#ffffff", stroke: "#b8bdb9", sign: "", text: "#999" };
  if (/^(low|good|include)$/.test(l)) return { fill: "#3f9b5a", sign: "+", text: "#fff" };
  if (/(some concerns|moderate|fair|unclear|seek)/.test(l)) return { fill: "#e3b505", sign: "−", text: "#222" };
  if (/^(critical|very high)$/.test(l)) return { fill: "#7a1212", sign: "!", text: "#fff" };
  if (/(high|serious|poor|exclude)/.test(l)) return { fill: "#c8372d", sign: "×", text: "#fff" };
  return { fill: "#9aa0a6", sign: "?", text: "#fff" };
}

// The tool for a study, from its design (Settings: a tool per design; the default tool otherwise). Same rule as the server.
export function robToolFor(s, design) {
  const by = s.robByDesign || {};
  const k = (design && (by[design] || Object.entries(by).find(([d]) => d.toLowerCase() === String(design).trim().toLowerCase())?.[1])) || s.robTool || "rob2";
  const isDefault = k === (s.robTool || "rob2");
  return { key: k, name: isDefault ? s.robToolName || TOOL_NAMES[k] : TOOL_NAMES[k], levels: TOOL_LEVELS[k] || TOOL_LEVELS.other, domains: isDefault ? s.robDomains || [] : DEFAULT_DOMAINS[k] || [], stars: k === "nos" };
}
export function downloadSvg(svg, name, png) {
  const text = new XMLSerializer().serializeToString(svg);
  if (!png) return saveBlob(new Blob([text], { type: "image/svg+xml" }), `${name}.svg`);
  const img = new Image();
  const url = URL.createObjectURL(new Blob([text], { type: "image/svg+xml" }));
  img.onload = () => {
    const w = svg.viewBox.baseVal.width * 2.5;
    const h = svg.viewBox.baseVal.height * 2.5;
    const c = document.createElement("canvas");
    c.width = w;
    c.height = h;
    const g = c.getContext("2d");
    g.fillStyle = "#fff";
    g.fillRect(0, 0, w, h);
    g.drawImage(img, 0, 0, w, h);
    URL.revokeObjectURL(url);
    c.toBlob((b) => saveBlob(b, `${name}.png`), "image/png");
  };
  img.src = url;
}

// ---------------- full texts of one record
export function FullTextPanel({ mode, p, recordId, compact }) {
  const [d, setD] = useState(null);
  const [found, setFound] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [ask, setAsk] = useState(false);
  const fileRef = useRef(null);
  const load = () => reviewApi.files(mode, p.id, recordId).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    setD(null);
    setFound(null);
    setErr("");
    load();
  }, [recordId]); // eslint-disable-line react-hooks/exhaustive-deps
  const run = async (label, fn) => {
    setErr("");
    setBusy(label);
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  return (
    <div className="rv-ft">
      <div className="rv-ft-head">
        <b>Full text</b>
        {d && <span className="thx-small">{d.files.length ? `${d.files.length} PDF${d.files.length > 1 ? "s" : ""}` : "No PDF yet"}</span>}
        <span style={{ flex: 1 }} />
        <input ref={fileRef} type="file" accept="application/pdf,.pdf" style={{ display: "none" }} onChange={(e) => { const f = e.target.files[0]; e.target.value = ""; if (f) run("up", async () => (await reviewApi.uploadFile(mode, p.id, recordId, f), await load())); }} />
        <button className="btn small" disabled={!!busy} onClick={() => fileRef.current.click()}>
          {busy === "up" ? "Uploading…" : "Attach PDF"}
        </button>
        <button className="btn small" disabled={!!busy} onClick={() => run("find", async () => setFound(await reviewApi.findText(mode, p.id, recordId)))}>
          {busy === "find" ? "Searching…" : "Find free full text"}
        </button>
        <button className={"btn small" + (found && !found.found?.some((x) => x.pdf) && !d?.files?.length ? " primary" : "")} onClick={() => setAsk(!ask)}>
          Ask the authors
        </button>
      </div>
      {d?.files?.length > 0 && (
        <ul className="rv-files">
          {d.files.map((f) => (
            <li key={f.id}>
              {f.url ? (
                <a href={f.url} target="_blank" rel="noreferrer">
                  {f.filename}
                </a>
              ) : (
                <span>{f.filename}</span>
              )}
              <span className="thx-small">
                {" "}
                {mb(f.bytes)} · {f.origin === "open_access" ? "open access" : "uploaded"} by {f.addedBy}
              </span>
              {f.canRemove && (
                <button className="btn small danger-text" disabled={!!busy} onClick={() => window.confirm(`Remove ${f.filename}?`) && run("rm", async () => (await reviewApi.removeFile(mode, p.id, recordId, f.id), await load()))}>
                  Remove
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {found && (
        <div className="rv-found">
          {found.note ? (
            <p className="thx-small">{found.note}</p>
          ) : !found.found.length ? (
            <p className="thx-small">No free copy was found (Unpaywall, Europe PMC). Try your library, ResearchGate, or e-mail the corresponding author.</p>
          ) : (
            <ul className="rv-files">
              {found.found.map((x) => (
                <li key={x.url}>
                  <a href={x.url} target="_blank" rel="noreferrer">
                    {x.where}
                  </a>
                  <span className="thx-small">
                    {" "}
                    {[x.pdf ? "PDF" : "web page", x.version === "acceptedVersion" ? "accepted manuscript" : x.version === "submittedVersion" ? "preprint" : x.version === "publishedVersion" ? "published version" : "", x.license].filter(Boolean).join(" · ")}
                  </span>
                  {x.pdf && (
                    <button className="btn small" disabled={!!busy} onClick={() => run("save", async () => { setNote(""); const r = await reviewApi.saveOpenPdf(mode, p.id, recordId, x.url); setFound(null); await load(); setNote(r.triedOthers ? `That copy refused the download, so Jesse saved the one from ${r.from}.` : `Saved from ${r.from}.`); })}>
                      {busy === "save" ? "Saving…" : "Save PDF to Jesse"}
                    </button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
      {!compact && d && <p className="thx-small">PDFs are private to this review's team. Storage used: {d.usedMb} of {n(d.capMb)} MB.</p>}
      {ask && <AskAuthors mode={mode} p={p} recordId={recordId} close={() => setAsk(false)} />}
      {note && <p className="thx-small" style={{ color: "#154f3b" }}>{note}</p>}
      {err && <p className="thx-err">{err}</p>}
    </div>
  );
}

// ---------------- extraction
export function Extraction({ mode, p }) {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState("");
  const lead = p.role === "lead";
  const load = () => reviewApi.included(mode, p.id).then(setList).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (open) return <ExtractStudy mode={mode} p={p} study={open} back={() => (setOpen(null), load())} />;
  if (!list) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const finals = list.studies.filter((s) => (list.mode === "double" ? s.final : s.done > 0 || s.final)).length;
  return (
    <>
    {lead && <BulkUpload mode={mode} p={p} done={load} />}
    <section className="thx-card">
      <div className="thx-top">
        <strong>Data extraction</strong>
        <span className="thx-small">
          {list.mode === "double" ? "Double extraction: two people extract each study; a lead picks the final version." : "Single extraction: one person extracts each study."} {n(finals)} of {n(list.studies.length)} studies final.
        </span>
      </div>
      {!list.studies.length ? (
        <p className="thx-small">No included studies yet. Studies appear here once they are included at full-text screening.</p>
      ) : (
        <ul className="rv-list">
          {list.studies.map((s) => (
            <li key={s.id}>
              <button className="rv-open" onClick={() => setOpen(s)}>
                <span className="rv-no">{s.id}</span>
                <span>
                  <b>{s.studyId || `${(s.authors || "").split(/[;,]/)[0]}${s.year ? " " + s.year : ""}`}</b>
                  <span className="thx-small"> {s.title}</span>
                </span>
                <span className="rv-tags">
                  {s.reports?.length > 0 && <span className="rv-tag" title={s.reports.map((r) => `record ${r.id}: ${r.title}`).join("\n")}>+{s.reports.length} report{s.reports.length > 1 ? "s" : ""}</span>}
                  {s.files > 0 && <span className="rv-tag">PDF</span>}
                  {s.mine && <span className={"rv-tag " + (s.mine === "done" ? "inc" : "wait")}>you: {s.mine}</span>}
                  {list.mode === "double" && <span className="rv-tag">{s.done}/2 done</span>}
                  {lead && s.by?.length > 0 && list.mode === "single" && <span className="rv-tag">{s.by.map((b) => b.name).join(", ")}</span>}
                  {(list.mode === "double" ? s.final : s.done > 0) && <span className="rv-tag inc">final</span>}
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
      <p className="thx-small">Export the extracted data from Overview › Export (study characteristics, outcome data ready for meta-analysis, risk of bias).</p>
    </section>
    </>
  );
}

const blankOutcome = () => ({ outcome: "", timepoint: "", measure: "continuous", format: "mean_sd", unit: "", definition: "", reverse: false, i_mean: "", i_sd: "", i_lo: "", i_hi: "", i_min: "", i_max: "", i_n: "", c_mean: "", c_sd: "", c_lo: "", c_hi: "", c_min: "", c_max: "", c_n: "", i_events: "", i_total: "", c_events: "", c_total: "", cluster_m: "", icc: "", es_type: "", es: "", es_lo: "", es_hi: "", base_risk: "", notes: "" });

// ---------------- package 3: outcome data entered exactly as each paper reports it (Jesse harmonises it later)
const MEASURE_NAMES = [
  ["continuous", "Continuous (two groups)"],
  ["dichotomous", "Events (two groups)"],
  ["proportion", "Proportion (one group, e.g. prevalence)"],
  ["effect", "Reported effect (OR, RR, HR, IRR, MD, SMD, RD)"],
  ["correlation", "Correlation (r)"],
  ["rate", "Incidence rate (events / person-time)"],
  ["mean", "Mean (one group)"],
  ["change", "Before-after change (one group)"],
];
const FORMAT_NAMES = [
  ["mean_sd", "Mean and SD"],
  ["mean_se", "Mean and SE"],
  ["mean_ci", "Mean and 95% CI"],
  ["median_iqr", "Median and IQR"],
  ["median_range", "Median and range"],
  ["median_iqr_range", "Median, IQR and range"],
];
const ARM_FIELDS = {
  mean_sd: [["mean", "Mean"], ["sd", "SD"], ["n", "n"]],
  mean_se: [["mean", "Mean"], ["sd", "SE"], ["n", "n"]],
  mean_ci: [["mean", "Mean"], ["lo", "CI lower"], ["hi", "CI upper"], ["n", "n"]],
  median_iqr: [["mean", "Median"], ["lo", "Q1"], ["hi", "Q3"], ["n", "n"]],
  median_range: [["mean", "Median"], ["min", "Min"], ["max", "Max"], ["n", "n"]],
  median_iqr_range: [["mean", "Median"], ["lo", "Q1"], ["hi", "Q3"], ["min", "Min"], ["max", "Max"], ["n", "n"]],
};
function OutcomeEditor({ form, setForm, s, differs }) {
  const dict = s.harmonise?.outcomes || [];
  const find = (name) => {
    const k = String(name || "").trim().toLowerCase();
    return dict.find((o) => [o.name, ...(o.synonyms || [])].some((x) => x.trim().toLowerCase() === k));
  };
  const up = (i, patch) => setForm((f) => ({ ...f, outcomes: f.outcomes.map((o, j) => (j === i ? { ...o, ...patch } : o)) }));
  const box = (o, i, k, ph, w = 74) => (
    <label key={k} className="rv-mini">
      <span>{ph}</span>
      <input className="rv-num" style={{ width: w }} inputMode="decimal" value={o[k] ?? ""} onChange={(e) => up(i, { [k]: e.target.value })} />
    </label>
  );
  return (
    <section className="thx-card">
      <strong className={differs ? "rv-diff" : ""}>Outcome data{differs ? " (the two extractions differ)" : ""}</strong>
      <p className="thx-small">Enter each result exactly as the paper reports it (mean and SD, SE, 95% CI, median with IQR or range, events, prevalence or a reported effect). Jesse converts and harmonises it in the Harmonise tab, and logs every step.</p>
      <datalist id="rv-outcome-names">
        {dict.map((o) => (
          <option key={o.key} value={o.name} />
        ))}
      </datalist>
      {form.outcomes.map((o, i) => {
        const d = find(o.outcome);
        const mapped = !!d;
        return (
          <div key={i} className="rv-orow">
            <div className="rv-orow-top">
              <label className="thx-f" style={{ flex: 2, minWidth: 220 }}>
                <span>Outcome{o.outcome && dict.length ? (mapped ? " ✓" : " (not in the outcome dictionary yet)") : ""}</span>
                <input list="rv-outcome-names" value={o.outcome} onChange={(e) => up(i, { outcome: e.target.value })} placeholder="Systolic blood pressure" />
              </label>
              <label className="thx-f" style={{ maxWidth: 130 }}>
                <span>Time point</span>
                <input value={o.timepoint} onChange={(e) => up(i, { timepoint: e.target.value })} placeholder="12 weeks" />
              </label>
              <label className="thx-f" style={{ minWidth: 190 }}>
                <span>Type</span>
                <select value={o.measure} onChange={(e) => up(i, { measure: e.target.value })}>
                  {MEASURE_NAMES.map(([k, l]) => (
                    <option key={k} value={k}>
                      {l}
                    </option>
                  ))}
                </select>
              </label>
              {d?.definitions?.length > 0 && (
                <label className="thx-f">
                  <span>Definition</span>
                  <select value={o.definition || ""} onChange={(e) => up(i, { definition: e.target.value })}>
                    <option value="">{d.definitions.find((x) => x.reference)?.label} (reference)</option>
                    {d.definitions
                      .filter((x) => !x.reference)
                      .map((x) => (
                        <option key={x.key} value={x.key}>
                          {x.label}
                        </option>
                      ))}
                  </select>
                </label>
              )}
              {["continuous", "mean", "change"].includes(o.measure) && (
                <>
                  <label className="thx-f" style={{ minWidth: 170 }}>
                    <span>Reported as</span>
                    <select value={o.format || "mean_sd"} onChange={(e) => up(i, { format: e.target.value })}>
                      {FORMAT_NAMES.map(([k, l]) => (
                        <option key={k} value={k}>
                          {l}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="thx-f" style={{ maxWidth: 100 }}>
                    <span>Unit</span>
                    <input value={o.unit} onChange={(e) => up(i, { unit: e.target.value })} placeholder={d?.unit || "mmHg"} />
                  </label>
                </>
              )}
              <button className="btn small danger-text" onClick={() => setForm((f) => ({ ...f, outcomes: f.outcomes.filter((_, j) => j !== i) }))} aria-label="Remove this result">
                ×
              </button>
            </div>
            <div className="rv-orow-nums">
              {o.measure === "continuous" &&
                [
                  ["i", "Intervention"],
                  ["c", "Control"],
                ].map(([p, l]) => (
                  <span key={p} className="rv-arm">
                    <b>{l}</b>
                    {(ARM_FIELDS[o.format || "mean_sd"] || ARM_FIELDS.mean_sd).map(([k, lab]) => box(o, i, `${p}_${k}`, lab, k === "n" ? 58 : 74))}
                  </span>
                ))}
              {o.measure === "dichotomous" &&
                [
                  ["i", "Intervention"],
                  ["c", "Control"],
                ].map(([p, l]) => (
                  <span key={p} className="rv-arm">
                    <b>{l}</b>
                    {box(o, i, `${p}_events`, "events")}
                    {box(o, i, `${p}_total`, "total")}
                  </span>
                ))}
              {o.measure === "correlation" && (
                <span className="rv-arm">
                  {box(o, i, "es", "r (−1 to 1)", 90)}
                  {box(o, i, "i_n", "n", 70)}
                </span>
              )}
              {o.measure === "rate" && (
                <span className="rv-arm">
                  {box(o, i, "i_events", "events", 80)}
                  {box(o, i, "i_total", "person-time (e.g. person-years)", 170)}
                </span>
              )}
              {o.measure === "mean" && (
                <span className="rv-arm">
                  <b>Group</b>
                  {(ARM_FIELDS[o.format || "mean_sd"] || ARM_FIELDS.mean_sd).map(([k, lab]) => box(o, i, `i_${k}`, lab, k === "n" ? 58 : 74))}
                </span>
              )}
              {o.measure === "change" && (
                <>
                  {[
                    ["i", "Before"],
                    ["c", "After"],
                  ].map(([p, l]) => (
                    <span key={p} className="rv-arm">
                      <b>{l}</b>
                      {(ARM_FIELDS[o.format || "mean_sd"] || ARM_FIELDS.mean_sd).filter(([k]) => k !== "n" || p === "i").map(([k, lab]) => box(o, i, `${p}_${k}`, lab, k === "n" ? 58 : 74))}
                    </span>
                  ))}
                  <span className="rv-arm">{box(o, i, "prepost_r", "before-after r (if reported)", 160)}</span>
                </>
              )}
              {o.measure === "proportion" && (
                <span className="rv-arm">
                  <b>Cases</b>
                  {box(o, i, "i_events", "cases", 90)}
                  <b>out of</b>
                  {box(o, i, "i_total", "sample size", 100)}
                </span>
              )}
              {o.measure === "effect" && (
                <span className="rv-arm">
                  <select value={o.es_type || ""} onChange={(e) => up(i, { es_type: e.target.value })} aria-label="Effect measure">
                    <option value="">Measure…</option>
                    {["OR", "RR", "HR", "IRR", "MD", "SMD", "RD"].map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                  {box(o, i, "es", "estimate")}
                  {box(o, i, "es_lo", "CI lower")}
                  {box(o, i, "es_hi", "CI upper")}
                  {["OR", "HR", "IRR", "RR"].includes(o.es_type) && (
                    <span title="Optional. % of the reference (unexposed or control) group who had the outcome over follow-up. Used only if this ratio is converted to another measure (Harmonise).">{box(o, i, "base_risk", "ref. risk %", 90)}</span>
                  )}
                </span>
              )}
            </div>
            <details className="rv-orow-more" open={!!(o.reverse || o.cluster_m || o.icc || o.notes)}>
              <summary>More: scale direction, cluster trial, notes</summary>
              <div className="rv-orow-nums">
                {["continuous", "change"].includes(o.measure) && (
                  <label className="thx-tick">
                    <input type="checkbox" checked={!!o.reverse} onChange={(e) => up(i, { reverse: e.target.checked })} /> This scale runs the other way (reverse it)
                  </label>
                )}
                <span className="rv-arm">
                  <b>Cluster trial:</b> {box(o, i, "cluster_m", "avg cluster size", 110)} {box(o, i, "icc", "ICC", 70)}
                </span>
                <input className="ms-paste" style={{ flex: 1, minWidth: 220 }} value={o.notes || ""} onChange={(e) => up(i, { notes: e.target.value })} placeholder="Notes (e.g. table 2, per-protocol analysis)" />
              </div>
            </details>
          </div>
        );
      })}
      <div className="thx-actions">
        <button className="btn small" onClick={() => setForm((f) => ({ ...f, outcomes: [...f.outcomes, blankOutcome()] }))}>
          Add a result
        </button>
      </div>
    </section>
  );
}
function ExtractStudy({ mode, p, study, back }) {
  const s = p.settings;
  const lead = p.role === "lead";
  const [d, setD] = useState(null);
  const [form, setForm] = useState(null);
  const [target, setTarget] = useState("mine"); // "mine" or "final" (leads, double extraction)
  const [robTab, setRobTab] = useState(""); // "" = whole study, or an outcome name (risk of bias per outcome)
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const load = () =>
    reviewApi
      .extraction(mode, p.id, study.id)
      .then((x) => {
        setD(x);
        // single extraction: a study uploaded from Excel opens with the uploaded data, ready to correct
        // single extraction: the newest of your version and the uploaded one (the same version the analysis uses)
        const newest = s.extractionMode !== "double" && x.mine && x.final && new Date(x.final.updatedAt) > new Date(x.mine.updatedAt) ? x.final : null;
        const src = newest || (target === "final" ? x.final : x.mine) || (target === "final" ? x.mine || x.others[0] : s.extractionMode !== "double" ? x.final : null);
        setForm({ data: { ...(src?.data || {}) }, outcomes: (src?.outcomes || []).map((o) => ({ ...blankOutcome(), ...o })), rob: { overall: src?.rob?.overall || "", domains: { ...(src?.rob?.domains || {}) }, note: src?.rob?.note || "", byOutcome: { ...(src?.rob?.byOutcome || {}) } } });
      })
      .catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [target]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = async (done) => {
    setErr("");
    setMsg("");
    try {
      if (target === "final") await reviewApi.saveFinal(mode, p.id, study.id, form);
      else await reviewApi.saveExtraction(mode, p.id, study.id, { ...form, done });
      setMsg(target === "final" ? "Final version saved." : done ? "Saved and marked done." : "Draft saved.");
      load();
    } catch (e) {
      setErr(e.message);
    }
  };
  const useAsFinal = async (v) => {
    setErr("");
    try {
      await reviewApi.saveFinal(mode, p.id, study.id, { data: v.data, outcomes: v.outcomes, rob: v.rob });
      setMsg(`${v.name}'s version is now the final one.`);
      setTarget("final");
      load();
    } catch (e) {
      setErr(e.message);
    }
  };
  if (!form) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const upData = (k, v) => setForm((f) => ({ ...f, data: { ...f.data, [k]: v } }));
  const upOut = (i, k, v) => setForm((f) => ({ ...f, outcomes: f.outcomes.map((o, j) => (j === i ? { ...o, [k]: v } : o)) }));
  const tool = robToolFor(s, form.data.design);
  const levels = tool.levels;
  const guide = ROB_GUIDE.find((g) => g.key === tool.key);
  const outNames = [...new Set(form.outcomes.map((o) => o.outcome.trim()).filter(Boolean))];
  const rt = s.robPerOutcome && outNames.includes(robTab) ? robTab : "";
  const cur = rt ? form.rob.byOutcome?.[rt] || { overall: "", domains: {}, note: "" } : form.rob;
  const setCur = (x) => setForm((f) => (rt ? { ...f, rob: { ...f.rob, byOutcome: { ...(f.rob.byOutcome || {}), [rt]: { ...(f.rob.byOutcome?.[rt] || { overall: "", domains: {}, note: "" }), ...x } } } } : { ...f, rob: { ...f.rob, ...x } }));
  const versions = [...(d.mine ? [{ ...d.mine, name: "You" }] : []), ...d.others];
  const diffSet = new Set(d.differences || []);
  const label = (f) => (diffSet.has(f.id) && lead ? <span className="rv-diff">{f.label} (the two extractions differ)</span> : f.label);
  return (
    <>
      <section className="thx-card">
        <div className="thx-top">
          <span className="subx-kicker">
            <button className="linkish" onClick={back}>
              All included studies
            </button>{" "}
            › record {study.id}
          </span>
          {lead && s.extractionMode === "double" && (
            <div className="sp-chips">
              <button className={"sp-chip" + (target === "mine" ? " on" : "")} onClick={() => setTarget("mine")}>
                My extraction
              </button>
              <button className={"sp-chip" + (target === "final" ? " on" : "")} onClick={() => setTarget("final")}>
                Final version
              </button>
            </div>
          )}
        </div>
        <strong>{study.title}</strong>
        <span className="thx-small">{[study.authors?.split("; ").slice(0, 4).join(", "), study.year, study.journal, study.doi && `doi:${study.doi}`].filter(Boolean).join(" · ")}</span>
        <FullTextPanel mode={mode} p={p} recordId={study.id} compact />
        {d.final && /^Uploaded from Excel/.test(d.final.name || "") && target === "mine" && (
          <p className="thx-small rv-uploaded">
            {d.mine ? "This study also has data uploaded from Excel" : "This study's data were uploaded from Excel"} ({d.final.name.replace(/^Uploaded from Excel \((.*)\)$/, "by $1")}). {s.extractionMode === "double" ? "The uploaded data are the final version." : d.mine ? "The most recently saved version is the one used." : "Correct anything here and save: your saved version is then the one used."}
          </p>
        )}
        {d.othersHidden && <p className="thx-small">Double extraction: you'll see the other person's extraction once a lead has chosen the final version.</p>}
        {target === "final" && !d.final && <p className="thx-small">No final version yet. The form below starts from {d.mine ? "your" : "the first"} extraction; edit it and save, or use one of the versions below as it is.</p>}
      </section>

      <section className="thx-card">
        <strong>Study characteristics</strong>
        <div className="rv-form">
          {s.fields.map((f) => (
            <label key={f.id} className={"thx-f" + (f.type === "long" ? " wide" : "")}>
              <span>{label(f)}</span>
              {f.type === "long" ? (
                <textarea rows={3} value={form.data[f.id] ?? ""} onChange={(e) => upData(f.id, e.target.value)} />
              ) : f.type === "choice" ? (
                <select value={form.data[f.id] ?? ""} onChange={(e) => upData(f.id, e.target.value)}>
                  <option value="" />
                  {(f.options || []).map((o) => (
                    <option key={o}>{o}</option>
                  ))}
                </select>
              ) : f.type === "yesno" ? (
                <select value={form.data[f.id] ?? ""} onChange={(e) => upData(f.id, e.target.value)}>
                  <option value="" />
                  <option value="yes">Yes</option>
                  <option value="no">No</option>
                  <option value="unclear">Unclear</option>
                </select>
              ) : (
                <input inputMode={f.type === "number" ? "decimal" : undefined} value={form.data[f.id] ?? ""} onChange={(e) => upData(f.id, e.target.value)} />
              )}
              {f.help && <em className="thx-small">{f.help}</em>}
            </label>
          ))}
        </div>
      </section>

      <OutcomeEditor form={form} setForm={setForm} s={s} differs={diffSet.has("_outcomes") && lead} />

      <section className="thx-card">
        <strong className={diffSet.has("_rob") && lead ? "rv-diff" : ""}>Risk of bias: {tool.name}{diffSet.has("_rob") && lead ? " (the two extractions differ)" : ""}</strong>
        <p className="thx-small">
          {Object.keys(s.robByDesign || {}).length > 0 && <>{form.data.design ? `${form.data.design} studies are assessed with ${tool.name} in this review. ` : `No design recorded: the default tool (${tool.name}) applies. `}</>}
          Assess the study with the official tool{guide ? (
            <>
              {" "}
              (
              <a href={guide.url} target="_blank" rel="noreferrer">
                open {guide.name}
              </a>
              )
            </>
          ) : null}
          , then record your judgements here.
        </p>
        {s.robPerOutcome && outNames.length > 0 && (
          <div className="sp-chips rv-robtabs">
            <button className={"sp-chip" + (!rt ? " on" : "")} onClick={() => setRobTab("")}>
              Whole study{form.rob.overall ? ` · ${form.rob.overall}` : ""}
            </button>
            {outNames.map((o) => (
              <button key={o} className={"sp-chip" + (rt === o ? " on" : "")} onClick={() => setRobTab(o)}>
                {o}
                {form.rob.byOutcome?.[o]?.overall ? ` · ${form.rob.byOutcome[o].overall}` : ""}
              </button>
            ))}
          </div>
        )}
        {rt && <p className="thx-small">Judgements for <b>{rt}</b> only. Leave them blank to use the whole-study judgement for this outcome.</p>}
        <div className="rv-form">
          {tool.domains.map((dm) => (
            <label key={dm} className="thx-f">
              <span>{dm}</span>
              {tool.stars ? (
                <input inputMode="numeric" value={cur.domains?.[dm] ?? ""} onChange={(e) => setCur({ domains: { ...(cur.domains || {}), [dm]: e.target.value.replace(/\D/g, "").slice(0, 1) } })} placeholder="stars" />
              ) : (
                <select value={cur.domains?.[dm] ?? ""} onChange={(e) => setCur({ domains: { ...(cur.domains || {}), [dm]: e.target.value } })}>
                  <option value="" />
                  {levels.map((l) => (
                    <option key={l}>{l}</option>
                  ))}
                </select>
              )}
            </label>
          ))}
          <label className="thx-f">
            <span>
              <b>Overall{rt ? ` (${rt})` : ""}</b>
            </span>
            <select value={cur.overall || ""} onChange={(e) => setCur({ overall: e.target.value })}>
              <option value="" />
              {levels.map((l) => (
                <option key={l}>{l}</option>
              ))}
            </select>
          </label>
          <label className="thx-f wide">
            <span>Support for the judgement (quotes, page numbers)</span>
            <textarea rows={2} value={cur.note || ""} onChange={(e) => setCur({ note: e.target.value })} />
          </label>
        </div>
        <div className="thx-actions bottom">
          {target === "final" ? (
            <button className="btn primary" onClick={() => save(true)}>
              Save as final version
            </button>
          ) : (
            <>
              <button className="btn" onClick={() => save(false)}>
                Save draft
              </button>
              <button className="btn primary" onClick={() => save(true)}>
                Save and mark done
              </button>
            </>
          )}
          {msg && <span className="thx-small">{msg}</span>}
        </div>
        {err && <p className="thx-err">{err}</p>}
      </section>

      {lead && s.extractionMode === "double" && versions.length > 0 && (
        <section className="thx-card">
          <strong>Versions</strong>
          <p className="thx-small">Compare the extractions, then use one as the final version (you can still edit the final afterwards).{d.differences?.length ? ` They differ in: ${d.differences.map((k) => (k === "_outcomes" ? "outcome data" : k === "_rob" ? "risk of bias" : s.fields.find((f) => f.id === k)?.label || k)).join("; ")}.` : versions.length > 1 ? " The two extractions agree." : ""}</p>
          <div className="rv-versions">
            {versions.map((v, i) => (
              <div key={i} className="rv-version">
                <div className="thx-top">
                  <b>{v.name}</b>
                  <span className={"rv-tag " + (v.done ? "inc" : "wait")}>{v.done ? "done" : "draft"}</span>
                </div>
                <dl>
                  {s.fields
                    .filter((f) => v.data?.[f.id] != null && v.data[f.id] !== "")
                    .map((f) => (
                      <div key={f.id} className={diffSet.has(f.id) ? "rv-diff" : ""}>
                        <dt>{f.label}</dt>
                        <dd>{String(v.data[f.id])}</dd>
                      </div>
                    ))}
                  <div className={diffSet.has("_outcomes") ? "rv-diff" : ""}>
                    <dt>Outcomes</dt>
                    <dd>{(v.outcomes || []).map((o) => `${o.outcome}${o.timepoint ? " (" + o.timepoint + ")" : ""}`).join("; ") || "none"}</dd>
                  </div>
                  <div className={diffSet.has("_rob") ? "rv-diff" : ""}>
                    <dt>Risk of bias</dt>
                    <dd>{v.rob?.overall || "not judged"}</dd>
                  </div>
                </dl>
                <button className="btn small" onClick={() => useAsFinal(v)}>
                  Use as final
                </button>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  );
}

// ---------------- risk of bias: tool guide and figures
export function RiskOfBias({ mode, p, go }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [outcome, setOutcome] = useState(""); // "" = whole study
  const load = () => reviewApi.rob(mode, p.id).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [mode, p.id]); // eslint-disable-line react-hooks/exhaustive-deps
  const inUse = new Set((d?.tools || []).map((t) => t.key));
  const outcomes = d?.perOutcome ? [...new Set((d.tools || []).flatMap((t) => t.studies.flatMap((s) => s.outcomes)))] : [];
  return (
    <>
      <section className="thx-card">
        <strong>Which tool to use</strong>
        <p className="thx-small">
          Assess each included study with the official tool for its design, on the tool's own website, then record your judgements in Extraction or upload them from Excel (below). Jesse holds only your judgements, never the tools' questions.{" "}
          {d && (
            <>
              This review uses{" "}
              <b>
                {d.tools.map((t) => `${t.name}${t.designs ? ` (${t.designs.join(", ")})` : d.tools.length > 1 ? " (other designs)" : ""}`).join("; ")}
              </b>
              {p.role === "lead" ? (
                <>
                  {" "}
                  (change it in{" "}
                  <button className="linkish" onClick={() => go("settings")}>
                    Settings
                  </button>
                  )
                </>
              ) : null}
              .
            </>
          )}
        </p>
        <div className="rv-guide">
          {ROB_GUIDE.map((g) => (
            <div key={g.key} className={"rv-guide-item" + (inUse.has(g.key) ? " on" : "")}>
              <div className="thx-top">
                <b>{g.name}</b>
                <a className="btn small" href={g.url} target="_blank" rel="noreferrer">
                  Open the official tool
                </a>
              </div>
              <span className="thx-small">{g.when}</span>
              <span className="rv-cite">Cite: {g.cite}</span>
            </div>
          ))}
        </div>
        <p className="thx-small">
          For publication-quality figures you can also use robvis (McGuinness LA, Higgins JPT. Res Synth Methods. 2021;12:55-61). Jesse's figures below are drawn from the final extractions.
        </p>
      </section>
      {p.role === "lead" && <RobUpload mode={mode} p={p} done={load} />}
      {err && <p className="thx-err">{err}</p>}
      {d && outcomes.length > 0 && (
        <section className="thx-card rv-robfilter">
          <label className="thx-f">
            <span>Figures for</span>
            <select value={outcome} onChange={(e) => setOutcome(e.target.value)}>
              <option value="">Whole study</option>
              {outcomes.map((o) => (
                <option key={o} value={o}>
                  {o} (outcome-level judgements; whole-study where none)
                </option>
              ))}
            </select>
          </label>
        </section>
      )}
      {d && d.tools.map((t) => <RobFigures key={t.key} t={t} outcome={outcome} extractionMode={p.settings.extractionMode} several={d.tools.length > 1} />)}
    </>
  );
}
function RobFigures({ t, outcome, extractionMode, several }) {
  const tl = useRef(null);
  const sm = useRef(null);
  const view = t.studies
    .filter((s) => !outcome || s.outcomes.includes(outcome))
    .map((s) => {
      const o = outcome && s.byOutcome?.[outcome];
      return { ...s, overall: (o && o.overall) || s.overall, domains: o ? { ...s.domains, ...o.domains } : s.domains, own: !!o };
    });
  const judged = view.filter((x) => x.overall || Object.keys(x.domains).length);
  const d = { tool: t.key, toolName: t.name, levels: t.levels, domains: t.domains };
  const name = `Risk of bias - ${t.name}${outcome ? " - " + outcome : ""}`;
  if (several && !t.studies.length) return null;
  return (
    <section className="thx-card">
      <div className="thx-top">
        <strong>
          {t.name}
          {t.designs ? ` · ${t.designs.join(", ")}` : several ? " · other designs" : ""}
          {outcome ? ` · ${outcome}` : ""}
        </strong>
        {judged.length > 0 && (
          <div className="thx-actions">
            <button className="btn small" onClick={() => downloadSvg(tl.current, `${name} - traffic light`)}>
              Traffic light SVG
            </button>
            <button className="btn small" onClick={() => downloadSvg(tl.current, `${name} - traffic light`, true)}>
              PNG
            </button>
            {!t.stars && (
              <>
                <button className="btn small" onClick={() => downloadSvg(sm.current, `${name} - summary`)}>
                  Summary SVG
                </button>
                <button className="btn small" onClick={() => downloadSvg(sm.current, `${name} - summary`, true)}>
                  PNG
                </button>
              </>
            )}
          </div>
        )}
      </div>
      {!judged.length ? (
        <p className="thx-small">No judgements yet{t.studies.length ? ` for the ${t.studies.length} stud${t.studies.length === 1 ? "y" : "ies"} assessed with ${t.name}` : ""}. They come from each study's {extractionMode === "double" ? "final version" : "finished extraction"}, or from an Excel upload.</p>
      ) : (
        <>
          <div className="rv-prisma-wrap">
            <TrafficLight d={d} studies={judged} svgRef={tl} />
          </div>
          {!t.stars && (
            <div className="rv-prisma-wrap">
              <Summary d={d} studies={judged} svgRef={sm} />
            </div>
          )}
          {outcome && <p className="thx-small">{judged.filter((x) => x.own).length} of {judged.length} studies have a judgement for {outcome}; the others show their whole-study judgement.</p>}
          {view.length > judged.length && <p className="thx-small">{view.length - judged.length} stud{view.length - judged.length === 1 ? "y has" : "ies have"} no judgement yet and {view.length - judged.length === 1 ? "is" : "are"} left out.</p>}
          {t.studies.some((x) => x.oldTool) && <p className="thx-small">Some studies were judged with another tool before their design or the tool for their design changed; judge them again.</p>}
        </>
      )}
    </section>
  );
}
function TrafficLight({ d, studies, svgRef }) {
  const cols = [...d.domains, "Overall"];
  const labelW = 190;
  const cw = 64;
  const rh = 30;
  const top = 215;
  const W = labelW + cols.length * cw + 30;
  const H = top + studies.length * rh + 90;
  const levels = d.levels;
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} fontFamily="Arial, Helvetica, sans-serif" fontSize="12" style={{ minWidth: Math.min(W, 900) }}>
      <rect width={W} height={H} fill="#fff" />
      {cols.map((c, j) => (
        <text key={c} x={labelW + j * cw + cw / 2} y={top - 10} transform={`rotate(-45 ${labelW + j * cw + cw / 2} ${top - 10})`} fontWeight={c === "Overall" ? "bold" : "normal"} fill="#222">
          {c.length > 44 ? c.slice(0, 43) + "…" : c}
        </text>
      ))}
      {studies.map((s, i) => (
        <g key={s.id}>
          <text x={labelW - 10} y={top + i * rh + rh / 2 + 4} textAnchor="end" fill="#222">
            {s.label.length > 28 ? s.label.slice(0, 27) + "…" : s.label}
          </text>
          {cols.map((c, j) => {
            const v = c === "Overall" ? s.overall : s.domains[c];
            const cx = labelW + j * cw + cw / 2;
            const cy = top + i * rh + rh / 2;
            if (d.tool === "nos" && c !== "Overall")
              return (
                <text key={c} x={cx} y={cy + 4} textAnchor="middle" fill="#222">
                  {v == null || v === "" ? "–" : "★".repeat(Number(v))}
                </text>
              );
            const L = look(v);
            return (
              <g key={c}>
                <circle cx={cx} cy={cy} r="11" fill={L.fill} stroke={L.stroke || "none"} />
                <text x={cx} y={cy + 4.5} textAnchor="middle" fontWeight="bold" fontSize="14" fill={L.text}>
                  {L.sign}
                </text>
              </g>
            );
          })}
        </g>
      ))}
      {levels.map((l, k) => {
        const L = look(l);
        const x = 20 + k * 150;
        const y = top + studies.length * rh + 40;
        return (
          <g key={l}>
            <circle cx={x} cy={y} r="8" fill={L.fill} />
            <text x={x} y={y + 4} textAnchor="middle" fontSize="11" fontWeight="bold" fill={L.text}>
              {L.sign}
            </text>
            <text x={x + 14} y={y + 4} fill="#222">
              {l}
            </text>
          </g>
        );
      })}
      <text x="20" y={H - 14} fill="#666" fontSize="11">
        Risk of bias judged with {d.toolName}. Drawn by Jesse (Varsitor).
      </text>
    </svg>
  );
}
function Summary({ d, studies, svgRef }) {
  const rows = [...d.domains, "Overall"];
  const labelW = 260;
  const bw = 480;
  const rh = 28;
  const W = labelW + bw + 140;
  const H = rows.length * rh + 90;
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} fontFamily="Arial, Helvetica, sans-serif" fontSize="12" style={{ minWidth: 700 }}>
      <rect width={W} height={H} fill="#fff" />
      {rows.map((r, i) => {
        const vals = studies.map((s) => (r === "Overall" ? s.overall : s.domains[r]) || "");
        let x = labelW;
        const y = 16 + i * rh;
        return (
          <g key={r}>
            <text x={labelW - 10} y={y + 14} textAnchor="end" fontWeight={r === "Overall" ? "bold" : "normal"} fill="#222">
              {r.length > 38 ? r.slice(0, 37) + "…" : r}
            </text>
            {[...d.levels, ""].map((l) => {
              const share = vals.filter((v) => v === l).length / (vals.length || 1);
              if (!share) return null;
              const w = share * bw;
              const L = look(l);
              const el = (
                <g key={l || "none"}>
                  <rect x={x} y={y} width={w} height={20} fill={l ? L.fill : "#e8eae8"} />
                  {w > 34 && (
                    <text x={x + w / 2} y={y + 14} textAnchor="middle" fontSize="11" fill={l ? L.text : "#666"}>
                      {Math.round(share * 100)}%
                    </text>
                  )}
                </g>
              );
              x += w;
              return el;
            })}
          </g>
        );
      })}
      {[...d.levels, ""].map((l, k) => {
        const L = l ? look(l) : { fill: "#e8eae8" };
        const x = labelW + k * 120;
        const y = rows.length * rh + 40;
        return (
          <g key={l}>
            <rect x={x} y={y - 10} width="14" height="14" fill={L.fill} />
            <text x={x + 20} y={y + 2} fill="#222">
              {l || "Not judged"}
            </text>
          </g>
        );
      })}
      <text x={labelW} y={H - 12} fill="#666" fontSize="11">
        Share of {studies.length} studies at each level ({d.toolName}). Drawn by Jesse (Varsitor).
      </text>
    </svg>
  );
}

// ---------------- settings: extraction form and risk-of-bias tool (part of Settings; saved with it)
export function ExtractionSettings({ s, up }) {
  const fields = s.fields || [];
  const setFields = (f) => up({ fields: f });
  const move = (i, k) => {
    const f = [...fields];
    const [x] = f.splice(i, 1);
    f.splice(i + k, 0, x);
    setFields(f);
  };
  return (
    <>
      <section className="thx-card">
        <strong>Data extraction</strong>
        <div className="sp-chips">
          <button className={"sp-chip" + (s.extractionMode !== "double" ? " on" : "")} onClick={() => up({ extractionMode: "single" })}>
            Single extraction
          </button>
          <button className={"sp-chip" + (s.extractionMode === "double" ? " on" : "")} onClick={() => up({ extractionMode: "double" })}>
            Double extraction (two people per study)
          </button>
        </div>
        <p className="thx-small">Cochrane recommends two people extract outcome data independently. In double extraction a lead compares the two and picks (or edits) the final version.</p>
        <div className="sp-h">Form fields</div>
        <table className="thx-table rv-fields">
          <thead>
            <tr>
              <th>Field</th>
              <th>Type</th>
              <th>Choices (for a list, comma-separated)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {fields.map((f, i) => (
              <tr key={i}>
                <td>
                  <input value={f.label} onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                </td>
                <td>
                  <select value={f.type} onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, type: e.target.value } : x)))}>
                    <option value="text">Short text</option>
                    <option value="long">Long text</option>
                    <option value="number">Number</option>
                    <option value="choice">List</option>
                    <option value="yesno">Yes / no / unclear</option>
                  </select>
                </td>
                <td>{f.type === "choice" && <input value={(f.options || []).join(", ")} onChange={(e) => setFields(fields.map((x, j) => (j === i ? { ...x, options: e.target.value.split(",").map((o) => o.trimStart()) } : x)))} />}</td>
                <td style={{ whiteSpace: "nowrap" }}>
                  <button className="btn small" disabled={i === 0} onClick={() => move(i, -1)} aria-label="Move up">
                    ↑
                  </button>
                  <button className="btn small" disabled={i === fields.length - 1} onClick={() => move(i, 1)} aria-label="Move down">
                    ↓
                  </button>
                  <button className="btn small danger-text" onClick={() => setFields(fields.filter((_, j) => j !== i))} aria-label="Remove field">
                    ×
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <div className="thx-actions">
          <button className="btn small" onClick={() => setFields([...fields, { label: "New field", type: "text" }])}>
            Add field
          </button>
        </div>
        <p className="thx-small">The outcome data table (means, SDs, events) and the risk-of-bias judgements are always part of the form. Renaming a field keeps what was already entered; removing one hides it.</p>
      </section>
      <section className="thx-card">
        <strong>Risk of bias</strong>
        <label className="thx-f">
          <span>Tool</span>
          <select value={s.robTool} onChange={(e) => up({ robTool: e.target.value, robDomains: DEFAULT_DOMAINS[e.target.value] })}>
            {TOOL_CHOICES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {s.robTool === "other" && (
          <label className="thx-f">
            <span>Name of the tool</span>
            <input value={s.robToolName || ""} onChange={(e) => up({ robToolName: e.target.value })} placeholder="e.g. QUADAS-2" />
          </label>
        )}
        <label className="thx-f">
          <span>Domains (one per line; edit them to match the version of the tool you use)</span>
          <textarea rows={6} value={(s.robDomains || []).join("\n")} onChange={(e) => up({ robDomains: e.target.value.split("\n") })} />
        </label>
        <p className="thx-small">Judgements: {(TOOL_LEVELS[s.robTool] || TOOL_LEVELS.other).join(", ")}{s.robTool === "nos" ? "; domains take a number of stars" : ""}. Changing the tool after studies are assessed hides the old judgements that don't fit.</p>
        <div className="sp-h">A different tool for some study designs</div>
        <p className="thx-small">Mixed reviews assess each design with its own tool (e.g. RoB 2 for trials, ROBINS-I for non-randomised studies of interventions, Newcastle-Ottawa for case-control studies). Studies follow the design recorded in their extraction; designs left on "Default" use {s.robToolName || TOOL_NAMES[s.robTool]}.</p>
        {(() => {
          const designs = (s.fields || []).find((f) => f.id === "design")?.options || [];
          if (!designs.length) return <p className="thx-small">Add a "Study design" choice field to the extraction form to set tools by design.</p>;
          const by = s.robByDesign || {};
          return (
            <div className="rv-bydesign">
              {designs.map((d) => (
                <label key={d} className="thx-f">
                  <span>{d}</span>
                  <select value={by[d] && by[d] !== s.robTool ? by[d] : ""} onChange={(e) => up({ robByDesign: Object.fromEntries(Object.entries({ ...by, [d]: e.target.value }).filter(([, t]) => t)) })}>
                    <option value="">Default ({s.robToolName || TOOL_NAMES[s.robTool]})</option>
                    {TOOL_CHOICES.filter(([k]) => k !== "other" && k !== s.robTool).map(([k, l]) => (
                      <option key={k} value={k}>
                        {l}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          );
        })()}
        <label className="thx-small rv-check-line">
          <input type="checkbox" checked={!!s.robPerOutcome} onChange={(e) => up({ robPerOutcome: e.target.checked })} /> Judge risk of bias per outcome where it differs (RoB 2 and ROBINS assess a result, not a whole study). Outcomes without their own judgement use the whole-study one; analyses and GRADE use each outcome's judgement.
        </label>
      </section>
    </>
  );
}

// ---------------- asking authors for a full text (sent through Varsitor with replies to the reviewer, or from the
// reviewer's own email app); every request is recorded and tracked
const surname = (name) => {
  const n = String(name || "").trim();
  if (!n) return "";
  if (n.includes(",")) return n.split(",")[0].trim();
  const parts = n.split(/\s+/);
  return parts.length > 1 && /^[A-Z]{1,3}\.?$/.test(parts[parts.length - 1]) ? parts.slice(0, -1).join(" ") : parts[parts.length - 1];
};
function citation(r) {
  const au = String(r.authors || "").split(/;\s*/).filter(Boolean);
  const who = au.length > 3 ? `${au.slice(0, 3).join(", ")} et al.` : au.join(", ");
  const vol = r.volume ? `${r.volume}${r.issue ? `(${r.issue})` : ""}${r.pages ? `:${r.pages}` : ""}` : r.pages || "";
  const src = [r.journal, vol].filter(Boolean).join(" ");
  return `${who ? who + " " : ""}${r.year ? `(${r.year}). ` : ""}${r.title || ""}${src ? `. ${src}` : ""}${r.doi ? `. https://doi.org/${r.doi}` : ""}`;
}
function letter(c, toName, reminder) {
  const dear = surname(toName || String(c.record.authors || "").split(";")[0]);
  const sig = [c.me.name, c.me.institution, c.me.email].filter(Boolean).join("\n");
  if (reminder)
    return `Dear Dr ${dear || "Author"},\n\nI am following up on my earlier message about your article:\n\n${citation(c.record)}\n\nI would be very grateful for a PDF copy for our systematic review, "${c.review.title}". If you are unable to share it, a short reply would also help me record this in the review.\n\nThank you again.\n\nKind regards,\n${sig}`;
  return `Dear Dr ${dear || "Author"},\n\nI am conducting a systematic review, "${c.review.title}"${c.me.institution ? `, at ${c.me.institution}` : ""}. Your article below appears relevant, but I have not been able to obtain the full text through my library or open-access sources:\n\n${citation(c.record)}\n\nWould you be kind enough to send me a PDF copy, for use in this review only? Your work will be fully cited.\n\nThank you very much for your help.\n\nKind regards,\n${sig}`;
}
export function AskAuthors({ mode, p, recordId, close }) {
  const [c, setC] = useState(null);
  const [to, setTo] = useState("");
  const [toName, setToName] = useState("");
  const [subject, setSubject] = useState("");
  const [body, setBody] = useState("");
  const [reminder, setReminder] = useState(false);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const load = () =>
    reviewApi
      .contact(mode, p.id, recordId)
      .then((x) => {
        setC(x);
        const first = x.found[0];
        const last = x.requests.filter((q) => q.status !== "failed").at(-1);
        const rem = !!last && last.status === "sent";
        setReminder(rem);
        setTo(rem ? last.to : first?.email || "");
        setToName(rem ? last.toName || "" : first?.name || "");
        setSubject(`${rem ? "Reminder: " : ""}Request for full text: "${String(x.record.title || "").slice(0, 110)}"`);
        setBody(letter(x, rem ? last.toName : first?.name, rem));
      })
      .catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [recordId]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!c) return <div className="rv-ask">{err ? <p className="thx-err">{err}</p> : <p className="thx-small">Looking for the authors' email addresses…</p>}</div>;
  const send = async (via) => {
    setErr("");
    setMsg("");
    if (via === "own") {
      const href = `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}&body=${encodeURIComponent(body)}`;
      window.location.href = href.length > 1900 ? `mailto:${encodeURIComponent(to)}?subject=${encodeURIComponent(subject)}` : href;
    }
    setBusy(via);
    try {
      await reviewApi.request(mode, p.id, recordId, { to, toName, subject, body, via, reminder });
      setMsg(via === "own" ? "Your email app should have opened with the message (if the message was too long for it, paste it from here). The request is recorded." : `Sent. ${c.me.name ? "Replies will come to " + c.me.email + "." : ""}`);
      await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const canVarsitor = c.varsitorMail && !!c.me.email;
  return (
    <div className="rv-ask">
      <div className="thx-top">
        <b>{reminder ? "Send a reminder to the author" : "Ask the authors for the full text"}</b>
        <button className="btn small" onClick={close}>
          Close
        </button>
      </div>
      {c.requests.length > 0 && (
        <ul className="rv-files">
          {c.requests.map((q) => (
            <li key={q.id}>
              <span className={"rv-tag " + (q.status === "received" ? "inc" : q.status === "failed" || q.status === "no_reply" ? "exc" : "wait")}>{q.status === "no_reply" ? "no reply" : q.status}</span>
              <span className="thx-small">
                {q.reminder ? "Reminder" : "Request"} to {q.to} · {new Date(q.sentAt).toLocaleDateString("en-GB")} · {q.via === "own" ? "own email" : "through Varsitor"} · {q.sentBy}
                {q.dueReminder ? " · no answer after 14 days: a reminder is due" : ""}
              </span>
              {q.status === "sent" && (
                <>
                  <button className="btn small" onClick={async () => (await reviewApi.requestStatus(mode, p.id, q.id, "received"), load())}>
                    Got it
                  </button>
                  <button className="btn small" onClick={async () => (await reviewApi.requestStatus(mode, p.id, q.id, "no_reply"), load())}>
                    No reply
                  </button>
                </>
              )}
            </li>
          ))}
        </ul>
      )}
      <div className="thx-row">
        <label className="thx-f" style={{ flex: 2, minWidth: 220 }}>
          <span>To {c.found.length ? `(found in ${c.found[0].source})` : "(no address found: copy it from the article's first page or the journal site)"}</span>
          <input list={`rv-emails-${recordId}`} value={to} onChange={(e) => setTo(e.target.value.trim())} placeholder="corresponding.author@university.edu" />
          <datalist id={`rv-emails-${recordId}`}>
            {c.found.map((f) => (
              <option key={f.email} value={f.email}>
                {f.name}
              </option>
            ))}
          </datalist>
        </label>
        <label className="thx-f">
          <span>Author's name</span>
          <input value={toName} onChange={(e) => (setToName(e.target.value), setBody(letter(c, e.target.value, reminder)))} placeholder="Okafor C" />
        </label>
      </div>
      {c.found.length > 1 && (
        <div className="rv-opts">
          {c.found.map((f) => (
            <button key={f.email} className={"sp-chip" + (to === f.email ? " on" : "")} onClick={() => (setTo(f.email), setToName(f.name), setBody(letter(c, f.name, reminder)))}>
              {f.name ? `${f.name}: ` : ""}
              {f.email}
            </button>
          ))}
        </div>
      )}
      <label className="thx-f">
        <span>Subject</span>
        <input value={subject} onChange={(e) => setSubject(e.target.value)} />
      </label>
      <label className="thx-f">
        <span>Message (edit as you like)</span>
        <textarea rows={11} value={body} onChange={(e) => setBody(e.target.value)} />
      </label>
      <div className="thx-actions">
        <button className="btn primary" disabled={!to || !!busy || !canVarsitor} onClick={() => send("varsitor")} title={canVarsitor ? `From Varsitor's address; replies go to ${c.me.email}` : "Not available: no email on your account, or Varsitor's mail isn't set up"}>
          {busy === "varsitor" ? "Sending…" : "Send through Varsitor"}
        </button>
        <button className="btn" disabled={!to || !!busy} onClick={() => send("own")}>
          Open in my email
        </button>
        <span className="thx-small">{canVarsitor ? `Sent from Varsitor's address; the author's reply comes to ${c.me.email}.` : "Your account has no email address, so use your own email."}</span>
      </div>
      {msg && <p className="thx-small" style={{ color: "#154f3b" }}>{msg}</p>}
      {err && <p className="thx-err">{err}</p>}
      <p className="thx-small">When the PDF arrives, attach it above with "Attach PDF" and mark the request "Got it".</p>
    </div>
  );
}

// All requests in the review (Overview)
export function AuthorRequests({ mode, p }) {
  const [d, setD] = useState(null);
  const load = () => reviewApi.requests(mode, p.id).then(setD).catch(() => {});
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d || !d.requests.length) return null;
  return (
    <section className="thx-card">
      <div className="thx-top">
        <strong>Requests to authors</strong>
        <span className="thx-small">
          {d.summary.reports} report{d.summary.reports === 1 ? "" : "s"} requested · {d.summary.received} received{d.summary.due ? ` · ${d.summary.due} reminder${d.summary.due === 1 ? "" : "s"} due` : ""}
        </span>
      </div>
      <ul className="rv-list">
        {d.requests.map((q) => (
          <li key={q.id}>
            <span>
              <span className={"rv-tag " + (q.status === "received" ? "inc" : q.status === "failed" || q.status === "no_reply" ? "exc" : "wait")}>{q.status === "no_reply" ? "no reply" : q.status}</span> <b>{String(q.authors || "").split(";")[0]} {q.year}</b> <span className="thx-small">{q.title}</span>
            </span>
            <span className="thx-small">
              {q.reminder ? "Reminder" : "Request"} to {q.to} on {new Date(q.sentAt).toLocaleDateString("en-GB")} ({q.via === "own" ? "own email" : "through Varsitor"}) by {q.sentBy}. Record {q.recordId}.{q.dueReminder ? " No answer after 14 days: send a reminder from the record's Full text panel." : ""}
            </span>
            {q.status === "sent" && (
              <div className="thx-actions">
                <button className="btn small" onClick={async () => (await reviewApi.requestStatus(mode, p.id, q.id, "received"), load())}>
                  Got it
                </button>
                <button className="btn small" onClick={async () => (await reviewApi.requestStatus(mode, p.id, q.id, "no_reply"), load())}>
                  No reply
                </button>
              </div>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
