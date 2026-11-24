// Jesse, package 5 (2026-11-24): the Certainty and Report tabs, used by Review.jsx.
//  - Certainty: GRADE per saved analysis version. Jesse suggests each domain from the analysis (risk of bias, I² and
//    prediction interval, CI and sample size, Egger's test); reviewers decide and give reasons, which become footnotes.
//    Summary of Findings table (copy into Word as a table, or CSV).
//  - Report: the reporting checklist for the review type (status, where reported, note, with hints from Jesse's own
//    data) and an integrity check before submission.
import { useEffect, useState } from "react";
import { reviewApi, saveBlob } from "../lib/reviewApi.js";
import { fmt, measureName } from "./ReviewAnalysis.jsx";

// Review types (labels here; the server holds the same list and decides the checklists).
export const REVIEW_TYPES = [
  ["intervention", "Systematic review / meta-analysis of interventions"],
  ["observational", "Review of observational studies (prevalence, risk factors, prognosis)"],
  ["swim", "Systematic review without meta-analysis (narrative synthesis)"],
  ["scoping", "Scoping review"],
  ["protocol", "Protocol for a systematic review"],
  ["dta", "Diagnostic test accuracy review"],
  ["nma", "Network meta-analysis"],
  ["qualitative", "Qualitative evidence synthesis"],
  ["umbrella", "Overview of reviews (umbrella review)"],
  ["realist", "Realist review"],
  ["ipd", "Individual participant data (IPD) meta-analysis"],
];
// Tabs that don't apply to a review type are hidden (the data stay; switching the type back shows them again).
const HIDE = {
  scoping: ["harmonise", "analysis", "rob", "certainty"],
  realist: ["harmonise", "analysis", "rob", "certainty"],
  qualitative: ["harmonise", "analysis", "certainty"],
  protocol: ["ta", "ft", "extract", "harmonise", "analysis", "rob", "conflicts", "certainty"],
  swim: ["analysis"],
};
export const tabShown = (type, tab) => !(HIDE[type] || []).includes(tab);
export const TYPE_NOTE = {
  scoping: "Scoping reviews chart the evidence; they don't usually pool results or rate certainty, so those tabs are hidden.",
  realist: "Realist reviews explain how and why programmes work; pooling and GRADE don't apply, so those tabs are hidden.",
  qualitative: "Use GRADE-CERQual for confidence in qualitative findings (not built into Jesse yet); pooling tabs are hidden.",
  protocol: "A protocol describes what you will do: screening and analysis tabs are hidden until you change the type to the review itself.",
  swim: "Without meta-analysis: harmonise the data and report the synthesis with SWiM; the Analysis tab is hidden. GRADE still applies.",
  dta: "Diagnostic accuracy needs bivariate pooling of sensitivity and specificity (not built in yet). Use QUADAS-2 for risk of bias.",
  nma: "Network meta-analysis isn't built in yet; use Jesse for screening, extraction and pairwise analyses, and CINeMA for certainty.",
  umbrella: "For overviews, assess the included reviews with AMSTAR 2 or ROBIS (add it as a custom tool in Settings).",
};

const DOM = [
  ["rob", "Risk of bias"],
  ["inconsistency", "Inconsistency"],
  ["indirectness", "Indirectness"],
  ["imprecision", "Imprecision"],
  ["pubbias", "Publication bias"],
];
const UP = [
  ["large", "Large effect", 2],
  ["dose", "Dose-response gradient", 1],
  ["confounding", "Plausible confounding would reduce the effect", 1],
];
const SYM = { High: "⊕⊕⊕⊕", Moderate: "⊕⊕⊕◯", Low: "⊕⊕◯◯", "Very low": "⊕◯◯◯" };
const CERT_CLASS = { High: "rv-c-high", Moderate: "rv-c-mod", Low: "rv-c-low", "Very low": "rv-c-vlow" };
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const n = (x) => (x == null ? "–" : x.toLocaleString("en-GB"));
const isRatio = (o) => o.scale === "log" && o.kind !== "rate";

