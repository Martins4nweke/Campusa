// Manuscript checker (2026-11-23), under Tools. Find the target journal, review the requirements read from its author
// guidelines (and correct them), download the author-guide summary, then check the Word manuscript: report, Fix
// (corrected copy, optionally as tracked changes) and a pre-submission certificate once nothing is left to must-fix.
import { useEffect, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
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
const ifOk = (r) => r?.impactFactor?.value != null && /clarivate|journal citation reports|jcr|web of science/i.test(r.impactFactor.source || "");

export default function ManuscriptCheck({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const [how, setHow] = useState("name"); // "name": I know the journal; "topic": find journals for my topic
  const [found, setFound] = useState(null);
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
                  {reqs.impactFactor?.value != null && !ifOk(reqs) && <span className="thx-pill returned">Caution: "{reqs.impactFactor.source || "impact factor"} {reqs.impactFactor.value}" isn't a Clarivate impact factor</span>}
                  {reqs.apc?.amount != null && <span className="thx-pill">Fee {reqs.apc.currency} {reqs.apc.amount}</span>}
                  {reqs.acceptanceRate && <span className="thx-pill">Acceptance {reqs.acceptanceRate}% (stated)</span>}
                  {reqs.sourceUrl && (
                    <a className="thx-small" href={reqs.sourceUrl} target="_blank" rel="noreferrer">
                      Source page ↗
                    </a>
                  )}
                </div>
                <p className="thx-small">Check these against the journal's page. Anything you change applies to your check; you can also suggest the change for everyone.</p>
                <div className="thx-row">
                  <label className="thx-f">
                    <span>Article type</span>
                    <select value={A.name} onChange={(e) => setArt(e.target.value)}>
                      {reqs.articleTypes.map((a) => (
                        <option key={a.name}>{a.name}</option>
                      ))}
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
                  <input type="checkbox" checked={!!A.abstractStructured} onChange={(e) => upA("abstractStructured", e.target.checked)} />
                  <span>Structured abstract</span>
                </label>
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
