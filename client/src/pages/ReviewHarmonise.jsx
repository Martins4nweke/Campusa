// Jesse, package 3 (2026-11-24): the Harmonise tab, used by Review.jsx.
//  1. Studies and reports: link several reports of one study (suggested from trial registration numbers and titles)
//  2. Outcome dictionary (GBD-style): each outcome's name and synonyms, type, reference unit, reference definition and
//     alternative definitions, with crosswalks (from studies reporting both, or entered from the literature)
//  3. Time windows
//  4. Harmonised data per outcome and window: poolability (green/amber/red), the recommended analysis, each study's
//     effect with the conversions applied; downloads; methods wording (PRISMA 2020 item 13b)
// The server does all the calculations (lib/review/harmonise.js); this page shows them and edits the dictionary.
import { useEffect, useState } from "react";
import { Readiness } from "./ReviewBulk.jsx";
import { reviewApi } from "../lib/reviewApi.js";

const f3 = (x) => (typeof x === "number" && Number.isFinite(x) ? (Math.abs(x) >= 100 ? x.toFixed(1) : Math.abs(x) >= 10 ? x.toFixed(2) : x.toFixed(3)) : "–");
const pct = (x) => (typeof x === "number" ? `${(x * 100).toFixed(1)}%` : "–");
const expit = (x) => 1 / (1 + Math.exp(-x));
const LIGHT = { green: ["inc", "Meta-analysis recommended"], amber: ["wait", "Meta-analysis possible, with caution"], red: ["exc", "Meta-analysis not recommended"] };
const KINDS = [
  ["continuous", "Continuous (two groups)"],
  ["dichotomous", "Events (two groups)"],
  ["proportion", "Proportion (one group, e.g. prevalence)"],
  ["effect", "Reported effect (OR, RR, HR…)"],
  ["correlation", "Correlation"],
  ["rate", "Incidence rate"],
  ["mean", "Mean (one group)"],
  ["change", "Before-after change (one group)"],
];
const slug = (s) => String(s || "").toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "").slice(0, 28) || "o";

// How one study's harmonised result is shown: effect with 95% CI on the natural scale.
function show(g, x) {
  if (x.error || typeof x.es !== "number") return "–";
  const lo = x.es - 1.96 * x.se;
  const hi = x.es + 1.96 * x.se;
  if (g.kind === "proportion") return `${pct(expit(x.es))} (${pct(expit(lo))} to ${pct(expit(hi))})`;
  if (g.kind === "correlation") return `${f3(Math.tanh(x.es))} (${f3(Math.tanh(lo))} to ${f3(Math.tanh(hi))})`;
  if (g.kind === "rate") return `${f3(Math.exp(x.es) * 1000)} (${f3(Math.exp(lo) * 1000)} to ${f3(Math.exp(hi) * 1000)}) per 1,000`;
  const ratio = (g.kind === "dichotomous" && g.measure !== "RD") || ["OR", "RR", "HR", "IRR"].includes(x.esType);
  if (ratio) return `${f3(Math.exp(x.es))} (${f3(Math.exp(lo))} to ${f3(Math.exp(hi))})`;
  return `${f3(x.es)} (${f3(lo)} to ${f3(hi)})`;
}

