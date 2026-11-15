import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PrepareLab from "../components/PrepareLab.jsx";
import { getStoredStaff, getToken } from "../lib/staffApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { DeviceLimitCard, OneAtATime } from "../components/OsseviaDevices.jsx";
import { setPrepareMode } from "../lib/prepareMode.js";
import { isOfflineError, offlineGate } from "../lib/offlinePass.js";
import { ConnectNeededCard } from "../components/OfflinePanel.jsx";
import StaffPilotGate from "../components/StaffPilotGate.jsx";

// "Prepare lectures" (2026-11-01): a lecturer opens the 3D lab with their own notes to get ready, before or between
// lectures. Covered by the same plan as Ossevia in a live lecture. Opens in the lab full screen.
const STUDY_URL = import.meta.env.VITE_STUDY_URL || "https://divinetech-medvr.vercel.app";

export default function PrepareLecture() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [gate, setGate] = useState(null);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    if (!staff || !getToken()) {
      navigate("/staff/login");
      return undefined;
    }
    setPrepareMode(true);
    let dead = false;
    subscriptionApi
      .medvrAccess("staff", true) // stage 81: this device opens the lab (2 devices per account, one at a time)
      .then((r) => !dead && setGate(r))
      .catch((e) => !dead && setGate(isOfflineError(e) ? offlineGate("staff") : { allowed: true, offline: true })); // a hiccup never locks a lecturer out of their notes; no internet: the 7-day offline pass decides (stage 84)
    return () => {
      dead = true;
      setPrepareMode(false);
    };
  }, [staff, navigate, again]);

  if (!staff) return null;
  if (!gate) return <div style={{ padding: 40 }}>Checking your plan...</div>;
  if (!gate.allowed && gate.reason === "device_limit")
    return <DeviceLimitCard mode="staff" gate={gate} onChanged={() => { setGate(null); setAgain((n) => n + 1); }} back={<Link className="btn" to="/staff/classroom" style={{ textDecoration: "none" }}>Back to Classroom</Link>} />;
  if (!gate.allowed && gate.reason === "connect_needed")
    return <ConnectNeededCard mode="staff" back={<Link className="btn" to="/staff/classroom" style={{ textDecoration: "none" }}>Back to Classroom</Link>} />;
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
            or keep going on <a href={STUDY_URL} target="_blank" rel="noopener noreferrer">Ossevia</a>. Your notes are still saved on this device.
          </p>
          <Link className="btn primary" to="/staff/subscription" style={{ textDecoration: "none", marginRight: 8 }}>Open Subscription</Link>
          <Link className="btn" to="/staff/classroom" style={{ textDecoration: "none" }}>Back to Classroom</Link>
        </div>
      </div>
    );
  }
  const lab = <PrepareLab mode="staff" offlineTo="/staff/offline" />;
  return (
    <OneAtATime mode="staff">
      {/* Let in by the Ossevia pilot (closed to staff): the consent screen first, no camera (2026-11-15). */}
      {gate.via === "pilot" ? <StaffPilotGate>{lab}</StaffPilotGate> : lab}
    </OneAtATime>
  );
}