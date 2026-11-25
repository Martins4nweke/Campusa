// Tools (2026-11-25): apps that come with Varsitor, under My account, as one grid of tiles in rows of four (like Google's
// apps), with a search box. A tile opens its tool; Kraist PDF Editor opens a panel with its download and install steps
// (installed with "Load unpacked"; whether it is on the person's plan comes from their subscription, feature "pdf").
// To add a tool, add it to tilesFor().
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import OsseviaMark from "../components/OsseviaMark.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { toolLocksApi } from "../lib/msiriApi.js";
import { thesisApi } from "../lib/thesisApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Tools.css";

// When Kraist gets a store page (Chrome Web Store or Edge Add-ons), put its address here and "Add to …" buttons appear.
const KRAIST = {
  version: "1.8.0",
  file: "/downloads/kraist-pdf-editor-1.8.0.zip",
  sizeMb: 0.7,
  chromeStore: "",
  edgeStore: "",
};

export default function Tools({ mode }) {
  const navigate = useNavigate();
  const who = mode === "staff" ? getStoredStaff() : getStoredStudent();
  const [plan, setPlan] = useState(null); // { allowed, closed } for Kraist, or null while loading
  const [steps, setSteps] = useState(false);
  const [kraistOpen, setKraistOpen] = useState(false);
  const [q, setQ] = useState("");
  const [locks, setLocks] = useState({}); // tools the platform admin turned off
  const [noPlan, setNoPlan] = useState({}); // tools this university's plan does not cover
  const [canRules, setCanRules] = useState(false); // the HOD or the thesis coordinator the HOD names

  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
  }, [who, mode, navigate]);
  useEffect(() => {
    subscriptionApi
      .me(mode)
      .then((d) => setPlan(d?.features?.pdf || { allowed: false }))
      .catch(() => setPlan({ allowed: null }));
  }, [mode]);
  useEffect(() => {
    toolLocksApi.mineFull(mode).then((d) => { setLocks(d.locks || {}); setNoPlan(d.noPlan || {}); }).catch(() => {});
  }, [mode]);

  useEffect(() => {
    if (mode !== "staff") return;
    thesisApi
      .overview("staff")
      .then((d) => setCanRules(!!d?.me?.canManage))
      .catch(() => {});
  }, [mode]);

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
  const subLink = mode === "staff" ? "/staff/subscription" : "/student/subscription";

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

      <div className="subx tools">
        <span className="subx-kicker">My account</span>
        <div className="tools-headrow">
          <h1 className="tools-h">Tools</h1>
          <label className="tools-search">
            <Icon name="search" />
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search tools" aria-label="Search tools" />
          </label>
        </div>

        {(() => {
          const all = tilesFor(mode, canRules);
          const tiles = all.filter((t) => !q.trim() || (t.name + " " + t.desc + " " + (t.words || "")).toLowerCase().includes(q.trim().toLowerCase()));
          if (!tiles.length) return null;
          return (
            <section className="tools-group" aria-label="Tools">
              <div className="tools-grid">
                {tiles.map((t) => {
                  const off = !!locks[t.lock || t.key] || !!noPlan[t.lock || t.key];
                  const offText = locks[t.lock || t.key] ? "Not open yet" : "Not on your plan";
                  const inner = (
                    <>
                      <span className={"tools-ic " + t.key} aria-hidden="true">
                        {t.key === "ossevia" ? <OsseviaMark size={44} style={{ borderRadius: 12 }} /> : <Icon name={t.key} />}
                      </span>
                      <span className="tools-name">{t.name}</span>
                      <span className="tools-desc">{t.desc}</span>
                      {t.key === "kraist" && !off && plan && plan.allowed === true && <span className="tool-badge on">In your plan</span>}
                      {off && <span className="tool-badge">{offText}</span>}
                    </>
                  );
                  if (off)
                    return (
                      <div key={t.key} className="tools-tile is-off" aria-disabled="true">
                        {inner}
                      </div>
                    );
                  return t.to ? (
                    <Link key={t.key} to={t.to} className="tools-tile">
                      {inner}
                    </Link>
                  ) : (
                    <button key={t.key} type="button" className={"tools-tile" + (kraistOpen ? " is-open" : "")} aria-expanded={kraistOpen} onClick={() => setKraistOpen((o) => !o)}>
                      {inner}
                    </button>
                  );
                })}
                {!q.trim() && (
                  <div className="tools-tile more" aria-hidden="true">
                    <span className="tools-ic more">
                      <Icon name="plus" />
                    </span>
                    <span className="tools-name">More coming</span>
                    <span className="tools-desc">New tools appear here</span>
                  </div>
                )}
              </div>
              {kraistOpen && tiles.some((t) => t.key === "kraist") && (
                <section className="tool-card tools-panel">
                  <div className="tool-top">
                    <div className="tool-what">
                      <strong>Kraist PDF Editor</strong>
                      <span>Edit, fill in, sign and comment on PDFs in Chrome or Edge. Your PDFs stay on your computer.</span>
                    </div>
                    {plan && plan.allowed === true && <span className="tool-badge on">Included in your plan</span>}
                    {plan && plan.allowed === false && <span className="tool-badge">{plan.closed ? "Not open yet" : "Not on your plan"}</span>}
                    <button type="button" className="btn tiny" onClick={() => setKraistOpen(false)} aria-label="Close">
                      ✕
                    </button>
                  </div>
                  {plan && plan.allowed === false && (
                    <p className="tool-note">
                      Your plan doesn't include Kraist PDF Editor yet. You can still download it, but it will ask you to sign in with an account that has
                      access. See <Link to={subLink}>Subscription</Link>.
                    </p>
                  )}

                  <div className="tool-actions">
                    {KRAIST.chromeStore && (
                      <a className="btn primary" href={KRAIST.chromeStore} target="_blank" rel="noreferrer">
                        Add to Chrome
                      </a>
                    )}
                    {KRAIST.edgeStore && (
                      <a className="btn primary" href={KRAIST.edgeStore} target="_blank" rel="noreferrer">
                        Add to Edge
                      </a>
                    )}
                    <a className={"btn" + (KRAIST.chromeStore || KRAIST.edgeStore ? "" : " primary")} href={KRAIST.file} download onClick={() => setSteps(true)}>
                      Download (offline install) · {KRAIST.sizeMb} MB
                    </a>
                    <button type="button" className="btn" onClick={() => setSteps((s) => !s)} aria-expanded={steps}>
                      {steps ? "Hide install steps" : "How to install"}
                    </button>
                  </div>
                  <p className="tool-small">
                    Version {KRAIST.version}. Works in Google Chrome and Microsoft Edge on a computer (not on phones). No internet is needed to install once the
                    file is downloaded; signing in needs internet once, then Kraist works offline for up to 7 days at a time.
                  </p>

                  {steps && (
                    <ol className="tool-steps">
                      <li>
                        <b>Unzip the download.</b> In File Explorer, open your Downloads folder, right-click <code>kraist-pdf-editor-{KRAIST.version}.zip</code> and choose{" "}
                        <span className="chip">Extract All…</span> then <span className="chip">Extract</span>. Move the folder somewhere it can stay (for example
                        Documents). Don't delete it later: Chrome runs Kraist from this folder.
                      </li>
                      <li>
                        <b>Open the extensions page.</b> In Chrome, type <code>chrome://extensions</code> in the address bar and press Enter (in Edge:{" "}
                        <code>edge://extensions</code>).
                      </li>
                      <li>
                        <b>Switch on Developer mode.</b> Turn on the switch <span className="chip">Developer mode <i className="tgl" /></span> at the top right (in Edge, on
                        the left).
                      </li>
                      <li>
                        <b>Load Kraist.</b> Click <span className="chip">Load unpacked</span> and choose the <b>kraist-pdf-editor-{KRAIST.version}</b> folder you extracted (the
                        one that contains <code>manifest.json</code>). Kraist PDF Editor appears in the list.
                      </li>
                      <li>
                        <b>Pin it.</b> Click the puzzle piece <span className="chip">🧩</span> at the top right of Chrome, then the pin next to Kraist PDF Editor, so its
                        icon is always there.
                      </li>
                      <li>
                        <b>Sign in.</b> Click the Kraist icon and sign in with your Varsitor account
                        {mode === "student" ? " (your university's short name, your matric number and your password)." : " (your Varsitor email and password)."}
                      </li>
                      <li>
                        <b>Use it.</b> Open any PDF in Chrome and click the Kraist icon, or switch on <i>Auto-open PDFs</i> in Kraist's account menu so PDFs open
                        there by themselves.
                      </li>
                    </ol>
                  )}
                  {steps && (
                    <p className="tool-small">
                      <b>New version?</b> Download it here and extract it into the <b>same folder</b> as before, replacing the old files, then click the reload
                      arrow on Kraist in <code>chrome://extensions</code>. Your saved signatures and sign-in stay. (A different folder counts as a new install, so
                      they would not carry over.)
                    </p>
                  )}
                </section>
              )}
            </section>
          );
        })()}
        {q.trim() && !tilesFor(mode).some((t) => (t.name + " " + t.desc + " " + (t.words || "")).toLowerCase().includes(q.trim().toLowerCase())) && <p className="dash-sub">No tool matches "{q}".</p>}
      </div>
    </div>
  );
}

