// Tools (2026-11-23): apps that come with Varsitor (thesis format checker card added the same day), under My account. First: the Kraist PDF Editor browser extension,
// downloaded from Varsitor and installed with "Load unpacked" (no Chrome Web Store yet, no PowerShell). Whether it is on
// the person's plan comes from their subscription (feature "pdf"). More tools are added to TOOLS as cards.
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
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

  useEffect(() => {
    if (!who) navigate(mode === "staff" ? "/staff/login" : "/student/login");
  }, [who, mode, navigate]);
  useEffect(() => {
    subscriptionApi
      .me(mode)
      .then((d) => setPlan(d?.features?.pdf || { allowed: false }))
      .catch(() => setPlan({ allowed: null }));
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
        <h1 className="tools-h">Tools</h1>
        <p className="dash-sub">Apps that come with Varsitor. More will be added here.</p>

        <section className="tool-card">
          <div className="tool-top">
            <div className="tool-logo" aria-hidden="true">
              K
            </div>
            <div className="tool-what">
              <strong>Kraist PDF Editor</strong>
              <span>Edit, fill in, sign and comment on PDFs in Chrome or Edge. Your PDFs stay on your computer.</span>
            </div>
            {plan && plan.allowed === true && <span className="tool-badge on">Included in your plan</span>}
            {plan && plan.allowed === false && <span className="tool-badge">{plan.closed ? "Not open yet" : "Not on your plan"}</span>}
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

        <section className="tool-card">
          <div className="tool-top">
            <div className="tool-logo thesis" aria-hidden="true">
              T
            </div>
            <div className="tool-what">
              <strong>Thesis format checker</strong>
              <span>
                Checks a thesis or dissertation (Word file) against your department's format rules: margins, fonts, required sections, AI use and
                ethics statements, captions and references. Shows what to fix and where.
              </span>
            </div>
          </div>
          <div className="tool-actions">
            <Link className="btn primary" to={mode === "staff" ? "/staff/thesis-check" : "/student/thesis-check"}>
              {mode === "staff" ? "Check a file" : "Check my thesis"}
            </Link>
            {mode === "staff" && (
              <Link className="btn" to="/staff/thesis-rules">
                Department rules and final submissions
              </Link>
            )}
          </div>
          <p className="tool-small">
            Works in the browser on a phone or computer. {mode === "staff" ? "The HOD and the thesis coordinator set the rules for each programme." : "You can also download your department's rules as a PDF."}
          </p>
        </section>

        <section className="tool-card">
          <div className="tool-top">
            <div className="tool-logo journal" aria-hidden="true">
              M
            </div>
            <div className="tool-what">
              <strong>Manuscript checker</strong>
              <span>
                Name your target journal: Varsitor reads its author guidelines, gives you a summary to download, checks your Word manuscript against them,
                fixes the formatting and gives a pre-submission certificate.
              </span>
            </div>
          </div>
          <div className="tool-actions">
            <Link className="btn primary" to={mode === "staff" ? "/staff/manuscript-check" : "/student/manuscript-check"}>
              Check a manuscript
            </Link>
          </div>
        </section>

        <section className="tool-card">
          <div className="tool-top">
            <div className="tool-logo planner" aria-hidden="true">
              S
            </div>
            <div className="tool-what">
              <strong>Study planner</strong>
              <span>
                The right study design for your objective, sample size and power with Innokoye, and the statistical plan, each with the reasons explained and
                ready text for your proposal or manuscript.
              </span>
            </div>
          </div>
          <div className="tool-actions">
            <Link className="btn primary" to={mode === "staff" ? "/staff/study-planner" : "/student/study-planner"}>
              Plan a study
            </Link>
          </div>
        </section>
      </div>
    </div>
  );
}
