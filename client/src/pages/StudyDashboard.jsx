import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import "./Home.css";
import "./StudyLanding.css";
import StudyMenu from "../components/StudyMenu.jsx";
import { studyApi, getStudyToken, getStudyUser, clearStudySession } from "../lib/studyApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";

// Ossevia Study dashboard (2026-11-01): where everyone lands after signing in. A student sees Study. A lecturer chooses
// Study (the 3D lab with their own notes) or Lecture (start a live lecture). The account menu is top right for all.
export default function StudyDashboard() {
  const navigate = useNavigate();
  const user = getStudyUser();
  const [plan, setPlan] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [usage, setUsage] = useState(null);
  const [joinText, setJoinText] = useState("");
  const [joinErr, setJoinErr] = useState("");
  const signedIn = !!getStudyToken();
  const lecturer = user?.role === "lecturer";

  useEffect(() => {
    if (!signedIn) return undefined;
    let dead = false;
    subscriptionApi
      .me("study")
      .then((m) => {
        if (dead) return;
        const running = (m.entitlements || []).find((e) => e.running && e.daysLeft > 0);
        setPlan(running ? `${running.source === "trial" ? "Free trial" : "Your plan"}: ${running.daysLeft} day${running.daysLeft === 1 ? "" : "s"} left` : "Your 14-day free trial starts the first time you open the 3D lab.");
      })
      .catch((e) => {
        if (/sign in/i.test(e.message)) {
          clearStudySession();
          navigate("/");
        }
      });
    return () => {
      dead = true;
    };
  }, [signedIn, navigate]);

  useEffect(() => {
    if (!signedIn || !lecturer) return;
    studyApi.liveUsage().then(setUsage).catch(() => {});
  }, [signedIn, lecturer]);

  if (!signedIn) return <Navigate to="/" replace />;

  function joinLecture(e) {
    e.preventDefault();
    // Accepts the whole link or just the code.
    const m = joinText.trim().match(/live\/([A-Za-z0-9]+)/i);
    const code = (m ? m[1] : joinText).toUpperCase().replace(/[^A-Z0-9]/g, "");
    if (code.length < 4) {
      setJoinErr("Paste the lecture link or type its code.");
      return;
    }
    navigate(`/live/${code}`);
  }

  async function startLecture() {
    setBusy(true);
    setError("");
    try {
      const l = await studyApi.startLive("Live lecture");
      navigate(`/live/${l.code}`);
    } catch (e) {
      setError(e.message);
      setBusy(false);
    }
  }

  const first = (user?.fullName || "").trim().split(/\s+/)[0];
  return (
    <div className="home-shell study-landing" style={{ minHeight: "100vh", background: "var(--sand)" }}>
      <header className="home-top">
        <div className="home-top-inner">
          <Link className="sl-brand" to="/study" aria-label="Ossevia dashboard">
            <img src="/medvr-mark.svg" alt="" width="30" height="30" />
            <span>Ossevia</span>
          </Link>
          <StudyMenu onSignOut={() => { clearStudySession(); navigate("/"); }} down />
        </div>
      </header>

      <main style={{ maxWidth: 980, margin: "0 auto", padding: "40px 20px 60px" }}>
        <h1 style={{ fontFamily: "var(--serif)", fontSize: "clamp(28px, 4vw, 40px)", color: "var(--g-900)" }}>
          {first ? `Hello, ${first}.` : "Hello."}
        </h1>
        <p style={{ color: "var(--text-soft)", margin: "8px 0 0", fontSize: 16 }}>
          {lecturer ? "Lecturer account. Choose how you want to use Ossevia today." : "Student account. Study with your own notes beside the 3D lab."}
        </p>
        {plan && <p style={{ color: "var(--g-600)", fontWeight: 600, margin: "10px 0 0", fontSize: 14 }}>{plan}</p>}

        <div style={{ display: "grid", gridTemplateColumns: lecturer ? "repeat(auto-fit, minmax(280px, 1fr))" : "minmax(280px, 520px)", gap: 20, marginTop: 30 }}>
          <article className="solution-card tone-mint">
            <span className="solution-tag">Study</span>
            <h3>Study with the 3D lab</h3>
            <p>Add your notes, tap a sentence and see it in 3D. Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation. Physiology and Dissection coming next.</p>
            <Link className="btn-solid" to="/study/lab" style={{ marginTop: 18, textDecoration: "none" }}>Open the 3D lab</Link>
          </article>

          {lecturer && (
            <article className="solution-card tone-lav">
              <span className="solution-tag">Lecture</span>
              <h3>Give a live lecture</h3>
              <p>Start a lecture and send your students a link. They join free, with no account, and see your 3D lab and notes live.</p>
              <button type="button" className="btn-solid" style={{ marginTop: 18 }} disabled={busy} onClick={startLecture}>{busy ? "Starting..." : "Start a live lecture"}</button>
              {usage && usage.hasLive !== false && <p style={{ color: "var(--text-soft)", marginTop: 10, fontSize: 14 }}>{usage.hoursLeft} of {usage.hoursCap} live hours left this month{usage.paid ? "" : " (free trial)"}. Up to {usage.maxStudents} students in a lecture.</p>}
              {usage && usage.hasLive === false && <p style={{ color: "var(--text-soft)", marginTop: 10, fontSize: 14 }}>Your plan does not include live lectures. <a href="/subscription">Choose a Live plan</a>.</p>}
              {error && <p style={{ color: "#8e2b1b", marginTop: 10, fontSize: 14 }}>{error}{/Live plan/.test(error) && <> <a href="/subscription">Choose a plan</a></>}</p>}
            </article>
          )}
        </div>

        <div style={{ marginTop: 26, background: "#fff", borderRadius: 16, padding: "16px 18px", maxWidth: 640, display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap" }}>
          <div style={{ flex: "1 1 260px" }}>
            <strong style={{ fontFamily: "var(--serif)", fontSize: 18, color: "var(--g-900)" }}>No internet or little data?</strong>
            <p style={{ color: "var(--text-soft)", fontSize: 14, margin: "4px 0 0" }}>Save the 3D lab on this device and use it without internet.</p>
          </div>
          <Link className="btn-solid" to="/study/offline" style={{ textDecoration: "none" }}>Use without internet</Link>
        </div>

        <form onSubmit={joinLecture} style={{ marginTop: 26, display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", background: "#fff", borderRadius: 16, padding: "16px 18px", maxWidth: 640, boxShadow: "0 6px 22px rgba(20,40,30,.08)" }}>
          <strong style={{ fontFamily: "var(--serif)", fontSize: 18, color: "var(--g-900)", flexBasis: "100%" }}>Join a lecture</strong>
          <input value={joinText} onChange={(e) => { setJoinText(e.target.value); setJoinErr(""); }} placeholder="Paste the lecture link or code" aria-label="Lecture link or code" style={{ flex: "1 1 220px", minWidth: 0, padding: "11px 14px", borderRadius: 999, border: "1.5px solid #cfd8d2", font: "inherit" }} />
          <button type="submit" className="btn-solid">Join</button>
          {joinErr && <span style={{ color: "#8e2b1b", fontSize: 14, flexBasis: "100%" }}>{joinErr}</span>}
        </form>

        <p style={{ color: "var(--text-soft)", fontSize: 14, marginTop: 28 }}>
          Your account, plan and notes are in the menu at the top right.
        </p>
      </main>
    </div>
  );
}
