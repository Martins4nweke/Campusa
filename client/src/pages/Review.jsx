// Jesse, a review workspace (2026-11-24), Tools > Jesse: systematic review screening (package 1).
// A review has a lead (its creator, plus anyone invited as lead) and reviewers (invited with a code). The lead imports
// the search results (one file per database; the browser reads the file and sends it in parts), duplicates are removed
// automatically, then reviewers screen titles/abstracts and full texts, blind to each other by default. Disagreements go
// to Conflicts for a lead. Overview shows progress, Cohen's kappa and the PRISMA 2020 flow diagram (SVG/PNG download);
// Write-up gives the methods and results wording. The server checks every permission again; the tabs only follow.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { reviewApi, saveBlob } from "../lib/reviewApi.js";
import { parseReferences, parts, FORMAT_NAMES } from "../lib/reviewImport.js";
import { FullTextPanel, Extraction, RiskOfBias, ExtractionSettings, ROB_GUIDE, AuthorRequests } from "./ReviewMore.jsx";
import { reviewApi as _api } from "../lib/reviewApi.js";
import { Harmonise } from "./ReviewHarmonise.jsx";
import { Analysis } from "./ReviewAnalysis.jsx";
import { Certainty, Report, REVIEW_TYPES, TYPE_NOTE, tabShown } from "./ReviewReport.jsx";
import { DuplicatesPanel } from "./ReviewDups.jsx";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";
import "./Review.css";

// How the tool is named in the interface and in write-ups (change here only).
export const TOOL = { name: "Jesse", version: "1.1", what: "a review workspace" };

