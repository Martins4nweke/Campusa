import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { LiveKitRoom, VideoConference, RoomAudioRenderer, StartAudio } from "@livekit/components-react";
import "@livekit/components-styles";
import { studyApi, getStudyToken, getStudyUser } from "../lib/studyApi.js";
import { setStudyLiveCode } from "../lib/studyVoice.js";
import * as studyNotes from "../lib/studyNotes.js";
import { STUDY_ID } from "../components/MedVRDocument.jsx";
import { LecturerMedVR, StudentMedVR } from "../components/MedVRLaunch.jsx";
import { LecturerDocSync, StudentDocSync } from "../components/LectureDocs.jsx";

// Ossevia Study live lecture (step 1): the lecturer's link opens here. The lecturer who made it sees themselves and the
// students; a student types a name and joins with no account. Camera and voice only for now; the 3D lab joins in step 2.
const wrap = { minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16, background: "var(--paper)" };

const LIVE_OPTIONS = {
  adaptiveStream: true,
  dynacast: true,
  videoCaptureDefaults: { resolution: { width: 640, height: 360, frameRate: 24 } },
  publishDefaults: { simulcast: false, videoEncoding: { maxBitrate: 500_000, maxFramerate: 24 } },
};

export default function StudyLive() {
  const { code: raw } = useParams();
  const code = String(raw || "").toUpperCase();
  const navigate = useNavigate();
  const me = getStudyUser();
  const [info, setInfo] = useState(null);
  const [session, setSession] = useState(null); // { url, token, host }
  const [name, setName] = useState(() => {
    try { return sessionStorage.getItem("medvr_live_name") || ""; } catch { return ""; }
  });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(false);
  const [connected, setConnected] = useState(false);
  const [copied, setCopied] = useState(false);
  const [labOn, setLabOn] = useState(false);
  const [labSide, setLabSide] = useState(false);
  const [split, setSplit] = useState(50);
  const [doc, setDoc] = useState(null); // the note the lecturer is showing: { id, page, scroll }
  const [studentDoc, setStudentDoc] = useState({ doc: null });
  const [shareMsg, setShareMsg] = useState("");
  const sharedRef = useRef(new Set());
  const onStudentDoc = useCallback((d) => setStudentDoc(d), []);

  // A note must be copied to the server before students can open it (it lives in the lecturer's own browser).
  async function pickDoc(next) {
    if (next?.id && !sharedRef.current.has(next.id)) {
      setShareMsg("Sharing the note with your students...");
      try {
        await studyApi.liveShareNote(code, next.id, await studyNotes.getShareable(next.id));
        sharedRef.current.add(next.id);
        setShareMsg("");
      } catch (e) {
        setShareMsg(e.message);
        return;
      }
    }
    setDoc(next);
  }

  // The lab needs the lecture code to ask for speech (Voice) while this lecturer is hosting.
  const hosting = !!session?.host;
  useEffect(() => {
    setStudyLiveCode(hosting ? code : "");
    return () => setStudyLiveCode("");
  }, [hosting, code]);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const i = await studyApi.liveInfo(code);
        if (dead) return;
        setInfo(i);
        if (i.live && getStudyToken() && me?.role === "lecturer") {
          try {
            const s = await studyApi.liveHost(code);
            if (!dead) setSession({ url: s.url, token: s.token, host: true });
          } catch {
            /* not this lecturer's lecture: join as a guest below */
          }
        }
      } catch (e) {
        if (!dead) setError(e.message);
      }
    })();
    return () => {
      dead = true;
    };
  }, [code]);

  async function join(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const s = await studyApi.liveJoin(code, name);
      try { sessionStorage.setItem("medvr_live_name", name); } catch { /* fine */ }
      setLeft(false);
      setConnected(false);
      setSession({ url: s.url, token: s.token, host: false });
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function end() {
    if (!window.confirm("End this lecture for everyone?")) return;
    await studyApi.liveEnd(code).catch(() => {});
    navigate("/study");
  }
  function copy() {
    const link = `${window.location.origin}/live/${code}`;
    (navigator.clipboard ? navigator.clipboard.writeText(link) : Promise.reject()).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); }).catch(() => window.prompt("Copy this link:", link));
  }

  if (error && !info) return <div style={wrap}><div className="card" style={{ maxWidth: 420, padding: 22 }}><h2 style={{ marginTop: 0 }}>Live lecture</h2><p>{error}</p><Link to="/">Ossevia home</Link></div></div>;
  if (!info) return <div style={{ padding: 40 }}>Opening the lecture...</div>;
  if (!info.live) return <div style={wrap}><div className="card" style={{ maxWidth: 420, padding: 22 }}><h2 style={{ marginTop: 0 }}>This lecture has ended.</h2><p className="dash-sub">{info.title}</p><Link to="/">Ossevia home</Link></div></div>;

  if (session?.host && left) {
    return (
      <div style={wrap}>
        <div className="card" style={{ maxWidth: 420, width: "100%", padding: 22, display: "grid", gap: 12 }}>
          <h2 style={{ margin: 0 }}>{connected ? "You were disconnected." : "We could not connect."}</h2>
          <p className="dash-sub" style={{ margin: 0 }}>Check your internet and reconnect. Your lecture is still open and students can wait.</p>
          {error && <p style={{ margin: 0, color: "var(--flag)", fontSize: 14 }}>{error}</p>}
          <button className="btn primary" disabled={busy} onClick={async () => {
            setBusy(true); setError("");
            try { const s2 = await studyApi.liveHost(code); setConnected(false); setLeft(false); setSession({ url: s2.url, token: s2.token, host: true }); } catch (e) { setError(e.message); } finally { setBusy(false); }
          }}>{busy ? "Reconnecting..." : "Reconnect"}</button>
          <button className="btn" onClick={end}>End lecture</button>
        </div>
      </div>
    );
  }
  if (!session || left) {
    return (
      <div style={wrap}>
        <form className="card" onSubmit={join} style={{ maxWidth: 420, width: "100%", padding: 22, display: "grid", gap: 12 }}>
          <div>
            <h2 style={{ margin: "0 0 4px" }}>{info.title}</h2>
            <p className="dash-sub" style={{ margin: 0 }}>{left ? (connected ? "You left the lecture." : "We could not connect. Check your internet and try again.") : "A live lecture on Ossevia. No account needed."}</p>
          </div>
          <label style={{ display: "grid", gap: 6, fontSize: 14 }}>
            Your name
            <input value={name} onChange={(e) => setName(e.target.value)} maxLength={60} placeholder="For example: Chidi Obi" autoComplete="name" style={{ padding: "10px 12px", borderRadius: 8, border: "1px solid var(--border)", fontSize: 16 }} />
          </label>
          {error && <p style={{ margin: 0, color: "var(--flag)", fontSize: 14 }}>{error}</p>}
          <button className="btn primary" type="submit" disabled={busy || name.trim().length < 2}>{busy ? "Joining..." : left ? "Join again" : "Join the lecture"}</button>
        </form>
      </div>
    );
  }

  return (
    <div style={{ position: "fixed", inset: 0, display: "flex", flexDirection: "column", background: "#0b1416" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 14px", background: "rgba(10,22,24,0.96)", color: "#e7efee", flexWrap: "wrap" }}>
        <strong style={{ fontFamily: "var(--serif)" }}>Ossevia</strong>
        <span style={{ fontSize: 14, opacity: 0.85 }}>{info.title}</span>
        <span style={{ flex: 1 }} />
        {shareMsg && <span style={{ fontSize: 13, color: "#f2c9c0" }}>{shareMsg}</span>}
        {session.host && <button type="button" className="btn" aria-pressed={labOn} onClick={() => setLabOn((v) => !v)}>{labOn ? "Close 3D lab" : "3D lab"}</button>}
        {session.host && <button type="button" className="btn" onClick={copy}>{copied ? "Link copied" : "Copy student link"}</button>}
        {session.host ? <button type="button" className="btn danger" onClick={end}>End lecture</button> : <button type="button" className="btn" onClick={() => setLeft(true)}>Leave</button>}
      </div>
      <div style={{ flex: 1, minHeight: 0, position: "relative" }}>
        <LiveKitRoom
          serverUrl={session.url}
          token={session.token}
          connect
          audio={session.host}
          video={session.host}
          // stage 87: the lecturer's picture is sent at 360p, 24 pictures a second and at most 0.5 Mbps (the lecture is
          // mostly the 3D lab and notes), and only to people who are watching. This is what keeps the video bandwidth
          // bill small when many students join.
          options={LIVE_OPTIONS}
          data-lk-theme="default"
          style={{ height: "100%" }}
          onConnected={() => setConnected(true)}
          onDisconnected={() => setLeft(true)}
          onError={(e) => console.error("[study-live]", e)}
        >
          <VideoConference />
          <RoomAudioRenderer />
          <StartAudio label="Tap to turn on sound" />
          {session.host && (
            <LecturerMedVR on={labOn} onClose={() => setLabOn(false)} lectureId={STUDY_ID} side={labSide} onSideChange={setLabSide} split={split} onSplitChange={setSplit} boardOn={false} docState={doc} onDoc={pickDoc} gateMode="study" />
          )}
          {session.host && <LecturerDocSync doc={doc} full={false} withBoard={false} split={split} />}
          {!session.host && <StudentDocSync onChange={onStudentDoc} />}
          {!session.host && <StudentMedVR attendanceId={`study-live:${code}`} docState={studentDoc.doc} />}
        </LiveKitRoom>
      </div>
    </div>
  );
}
