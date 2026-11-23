// Manuscript checker (2026-11-23), under Tools. Find the target journal, review the requirements read from its author
// guidelines (and correct them), download the author-guide summary, then check the Word manuscript: report, Fix
// (corrected copy, optionally as tracked changes) and a pre-submission certificate once nothing is left to must-fix.
import { useEffect, useRef, useState } from "react";
import { useNavigate, useLocation, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { manuscriptApi } from "../lib/manuscriptApi.js";
import JournalFinder from "../components/JournalFinder.jsx"; // journal finder (2026-11-23)
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";

const LEVEL = { must: "Must fix", format: "Auto-fix", advice: "Advice" };
const FIXES = { body: "Line spacing and font", linenums: "Line numbers", pagenum: "Page numbers", highlight: "Highlighting", refs: "Reference list spacing" };
const STYLES = [["Vancouver", "Vancouver (numbered)"], ["AMA", "AMA (numbered)"], ["APA7", "APA 7"], ["Harvard", "Harvard"], ["Other", "Other"], ["Unknown", "Not stated"]];
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
const clone = (o) => JSON.parse(JSON.stringify(o));
// Metrics sold as "impact factors" that are not Clarivate's (shown with a caution).
const FAKE_IF = /global impact|sjif|scientific journal impact|index copernicus|universal impact|cosmos|citefactor|international impact|general impact|i2or|isi indexing|journal impact factor service|ijifactor|advanced sciences index|gif\b/i;
const ART_TYPES = ["Original research", "Review", "Systematic review and meta-analysis", "Study protocol (trial protocol)", "Systematic review protocol"];
// Is this kind of article type already in the list (under the journal's own name)?
const ART_MATCH = { "Original research": /research|original/i, Review: /^(narrative )?review$|mini.?review/i, "Systematic review and meta-analysis": /systematic|meta/i, "Study protocol (trial protocol)": /(study|trial) protocol/i, "Systematic review protocol": /review protocol/i };
const hasArt = (list, t) => list.some((a) => ART_MATCH[t].test(a.name) && !(t !== "Systematic review protocol" && /review protocol/i.test(a.name) && t !== "Study protocol (trial protocol)"));
const FONTS = ["Times New Roman", "Arial", "Calibri", "Helvetica", "Cambria", "Georgia"];
const ifOk = (r) => r?.impactFactor?.value != null && /clarivate|journal citation reports|jcr|web of science/i.test(r.impactFactor.source || "");

export default function ManuscriptCheck({ mode }) {
  const navigate = useNavigate();
  const location = useLocation();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [how, setHow] = useState(() => (new URLSearchParams(location.search).get("find") ? "topic" : "name")); // "name": I know the journal; "topic": find journals for my topic (Tools > Journal finder opens it with ?find=1)
  const [found, setFound] = useState(null);
  const [fuzzy, setFuzzy] = useState(false); // results are closest spellings, not exact
  const [busy, setBusy] = useState("");
  const [journal, setJournal] = useState(null);
  const [reqs, setReqs] = useState(null);
  const [art, setArt] = useState("");
  const [paste, setPaste] = useState("");
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState([]);
  const [fixOpen, setFixOpen] = useState(false);
  const [note, setNote] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
    else manuscriptApi.checks(mode).then((d) => setHistory(d.checks)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who) return null;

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
  const useJournal = (j) => {
    setJournal(j);
    setReqs(j.requirements ? clone(j.requirements) : null);
    setArt(j.requirements?.articleTypes?.[0]?.name || "");
    setResult(null);
    setNote("");
  };
  const edited = journal?.requirements && reqs && JSON.stringify(journal.requirements) !== JSON.stringify(reqs);
  const A = reqs?.articleTypes?.find((a) => a.name === art) || reqs?.articleTypes?.[0];
  const upA = (k, v) => setReqs((r) => ({ ...r, articleTypes: r.articleTypes.map((a) => (a.name === A.name ? { ...a, [k]: v } : a)) }));
  const intOrNull = (v) => (v === "" ? null : Math.max(0, Math.round(Number(v))));
  const rep = result?.report;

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
          <Link to={mode === "staff" ? "/staff/tools" : "/student/tools"}>Tools</Link> › Manuscript checker
        </span>
        <h1 className="thx-h">Manuscript checker</h1>
        {err && <p className="thx-err">{err}</p>}

        <section className="thx-card">
          <strong>1. Which journal?</strong>
          {!journal && (
            <div className="jf-tabs" role="tablist">
              <button role="tab" aria-selected={how === "name"} className={how === "name" ? "on" : ""} onClick={() => setHow("name")}>
                I know the journal
              </button>
              <button role="tab" aria-selected={how === "topic"} className={how === "topic" ? "on" : ""} onClick={() => setHow("topic")}>
                Find a journal for my topic
              </button>
            </div>
          )}
          {!journal && how === "topic" && (
            <JournalFinder
              mode={mode}
              busy={busy}
              onPick={(j) =>
                run("Reading the journal's author guidelines… this can take up to a minute the first time.", async () => {
                  const r = await manuscriptApi.prepare(mode, { name: j.name, issn: j.issn, publisher: j.publisher, homepage: j.homepage, openalexId: j.openalexId });
                  useJournal(r);
                  if (r.error) setErr(r.error);
                })
              }
            />
          )}
          {(journal || how === "name") && (
          <form
            className="thx-actions"
            onSubmit={(e) => {
              e.preventDefault();
              run("Searching…", async () => {
                const d = await manuscriptApi.search(mode, q);
                setFound(d.journals);
                setFuzzy(!!d.fuzzy);
                if (d.error) setErr(d.error);
              });
            }}
          >
            <input className="ms-q" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Journal name or ISSN, e.g. BMC Public Health" aria-label="Journal" />
            <button className="btn" disabled={q.trim().length < 3 || !!busy}>
              {busy === "Searching…" ? busy : "Find"}
            </button>
          </form>
          )}
          {how === "name" && found && !journal && (
            <p className="thx-small">
              {found.length ? "Not in the list? " : err ? "" : "No journal found with that name. Check the spelling or try its ISSN, or "}
              <button
                type="button"
                className="linkish"
                disabled={!!busy}
                onClick={() =>
                  run("Reading the journal's author guidelines… this can take up to a minute the first time.", async () => {
                    const r = await manuscriptApi.prepare(mode, { name: q.trim(), issn: /^\d{4}-?\d{3}[\dxX]$/.test(q.trim()) ? q.trim() : null });
                    useJournal(r);
                    if (r.error) setErr(r.error);
                  })
                }
              >
                {found.length || !err ? "use" : "Use"} "{q.trim()}" as typed
              </button>
            </p>
          )}
          {how === "name" && fuzzy && found?.length > 0 && !journal && <p className="thx-small">No exact match. Closest names to what you typed:</p>}
          {how === "name" && found?.length > 0 && !journal && (
            <ul className="thx-history">
              {found.map((j) => (
                <li key={(j.openalexId || "") + j.name}>
                  <button
                    type="button"
                    disabled={!!busy}
                    onClick={() =>
                      run("Reading the journal's author guidelines… this can take up to a minute the first time.", async () => {
                        const r = j.saved?.status === "ready" && !j.saved.stale ? j.saved : await manuscriptApi.prepare(mode, j);
                        useJournal(r);
                        if (r.error) setErr(r.error);
                      })
                    }
                  >
                    <b style={{ fontSize: 14 }}>{j.saved?.status === "ready" ? "✓" : "＋"}</b>
                    <span>{j.name}</span>
                    <em>
                      {[j.publisher, j.issn && `ISSN ${j.issn}`, j.saved?.status === "ready" ? `requirements ready · checked ${j.saved.checks} times` : "requirements will be read now"].filter(Boolean).join(" · ")}
                    </em>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {busy && busy.startsWith("Reading") && <p className="thx-note soft">{busy}</p>}
        </section>

        {journal && (
          <section className="thx-card">
            <div className="thx-top">
              <div className="thx-what">
                <strong>{journal.name}</strong>
                <span>
                  {[journal.publisher, journal.issn && `ISSN ${journal.issn}`].filter(Boolean).join(" · ")}
                  {journal.readAt && ` · requirements read ${day(journal.readAt)}`}
                </span>
              </div>
              <div className="thx-actions">
                <button className="btn" onClick={() => (setJournal(null), setFound(null), setResult(null))}>
                  Change journal
                </button>
                {reqs && (
                  <button className="btn" onClick={() => run("pdf", () => manuscriptApi.guide(mode, journal.id))}>
                    Author guide summary (PDF)
                  </button>
                )}
              </div>
            </div>

            {!reqs && (
              <>
                <p className="thx-note">
                  The guidelines couldn't be read automatically. Open the journal's "Submission guidelines" or "Instructions for authors" page, select all the
                  text (Ctrl+A), copy it and paste it here.
                </p>
                <textarea className="ms-paste" rows={6} value={paste} onChange={(e) => setPaste(e.target.value)} placeholder="Paste the author guidelines here" />
                <div className="thx-actions">
                  <button className="btn primary" disabled={paste.trim().length < 300 || !!busy} onClick={() => run("Reading the pasted guidelines…", async () => useJournal(await manuscriptApi.paste(mode, journal.id, paste)))}>
                    {busy === "Reading the pasted guidelines…" ? busy : "Read these guidelines"}
                  </button>
                </div>
              </>
            )}

            {reqs && (
              <>
                <div className="ms-facts">
                  {ifOk(reqs) && <span className="thx-pill confirmed">Impact factor {reqs.impactFactor.value} ({reqs.impactFactor.year || "year not stated"}), as stated</span>}
                  {reqs.impactFactor?.value != null && !ifOk(reqs) && FAKE_IF.test(reqs.impactFactor.source || "") && <span className="thx-pill returned">Caution: "{reqs.impactFactor.source} {reqs.impactFactor.value}" isn't a Clarivate impact factor</span>}
                  {reqs.impactFactor?.value != null && !ifOk(reqs) && !FAKE_IF.test(reqs.impactFactor.source || "") && (
                    <span className="thx-pill">Impact factor {reqs.impactFactor.value} as stated (source not named: verify on Clarivate's Master Journal List)</span>
                  )}
                  {reqs.apc?.amount != null && <span className="thx-pill">Fee {reqs.apc.currency} {reqs.apc.amount}</span>}
                  {reqs.acceptanceRate && <span className="thx-pill">Acceptance {reqs.acceptanceRate}% (stated)</span>}
                  {reqs.sourceUrl && (
                    <a className="thx-small" href={reqs.sourceUrl} target="_blank" rel="noreferrer">
                      Source page ↗
                    </a>
                  )}
                  <button
                    type="button"
                    className="linkish thx-small"
                    disabled={!!busy}
                    onClick={() =>
                      run("Reading the journal's author guidelines again… this can take up to a minute.", async () => {
                        const r = await manuscriptApi.prepare(mode, { id: journal.id, name: journal.name, issn: journal.issn, publisher: journal.publisher, homepage: journal.homepage, again: true });
                        useJournal(r);
                        if (r.error) setErr(r.error);
                      })
                    }
                    title="Use this if limits, article types or the abstract look wrong. Allowed once a day per journal."
                  >
                    Read the guidelines again
                  </button>
                </div>
                <p className="thx-small">Check these against the journal's page. Anything you change applies to your check; you can also suggest the change for everyone.</p>
                <div className="thx-row">
                  <label className="thx-f">
                    <span>Article type</span>
                    <select
                      value={A.name}
                      onChange={(e) => {
                        const n = e.target.value;
                        if (n.startsWith("+ ")) {
                          const name = n.slice(2);
                          setReqs((r) => ({ ...r, articleTypes: [...r.articleTypes, { name, abstractMaxWords: null, abstractStructured: null, abstractHeadings: [], mainTextMaxWords: null, maxTables: null, maxFigures: null, maxReferences: null, keywordsMin: null, keywordsMax: null, titleMaxWords: null }] }));
                          setArt(name);
                        } else setArt(n);
                      }}
                    >
                      {reqs.articleTypes.map((a) => (
                        <option key={a.name}>{a.name}</option>
                      ))}
                      {ART_TYPES.filter((t) => !hasArt(reqs.articleTypes, t)).length > 0 && (
                        <optgroup label="Not found in the guidelines - add:">
                          {ART_TYPES.filter((t) => !hasArt(reqs.articleTypes, t)).map((t) => (
                            <option key={t} value={"+ " + t}>
                              + {t}
                            </option>
                          ))}
                        </optgroup>
                      )}
                    </select>
                  </label>
                  <Num label="Abstract, most words" v={A.abstractMaxWords} on={(v) => upA("abstractMaxWords", intOrNull(v))} />
                  <Num label="Keywords from" v={A.keywordsMin} on={(v) => upA("keywordsMin", intOrNull(v))} />
                  <Num label="to" v={A.keywordsMax} on={(v) => upA("keywordsMax", intOrNull(v))} />
                </div>
                <div className="thx-row">
                  <Num label="Main text, most words" v={A.mainTextMaxWords} on={(v) => upA("mainTextMaxWords", intOrNull(v))} />
                  <Num label="Most tables" v={A.maxTables} on={(v) => upA("maxTables", intOrNull(v))} />
                  <Num label="Most figures" v={A.maxFigures} on={(v) => upA("maxFigures", intOrNull(v))} />
                  <Num label="Most references" v={A.maxReferences} on={(v) => upA("maxReferences", intOrNull(v))} />
                </div>
                <label className="thx-tick">
                  <input
                    type="checkbox"
                    checked={!!A.abstractStructured}
                    onChange={(e) => {
                      upA("abstractStructured", e.target.checked);
                      if (e.target.checked && !A.abstractHeadings.length) upA("abstractHeadings", ["Background", "Methods", "Results", "Conclusions"]);
                    }}
                  />
                  <span>Structured abstract: written under headings (e.g. Background, Methods, Results, Conclusions), not as one paragraph</span>
                </label>
                <p className="thx-small" style={{ marginTop: -4 }}>
                  Tick it if the journal lists the parts the abstract must cover. The check then looks for each heading in your abstract.
                </p>
                {A.abstractStructured && (
                  <label className="thx-f">
                    <span>Abstract headings (comma-separated)</span>
                    <input value={A.abstractHeadings.join(", ")} onChange={(e) => upA("abstractHeadings", e.target.value.split(",").map((x) => x.trim()).filter(Boolean))} />
                  </label>
                )}
                <label className="thx-f">
                  <span>Main text headings, in order (comma-separated)</span>
                  <input value={reqs.sections.join(", ")} onChange={(e) => setReqs((r) => ({ ...r, sections: e.target.value.split(",").map((x) => x.trim()).filter(Boolean) }))} />
                </label>
                <label className="thx-f">
                  <span>Declarations (one per line, with the journal's headings)</span>
                  <textarea rows={4} value={reqs.declarations.join("\n")} onChange={(e) => setReqs((r) => ({ ...r, declarations: e.target.value.split("\n").map((x) => x.trim()).filter(Boolean) }))} />
                </label>
                <div className="thx-row">
                  <label className="thx-f">
                    <span>References</span>
                    <select value={reqs.referenceStyle} onChange={(e) => setReqs((r) => ({ ...r, referenceStyle: e.target.value }))}>
                      {STYLES.map(([v, t]) => (
                        <option key={v} value={v}>
                          {t}
                        </option>
                      ))}
                    </select>
                  </label>
                  <label className="thx-f">
                    <span>Line spacing</span>
                    <select value={String(reqs.layout.lineSpacing ?? "")} onChange={(e) => setReqs((r) => ({ ...r, layout: { ...r.layout, lineSpacing: e.target.value ? Number(e.target.value) : null } }))}>
                      <option value="">Not stated</option>
                      <option value="1">Single</option>
                      <option value="1.5">1.5 lines</option>
                      <option value="2">Double</option>
                    </select>
                  </label>
                  <label className="thx-f">
                    <span>Font</span>
                    <input list="ms-fonts" value={reqs.layout.font || ""} onChange={(e) => setReqs((r) => ({ ...r, layout: { ...r.layout, font: e.target.value.trim() ? e.target.value : null } }))} placeholder="Not stated" />
                    <datalist id="ms-fonts">
                      {FONTS.map((f) => (
                        <option key={f} value={f} />
                      ))}
                    </datalist>
                  </label>
                  <label className="thx-f">
                    <span>Font size</span>
                    <select value={String(reqs.layout.fontSize ?? "")} onChange={(e) => setReqs((r) => ({ ...r, layout: { ...r.layout, fontSize: e.target.value ? Number(e.target.value) : null } }))}>
                      <option value="">Not stated</option>
                      {[10, 10.5, 11, 12, 14].map((n) => (
                        <option key={n} value={n}>
                          {n} pt
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <div className="thx-row">
                  <label className="thx-tick">
                    <input type="checkbox" checked={!!reqs.layout.lineNumbers} onChange={(e) => setReqs((r) => ({ ...r, layout: { ...r.layout, lineNumbers: e.target.checked } }))} />
                    <span>Line numbers</span>
                  </label>
                  <label className="thx-tick">
                    <input type="checkbox" checked={!!reqs.layout.pageNumbers} onChange={(e) => setReqs((r) => ({ ...r, layout: { ...r.layout, pageNumbers: e.target.checked } }))} />
                    <span>Page numbers</span>
                  </label>
                </div>
                {edited && (
                  <div className="thx-final">
                    <div>
                      <strong>You changed the requirements</strong>
                      <span>They apply to your check. Suggest them for everyone and the platform admin will review them.</span>
                      <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="What changed, e.g. the journal now allows 1.5 spacing" style={{ marginTop: 6 }} />
                    </div>
                    <button className="btn" onClick={() => run("suggest", async () => (await manuscriptApi.suggest(mode, journal.id, reqs, note), setNote(""), setErr(""), alert("Thanks. Your correction was sent for review.")))}>
                      Suggest for everyone
                    </button>
                  </div>
                )}
                <div className="thx-actions bottom">
                  <strong style={{ marginRight: "auto" }}>2. Check your manuscript</strong>
                  <label className={"btn primary" + (busy ? " is-busy" : "")}>
                    {busy === "Checking…" ? busy : result ? "Check a new file" : "Choose the Word (.docx) file"}
                    <input
                      ref={fileRef}
                      type="file"
                      accept=".docx"
                      hidden
                      onChange={(e) => {
                        const f = e.target.files?.[0];
                        e.target.value = "";
                        if (f)
                          run("Checking…", async () => {
                            const r = await manuscriptApi.check(mode, journal.id, A.name, edited ? reqs : null, f);
                            setResult(r);
                            manuscriptApi.checks(mode).then((d) => setHistory(d.checks)).catch(() => {});
                          });
                      }}
                    />
                  </label>
                </div>
                <p className="thx-small">Your file isn't kept, and it's never sent to an AI: Varsitor reads it and saves only the report.</p>
              </>
            )}
          </section>
        )}

        {rep && (
          <section className="thx-card">
            <div className="thx-metrics">
              <div className="thx-metric">
                <span>Ready</span>
                <b>{rep.score}%</b>
                {result.previousScore != null && result.previousScore !== rep.score && <em className={rep.score > result.previousScore ? "up" : "down"}>{rep.score > result.previousScore ? "up" : "down"} from {result.previousScore}%</em>}
              </div>
              <div className="thx-metric">
                <span>Must fix</span>
                <b className="must">{rep.counts.must}</b>
              </div>
              <div className="thx-metric">
                <span>Auto-fixable</span>
                <b className="format">{rep.counts.format}</b>
              </div>
              <div className="thx-metric">
                <span>File</span>
                <b className="file">{result.fileName}</b>
              </div>
            </div>
            <p className="thx-small">
              {rep.articleType} · abstract {rep.stats.abstractWords} words · main text about {rep.stats.mainWords.toLocaleString("en")} words · {rep.stats.tables} tables · {rep.stats.figures} figures ·{" "}
              {rep.stats.references} references
            </p>
            {rep.groups.map((g) => (
              <details key={g.key} className="thx-group" open={g.items.some((i) => i.level !== "advice")}>
                <summary>
                  <span>{g.label}</span>
                  <span className="thx-sum">
                    {g.items.filter((i) => i.level === "must").length > 0 && <i className="must">{g.items.filter((i) => i.level === "must").length} must fix</i>}
                    {g.items.filter((i) => i.level === "format").length > 0 && <i className="format">{g.items.filter((i) => i.level === "format").length} auto-fix</i>}
                    {g.items.length === 0 && <i className="ok">all passed</i>}
                  </span>
                </summary>
                <ul className="thx-items">
                  {g.items.map((it, k) => (
                    <li key={k} className={"thx-item " + it.level}>
                      <span className="thx-ico" aria-hidden="true">
                        {it.level === "must" ? "✕" : it.level === "format" ? "!" : "i"}
                      </span>
                      <div>
                        <div className="thx-t">{it.title}</div>
                        {it.detail && <div className="thx-d">{it.detail}</div>}
                        <div className="thx-w">{it.where.map((w) => w.label + (w.page ? `, about page ${w.page}` : "")).join(" · ")}</div>
                      </div>
                      <span className={"thx-tag " + it.level}>{LEVEL[it.level]}</span>
                    </li>
                  ))}
                  {g.passed.length > 0 && (
                    <li className="thx-item ok">
                      <span className="thx-ico" aria-hidden="true">
                        ✓
                      </span>
                      <div className="thx-d">{g.passed.join(" · ")}</div>
                    </li>
                  )}
                </ul>
              </details>
            ))}
            <div className="thx-actions bottom">
              {rep.counts.format > 0 && (
                <button className="btn primary" onClick={() => setFixOpen(true)}>
                  Fix the auto-fixable
                </button>
              )}
              <button className="btn" onClick={() => run("pdf", () => manuscriptApi.reportPdf(mode, result.id))}>
                Report (PDF)
              </button>
              {rep.counts.must === 0 ? (
                <button className="btn" onClick={() => run("cert", () => manuscriptApi.certificate(mode, result.id))}>
                  Pre-submission certificate
                </button>
              ) : (
                <span className="thx-small">The certificate unlocks when nothing is left to must-fix.</span>
              )}
            </div>
          </section>
        )}

        {fixOpen && rep && (
          <FixBox
            mode={mode}
            result={result}
            onClose={() => setFixOpen(false)}
            onFixed={async (r) => {
              setFixOpen(false);
              const n = await manuscriptApi.getCheck(mode, r.checkId);
              setResult({ ...n, previousScore: rep.score });
              setErr("");
            }}
          />
        )}

        {history.length > 0 && !rep && (
          <section className="thx-card">
            <strong>Your checks</strong>
            <ul className="thx-history">
              {history.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => run("open", async () => setResult(await manuscriptApi.getCheck(mode, h.id)))}>
                    <b>{h.score}%</b>
                    <span>{h.fileName}</span>
                    <em>
                      {h.journal} · {day(h.createdAt)} · {h.must} must fix
                    </em>
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}

const Num = ({ label, v, on }) => (
  <label className="thx-f">
    <span>{label}</span>
    <input type="number" min={0} value={v ?? ""} onChange={(e) => on(e.target.value)} placeholder="no limit" />
  </label>
);

function FixBox({ mode, result, onClose, onFixed }) {
  const items = result.report.groups.flatMap((g) => g.items).filter((i) => i.level === "format" && i.fix);
  const kinds = [...new Set(items.map((i) => i.fix))];
  const [on, setOn] = useState(new Set(kinds));
  const [tracked, setTracked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  return (
    <div className="thx-modal" role="dialog" aria-modal="true" aria-label="Fix formatting">
      <div className="thx-modal-box">
        <div className="thx-top">
          <div className="thx-what">
            <strong>Fix {items.length} formatting {items.length === 1 ? "problem" : "problems"}</strong>
            <span>{result.fileName} · your words are never changed</span>
          </div>
          <button className="thx-x" onClick={onClose} aria-label="Close">
            ✕
          </button>
        </div>
        <ul className="thx-fixlist">
          {kinds.map((k) => (
            <li key={k}>
              <label>
                <input type="checkbox" checked={on.has(k)} onChange={(e) => setOn((s) => { const n = new Set(s); e.target.checked ? n.add(k) : n.delete(k); return n; })} />
                <div>
                  <div>{FIXES[k] || k}</div>
                  <div className="thx-w">{items.filter((i) => i.fix === k).map((i) => i.title).join(" · ")}</div>
                </div>
              </label>
            </li>
          ))}
        </ul>
        <label className="thx-tick">
          <input type="checkbox" checked={tracked} onChange={(e) => setTracked(e.target.checked)} />
          <span>Show the fixes as tracked changes</span>
        </label>
        <p className="thx-small">Varsitor doesn't keep your file, so choose it again: the same file you checked ({result.fileName}).</p>
        {err && <p className="thx-err">{err}</p>}
        <div className="thx-actions" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          <label className={"btn primary" + (busy || !on.size ? " is-busy" : "")}>
            {busy ? "Making the corrected copy…" : "Make corrected copy"}
            <input
              type="file"
              accept=".docx"
              hidden
              onChange={async (e) => {
                const f = e.target.files?.[0];
                e.target.value = "";
                if (!f) return;
                setBusy(true);
                setErr("");
                try {
                  await onFixed(await manuscriptApi.fix(mode, result.id, f, [...on], tracked));
                } catch (x) {
                  setErr(x.message);
                } finally {
                  setBusy(false);
                }
              }}
            />
          </label>
        </div>
      </div>
    </div>
  );
}