function relative(g) {
  const o = g.analysis.outcome;
  if (!g.pooled) return "–";
  return `${o.kind === "effect" ? o.measure : { RR: "RR", OR: "OR", RD: "RD" }[o.measure] || (o.measure === "SMD" ? "SMD" : o.measure)} ${fmt(o.scale, g.pooled.est, o.kind)} (${fmt(o.scale, g.pooled.lo, o.kind)} to ${fmt(o.scale, g.pooled.hi, o.kind)})`;
}
function absoluteText(g) {
  const a = g.absolute;
  const o = g.analysis.outcome;
  if (a) {
    const dir = (x) => (x < 0 ? `${Math.abs(x)} fewer` : `${x} more`);
    return { comparator: `${a.assumed} per 1,000`, diff: `${dir(a.difference)} per 1,000 (${dir(a.lo)} to ${dir(a.hi)})` };
  }
  if (!g.pooled) return { comparator: "–", diff: "–" };
  if (o.kind === "continuous" && o.measure === "MD") {
    const e = g.pooled.est;
    return { comparator: "–", diff: `MD ${Math.abs(e).toFixed(2)}${o.unit ? " " + o.unit : ""} ${e < 0 ? "lower" : "higher"} (${g.pooled.lo.toFixed(2)} to ${g.pooled.hi.toFixed(2)})` };
  }
  if (o.kind === "continuous") return { comparator: "–", diff: `SMD ${g.pooled.est.toFixed(2)} (${g.pooled.lo.toFixed(2)} to ${g.pooled.hi.toFixed(2)})` };
  if (o.kind === "proportion") return { comparator: "–", diff: `Pooled proportion ${fmt(o.scale, g.pooled.est, o.kind)}` };
  return { comparator: "–", diff: "–" };
}
// Footnotes from the reasons given for rating down or up, lettered in table order.
function footnotes(rated) {
  const notes = [];
  const per = rated.map((g) => {
    const marks = [];
    for (const [k, label] of DOM)
      if (g.domains[k].down) {
        notes.push(`${label} (−${g.domains[k].down}): ${g.domains[k].note}`);
        marks.push(LETTERS[notes.length - 1]);
      }
    for (const [k, label] of UP)
      if (g.up[k]) {
        notes.push(`Rated up for ${label.toLowerCase()} (+${g.up[k]}).`);
        marks.push(LETTERS[notes.length - 1]);
      }
    return marks;
  });
  return { notes, per };
}