export function Harmonise({ mode, p, setP, go }) {
  const [d, setD] = useState(null);
  const [links, setLinks] = useState(null);
  const [err, setErr] = useState("");
  const [dict, setDict] = useState(null);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");
  const lead = p.role === "lead";
  const load = async () => {
    setErr("");
    try {
      const [h, l] = await Promise.all([reviewApi.harmonise(mode, p.id), reviewApi.links(mode, p.id)]);
      setD(h);
      setLinks(l);
      if (!dirty) setDict(JSON.parse(JSON.stringify(h.dict)));
    } catch (e) {
      setErr(e.message);
    }
  };
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d || !dict) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;

  const upDict = (fn) => {
    setDict((x) => {
      const y = JSON.parse(JSON.stringify(x));
      fn(y);
      return y;
    });
    setDirty(true);
    setMsg("");
  };
  const saveDict = async () => {
    setErr("");
    setBusy("save");
    try {
      const np = await reviewApi.save(mode, p.id, { settings: { harmonise: dict } });
      setP(np);
      setDict(JSON.parse(JSON.stringify(np.settings.harmonise)));
      setDirty(false);
      setMsg("Saved. The harmonised data below has been recalculated.");
      const h = await reviewApi.harmonise(mode, p.id);
      setD(h);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
    }
  };
  const addOutcome = (name, kind = "continuous") =>
    upDict((y) => {
      let key = slug(name);
      while (y.outcomes.some((o) => o.key === key)) key += "_";
      y.outcomes.push({ key, name, synonyms: [], kind, unitGroup: "", unit: "", effect: "", definitions: [], crosswalks: {} });
    });
  const inDict = (name) => dict.outcomes.some((o) => [o.name, ...(o.synonyms || [])].some((x) => x.trim().toLowerCase() === name.trim().toLowerCase()));
  const loose = d.names.filter((n) => !inDict(n.name));

  return (
    <>
      <Readiness mode={mode} p={p} stamp={d} go={go} />
      <StudyLinks mode={mode} p={p} links={links} lead={lead} reload={load} />

      <section className="thx-card">
        <div className="thx-top">
          <strong>Outcome dictionary</strong>
          {lead && dirty && (
            <button className="btn primary" disabled={!!busy} onClick={saveDict}>
              {busy ? "Saving…" : "Save dictionary"}
            </button>
          )}
        </div>
        <p className="thx-small">
          Like the Global Burden of Disease study, Jesse brings every result to one reference before pooling: one name per outcome (with the names studies used), a reference unit, and a <b>reference definition</b>. Results that use another definition are adjusted to the reference with a <b>crosswalk</b>, estimated from studies that report both definitions or taken from the literature, and its uncertainty is added.
        </p>
        {loose.length > 0 && (
          <div className="rv-names">
            <span className="thx-small">Outcome names used in extraction and not in the dictionary yet:</span>
            {loose.map((n) => (
              <span key={n.name} className="rv-name">
                <b>{n.name}</b> <em>{n.studies} stud{n.studies === 1 ? "y" : "ies"}</em>
                {lead && (
                  <>
                    <button className="btn small" onClick={() => addOutcome(n.name, n.measures[0] || "continuous")}>
                      New outcome
                    </button>
                    {dict.outcomes.length > 0 && (
                      <select
                        value=""
                        onChange={(e) =>
                          e.target.value &&
                          upDict((y) => {
                            const o = y.outcomes.find((x) => x.key === e.target.value);
                            o.synonyms = [...(o.synonyms || []), n.name];
                          })
                        }
                        aria-label={`Same outcome as`}
                      >
                        <option value="">Same as…</option>
                        {dict.outcomes.map((o) => (
                          <option key={o.key} value={o.key}>
                            {o.name}
                          </option>
                        ))}
                      </select>
                    )}
                  </>
                )}
              </span>
            ))}
          </div>
        )}
        {!dict.outcomes.length && <p className="thx-small">No outcomes yet. {lead ? "Add them from the names above, or with the button below." : "A review lead sets them up."}</p>}
        {dict.outcomes.map((o, i) => (
          <OutcomeCard key={o.key} o={o} i={i} lead={lead} upDict={upDict} unitGroups={d.unitGroups} groups={d.groups.filter((g) => g.key === o.key)} />
        ))}
        {lead && (
          <div className="thx-actions">
            <button className="btn small" onClick={() => addOutcome("New outcome")}>
              Add outcome
            </button>
            {dirty && (
              <button className="btn primary" disabled={!!busy} onClick={saveDict}>
                Save dictionary
              </button>
            )}
            {msg && <span className="thx-small">{msg}</span>}
          </div>
        )}
      </section>

      <section className="thx-card">
        <strong>Time windows</strong>
        <p className="thx-small">Results are grouped into these windows so that short- and long-term effects aren't pooled together. When a study reports several results in one window, the latest time point is used. Prevalence results are not split by time.</p>
        <table className="thx-table">
          <thead>
            <tr>
              <th>Window</th>
              <th>Up to (weeks; blank = no limit)</th>
              <th />
            </tr>
          </thead>
          <tbody>
            {dict.windows.map((w, i) => (
              <tr key={i}>
                <td>
                  <input disabled={!lead} value={w.label} onChange={(e) => upDict((y) => (y.windows[i].label = e.target.value))} />
                </td>
                <td>
                  <input disabled={!lead} style={{ width: 90 }} inputMode="decimal" value={w.upToWeeks ?? ""} onChange={(e) => upDict((y) => (y.windows[i].upToWeeks = e.target.value === "" ? null : e.target.value))} />
                </td>
                <td>
                  {lead && (
                    <button className="btn small danger-text" onClick={() => upDict((y) => y.windows.splice(i, 1))} aria-label="Remove window">
                      ×
                    </button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        {lead && (
          <div className="thx-actions">
            <button className="btn small" onClick={() => upDict((y) => y.windows.push({ label: "New window", upToWeeks: null }))}>
              Add window
            </button>
            <button className="btn small" onClick={() => upDict((y) => (y.windows = JSON.parse(JSON.stringify(d.defaultWindows))))}>
              Reset to default
            </button>
            {dirty && (
              <button className="btn primary" disabled={!!busy} onClick={saveDict}>
                Save
              </button>
            )}
          </div>
        )}
      </section>

      <section className="thx-card">
        <div className="thx-top">
          <strong>Harmonised data and poolability</strong>
          <div className="thx-actions">
            <button className="btn small" onClick={() => reviewApi.exportHarmonised(mode, p.id, "data").catch((e) => setErr(e.message))}>
              Analysis-ready data (CSV)
            </button>
            <button className="btn small" onClick={() => reviewApi.exportHarmonised(mode, p.id, "log").catch((e) => setErr(e.message))}>
              Harmonisation log (CSV)
            </button>
          </div>
        </div>
        <p className="thx-small">
          From {d.studies} stud{d.studies === 1 ? "y" : "ies"} with a {p.settings.extractionMode === "double" ? "final" : "finished"} extraction{d.pending ? ` (${d.pending} included stud${d.pending === 1 ? "y has" : "ies have"} none yet)` : ""}. {dirty ? "Save the dictionary to recalculate." : ""}
        </p>
        {err && <p className="thx-err">{err}</p>}
        {!d.groups.length && <p className="thx-small">Nothing to harmonise yet: map the outcome names to the dictionary above.</p>}
        {d.groups.map((g) => (
          <Group key={g.key + g.window} g={g} />
        ))}
      </section>

      <MethodsText d={d} dict={dict} />
    </>
  );
}

// Reported ratios in different measures (OR, RR, HR, IRR): convert them to one measure, how, and with what baseline risk.
function ConvertBox({ o, i, lead, upDict, groups }) {
  const c = o.convert || { on: false, frequency: "", baselineRisk: null };
  const setC = (k, v) => upDict((y) => (y.outcomes[i].convert = { ...(y.outcomes[i].convert || { on: false, frequency: "", baselineRisk: null }), [k]: v }));
  const mine = groups.filter((g) => g.key === o.key);
  const count = {};
  const seen = new Set();
  for (const g of mine) for (const x of g.rows || []) { const t = x.converted?.from || x.esType; const k = `${x.study}|${x.comparison || ""}|${g.window}`; if (t && (x.used || x.error) && !seen.has(k)) (seen.add(k), (count[t] = (count[t] || 0) + 1)); }
  const types = Object.keys(count);
  const ratios = types.filter((t) => ["OR", "RR", "HR", "IRR"].includes(t));
  const target = ["OR", "RR", "HR", "IRR"].includes(o.effect) ? o.effect : mine[0]?.target;
  const converted = mine.flatMap((g) => (g.rows || []).filter((x) => x.converted)).length;
  const failed = mine.flatMap((g) => (g.rows || []).filter((x) => x.error && /converted/.test(x.error))).length;
  if (ratios.length < 2 && !c.on) return types.length ? <p className="thx-small">Studies report: {types.map((t) => `${t} (${count[t]})`).join(", ")}.</p> : null;
  return (
    <div style={{ border: "1px solid #e6dcc3", background: "#fcf9f1", borderRadius: 8, padding: "8px 12px", margin: "6px 0" }}>
      <div className="thx-small">
        Studies report: <b>{types.map((t) => `${t} (${count[t]})`).join(", ")}</b>. Different ratios can't be pooled as they are.
      </div>
      <label className="thx-tick">
        <input type="checkbox" disabled={!lead} checked={!!c.on} onChange={(e) => setC("on", e.target.checked)} />{" "}
        <span>
          Convert the other ratios to <b>{target || "one measure"}</b> (each conversion is flagged, and a sensitivity analysis without them is run with the analysis)
        </span>
      </label>
      {c.on && (
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "flex-end", marginTop: 6 }}>
          <label className="thx-f" style={{ maxWidth: 300 }}>
            <span>How common is the outcome in the reference (unexposed or control) group?</span>
            <select disabled={!lead} value={c.frequency || ""} onChange={(e) => setC("frequency", e.target.value)}>
              <option value="">Choose… (needed unless every study gives its risk)</option>
              <option value="rare">Rare: under 10% over follow-up (OR ≈ RR ≈ HR)</option>
              <option value="common">Common: 10% or more (VanderWeele's approximation)</option>
            </select>
          </label>
          <label className="thx-f" style={{ maxWidth: 230 }}>
            <span>Typical reference-group risk, % (optional)</span>
            <input disabled={!lead} type="number" min="0.1" max="99" step="0.1" value={c.baselineRisk ?? ""} onChange={(e) => setC("baselineRisk", e.target.value === "" ? null : Number(e.target.value))} placeholder="e.g. 18" />
          </label>
        </div>
      )}
      {c.on && (
        <p className="thx-small">
          For each study Jesse uses, in order: the study's own reference-group risk (the “ref. risk %” box in Extraction, or baseline_risk_percent in the Excel upload), then the typical risk above, then the rare/common choice. With a risk, OR → RR uses Zhang & Yu (1998) and HR → RR assumes proportional hazards; without one, a rare outcome takes the ratios as equal and a common one uses VanderWeele (2020). The point estimate and both CI limits are converted, and the SE comes from the converted CI.
          {converted > 0 && ` ${converted} result${converted === 1 ? " is" : "s are"} converted now.`}
          {failed > 0 && <b style={{ color: "#7d2318" }}> {failed} couldn't be converted (see the rows in red).</b>}
        </p>
      )}
    </div>
  );
}

function OutcomeCard({ o, i, lead, upDict, unitGroups, groups }) {
  const set = (k, v) => upDict((y) => (y.outcomes[i][k] = v));
  const ug = unitGroups[o.unitGroup];
  const paired = groups.flatMap((g) => g.crosswalks || []);
  const [cw, setCw] = useState({});
  return (
    <div className="rv-ocard">
      <div className="rv-orow-top">
        <label className="thx-f" style={{ flex: 2, minWidth: 220 }}>
          <span>Outcome</span>
          <input disabled={!lead} value={o.name} onChange={(e) => set("name", e.target.value)} />
        </label>
        <label className="thx-f">
          <span>Type</span>
          <select disabled={!lead} value={o.kind} onChange={(e) => set("kind", e.target.value)}>
            {KINDS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        {["continuous", "mean", "change"].includes(o.kind) && (
          <>
            <label className="thx-f">
              <span>Measured in</span>
              <select disabled={!lead} value={o.unitGroup} onChange={(e) => upDict((y) => ((y.outcomes[i].unitGroup = e.target.value), (y.outcomes[i].unit = unitGroups[e.target.value]?.base || y.outcomes[i].unit)))}>
                <option value="">Other / a scale score</option>
                {Object.entries(unitGroups).map(([k, g]) => (
                  <option key={k} value={k}>
                    {g.label}
                  </option>
                ))}
              </select>
            </label>
            <label className="thx-f" style={{ maxWidth: 140 }}>
              <span>Reference unit</span>
              {ug ? (
                <select disabled={!lead} value={o.unit} onChange={(e) => set("unit", e.target.value)}>
                  {ug.units.map((u) => (
                    <option key={u}>{u}</option>
                  ))}
                </select>
              ) : (
                <input disabled={!lead} value={o.unit} onChange={(e) => set("unit", e.target.value)} placeholder="points" />
              )}
            </label>
            {o.kind === "continuous" && <label className="thx-f" style={{ maxWidth: 170 }}>
              <span>Effect measure</span>
              <select disabled={!lead} value={o.effect || ""} onChange={(e) => set("effect", e.target.value)}>
                <option value="">Automatic (MD, or SMD if scales differ)</option>
                <option value="MD">Mean difference</option>
                <option value="SMD">Standardised mean difference</option>
              </select>
            </label>}
          </>
        )}
        {o.kind === "dichotomous" && (
          <label className="thx-f" style={{ maxWidth: 170 }}>
            <span>Effect measure</span>
            <select disabled={!lead} value={o.effect || "RR"} onChange={(e) => set("effect", e.target.value)}>
              <option value="RR">Risk ratio</option>
              <option value="OR">Odds ratio</option>
              <option value="RD">Risk difference</option>
            </select>
          </label>
        )}
        {o.kind === "effect" && (
          <label className="thx-f" style={{ maxWidth: 190 }}>
            <span>Effect measure</span>
            <select disabled={!lead} value={o.effect || ""} onChange={(e) => set("effect", e.target.value)}>
              <option value="">As the studies report it</option>
              <option value="RR">Risk ratio (RR)</option>
              <option value="OR">Odds ratio (OR)</option>
              <option value="HR">Hazard ratio (HR)</option>
              <option value="IRR">Incidence rate ratio (IRR)</option>
            </select>
          </label>
        )}
        {lead && (
          <button className="btn small danger-text" onClick={() => window.confirm(`Remove ${o.name} from the dictionary? Extracted data is kept.`) && upDict((y) => y.outcomes.splice(i, 1))}>
            Remove
          </button>
        )}
      </div>
      {o.kind === "effect" && <ConvertBox o={o} i={i} lead={lead} upDict={upDict} groups={groups} />}
      <label className="thx-f">
        <span>Other names studies used (comma-separated)</span>
        <input disabled={!lead} value={(o.synonyms || []).join(", ")} onChange={(e) => set("synonyms", e.target.value.split(",").map((x) => x.trimStart()))} placeholder="SBP, systolic BP" />
      </label>
      {(o.kind === "proportion" || o.definitions?.length > 0) && (
        <div className="rv-defs">
          <div className="sp-h">Definitions</div>
          {(o.definitions || []).map((df, j) => {
            const c = paired.find((x) => x.definition === df.key);
            const manual = o.crosswalks?.[df.key];
            return (
              <div key={df.key} className="rv-def">
                <label className="thx-tick">
                  <input type="radio" disabled={!lead} checked={!!df.reference} onChange={() => upDict((y) => y.outcomes[i].definitions.forEach((x, k) => (x.reference = k === j)))} /> reference
                </label>
                <input disabled={!lead} value={df.label} onChange={(e) => upDict((y) => (y.outcomes[i].definitions[j].label = e.target.value))} placeholder="≥140/90 mmHg or on treatment" style={{ flex: 1, minWidth: 200 }} />
                {!df.reference && (
                  <span className="thx-small">
                    {c?.source === "paired"
                      ? `Crosswalk from ${c.k} stud${c.k === 1 ? "y" : "ies"} reporting both: odds ratio ${f3(c.oddsRatio)} vs reference`
                      : c?.source === "literature" || manual
                        ? `Crosswalk from the literature: odds ratio ${f3(Math.exp((c || manual).delta))}`
                        : "No crosswalk yet (no study reports both definitions)"}
                  </span>
                )}
                {lead && !df.reference && c?.source !== "paired" && (
                  <span className="rv-arm">
                    <input className="rv-num" style={{ width: 64 }} placeholder="OR" value={cw[df.key]?.or ?? ""} onChange={(e) => setCw({ ...cw, [df.key]: { ...cw[df.key], or: e.target.value } })} />
                    <input className="rv-num" style={{ width: 64 }} placeholder="lower" value={cw[df.key]?.lo ?? ""} onChange={(e) => setCw({ ...cw, [df.key]: { ...cw[df.key], lo: e.target.value } })} />
                    <input className="rv-num" style={{ width: 64 }} placeholder="upper" value={cw[df.key]?.hi ?? ""} onChange={(e) => setCw({ ...cw, [df.key]: { ...cw[df.key], hi: e.target.value } })} />
                    <input className="ms-paste" style={{ width: 180 }} placeholder="source (citation)" value={cw[df.key]?.note ?? ""} onChange={(e) => setCw({ ...cw, [df.key]: { ...cw[df.key], note: e.target.value } })} />
                    <button
                      className="btn small"
                      onClick={() => {
                        const v = cw[df.key] || {};
                        const or = Number(v.or);
                        const lo = Number(v.lo);
                        const hi = Number(v.hi);
                        if (!(or > 0 && lo > 0 && hi > lo)) return window.alert("Enter the odds ratio (alternative vs reference definition) and its 95% CI.");
                        upDict((y) => {
                          y.outcomes[i].crosswalks = { ...(y.outcomes[i].crosswalks || {}), [df.key]: { delta: Math.log(or), se: (Math.log(hi) - Math.log(lo)) / 3.919928, note: v.note || "" } };
                        });
                      }}
                    >
                      Use
                    </button>
                  </span>
                )}
                {lead && (
                  <button className="btn small danger-text" onClick={() => upDict((y) => y.outcomes[i].definitions.splice(j, 1))} aria-label="Remove definition">
                    ×
                  </button>
                )}
              </div>
            );
          })}
          {lead && (
            <button
              className="btn small"
              onClick={() =>
                upDict((y) => {
                  const defs = (y.outcomes[i].definitions = y.outcomes[i].definitions || []);
                  defs.push({ key: `d${Date.now().toString(36).slice(-5)}`, label: "", reference: !defs.length });
                })
              }
            >
              Add definition
            </button>
          )}
          <p className="thx-small">For a literature crosswalk, enter the odds ratio of the alternative definition against the reference (e.g. self-reported vs measured hypertension) with its 95% CI, and its source.</p>
        </div>
      )}
      {o.kind !== "proportion" && !(o.definitions?.length > 0) && lead && (
        <button className="linkish" style={{ alignSelf: "flex-start", fontSize: 13 }} onClick={() => upDict((y) => (y.outcomes[i].definitions = [{ key: "ref", label: "Reference definition", reference: true }]))}>
          This outcome has different definitions across studies
        </button>
      )}
    </div>
  );
}

function Group({ g }) {
  const [open, setOpen] = useState(false);
  const [cls, label] = LIGHT[g.poolability.level];
  return (
    <div className={"rv-group " + g.poolability.level}>
      <button className="rv-open" onClick={() => setOpen(!open)}>
        <span>
          <b>{g.name}</b> <span className="thx-small">· {g.window} · {g.measure}{g.unit && g.measure === "MD" ? ` (${g.unit})` : ""}</span>
        </span>
        <span className="rv-tags">
          <span className="rv-tag">{g.poolability.k} stud{g.poolability.k === 1 ? "y" : "ies"}</span>
          <span className={"rv-tag " + cls}>{label}</span>
        </span>
      </button>
      <p className="thx-small" style={{ margin: "4px 0 0" }}>
        <b>Recommended:</b> {g.poolability.recommend}
      </p>
      {g.poolability.reasons.length > 0 && (
        <ul className="rv-reasons">
          {g.poolability.reasons.map((r, i) => (
            <li key={i}>{r}</li>
          ))}
        </ul>
      )}
      {g.poolability.info.length > 0 && <p className="thx-small">{g.poolability.info.join(" ")}</p>}
      {open ? (
        <div className="sp-tablewrap">
          <table className="thx-table rv-htable">
            <thead>
              <tr>
                <th>Study</th>
                <th>Time point</th>
                {g.rows.some((x) => x.definitionLabel) && <th>Definition</th>}
                <th>{g.kind === "proportion" ? "Proportion (95% CI)" : `${g.measure} (95% CI)`}</th>
                <th>What Jesse did</th>
                <th>Notes</th>
              </tr>
            </thead>
            <tbody>
              {g.rows.map((x, i) => (
                <tr key={i} className={x.error ? "bad" : x.used ? "" : "unused"}>
                  <td>{x.label}</td>
                  <td>{x.timepoint || "–"}</td>
                  {g.rows.some((y) => y.definitionLabel) && <td>{x.definitionLabel || "–"}</td>}
                  <td className="mono">{show(g, x)}</td>
                  <td>
                    {(x.steps || []).map((s, j) => (
                      <span key={j} className="rv-tag" title={s.detail}>
                        {s.step}
                      </span>
                    ))}
                  </td>
                  <td className="thx-small">{[x.error, ...(x.flags || [])].filter(Boolean).join("; ")}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <button className="linkish" style={{ fontSize: 13 }} onClick={() => setOpen(true)}>
          Show the {g.rows.length} result{g.rows.length === 1 ? "" : "s"}
        </button>
      )}
    </div>
  );
}

function StudyLinks({ mode, p, links, lead, reload }) {
  const [rid, setRid] = useState("");
  const [to, setTo] = useState("");
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  if (!links) return null;
  const byId = Object.fromEntries(links.records.map((r) => [r.id, r]));
  const linked = links.records.filter((r) => r.studyOf);
  const name = (r) => (r ? `${String(r.authors || "").split(/[;,]/)[0]}${r.year ? " " + r.year : ""}` : "");
  const link = async (a, b) => {
    setErr("");
    setNote("");
    try {
      const r = await reviewApi.link(mode, p.id, a, b);
      if (r.note) setNote(r.note);
      setRid("");
      setTo("");
      await reload();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <section className="thx-card">
      <strong>Studies and reports</strong>
      <p className="thx-small">One study can have several reports (a conference abstract, the main paper, a follow-up). Link them so the study is counted, extracted and analysed once. PRISMA 2020 reports both numbers. {links.records.length} included reports, {links.records.length - linked.length} studies.</p>
      {links.suggestions.length > 0 && (
        <ul className="rv-list">
          {links.suggestions.map((x, i) => (
            <li key={i}>
              <span>
                <b>Possibly the same study:</b> record {x.a} ({name(byId[x.a])}) and record {x.b} ({name(byId[x.b])}): {x.why}.
              </span>
              <span className="thx-small">
                {byId[x.a]?.title} / {byId[x.b]?.title}
              </span>
              {lead && (
                <div className="thx-actions">
                  <button className="btn small" onClick={() => link(x.b, x.a)}>
                    Link {x.b} to {x.a} (main report)
                  </button>
                  <button className="btn small" onClick={() => link(x.a, x.b)}>
                    Link {x.a} to {x.b} (main report)
                  </button>
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
      {linked.length > 0 && (
        <ul className="rv-files">
          {linked.map((r) => (
            <li key={r.id}>
              Record {r.id} ({name(r)}) is a report of record {r.studyOf} ({name(byId[r.studyOf])})
              {lead && (
                <button className="btn small" onClick={() => link(r.id, null)}>
                  Unlink
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {lead && (
        <div className="thx-actions">
          <span className="thx-small">Link record</span>
          <input className="rv-num" style={{ width: 70 }} value={rid} onChange={(e) => setRid(e.target.value.replace(/\D/g, ""))} placeholder="no." />
          <span className="thx-small">as a report of record</span>
          <input className="rv-num" style={{ width: 70 }} value={to} onChange={(e) => setTo(e.target.value.replace(/\D/g, ""))} placeholder="main" />
          <button className="btn small" disabled={!rid || !to} onClick={() => link(Number(rid), Number(to))}>
            Link
          </button>
          <span className="thx-small">(record numbers are shown in Records and Extraction)</span>
        </div>
      )}
      {note && <p className="thx-small" style={{ color: "#7d5a00" }}>{note}</p>}
      {err && <p className="thx-err">{err}</p>}
    </section>
  );
}

// PRISMA 2020 item 13b: how data were prepared for synthesis, from the steps Jesse actually took.
function MethodsText({ d, dict }) {
  const [copied, setCopied] = useState(false);
  const used = new Set(d.log.map((l) => l.step));
  const parts = [];
  if (used.has("Mean from median")) parts.push("Where studies reported medians with interquartile ranges and/or ranges, means and standard deviations were estimated using the methods of Luo et al. (2018) and Wan et al. (2014).");
  if (used.has("SD from SE") || used.has("SD from 95% CI")) parts.push("Standard deviations were obtained from standard errors or 95% confidence intervals as described in the Cochrane Handbook (section 6.5.2), using the t distribution for groups smaller than 60.");
  if (used.has("Unit conversion")) parts.push(`Results were converted to a common unit for each outcome (${dict.outcomes.filter((o) => o.unit && o.kind === "continuous").map((o) => `${o.name.toLowerCase()}: ${o.unit}`).join("; ")}).`);
  if (used.has("Direction reversed")) parts.push("Scales on which lower scores indicate a better outcome were reversed so that all studies were in the same direction, and standardised mean differences were used.");
  if (used.has("Cluster adjustment")) parts.push("Cluster-randomised trials were adjusted for clustering by dividing sample sizes by the design effect, 1 + (m − 1) × ICC (Cochrane Handbook, section 23.1).");
  if (used.has("Crosswalk to reference definition")) {
    const cw = d.groups.flatMap((g) => (g.crosswalks || []).filter((c) => c.source !== "none").map((c) => ({ ...c, outcome: g.name })));
    parts.push(
      `Following the Global Burden of Disease approach, estimates based on alternative case definitions were adjusted to the reference definition using crosswalks: ${cw
        .map((c) => `${c.label} (${c.outcome.toLowerCase()}; ${c.source === "paired" ? `random-effects meta-analysis of within-study logit differences from ${c.k} stud${c.k === 1 ? "y" : "ies"} reporting both definitions` : "from the literature [cite]"})`)
        .join("; ")}. The uncertainty of each crosswalk was added to the adjusted estimates.`
    );
  }
  if (used.has("Ratio conversion")) {
    const cv = d.log.filter((l) => l.step === "Ratio conversion");
    const ms = new Set(cv.map((l) => l.detail));
    const txt = [...ms].join(" ");
    const how = [];
    if (/Zhang & Yu/.test(txt)) how.push("odds ratios were converted to risk ratios using the reference-group risk (Zhang & Yu 1998)");
    if (/proportional hazards/.test(txt)) how.push("hazard ratios were converted using the reference-group risk under the assumption of proportional hazards");
    if (/rare outcome/.test(txt)) how.push("for rare outcomes (< 10% in the reference group), odds, hazard and risk ratios were taken as approximately equal");
    if (/VanderWeele/.test(txt)) how.push("for common outcomes without a reported reference-group risk, VanderWeele's square-root approximations were used (VanderWeele 2020)");
    parts.push(`Where studies reported different ratio measures for the same outcome, they were converted to a common measure (${[...new Set(d.groups.filter((g) => g.target && g.rows.some((x) => x.converted)).map((g) => `${g.name.toLowerCase()}: ${g.target}`))].join("; ")}): ${how.join("; ")}. The point estimate and both confidence limits were converted, and standard errors were derived from the converted confidence intervals. A sensitivity analysis restricted to studies reporting the target measure directly was performed.`);
  }
  if (used.has("Zero-cell correction")) parts.push("A continuity correction of 0.5 was added to all cells of studies with zero events in a group.");
  if (d.groups.some((g) => g.kind !== "proportion")) parts.push(`Results were grouped into time windows (${dict.windows.map((w) => w.label.toLowerCase()).join("; ")}); when a study reported more than one result in a window, the latest time point was used.`);
  if (d.groups.some((g) => g.measure === "SMD")) parts.push("Where studies measured an outcome with different scales, the standardised mean difference (Hedges' g) was used.");
  parts.push("All conversions were recorded in a harmonisation log (Supplementary file), produced with Jesse (Varsitor).");
  const text = parts.join(" ");
  return (
    <section className="thx-card">
      <strong>How to write it (PRISMA 2020 item 13b: preparing data for synthesis)</strong>
      <p className="sp-para">{text}</p>
      <div className="thx-actions">
        <button className="btn small" onClick={() => (navigator.clipboard?.writeText(text), setCopied(true), setTimeout(() => setCopied(false), 1500))}>
          {copied ? "Copied" : "Copy"}
        </button>
      </div>
      <p className="thx-small">Only the steps Jesse actually applied are described. Attach the harmonisation log as a supplementary file.</p>
    </section>
  );
}
