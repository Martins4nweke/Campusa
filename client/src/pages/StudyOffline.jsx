import { Link, Navigate, useNavigate } from "react-router-dom";
import "./Home.css";
import "./StudyLanding.css";
import StudyMenu from "../components/StudyMenu.jsx";
import OfflinePanel from "../components/OfflinePanel.jsx";
import { getStudyToken, clearStudySession } from "../lib/studyApi.js";

// Stage 84: "Use without internet" (Ossevia Study): download the 3D lab and its models, and see how long offline use lasts.
export default function StudyOffline() {
  const navigate = useNavigate();
  if (!getStudyToken()) return <Navigate to="/" replace />;
  return (
    <div className="home-shell study-landing" style={{ minHeight: "100vh", background: "var(--sand)" }}>
      <header className="home-top">
        <div className="home-top-inner">
          <Link className="sl-brand" to="/study" aria-label="Ossevia Study dashboard">
            <img src="/medvr-mark.svg" alt="" width="30" height="30" />
            <span>Ossevia Study</span>
          </Link>
          <StudyMenu onSignOut={() => { clearStudySession(); navigate("/"); }} down />
        </div>
      </header>
      <main style={{ maxWidth: 760, margin: "0 auto", padding: "36px 20px 60px" }}>
        <h1 style={{ fontFamily: "var(--serif)", fontSize: "clamp(26px, 4vw, 36px)", color: "var(--g-900)", marginTop: 0 }}>Use without internet</h1>
        <p style={{ color: "var(--text-soft)", margin: "6px 0 20px", fontSize: 16 }}>
          Save the 3D lab on this device so you can study in places with no data. Do this once while you are connected.
        </p>
        <OfflinePanel mode="study" />
      </main>
    </div>
  );
}
