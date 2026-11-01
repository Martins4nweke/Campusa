import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LiveKitRoom, RoomAudioRenderer, StartAudio, useLocalParticipant, useParticipants } from "@livekit/components-react";
import "@livekit/components-styles";
import Brand from "../components/Brand.jsx";
import { getToken, getStoredStaff } from "../lib/staffApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";

// A staff audio meeting room (2026-11-01). Signed-in staff join directly; anyone else types a name and e-mail.
// Everyone starts muted. Raise a hand with the hand button; the host sees who is waiting to speak.
function Clock({ startedAt, maxMinutes }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  const pad = (n) => String(n).padStart(2, "0");
  const fmt = (ms) => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 3600)}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
  };
  const start = new Date(startedAt).getTime();
  const left = start + maxMinutes * 60000 - now;
  return (
    <p className="dash-sub" style={{ margin: "6px 0" }} aria-live="off">
      Meeting time {fmt(now - start)}. {left < 600000 ? <strong style={{ color: "#8e2b1b" }}>Ends in {fmt(left)}.</strong> : `Ends by itself in ${fmt(left)}.`}
    </p>
  );
}

function Controls({ host, code, info, onEnd, onLeave }) {
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const people = useParticipants();
  const [hand, setHand] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [waiting, setWaiting] = useState([]);
  useEffect(() => {
    if (!host || !info.approval) return undefined;
    let dead = false;
    const tick = async () => {
      try {
        const r = await meetingsApi.waiting(code);
        if (!dead) setWaiting(r.waiting || []);
      } catch {
        /* try again on the next tick */
      }
    };
    tick();
    const t = setInterval(tick, 3000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [host, code, info.approval]);
  async function decide(body) {
    setWaiting((w) => (body.all ? [] : w.filter((x) => x.id !== body.id)));
    try {
      await meetingsApi.admit(code, body);
    } catch (e) {
      setErr(e.message);
    }
  }
  async function hostDo(fn, done) {
    setErr("");
    setNote("");
    try {
      await fn();
      setNote(done);
    } catch (e) {
      setErr(e.message);
    }
  }
  async function mic() {
    setErr("");
    try {
      await localParticipant.setMicrophoneEnabled(!isMicrophoneEnabled);
    } catch {
      setErr("The microphone could not be turned on. Allow the microphone for this site and try again.");
    }
  }
  function toggleHand() {
    const next = !hand;
    setHand(next);
    localParticipant.setAttributes({ hand: next ? "1" : "" }).catch(() => {});
  }
  const sorted = [...people].sort((a, b) => (b.attributes?.hand ? 1 : 0) - (a.attributes?.hand ? 1 : 0));
  return (
    <>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "14px 0" }}>
        <button className={"btn" + (isMicrophoneEnabled ? " primary" : "")} onClick={mic}>{isMicrophoneEnabled ? "Mute myself" : "Unmute myself"}</button>
        <button className={"btn" + (hand ? " primary" : "")} onClick={toggleHand}>{hand ? "Lower hand" : "Raise hand"}</button>
        {host && <button className="btn" onClick={() => hostDo(() => meetingsApi.muteAll(code), "Everyone else is muted. They can unmute themselves.")}>Mute everyone</button>}
        {host ? <button className="btn danger" onClick={onEnd}>End meeting for everyone</button> : <button className="btn" onClick={onLeave}>Leave</button>}
      </div>
      {host && info.approval && waiting.length > 0 && (
        <div className="card builder-card" style={{ margin: "10px 0" }} aria-live="polite">
          <strong>{waiting.length} waiting to join</strong>
          {waiting.length > 1 && (
            <span style={{ marginLeft: 10 }}>
              <button className="btn primary" style={{ padding: "2px 10px", fontSize: 12 }} onClick={() => decide({ all: true })}>Admit all</button>
            </span>
          )}
          <ul style={{ listStyle: "none", margin: "6px 0 0", padding: 0, maxHeight: "30vh", overflow: "auto" }}>
            {waiting.map((w) => (
              <li key={w.id} style={{ display: "flex", gap: 8, alignItems: "center", padding: "5px 0", borderTop: "1px solid #e3e6e3" }}>
                <span style={{ flex: 1 }}>{w.name}<span className="dash-sub" style={{ marginLeft: 6 }}>{w.email}</span></span>
                <button className="btn primary" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => decide({ id: w.id })}>Admit</button>
                <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => decide({ id: w.id, allow: false })}>Deny</button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <Clock startedAt={info.startedAt} maxMinutes={info.maxMinutes} />
      {err && <p className="error-box">{err}</p>}
      {note && <p className="dash-notice">{note}</p>}
      <h3 style={{ fontSize: 15, margin: "10px 0 6px" }}>In the meeting ({people.length})</h3>
      <ul style={{ listStyle: "none", margin: 0, padding: 0, maxHeight: "50vh", overflow: "auto" }}>
        {sorted.map((p) => (
          <li key={p.identity} style={{ display: "flex", gap: 8, alignItems: "center", padding: "6px 0", borderTop: "1px solid #e3e6e3" }}>
            <span style={{ width: 10, height: 10, borderRadius: 5, background: p.isSpeaking ? "#1f9d55" : p.isMicrophoneEnabled ? "#9bb" : "#ccc" }} aria-hidden="true" />
            <span style={{ flex: 1 }}>{p.name || "Guest"}{p.isLocal ? " (you)" : ""}</span>
            {p.attributes?.hand ? <span title="Hand raised">&#9995;</span> : null}
            {!p.isMicrophoneEnabled && <span style={{ color: "#888", fontSize: 12 }}>muted</span>}
            {host && !p.isLocal && (
              <>
                {p.isMicrophoneEnabled && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => hostDo(() => meetingsApi.mute(code, p.identity), `${p.name || "Guest"} is muted.`)}>Mute</button>}
                <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => { if (window.confirm(`Remove ${p.name || "this person"} from the meeting?`)) hostDo(() => meetingsApi.remove(code, p.identity), `${p.name || "Guest"} was removed.`); }}>Remove</button>
              </>
            )}
          </li>
        ))}
      </ul>
    </>
  );
}

export default function MeetingRoom() {
  const { code } = useParams();
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const signedIn = !!(staff && getToken());
  const [info, setInfo] = useState(null);
  const [session, setSession] = useState(null);
  const [left, setLeft] = useState(false);
  const [error, setError] = useState("");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);
  const [wait, setWait] = useState(null); // { id, key, denied } while the host decides

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const i = await meetingsApi.info(code);
        if (dead) return;
        setInfo(i);
        if (i.live && signedIn && !tried.current) {
          tried.current = true;
          const s = await meetingsApi.join(code);
          if (!dead) accept(s);
        }
      } catch (e) {
        if (!dead) setError(e.message);
      }
    })();
    return () => {
      dead = true;
    };
  }, [code, signedIn]);

  function accept(s) {
    if (s.waiting) setWait({ id: s.requestId, key: s.key, denied: false });
    else setSession(s);
  }
  // While waiting to be admitted, ask the server every 3 seconds.
  useEffect(() => {
    if (!wait || wait.denied || session) return undefined;
    let dead = false;
    const t = setInterval(async () => {
      try {
        const r = await meetingsApi.request(code, wait.id, wait.key);
        if (dead) return;
        if (r.status === "admitted") setSession(r);
        else if (r.status === "denied") setWait((w) => ({ ...w, denied: true }));
      } catch (e) {
        if (!dead) {
          setError(e.message);
          setWait(null);
        }
      }
    }, 3000);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [wait, session, code]);

  async function joinGuest(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      accept(await meetingsApi.joinGuest(code, name, email));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function end() {
    try {
      await meetingsApi.end(code);
    } catch {
      /* the room closes anyway when the time is up */
    }
    setLeft(true);
  }

  const shell = (children) => (
    <div style={{ minHeight: "100vh", background: "var(--sand, #f4f5f2)" }}>
      <header style={{ padding: "12px 20px", display: "flex", alignItems: "center", gap: 12 }}>
        <Brand size={20} />
        <strong>{info?.title || "Staff meeting"}</strong>
      </header>
      <div style={{ maxWidth: 560, margin: "0 auto", padding: "10px 16px 50px" }}>{children}</div>
    </div>
  );

  if (error && !session) return shell(<p className="error-box">{error}</p>);
  if (left) {
    return shell(
      <div className="card builder-card">
        <h2 style={{ fontSize: 18 }}>You have left the meeting</h2>
        <p className="dash-sub">{signedIn ? "You can go back to your dashboard." : "You can close this page."}</p>
        {signedIn && <button className="btn primary" onClick={() => navigate("/staff/meetings")}>Back to meetings</button>}
      </div>
    );
  }
  if (!info) return shell(<p className="dash-sub">Loading...</p>);
  if (!info.live) return shell(<p className="error-box">This meeting has ended.</p>);
  if (!session && wait) {
    return shell(
      <div className="card builder-card" aria-live="polite">
        {wait.denied ? (
          <>
            <h2 style={{ fontSize: 18 }}>The host did not let you in</h2>
            <p className="dash-sub">You can close this page.</p>
          </>
        ) : (
          <>
            <h2 style={{ fontSize: 18 }}>Waiting for the host to let you in</h2>
            <p className="dash-sub">Please keep this page open. You will join automatically.</p>
          </>
        )}
      </div>
    );
  }
  if (!session) {
    if (signedIn) return shell(<p className="dash-sub">Joining...</p>);
    return shell(
      <form className="card builder-card" onSubmit={joinGuest}>
        <h2 style={{ fontSize: 18 }}>Join this meeting as a guest</h2>
        <p className="dash-sub">You do not need a Varsitor account. Type your name and e-mail address (no e-mail is sent to you). You will join muted{info.approval ? ", after the host lets you in" : ""}.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" style={{ width: "100%", margin: "6px 0" }} />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your e-mail address" type="email" autoComplete="email" style={{ width: "100%", margin: "6px 0" }} />
        <button className="btn primary" disabled={busy}>{busy ? "Joining..." : "Join"}</button>
        <p className="dash-sub" style={{ marginTop: 8 }}>Staff of an institution on Varsitor can <a href="/staff/login">sign in</a> instead.</p>
      </form>
    );
  }
  return shell(
    <LiveKitRoom serverUrl={session.url} token={session.token} connect audio={false} video={false} onDisconnected={() => setLeft(true)} onError={(e) => console.error("[meeting]", e)}>
      <RoomAudioRenderer />
      <StartAudio label="Tap to turn on sound" />
      <Controls host={session.host} code={code} info={info} onEnd={end} onLeave={() => setLeft(true)} />
    </LiveKitRoom>
  );
}