// ---------------- Certainty tab
export function Certainty({ mode, p, go }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);
  const load = () => reviewApi.certainty(mode, p.id).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [p.id]);
  if (!d) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  if (!d.versions.length)
    return (
      <section className="thx-card">
        <strong>Certainty of evidence (GRADE)</strong>
        <p className="thx-small">
          GRADE is rated per outcome, from a saved analysis version. Run the meta-analysis for each important outcome and save it as a version first.{" "}
          <button className="btn small" onClick={() => go("analysis")}>
            Go to Analysis
          </button>
        </p>
      </section>
    );
  return (
    <>
      <section className="thx-card">
        <strong>Certainty of evidence (GRADE)</strong>
        <p className="thx-small">
          Choose the analysis version that gives the main result for each outcome. Jesse suggests a rating for each GRADE domain from the analysis; you decide, and give a reason for every rating down (it becomes a footnote). Indirectness is always your judgement.
        </p>
        <div className="sp-tablewrap">
          <table className="thx-table">
            <thead>
              <tr>
                <th>#</th>
                <th>Version</th>
                <th>Outcome</th>
                <th>Studies</th>
                <th>Certainty</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.versions.map((v) => {
                const g = d.rated.find((x) => x.analysis.id === v.id);
                return (
                  <tr key={v.id} className={open === v.id ? "rv-sel" : ""}>
                    <td>v{v.number}</td>
                    <td>
                      <b>{v.name}</b>
                    </td>
                    <td>
                      {v.outcome} · {v.window}
                    </td>
                    <td>{v.k}</td>
                    <td>{g ? <span className={"rv-cert " + CERT_CLASS[g.certainty]}>{SYM[g.certainty]} {g.certainty}</span> : <span className="thx-small">not rated</span>}</td>
                    <td>
                      <button className="btn small" onClick={() => setOpen(open === v.id ? null : v.id)}>
                        {open === v.id ? "Close" : g ? "Edit" : "Rate"}
                      </button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
      {open && <GradeEditor key={open} mode={mode} p={p} aid={open} onSaved={() => (load(), setOpen(null))} />}
      {d.rated.length > 0 && <SoF p={p} rated={d.rated} />}
      {d.rated.length > 0 && <GradeText rated={d.rated} />}
    </>
  );
}

function GradeEditor({ mode, p, aid, onSaved }) {
  const [g, setG] = useState(null);
  const [f, setF] = useState(null);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    reviewApi
      .grade(mode, p.id, aid)
      .then((x) => {
        setG(x);
        setF({ outcomeLabel: x.outcomeLabel, importance: x.importance, start: x.start, domains: Object.fromEntries(DOM.map(([k]) => [k, { down: x.domains[k].down, note: x.domains[k].note || (x.saved ? "" : x.domains[k].down ? x.domains[k].suggested.why : "") }])), up: { ...x.up }, comments: x.comments });
      })
      .catch((e) => setErr(e.message));
  }, [aid]);
  if (!g || !f) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const o = g.analysis.outcome;
  const total = f.start - DOM.reduce((a, [k]) => a + Number(f.domains[k].down), 0) + (f.start === 2 ? UP.reduce((a, [k]) => a + Number(f.up[k] || 0), 0) : 0);
  const level = ["Very low", "Low", "Moderate", "High"][Math.max(0, Math.min(3, total - 1))];
  const dom = (k, x) => setF((s) => ({ ...s, domains: { ...s.domains, [k]: { ...s.domains[k], ...x } } }));
  const useSuggested = () => setF((s) => ({ ...s, start: g.suggested.start, domains: Object.fromEntries(DOM.map(([k]) => [k, { down: g.domains[k].suggested.down, note: g.domains[k].suggested.down ? g.domains[k].suggested.why : "" }])), up: { ...g.suggested.up } }));
  const save = async () => {
    setErr("");
    setBusy(true);
    try {
      await reviewApi.saveGrade(mode, p.id, aid, { ...f, up: f.start === 2 ? f.up : {} });
      onSaved();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  return (
    <section className="thx-card rv-grade">
      <div className="rv-grade-head">
        <strong>
          {g.analysis.name} — {o.name}
        </strong>
        <span className={"rv-cert big " + CERT_CLASS[level]}>
          {SYM[level]} {level}
        </span>
      </div>
      <p className="thx-small">
        {measureName(o)}: {relative(g).replace(/^\S+ /, "")} · {g.analysis.k} studies{g.participants ? ` · ${n(g.participants)} participants` : ""}
        {g.events ? ` · ${n(g.events)} events` : ""} · I² {g.pooled ? `${(g.pooled.I2 * 100).toFixed(0)}%` : "–"}
      </p>
      <div className="rv-opts">
        <label className="thx-f">
          <span>Outcome as it should appear in the table</span>
          <input value={f.outcomeLabel} onChange={(e) => setF({ ...f, outcomeLabel: e.target.value })} placeholder="e.g. Systolic BP at 12 weeks (mmHg)" />
        </label>
        <label className="thx-f">
          <span>Importance</span>
          <select value={f.importance} onChange={(e) => setF({ ...f, importance: e.target.value })}>
            <option value="critical">Critical</option>
            <option value="important">Important</option>
            <option value="limited">Of limited importance</option>
          </select>
        </label>
      </div>
      <div className="sp-h">Starting level</div>
      <div className="sp-chips">
        <button className={"sp-chip" + (f.start === 4 ? " on" : "")} onClick={() => setF({ ...f, start: 4 })}>
          High (randomised trials)
        </button>
        <button className={"sp-chip" + (f.start === 2 ? " on" : "")} onClick={() => setF({ ...f, start: 2 })}>
          Low (observational / non-randomised)
        </button>
      </div>
      <p className="thx-small">Jesse: {g.suggested.startWhy} (If you used ROBINS-I for non-randomised studies, GRADE allows starting high and rating down for risk of bias.)</p>
      <div className="sp-h">Reasons to rate down</div>
      <div className="rv-domains">
        {DOM.map(([k, label]) => {
          const s = g.domains[k].suggested;
          const x = f.domains[k];
          return (
            <div key={k} className="rv-domain">
              <div className="rv-domain-top">
                <b>{label}</b>
                <select value={x.down} onChange={(e) => dom(k, { down: Number(e.target.value) })}>
                  <option value={0}>Not serious</option>
                  <option value={1}>Serious (−1)</option>
                  <option value={2}>Very serious (−2)</option>
                </select>
                <span className={"rv-suggest" + (s.down !== Number(x.down) ? " differs" : "")}>Jesse suggests {s.down ? `−${s.down}` : "no downgrade"}</span>
              </div>
              <div className="thx-small">{s.why}</div>
              {Number(x.down) > 0 && <textarea rows={2} value={x.note} placeholder="Reason (shown as a footnote in the Summary of Findings table)" onChange={(e) => dom(k, { note: e.target.value })} />}
            </div>
          );
        })}
      </div>
      {f.start === 2 && (
        <>
          <div className="sp-h">Reasons to rate up (non-randomised evidence with no serious problem above)</div>
          <div className="rv-domains">
            {UP.map(([k, label, max]) => (
              <div key={k} className="rv-domain">
                <div className="rv-domain-top">
                  <b>{label}</b>
                  <select value={f.up[k] || 0} onChange={(e) => setF({ ...f, up: { ...f.up, [k]: Number(e.target.value) } })}>
                    <option value={0}>No</option>
                    <option value={1}>+1</option>
                    {max === 2 && <option value={2}>+2 (very large)</option>}
                  </select>
                  {k === "large" && g.suggested.upWhy && <span className="rv-suggest">Jesse: {g.suggested.upWhy}</span>}
                </div>
              </div>
            ))}
          </div>
        </>
      )}
      <label className="thx-f">
        <span>Comments (shown in the table)</span>
        <textarea rows={2} value={f.comments} onChange={(e) => setF({ ...f, comments: e.target.value })} placeholder="e.g. Exercise probably reduces systolic BP slightly." />
      </label>
      {err && <p className="thx-err">{err}</p>}
      <div className="rv-opts">
        <button className="btn primary" disabled={busy} onClick={save}>
          {busy ? "Saving…" : "Save rating"}
        </button>
        <button className="btn" onClick={useSuggested}>
          Use Jesse's suggestions
        </button>
        {g.saved && (
          <button className="btn danger-text" onClick={async () => window.confirm("Remove this certainty rating?") && (await reviewApi.deleteGrade(mode, p.id, aid).catch((e) => window.alert(e.message)), onSaved())}>
            Remove rating
          </button>
        )}
      </div>
      <p className="thx-small">
        Thresholds Jesse uses: risk of bias when half the weight comes from studies at high risk (or with some concerns); inconsistency at I² ≥ 50%, or ≥ 75% with a prediction interval crossing no effect; imprecision when the 95% CI includes no effect or the evidence is below the optimal information size (about 400 participants, or 300 events); publication bias from Egger's test with at least 10 studies. These are starting points, not rules (GRADE Handbook; Guyatt et al., J Clin Epidemiol 2011).
      </p>
    </section>
  );
}

function sofRows(rated) {
  const { notes, per } = footnotes(rated);
  const rows = rated.map((g, i) => {
    const a = absoluteText(g);
    return {
      outcome: g.outcomeLabel,
      importance: g.importance,
      relative: isRatio(g.analysis.outcome) || g.analysis.outcome.measure === "RD" ? relative(g) : "–",
      comparator: a.comparator,
      diff: a.diff,
      size: `${g.participants ? n(g.participants) : "–"} (${g.analysis.studies ?? g.analysis.k} ${(g.analysis.studies ?? g.analysis.k) === 1 ? "study" : "studies"}${g.analysis.studies && g.analysis.k > g.analysis.studies ? `, ${g.analysis.k} comparisons` : ""})`,
      certainty: g.certainty,
      marks: per[i],
      comments: g.comments,
    };
  });
  return { rows, notes };
}
function SoF({ p, rated }) {
  const [msg, setMsg] = useState("");
  const { rows, notes } = sofRows(rated);
  const head = ["Outcome", "Relative effect (95% CI)", "Risk with comparator", "Difference with intervention (95% CI)", "Participants (studies)", "Certainty", "Comments"];
  const cells = (r) => [r.outcome, r.relative, r.comparator, r.diff, r.size, `${SYM[r.certainty]} ${r.certainty}${r.marks.length ? " " + r.marks.join(",") : ""}`, r.comments];
  const copy = async () => {
    const esc = (s) => String(s ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;");
    const html = `<table border="1" style="border-collapse:collapse;font-family:Times New Roman;font-size:10pt"><tr>${head.map((h) => `<th>${esc(h)}</th>`).join("")}</tr>${rows.map((r) => `<tr>${cells(r).map((c) => `<td>${esc(c)}</td>`).join("")}</tr>`).join("")}</table><p style="font-size:9pt">${notes.map((t, i) => `<sup>${LETTERS[i]}</sup> ${esc(t)}`).join("<br>")}<br>GRADE certainty: High ⊕⊕⊕⊕, Moderate ⊕⊕⊕◯, Low ⊕⊕◯◯, Very low ⊕◯◯◯. CI, confidence interval.</p>`;
    const text = [head.join("\t"), ...rows.map((r) => cells(r).join("\t")), "", ...notes.map((t, i) => `${LETTERS[i]} ${t}`)].join("\n");
    try {
      if (window.ClipboardItem) await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
      else await navigator.clipboard.writeText(text);
      setMsg("Copied. Paste into Word as a table.");
    } catch {
      setMsg("Your browser blocked copying; use CSV instead.");
    }
  };
  const csv = () => {
    const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const lines = [head.map(q).join(","), ...rows.map((r) => cells(r).map(q).join(",")), "", ...notes.map((t, i) => q(`${LETTERS[i]} ${t}`))];
    saveBlob(new Blob(["﻿" + lines.join("\r\n")], { type: "text/csv" }), `${p.title.replace(/[^\w\- ]+/g, "").slice(0, 60)} - Summary of findings.csv`);
  };
  return (
    <section className="thx-card">
      <div className="rv-grade-head">
        <strong>Summary of Findings</strong>
        <span className="rv-opts">
          <button className="btn small" onClick={copy}>
            Copy table
          </button>
          <button className="btn small" onClick={csv}>
            CSV
          </button>
        </span>
      </div>
      {msg && <p className="thx-small">{msg}</p>}
      <div className="sp-tablewrap">
        <table className="thx-table rv-sof">
          <thead>
            <tr>
              {head.map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r, i) => (
              <tr key={i}>
                <td>
                  <b>{r.outcome}</b>
                  <div className="thx-small">{r.importance}</div>
                </td>
                <td className="mono">{r.relative}</td>
                <td className="mono">{r.comparator}</td>
                <td className="mono">{r.diff}</td>
                <td>{r.size}</td>
                <td>
                  <span className={"rv-cert " + CERT_CLASS[r.certainty]}>
                    {SYM[r.certainty]} {r.certainty}
                  </span>
                  {r.marks.length > 0 && <sup> {r.marks.join(",")}</sup>}
                </td>
                <td className="thx-small">{r.comments}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {notes.length > 0 && (
        <ol className="rv-notes">
          {notes.map((t, i) => (
            <li key={i}>
              <sup>{LETTERS[i]}</sup> {t}
            </li>
          ))}
        </ol>
      )}
      <p className="thx-small">Risk with comparator: the median control-group risk across the included studies. Difference: what the pooled relative effect means for that risk, per 1,000 people (GRADE Handbook, section 5).</p>
    </section>
  );
}
function GradeText({ rated }) {
  const words = { High: "high", Moderate: "moderate", Low: "low", "Very low": "very low" };
  const methods = "Two reviewers assessed the certainty of the evidence for each outcome using the GRADE approach (Guyatt et al., 2008; Schünemann et al., GRADE Handbook, 2013). Evidence from randomised trials started at high certainty and evidence from observational studies at low certainty, and was rated down for risk of bias, inconsistency, indirectness, imprecision and publication bias, or (for observational evidence) rated up for a large effect, a dose-response gradient or plausible confounding. Ratings and reasons are shown in the Summary of Findings table.";
  const results = rated.map((g) => {
    const reasons = DOM.filter(([k]) => g.domains[k].down).map(([, l]) => l.toLowerCase());
    return `The certainty of evidence for ${g.outcomeLabel.toLowerCase()} was ${words[g.certainty]}${reasons.length ? `, rated down for ${reasons.join(" and ")}` : ""}.`;
  });
  return (
    <section className="thx-card">
      <strong>How to write it</strong>
      <div className="sp-h">Methods</div>
      <p className="rv-write">{methods}</p>
      <div className="sp-h">Results</div>
      <p className="rv-write">{results.join(" ")}</p>
      <p className="thx-small">Edit "Two reviewers" if one person rated certainty. Use GRADE's wording in the conclusions: high = "reduces", moderate = "probably reduces", low = "may reduce", very low = "the evidence is very uncertain".</p>
    </section>
  );
}

// ---------------- Report tab
export function Report({ mode, p, go }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [ix, setIx] = useState(0);
  const [only, setOnly] = useState("all");
  const load = () => reviewApi.report(mode, p.id).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, [p.id, p.settings?.reviewType]);
  if (!d) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const type = REVIEW_TYPES.find(([k]) => k === d.type)?.[1] || d.type;
  const c = d.checklists[ix];
  return (
    <>
      <Integrity mode={mode} p={p} go={go} />
      <section className="thx-card">
        <strong>Reporting checklist</strong>
        <p className="thx-small">
          Review type: <b>{type}</b> (change it in Settings). {TYPE_NOTE[d.type] || ""}
        </p>
        {d.also.length > 0 && (
          <p className="thx-small">
            Also follow:{" "}
            {d.also.map(([name, url], i) => (
              <span key={name}>
                {i ? ", " : ""}
                <a href={url} target="_blank" rel="noreferrer">
                  {name}
                </a>
              </span>
            ))}
            {d.checklists.length === 0 ? ". Jesse doesn't hold this checklist yet; download it from the link." : "."}
          </p>
        )}
        {d.checklists.length > 1 && (
          <div className="jf-tabs">
            {d.checklists.map((x, i) => (
              <button key={x.key} className={i === ix ? "on" : ""} onClick={() => setIx(i)}>
                {x.name}
              </button>
            ))}
          </div>
        )}
        {c && <Checklist mode={mode} p={p} c={c} only={only} setOnly={setOnly} reload={load} />}
      </section>
    </>
  );
}
function Checklist({ mode, p, c, only, setOnly, reload }) {
  const [items, setItems] = useState(c.items);
  const [err, setErr] = useState("");
  useEffect(() => setItems(c.items), [c]);
  const done = items.filter((x) => x.status !== "todo").length;
  const save = async (it, x) => {
    const next = { ...it, ...x };
    setItems((all) => all.map((y) => (y.id === it.id ? next : y)));
    try {
      setErr("");
      await reviewApi.reportItem(mode, p.id, { checklist: c.key, item: it.id, status: next.status, location: next.location, note: next.note });
    } catch (e) {
      setErr(e.message);
    }
  };
  const shown = items.filter((x) => only === "all" || (only === "todo" ? x.status === "todo" : x.status !== "todo"));
  let section = "";
  return (
    <>
      <div className="rv-grade-head">
        <span>
          <b>
            {done} of {items.length}
          </b>{" "}
          items reported or not applicable ·{" "}
          <a href={c.url} target="_blank" rel="noreferrer">
            official {c.name} checklist
          </a>
        </span>
        <span className="rv-opts">
          <select value={only} onChange={(e) => setOnly(e.target.value)}>
            <option value="all">All items</option>
            <option value="todo">Not yet reported</option>
            <option value="done">Reported / not applicable</option>
          </select>
          <button className="btn small" onClick={() => reviewApi.exportChecklist(mode, p.id, c.key).catch((e) => setErr(e.message))}>
            CSV
          </button>
        </span>
      </div>
      <div className="rv-bar" title={`${done} of ${items.length}`}>
        <i style={{ width: `${(done / items.length) * 100}%` }} />
      </div>
      {err && <p className="thx-err">{err}</p>}
      <div className="rv-check">
        {shown.map((it) => {
          const head = it.section !== section ? (section = it.section) : null;
          return (
            <div key={it.id}>
              {head && <div className="sp-h">{head}</div>}
              <div className={"rv-check-item " + it.status}>
                <span className="rv-check-id">{it.id}</span>
                <div className="rv-check-body">
                  <div>{it.text}</div>
                  {it.hint && <div className={"rv-hint" + (it.hint.ok ? " ok" : "")}>{it.hint.ok ? "✓ " : "· "}{it.hint.text}</div>}
                  {!it.hint && it.where && <div className="rv-hint">Where in Jesse: {it.where}</div>}
                  <div className="rv-check-row">
                    <input placeholder="Where reported (e.g. Methods, p. 6)" defaultValue={it.location} onBlur={(e) => e.target.value !== it.location && save(it, { location: e.target.value })} />
                    <input placeholder="Note" defaultValue={it.note} onBlur={(e) => e.target.value !== it.note && save(it, { note: e.target.value })} />
                  </div>
                </div>
                <div className="rv-check-status">
                  {[
                    ["done", "Reported"],
                    ["na", "N/A"],
                    ["todo", "Not yet"],
                  ].map(([k, l]) => (
                    <button key={k} className={"sp-chip" + (it.status === k ? " on" : "")} onClick={() => save(it, { status: k })}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          );
        })}
      </div>
      <p className="thx-small">
        Items are paraphrased; read the official checklist and its explanation paper. Cite: {c.cite}
      </p>
    </>
  );
}
const GO = { Import: "import", "Title & abstract": "ta", "Full text": "ft", Conflicts: "conflicts", Records: "records", Extraction: "extract", "Risk of bias": "rob", Harmonise: "harmonise", Analysis: "analysis", Certainty: "certainty", Settings: "settings" };
function Integrity({ mode, p, go }) {
  const [d, setD] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const run = async () => {
    setBusy(true);
    setErr("");
    try {
      setD(await reviewApi.integrity(mode, p.id));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  useEffect(() => {
    run();
  }, [p.id]);
  const icon = { fail: "✕", warn: "!", info: "i", pass: "✓" };
  return (
    <section className="thx-card">
      <div className="rv-grade-head">
        <strong>Integrity check</strong>
        <button className="btn small" disabled={busy} onClick={run}>
          {busy ? "Checking…" : "Check again"}
        </button>
      </div>
      {err && <p className="thx-err">{err}</p>}
      {d && (
        <>
          <p className="thx-small">
            {d.summary.fail + d.summary.warn === 0 ? "Nothing needs attention." : `${d.summary.fail + d.summary.warn} thing${d.summary.fail + d.summary.warn > 1 ? "s" : ""} to look at before you submit.`} Checked {new Date(d.checkedAt).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" })}.
          </p>
          <ul className="rv-integrity">
            {d.items.map((x, i) => {
              const tab = x.where && GO[x.where.split(" ›")[0]];
              return (
                <li key={i} className={x.level}>
                  <span className="rv-ic">{icon[x.level]}</span>
                  <span className="rv-area">{x.area}</span>
                  <span>
                    {x.text}{" "}
                    {tab && x.level !== "pass" && (
                      <button className="btn small" onClick={() => go(tab)}>
                        {x.where}
                      </button>
                    )}
                  </span>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </section>
  );
}
