// Jesse, package 4 (2026-11-24): the Analysis tab, used by Review.jsx.
// Pick an outcome and time window from the harmonised data, choose the model and options, and Jesse runs the
// meta-analysis on the server (lib/review/meta.js): pooled estimate, heterogeneity, prediction interval, subgroups,
// meta-regression, leave-one-out, cumulative, Egger's test. Forest, funnel and bubble plots download as SVG/PNG.
// Saved versions keep the settings and results exactly as they were; methods and results wording is generated from
// what was actually run.
import { useEffect, useMemo, useRef, useState } from "react";
import { reviewApi } from "../lib/reviewApi.js";
import { downloadSvg } from "./ReviewMore.jsx";

// ---------------- scales and wording
const expit = (x) => 1 / (1 + Math.exp(-x));
export function back(scale, x, kind) {
  if (x == null || !Number.isFinite(x)) return null;
  if (scale === "log") return kind === "rate" ? Math.exp(x) * 1000 : Math.exp(x);
  if (scale === "logit") return expit(x);
  if (scale === "fisher") return Math.tanh(x);
  return x;
}
export function fmt(scale, x, kind) {
  const b = back(scale, x, kind);
  if (b == null) return "–";
  if (scale === "logit") return `${(b * 100).toFixed(1)}%`;
  if (kind === "rate") return b >= 100 ? b.toFixed(0) : b.toFixed(2);
  const a = Math.abs(b);
  return a >= 100 ? b.toFixed(1) : a >= 10 ? b.toFixed(2) : b.toFixed(2);
}
const ci = (scale, kind, lo, hi) => `${fmt(scale, lo, kind)} to ${fmt(scale, hi, kind)}`;
export function measureName(o) {
  const m = o.measure;
  if (o.kind === "dichotomous") return { RR: "Risk ratio", OR: "Odds ratio", RD: "Risk difference" }[m] || m;
  if (o.kind === "continuous") return m === "MD" ? `Mean difference${o.unit ? ` (${o.unit})` : ""}` : "Standardised mean difference (Hedges' g)";
  if (o.kind === "proportion") return "Proportion";
  if (o.kind === "correlation") return "Correlation (r)";
  if (o.kind === "rate") return "Incidence rate per 1,000 person-time units";
  if (o.kind === "mean") return `Mean${o.unit ? ` (${o.unit})` : ""}`;
  if (o.kind === "change") return "Standardised mean change";
  return { OR: "Odds ratio", RR: "Risk ratio", HR: "Hazard ratio", IRR: "Incidence rate ratio", MD: "Mean difference", SMD: "Standardised mean difference", RD: "Risk difference" }[m] || m;
}
const comparative = (o) => ["continuous", "dichotomous", "effect", "change"].includes(o.kind);
const nullValue = (o) => (comparative(o) ? 0 : null); // on the analysis scale (log 1 = 0)
const pfmt = (p) => (p == null ? "–" : p < 0.001 ? "< 0.001" : p.toFixed(3));
const pEq = (p) => (p == null ? "p –" : p < 0.001 ? "p < 0.001" : `p = ${p.toFixed(3)}`);
const testsZero = (o) => !["proportion", "rate", "mean"].includes(o.kind); // a test against 0 means nothing for these
const pct = (x) => (x == null || !Number.isFinite(x) ? "–" : `${(x * 100).toFixed(1)}%`);
const METHODS = [
  ["REML", "Random effects, REML (recommended)"],
  ["DL", "Random effects, DerSimonian-Laird"],
  ["PM", "Random effects, Paule-Mandel"],
  ["FE", "Fixed effect (common effect)"],
];

