import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { getStudentToken } from "../lib/studentApi.js";
import { loadFaceLandmarker } from "../lib/gazeTracker.js";

// 3D lab pilot, student side (2026-11-05, stage 90): consent first, then the lab with a camera check running in the
// browser. No video is recorded or sent; only "no face" / "two faces" events (a word, no image) reach the server.
// - No face for a few seconds: the lab pauses until the student is back (no alert).
// - Two faces with the student in view: a reminder only (no lock).
// - The face tool can't load: the lab still opens and the check is marked unavailable (a pilot must not trap anyone).
const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getStudentToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
const report = (kind) => call("/student/medvr-pilot/event", "POST", { kind }).catch(() => {});

const CHECK_MS = 1500;
const NO_FACE_PAUSE_MS = 5000;
const TWO_FACES_WARN_MS = 3000;
const small = { fontSize: 13 };
const page = { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 };

export default function MedvrPilotGate({ children }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(false);

  const load = () => call("/student/medvr-pilot").then(setInfo).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function consent() {
    setBusy(true); setErr("");
    try { await call("/student/medvr-pilot/consent", "POST", { agree: true }); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function leave() {
    if (!window.confirm("Leave the 3D lab pilot? Your pilot records are deleted and you won't be able to open the lab until it opens for everyone.")) return;
    setBusy(true);
    try { await call("/student/medvr-pilot/withdraw", "POST", {}); setLeft(true); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  if (left) {
    return (
      <div style={page}><div className="card" style={{ maxWidth: 460, padding: 22 }}>
        <h2 style={{ marginTop: 0 }}>You've left the pilot.</h2>
        <p className="dash-sub">Your pilot records have been deleted. The 3D lab will be available when your institution opens it for everyone.</p>
        <Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to portal</Link>
      </div></div>
    );
  }
  if (!info) return <div style={{ padding: 40 }}>{err || "Loading…"}</div>;
  if (!info.inPilot) return children; // not in a pilot: the normal lab
  if (!info.consented) {
    return (
      <div style={page}>
        <div className="card" style={{ maxWidth: 560, padding: 22, ...small }}>
          <h2 style={{ marginTop: 0, fontSize: 20 }}>3D lab pilot: please read before you start</h2>
          <p className="dash-sub" style={small}>{info.institutionName} has invited you to try the 3D lab before it opens to everyone.</p>
          <div style={{ whiteSpace: "pre-line", background: "var(--paper, #f3f4ef)", border: "1px solid var(--border)", borderRadius: 8, padding: 12, margin: "10px 0", lineHeight: 1.5 }}>
            {info.consentText}
          </div>
          <p className="dash-sub" style={small}>
            Pilot records are kept for {info.retentionDays} day{info.retentionDays === 1 ? "" : "s"} and deleted when the pilot ends or you leave it.
            {info.contact ? ` Questions about your data: ${info.contact}.` : ""}{info.country ? ` (${info.country})` : ""}
          </p>
          <label style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "12px 0" }}>
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
            <span>I have read this and agree to take part in the pilot with the camera check.</span>
          </label>
          {err && <p className="error-box">{err}</p>}
          <button className="btn primary" type="button" disabled={!agree || busy} onClick={consent}>{busy ? "Saving…" : "Agree and open the 3D lab"}</button>
          <Link className="btn" to="/student" style={{ textDecoration: "none", marginLeft: 8 }}>Not now</Link>
          <button className="login-link" type="button" style={{ display: "block", marginTop: 12, fontSize: 12 }} onClick={leave}>I don't want to take part (leave the pilot)</button>
        </div>
      </div>
    );
  }
  return <PilotCamera onLeave={leave}>{children}</PilotCamera>;
}

function PilotCamera({ children, onLeave }) {
  const videoRef = useRef(null);
  const [camera, setCamera] = useState("starting"); // starting | on | refused
  const [check, setCheck] = useState("loading"); // loading | ready | unavailable
  const [paused, setPaused] = useState(false);
  const [twoFaces, setTwoFaces] = useState(false);
  const [retry, setRetry] = useState(0);
  const [lost, setLost] = useState(false); // the camera stopped, was unplugged or switched off while the lab was open

  useEffect(() => {
    let stream = null;
    let timer = null;
    let dead = false;
    let noFaceSince = null;
    let twoSince = null;
    (async () => {
      try {
        stream = await navigator.mediaDevices.getUserMedia({ video: { width: 320, height: 240, facingMode: "user" }, audio: false });
      } catch {
        if (!dead) { setCamera("refused"); report("camera_refused"); }
        return;
      }
      if (dead) { stream.getTracks().forEach((t) => t.stop()); return; }
      const v = videoRef.current;
      if (v) { v.srcObject = stream; v.play?.().catch(() => {}); }
      setCamera("on");
      const track = stream.getVideoTracks()[0];
      const markLost = () => { if (!dead) setLost((l) => { if (!l) report("camera_lost"); return true; }); };
      if (track) {
        track.addEventListener("ended", markLost);
        track.addEventListener("mute", markLost);
        track.addEventListener("unmute", () => { if (!dead) setLost(false); });
      }
      let lm = null;
      try {
        lm = await Promise.race([loadFaceLandmarker(), new Promise((_, rej) => setTimeout(() => rej(new Error("timeout")), 20000))]);
      } catch {
        if (!dead) { setCheck("unavailable"); report("monitor_unavailable"); }
        return;
      }
      if (dead) return;
      setCheck("ready");
      timer = setInterval(() => {
        const vid = videoRef.current;
        if (!vid || vid.readyState < 2) return;
        // a stopped or muted camera leaves the last picture on the screen: never count that as someone being there
        if (track && (track.readyState !== "live" || track.muted)) { markLost(); return; }
        setLost((l) => (l ? false : l));
        let faces = 0;
        try { faces = lm.detectForVideo(vid, performance.now())?.faceLandmarks?.length || 0; } catch { return; }
        const now = Date.now();
        if (faces === 0) {
          noFaceSince = noFaceSince ?? now;
          if (now - noFaceSince >= NO_FACE_PAUSE_MS) setPaused((p) => { if (!p) report("no_face"); return true; });
        } else {
          noFaceSince = null;
          setPaused(false);
        }
        if (faces >= 2) {
          twoSince = twoSince ?? now;
          if (now - twoSince >= TWO_FACES_WARN_MS) setTwoFaces((w) => { if (!w) report("two_faces"); return true; });
        } else {
          twoSince = null;
          setTwoFaces(false);
        }
      }, CHECK_MS);
    })();
    return () => {
      dead = true;
      if (timer) clearInterval(timer);
      if (stream) stream.getTracks().forEach((t) => t.stop());
    };
  }, [retry]);

  if (camera === "refused") {
    return (
      <div style={page}><div className="card" style={{ maxWidth: 460, padding: 22 }}>
        <h2 style={{ marginTop: 0 }}>The pilot needs your camera.</h2>
        <p className="dash-sub">During the pilot, the 3D lab checks with your camera that you are at the screen. Allow the camera for this site in your browser, then try again. Nothing is recorded.</p>
        <button className="btn primary" type="button" onClick={() => { setCamera("starting"); setRetry((r) => r + 1); }}>Try again</button>
        <Link className="btn" to="/student" style={{ textDecoration: "none", marginLeft: 8 }}>Back to portal</Link>
        <button className="login-link" type="button" style={{ display: "block", marginTop: 12, fontSize: 12 }} onClick={onLeave}>Leave the pilot</button>
      </div></div>
    );
  }
  return (
    <div style={{ position: "relative" }}>
      {children}
      {twoFaces && !paused && (
        <div role="status" style={{ position: "fixed", top: 12, left: "50%", transform: "translateX(-50%)", zIndex: 2000, background: "var(--signal, #b4842a)", color: "#fff", padding: "6px 14px", borderRadius: 999, fontSize: 13, boxShadow: "0 2px 8px rgba(0,0,0,0.2)" }}>
          Someone else is in view. During the pilot, the 3D lab is for your use only.
        </div>
      )}
      {lost && (
        <div role="alert" style={{ position: "fixed", inset: 0, zIndex: 1950, background: "rgba(16,23,32,0.88)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div className="card" style={{ maxWidth: 380, padding: 20, textAlign: "center" }}>
            <h3 style={{ marginTop: 0 }}>Paused: your camera stopped</h3>
            <p className="dash-sub" style={small}>During the pilot the camera must stay on. Switch it back on, then press the button.</p>
            <button className="btn primary" type="button" onClick={() => { setLost(false); setCamera("starting"); setRetry((r) => r + 1); }}>Turn the camera on again</button>
          </div>
        </div>
      )}
      {paused && (
        <div role="alert" style={{ position: "fixed", inset: 0, zIndex: 1900, background: "rgba(16,23,32,0.82)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <div className="card" style={{ maxWidth: 380, padding: 20, textAlign: "center" }}>
            <h3 style={{ marginTop: 0 }}>Paused: we can't see you</h3>
            <p className="dash-sub" style={small}>Sit in front of your camera and the 3D lab carries on by itself.</p>
          </div>
        </div>
      )}
      <div style={{ position: "fixed", right: 12, bottom: 12, zIndex: 2100, background: "var(--surface, #fff)", border: "1px solid var(--border)", borderRadius: 10, padding: 6, boxShadow: "0 2px 10px rgba(0,0,0,0.15)", width: 150, fontSize: 11 }}>
        <video ref={videoRef} muted playsInline style={{ width: "100%", borderRadius: 6, transform: "scaleX(-1)", background: "#000", display: "block" }} />
        <div style={{ display: "flex", alignItems: "center", gap: 5, marginTop: 4 }}>
          <span style={{ width: 7, height: 7, borderRadius: 99, background: check === "unavailable" ? "#999" : "#d33", display: "inline-block" }} />
          <span>{check === "unavailable" ? "Camera on (check unavailable)" : check === "loading" ? "Starting the check…" : "Camera on: pilot check running"}</span>
        </div>
        <button type="button" onClick={onLeave} style={{ marginTop: 4, fontSize: 11, background: "none", border: "none", padding: 0, color: "var(--ink-soft, #555)", textDecoration: "underline", cursor: "pointer" }}>Leave the pilot</button>
      </div>
    </div>
  );
}