function tilesFor(mode, canRules) {
  const p = mode === "staff" ? "/staff" : "/student";
  const ORDER = ["ossevia", "timetable", "review", "msiri", "planner", "manuscript", "finder", "sam", "thesis", "rules", "kraist"]; // rows of four
  const list = [
    { key: "ossevia", name: "Ossevia", desc: "Live 3D medical lab", words: "anatomy 3d lab dissection medvr", to: mode === "staff" ? "/staff/prepare" : "/student/lab" },
    { key: "msiri", name: "Msiri", desc: "Randomisation for clinical trials", words: "randomisation randomization trial allocation concealment envelopes block stratified", to: `${p}/msiri` },
    { key: "review", name: "Jesse", desc: "A review workspace: screening and PRISMA", words: "review workspace systematic review screening prisma kappa duplicates meta-analysis scoping title abstract full text", to: `${p}/review` },
    { key: "planner", name: "Study planner", desc: "Design, sample size, analysis plan", words: "innokoye power statistics proposal", to: `${p}/study-planner` },
    { key: "manuscript", name: "Manuscript checker", desc: "Check against a journal's guidelines", words: "journal article submission certificate", to: `${p}/manuscript-check` },
    { key: "finder", lock: "manuscript", name: "Journal finder", desc: "Journals for your topic", words: "scopus pubmed dhet ajol impact factor", to: `${p}/manuscript-check?find=1` },
    { key: "sam", name: "Sam", desc: "Reference checker: real, correct, not retracted", words: "references citations bibliography crossref pubmed doi retracted apa vancouver harvard fake invented", to: `${p}/sam` },
    { key: "timetable", name: mode === "staff" ? "Timetable" : "My timetable", desc: mode === "staff" ? "Course outlines, lecturers and the department timetable" : "Your courses, lecture times and lecturers", words: "timetable schedule course outline topics lecturers allocation weekly", to: `${p}/timetable` },
    { key: "thesis", name: "Thesis checker", desc: "Department format rules", words: "dissertation format certificate", to: `${p}/thesis-check` },
    ...(mode === "staff" && canRules
      ? [{ key: "rules", lock: "thesis", name: "Department rules", desc: "Set thesis rules and confirm final submissions", words: "thesis rules hod coordinator final submissions certificate department", to: "/staff/thesis-rules" }]
      : []),
    { key: "kraist", name: "Kraist PDF Editor", desc: "Edit PDFs in your browser", words: "pdf sign edit extension" },
  ];
  return list.sort((a, b) => ORDER.indexOf(a.key) - ORDER.indexOf(b.key));
}