export function Analysis({ mode, p }) {
  const [h, setH] = useState(null);
  const [sel, setSel] = useState("");
  const [settings, setSettings] = useState({ method: "REML", hk: true, subgroup: "", moderator: "", loo: true, cumulative: false, exclude: { highRob: false, fromMedian: false, crosswalked: false, converted: false, studies: [] } });
  const [res, setRes] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [versions, setVersions] = useState([]);
  const [labels, setLabels] = useState({ left: "Favours intervention", right: "Favours control" });
  const loadVersions = () => reviewApi.analyses(mode, p.id).then((d) => setVersions(d.analyses)).catch(() => {});
  useEffect(() => {
    reviewApi
      .harmonise(mode, p.id)
      .then((d) => {
        setH(d);
        const first = d.groups.find((g) => g.poolability.k >= 2) || d.groups[0];
        if (first) setSel(`${first.key}|${first.window}`);
      })
      .catch((e) => setErr(e.message));
    loadVersions();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const [outcome, window] = sel ? [sel.slice(0, sel.indexOf("|")), sel.slice(sel.indexOf("|") + 1)] : ["", ""];
  useEffect(() => {
    if (!outcome) return;
    let live = true;
    setBusy(true);
    setErr("");
    const t = setTimeout(
      () =>
        reviewApi
          .analyse(mode, p.id, { outcome, window, settings })
          .then((r) => live && setRes(r))
          .catch((e) => live && (setErr(e.message), setRes(null)))
          .finally(() => live && setBusy(false)),
      250
    );
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [sel, JSON.stringify(settings)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!h) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  if (!h.groups.length) return <section className="thx-card"><strong>Analysis</strong><p className="thx-small">There is no harmonised data yet. Map outcomes to the dictionary in the Harmonise tab first.</p></section>;
  const up = (x) => setSettings((s) => ({ ...s, ...x }));
  const upEx = (x) => setSettings((s) => ({ ...s, exclude: { ...s.exclude, ...x } }));
  const fields = res?.fields || [];
  return (
    <>
      <section className="thx-card">
        <div className="thx-row">
          <label className="thx-f" style={{ flex: 2, minWidth: 260 }}>
            <span>Outcome and time window</span>
            <select value={sel} onChange={(e) => (setSel(e.target.value), up({ exclude: { ...settings.exclude, studies: [] } }))}>
              {h.groups.map((g) => (
                <option key={g.key + g.window} value={`${g.key}|${g.window}`}>
                  {g.name} · {g.window} · {g.poolability.studies ?? g.poolability.k} stud{(g.poolability.studies ?? g.poolability.k) === 1 ? "y" : "ies"}{g.poolability.studies && g.poolability.k > g.poolability.studies ? ` (${g.poolability.k} comparisons)` : ""} ({g.poolability.level})
                </option>
              ))}
            </select>
          </label>
          <label className="thx-f" style={{ minWidth: 230 }}>
            <span>Model</span>
            <select value={settings.method} onChange={(e) => up({ method: e.target.value })}>
              {METHODS.map(([k, l]) => (
                <option key={k} value={k}>
                  {l}
                </option>
              ))}
            </select>
          </label>
        </div>
        <div className="rv-opts">
          <label className="thx-tick">
            <input type="checkbox" disabled={settings.method === "FE"} checked={settings.hk && settings.method !== "FE"} onChange={(e) => up({ hk: e.target.checked })} /> Hartung-Knapp adjustment
          </label>
          <label className="thx-tick">
            <input type="checkbox" checked={settings.loo} onChange={(e) => up({ loo: e.target.checked })} /> Leave-one-out
          </label>
          <label className="thx-tick">
            <input type="checkbox" checked={settings.cumulative} onChange={(e) => up({ cumulative: e.target.checked })} /> Cumulative (by year)
          </label>
          <label className="thx-f inline" title="Crossover results that didn't report the within-participant correlation use this value (Cochrane Handbook 23.2.7). Run 0.3 and 0.7 as sensitivity analyses.">
            <span>Assumed crossover r&nbsp;</span>
            <select value={settings.assumedR ?? 0.5} onChange={(e) => up({ assumedR: Number(e.target.value) })}>
              <option value={0.3}>0.3</option>
              <option value={0.5}>0.5 (default)</option>
              <option value={0.7}>0.7</option>
            </select>
          </label>
          <label className="thx-tick" title="When a study contributes several comparisons, Jesse uses a three-level model (comparisons within studies). Tick this only when the comparisons involve different participants (independent subgroups), to pool them as separate studies.">
            <input type="checkbox" checked={!!settings.independent} onChange={(e) => up({ independent: e.target.checked })} /> Comparisons within a study are independent subgroups
          </label>
          <label className="thx-f inline">
            <span>Subgroups by&nbsp;</span>
            <select value={settings.subgroup} onChange={(e) => up({ subgroup: e.target.value })}>
              <option value="">none</option>
              <option value="design">study design</option>
              <option value="rob">risk of bias</option>
              <option value="definition">outcome definition</option>
              {fields
                .filter((f) => ["choice", "text", "yesno"].includes(f.type))
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label.toLowerCase()}
                  </option>
                ))}
            </select>
          </label>
          <label className="thx-f inline">
            <span>Meta-regression on&nbsp;</span>
            <select value={settings.moderator} onChange={(e) => up({ moderator: e.target.value })}>
              <option value="">none</option>
              <option value="year">publication year</option>
              {fields
                .filter((f) => f.type === "number")
                .map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label.toLowerCase()}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="rv-opts">
          <span className="thx-small">Sensitivity, leave out:</span>
          <label className="thx-tick">
            <input type="checkbox" checked={settings.exclude.highRob} onChange={(e) => upEx({ highRob: e.target.checked })} /> high risk of bias
          </label>
          <label className="thx-tick">
            <input type="checkbox" checked={settings.exclude.fromMedian} onChange={(e) => upEx({ fromMedian: e.target.checked })} /> means/SDs estimated from medians
          </label>
          <label className="thx-tick">
            <input type="checkbox" checked={settings.exclude.crosswalked} onChange={(e) => upEx({ crosswalked: e.target.checked })} /> crosswalked results
          </label>
          <label className="thx-tick">
            <input type="checkbox" checked={!!settings.exclude.converted} onChange={(e) => upEx({ converted: e.target.checked })} /> ratios converted from another measure
          </label>
        </div>
        {comparative(res?.outcome || {}) && (
          <div className="rv-opts">
            <span className="thx-small">Forest plot labels:</span>
            <input className="ms-paste" style={{ width: 200 }} value={labels.left} onChange={(e) => setLabels({ ...labels, left: e.target.value })} aria-label="Left label" />
            <input className="ms-paste" style={{ width: 200 }} value={labels.right} onChange={(e) => setLabels({ ...labels, right: e.target.value })} aria-label="Right label" />
          </div>
        )}
        {err && <p className="thx-err">{err}</p>}
      </section>
      {busy && !res && <p className="thx-small">Analysing…</p>}
      {res && <Results mode={mode} p={p} res={res} busy={busy} labels={labels} settings={settings} setSettings={setSettings} onSaved={loadVersions} />}
      <Versions mode={mode} p={p} versions={versions} reload={loadVersions} groups={h.groups} use={(v) => (setSel(`${v.outcome}|${v.window}`), setSettings(v.settings))} />
    </>
  );
}

function Results({ mode, p, res, busy, labels, settings, setSettings, onSaved }) {
  const o = res.outcome;
  const sc = o.scale;
  const P = res.pooled;
  const forest = useRef(null);
  const funnel = useRef(null);
  const bubble = useRef(null);
  const [name, setName] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const toggleStudy = (id) => setSettings((s) => ({ ...s, exclude: { ...s.exclude, studies: s.exclude.studies.includes(id) ? s.exclude.studies.filter((x) => x !== id) : [...s.exclude.studies, id] } }));
  const text = resultText(res);
  if (res.error)
    return (
      <section className="thx-card">
        <p className="thx-err">{res.error}</p>
      </section>
    );
  return (
    <>
      <section className={"thx-card" + (busy ? " rv-dim" : "")}>
        <div className="thx-top">
          <strong>
            {o.name} · {o.window}
          </strong>
          <span className={"rv-tag " + { green: "inc", amber: "wait", red: "exc" }[res.poolability.level]}>poolability: {res.poolability.level}</span>
        </div>
        <div className="rv-stats">
          <div className="rv-stat">
            <b>{fmt(sc, P.est, o.kind)}</b>
            <span>
              {measureName(o)} ({res.multilevel ? `${res.multilevel.comparisons} comparisons from ${res.multilevel.studies} studies` : `${P.k} ${res.nesting === "independent" ? "comparisons" : P.k === 1 ? "study" : "studies"}`})
            </span>
          </div>
          <div className="rv-stat">
            <b className="rv-small">{ci(sc, o.kind, P.lo, P.hi)}</b>
            <span>95% CI{P.dist === "t" ? " (Hartung-Knapp)" : ""}</span>
          </div>
          <div className="rv-stat">
            <b className="rv-small">{P.piLo != null ? ci(sc, o.kind, P.piLo, P.piHi) : "–"}</b>
            <span>95% prediction interval</span>
          </div>
          {testsZero(o) && (
            <div className="rv-stat">
              <b>{pfmt(P.p)}</b>
              <span>p ({P.dist === "t" ? `t, ${P.df} df` : "z"})</span>
            </div>
          )}
          <div className="rv-stat">
            <b>{pct(P.I2)}</b>
            <span>{P.multilevel ? `I²; σ² between studies ${P.sigma2[0].toFixed(4)}, within ${P.sigma2[1].toFixed(4)}` : `I²; τ² = ${P.tau2.toFixed(4)}`}</span>
          </div>
          <div className="rv-stat">
            <b className="rv-small">
              Q = {P.Q.toFixed(2)}, df {P.Qdf}
            </b>
            <span>heterogeneity {pEq(P.Qp)}</span>
          </div>
        </div>
        {res.excluded.length > 0 && <p className="thx-small">Left out: {res.excluded.map((x) => `${x.label} (${x.why})`).join("; ")}.</p>}
        {res.unusable.length > 0 && <p className="thx-small">Not analysable: {res.unusable.map((x) => `${x.label} (${x.why})`).join("; ")}.</p>}
        <div className="thx-top">
          <span className="sp-h">Forest plot</span>
          <div className="thx-actions">
            <button className="btn small" onClick={() => downloadSvg(forest.current, `Forest plot - ${o.name}`)}>
              SVG
            </button>
            <button className="btn small" onClick={() => downloadSvg(forest.current, `Forest plot - ${o.name}`, true)}>
              PNG
            </button>
          </div>
        </div>
        <div className="rv-prisma-wrap">
          <Forest res={res} labels={labels} svgRef={forest} />
        </div>
        <div className="rv-studypick">
          <span className="thx-small">Include in this analysis:</span>
          {[...res.studies.map((s) => ({ id: s.study, label: s.label })), ...res.excluded.filter((x) => x.why === "left out by choice").map((x) => ({ id: x.study, label: x.label }))].map((s) => (
            <label key={s.id} className="thx-tick">
              <input type="checkbox" checked={!settings.exclude.studies.includes(s.id)} onChange={() => toggleStudy(s.id)} /> {s.label}
            </label>
          ))}
        </div>
        <p className="sp-para">{text}</p>
        <div className="thx-actions">
          <button className="btn small" onClick={() => navigator.clipboard?.writeText(text)}>
            Copy results text
          </button>
          <a className="btn small" href="/jesse/validation" target="_blank" rel="noreferrer" title="How Jesse's results compare with metafor, run live">
            Validation
          </a>
          <button className="btn small" title="An R script (metafor) with this analysis's data and model, to reproduce or check it in R" onClick={() => reviewApi.currentR(mode, p.id, { outcome: res.outcome.key, window: res.outcome.window, settings }).catch((e) => window.alert(e.message))}>
            R code (metafor)
          </button>
        </div>
        <div className="rv-opts">
          <input className="ms-paste" style={{ width: 240 }} value={name} onChange={(e) => setName(e.target.value)} placeholder="Name, e.g. Main analysis" />
          <input className="ms-paste" style={{ flex: 1, minWidth: 200 }} value={note} onChange={(e) => setNote(e.target.value)} placeholder="Why this version (optional)" />
          <button
            className="btn primary"
            disabled={!name.trim()}
            onClick={async () => {
              setErr("");
              try {
                await reviewApi.saveAnalysis(mode, p.id, { name, note, outcome: o.key, window: o.window, settings });
                setName("");
                setNote("");
                setMsg("Saved as a version.");
                onSaved();
              } catch (e) {
                setErr(e.message);
              }
            }}
          >
            Save this version
          </button>
          {msg && <span className="thx-small">{msg}</span>}
        </div>
        {err && <p className="thx-err">{err}</p>}
        {res.fixed && settings.method !== "FE" && (
          <p className="thx-small">
            For comparison, the fixed-effect estimate is {fmt(sc, res.fixed.est, o.kind)} ({ci(sc, o.kind, res.fixed.lo, res.fixed.hi)}).
          </p>
        )}
        {res.withoutConverted && (
          <div style={{ borderLeft: "3px solid #c99a2e", background: "#fbf6ea", padding: "8px 12px", borderRadius: 6, margin: "8px 0", fontSize: 14 }}>
            <b>Sensitivity analysis without converted ratios.</b>{" "}
            {res.withoutConverted.error ? (
              res.withoutConverted.error
            ) : (
              <>
                {fmt(sc, res.withoutConverted.est, o.kind)} ({ci(sc, o.kind, res.withoutConverted.lo, res.withoutConverted.hi)}) from {res.withoutConverted.studies} studies that reported the {o.measure} directly, against {fmt(sc, res.pooled.est, o.kind)} with all studies.
              </>
            )}
            <div className="thx-small">
              Converted to {o.measure}: {res.withoutConverted.converted.map((c) => `${c.label} (from ${c.from})`).join("; ")}. Each conversion and its method is in the Harmonise log.
            </div>
          </div>
        )}
      </section>

      {res.subgroups && (
        <section className="thx-card">
          <strong>Subgroups by {res.subgroups.by === "rob" ? "risk of bias" : res.subgroups.by === "design" ? "study design" : res.subgroups.by === "definition" ? "outcome definition" : (res.fields.find((f) => f.id === res.subgroups.by)?.label || res.subgroups.by).toLowerCase()}</strong>
          <table className="thx-table">
            <thead>
              <tr>
                <th>Subgroup</th>
                <th>Studies</th>
                <th>{measureName(o)} (95% CI)</th>
                <th>I²</th>
              </tr>
            </thead>
            <tbody>
              {res.subgroups.groups.map((g) => (
                <tr key={g.label}>
                  <td>{g.label}</td>
                  <td>{g.k}</td>
                  <td className="mono">
                    {fmt(sc, g.est, o.kind)} ({ci(sc, o.kind, g.lo, g.hi)})
                  </td>
                  <td>{g.k > 1 ? pct(g.I2) : "–"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {res.subgroups.test && (
            <p className="thx-small">
              Test for subgroup differences: Q = {res.subgroups.test.Q.toFixed(2)}, df = {res.subgroups.test.df}, {pEq(res.subgroups.test.p)}. Subgroup analyses are observational; interpret differences with caution, especially with few studies per subgroup.
            </p>
          )}
        </section>
      )}

      {res.metareg && (
        <section className="thx-card">
          <div className="thx-top">
            <strong>Meta-regression on {res.metareg.moderator === "year" ? "publication year" : (res.fields.find((f) => f.id === res.metareg.moderator)?.label || res.metareg.moderator).toLowerCase()}</strong>
            {!res.metareg.error && (
              <div className="thx-actions">
                <button className="btn small" onClick={() => downloadSvg(bubble.current, `Bubble plot - ${o.name}`)}>
                  SVG
                </button>
                <button className="btn small" onClick={() => downloadSvg(bubble.current, `Bubble plot - ${o.name}`, true)}>
                  PNG
                </button>
              </div>
            )}
          </div>
          {res.metareg.error ? (
            <p className="thx-small">{res.metareg.error}</p>
          ) : (
            <>
              <p className="thx-small">
                Slope {res.metareg.coef[1].est.toFixed(4)} per unit (95% CI {res.metareg.coef[1].lo.toFixed(4)} to {res.metareg.coef[1].hi.toFixed(4)}; {pEq(res.metareg.coef[1].p)}), on the {sc === "identity" ? "" : sc === "log" ? "log " : sc + " "}scale of the {measureName(o).toLowerCase()}. Residual τ² = {res.metareg.tau2.toFixed(4)}
                {res.metareg.R2 != null ? `; heterogeneity explained R² = ${(res.metareg.R2 * 100).toFixed(1)}%` : ""}. {res.metareg.used} studies used{res.metareg.missing.length ? `; no value for ${res.metareg.missing.join(", ")}` : ""}.
                {res.metareg.used < 10 ? " With fewer than 10 studies, meta-regression is unreliable (Cochrane Handbook 10.11.4)." : ""}
              </p>
              <div className="rv-prisma-wrap">
                <Bubble mr={res.metareg} o={o} svgRef={bubble} />
              </div>
            </>
          )}
        </section>
      )}

      {res.egger && (
        <section className="thx-card">
          <div className="thx-top">
            <strong>Funnel plot and small-study effects</strong>
            <div className="thx-actions">
              <button className="btn small" onClick={() => downloadSvg(funnel.current, `Funnel plot - ${o.name}`)}>
                SVG
              </button>
              <button className="btn small" onClick={() => downloadSvg(funnel.current, `Funnel plot - ${o.name}`, true)}>
                PNG
              </button>
            </div>
          </div>
          <div className="rv-prisma-wrap" style={{ maxWidth: 560 }}>
            <Funnel res={res} svgRef={funnel} />
          </div>
          <p className="thx-small">
            Egger's test: intercept {res.egger.intercept.toFixed(2)} (SE {res.egger.se.toFixed(2)}), {pEq(res.egger.p)}. {res.egger.caution || ""} Asymmetry can come from publication bias, but also from true heterogeneity, poor methodological quality or chance.
          </p>
        </section>
      )}

      {(res.loo || res.cumulative) && (
        <section className="thx-card">
          {res.loo && (
            <>
              <strong>Leave-one-out</strong>
              <table className="thx-table">
                <thead>
                  <tr>
                    <th>Leaving out</th>
                    <th>{measureName(o)} (95% CI)</th>
                    <th>I²</th>
                  </tr>
                </thead>
                <tbody>
                  {res.loo.map((r) => (
                    <tr key={r.omitted}>
                      <td>{r.omitted}</td>
                      <td className="mono">
                        {fmt(sc, r.est, o.kind)} ({ci(sc, o.kind, r.lo, r.hi)})
                      </td>
                      <td>{pct(r.I2)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
          {res.cumulative && (
            <>
              <strong>Cumulative meta-analysis (by year)</strong>
              <table className="thx-table">
                <thead>
                  <tr>
                    <th>Adding</th>
                    <th>Studies</th>
                    <th>{measureName(o)} (95% CI)</th>
                  </tr>
                </thead>
                <tbody>
                  {res.cumulative.map((r, i) => (
                    <tr key={i}>
                      <td>{r.added}</td>
                      <td>{r.k}</td>
                      <td className="mono">
                        {fmt(sc, r.est, o.kind)} ({ci(sc, o.kind, r.lo, r.hi)})
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </>
          )}
        </section>
      )}
      <MethodsText res={res} />
    </>
  );
}

// ---------------- plots
function ticks(o, lo, hi) {
  const sc = o.scale;
  let cand;
  if (sc === "log" && o.kind !== "rate") cand = [0.01, 0.02, 0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20, 50, 100].map((x) => [Math.log(x), String(x)]);
  else if (sc === "logit") cand = [0.01, 0.02, 0.05, 0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 0.95, 0.98, 0.99].map((x) => [Math.log(x / (1 - x)), `${Math.round(x * 100)}%`]);
  else if (sc === "fisher") cand = [-0.9, -0.8, -0.6, -0.4, -0.2, 0, 0.2, 0.4, 0.6, 0.8, 0.9].map((x) => [Math.atanh(x), String(x)]);
  else if (sc === "log") cand = [0.01, 0.1, 0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].map((x) => [Math.log(x / 1000), String(x)]);
  else {
    const span = hi - lo || 1;
    const raw = span / 5;
    const mag = 10 ** Math.floor(Math.log10(raw));
    const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => span / s <= 6) || raw;
    cand = [];
    for (let x = Math.ceil(lo / step) * step; x <= hi + 1e-9; x += step) cand.push([x, String(Math.round(x * 1000) / 1000)]);
    return cand;
  }
  let inside = cand.filter(([x]) => x >= lo - 1e-9 && x <= hi + 1e-9);
  if (inside.length < 2) inside = cand.filter(([x]) => x >= lo - 1 && x <= hi + 1).slice(0, 7);
  // keep labels at least 7% of the axis apart
  const out = [];
  for (const t of inside) if (!out.length || (t[0] - out[out.length - 1][0]) / (hi - lo || 1) >= 0.07) out.push(t);
  return out;
}
function Forest({ res, labels, svgRef }) {
  const o = res.outcome;
  const sc = o.scale;
  const P = res.pooled;
  // rows: study rows, grouped by subgroup when there are subgroups
  const rows = [];
  const byId = new Map(res.studies.map((s) => [s.study, s]));
  if (res.subgroups) {
    for (const g of res.subgroups.groups) {
      rows.push({ type: "head", label: g.label });
      for (const id of g.studies) rows.push({ type: "study", ...byId.get(id) });
      rows.push({ type: "sub", label: `Subtotal (${g.k} stud${g.k === 1 ? "y" : "ies"}${g.k > 1 ? `; I² = ${pct(g.I2)}` : ""})`, est: g.est, lo: g.lo, hi: g.hi });
    }
  } else for (const s of res.studies) rows.push({ type: "study", ...s });
  const pts = [...res.studies.flatMap((s) => [s.es - 1.96 * s.se, s.es + 1.96 * s.se]), P.lo, P.hi, ...(P.piLo != null ? [P.piLo, P.piHi] : [])];
  let lo = Math.min(...pts);
  let hi = Math.max(...pts);
  const nv = nullValue(o);
  if (nv != null) {
    lo = Math.min(lo, nv);
    hi = Math.max(hi, nv);
  }
  const pad = (hi - lo) * 0.06 || 0.5;
  lo -= pad;
  hi += pad;
  const W = 940;
  const left = 250;
  const plotW = 330;
  const colW = 70;
  const estX = left + plotW + 20;
  const rh = 22;
  const top = 40;
  const H = top + (rows.length + 4) * rh + 70;
  const X = (x) => left + ((Math.max(lo, Math.min(hi, x)) - lo) / (hi - lo)) * plotW;
  const maxW = Math.max(...res.studies.map((s) => s.weight || 0), 1);
  const tk = ticks(o, lo, hi);
  const diamond = (y, est, l, h, fill) => <polygon points={`${X(l)},${y} ${X(est)},${y - 7} ${X(h)},${y} ${X(est)},${y + 7}`} fill={fill} stroke="#222" />;
  const yEnd = top + rows.length * rh;
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} fontFamily="Arial, Helvetica, sans-serif" fontSize="12" style={{ minWidth: 820 }}>
      <rect width={W} height={H} fill="#fff" />
      <text x="10" y={top - 16} fontWeight="bold">
        Study
      </text>
      <text x={estX} y={top - 16} fontWeight="bold">
        {measureName(o)} (95% CI)
      </text>
      <text x={estX + 270} y={top - 16} fontWeight="bold" textAnchor="end">
        Weight
      </text>
      {rows.map((r, i) => {
        const y = top + i * rh + rh / 2;
        if (r.type === "head")
          return (
            <text key={i} x="10" y={y + 4} fontWeight="bold" fontStyle="italic">
              {r.label}
            </text>
          );
        if (r.type === "sub")
          return (
            <g key={i}>
              <text x="20" y={y + 4} fontStyle="italic">
                {r.label}
              </text>
              {diamond(y, r.est, r.lo, r.hi, "#9fb8d6")}
              <text x={estX} y={y + 4} fontStyle="italic">
                {fmt(sc, r.est, o.kind)} ({ci(sc, o.kind, r.lo, r.hi)})
              </text>
            </g>
          );
        const l = r.es - 1.96 * r.se;
        const h = r.es + 1.96 * r.se;
        const s = 4 + 7 * Math.sqrt((r.weight || 0) / maxW);
        return (
          <g key={i}>
            <text x={res.subgroups ? 20 : 10} y={y + 4}>
              {r.label.length > 34 ? r.label.slice(0, 33) + "…" : r.label}
            </text>
            <line x1={X(l)} x2={X(h)} y1={y} y2={y} stroke="#222" />
            {l < lo && <text x={left - 2} y={y + 4} fontSize="10">‹</text>}
            {h > hi && <text x={left + plotW + 1} y={y + 4} fontSize="10">›</text>}
            <rect x={X(r.es) - s / 2} y={y - s / 2} width={s} height={s} fill="#1f4d3a" />
            <text x={estX} y={y + 4}>
              {fmt(sc, r.es, o.kind)} ({ci(sc, o.kind, l, h)})
            </text>
            <text x={estX + 270} y={y + 4} textAnchor="end">
              {(r.weight || 0).toFixed(1)}%
            </text>
          </g>
        );
      })}
      {/* overall */}
      <line x1="10" x2={W - 10} y1={yEnd + 4} y2={yEnd + 4} stroke="#ccc" />
      <text x="10" y={yEnd + rh} fontWeight="bold">
        {P.method === "FE" ? "Fixed-effect model" : `Random-effects model (${P.method}${P.hk ? ", Hartung-Knapp" : ""})`}
      </text>
      {diamond(yEnd + rh - 4, P.est, P.lo, P.hi, "#1f4d3a")}
      <text x={estX} y={yEnd + rh} fontWeight="bold">
        {fmt(sc, P.est, o.kind)} ({ci(sc, o.kind, P.lo, P.hi)})
      </text>
      <text x={estX + 270} y={yEnd + rh} textAnchor="end" fontWeight="bold">
        100%
      </text>
      {P.piLo != null && (
        <g>
          <text x="10" y={yEnd + 2 * rh}>
            Prediction interval
          </text>
          <rect x={X(P.piLo)} y={yEnd + 2 * rh - 8} width={Math.max(1, X(P.piHi) - X(P.piLo))} height="6" fill="none" stroke="#c8372d" />
          <text x={estX} y={yEnd + 2 * rh}>
            ({ci(sc, o.kind, P.piLo, P.piHi)})
          </text>
        </g>
      )}
      <text x="10" y={yEnd + 3 * rh} fontSize="11" fill="#444">
        Heterogeneity: τ² = {P.tau2.toFixed(4)}; Q = {P.Q.toFixed(2)}, df = {P.Qdf} ({pEq(P.Qp)}); I² = {pct(P.I2)}.{testsZero(o) ? ` Overall effect: ${P.dist} = ${P.stat.toFixed(2)} (${pEq(P.p)}).` : ""}
        {res.subgroups?.test ? ` Subgroup differences: Q = ${res.subgroups.test.Q.toFixed(2)}, df = ${res.subgroups.test.df} (${pEq(res.subgroups.test.p)}).` : ""}
      </text>
      {/* axis */}
      {nv != null && <line x1={X(nv)} x2={X(nv)} y1={top - 6} y2={yEnd + 2 * rh + 4} stroke="#888" />}
      <line x1={left} x2={left + plotW} y1={yEnd + 3.6 * rh} y2={yEnd + 3.6 * rh} stroke="#222" />
      {tk.map(([x, l]) => (
        <g key={l}>
          <line x1={X(x)} x2={X(x)} y1={yEnd + 3.6 * rh} y2={yEnd + 3.6 * rh + 4} stroke="#222" />
          <text x={X(x)} y={yEnd + 3.6 * rh + 16} textAnchor="middle" fontSize="11">
            {l}
          </text>
        </g>
      ))}
      {nv != null && (
        <>
          <text x={X(nv) - 6} y={yEnd + 3.6 * rh + 32} textAnchor="end" fontSize="11">
            {labels.left}
          </text>
          <text x={X(nv) + 6} y={yEnd + 3.6 * rh + 32} fontSize="11">
            {labels.right}
          </text>
        </>
      )}
      <text x={W - 10} y={H - 6} textAnchor="end" fontSize="10" fill="#888">
        Drawn by Jesse (Varsitor)
      </text>
    </svg>
  );
}
function Funnel({ res, svgRef }) {
  const o = res.outcome;
  const P = res.pooled;
  const W = 520;
  const H = 380;
  const l = 60;
  const r = 20;
  const t = 20;
  const b = 50;
  const maxSe = Math.max(...res.studies.map((s) => s.se)) * 1.1;
  const span = 1.96 * maxSe;
  const lo = Math.min(P.est - span, ...res.studies.map((s) => s.es));
  const hi = Math.max(P.est + span, ...res.studies.map((s) => s.es));
  const X = (x) => l + ((x - lo) / (hi - lo)) * (W - l - r);
  const Y = (se) => t + (se / maxSe) * (H - t - b);
  const tk = ticks(o, lo, hi);
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} fontFamily="Arial, Helvetica, sans-serif" fontSize="11" style={{ width: "100%" }}>
      <rect width={W} height={H} fill="#fff" />
      <polygon points={`${X(P.est)},${Y(0)} ${X(P.est - span)},${Y(maxSe)} ${X(P.est + span)},${Y(maxSe)}`} fill="#f3f6f4" stroke="#999" strokeDasharray="4 3" />
      <line x1={X(P.est)} x2={X(P.est)} y1={Y(0)} y2={Y(maxSe)} stroke="#1f4d3a" />
      {res.studies.map((s) => (
        <circle key={s.study} cx={X(s.es)} cy={Y(s.se)} r="4.5" fill="#1f4d3a" fillOpacity="0.75">
          <title>{s.label}</title>
        </circle>
      ))}
      <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="#222" />
      <line x1={l} x2={l} y1={t} y2={H - b} stroke="#222" />
      {tk.map(([x, lab]) => (
        <text key={lab} x={X(x)} y={H - b + 16} textAnchor="middle">
          {lab}
        </text>
      ))}
      {[0, maxSe / 2, maxSe].map((s) => (
        <text key={s} x={l - 6} y={Y(s) + 4} textAnchor="end">
          {s.toFixed(2)}
        </text>
      ))}
      <text x={(l + W - r) / 2} y={H - 10} textAnchor="middle">
        {measureName(o)}
      </text>
      <text x="14" y={(t + H - b) / 2} transform={`rotate(-90 14 ${(t + H - b) / 2})`} textAnchor="middle">
        Standard error
      </text>
    </svg>
  );
}
function Bubble({ mr, o, svgRef }) {
  const W = 560;
  const H = 360;
  const l = 60;
  const r = 20;
  const t = 20;
  const b = 50;
  const xs = mr.points.map((p0) => p0.x);
  const ys = mr.points.map((p0) => p0.y);
  const x0 = Math.min(...xs);
  const x1 = Math.max(...xs);
  const padx = (x1 - x0) * 0.08 || 1;
  const y0 = Math.min(...ys);
  const y1 = Math.max(...ys);
  const pady = (y1 - y0) * 0.15 || 0.5;
  const X = (x) => l + ((x - (x0 - padx)) / (x1 - x0 + 2 * padx)) * (W - l - r);
  const Y = (y) => H - b - ((y - (y0 - pady)) / (y1 - y0 + 2 * pady)) * (H - t - b);
  const maxw = Math.max(...mr.points.map((p0) => 1 / p0.v));
  const [b0, b1] = mr.coef.map((c) => c.est);
  const tk = ticks(o, y0 - pady, y1 + pady);
  return (
    <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} fontFamily="Arial, Helvetica, sans-serif" fontSize="11" style={{ width: "100%", maxWidth: 620 }}>
      <rect width={W} height={H} fill="#fff" />
      {mr.points.map((p0, i) => (
        <circle key={i} cx={X(p0.x)} cy={Y(p0.y)} r={4 + 14 * Math.sqrt(1 / p0.v / maxw)} fill="#1f4d3a" fillOpacity="0.35" stroke="#1f4d3a" />
      ))}
      <line x1={X(x0 - padx)} x2={X(x1 + padx)} y1={Y(b0 + b1 * (x0 - padx))} y2={Y(b0 + b1 * (x1 + padx))} stroke="#c8372d" strokeWidth="1.5" />
      <line x1={l} x2={W - r} y1={H - b} y2={H - b} stroke="#222" />
      <line x1={l} x2={l} y1={t} y2={H - b} stroke="#222" />
      {[x0, (x0 + x1) / 2, x1].map((x) => (
        <text key={x} x={X(x)} y={H - b + 16} textAnchor="middle">
          {Math.round(x * 100) / 100}
        </text>
      ))}
      {tk.map(([y, lab]) => (
        <text key={lab} x={l - 6} y={Y(y) + 4} textAnchor="end">
          {lab}
        </text>
      ))}
      <text x={(l + W - r) / 2} y={H - 10} textAnchor="middle">
        {mr.moderator === "year" ? "Publication year" : mr.moderator}
      </text>
    </svg>
  );
}

// ---------------- saved versions
function Versions({ mode, p, versions, reload, groups, use }) {
  if (!versions.length) return null;
  const nameOf = (v) => groups.find((g) => g.key === v.outcome)?.name || v.outcome;
  return (
    <section className="thx-card">
      <strong>Saved analysis versions</strong>
      <div className="sp-tablewrap">
        <table className="thx-table">
          <thead>
            <tr>
              <th>#</th>
              <th>Version</th>
              <th>Outcome</th>
              <th>Model</th>
              <th>Studies</th>
              <th>Estimate (95% CI)</th>
              <th>I²</th>
              <th>Saved</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {versions.map((v) => {
              const r = v.result;
              const o = r.outcome;
              return (
                <tr key={v.id}>
                  <td>v{v.number}</td>
                  <td>
                    <b>{v.name}</b>
                    {v.note && <div className="thx-small">{v.note}</div>}
                  </td>
                  <td>
                    {nameOf(v)} · {v.window}
                  </td>
                  <td>
                    {r.pooled.method}
                    {r.pooled.hk ? " + HK" : ""}
                  </td>
                  <td>{r.pooled.k}</td>
                  <td className="mono">
                    {fmt(o.scale, r.pooled.est, o.kind)} ({ci(o.scale, o.kind, r.pooled.lo, r.pooled.hi)})
                  </td>
                  <td>{pct(r.pooled.I2)}</td>
                  <td className="thx-small">
                    {new Date(v.createdAt).toLocaleDateString("en-GB")} · {v.createdBy}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    <button className="btn small" onClick={() => use(v)}>
                      Open
                    </button>
                    <button className="btn small" title="R script (metafor) reproducing this version" onClick={() => reviewApi.analysisR(mode, p.id, v.id).catch((e) => window.alert(e.message))}>
                      R
                    </button>
                    <button className="btn small danger-text" onClick={async () => window.confirm(`Delete version v${v.number} (${v.name})?`) && (await reviewApi.deleteAnalysis(mode, p.id, v.id).catch((e) => window.alert(e.message)), reload())}>
                      Delete
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <p className="thx-small">Each version keeps its settings and results as they were when saved, even if the data change later. "Open" re-runs it on today's data.</p>
    </section>
  );
}

// ---------------- wording
function resultText(res) {
  const o = res.outcome;
  const P = res.pooled;
  const sc = o.scale;
  const what = measureName(o).replace(/ \(.*\)$/, "");
  let t = `${o.name} (${o.window.toLowerCase()}): ${P.k} stud${P.k === 1 ? "y" : "ies"}`;
  const n = res.studies.reduce((a, s) => a + (s.n || 0), 0);
  if (n) t += ` (${n.toLocaleString("en-GB")} participants)`;
  t += `; pooled ${what.toLowerCase()} ${fmt(sc, P.est, o.kind)}${o.kind === "continuous" && o.measure === "MD" && o.unit ? " " + o.unit : ""} (95% CI ${ci(sc, o.kind, P.lo, P.hi)}${testsZero(o) ? `; ${pEq(P.p)}` : ""})`;
  if (P.k > 1) t += `, with ${P.I2 < 0.3 ? "low" : P.I2 < 0.6 ? "moderate" : P.I2 < 0.75 ? "substantial" : "considerable"} heterogeneity (I² = ${pct(P.I2)}, τ² = ${P.tau2.toFixed(3)})`;
  if (P.piLo != null) t += `. The 95% prediction interval was ${ci(sc, o.kind, P.piLo, P.piHi)}`;
  t += ".";
  if (res.excluded.length) t += ` This analysis left out ${res.excluded.map((x) => `${x.label} (${x.why})`).join("; ")}.`;
  if (res.subgroups?.test) t += ` Subgroup differences by ${res.subgroups.by === "rob" ? "risk of bias" : res.subgroups.by}: ${pEq(res.subgroups.test.p)}.`;
  if (res.loo) {
    const sorted = [...res.loo].sort((a, b) => a.est - b.est);
    t += ` In leave-one-out analyses the pooled estimate ranged from ${fmt(sc, sorted[0].est, o.kind)} to ${fmt(sc, sorted[sorted.length - 1].est, o.kind)}.`;
  }
  if (res.egger && res.studies.length >= 10) t += ` Egger's test ${res.egger.p < 0.1 ? "suggested" : "did not suggest"} funnel-plot asymmetry (${pEq(res.egger.p)}).`;
  return t;
}
function MethodsText({ res }) {
  const [copied, setCopied] = useState(false);
  const s = res.settings;
  const P = res.pooled;
  const parts = [];
  const est = { REML: "restricted maximum likelihood (REML)", DL: "the DerSimonian-Laird method", PM: "the Paule-Mandel method" }[s.method];
  if (s.method === "FE") parts.push("Studies were pooled with a fixed-effect (common-effect) inverse-variance model.");
  else parts.push(`Studies were pooled with a random-effects inverse-variance model, estimating the between-study variance (τ²) by ${est}${s.hk ? ", with the Hartung-Knapp adjustment to the confidence interval (modified so that it is never narrower than the standard random-effects interval)" : ""}.`);
  const o = res.outcome;
  const scaleText = { logit: "Proportions were logit-transformed before pooling and back-transformed for presentation.", fisher: "Correlations were transformed to Fisher's z before pooling and back-transformed for presentation.", log: o.kind === "rate" ? "Incidence rates were log-transformed before pooling." : "Ratio measures were pooled on the log scale." }[o.scale];
  if (scaleText) parts.push(scaleText);
  if (res.multilevel) parts.push(`Because some studies contributed more than one comparison (${res.multilevel.comparisons} comparisons from ${res.multilevel.studies} studies), a three-level random-effects model with comparisons nested within studies was fitted by REML to avoid a unit-of-analysis error (Cheung 2014), with I² partitioned by level.`);
  else if (res.nesting === "independent") parts.push("Comparisons from independent subgroups of the same study (different participants) were pooled as separate units.");
  if ((res.studies || []).some((x) => x.paired)) parts.push(`For crossover studies, paired (within-participant) effects were calculated; where the within-participant correlation was not reported, r = ${s.assumedR ?? 0.5} was imputed (Cochrane Handbook 23.2.7)${(s.assumedR ?? 0.5) !== 0.5 ? " in this sensitivity analysis (0.5 in the main analysis)" : ", with 0.3 and 0.7 in sensitivity analyses"}.`);
  parts.push("Heterogeneity was assessed with Cochran's Q, I² and τ²" + (s.method !== "FE" ? ", and 95% prediction intervals were calculated (Higgins et al. 2009)." : "."));
  if (s.subgroup) parts.push(`Subgroup analyses were performed by ${s.subgroup === "rob" ? "risk of bias" : s.subgroup === "design" ? "study design" : s.subgroup}, testing for subgroup differences with a Q test.`);
  if (s.moderator) parts.push(`Mixed-effects meta-regression (REML) was used to explore ${s.moderator === "year" ? "publication year" : s.moderator} as a source of heterogeneity.`);
  if (s.loo) parts.push("Robustness was examined in leave-one-out sensitivity analyses.");
  const ex = s.exclude;
  const sens = [ex.highRob && "studies at high risk of bias", ex.fromMedian && "studies whose means and SDs were estimated from medians", ex.crosswalked && "results adjusted by crosswalk", ex.converted && "results converted from another ratio measure"].filter(Boolean);
  if (sens.length) parts.push(`A sensitivity analysis excluded ${sens.join(", ")}.`);
  if (res.withoutConverted && !ex.converted) parts.push(`Because some studies reported a different ratio measure that was converted to the ${o.measure}, a sensitivity analysis restricted to studies reporting the ${o.measure} directly was performed.`);
  if (res.egger) parts.push(`Small-study effects were assessed with funnel plots${P.k >= 10 ? " and Egger's regression test" : " (Egger's test was not interpreted, as fewer than 10 studies were available)"}.`);
  parts.push(`Analyses were conducted in Jesse ${res.jesseVersion || ""} (Varsitor)`.replace("  ", " ") + `, whose results agree with the metafor package for R (Viechtbauer 2010; validation at ${window.location.origin}/jesse/validation); an R script reproducing each analysis with metafor is provided [in the supplementary material].`);
  const text = parts.join(" ");
  return (
    <section className="thx-card">
      <strong>How to write the methods (PRISMA 2020 items 13d-13f)</strong>
      <p className="sp-para">{text}</p>
      <div className="thx-actions">
        <button className="btn small" onClick={() => (navigator.clipboard?.writeText(text), setCopied(true), setTimeout(() => setCopied(false), 1500))}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
    </section>
  );
}
