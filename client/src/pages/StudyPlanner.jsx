// Study planner (2026-11-23), under Tools for staff and students: study design (fixed rules), sample size and power
// (Innokoye, standard formulas), each with the reasons and ready text for a proposal or manuscript, and a PDF.
// Analysis plan: per objective, the test with reasons, checks, fall-back, reporting, SPSS/R/Stata steps and a dummy table.
// Work in progress is kept in this browser (localStorage).
import { useEffect, useMemo, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { guessKind, visibleQuestions, complete, recommend } from "../lib/planner/design.js";
import { CALCS, CALC, defaults, run, powerFor, SOFTWARE } from "../lib/planner/sampleSize.js";
import { planPdf, planDocx } from "../lib/plannerApi.js";
import { qs as aqs, ready as aready, pick, TESTS, analysisParagraph } from "../lib/planner/analysis.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";

const KEY = "varsitor_study_plan";
const load = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}");
  } catch {
    return {};
  }
};

export default function StudyPlanner({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const saved = useMemo(load, []);
  const [tab, setTab] = useState(saved.tab || "design");
  const [study, setStudy] = useState(saved.study || { topic: "", objective: "", population: "" });
  const [ans, setAns] = useState(saved.ans || {});
  const [kindTouched, setKindTouched] = useState(!!saved.kindTouched);
  const [calcKey, setCalcKey] = useState(saved.calcKey || "two_means");
  const [vals, setVals] = useState(saved.vals || {});
  const [ssMode, setSsMode] = useState(saved.ssMode || "size");
  const [nHave, setNHave] = useState(saved.nHave || "");
  const [objs, setObjs] = useState(saved.objs || []);
  const [soft, setSoft] = useState(saved.soft || "spss");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    try {
      localStorage.setItem(KEY, JSON.stringify({ tab, study, ans, kindTouched, calcKey, vals, ssMode, nHave, objs, soft }));
    } catch {
      /* storage full or blocked: the plan just isn't kept */
    }
  }, [tab, study, ans, kindTouched, calcKey, vals, ssMode, nHave, objs, soft]);
  // Guess the kind of question from the objective until the person picks one.
  useEffect(() => {
    if (kindTouched) return;
    const g = guessKind(study.objective);
    if (g && g !== ans.kind) setAns((a) => ({ kind: g, ...Object.fromEntries(Object.entries(a).filter(([k]) => k !== "kind")) }));
  }, [study.objective]); // eslint-disable-line react-hooks/exhaustive-deps

  const rec = complete(ans) ? recommend(ans, study) : null;
  const calc = CALC[calcKey];
  const v = { ...defaults(calc), ...(vals[calcKey] || {}) };
  const res = run(calcKey, v);
  const pw = ssMode === "power" && Number(nHave) > 0 ? powerFor(calcKey, v, Number(nHave)) : null;
  // First visit to the analysis tab: objective 1 from the Design tab, with answers the design already implies.
  useEffect(() => {
    if (tab !== "analysis" || objs.length) return;
    const hint = rec ? HINT[rec.key] || {} : {};
    setObjs([{ text: study.objective || "", ...hint }]);
  }, [tab]); // eslint-disable-line react-hooks/exhaustive-deps
  const plan = objs.map((o) => ({ ...o, test: aready(o) ? pick(o) : null }));
  const rct = !!rec && ["rct", "crct", "crossover", "pilot"].includes(rec.key);
  const SOFT = { spss: "IBM SPSS Statistics version [xx]", r: "R version [x.x] (R Core Team)", stata: "Stata version [xx] (StataCorp)" };
  const para = { future: analysisParagraph(plan, { software: SOFT[soft], rct, tense: "future" }), past: analysisParagraph(plan, { software: SOFT[soft], rct, tense: "past" }) };
  if (!who) return null;
  const setObj = (k, patch) =>
    setObjs((l) =>
      l.map((o, i) => {
        if (i !== k) return o;
        const n = { ...o, ...patch };
        const keep = new Set(["text", ...aqs(n).map((q) => q.id)]);
        return Object.fromEntries(Object.entries(n).filter(([x]) => keep.has(x)));
      })
    );

  const answer = (id, val) => {
    if (id === "kind") setKindTouched(true);
    // Changing an answer clears the answers that depended on it.
    setAns((a) => {
      const n = { ...a, [id]: val };
      const keep = new Set(visibleQuestions(n).map((q) => q.id));
      return Object.fromEntries(Object.entries(n).filter(([k]) => keep.has(k)));
    });
  };
  const setVal = (k, x) => setVals((s) => ({ ...s, [calcKey]: { ...(s[calcKey] || {}), [k]: x } }));

  const docx = async () => {
    setErr("");
    setBusy(true);
    try {
      await planDocx(mode, pdfBody({ study, rec, calc, res, v, ssMode, pw, nHave, plan, para, soft }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const pdf = async () => {
    setErr("");
    setBusy(true);
    try {
      await planPdf(mode, pdfBody({ study, rec, calc, res, v, ssMode, pw, nHave, plan, para, soft }));
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{who.institutionName}</span>
          <span className="dash-exam-name mono">{who.fullName}</span>
        </div>
        {mode === "staff" ? <StaffNav /> : <StudentNav />}
        <div className="dash-header-right">
          <button
            className="btn"
            onClick={() => {
              mode === "staff" ? clearSession() : clearStudentSession();
              navigate(mode === "staff" ? "/staff/login" : "/student/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <div className="subx thx">
        <span className="subx-kicker">
          <Link to={mode === "staff" ? "/staff/tools" : "/student/tools"}>Tools</Link> › Study planner
        </span>
        <h1 className="thx-h">Study planner</h1>
        <p className="thx-small">Sample size, study design and statistical plan, with the reasons explained.</p>
        {err && <p className="thx-err">{err}</p>}
        <div className="jf-tabs" role="tablist">
          {[
            ["design", "Design"],
            ["size", "Sample size"],
            ["analysis", "Analysis plan"],
          ].map(([k, l]) => (
            <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
              {l}
            </button>
          ))}
        </div>

        {tab === "design" && (
          <>
            <section className="thx-card">
              <strong>1. Your study</strong>
              <label className="thx-f">
                <span>Topic</span>
                <input value={study.topic} onChange={(e) => setStudy({ ...study, topic: e.target.value })} placeholder="Aerobic exercise and blood pressure" />
              </label>
              <label className="thx-f">
                <span>Aim / main objective</span>
                <textarea rows={2} value={study.objective} onChange={(e) => setStudy({ ...study, objective: e.target.value })} placeholder="To determine the effect of 12 weeks of aerobic exercise on systolic blood pressure (your aim or main objective)" />
              </label>
              <label className="thx-f">
                <span>Population</span>
                <input value={study.population} onChange={(e) => setStudy({ ...study, population: e.target.value })} placeholder="Adults with hypertension attending clinics in Enugu" />
              </label>
            </section>
            <section className="thx-card">
              <strong>
                2. A few quick questions <span className="thx-small">(only the ones your study needs)</span>
              </strong>
              {visibleQuestions(ans).map((q) => (
                <div key={q.id} className="sp-q">
                  <div>
                    {q.q}
                    {q.id === "kind" && !kindTouched && ans.kind && <em className="thx-small"> - guessed from your aim / main objective; change it if it's wrong</em>}
                  </div>
                  <div className="sp-chips">
                    {q.opts.map(([val, label]) => (
                      <button key={val} type="button" className={"sp-chip" + (ans[q.id] === val ? " on" : "")} aria-pressed={ans[q.id] === val} onClick={() => answer(q.id, val)}>
                        {label}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </section>
            {rec && (
              <section className="thx-card sp-rec">
                <span className="sp-kick">Recommended design</span>
                <h2 className="sp-name">{rec.name}</h2>
                <div className="sp-h">Why this design</div>
                <ul className="sp-list">
                  {rec.why.map((w, k) => (
                    <li key={k}>{w}</li>
                  ))}
                </ul>
                {rec.alternatives.length > 0 && (
                  <>
                    <div className="sp-h">Alternatives</div>
                    <ul className="sp-list">
                      {rec.alternatives.map(([n, w]) => (
                        <li key={n}>
                          <b>{n}</b>: {w}
                        </li>
                      ))}
                    </ul>
                  </>
                )}
                <div className="sp-h">Weaknesses and how to reduce them</div>
                <ul className="sp-list">
                  {rec.weak.map(([p, f]) => (
                    <li key={p}>
                      {p} → {f}
                    </li>
                  ))}
                </ul>
                <div className="ms-facts">
                  <span className="thx-pill">Report with: {rec.guide}</span>
                  {rec.reg && <span className="thx-pill">{rec.reg}</span>}
                  <span className="thx-pill">Evidence level: {rec.level}</span>
                </div>
                <Writeup texts={rec.writeup} title="How to write it" />
                <div className="thx-actions bottom">
                  {rec.calc ? (
                    <button
                      className="btn primary"
                      onClick={() => {
                        setCalcKey(rec.calc);
                        setTab("size");
                      }}
                    >
                      Use for sample size →
                    </button>
                  ) : (
                    <span className="thx-small">{rec.key === "srma" || rec.key === "scoping" ? "Reviews don't need a sample size: you include every eligible study." : "No formula applies: justify the number of participants or time points instead."}</span>
                  )}
                  <button className="btn" disabled={busy} onClick={pdf}>
                    {busy ? "Making the PDF…" : "Download plan (PDF)"}
                  </button>
                </div>
              </section>
            )}
          </>
        )}

        {tab === "size" && (
          <>
            <section className="thx-card">
              <div className="thx-top">
                <strong>Sample size · {SOFTWARE.name}</strong>
                <div className="sp-chips">
                  <button type="button" className={"sp-chip" + (ssMode === "size" ? " on" : "")} onClick={() => setSsMode("size")}>
                    Find the sample size
                  </button>
                  <button type="button" className={"sp-chip" + (ssMode === "power" ? " on" : "")} onClick={() => setSsMode("power")}>
                    Find the power for a sample I have
                  </button>
                </div>
              </div>
              {[...new Set(CALCS.map((c) => c.group))].map((g) => (
                <div key={g} className="sp-q">
                  <div className="thx-small">{g}</div>
                  <div className="sp-chips">
                    {CALCS.filter((c) => c.group === g).map((c) => (
                      <button key={c.key} type="button" className={"sp-chip" + (calcKey === c.key ? " on" : "") + (rec?.calc === c.key ? " sug" : "")} onClick={() => setCalcKey(c.key)} title={c.when}>
                        {c.label}
                        {rec?.calc === c.key && " ★"}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
              {rec?.calc && <p className="thx-small">★ suggested for your design ({rec.name}).</p>}
              <p className="thx-note soft">{calc.when}</p>
              <div className="sp-fields">
                {calc.fields
                  .filter((f) => !(ssMode === "power" && f.k === "power"))
                  .map((f) => (
                    <label key={f.k} className="thx-f" title={f.why || ""}>
                      <span>{f.label}</span>
                      {f.type === "select" ? (
                        <select value={String(v[f.k])} onChange={(e) => setVal(f.k, e.target.value)}>
                          {f.options.map(([o, l]) => (
                            <option key={o} value={String(o)}>
                              {l}
                            </option>
                          ))}
                        </select>
                      ) : (
                        <input type="number" step="any" value={v[f.k] ?? ""} onChange={(e) => setVal(f.k, e.target.value)} placeholder={f.def === "" ? "optional" : ""} />
                      )}
                    </label>
                  ))}
                {ssMode === "power" && !calc.noPower && (
                  <label className="thx-f">
                    <span>Participants you can analyse (total)</span>
                    <input type="number" min={2} value={nHave} onChange={(e) => setNHave(e.target.value)} />
                  </label>
                )}
              </div>
              <details className="sp-why">
                <summary>Why each number</summary>
                <ul className="sp-list">
                  {calc.fields
                    .filter((f) => f.why)
                    .map((f) => (
                      <li key={f.k}>
                        <b>{f.label}:</b> {f.why}
                      </li>
                    ))}
                </ul>
              </details>
            </section>

            <section className="thx-card">
              {res.error ? (
                <p className="thx-err">{res.error}</p>
              ) : ssMode === "power" ? (
                pw?.error ? (
                  <p className="thx-note">{pw.error}</p>
                ) : pw ? (
                  <>
                    <div className="thx-metrics">
                      <div className="thx-metric">
                        <span>Power with {nHave}</span>
                        <b className={pw.low ? "must" : ""}>{pw.power}</b>
                      </div>
                    </div>
                    <p className="thx-small">
                      {pw.low
                        ? `Below 80%: a real effect of this size could easily be missed. You'd need about ${res.analysed} to analyse for ${v.power}% power.`
                        : "At least 80%: the study is adequately powered for this effect."}
                    </p>
                    <Writeup
                      title="How to write it"
                      texts={{
                        future: `With ${nHave} participants available for analysis, the study ${"will have"} ${pw.power} power to detect the specified effect at α = ${v.alpha} (calculated with ${SOFTWARE.name}, version ${SOFTWARE.version}; Varsitor Study Planner).`,
                        past: `With the ${nHave} participants analysed, the study had ${pw.power} power to detect the specified effect at α = ${v.alpha} (calculated with ${SOFTWARE.name}, version ${SOFTWARE.version}; Varsitor Study Planner).`,
                      }}
                    />
                  </>
                ) : (
                  <p className="thx-small">Enter the number of participants you can analyse.</p>
                )
              ) : (
                <>
                  <div className="thx-metrics">
                    {res.groups.length > 1 && (
                      <div className="thx-metric">
                        <span>Per group</span>
                        <b>{res.groups.every((g) => g === res.groups[0]) ? res.groups[0] : res.groups.join(" + ")}</b>
                      </div>
                    )}
                    <div className="thx-metric">
                      <span>{res.qualitative ? "Guide" : "To analyse"}</span>
                      <b>{res.qualitative ? res.range : res.analysed}</b>
                    </div>
                    {!res.qualitative && (
                      <div className="thx-metric">
                        <span>To recruit</span>
                        <b className="format">{res.recruit}</b>
                      </div>
                    )}
                    {res.extra && (
                      <div className="thx-metric">
                        <span>Also</span>
                        <b className="file">{res.extra}</b>
                      </div>
                    )}
                  </div>
                  <details open className="sp-why">
                    <summary>How it was worked out</summary>
                    <ol className="sp-steps">
                      {res.steps.map((s, k) => (
                        <li key={k}>{s}</li>
                      ))}
                    </ol>
                    {res.note && <p className="thx-note soft">{res.note}</p>}
                  </details>
                  <Writeup texts={res.writeup} title="How to write it" />
                  <div className="sp-h">References</div>
                  <ul className="sp-list small">
                    {res.refs.map((r) => (
                      <li key={r}>{r}</li>
                    ))}
                  </ul>
                  <div className="sp-h">Reviewers usually ask</div>
                  <ul className="sp-list small">
                    {calc.asks.map((q) => (
                      <li key={q}>{q}</li>
                    ))}
                  </ul>
                </>
              )}
              <div className="thx-actions bottom">
                <button className="btn" disabled={busy} onClick={pdf}>
                  {busy ? "Making the PDF…" : "Download plan (PDF)"}
                </button>
                <button className="btn primary" onClick={() => setTab("analysis")}>
                  Next: analysis plan →
                </button>
              </div>
            </section>
          </>
        )}

        {tab === "analysis" && (
          <>
            <section className="thx-card">
              <div className="thx-top">
                <strong>Analysis plan</strong>
                <div className="sp-chips">
                  <span className="thx-small">Software:</span>
                  {[
                    ["spss", "SPSS"],
                    ["r", "R"],
                    ["stata", "Stata"],
                  ].map(([k, l]) => (
                    <button key={k} type="button" className={"sp-chip" + (soft === k ? " on" : "")} onClick={() => setSoft(k)}>
                      {l}
                    </button>
                  ))}
                </div>
              </div>
              <p className="thx-small">One card per objective. Answer the questions and the right test appears with the reasons.</p>
            </section>
            {plan.map((o, k) => {
              const t = o.test && TESTS[o.test];
              return (
                <section key={k} className="thx-card">
                  <div className="thx-top">
                    <strong>Objective {k + 1}</strong>
                    {objs.length > 1 && (
                      <button className="btn tiny" onClick={() => setObjs((l) => l.filter((_, i) => i !== k))}>
                        Remove
                      </button>
                    )}
                  </div>
                  <label className="thx-f">
                    <span>Objective</span>
                    <input value={o.text || ""} onChange={(e) => setObj(k, { text: e.target.value })} placeholder="To identify factors associated with blood pressure control" />
                  </label>
                  {aqs(o).map((q) => (
                    <div key={q.id} className="sp-q">
                      <div>{q.q}</div>
                      <div className="sp-chips">
                        {q.opts.map(([val, label]) => (
                          <button key={val} type="button" className={"sp-chip" + (o[q.id] === val ? " on" : "")} aria-pressed={o[q.id] === val} onClick={() => setObj(k, { [q.id]: val })}>
                            {label}
                          </button>
                        ))}
                      </div>
                    </div>
                  ))}
                  {t && (
                    <div className="sp-rec sp-test">
                      <span className="sp-kick">Main test</span>
                      <h3 className="sp-name">{t.test}</h3>
                      <div className="sp-h">Why</div>
                      <p className="sp-para">{t.why}</p>
                      <div className="sp-h">Check first</div>
                      <ul className="sp-list">
                        {t.checks.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                      {t.fail !== "-" && (
                        <>
                          <div className="sp-h">If the checks fail</div>
                          <p className="sp-para">{t.fail}</p>
                        </>
                      )}
                      <div className="sp-h">Report</div>
                      <ul className="sp-list">
                        {t.report.map((c) => (
                          <li key={c}>{c}</li>
                        ))}
                      </ul>
                      <div className="sp-h">How to run it in {soft === "r" ? "R" : soft === "stata" ? "Stata" : "SPSS"}</div>
                      <pre className="sp-code">{t.soft[soft]}</pre>
                      <div className="sp-h">Dummy results table</div>
                      <DummyTable t={t.table} />
                    </div>
                  )}
                </section>
              );
            })}
            <section className="thx-card">
              <div className="thx-actions">
                <button className="btn" onClick={() => setObjs((l) => [...l, { text: "" }])}>
                  + Add an objective
                </button>
              </div>
              {plan.some((o) => o.test) && <Writeup texts={para} title="How to write the statistical analysis" />}
              <div className="thx-actions bottom">
                <button className="btn" disabled={busy} onClick={pdf}>
                  {busy ? "Making the file…" : "Download full plan (PDF)"}
                </button>
                <button className="btn primary" disabled={busy} onClick={docx}>
                  Download full plan (Word)
                </button>
              </div>
            </section>
          </>
        )}
      </div>
    </div>
  );
}

// Answers the design already implies for objective 1.
const HINT = {
  rct: { outcome: "number", compare: "groups", k: "2", when: "prepost" },
  crct: { outcome: "number", compare: "groups", k: "2", when: "prepost" },
  quasi: { outcome: "number", compare: "groups", k: "2", when: "prepost" },
  crossover: { outcome: "number", compare: "time", times: "2" },
  prepost: { outcome: "number", compare: "time", times: "2" },
  xsa: { outcome: "yesno", compare: "several" },
  casecontrol: { outcome: "yesno", compare: "several" },
  cohortp: { outcome: "yesno", compare: "several" },
  cohortr: { outcome: "yesno", compare: "several" },
  prognostic: { outcome: "yesno", compare: "several" },
  xsd: { compare: "none" },
  dta: { outcome: "yesno", compare: "reference" },
  phenom: { outcome: "text", compare: "none" },
  grounded: { outcome: "text", compare: "none" },
  ethno: { outcome: "text", compare: "none" },
  casestudy: { outcome: "text", compare: "none" },
  qualdesc: { outcome: "text", compare: "none" },
};

function DummyTable({ t }) {
  return (
    <div className="sp-tablewrap">
      <div className="thx-small">
        <b>Table [x].</b> {t.caption}
      </div>
      <table className="sp-table">
        <thead>
          <tr>
            {t.cols.map((c) => (
              <th key={c}>{c}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={i}>
              {r.map((c, j) => (
                <td key={j}>{c}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Writeup({ texts, title }) {
  const [tense, setTense] = useState("future");
  const [copied, setCopied] = useState(false);
  return (
    <div className="sp-write">
      <div className="thx-top">
        <div className="sp-h" style={{ margin: 0 }}>
          {title}
        </div>
        <div className="sp-chips">
          <button type="button" className={"sp-chip" + (tense === "future" ? " on" : "")} onClick={() => setTense("future")}>
            Proposal
          </button>
          <button type="button" className={"sp-chip" + (tense === "past" ? " on" : "")} onClick={() => setTense("past")}>
            Manuscript
          </button>
        </div>
      </div>
      <p className="sp-para">{texts[tense]}</p>
      <div className="thx-actions">
        <button
          className="btn tiny"
          onClick={() => {
            navigator.clipboard?.writeText(texts[tense]).then(() => (setCopied(true), setTimeout(() => setCopied(false), 1500)));
          }}
        >
          {copied ? "Copied" : "Copy"}
        </button>
        <span className="thx-small">Replace the [brackets] with your own details.</span>
      </div>
    </div>
  );
}

// The plan as document sections (PDF and Word).
function pdfBody({ study, rec, calc, res, v, ssMode, pw, nHave, plan = [], para, soft = "spss" }) {
  const sections = [];
  if (study.topic || study.objective || study.population)
    sections.push({ heading: "Your study", bullets: [study.topic && `Topic: ${study.topic}`, study.objective && `Aim / main objective: ${study.objective}`, study.population && `Population: ${study.population}`].filter(Boolean) });
  if (rec) {
    sections.push({ heading: `Study design: ${rec.name}`, label: "Why this design", bullets: rec.why });
    if (rec.alternatives.length) sections.push({ label: "Alternatives", bullets: rec.alternatives.map(([n, w]) => `${n}: ${w}`) });
    sections.push({ label: "Weaknesses and how to reduce them", bullets: rec.weak.map(([p, f]) => `${p} - ${f}`) });
    sections.push({ label: "Reporting and registration", bullets: [`Report with ${rec.guide}.`, rec.reg, `Level of evidence: ${rec.level}.`].filter(Boolean) });
    sections.push({ heading: "How to write the design", level: 2, label: "In a proposal (future tense)", box: rec.writeup.future });
    sections.push({ label: "In a manuscript or thesis (past tense)", box: rec.writeup.past });
  }
  if (!res.error) {
    sections.push({ heading: `Sample size: ${calc.label}`, text: `Calculated with ${SOFTWARE.name} (version ${SOFTWARE.version}). ${calc.when}`, bullets: calc.fields.filter((f) => !(ssMode === "power" && f.k === "power") && v[f.k] !== "" && v[f.k] != null).map((f) => `${f.label}: ${f.type === "select" ? f.options.find(([o]) => String(o) === String(v[f.k]))?.[1] ?? v[f.k] : v[f.k]}`) });
    if (ssMode === "power" && pw && !pw.error) sections.push({ label: "Result", text: `With ${nHave} participants to analyse, the power is ${pw.power}.${pw.low ? ` For ${v.power}% power you would need about ${res.analysed}.` : ""}` });
    else {
      sections.push({ label: "Result", bullets: [res.qualitative ? `Guide: ${res.range}` : `To analyse: ${res.analysed}${res.groups.length > 1 ? ` (${res.groups.join(" + ")})` : ""}`, !res.qualitative && `To recruit: ${res.recruit}`, res.extra].filter(Boolean) });
      sections.push({ label: "How it was worked out", steps: res.steps, note: res.note });
      sections.push({ heading: "How to write the sample size", level: 2, label: "In a proposal (future tense)", box: res.writeup.future });
      sections.push({ label: "In a manuscript or thesis (past tense)", box: res.writeup.past });
      sections.push({ label: "References", bullets: res.refs });
      sections.push({ label: "Reviewers usually ask", bullets: calc.asks });
    }
  }
  const done = plan.filter((o) => o.test);
  if (done.length) {
    const SN = { spss: "SPSS", r: "R", stata: "Stata" }[soft];
    sections.push({ heading: "Statistical analysis plan" });
    done.forEach((o, k) => {
      const t = TESTS[o.test];
      sections.push({ heading: `Objective ${k + 1}${o.text ? `: ${o.text}` : ""}`, level: 2, label: `Main test: ${t.test}`, text: t.why });
      sections.push({ label: "Check first", bullets: t.checks });
      if (t.fail !== "-") sections.push({ label: "If the checks fail", text: t.fail });
      sections.push({ label: "Report", bullets: t.report });
      sections.push({ label: `How to run it in ${SN}`, code: t.soft[soft] });
      sections.push({ label: "Dummy results table", table: t.table });
    });
    if (para) {
      sections.push({ heading: "How to write the statistical analysis", level: 2, label: "In a proposal (future tense)", box: para.future });
      sections.push({ label: "In a manuscript or thesis (past tense)", box: para.past });
    }
  }
  return { title: study.topic ? `Study plan: ${study.topic}` : "Study plan", subtitle: rec ? `Design: ${rec.name}.` : "", sections };
}
