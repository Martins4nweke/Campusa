// Sam (2026-11-24), Tools > Sam: the reference checker. Paste a reference list or upload the Word file; every reference
// is looked up in Crossref and PubMed (in batches, with progress): does it exist, are its details right, has it been
// retracted, is it listed twice. The correct version in APA 7, Vancouver or Harvard, a Word file of the corrected list
// and a CSV report. A Word file also gets the citation checks (every citation in the list, every reference cited).
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { samApi } from "../lib/samApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";
import "./Sam.css";

const VERSION = "1.0";
const STYLES = [
  ["APA7", "APA 7"],
  ["Vancouver", "Vancouver"],
  ["Harvard", "Harvard"],
];
const STATUS = {
  retracted: ["Retracted", "bad"],
  notfound: ["Not found", "bad"],
  differs: ["Details differ", "warn"],
  verified: ["Verified", "ok"],
  unchecked: ["Website: not checked", "grey"],
  error: ["Couldn't check", "grey"],
};
const ORDER = ["retracted", "notfound", "differs", "verified", "unchecked", "error"];
const BATCH = 10;

export default function Sam({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [how, setHow] = useState("paste");
  const [text, setText] = useState("");
  const [file, setFile] = useState(null);
  const [style, setStyle] = useState("APA7");
  const [entries, setEntries] = useState(null);
  const [citations, setCitations] = useState(null);
  const [results, setResults] = useState({});
  const [prog, setProg] = useState(null);
  const [filter, setFilter] = useState("attention");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const stop = useRef(false);
  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
    return () => (stop.current = true);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who) return null;

  const check = async () => {
    setErr("");
    setResults({});
    setCitations(null);
    setEntries(null);
    stop.current = false;
    setBusy("check");
    try {
      const d = how === "file" ? await samApi.splitFile(mode, file, style) : await samApi.split(mode, text);
      setEntries(d.entries);
      setCitations(d.citations || null);
      const all = {};
      for (let k = 0; k < d.entries.length; k += BATCH) {
        if (stop.current) break;
        setProg({ done: k, of: d.entries.length });
        const part = d.entries.slice(k, k + BATCH);
        try {
          const r = await samApi.verify(mode, part.map((e) => ({ i: e.i, raw: e.raw })), style);
          for (const x of r.results) all[x.i] = x;
        } catch (e) {
          for (const x of part) all[x.i] = { i: x.i, raw: x.raw, status: "error", issues: [], notes: [e.message] };
        }
        setResults({ ...all });
      }
    } catch (e) {
      setErr(e.message);
    } finally {
      setProg(null);
      setBusy("");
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
          <Link to={mode === "staff" ? "/staff/tools" : "/student/tools"}>Tools</Link> › Sam
        </span>
        <h1 className="thx-h">Sam</h1>
        <p className="thx-small">Sam version {VERSION} · Reference checker: every reference looked up in Crossref and PubMed. Is it real, are its details right, has it been retracted?</p>

        <section className="thx-card">
          <div className="sam-tabs" role="tablist">
            <button role="tab" aria-selected={how === "paste"} className={how === "paste" ? "on" : ""} onClick={() => setHow("paste")}>
              Paste the reference list
            </button>
            <button role="tab" aria-selected={how === "file"} className={how === "file" ? "on" : ""} onClick={() => setHow("file")}>
              Upload the Word file
            </button>
          </div>
          {how === "paste" ? (
            <label className="thx-f">
              <span>One reference per line, or a numbered list</span>
              <textarea className="sam-paste" rows={9} value={text} onChange={(e) => setText(e.target.value)} placeholder={"Okafor, C., & Bello, M. (2021). Effect of aerobic exercise on blood pressure… BMC Public Health, 21(1), 1234. https://doi.org/…\n2. Zhang J, Yu KF. What's the relative risk? JAMA. 1998;280(19):1690-1."} />
            </label>
          ) : (
            <label className="thx-f">
              <span>Thesis, proposal or manuscript (.docx). Sam reads the reference list and also checks the citations in the text. For a PDF, copy the list and paste it.</span>
              <input type="file" accept=".docx" onChange={(e) => setFile(e.target.files?.[0] || null)} />
            </label>
          )}
          <div className="thx-row" style={{ alignItems: "flex-end" }}>
            <label className="thx-f" style={{ maxWidth: 220 }}>
              <span>Reference style</span>
              <select value={style} onChange={(e) => setStyle(e.target.value)}>
                {STYLES.map(([k, l]) => (
                  <option key={k} value={k}>
                    {l}
                  </option>
                ))}
              </select>
            </label>
            <div className="thx-actions">
              <button className="btn primary" disabled={!!busy || (how === "paste" ? !text.trim() : !file)} onClick={check}>
                {busy ? (prog ? `Checking ${prog.done + 1}–${Math.min(prog.done + BATCH, prog.of)} of ${prog.of}…` : "Reading…") : "Check references"}
              </button>
              {busy && prog && (
                <button className="btn" onClick={() => (stop.current = true)}>
                  Stop
                </button>
              )}
            </div>
          </div>
          {prog && (
            <div className="sam-bar" aria-hidden="true">
              <div style={{ width: `${Math.round((100 * prog.done) / prog.of)}%` }} />
            </div>
          )}
          <p className="thx-small">Only the reference text is sent to Crossref and PubMed, never your document. Books, theses, reports and some local journals are often not in these databases: Sam marks them "not found" for you to check by hand, never "fake".</p>
          {err && <p className="thx-err">{err}</p>}
        </section>

        {entries && <Report mode={mode} entries={entries} results={results} citations={citations} style={style} filter={filter} setFilter={setFilter} running={!!busy} />}
      </div>
    </div>
  );
}

function Report({ mode, entries, results, citations, style, filter, setFilter, running }) {
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const list = entries.map((e) => results[e.i] || { ...e, status: "pending", issues: [], notes: [] });
  const dups = useMemo(() => {
    const seen = new Map();
    const out = new Map();
    for (const r of list) {
      const k = r.record?.doi || (r.record?.pmid ? "pm" + r.record.pmid : null);
      if (!k) continue;
      if (seen.has(k)) out.set(r.i, seen.get(k));
      else seen.set(k, r.i);
    }
    return out;
  }, [results]); // eslint-disable-line react-hooks/exhaustive-deps
  const count = (s) => list.filter((r) => r.status === s).length;
  const label = (r) => (r.n ? `[${r.n}]` : `${entries.findIndex((e) => e.i === r.i) + 1}.`);
  const shown = list.filter((r) => (filter === "all" ? true : filter === "attention" ? ["retracted", "notfound", "differs", "error"].includes(r.status) || dups.has(r.i) : filter === "dup" ? dups.has(r.i) : r.status === filter));
  const done = list.filter((r) => r.status !== "pending").length;

  const csv = () => {
    const q = (s) => `"${String(s ?? "").replace(/"/g, '""')}"`;
    const rows = [["No", "Reference as written", "Status", "Found by", "Problems", "Notes", `Correct version (${style})`, "DOI", "PMID"]];
    for (const r of list)
      rows.push([label(r), r.raw, STATUS[r.status]?.[0] || r.status, r.how || "", (r.issues || []).map((x) => `${x.field}: ${x.should ? `should be ${x.should}` : ""}${x.text ? ` ${x.text}` : ""}`).join(" | "), [...(r.notes || []), dups.has(r.i) ? `Duplicate of ${label(list.find((x) => x.i === dups.get(r.i)))}` : ""].filter(Boolean).join(" | "), r.formatted?.[style]?.text || "", r.record?.doi || "", r.record?.pmid || ""]);
    const blob = new Blob(["﻿" + rows.map((x) => x.map(q).join(",")).join("\r\n")], { type: "text/csv;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = "Sam reference report.csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  };
  const word = async () => {
    setErr("");
    try {
      // corrected where Sam found the record; as written otherwise. Duplicates listed once.
      const items = list.filter((r) => !dups.has(r.i)).map((r) => (r.formatted?.[style] ? { parts: r.formatted[style].parts } : { text: r.raw.replace(/^\s*(\[\d+\]|\d+[.)])\s*/, "") }));
      await samApi.word(mode, items, style);
      setMsg("Downloaded. Not-found references are kept as you wrote them; duplicates are listed once.");
    } catch (e) {
      setErr(e.message);
    }
  };

  return (
    <>
      <section className="thx-card">
        <strong>
          {list.length} reference{list.length === 1 ? "" : "s"}
          {running ? ` · ${done} checked` : ""}
        </strong>
        <div className="sam-tiles">
          {ORDER.filter((s) => count(s) || ["verified", "differs", "notfound", "retracted"].includes(s)).map((s) => (
            <button key={s} className={`sam-tile ${STATUS[s][1]}${filter === s ? " on" : ""}`} onClick={() => setFilter(s)}>
              <b>{count(s)}</b>
              <span>{STATUS[s][0]}</span>
            </button>
          ))}
          <button className={`sam-tile warn${filter === "dup" ? " on" : ""}`} onClick={() => setFilter("dup")}>
            <b>{dups.size}</b>
            <span>Listed twice</span>
          </button>
        </div>
        <div className="sam-filters">
          <span className="thx-small">Show:</span>
          {[
            ["attention", "Needs attention"],
            ["all", "All"],
          ].map(([k, l]) => (
            <button key={k} className={"btn small" + (filter === k ? " primary" : "")} onClick={() => setFilter(k)}>
              {l}
            </button>
          ))}
          <span style={{ flex: 1 }} />
          <button className="btn small" disabled={running} onClick={word}>
            Corrected list (Word)
          </button>
          <button className="btn small" disabled={running} onClick={csv}>
            Report (CSV)
          </button>
        </div>
        {msg && <p className="thx-small" style={{ color: "#154f3b" }}>{msg}</p>}
        {err && <p className="thx-err">{err}</p>}
      </section>

      {citations && (
        <section className="thx-card">
          <strong>Citations in the text</strong>
          {citations.length ? (
            <ul className="sam-cites">
              {citations.map((c, k) => (
                <li key={k}>
                  <b>{c.title}</b>
                  {c.detail && <div className="thx-small">{c.detail}</div>}
                </li>
              ))}
            </ul>
          ) : (
            <p className="thx-small">Every citation is in the reference list, and every reference is cited.</p>
          )}
        </section>
      )}

      <section className="thx-card">
        {!shown.length ? (
          <p className="thx-small">{running ? "Checking…" : filter === "attention" ? "Nothing needs attention." : "None."}</p>
        ) : (
          <ol className="sam-list">
            {shown.map((r) => (
              <Ref key={r.i} r={r} n={label(r)} style={style} dup={dups.has(r.i) ? label(list.find((x) => x.i === dups.get(r.i))) : null} />
            ))}
          </ol>
        )}
      </section>

      <section className="thx-card">
        <strong>How to report it</strong>
        <p className="sp-para">References were checked against Crossref and PubMed with Sam {VERSION} (Varsitor) for existence, bibliographic accuracy and retraction.</p>
        <p className="thx-small">Sam compares the authors, year, title, journal, volume, pages and DOI with the published record; retractions come from Crossref (including Retraction Watch) and PubMed. A reference Sam can't find isn't necessarily wrong: check it by hand.</p>
      </section>
    </>
  );
}

function Ref({ r, n, style, dup }) {
  const [copied, setCopied] = useState(false);
  const st = STATUS[r.status] || ["Checking…", "grey"];
  const fixed = r.formatted?.[style];
  return (
    <li className={`sam-ref ${st[1]}`}>
      <div className="sam-ref-head">
        <span className="sam-n">{n}</span>
        <span className={`sam-tag ${st[1]}`}>{st[0]}</span>
        {dup && <span className="sam-tag warn">Duplicate of {dup}</span>}
        {r.how && <span className="thx-small">found by {r.how}</span>}
      </div>
      <div className="sam-raw">{String(r.raw).replace(/^\s*(\[\d+\]|\d+[.)])\s*/, "")}</div>
      {r.issues?.length > 0 && (
        <table className="sam-issues">
          <tbody>
            {r.issues.map((x, k) => (
              <tr key={k}>
                <th>{x.field}</th>
                <td>
                  {x.have && <span className="sam-have">{x.have}</span>}
                  {x.should && (
                    <>
                      {x.have ? " → " : "Should be "}
                      <span className="sam-should">{x.should}</span>
                    </>
                  )}
                  {x.text && <div className="thx-small">{x.text}</div>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {r.notes?.map((x, k) => (
        <p key={k} className={"thx-small" + (r.status === "retracted" && k === 0 ? " sam-alert" : "")}>
          {x}
        </p>
      ))}
      {fixed && r.status !== "verified" && (
        <div className="sam-fixed">
          <span className="thx-small">Correct version ({style === "APA7" ? "APA 7" : style}):</span>
          <div>
            {fixed.parts.map((p, k) => (p.i ? <i key={k}>{p.t}</i> : <span key={k}>{p.t}</span>))}
          </div>
          <button className="btn small" onClick={() => (navigator.clipboard?.writeText(fixed.text), setCopied(true), setTimeout(() => setCopied(false), 1500))}>
            {copied ? "Copied" : "Copy"}
          </button>
        </div>
      )}
      {r.record?.doi && (
        <a className="thx-small" href={`https://doi.org/${r.record.doi}`} target="_blank" rel="noreferrer">
          Open the paper (doi.org)
        </a>
      )}
    </li>
  );
}
