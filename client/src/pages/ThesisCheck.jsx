// Thesis format checker (2026-11-23), under My account > Tools. A student (or a staff member, e.g. a supervisor
// checking a draft) chooses their programme's rules, downloads them as a PDF, uploads the Word file and gets a
// report: what must be fixed, what the automatic fix will correct, and where each problem is.
import { useEffect, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { thesisApi } from "../lib/thesisApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";

const LEVEL = { must: "Must fix", format: "Auto-fix", advice: "Advice" };
const when = (d) => new Date(d).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
const day = (d) => new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

export default function ThesisCheck({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [ov, setOv] = useState(null);
  const [err, setErr] = useState("");
  const [setId, setSetId] = useState("");
  const [busy, setBusy] = useState("");
  const [result, setResult] = useState(null); // { id, fileName, createdAt, previousScore, report, label, version }
  const [showHistory, setShowHistory] = useState(false);
  const [fixOpen, setFixOpen] = useState(false);
  const [fixedNote, setFixedNote] = useState("");
  const fileRef = useRef(null);

  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
  }, [who, mode, navigate]);
  function load() {
    return thesisApi
      .overview(mode)
      .then((d) => {
        setOv(d);
        setSetId((cur) => cur || d.defaultSetId || d.sets?.[0]?.id || "");
      })
      .catch((e) => setErr(e.message));
  }
  useEffect(() => {
    load();
  }, [mode]); // eslint-disable-line react-hooks/exhaustive-deps

  function signOut() {
    if (mode === "student") {
      clearStudentSession();
      navigate("/student/login");
    } else {
      clearSession();
      navigate("/staff/login");
    }
  }
  if (!who) return null;
  const set = ov?.sets?.find((s) => s.id === setId);

  async function runCheck(file) {
    if (!file) return;
    setErr("");
    if (!/\.docx$/i.test(file.name)) {
      setErr(/\.pdf$/i.test(file.name) ? "PDFs can't be checked. Upload the Word (.docx) file instead." : "Choose a Word (.docx) file.");
      return;
    }
    setBusy("Checking your file…");
    setFixedNote("");
    try {
      const r = await thesisApi.check(mode, setId, file);
      setResult({ ...r, label: set?.label, version: set?.version });
      load();
      setTimeout(() => document.getElementById("thx-report")?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  async function openCheck(id) {
    setErr("");
    setFixedNote("");
    try {
      const r = await thesisApi.getCheck(mode, id);
      const idx = ov.history.findIndex((h) => h.id === id);
      const prev = ov.history.slice(idx + 1).find((h) => h.ruleSetId === r.ruleSetId);
      setResult({ ...r, previousScore: prev ? prev.score : null });
      setShowHistory(false);
    } catch (e) {
      setErr(e.message);
    }
  }
  async function pdf(fn) {
    setErr("");
    try {
      await fn();
    } catch (e) {
      setErr(e.message);
    }
  }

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
          <button className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      <div className="subx thx">
        <span className="subx-kicker">
          <Link to={mode === "staff" ? "/staff/tools" : "/student/tools"}>Tools</Link> › Thesis format checker
        </span>
        <h1 className="thx-h">Thesis format checker</h1>
        {err && <p className="thx-err">{err}</p>}
        {!ov && !err && <p className="dash-sub">Loading…</p>}

        {ov && !ov.department && (
          <p className="thx-note">
            {mode === "student"
              ? "Your account isn't linked to a department yet, so there are no thesis rules to check against. Ask your department to add you."
              : "You aren't in a department yet. Ask your HOD or the institution admin to add you to one."}
          </p>
        )}
        {ov?.department && !ov.sets.length && (
          <p className="thx-note">
            {ov.department.name} hasn't published thesis format rules yet.
            {ov.me?.canManage ? (
              <>
                {" "}
                <Link to="/staff/thesis-rules">Set up the rules</Link>.
              </>
            ) : (
              " Your HOD or thesis coordinator sets them up."
            )}
          </p>
        )}

        {set && (
          <section className="thx-card">
            <div className="thx-top">
              <div className="thx-what">
                {ov.sets.length > 1 ? (
                  <select value={setId} onChange={(e) => setSetId(e.target.value)} aria-label="Which rules">
                    {ov.sets.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.label}
                      </option>
                    ))}
                  </select>
                ) : (
                  <strong>{set.label}</strong>
                )}
                <span>
                  {ov.department.name} · version {set.version} · approved by {set.publishedBy} · {day(set.publishedAt)}
                </span>
              </div>
              <div className="thx-actions">
                <button className="btn" onClick={() => pdf(() => thesisApi.rulesPdf(mode, set.id))}>
                  Download rules (PDF)
                </button>
                <label className={"btn primary" + (busy ? " is-busy" : "")}>
                  {busy || (result ? "Check a new file" : "Check my Word file")}
                  <input ref={fileRef} type="file" accept=".docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document" hidden disabled={!!busy} onChange={(e) => runCheck(e.target.files?.[0])} />
                </label>
              </div>
            </div>
            <p className="thx-small">
              Upload the Word (.docx) file. Your file isn't kept: Varsitor reads it, makes the report and saves only the report. No AI is used, so the
              same file always gets the same report.
              {ov.me?.canManage && (
                <>
                  {" "}
                  <Link to="/staff/thesis-rules">Change the department's rules</Link>.
                </>
              )}
            </p>
          </section>
        )}

        {rep && (
          <section id="thx-report" className="thx-card">
            <div className="thx-metrics">
              <div className="thx-metric">
                <span>Compliance</span>
                <b>{rep.score}%</b>
                {result.previousScore != null && result.previousScore !== rep.score && (
                  <em className={rep.score > result.previousScore ? "up" : "down"}>
                    {rep.score > result.previousScore ? "up" : "down"} from {result.previousScore}%
                  </em>
                )}
              </div>
              <div className="thx-metric">
                <span>Must fix</span>
                <b className="must">{rep.counts.must}</b>
                <em>only you can fix these</em>
              </div>
              <div className="thx-metric">
                <span>Auto-fixable</span>
                <b className="format">{rep.counts.format}</b>
                <em>fonts, spacing, margins, captions</em>
              </div>
              <div className="thx-metric">
                <span>File</span>
                <b className="file">{result.fileName}</b>
                <em>checked {when(result.createdAt)}</em>
              </div>
            </div>
            <p className="thx-small">
              About {rep.stats.pages} pages · {rep.stats.words.toLocaleString("en")} words in {rep.stats.chapters.length} chapters · {rep.stats.tables} tables ·{" "}
              {rep.stats.figures} figures · {rep.stats.references} references. Page numbers are estimates: Word works out the exact pages on screen.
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
                        <div className="thx-w">
                          {it.where.map((w) => w.label + (w.page ? `, about page ${w.page}` : "")).join(" · ")}
                          {it.more ? ` · and ${it.more} more` : ""}
                        </div>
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

            {rep.uncertain?.length > 0 && (
              <details className="thx-group">
                <summary>
                  <span>Lines treated as headings</span>
                  <span className="thx-sum">
                    <i>{rep.uncertain.length}</i>
                  </span>
                </summary>
                <p className="thx-small">
                  These lines don't use Word's heading styles, so Varsitor treated them as headings because they're bold, in capitals or larger. If one
                  isn't a heading, ignore the heading checks for it. Using Word's Heading 1, 2 and 3 styles avoids this.
                </p>
                <ul className="thx-plain">
                  {rep.uncertain.map((u, k) => (
                    <li key={k}>
                      {u.text} <span>({u.label}{u.page ? `, about page ${u.page}` : ""})</span>
                    </li>
                  ))}
                </ul>
              </details>
            )}

            {fixedNote && <p className="thx-note ok">{fixedNote}</p>}
            {rep.counts.format > 0 && (
              <div className="thx-final">
                <div>
                  <strong>Fix {rep.counts.format} formatting {rep.counts.format === 1 ? "problem" : "problems"}</strong>
                  <span>Varsitor makes a corrected copy of your file. Your words are never changed.</span>
                </div>
                <button className="btn primary" onClick={() => setFixOpen(true)}>
                  Fix the auto-fixable
                </button>
              </div>
            )}
            {mode === "student" && <FinalBox result={result} onDone={(finalAt) => (setResult((r) => ({ ...r, finalAt, review: null })), load())} setErr={setErr} />}
            <div className="thx-actions bottom">
              <button className="btn" onClick={() => pdf(() => thesisApi.reportPdf(mode, result.id))}>
                Download report (PDF)
              </button>
              {ov?.history?.length > 1 && (
                <button className="btn" onClick={() => setShowHistory((s) => !s)} aria-expanded={showHistory}>
                  Check history
                </button>
              )}
            </div>
          </section>
        )}

        {fixOpen && rep && (
          <FixDialog
            mode={mode}
            result={result}
            onClose={() => setFixOpen(false)}
            onFixed={async (r, tracked) => {
              setFixOpen(false);
              const prevScore = rep.score;
              const n = await thesisApi.getCheck(mode, r.checkId);
              setResult({ ...n, previousScore: prevScore });
              const total = Object.values(r.done || {}).reduce((a, b) => a + b, 0);
              setFixedNote(
                `Corrected copy downloaded: ${r.name} (${total} changes). It has been checked: ${n.report.score}%. Use this file from now on.` +
                  (tracked ? " Open it in Word and accept the changes (Review › Accept › Accept All Changes); until then they count as tracked changes." : "") +
                  (r.notes?.length ? " Still to do in Word: " + r.notes.join(" ") : "")
              );
              load();
            }}
          />
        )}

        {(showHistory || (!rep && ov?.history?.length > 0)) && (
          <section className="thx-card">
            <strong>Your checks</strong>
            <ul className="thx-history">
              {ov.history.map((h) => (
                <li key={h.id}>
                  <button type="button" onClick={() => openCheck(h.id)}>
                    <b>{h.score}%</b>
                    <span>{h.fileName}</span>
                    <em>
                      {h.label} v{h.version} · {when(h.createdAt)} · {h.must} must fix
                    </em>
                    {h.finalAt && <i className={"thx-pill " + (h.review?.status || "final")}>{h.review?.status === "confirmed" ? "Confirmed" : h.review?.status === "returned" ? "Returned" : "Final submission"}</i>}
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

// The student hands in this checked file as final. Allowed once nothing is left to "must fix"; the department's
// thesis coordinator (or HOD) then confirms it, or returns it with a note.
function FinalBox({ result, onDone, setErr }) {
  const [busy, setBusy] = useState(false);
  const must = result.report.counts.must;
  if (result.review?.status === "confirmed")
    return (
      <div className="thx-final ok">
        <div>
          <strong>Final submission confirmed</strong>
          <span>
            By {result.review.by} on {day(result.review.at)}. Your compliance certificate is ready; its QR code lets anyone check that it's genuine.
          </span>
        </div>
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            setErr("");
            setBusy(true);
            try {
              await thesisApi.certificate("student", result.id);
            } catch (e) {
              setErr(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Making it…" : "Download certificate"}
        </button>
      </div>
    );
  if (result.review?.status === "returned")
    return (
      <p className="thx-note">
        Returned by {result.review.by} on {day(result.review.at)}: {result.review.note} Make the changes, check the new file and submit it as final.
      </p>
    );
  if (result.finalAt)
    return (
      <p className="thx-note soft">
        Submitted as your final version on {day(result.finalAt)}. Hand in exactly this file: your thesis coordinator can confirm that the copy you hand in is the
        same one checked here.
      </p>
    );
  return (
    <div className="thx-final">
      <div>
        <strong>Final submission</strong>
        <span>
          {must
            ? `Fix the ${must} must-fix ${must === 1 ? "item" : "items"} and check the file again before you can submit it as final.`
            : "Nothing left to must-fix. When this is the version you'll hand in, submit it as final so your thesis coordinator can confirm it."}
        </span>
      </div>
      {!must && (
        <button
          className="btn primary"
          disabled={busy}
          onClick={async () => {
            if (!window.confirm(`Submit "${result.fileName}" as your final version? Hand in exactly this file.`)) return;
            setBusy(true);
            setErr("");
            try {
              const r = await thesisApi.submitFinal(result.id);
              onDone(r.finalAt);
            } catch (e) {
              setErr(e.message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {busy ? "Submitting…" : "Submit as final"}
        </button>
      )}
    </div>
  );
}

const FIX_LABEL = {
  page: "Margins and paper size",
  pagenum: "Page numbers",
  body: "Body text",
  headings: "Headings",
  tables: "Text in tables",
  labels: "Chapter labels",
  captions: "Captions",
  refs: "Reference list",
  highlight: "Highlighting",
  empty: "Empty headings",
  toc: "Table of contents (Word updates it when you open the file)",
};

// "Fix the auto-fixable": lists the formatting problems by kind (each can be unticked), then asks for the same Word
// file again (nothing is kept on Varsitor) and downloads the corrected copy.
function FixDialog({ mode, result, onClose, onFixed }) {
  const items = result.report.groups.flatMap((g) => g.items).filter((i) => i.level === "format");
  const byFix = new Map();
  const inWord = [];
  for (const it of items) {
    if (it.fix === undefined) continue;
    if (!it.fix) inWord.push(it);
    else byFix.set(it.fix, [...(byFix.get(it.fix) || []), it]);
  }
  const old = items.length > 0 && items.every((i) => i.fix === undefined);
  const [on, setOn] = useState(() => new Set(byFix.keys()));
  const [tracked, setTracked] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const fileRef = useRef(null);
  const must = result.report.counts.must;

  async function go(file) {
    if (!file) return;
    setErr("");
    setBusy(true);
    try {
      const r = await thesisApi.fix(mode, result.id, file, [...on], tracked);
      await onFixed(r, tracked);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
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
        {old ? (
          <p className="thx-note">This report was made before the Fix button existed. Check the file again, then click Fix.</p>
        ) : (
          <>
            <ul className="thx-fixlist">
              {[...byFix.entries()].map(([k, list]) => (
                <li key={k}>
                  <label>
                    <input
                      type="checkbox"
                      checked={on.has(k)}
                      onChange={(e) =>
                        setOn((s) => {
                          const n = new Set(s);
                          e.target.checked ? n.add(k) : n.delete(k);
                          return n;
                        })
                      }
                    />
                    <div>
                      <div>{FIX_LABEL[k] || k}</div>
                      <div className="thx-w">{list.map((i) => i.title).join(" · ")}</div>
                    </div>
                  </label>
                </li>
              ))}
              {inWord.map((it, k) => (
                <li key={"w" + k} className="off">
                  <label>
                    <input type="checkbox" disabled />
                    <div>
                      <div>{it.title}</div>
                      <div className="thx-w">{/contents/i.test(it.title) ? "Typed by hand, so it can't be updated. In Word: References › Table of Contents." : "This one has to be done in Word."}</div>
                    </div>
                    <span className="thx-tag format">In Word</span>
                  </label>
                </li>
              ))}
            </ul>
            <label className="thx-tick">
              <input type="checkbox" checked={tracked} onChange={(e) => setTracked(e.target.checked)} />
              <span>Show the fixes as tracked changes, so you or your supervisor can review each one in Word</span>
            </label>
            {must > 0 && <p className="thx-small">Still yours to fix: {must} must-fix {must === 1 ? "item" : "items"}.</p>}
            <p className="thx-small">Varsitor doesn't keep your file, so you'll be asked to choose it again: the same file you checked ({result.fileName}).</p>
            {err && <p className="thx-err">{err}</p>}
          </>
        )}
        <div className="thx-actions" style={{ justifyContent: "flex-end" }}>
          <button className="btn" onClick={onClose}>
            Cancel
          </button>
          {!old && (
            <label className={"btn primary" + (busy || !on.size ? " is-busy" : "")}>
              {busy ? "Making the corrected copy…" : "Make corrected copy"}
              <input ref={fileRef} type="file" accept=".docx" hidden disabled={busy || !on.size} onChange={(e) => go(e.target.files?.[0])} />
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