const TABS = [
  ["overview", "Overview"],
  ["import", "Import"],
  ["ta", "Title & abstract"],
  ["ft", "Full text"],
  ["extract", "Extraction"],
  ["harmonise", "Harmonise"],
  ["analysis", "Analysis"],
  ["rob", "Risk of bias"],
  ["certainty", "Certainty"],
  ["conflicts", "Conflicts"],
  ["records", "Records"],
  ["team", "Team"],
  ["settings", "Settings"],
  ["write", "Write-up"],
  ["report", "Report"],
];
const LEAD_ONLY = ["import", "conflicts", "settings"];
const day = (d) => (d ? new Date(d).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" }) : "");
const n = (x) => (x ?? 0).toLocaleString("en-GB");
const pct = (x) => (x == null ? "–" : `${Math.round(x * 1000) / 10}%`);
const k2 = (x) => (x == null ? "–" : x.toFixed(2));

export default function Review({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [list, setList] = useState(null);
  const [p, setP] = useState(null);
  const [tab, setTab] = useState("overview");
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState("");
  const [nw, setNw] = useState({ title: "", question: "" });
  const [joinCode, setJoinCode] = useState("");

  const loadList = () => reviewApi.list(mode).then((d) => setList(d.projects)).catch((e) => setErr(e.message));
  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
    else loadList();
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
  const open = (id, t) => run("open", async () => (setP(await reviewApi.get(mode, id)), setTab(t || "overview")));
  const lead = p?.role === "lead";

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
          <Link to={mode === "staff" ? "/staff/tools" : "/student/tools"}>Tools</Link> › {TOOL.name}
          {p && (
            <>
              {" "}
              ›{" "}
              <button type="button" className="linkish" onClick={() => (setP(null), loadList())}>
                Your reviews
              </button>
            </>
          )}
        </span>
        <h1 className="thx-h">{p ? p.title : TOOL.name}</h1>
        <p className="thx-small">{p ? [p.question, `You: ${lead ? "review lead" : "reviewer"}`].filter(Boolean).join(" · ") : `${TOOL.name} version ${TOOL.version} · A review workspace: import, duplicates, two-reviewer screening, conflicts, Cohen's kappa and the PRISMA 2020 flow diagram.`}</p>
        {err && <p className="thx-err">{err}</p>}

        {!p && (
          <>
            <section className="thx-card">
              <strong>New review</strong>
              <div className="thx-row">
                <label className="thx-f" style={{ flex: 3 }}>
                  <span>Review title</span>
                  <input value={nw.title} onChange={(e) => setNw({ ...nw, title: e.target.value })} placeholder="Physical activity interventions and blood pressure in adults with hypertension in LMICs" />
                </label>
              </div>
              <label className="thx-f">
                <span>Review question (optional)</span>
                <textarea rows={2} value={nw.question} onChange={(e) => setNw({ ...nw, question: e.target.value })} placeholder="In adults with hypertension in LMICs, do physical activity interventions lower blood pressure compared with usual care?" />
              </label>
              <div className="thx-actions">
                <button className="btn primary" disabled={!nw.title.trim() || !!busy} onClick={() => run("new", async () => (setP(await reviewApi.create(mode, nw)), setTab("settings"), setNw({ title: "", question: "" })))}>
                  Create review
                </button>
              </div>
            </section>
            <section className="thx-card">
              <strong>Join a review</strong>
              <p className="thx-small">Invited as a reviewer? Enter the code the review lead gave you.</p>
              <div className="thx-actions">
                <input className="ms-q" value={joinCode} onChange={(e) => setJoinCode(e.target.value.toUpperCase())} placeholder="REV-XXXX-XXXX" aria-label="Invitation code" />
                <button className="btn" disabled={joinCode.trim().length < 8 || !!busy} onClick={() => run("join", async () => { const r = await reviewApi.join(mode, joinCode); setJoinCode(""); await open(r.reviewId, "ta"); })}>
                  Join
                </button>
              </div>
            </section>
            {list?.length > 0 && (
              <section className="thx-card">
                <strong>Your reviews</strong>
                <ul className="thx-history">
                  {list.map((x) => (
                    <li key={x.id}>
                      <button type="button" onClick={() => open(x.id)}>
                        <b>{x.role === "lead" ? "Lead" : "Rev."}</b>
                        <span>{x.title}</span>
                        <em>{[`${n(x.records)} records`, x.role === "lead" ? null : `lead: ${x.ownerName}`, `created ${day(x.createdAt)}`].filter(Boolean).join(" · ")}</em>
                      </button>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}

        {p && (
          <>
            <div className="jf-tabs" role="tablist" style={{ flexWrap: "wrap" }}>
              {TABS.filter(([k]) => (lead || !LEAD_ONLY.includes(k)) && tabShown(p.settings?.reviewType, k)).map(([k, l]) => (
                <button key={k} role="tab" aria-selected={tab === k} className={tab === k ? "on" : ""} onClick={() => setTab(k)}>
                  {l}
                </button>
              ))}
            </div>
            {tab === "overview" && <Overview mode={mode} p={p} go={setTab} />}
            {tab === "import" && <Import mode={mode} p={p} />}
            {(tab === "ta" || tab === "ft") && <Screen key={tab} mode={mode} p={p} stage={tab} />}
            {tab === "extract" && <Extraction mode={mode} p={p} />}
            {tab === "rob" && <RiskOfBias mode={mode} p={p} go={setTab} />}
            {tab === "harmonise" && <Harmonise mode={mode} p={p} setP={setP} go={setTab} />}
            {tab === "analysis" && <Analysis mode={mode} p={p} />}
            {tab === "conflicts" && <Conflicts mode={mode} p={p} />}
            {tab === "records" && <Records mode={mode} p={p} />}
            {tab === "team" && <Team mode={mode} p={p} />}
            {tab === "settings" && <Settings mode={mode} p={p} setP={setP} onDeleted={() => (setP(null), loadList())} />}
            {tab === "write" && <WriteUp mode={mode} p={p} />}
            {tab === "certainty" && <Certainty mode={mode} p={p} go={setTab} />}
            {tab === "report" && <Report mode={mode} p={p} go={setTab} />}
          </>
        )}
      </div>
    </div>
  );
}

// ---------------- overview: progress, agreement, PRISMA, exports
function useStats(mode, p) {
  const [s, setS] = useState(null);
  const [err, setErr] = useState("");
  useEffect(() => {
    reviewApi.stats(mode, p.id).then(setS).catch((e) => setErr(e.message));
  }, [mode, p.id]);
  return [s, err];
}
function Overview({ mode, p, go }) {
  const [s, err] = useStats(mode, p);
  const svgRef = useRef(null);
  const [busy, setBusy] = useState("");
  const [xerr, setXerr] = useState("");
  if (err) return <p className="thx-err">{err}</p>;
  if (!s) return <p className="thx-small">Loading…</p>;
  const f = s.flow;
  const lead = p.role === "lead";
  const dl = async (set, format) => {
    setXerr("");
    setBusy(set + format);
    try {
      await reviewApi.exportFile(mode, p.id, set, format);
    } catch (e) {
      setXerr(e.message);
    } finally {
      setBusy("");
    }
  };
  const svgText = () => new XMLSerializer().serializeToString(svgRef.current);
  const png = () => {
    const img = new Image();
    const url = URL.createObjectURL(new Blob([svgText()], { type: "image/svg+xml" }));
    img.onload = () => {
      const w = svgRef.current.viewBox.baseVal.width * 2.5;
      const h = svgRef.current.viewBox.baseVal.height * 2.5;
      const c = document.createElement("canvas");
      c.width = w;
      c.height = h;
      const g = c.getContext("2d");
      g.fillStyle = "#fff";
      g.fillRect(0, 0, w, h);
      g.drawImage(img, 0, 0, w, h);
      URL.revokeObjectURL(url);
      c.toBlob((b) => saveBlob(b, "PRISMA 2020 flow diagram.png"), "image/png");
    };
    img.src = url;
  };
  const total = f.identified.databases + f.identified.registers + f.identified.other;
  return (
    <>
      {!total && (
        <section className="thx-card">
          <strong>Start here</strong>
          <p className="thx-small">
            {lead ? (
              <>
                1. Set the eligibility criteria and how many reviewers screen each record in <button className="linkish" onClick={() => go("settings")}>Settings</button>. 2. Invite your co-reviewers in <button className="linkish" onClick={() => go("team")}>Team</button>. 3.{" "}
                <button className="linkish" onClick={() => go("import")}>Import</button> the results of each database search (one file per database). Then everyone screens.
              </>
            ) : (
              "The review lead hasn't imported any search results yet."
            )}
          </p>
        </section>
      )}
      <section className="thx-card">
        <strong>Progress</strong>
        <div className="rv-stats">
          <Stat v={total} l="records identified" />
          <Stat v={f.duplicatesRemoved} l="duplicates removed" />
          <Stat v={f.screened} l="screened by title/abstract" />
          <Stat v={f.awaitingScreening} l="still to screen" />
          <Stat v={f.sought} l="at full text" />
          <Stat v={f.awaitingFullText} l="full texts still to decide" />
          <Stat v={f.included} l="studies included" />
          <Stat v={s.agreement.ta.conflicts + s.agreement.ft.conflicts} l="conflicts to resolve" warn={s.agreement.ta.conflicts + s.agreement.ft.conflicts > 0} />
        </div>
        {f.screened > 0 && (
          <div className="rv-bar" title={`${Math.round(((f.screened - f.awaitingScreening) / f.screened) * 100)}% of title/abstract screening done`}>
            <i style={{ width: `${((f.screened - f.awaitingScreening) / f.screened) * 100}%` }} />
          </div>
        )}
        {s.reviewers.length > 0 && (
          <table className="thx-table">
            <thead>
              <tr>
                <th>Reviewer</th>
                <th>Title/abstract votes</th>
                <th>Full-text votes</th>
              </tr>
            </thead>
            <tbody>
              {s.reviewers.map((r) => (
                <tr key={r.name}>
                  <td>{r.name}</td>
                  <td>{n(r.ta)}</td>
                  <td>{n(r.ft)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>
      {s.reviewersPerRecord === 2 && (s.agreement.ta.n > 0 || s.agreement.ft.n > 0) && (
        <section className="thx-card">
          <strong>Agreement between reviewers</strong>
          <table className="thx-table">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Records both screened</th>
                <th>Agreement</th>
                <th>Cohen's kappa</th>
                <th>Strength</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Title & abstract", s.agreement.ta],
                ["Full text", s.agreement.ft],
              ]
                .filter(([, a]) => a.n > 0)
                .map(([l, a]) => (
                  <tr key={l}>
                    <td>{l}</td>
                    <td>{n(a.n)}</td>
                    <td>{pct(a.agreement)}</td>
                    <td>{k2(a.kappa)}</td>
                    <td>{a.label}</td>
                  </tr>
                ))}
            </tbody>
          </table>
          {[...s.agreement.ta.pairs, ...s.agreement.ft.pairs].length > 2 && <p className="thx-small">With more than two reviewers, kappa is worked out on the first two votes of each record; each pair's kappa is in Write-up.</p>}
          <p className="thx-small">"Maybe" counts as include. Strength follows Landis and Koch (1977).</p>
        </section>
      )}
      <AuthorRequests mode={mode} p={p} />
      <section className="thx-card">
        <div className="thx-top">
          <strong>PRISMA 2020 flow diagram</strong>
          <div className="thx-actions">
            <button className="btn small" onClick={() => saveBlob(new Blob([svgText()], { type: "image/svg+xml" }), "PRISMA 2020 flow diagram.svg")}>
              Download SVG
            </button>
            <button className="btn small" onClick={png}>
              Download PNG
            </button>
          </div>
        </div>
        <Prisma flow={f} svgRef={svgRef} />
        <p className="thx-small">
          Based on the PRISMA 2020 flow diagram for new systematic reviews (Page MJ, et al. BMJ 2021;372:n71). Numbers update as screening goes on; boxes show what is still waiting. Add records removed for other reasons (e.g. by automation tools) by hand if you used any.
        </p>
      </section>
      <section className="thx-card">
        <strong>Export</strong>
        <div className="rv-src">
          {[
            ["studies", "Extracted study characteristics"],
            ["outcomes", "Outcome data (one row per outcome, ready for meta-analysis)"],
            ["rob", "Risk-of-bias judgements"],
          ].map(([k, l]) => (
            <Fragmentish key={k}>
              <span>{l}</span>
              <span />
              <button className="btn small" disabled={!!busy} onClick={async () => { setXerr(""); try { await reviewApi.exportExtraction(mode, p.id, k); } catch (e) { setXerr(e.message); } }}>
                CSV
              </button>
              <em />
            </Fragmentish>
          ))}
        </div>
        <p className="thx-small">RIS opens in EndNote, Zotero, Mendeley and RevMan; CSV opens in Excel.</p>
        {xerr && <p className="thx-err">{xerr}</p>}
        <div className="rv-src">
          {[
            ["included", "Included studies"],
            ["fulltext", "Everything that reached full text"],
            ["all", "All records (after duplicates), with decisions"],
            ["duplicates", "Duplicates removed"],
          ].map(([k, l]) => (
            <Fragmentish key={k}>
              <span>{l}</span>
              <button className="btn small" disabled={!!busy} onClick={() => dl(k, "ris")}>
                RIS
              </button>
              <button className="btn small" disabled={!!busy} onClick={() => dl(k, "csv")}>
                CSV
              </button>
              <em />
            </Fragmentish>
          ))}
        </div>
      </section>
    </>
  );
}
const Fragmentish = ({ children }) => <>{children}</>;
const Stat = ({ v, l, warn }) => (
  <div className={"rv-stat" + (warn ? " warn" : "")}>
    <b>{n(v)}</b>
    <span>{l}</span>
  </div>
);

// The PRISMA 2020 diagram (databases and registers), drawn as SVG so it can be downloaded as it is.
function Prisma({ flow: f, svgRef }) {
  const W = 900;
  const LX = 70;
  const LW = 380;
  const RX = 500;
  const RW = 370;
  const line = 17;
  const boxes = [];
  let y = 20;
  const box = (x, w, lines, yy) => {
    const h = 18 + lines.length * line;
    boxes.push({ x, y: yy, w, h, lines });
    return h;
  };
  const wait = (v, what) => (v > 0 ? [{ t: `(${n(v)} ${what})`, grey: true }] : []);
  const srcLines = [
    { t: "Records identified from:", b: true },
    ...(f.identified.bySource.length ? f.identified.bySource.map((s) => ({ t: `  ${s.name}${s.kind === "register" ? " (register)" : s.kind === "other" ? " (other source)" : ""} (n = ${n(s.count)})` })) : [{ t: "  Databases (n = 0)" }]),
    { t: `Databases (n = ${n(f.identified.databases)}); Registers (n = ${n(f.identified.registers)})${f.identified.other ? `; Other (n = ${n(f.identified.other)})` : ""}` },
  ];
  const rows = [];
  const h1 = Math.max(18 + srcLines.length * line, 18 + 4 * line);
  rows.push({ section: "Identification", y, h: h1 });
  box(LX, LW, srcLines, y);
  box(RX, RW, [{ t: "Records removed before screening:", b: true }, { t: `  Duplicate records removed (n = ${n(f.duplicatesRemoved)})` }, { t: "  Marked ineligible by automation tools (n = 0)" }, { t: "  Records removed for other reasons (n = 0)" }], y);
  const arrows = [];
  arrows.push({ x1: LX + LW, y1: y + h1 / 2, x2: RX, y2: y + h1 / 2 });
  y += h1 + 40;
  const sy = y;
  const step = (left, right) => {
    const h = Math.max(18 + left.length * line, 18 + right.length * line);
    arrows.push({ x1: LX + LW / 2, y1: y - 40, x2: LX + LW / 2, y2: y });
    box(LX, LW, left, y);
    box(RX, RW, right, y);
    arrows.push({ x1: LX + LW, y1: y + h / 2, x2: RX, y2: y + h / 2 });
    y += h + 40;
    return h;
  };
  step([{ t: `Records screened (n = ${n(f.screened)})`, b: true }, ...wait(f.awaitingScreening, "still to screen")], [{ t: `Records excluded (n = ${n(f.excludedScreening)})`, b: true }]);
  step([{ t: `Reports sought for retrieval (n = ${n(f.sought)})`, b: true }], [{ t: `Reports not retrieved (n = ${n(f.notRetrieved)})`, b: true }]);
  const reasons = Object.entries(f.excludedFullText);
  const excl = reasons.reduce((a, [, v]) => a + v, 0);
  step([{ t: `Reports assessed for eligibility (n = ${n(f.assessed)})`, b: true }, ...wait(f.awaitingFullText, "still to decide")], [{ t: `Reports excluded (n = ${n(excl)}):`, b: true }, ...(reasons.length ? reasons.map(([r, v]) => ({ t: `  ${r} (n = ${n(v)})` })) : [{ t: "  Reason 1 (n = 0)", grey: true }])]);
  rows.push({ section: "Screening", y: sy, h: y - 40 - sy });
  const iy = y;
  arrows.push({ x1: LX + LW / 2, y1: y - 40, x2: LX + LW / 2, y2: y });
  const ih = box(LX, LW, [{ t: `Studies included in review (n = ${n(f.included)})`, b: true }, { t: `Reports of included studies (n = ${n(f.includedReports ?? f.included)})` }], y);
  rows.push({ section: "Included", y: iy, h: ih });
  const H = iy + ih + 20;
  const fit = (s, w) => (s.length * 6.6 > w - 20 ? s.slice(0, Math.floor((w - 20) / 6.6) - 1) + "…" : s);
  return (
    <div className="rv-prisma-wrap">
      <svg ref={svgRef} xmlns="http://www.w3.org/2000/svg" viewBox={`0 0 ${W} ${H}`} fontFamily="Arial, Helvetica, sans-serif" fontSize="13">
        <rect x="0" y="0" width={W} height={H} fill="#fff" />
        <defs>
          <marker id="rvArrow" viewBox="0 0 10 10" refX="9" refY="5" markerWidth="7" markerHeight="7" orient="auto-start-reverse">
            <path d="M0 0L10 5L0 10z" fill="#333" />
          </marker>
        </defs>
        {rows.map((r) => (
          <g key={r.section}>
            <rect x="12" y={r.y} width="34" height={r.h} rx="6" fill="#a9c6e8" />
            <text x="29" y={r.y + r.h / 2} transform={`rotate(-90 29 ${r.y + r.h / 2})`} textAnchor="middle" dominantBaseline="middle" fontWeight="bold" fill="#1a2b3c">
              {r.section}
            </text>
          </g>
        ))}
        {boxes.map((b, i) => (
          <g key={i}>
            <rect x={b.x} y={b.y} width={b.w} height={b.h} fill="#fff" stroke="#333" />
            {b.lines.map((l, j) => (
              <text key={j} x={b.x + 10} y={b.y + 20 + j * line} fontWeight={l.b ? "bold" : "normal"} fill={l.grey ? "#888" : "#111"} xmlSpace="preserve">
                {fit(l.t, b.w)}
              </text>
            ))}
          </g>
        ))}
        {arrows.map((a, i) => (
          <line key={i} x1={a.x1} y1={a.y1} x2={a.x2} y2={a.y2} stroke="#333" strokeWidth="1.3" markerEnd="url(#rvArrow)" />
        ))}
      </svg>
    </div>
  );
}

// ---------------- import
function Import({ mode, p }) {
  const [sources, setSources] = useState(null);
  const [file, setFile] = useState(null); // { name, format, records }
  const [meta, setMeta] = useState({ name: "", kind: "database", searchedOn: "" });
  const [prog, setProg] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [drag, setDrag] = useState(false);
  const load = () => reviewApi.sources(mode, p.id).then((d) => setSources(d.sources)).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const guess = (name) => {
    const x = name.toLowerCase();
    return [
      ["pubmed", "PubMed"],
      ["medline", "MEDLINE"],
      ["scopus", "Scopus"],
      ["wos", "Web of Science"],
      ["savedrecs", "Web of Science"],
      ["embase", "Embase"],
      ["cinahl", "CINAHL"],
      ["cochrane", "Cochrane CENTRAL"],
      ["ajol", "African Journals Online (AJOL)"],
      ["psycinfo", "APA PsycInfo"],
      ["scholar", "Google Scholar"],
      ["clinicaltrials", "ClinicalTrials.gov"],
      ["pactr", "Pan African Clinical Trials Registry"],
      ["ictrp", "WHO ICTRP"],
    ].find(([k]) => x.includes(k))?.[1];
  };
  const read = async (f) => {
    setErr("");
    setMsg("");
    try {
      const text = await f.text();
      const r = parseReferences(f.name, text);
      if (!r.records.length) throw new Error("No references were found in this file.");
      setFile({ name: f.name, ...r });
      const g = guess(f.name);
      setMeta((m) => ({ ...m, name: m.name || g || "", kind: /ClinicalTrials|Registry|ICTRP/.test(g || "") ? "register" : m.kind }));
    } catch (e) {
      setFile(null);
      setErr(e.message);
    }
  };
  const go = async () => {
    setErr("");
    const ps = parts(file.records);
    let sourceId = null;
    let added = 0;
    let dups = 0;
    let offset = 0;
    try {
      for (let i = 0; i < ps.length; i++) {
        setProg({ done: i, of: ps.length });
        const r = await reviewApi.importPart(mode, p.id, { sourceId, source: { ...meta, filename: file.name }, offset, records: ps[i] });
        sourceId = r.sourceId;
        added += r.added;
        dups += r.duplicates;
        offset += ps[i].length;
      }
      setMsg(`${n(added)} records imported from ${meta.name}; ${n(dups)} were duplicates of records already here and were set aside.`);
      setFile(null);
      setMeta({ name: "", kind: "database", searchedOn: "" });
    } catch (e) {
      setErr(`${e.message}${added ? ` (${n(added)} records were imported before this stopped; remove the source below and import the file again.)` : ""}`);
    } finally {
      setProg(null);
      load();
    }
  };
  return (
    <>
      <section className="thx-card">
        <strong>Import search results</strong>
        <p className="thx-small">
          Import one file per database or register, exactly as exported, so the PRISMA diagram shows each source. Varsitor reads RIS (Scopus, Web of Science, EBSCO/CINAHL, Embase, Cochrane, AJOL, EndNote, Zotero, Mendeley), PubMed/MEDLINE (.nbib or .txt), Web of Science plain text, EndNote (.enw), BibTeX and CSV. The file is read on your device; only the references are sent.
        </p>
        <label
          className={"rv-drop" + (drag ? " on" : "")}
          onDragOver={(e) => (e.preventDefault(), setDrag(true))}
          onDragLeave={() => setDrag(false)}
          onDrop={(e) => {
            e.preventDefault();
            setDrag(false);
            e.dataTransfer.files[0] && read(e.dataTransfer.files[0]);
          }}
        >
          <input type="file" accept=".ris,.nbib,.txt,.ciw,.enw,.bib,.csv,.tsv" style={{ display: "none" }} onChange={(e) => (e.target.files[0] && read(e.target.files[0]), (e.target.value = ""))} />
          {file ? (
            <>
              <b>{file.name}</b>: {n(file.records.length)} references ({FORMAT_NAMES[file.format]}). <u>Choose another file</u>
            </>
          ) : (
            <>
              Drop the exported file here, or <u>choose a file</u>
            </>
          )}
        </label>
        {file && (
          <>
            <div className="thx-row">
              <label className="thx-f" style={{ flex: 2 }}>
                <span>Source name (as in your PRISMA diagram)</span>
                <input value={meta.name} onChange={(e) => setMeta({ ...meta, name: e.target.value })} placeholder="PubMed" />
              </label>
              <label className="thx-f">
                <span>Type</span>
                <select value={meta.kind} onChange={(e) => setMeta({ ...meta, kind: e.target.value })}>
                  <option value="database">Database</option>
                  <option value="register">Trial register</option>
                  <option value="other">Other (citation searching, websites…)</option>
                </select>
              </label>
              <label className="thx-f">
                <span>Date searched</span>
                <input type="date" value={meta.searchedOn} onChange={(e) => setMeta({ ...meta, searchedOn: e.target.value })} />
              </label>
            </div>
            <details>
              <summary className="thx-small">Check the first references</summary>
              <ol className="thx-list">
                {file.records.slice(0, 5).map((r, i) => (
                  <li key={i}>
                    <b>{r.title || "(no title)"}</b>
                    <div className="thx-small">{[r.authors.slice(0, 3).join(", ") + (r.authors.length > 3 ? " et al." : ""), r.year, r.journal, r.doi].filter(Boolean).join(" · ")}</div>
                  </li>
                ))}
              </ol>
            </details>
            <div className="thx-actions">
              <button className="btn primary" disabled={!meta.name.trim() || !!prog} onClick={go}>
                {prog ? `Importing… part ${prog.done + 1} of ${prog.of}` : `Import ${n(file.records.length)} references`}
              </button>
            </div>
          </>
        )}
        {msg && <p className="thx-small" style={{ color: "#154f3b" }}>{msg}</p>}
        {err && <p className="thx-err">{err}</p>}
      </section>
      {sources?.length > 0 && (
        <section className="thx-card">
          <strong>Sources</strong>
          <div className="rv-src">
            {sources.map((s) => (
              <Fragmentish key={s.id}>
                <span>
                  {s.name} <em>{[s.kind !== "database" ? s.kind : null, s.searchedOn ? `searched ${day(s.searchedOn)}` : null, s.filename, `added by ${s.addedBy}`].filter(Boolean).join(" · ")}</em>
                </span>
                <span>{n(s.count)} records</span>
                <em>{n(s.duplicates)} duplicates</em>
                <button
                  className="btn small danger-text"
                  onClick={async () => {
                    if (!window.confirm(`Remove ${s.name} and its ${s.count} records? Any screening votes on them are lost.`)) return;
                    try {
                      await reviewApi.removeSource(mode, p.id, s.id);
                      load();
                    } catch (e) {
                      setErr(e.message);
                    }
                  }}
                >
                  Remove
                </button>
              </Fragmentish>
            ))}
          </div>
          <p className="thx-small">Duplicates are records with the same DOI, or the same title and year, as a record already imported. Check them in Records › Duplicates; a lead can put back any that are separate studies.</p>
        </section>
      )}
      {sources?.length > 0 && <DuplicatesPanel mode={mode} p={p} changed={sources} />}
    </>
  );
}

// ---------------- screening (title/abstract or full text)
function highlighter(inc, exc) {
  const pat = (words) => words.map((w) => w.trim()).filter(Boolean).map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, (m) => (m === "*" ? "\\w*" : "\\" + m)));
  const i = pat(inc);
  const e = pat(exc);
  if (!i.length && !e.length) return (t) => t;
  const all = new RegExp(`\\b(${[...i, ...e].join("|")})`, "gi");
  const isInc = i.length ? new RegExp(`^(${i.join("|")})$`, "i") : null;
  return (text) => {
    if (!text) return text;
    const out = [];
    let last = 0;
    for (const m of text.matchAll(all)) {
      if (m.index > last) out.push(text.slice(last, m.index));
      out.push(
        <mark key={m.index} className={isInc && isInc.test(m[0]) ? "rv-hl-in" : "rv-hl-out"}>
          {m[0]}
        </mark>
      );
      last = m.index + m[0].length;
    }
    out.push(text.slice(last));
    return out;
  };
}
function RecordView({ r, hl }) {
  const links = [r.doi && ["DOI", `https://doi.org/${r.doi}`], r.pmid && ["PubMed", `https://pubmed.ncbi.nlm.nih.gov/${r.pmid}/`], r.url && !r.doi && ["Link", r.url], ["Google Scholar", `https://scholar.google.com/scholar?q=${encodeURIComponent(r.title || "")}`]].filter(Boolean);
  return (
    <>
      <h2 className="rv-rec-title">{hl(r.title || "(no title)")}</h2>
      <div className="rv-meta rv-byline">
        {[r.authors ? r.authors.split("; ").slice(0, 6).join(", ") + (r.authors.split("; ").length > 6 ? " et al." : "") : null, r.year, [r.journal, r.volume && `${r.volume}${r.issue ? `(${r.issue})` : ""}`, r.pages].filter(Boolean).join(" "), r.source && `from ${r.source}`].filter(Boolean).join(" · ")}
        {" · "}
        {links.map(([l, u], i) => (
          <span key={l}>
            {i > 0 && " · "}
            <a href={u} target="_blank" rel="noreferrer">
              {l}
            </a>
          </span>
        ))}
        <span className="rv-no"> · record {r.id}</span>
      </div>
      <p className={"rv-abs" + (r.abstract ? "" : " none")}>{r.abstract ? hl(r.abstract) : "No abstract in the imported file. Decide on the title, or choose Maybe to see the full text."}</p>
      <div className="rv-meta rv-kw">{r.keywords ? <>Keywords: {hl(r.keywords)}</> : null}</div>
    </>
  );
}
function Screen({ mode, p, stage }) {
  const [queue, setQueue] = useState(null);
  const [left, setLeft] = useState(0);
  const [mine, setMine] = useState(0);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [showCrit, setShowCrit] = useState(false);
  const lead = p.role === "lead";
  const s = p.settings;
  const hl = useMemo(() => highlighter(s.highlightInclude || [], s.highlightExclude || []), [s.highlightInclude, s.highlightExclude]);
  const load = (first) =>
    reviewApi
      .next(mode, p.id, stage, first)
      .then((d) => (setQueue(d.records), setLeft(d.left), setMine(d.mine)))
      .catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  const r = queue?.[0];
  const act = async (fn) => {
    if (busy) return;
    setErr("");
    setBusy(true);
    try {
      await fn();
      setReason("");
      setNote("");
      const rest = queue.slice(1);
      setLeft((x) => Math.max(0, x - 1));
      setMine((x) => x + 1);
      if (rest.length) setQueue(rest);
      else await load();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  };
  const vote = (v) => {
    if (stage === "ft" && v === "exclude" && !reason) return setErr("Choose the reason for excluding this report.");
    act(() => reviewApi.vote(mode, p.id, r.id, { stage, vote: v, reason: v === "exclude" ? reason : null, note }));
  };
  const undo = async () => {
    setErr("");
    try {
      const u = await reviewApi.undo(mode, p.id, stage);
      await load(u.recordId);
    } catch (e) {
      setErr(e.message);
    }
  };
  // Keyboard: I include, E exclude, M maybe (title/abstract), U undo. Not while typing in a box.
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (!r || busy || e.ctrlKey || e.metaKey || e.altKey || /^(INPUT|TEXTAREA|SELECT)$/.test(e.target.tagName)) return;
    const k = e.key.toLowerCase();
    if (k === "i") vote("include");
    else if (k === "e" && stage === "ta") vote("exclude");
    else if (k === "m" && stage === "ta") vote("maybe");
    else if (k === "u") undo();
    else return;
    e.preventDefault();
  };
  useEffect(() => {
    const h = (e) => keyRef.current(e);
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  }, []);
  if (!queue) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  const crit = (s.include || s.exclude) && (
    <section className="thx-card">
      <button className="linkish" style={{ alignSelf: "flex-start" }} onClick={() => setShowCrit(!showCrit)}>
        {showCrit ? "Hide" : "Show"} the eligibility criteria
      </button>
      {showCrit && (
        <div className="thx-row" style={{ alignItems: "flex-start" }}>
          {s.include && (
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="sp-h">Include</div>
              <p className="thx-small" style={{ whiteSpace: "pre-line" }}>{s.include}</p>
            </div>
          )}
          {s.exclude && (
            <div style={{ flex: 1, minWidth: 240 }}>
              <div className="sp-h">Exclude</div>
              <p className="thx-small" style={{ whiteSpace: "pre-line" }}>{s.exclude}</p>
            </div>
          )}
        </div>
      )}
    </section>
  );
  return (
    <>
      {crit}
      <section className="thx-card rv-screen">
        <div className="thx-top">
          <strong>{stage === "ta" ? "Title and abstract screening" : "Full-text screening"}</strong>
          <span className="thx-small">
            {n(left)} waiting for you · {n(mine)} done by you{p.settings.reviewersPerRecord === 2 ? " · two reviewers per record" : ""}
            {p.settings.blind ? " · blind" : ""}
          </span>
        </div>
        {!r ? (
          <>
            <p className="thx-small">
              {stage === "ta"
                ? "Nothing waiting for you here. Either everything is screened, the other reviewer still has records to do, or the lead hasn't imported results yet."
                : "No full texts waiting for you. Records reach this stage when they are included (or marked Maybe) at title and abstract."}
            </p>
            {mine > 0 && (
              <div className="thx-actions">
                <button className="btn small" onClick={undo}>
                  Undo my last decision
                </button>
              </div>
            )}
          </>
        ) : (
          <>
            {stage === "ft" && <p className="thx-small">Get the full text (links below, your library, or the authors), read it against the criteria, then decide. Exclusions need a reason; they appear in the PRISMA diagram.</p>}
            <RecordView key={r.id} r={r} hl={hl} />
            {stage === "ft" && <FullTextPanel mode={mode} p={p} recordId={r.id} />}
            <div className="rv-vote">
              <button className="btn inc" onClick={() => vote("include")}>
                Include
              </button>
              {stage === "ta" && (
                <button className="btn" onClick={() => vote("maybe")}>
                  Maybe
                </button>
              )}
              {stage === "ft" && (
                <select value={reason} onChange={(e) => setReason(e.target.value)} aria-label="Reason for excluding">
                  <option value="">Reason for excluding…</option>
                  {s.reasons.map((x) => (
                    <option key={x}>{x}</option>
                  ))}
                </select>
              )}
              <button className="btn exc" onClick={() => vote("exclude")}>
                Exclude
              </button>
              {stage === "ft" && lead && (
                <button className="btn small" title="The full text couldn't be found; it appears in PRISMA as not retrieved." onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ft", decision: "not_retrieved" }))}>
                  Not retrieved
                </button>
              )}
              <button className="btn small" onClick={undo} title="Take back your last decision">
                Undo
              </button>
              <span className="rv-keys">
                <kbd>I</kbd> include{stage === "ta" && (
                  <>
                    {" "}
                    <kbd>M</kbd> maybe <kbd>E</kbd> exclude
                  </>
                )}{" "}
                <kbd>U</kbd> undo
              </span>
            </div>
            <input className="ms-paste" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Note for the team (optional, e.g. 'check: may be a duplicate of the 2019 trial')" />
          </>
        )}
        {err && <p className="thx-err">{err}</p>}
      </section>
    </>
  );
}

// ---------------- conflicts (lead)
function Conflicts({ mode, p }) {
  const [stage, setStage] = useState("ta");
  const [list, setList] = useState(null);
  const [err, setErr] = useState("");
  const [reasons, setReasons] = useState({});
  const hl = useMemo(() => highlighter(p.settings.highlightInclude || [], p.settings.highlightExclude || []), [p.settings]);
  const load = (st = stage) => (setList(null), reviewApi.conflicts(mode, p.id, st).then((d) => setList(d.records)).catch((e) => setErr(e.message)));
  useEffect(() => {
    load(stage);
  }, [stage]); // eslint-disable-line react-hooks/exhaustive-deps
  const decide = async (r, decision) => {
    setErr("");
    if (stage === "ft" && decision === "exclude" && !reasons[r.id]) return setErr(`Choose the reason for excluding record ${r.id}.`);
    try {
      await reviewApi.resolve(mode, p.id, r.id, { stage, decision, reason: reasons[r.id] });
      setList((l) => l.filter((x) => x.id !== r.id));
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <section className="thx-card">
      <div className="thx-top">
        <strong>Conflicts</strong>
        <div className="sp-chips">
          <button className={"sp-chip" + (stage === "ta" ? " on" : "")} onClick={() => setStage("ta")}>
            Title & abstract
          </button>
          <button className={"sp-chip" + (stage === "ft" ? " on" : "")} onClick={() => setStage("ft")}>
            Full text
          </button>
        </div>
      </div>
      <p className="thx-small">Records where the reviewers disagreed (at full text, also when both excluded but for different reasons). Discuss with the reviewers, then decide. Your decision is final unless a lead undoes it in Records.</p>
      {err && <p className="thx-err">{err}</p>}
      {!list ? (
        <p className="thx-small">Loading…</p>
      ) : !list.length ? (
        <p className="thx-small">No conflicts at this stage.</p>
      ) : (
        <ul className="rv-list">
          {list.map((r) => (
            <li key={r.id}>
              <RecordView r={r} hl={hl} />
              <div className="rv-votes">
                {r.votes.map((v, i) => (
                  <span key={i} className={"rv-tag " + (v.vote === "exclude" ? "exc" : "inc")}>
                    {v.name}: {v.vote}
                    {v.reason ? ` (${v.reason})` : ""}
                    {v.note ? ` · "${v.note}"` : ""}
                  </span>
                ))}
              </div>
              <div className="rv-vote">
                <button className="btn inc" onClick={() => decide(r, "include")}>
                  Include
                </button>
                {stage === "ft" && (
                  <select value={reasons[r.id] || ""} onChange={(e) => setReasons({ ...reasons, [r.id]: e.target.value })}>
                    <option value="">Reason for excluding…</option>
                    {p.settings.reasons.map((x) => (
                      <option key={x}>{x}</option>
                    ))}
                  </select>
                )}
                <button className="btn exc" onClick={() => decide(r, "exclude")}>
                  Exclude
                </button>
                {stage === "ft" && (
                  <button className="btn small" onClick={() => decide(r, "not_retrieved")}>
                    Not retrieved
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

// ---------------- records
const FILTER_NAMES = [
  ["all", "All records"],
  ["ta_pending", "Title/abstract: undecided"],
  ["ta_excluded", "Title/abstract: excluded"],
  ["fulltext", "Reached full text"],
  ["ft_pending", "Full text: undecided"],
  ["ft_excluded", "Full text: excluded"],
  ["not_retrieved", "Full text: not retrieved"],
  ["included", "Included"],
  ["duplicates", "Duplicates removed"],
];
const TAG = { include: ["inc", "included"], exclude: ["exc", "excluded"], not_retrieved: ["exc", "not retrieved"] };
function Records({ mode, p }) {
  const [filter, setFilter] = useState("all");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [d, setD] = useState(null);
  const [openId, setOpenId] = useState(null);
  const [err, setErr] = useState("");
  const lead = p.role === "lead";
  const hl = useMemo(() => highlighter(p.settings.highlightInclude || [], p.settings.highlightExclude || []), [p.settings]);
  const load = (pg = page) => reviewApi.records(mode, p.id, filter, q, pg).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    const t = setTimeout(() => (setPage(0), load(0)), q ? 350 : 0);
    return () => clearTimeout(t);
  }, [filter, q]); // eslint-disable-line react-hooks/exhaustive-deps
  const act = async (fn) => {
    setErr("");
    try {
      await fn();
      await load();
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <section className="thx-card">
      <div className="thx-row">
        <label className="thx-f">
          <span>Show</span>
          <select value={filter} onChange={(e) => setFilter(e.target.value)}>
            {FILTER_NAMES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <label className="thx-f" style={{ flex: 2 }}>
          <span>Search title, authors, abstract or DOI</span>
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. walking, Okafor, 10.1186" />
        </label>
      </div>
      {err && <p className="thx-err">{err}</p>}
      {!d ? (
        <p className="thx-small">Loading…</p>
      ) : (
        <>
          <p className="thx-small">
            {n(d.total)} record{d.total === 1 ? "" : "s"}
            {d.total > 50 ? ` · showing ${d.page * 50 + 1}–${Math.min(d.total, d.page * 50 + 50)}` : ""}
          </p>
          <ul className="rv-list">
            {d.records.map((r) => (
              <li key={r.id}>
                <button className="rv-open" onClick={() => setOpenId(openId === r.id ? null : r.id)}>
                  <span className="rv-no">{r.id}</span>
                  <span>
                    <b>{r.title || "(no title)"}</b>
                    <span className="thx-small"> {[r.authors?.split("; ")[0] + (r.authors?.includes(";") ? " et al." : ""), r.year, r.source].filter(Boolean).join(" · ")}</span>
                  </span>
                  <span className="rv-tags">
                    {r.duplicateOf ? (
                      <span className="rv-tag">duplicate of {r.duplicateOf}</span>
                    ) : (
                      <>
                        <span className={"rv-tag " + (r.ta ? TAG[r.ta][0] : "wait")}>T/A: {r.ta ? TAG[r.ta][1] : "undecided"}</span>
                        {r.ta === "include" && (
                          <span className={"rv-tag " + (r.ft ? TAG[r.ft][0] : "wait")}>
                            Full text: {r.ft ? TAG[r.ft][1] : "undecided"}
                            {r.ftReason ? ` (${r.ftReason})` : ""}
                          </span>
                        )}
                      </>
                    )}
                  </span>
                </button>
                {openId === r.id && (
                  <div className="rv-detail">
                    <RecordView r={r} hl={hl} />
                    {r.votes.length > 0 && (
                      <div className="rv-votes">
                        {r.votes.map((v, i) => (
                          <span key={i} className={"rv-tag " + (v.vote === "exclude" ? "exc" : "inc")}>
                            {v.stage === "ta" ? "T/A" : "Full text"} · {v.name}: {v.vote}
                            {v.reason ? ` (${v.reason})` : ""}
                          </span>
                        ))}
                      </div>
                    )}
                    {r.ta === "include" && !r.duplicateOf && <FullTextPanel mode={mode} p={p} recordId={r.id} compact />}
                    {lead && <LeadTools mode={mode} p={p} r={r} act={act} />}
                  </div>
                )}
              </li>
            ))}
          </ul>
          {d.total > 50 && (
            <div className="thx-actions">
              <button className="btn small" disabled={page === 0} onClick={() => (setPage(page - 1), load(page - 1))}>
                Previous
              </button>
              <button className="btn small" disabled={(page + 1) * 50 >= d.total} onClick={() => (setPage(page + 1), load(page + 1))}>
                Next
              </button>
            </div>
          )}
        </>
      )}
    </section>
  );
}
function LeadTools({ mode, p, r, act }) {
  const [of, setOf] = useState("");
  const [reason, setReason] = useState("");
  if (r.duplicateOf)
    return (
      <div className="thx-actions">
        <button className="btn small" onClick={() => act(() => reviewApi.duplicate(mode, p.id, r.id, null))}>
          Not a duplicate: screen it
        </button>
      </div>
    );
  return (
    <div className="thx-actions">
      <span className="thx-small">Lead decision, title/abstract:</span>
      <button className="btn small" onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ta", decision: "include" }))}>
        Include
      </button>
      <button className="btn small" onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ta", decision: "exclude" }))}>
        Exclude
      </button>
      <button className="btn small" onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ta", decision: "undo" }))} title="Remove a lead's decision; the reviewers' votes decide again">
        Undo lead decision
      </button>
      {r.ta === "include" && (
        <>
          <span className="thx-small">Full text:</span>
          <button className="btn small" onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ft", decision: "include" }))}>
            Include
          </button>
          <select value={reason} onChange={(e) => setReason(e.target.value)} style={{ font: "inherit", fontSize: 13 }}>
            <option value="">Reason…</option>
            {p.settings.reasons.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
          <button className="btn small" disabled={!reason} onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ft", decision: "exclude", reason }))}>
            Exclude
          </button>
          <button className="btn small" onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ft", decision: "not_retrieved" }))}>
            Not retrieved
          </button>
          <button className="btn small" onClick={() => act(() => reviewApi.resolve(mode, p.id, r.id, { stage: "ft", decision: "undo" }))}>
            Undo lead decision
          </button>
        </>
      )}
      <span className="thx-small">Duplicate of record</span>
      <input value={of} onChange={(e) => setOf(e.target.value.replace(/\D/g, ""))} style={{ width: 80, font: "inherit", fontSize: 13, padding: "3px 6px" }} placeholder="no." />
      <button className="btn small" disabled={!of} onClick={() => act(() => reviewApi.duplicate(mode, p.id, r.id, Number(of)))}>
        Mark duplicate
      </button>
    </div>
  );
}

// ---------------- team
function Team({ mode, p }) {
  const [d, setD] = useState(null);
  const [role, setRole] = useState("reviewer");
  const [note, setNote] = useState("");
  const [err, setErr] = useState("");
  const [made, setMade] = useState("");
  const lead = p.role === "lead";
  const load = () => reviewApi.team(mode, p.id).then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!d) return err ? <p className="thx-err">{err}</p> : <p className="thx-small">Loading…</p>;
  return (
    <section className="thx-card">
      <strong>Team</strong>
      <ul className="thx-list">
        <li>
          {d.owner.name} <span className="rv-tag">lead · created the review</span>
        </li>
        {d.team.map((m) => (
          <li key={m.id}>
            {m.member_name || <em>Not joined yet</em>} <span className="rv-tag">{m.role}</span> {m.note && <span className="thx-small">({m.note})</span>}
            {m.revoked_at ? (
              <span className="rv-tag exc">removed</span>
            ) : m.invite_code ? (
              <>
                {" "}
                <code className="msiri-code">{m.invite_code}</code>
              </>
            ) : null}
            {lead && !m.revoked_at && (
              <button className="btn small danger-text" onClick={async () => { if (window.confirm("Remove this person from the review? Their votes stay.")) { await reviewApi.revoke(mode, p.id, m.id).catch((e) => setErr(e.message)); load(); } }}>
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
      {lead && (
        <>
          <div className="sp-h">Invite someone</div>
          <p className="thx-small">Each code works once. The person opens Tools › {TOOL.name} on Varsitor (staff or student) and enters it under "Join a review". Reviewers screen; leads also import, resolve conflicts and change settings.</p>
          <div className="thx-row">
            <label className="thx-f">
              <span>Role</span>
              <select value={role} onChange={(e) => setRole(e.target.value)}>
                <option value="reviewer">Reviewer</option>
                <option value="lead">Lead</option>
              </select>
            </label>
            <label className="thx-f" style={{ flex: 2 }}>
              <span>Who it's for (only you see this)</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} placeholder="Dr Ada, second reviewer" />
            </label>
            <button
              className="btn primary"
              onClick={async () => {
                setErr("");
                try {
                  const r = await reviewApi.invite(mode, p.id, role, note);
                  setMade(r.code);
                  setNote("");
                  load();
                } catch (e) {
                  setErr(e.message);
                }
              }}
            >
              Make code
            </button>
          </div>
          {made && (
            <p className="thx-small">
              New code: <code className="msiri-code">{made}</code>{" "}
              <button className="linkish" onClick={() => navigator.clipboard?.writeText(made)}>
                Copy
              </button>
            </p>
          )}
        </>
      )}
      {err && <p className="thx-err">{err}</p>}
    </section>
  );
}

// ---------------- settings (lead)
function Settings({ mode, p, setP, onDeleted }) {
  const [s, setS] = useState({ ...p.settings, reasonsText: p.settings.reasons.join("\n"), hiIn: (p.settings.highlightInclude || []).join(", "), hiOut: (p.settings.highlightExclude || []).join(", ") });
  const [meta, setMeta] = useState({ title: p.title, question: p.question || "" });
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [confirm, setConfirm] = useState("");
  const up = (x) => setS((o) => ({ ...o, ...x }));
  const save = async () => {
    setErr("");
    setMsg("");
    try {
      const settings = { reviewersPerRecord: s.reviewersPerRecord, blind: s.blind, include: s.include, exclude: s.exclude, reasons: s.reasonsText.split("\n").map((x) => x.trim()).filter(Boolean), highlightInclude: s.hiIn.split(",").map((x) => x.trim()).filter(Boolean), highlightExclude: s.hiOut.split(",").map((x) => x.trim()).filter(Boolean), extractionMode: s.extractionMode, fields: s.fields.map((f) => ({ ...f, options: f.options?.map((o) => o.trim()).filter(Boolean) })), robTool: s.robTool, robToolName: s.robToolName, robDomains: (s.robDomains || []).map((x) => x.trim()).filter(Boolean), robByDesign: s.robByDesign || {}, robPerOutcome: !!s.robPerOutcome, reviewType: s.reviewType || "intervention" };
      if (!settings.reasons.length) throw new Error("Keep at least one reason for excluding full texts.");
      setP(await reviewApi.save(mode, p.id, { ...meta, settings }));
      setMsg("Saved.");
    } catch (e) {
      setErr(e.message);
    }
  };
  return (
    <>
      <section className="thx-card">
        <strong>Review</strong>
        <label className="thx-f">
          <span>Title</span>
          <input value={meta.title} onChange={(e) => setMeta({ ...meta, title: e.target.value })} />
        </label>
        <label className="thx-f">
          <span>Question</span>
          <textarea rows={2} value={meta.question} onChange={(e) => setMeta({ ...meta, question: e.target.value })} />
        </label>
        <label className="thx-f">
          <span>Review type</span>
          <select value={s.reviewType || "intervention"} onChange={(e) => up({ reviewType: e.target.value })}>
            {REVIEW_TYPES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
        </label>
        <p className="thx-small">The type decides the reporting checklist (Report tab), whether certainty is rated with GRADE, and which tabs show. {TYPE_NOTE[s.reviewType || "intervention"] || ""}</p>
        <div className="sp-h">Screening</div>
        <div className="sp-chips">
          <button className={"sp-chip" + (s.reviewersPerRecord === 2 ? " on" : "")} onClick={() => up({ reviewersPerRecord: 2 })}>
            Two reviewers per record (recommended)
          </button>
          <button className={"sp-chip" + (s.reviewersPerRecord === 1 ? " on" : "")} onClick={() => up({ reviewersPerRecord: 1 })}>
            One reviewer per record
          </button>
        </div>
        <p className="thx-small">Cochrane and PRISMA expect two independent reviewers. With one, write in your methods how you checked a sample, since agreement (kappa) can't be worked out.</p>
        <label className="thx-tick">
          <input type="checkbox" checked={s.blind} onChange={(e) => up({ blind: e.target.checked })} /> Blind: reviewers can't see each other's decisions (leads can, in Conflicts and Records)
        </label>
      </section>
      <section className="thx-card">
        <strong>Eligibility criteria</strong>
        <p className="thx-small">Shown to reviewers while they screen. Use your protocol's PICO(S) or PECO.</p>
        <div className="thx-row" style={{ alignItems: "flex-start" }}>
          <label className="thx-f">
            <span>Include</span>
            <textarea rows={6} value={s.include} onChange={(e) => up({ include: e.target.value })} placeholder={"Population: adults (18+) with hypertension in LMICs\nIntervention: structured physical activity\nComparator: usual care or no intervention\nOutcomes: systolic/diastolic BP\nDesign: RCTs"} />
          </label>
          <label className="thx-f">
            <span>Exclude</span>
            <textarea rows={6} value={s.exclude} onChange={(e) => up({ exclude: e.target.value })} placeholder={"Pregnant women\nHigh-income countries\nNon-randomised designs\nConference abstracts"} />
          </label>
        </div>
        <label className="thx-f">
          <span>Reasons for excluding full texts (one per line; these appear in the PRISMA diagram)</span>
          <textarea rows={6} value={s.reasonsText} onChange={(e) => up({ reasonsText: e.target.value })} />
        </label>
        <div className="thx-row">
          <label className="thx-f">
            <span>Highlight in green (comma-separated; * for any ending, e.g. randomi*)</span>
            <input value={s.hiIn} onChange={(e) => up({ hiIn: e.target.value })} placeholder="randomi*, hypertensi*, exercise, walking" />
          </label>
          <label className="thx-f">
            <span>Highlight in red</span>
            <input value={s.hiOut} onChange={(e) => up({ hiOut: e.target.value })} placeholder="rat*, mice, pregnan*, protocol" />
          </label>
        </div>
      </section>
      <ExtractionSettings s={s} up={up} />
      <section className="thx-card">
        <div className="thx-actions">
          <button className="btn primary" onClick={save}>
            Save settings
          </button>
          {msg && <span className="thx-small">{msg}</span>}
        </div>
        {err && <p className="thx-err">{err}</p>}
      </section>
      {p.owner && (
        <section className="thx-card">
          <strong>Delete this review</strong>
          <p className="thx-small">Deletes every record, vote and source for everyone on the team. This can't be undone; export first if you need the data. Type the review's title to confirm.</p>
          <div className="thx-actions">
            <input className="ms-q" value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder={p.title} />
            <button className="btn danger-text" disabled={confirm !== p.title} onClick={async () => { try { await reviewApi.remove(mode, p.id, confirm); onDeleted(); } catch (e) { setErr(e.message); } }}>
              Delete review
            </button>
          </div>
        </section>
      )}
    </>
  );
}

// ---------------- write-up (PRISMA 2020 items 8 and 16a)
function WriteUp({ mode, p }) {
  const [s, err] = useStats(mode, p);
  const [rq, setRq] = useState(null);
  useEffect(() => {
    _api.requests(mode, p.id).then((d) => setRq(d.summary)).catch(() => {});
  }, [mode, p.id]);
  const [tense, setTense] = useState("past");
  const [copied, setCopied] = useState("");
  if (err) return <p className="thx-err">{err}</p>;
  if (!s) return <p className="thx-small">Loading…</p>;
  const f = s.flow;
  const w = (fut, past) => (tense === "past" ? past : fut);
  const two = s.reviewersPerRecord === 2;
  const srcs = f.identified.bySource;
  const names = srcs.length ? srcs.map((x) => x.name) : ["[databases]"];
  const list = (a) => (a.length <= 1 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);
  const kap = (a) => (a.n && a.kappa != null ? ` Agreement between reviewers was ${pct(a.agreement)} (Cohen's κ = ${a.kappa.toFixed(2)}, ${a.label}).` : "");
  const methods = `Records retrieved from ${list(names)} ${w("will be", "were")} imported into ${TOOL.name} version ${TOOL.version} (Varsitor), ${TOOL.what}, where duplicate records ${w("will be", "were")} identified automatically (matching DOI, or title and publication year); records with near-identical titles (same first author, publication years within one year) ${w("will be", "were")} then listed as possible duplicates and checked by [the review lead]. ${
    two ? `Two reviewers ([initials]) ${w("will independently screen", "independently screened")} the titles and abstracts against the eligibility criteria${p.settings.blind ? ", blind to each other's decisions" : ""}.` : `One reviewer ([initials]) ${w("will screen", "screened")} the titles and abstracts against the eligibility criteria, and [a second reviewer ${w("will check", "checked")} a random [x]% sample].`
  } Records judged potentially eligible ${w("will be", "were")} retrieved in full text and ${two ? `independently assessed by the same reviewers` : "assessed"}, with the reason for each exclusion recorded. ${two ? `Disagreements at either stage ${w("will be", "were")} resolved by discussion or, when needed, by [a third reviewer].` : ""}${tense === "past" && two ? kap(s.agreement.ta).replace("Agreement between reviewers", "At title and abstract screening, agreement between reviewers") + kap(s.agreement.ft).replace("Agreement between reviewers", "At full-text screening, agreement") : ""}`.replace(/\s+/g, " ").trim();
  const st = p.settings;
  const robG = ROB_GUIDE.find((g) => g.key === st.robTool);
  const dataRob = `Data ${w("will be", "were")} extracted into a standardised form in ${TOOL.name} version ${TOOL.version} (Varsitor), piloted on [two] included studies. ${
    st.extractionMode === "double" ? `Two reviewers ([initials]) ${w("will extract", "independently extracted")} data from each study; discrepancies ${w("will be", "were")} resolved by discussion or by [a third reviewer].` : `One reviewer ([initials]) ${w("will extract", "extracted")} data and a second reviewer ([initials]) ${w("will check", "checked")} the extracted data against the full texts.`
  } Extracted items ${w("will include", "included")} ${st.fields.filter((x) => x.id !== "study_id" && x.id !== "notes").slice(0, 8).map((x) => x.label.replace(/\s*\(.*\)$/, "").toLowerCase()).join(", ")}, and outcome data (means, standard deviations and numbers analysed for continuous outcomes; numbers of events and participants for dichotomous outcomes). Risk of bias ${w("will be", "was")} assessed ${st.extractionMode === "double" ? "independently by two reviewers " : ""}using ${st.robToolName}${robG && robG.cite && !/^As /.test(robG.cite) ? ` [cite: ${robG.cite}]` : ""}${st.robDomains.length ? `, covering ${st.robDomains.map((x) => x.replace(/\s*\(.*\)$/, "").toLowerCase()).join(", ")}` : ""}; each study ${w("will be", "was")} given an overall judgement of ${(st.robTool === "rob2" ? ["low risk", "some concerns", "high risk"] : st.robTool === "robins_i" ? ["low", "moderate", "serious", "critical risk"] : st.robTool === "nos" ? ["good", "fair", "poor quality"] : ["low", "unclear", "high risk"]).join(", ").replace(/, ([^,]*)$/, " or $1")}.`.replace(/\s+/g, " ").trim();
  const reasons = Object.entries(f.excludedFullText).map(([r, v]) => `${r.toLowerCase()}, n = ${n(v)}`);
  const total = f.identified.databases + f.identified.registers + f.identified.other;
  const results = `The searches identified ${n(total)} records (${srcs.map((x) => `${x.name}, n = ${n(x.count)}`).join("; ") || "[sources]"}). After ${n(f.duplicatesRemoved)} duplicates were removed, ${n(f.screened)} records were screened by title and abstract, and ${n(f.excludedScreening)} were excluded. Of the ${n(f.sought)} reports sought for retrieval, ${n(f.notRetrieved)} could not be retrieved${rq?.reports ? ` (authors of ${n(rq.reports)} report${rq.reports === 1 ? " were" : "s were"} contacted for the full text; ${n(rq.received)} provided it)` : ""}. ${n(f.assessed)} full-text reports were assessed for eligibility; ${n(reasons.length ? Object.values(f.excludedFullText).reduce((a, b) => a + b, 0) : 0)} were excluded${reasons.length ? ` (${reasons.join("; ")})` : ""}. ${n(f.included)} studies${(f.includedReports ?? f.included) > f.included ? ` (${n(f.includedReports)} reports)` : ""} were included in the review (Figure 1).`;
  const pending = f.awaitingScreening + f.awaitingFullText + s.agreement.ta.conflicts + s.agreement.ft.conflicts;
  const copy = (k, t) => (navigator.clipboard?.writeText(t), setCopied(k), setTimeout(() => setCopied(""), 1500));
  return (
    <>
      <section className="thx-card">
        <div className="thx-top">
          <strong>Methods: selection process (PRISMA 2020 item 8)</strong>
          <div className="sp-chips">
            <button className={"sp-chip" + (tense === "future" ? " on" : "")} onClick={() => setTense("future")}>
              Protocol
            </button>
            <button className={"sp-chip" + (tense === "past" ? " on" : "")} onClick={() => setTense("past")}>
              Manuscript
            </button>
          </div>
        </div>
        <p className="sp-para">{methods}</p>
        <div className="thx-actions">
          <button className="btn small" onClick={() => copy("m", methods)}>
            {copied === "m" ? "Copied" : "Copy"}
          </button>
        </div>
        <p className="thx-small">Replace the [brackets]. Cite the software as: {TOOL.name} version {TOOL.version} [software]. Varsitor; {new Date().getFullYear()}.</p>
      </section>
      <section className="thx-card">
        <strong>Methods: data collection and risk of bias (PRISMA 2020 items 9 and 11)</strong>
        <p className="sp-para">{dataRob}</p>
        <div className="thx-actions">
          <button className="btn small" onClick={() => copy("d", dataRob)}>
            {copied === "d" ? "Copied" : "Copy"}
          </button>
        </div>
      </section>
      {tense === "past" && (
        <section className="thx-card">
          <strong>Results: study selection (PRISMA 2020 item 16a)</strong>
          {pending > 0 && <p className="thx-err">Screening isn't finished ({n(pending)} records still waiting or in conflict), so these numbers will change.</p>}
          <p className="sp-para">{results}</p>
          <div className="thx-actions">
            <button className="btn small" onClick={() => copy("r", results)}>
              {copied === "r" ? "Copied" : "Copy"}
            </button>
          </div>
          <p className="thx-small">PRISMA 2020 item 16b also asks you to cite studies that seemed to meet the criteria but were excluded, and say why. Find them in Records › Full text: excluded.</p>
        </section>
      )}
      {two && [...s.agreement.ta.pairs, ...s.agreement.ft.pairs].length > 0 && (
        <section className="thx-card">
          <strong>Agreement by pair of reviewers</strong>
          <table className="thx-table">
            <thead>
              <tr>
                <th>Stage</th>
                <th>Reviewers</th>
                <th>Records</th>
                <th>Agreement</th>
                <th>κ</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Title & abstract", s.agreement.ta.pairs],
                ["Full text", s.agreement.ft.pairs],
              ].flatMap(([l, ps]) =>
                ps.map((x) => (
                  <tr key={l + x.names}>
                    <td>{l}</td>
                    <td>{x.names}</td>
                    <td>{n(x.n)}</td>
                    <td>{pct(x.agreement)}</td>
                    <td>{k2(x.kappa)}</td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </section>
      )}
    </>
  );
}
