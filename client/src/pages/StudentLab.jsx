import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import PrepareLab from "../components/PrepareLab.jsx";
import MedvrPilotGate from "../components/MedvrPilotGate.jsx";
import { getStoredStudent, getStudentToken } from "../lib/studentApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { DeviceLimitCard, OneAtATime } from "../components/OsseviaDevices.jsx";
import { setPrepareMode } from "../lib/prepareMode.js";
import { isOfflineError, offlineGate } from "../lib/offlinePass.js";
import { ConnectNeededCard } from "../components/OfflinePanel.jsx";
import { hasPilotFlag, setPilotFlag, pilotKey } from "../lib/pilotFlag.js";

// "Ossevia lab" in the student portal (2026-11-01): the 3D lab with the student's own notes, to revise on their own.
// Covered by the student's institution plan, or their own Student plan. No second sign-in.
const STUDY_URL = import.meta.env.VITE_STUDY_URL || "https://divinetech-medvr.vercel.app";

export default function StudentLab() {
  const navigate = useNavigate();
  const student = getStoredStudent();
  const [gate, setGate] = useState(null);
  const [again, setAgain] = useState(0);

  useEffect(() => {
    if (!student || !getStudentToken()) {
      navigate("/student/login");
      return undefined;
    }
    setPrepareMode(false); // AI "Make 3D-ready" is for lecturers
    let dead = false;
    subscriptionApi
      .medvrAccess("student", true) // stage 81: this device opens the lab (2 devices per account, one at a time)
      .then((r) => {
        if (dead) return;
        setPilotFlag(pilotKey(student), r?.via === "pilot" || r?.reason === "pilot_locked"); // remember on this device that the pilot is running for this student
        setGate(r);
      })
      .catch((e) => !dead && setGate(isOfflineError(e) ? (hasPilotFlag(pilotKey(student)) ? { allowed: false, reason: "pilot_online", offline: true } : offlineGate("student")) : { allowed: true, offline: true })); // a hiccup never locks a student out of their notes; no internet: the 7-day offline pass decides
    return () => {
      dead = true;
    };
  }, [student, navigate, again]);

  if (!student) return null;
  if (!gate) return <div style={{ padding: 40 }}>Checking your plan...</div>;
  if (!gate.allowed && gate.reason === "device_limit")
    return <DeviceLimitCard mode="student" gate={gate} onChanged={() => { setGate(null); setAgain((n) => n + 1); }} back={<Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>} />;
  if (!gate.allowed && gate.reason === "connect_needed")
    return <ConnectNeededCard mode="student" back={<Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>} />;
  if (!gate.allowed && gate.reason === "pilot_online") {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 460, padding: 22 }}>
          <h2 style={{ marginTop: 0 }}>The pilot needs the internet.</h2>
          <p className="dash-sub">While you are in the 3D lab pilot, the lab opens only when this device is online, so the camera check can run. Connect to the internet and try again.</p>
          <button className="btn primary" type="button" style={{ marginRight: 8 }} onClick={() => { setGate(null); setAgain((n) => n + 1); }}>Try again</button>
          <Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>
        </div>
      </div>
    );
  }
  if (!gate.allowed && gate.reason === "pilot_locked") {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 460, padding: 22 }}>
          <h2 style={{ marginTop: 0 }}>Your pilot access is paused.</h2>
          <p className="dash-sub">The platform administrator has been told and will review it. If you think this is a mistake, tell your department.</p>
          <Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>
        </div>
      </div>
    );
  }
  if (!gate.allowed && gate.reason === "closed_students") {
    return (
      <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
        <div className="card" style={{ maxWidth: 460, padding: 22 }}>
          <h2 style={{ marginTop: 0 }}>The 3D lab isn't open to students yet.</h2>
          <p className="dash-sub">It will open soon. Your institution will let you know.</p>
          <Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>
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
            Your institution has not covered Ossevia for students, or its plan has ended. You can start your own Student plan in Subscription,
            or keep going on <a href={STUDY_URL} target="_blank" rel="noopener noreferrer">Ossevia</a>. Your notes are still saved on this device.
          </p>
          <Link className="btn primary" to="/student/subscription" style={{ textDecoration: "none", marginRight: 8 }}>Open Subscription</Link>
          <Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>
        </div>
      </div>
    );
  }
  const lab = <PrepareLab title="Ossevia lab" back="/student" backLabel="Back to portal" mode="student" offlineTo="/student/offline" />;
  // In a 3D lab pilot: consent first, then the lab with the camera check (stage 90).
  return <OneAtATime mode="student">{gate.via === "pilot" ? <MedvrPilotGate>{lab}</MedvrPilotGate> : lab}</OneAtATime>;
}