// Simple line icons (24 x 24), drawn in the tile's colour.
function Icon({ name }) {
  const d = {
    search: "M11 4a7 7 0 1 0 0 14 7 7 0 0 0 0-14zM21 21l-5-5",
    planner: "M4 19V5M4 19h16M8 15l3-4 3 2 4-6",
    manuscript: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h4",
    finder: "M4 19V6a2 2 0 0 1 2-2h4v15H6a2 2 0 0 0-2 2M10 4h4v15h-4M14 6l4-1 3 13-4 1z",
    thesis: "M2 9l10-5 10 5-10 5zM6 11v5c3 2 9 2 12 0v-5M22 9v6",
    kraist: "M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M8 16l2-5 2 5M8.7 14.5h2.6M14 11v5h1.5a2 2 0 0 0 0-5z",
    plus: "M12 5v14M5 12h14",
    rules: "M12 3l8 3v5c0 5-3.5 8.5-8 10-4.5-1.5-8-5-8-10V6zM9 12l2 2 4-4",
    msiri: "M3 7h4l10 10h4M3 17h4l3-3M14 10l3-3h4M18 4l3 3-3 3M18 14l3 3-3 3",
    review: "M3 5h18l-7 8v6l-4 2v-8zM16 17l2 2 4-4",
    timetable: "M4 5h16v15H4zM4 9h16M8 3v4M16 3v4M8 13h3M13 13h3M8 16h3",
    sam: "M5 4h9a3 3 0 0 1 3 3v13H8a3 3 0 0 1-3-3zM5 17a3 3 0 0 1 3-3h9M9 8h5M14 17l2 2 4-4",
  }[name];
  return (
    <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
