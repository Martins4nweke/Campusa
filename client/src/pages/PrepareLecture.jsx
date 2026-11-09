import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PrepareLab from "../components/PrepareLab.jsx";
import { getStoredStaff, getToken } from "../lib/staffApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { setPrepareMode } from "../lib/prepareMode.js";

// "Prepare lectures" (2026-11-01): a lecturer opens the 3D lab with their own notes to get ready, before or between
// lectures. Covered by the same plan as Ossevia in a live lecture. Opens in the lab full screen.
const STUDY_URL = import.meta.env.VITE_STUDY_URL || "https://divinetech-medvr.vercel.app";

export default function PrepareLecture() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [gate, setGate] = useState(null);

  useEffect(() => {
    if (!staff || !getToken()) {
      navigate("/staff/login");
      return undefined;
    }
    setPrepareMode(true);
    let dead = false;
    subscriptionApi
      .medvrAccess("staff")
      .then((r) => !dead && setGate(r))
      .catch(() => !dead && setGate({ allowed: true, offline: true })); // a hiccup never locks a lecturer out of their notes
    return () => {
      dead = true;
      setPrepareMode(false);
    };
  }, [staff, navigate]);

  if (!staff) return null;
  if (!gate) return <div style={{ padding: 40 }}>Checking your plan...</div>;
  if (!gate.allowed && gate.reason === "closed_staff") {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 460, padding: 22 }}>
          <h2 style={{ marginTop: 0 }}>The 3D lab isn't open to staff yet.</h2>
          <p className="dash-sub">It has been switched off for your institution for now. It will open soon.</p>
          <Link className="btn" to="/staff/classroom" style={{ textDecoration: "none" }}>Back to Classroom</Link>
        </div>
      </div>
    );
  }
  if (!gate.allowed) {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 460, padding: 22 }}>
          <h2 style={{ marginTop: 0 }}>The 3D lab needs a plan.</h2>
          <p className="dash-sub">
            Your institution or department has not covered Ossevia, or its plan has ended. You can start your own plan in Subscription,
            or keep going on <a href={STUDY_URL} target="_blank" rel="noopener noreferrer">Ossevia Study</a>. Your notes are still saved on this device.
          </p>
          <Link className="btn primary" to="/staff/subscription" style={{ textDecoration: "none", marginRight: 8 }}>Open Subscription</Link>
          <Link className="btn" to="/staff/classroom" style={{ textDecoration: "none" }}>Back to Classroom</Link>
        </div>
      </div>
    );
  }
  return <PrepareLab />;
}