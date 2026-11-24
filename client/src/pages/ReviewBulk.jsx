// Jesse (2026-11-24): upload extracted data from Excel (Extraction tab), and the readiness report (also on the
// Harmonise tab). Download a template for the kind of studies, fill it in, Check (nothing is saved), fix any problems,
// then Import. The readiness report runs harmonisation on the data and says, per outcome, whether to go on to
// analysis or what to do first.
import { useEffect, useRef, useState } from "react";
import { reviewApi } from "../lib/reviewApi.js";

const TEMPLATES = [
  ["trials", "Randomised and controlled trials", "Means (2 groups), events (2 groups), reported effects, before-after"],
  ["observational", "Observational: associations and risk factors", "Reported OR/RR/HR, events and means by exposure, correlations"],
  ["prevalence", "Prevalence and incidence", "Proportions, incidence rates, single-group means"],
  ["prepost", "Before-after (single group)", "Before and after values, single-group means"],
  ["all", "All layouts (mixed study types)", "Every sheet: use when studies report results in many ways"],
];
const LEVEL = { green: "Ready", amber: "Ready with cautions", red: "Not ready" };

export function BulkUpload({ mode, p, done }) {
  const [open, setOpen] = useState(false);
  const [type, setType] = useState("trials");
  const [prefill, setPrefill] = useState(true);
  const [file, setFile] = useState(null);
  const [opts, setOpts] = useState({ createMissing: false, addNames: true });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const input = useRef(null);
  const run = async (action) => {
    setErr("");
    setMsg("");
    setBusy(action);
    try {
      const r = await reviewApi.bulk(mode, p.id, action, file, opts);
      setRes(r);
      if (action === "import") {
        const nRes = (r.studies || []).reduce((n, x) => n + (x.outcomes || 0), 0);
        setMsg(`Imported data for ${r.imported} stud${r.imported === 1 ? "y" : "ies"}${r.created ? ` (${r.created} added as included studies)` : ""}: ${nRes ? `${nRes} result${nRes === 1 ? "" : "s"}` : "study details only, no results (the outcome sheets were empty)"}.`);
        done?.();
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  if (!open)
    return (
      <section className="thx-card rv-bulk-closed">
        <div className="rv-grade-head">
          <span>
            <strong>Extracted your data elsewhere?</strong> <span className="thx-small">Upload it from Excel with Jesse's template, and get a readiness report for analysis.</span>
          </span>
          <button className="btn" onClick={() => setOpen(true)}>
            Upload from Excel
          </button>
        </div>
      </section>
    );
  const errors = res?.issues?.filter((i) => i.level === "error") || [];
  const warnings = res?.issues?.filter((i) => i.level === "warning") || [];
  return (
    <section className="thx-card rv-bulk">
      <div className="rv-grade-head">
        <strong>Upload extracted data from Excel</strong>
        <button className="btn small" onClick={() => (setOpen(false), setRes(null), setFile(null))}>
          Close
        </button>
      </div>
      <div className="sp-h">1. Download the template for your studies</div>
      <div className="rv-tpl">
        {TEMPLATES.map(([k, l, d]) => (
          <button key={k} className={"rv-tpl-item" + (type === k ? " on" : "")} onClick={() => setType(k)}>
            <b>{l}</b>
            <span>{d}</span>
          </button>
        ))}
      </div>
      <div className="rv-opts">
        <label className="thx-small">
          <input type="checkbox" checked={prefill} onChange={(e) => setPrefill(e.target.checked)} /> List the studies already included in Jesse on the Studies sheet
        </label>
        <button className="btn" onClick={() => reviewApi.bulkTemplate(mode, p.id, type, prefill).catch((e) => setErr(e.message))}>
          Download template
        </button>
      </div>
      <p className="thx-small">
        One row per study on <b>Studies</b>; each result goes on the sheet that matches how the paper reports it (a study can use several sheets). Enter numbers as reported: SE, 95% CI, medians, units and cluster designs are converted for you. The <b>Read me</b> sheet explains every column; the fields and risk-of-bias columns follow this review's Settings.
      </p>
      <div className="sp-h">2. Upload it and check</div>
      <div className="rv-opts">
        <input ref={input} type="file" accept=".xlsx,.xlsm,.xls,.ods" style={{ display: "none" }} onChange={(e) => (setFile(e.target.files?.[0] || null), setRes(null), (e.target.value = ""))} />
        <button className="btn" onClick={() => input.current?.click()}>
          {file ? "Choose another file" : "Choose the Excel file"}
        </button>
        {file && <span className="thx-small">{file.name}</span>}
      </div>
      <div className="rv-opts">
        <label className="thx-small">
          <input type="checkbox" checked={opts.createMissing} onChange={(e) => (setOpts({ ...opts, createMissing: e.target.checked }), setRes(null))} /> Add studies that aren't in Jesse as included studies (screening was done outside Jesse)
        </label>
        <label className="thx-small">
          <input type="checkbox" checked={opts.addNames} onChange={(e) => (setOpts({ ...opts, addNames: e.target.checked }), setRes(null))} /> Add new outcome names to the outcome dictionary
        </label>
      </div>
      <div className="rv-opts">
        <button className="btn primary" disabled={!file || !!busy} onClick={() => run("check")}>
          {busy === "check" ? "Checking…" : "Check"}
        </button>
        {res && !res.imported && (
          <button className="btn primary" disabled={!!busy || errors.length > 0} onClick={() => run("import")} title={errors.length ? "Fix the problems first" : ""}>
            {busy === "import" ? "Importing…" : `Import ${res.studies.filter((s) => ["matched", "new"].includes(s.status)).length} studies`}
          </button>
        )}
      </div>
      {err && <p className="thx-err">{err}</p>}
      {msg && <p className="rv-okmsg">{msg}</p>}
      {res && (
        <>
          <div className="sp-h">{res.imported ? "Imported" : "What the upload will do"}</div>
          <p className="thx-small">
            Read {res.sheets.map((s) => `${s.sheet} (${s.rows} row${s.rows === 1 ? "" : "s"})`).join(", ")}.{" "}
            {errors.length ? <b className="rv-bad">{errors.length} problem{errors.length > 1 ? "s" : ""} to fix before importing.</b> : res.imported ? "" : "No problems: ready to import. Nothing has been saved yet."}
          </p>
          {res.issues.length > 0 && (
            <div className="sp-tablewrap">
              <table className="thx-table rv-issues">
                <thead>
                  <tr>
                    <th />
                    <th>Sheet</th>
                    <th>Row</th>
                    <th>Column</th>
                    <th>Problem</th>
                  </tr>
                </thead>
                <tbody>
                  {[...errors, ...warnings].map((i, k) => (
                    <tr key={k} className={i.level}>
                      <td>{i.level === "error" ? "✕" : "!"}</td>
                      <td>{i.sheet}</td>
                      <td>{i.row ?? ""}</td>
                      <td>{i.col ?? ""}</td>
                      <td>{i.msg}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          <details className="rv-studies-detail">
            <summary className="thx-small">
              Studies: {count(res.studies, "matched")} matched in Jesse, {count(res.studies, "new")} to add{res.studies.some((s) => s.hasData) ? `, ${res.studies.filter((s) => s.hasData).length} already had data (blank cells keep it; outcome rows replace it)` : ""}
            </summary>
            <ul className="thx-small">
              {res.studies.map((s) => (
                <li key={s.studyId}>
                  <b>{s.studyId}</b>: {s.status === "matched" ? `record ${s.record} (by ${s.how})` : s.status === "new" ? "new included study" : s.status === "blocked" ? `record ${s.record} isn't included` : "not found"} · {s.outcomes} result{s.outcomes === 1 ? "" : "s"}
                </li>
              ))}
            </ul>
          </details>
          {res.dictionaryAdded.length > 0 && <p className="thx-small">Added to the outcome dictionary: {res.dictionaryAdded.join(", ")}. Check their type, unit and effect measure in the Harmonise tab.</p>}
          <ReadinessView r={res.readiness} title={res.imported ? "Readiness for analysis" : "Readiness for analysis (if imported)"} />
        </>
      )}
    </section>
  );
}
const count = (list, status) => list.filter((s) => s.status === status).length;

// Readiness on the data in Jesse now (Harmonise tab).
export function Readiness({ mode, p, stamp, go }) {
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    reviewApi.readiness(mode, p.id).then(setR).catch((e) => setErr(e.message));
  }, [p.id, stamp]);
  if (err) return <p className="thx-err">{err}</p>;
  if (!r) return null;
  return (
    <section className="thx-card">
      <ReadinessView r={r} title="Readiness for analysis" go={go} />
    </section>
  );
}
export function ReadinessView({ r, title, go }) {
  const [openKey, setOpenKey] = useState(null);
  return (
    <div className="rv-ready">
      <div className="rv-grade-head">
        <strong>{title}</strong>
        <span className={"rv-pill " + r.overall}>{r.overall === "green" ? "Proceed to analysis" : r.overall === "amber" ? "Proceed with cautions" : "Not ready"}</span>
      </div>
      <p>{r.summary}</p>
      {r.general.map((g, i) => (
        <p key={i} className={"rv-ready-general " + g.level}>
          {g.text}
        </p>
      ))}
      {r.outcomes.length > 0 && (
        <ul className="rv-ready-list">
          {r.outcomes.map((o) => {
            const k = o.key + o.window;
            const more = o.steps.length || o.problems.length || o.reasons.length || o.flags.length;
            return (
              <li key={k} className={o.level}>
                <button className="rv-ready-row" onClick={() => setOpenKey(openKey === k ? null : k)} aria-expanded={openKey === k}>
                  <span className={"rv-dot " + o.level} />
                  <b>{o.name}</b>
                  <span className="thx-small">
                    {o.window} · {o.k} stud{o.k === 1 ? "y" : "ies"}
                    {o.comparisons > o.k ? ` (${o.comparisons} comparisons)` : ""} · {o.measure}
                  </span>
                  <span className="rv-ready-verdict">{LEVEL[o.level]}</span>
                  {more ? <span className="thx-small">{openKey === k ? "▾" : "▸"}</span> : null}
                </button>
                {(openKey === k || (o.level === "red" && openKey === null)) && (
                  <div className="rv-ready-body">
                    <p>
                      <b>{o.verdict}</b> {o.level !== "red" ? o.recommend : ""}
                    </p>
                    {o.steps.length > 0 && (
                      <>
                        <div className="thx-small">What to do next:</div>
                        <ol>
                          {o.steps.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                          {o.level === "red" && !o.steps.some((s) => /SWiM/.test(s)) && <li>If this can't be fixed, report this outcome narratively (SWiM).</li>}
                        </ol>
                      </>
                    )}
                    {o.problems.length > 0 && (
                      <>
                        <div className="thx-small">Results that can't be used yet:</div>
                        <ul>
                          {o.problems.map((x, i) => (
                            <li key={i}>
                              <b>{x.study}</b>: {x.problem}
                            </li>
                          ))}
                        </ul>
                      </>
                    )}
                    {o.flags.length > 0 && (
                      <div className="thx-small">
                        Notes: {o.flags.map((f) => `${f.study}: ${f.flags.join("; ")}`).join(" · ")}
                      </div>
                    )}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      )}
      {go && r.overall !== "red" && (
        <div className="rv-opts">
          <button className="btn primary" onClick={() => go("analysis")}>
            Go to Analysis
          </button>
        </div>
      )}
    </div>
  );
}

// ---------------- risk of bias from Excel (Risk of bias tab)
function Issues({ issues }) {
  if (!issues.length) return null;
  const sorted = [...issues.filter((i) => i.level === "error"), ...issues.filter((i) => i.level !== "error")];
  return (
    <div className="sp-tablewrap">
      <table className="thx-table rv-issues">
        <thead>
          <tr>
            <th />
            <th>Sheet</th>
            <th>Row</th>
            <th>Column</th>
            <th>Problem</th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((i, k) => (
            <tr key={k} className={i.level}>
              <td>{i.level === "error" ? "✕" : "!"}</td>
              <td>{i.sheet}</td>
              <td>{i.row ?? ""}</td>
              <td>{i.col ?? ""}</td>
              <td>{i.msg}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export function RobUpload({ mode, p, done }) {
  const [open, setOpen] = useState(false);
  const [file, setFile] = useState(null);
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState("");
  const [err, setErr] = useState("");
  const input = useRef(null);
  const run = async (action) => {
    setErr("");
    setBusy(action);
    try {
      const r = await reviewApi.bulk(mode, p.id, `rob-${action}`, file, {});
      setRes(r);
      if (action === "import") done?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  if (!open)
    return (
      <section className="thx-card">
        <div className="rv-grade-head">
          <span>
            <strong>Judgements in a spreadsheet?</strong> <span className="thx-small">Upload them with Jesse's risk-of-bias template (one sheet per tool) and the figures below are drawn from them.</span>
          </span>
          <button className="btn" onClick={() => setOpen(true)}>
            Upload from Excel
          </button>
        </div>
      </section>
    );
  const errors = res?.issues?.filter((i) => i.level === "error") || [];
  return (
    <section className="thx-card rv-bulk">
      <div className="rv-grade-head">
        <strong>Upload risk-of-bias judgements from Excel</strong>
        <button className="btn small" onClick={() => (setOpen(false), setRes(null), setFile(null))}>
          Close
        </button>
      </div>
      <p className="thx-small">
        The template has a sheet for each tool this review uses (Settings › Risk of bias), listing the included studies that belong on it with any judgements already recorded{p.settings.robPerOutcome ? ", plus a row per outcome (leave the outcome blank for the whole-study judgement)" : ""}. Enter the levels exactly as on the Allowed values sheet; blank cells keep what Jesse has.
      </p>
      <div className="rv-opts">
        <button className="btn" onClick={() => reviewApi.robTemplate(mode, p.id).catch((e) => setErr(e.message))}>
          Download template
        </button>
        <input ref={input} type="file" accept=".xlsx,.xlsm,.xls,.ods" style={{ display: "none" }} onChange={(e) => (setFile(e.target.files?.[0] || null), setRes(null), (e.target.value = ""))} />
        <button className="btn" onClick={() => input.current?.click()}>
          {file ? "Choose another file" : "Choose the Excel file"}
        </button>
        {file && <span className="thx-small">{file.name}</span>}
        <button className="btn primary" disabled={!file || !!busy} onClick={() => run("check")}>
          {busy === "check" ? "Checking…" : "Check"}
        </button>
        {res && !res.imported && (
          <button className="btn primary" disabled={!!busy || errors.length > 0} onClick={() => run("import")}>
            {busy === "import" ? "Importing…" : `Import judgements for ${res.studies.length} studies`}
          </button>
        )}
      </div>
      {err && <p className="thx-err">{err}</p>}
      {res && (
        <>
          {res.imported ? <p className="rv-okmsg">Imported judgements for {res.imported} studies. The figures below are updated.</p> : null}
          <p className="thx-small">
            Read {res.sheets.map((s) => `${s.sheet} (${s.rows} row${s.rows === 1 ? "" : "s"})`).join(", ")}.{" "}
            {errors.length ? <b className="rv-bad">{errors.length} problem{errors.length > 1 ? "s" : ""} to fix before importing.</b> : res.imported ? "" : "No problems: ready to import. Nothing has been saved yet."}
          </p>
          <Issues issues={res.issues} />
          {res.studies.length > 0 && (
            <details className="rv-studies-detail" open={!res.imported}>
              <summary className="thx-small">{res.studies.length} studies</summary>
              <ul className="thx-small">
                {res.studies.map((s) => (
                  <li key={s.record}>
                    <b>{s.label}</b> ({s.tool}): overall {s.overall || "not judged"}
                    {s.before && s.before !== s.overall ? ` (was ${s.before})` : ""}
                    {s.outcomes ? ` · ${s.outcomes} outcome-level judgement${s.outcomes > 1 ? "s" : ""}` : ""}
                  </li>
                ))}
              </ul>
            </details>
          )}
          {res.notCovered?.length > 0 && <p className="thx-small">Still without an overall judgement: {res.notCovered.join(", ")}.</p>}
        </>
      )}
    </section>
  );
}
