import { useEffect, useState } from "react";
import { Link, Navigate, useNavigate } from "react-router-dom";
import StudyLab from "../components/StudyLab.jsx";
import { getStudyToken, clearStudySession } from "../lib/studyApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { isOfflineError, offlineGate } from "../lib/offlinePass.js";
import { ConnectNeededCard } from "../components/OfflinePanel.jsx";

// Ossevia Study home: checks the plan (starting the one-time free trial on first use), then opens the lab.
export default function StudyHome() {
  const navigate = useNavigate();
  const [gate, setGate] = useState(null);
  const signedIn = !!getStudyToken();

  useEffect(() => {
    if (!signedIn) return undefined;
    let dead = false;
    subscriptionApi
      .medvrAccess("study")
      .then((r) => !dead && setGate(r))
      .catch((e) => {
        if (dead) return;
        if (isOfflineError(e)) setGate(offlineGate("study")); // stage 84: no internet: the 7-day offline pass decides
        else if (/sign in/i.test(e.message)) {
          clearStudySession();
          navigate("/");
        } else setGate({ allowed: true, offline: true }); // a hiccup never locks someone out of their notes
      });
    return () => {
      dead = true;
    };
  }, [signedIn, navigate]);

  if (!signedIn) return <Navigate to="/" replace />;
  if (!gate) return <div style={{ padding: 40 }}>Checking your plan...</div>;
  if (!gate.allowed && gate.reason === "connect_needed")
    return <ConnectNeededCard mode="study" back={<Link className="btn" to="/study" style={{ textDecoration: "none" }}>Dashboard</Link>} />;
  if (!gate.allowed) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 420, padding: 22 }}>
          <h2 style={{ marginTop: 0 }}>{gate.reason === "trial_ended" ? "Your free trial has ended." : "Ossevia Study needs a plan."}</h2>
          <p className="dash-sub">Subscribe to keep studying with the 3D lab. Your notes are still saved on this device.</p>
          <Link className="btn primary" to="/subscription" style={{ textDecoration: "none", marginRight: 8 }}>Subscribe</Link>
          <button className="btn" onClick={() => { clearStudySession(); navigate("/"); }}>Sign out</button>
        </div>
      </div>
    );
  }
  return <StudyLab onSignOut={() => { clearStudySession(); navigate("/"); }} />;
}
