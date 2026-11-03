import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LiveKitRoom, RoomAudioRenderer, StartAudio, useChat, useConnectionQualityIndicator, useConnectionState, useLocalParticipant, useParticipants } from "@livekit/components-react";
import { AudioPresets, ConnectionQuality, ConnectionState, DisconnectReason } from "livekit-client";
import "@livekit/components-styles";
import { getToken, getStoredStaff } from "../lib/staffApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import "./Meetings.css";
import "./MeetingsNet.css";

// A staff audio meeting room (2026-11-01). Signed-in staff join directly; anyone else types a name and e-mail.
// Everyone starts muted. Raise a hand with the hand button; the host sees who is waiting to speak.
// Weak-network settings (2026-11-03). Built once so the options object never changes identity.
// Sound: one channel, silence sends no data (dtx), and each packet carries a copy of the one before (red), so a voice
// survives lost packets. Normal mode uses about 24 kbps; low-data mode about 12 kbps. You can talk in both.
// A longer reconnect policy: keep trying for about a minute before the room gives up.
const AUDIO_CAPTURE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
const RECONNECT = { nextRetryDelayInMs: (ctx) => (ctx.retryCount >= 14 ? null : Math.min(300 * 2 ** ctx.retryCount, 5000)) };
const roomOptions = (preset) => ({ audioCaptureDefaults: AUDIO_CAPTURE, publishDefaults: { audioPreset: preset, dtx: true, red: true }, reconnectPolicy: RECONNECT });
const ROOM_NORMAL = roomOptions(AudioPresets.speech);
const ROOM_LOW = roomOptions(AudioPresets.telephone);
const LOW_KEY = "varsitor:meetingLowData";
const storedLow = () => {
  try {
    return localStorage.getItem(LOW_KEY) === "1";
  } catch {
    return false;
  }
};

// Says so when the connection is weak or has dropped, and offers low-data mode.
function NetBanner({ lowData, onLow }) {
  const state = useConnectionState();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
  if (state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting) {
    return <p className="mtg-net bad" role="status">Your connection dropped. Trying to bring you back into the meeting...</p>;
  }
  if (quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost) {
    return (
      <p className="mtg-net warn" role="status">
        Your connection is weak. {lowData ? "Low-data mode is on. Mute yourself when you are not speaking." : "Mute yourself when you are not speaking, or use low-data mode (you can still talk)."}
        {!lowData && <> <button className="btn" onClick={onLow}>Switch to low-data mode</button></>}
      </p>
    );
  }
  return null;
}

// A small dot beside each name: how good that person's connection is.
function Quality({ p }) {
  const { quality } = useConnectionQualityIndicator({ participant: p });
  const kind = quality === ConnectionQuality.Excellent || quality === ConnectionQuality.Good ? "good" : quality === ConnectionQuality.Poor ? "poor" : quality === ConnectionQuality.Lost ? "lost" : "";
  if (!kind) return null;
  const label = kind === "good" ? "Good connection" : kind === "poor" ? "Weak connection" : "Connection lost";
  return <span className={"mtg-q " + kind} title={label} aria-label={label} />;
}

// Typed messages travel over the same connection and use almost no data: a fallback when the voice breaks up.
function MeetingChat() {
  const { chatMessages, send, isSending } = useChat();
  const [text, setText] = useState("");
  async function submit(e) {
    e.preventDefault();
    const t = text.trim().slice(0, 300);
    if (!t) return;
    setText("");
    try {
      await send(t);
    } catch {
      /* the next message will try again */
    }
  }
  return (
    <section className="mtg-card">
      <h2>Messages</h2>
      <ul className="mtg-chat" aria-live="polite">
        {chatMessages.length === 0 && <li className="mtg-sub">No messages yet. Use this if the sound is breaking up.</li>}
        {chatMessages.slice(-50).map((m, i) => (
          <li key={`${m.timestamp}-${i}`}><strong>{m.from?.name || "Guest"}{m.from?.isLocal ? " (you)" : ""}</strong> {m.message}</li>
        ))}
      </ul>
      <form className="mtg-chatform" onSubmit={submit}>
        <input className="mtg-input" value={text} maxLength={300} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" />
        <button className="btn primary" disabled={isSending || !text.trim()}>Send</button>
      </form>
    </section>
  );
}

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
    <p className="mtg-clock" aria-live="off">
      Meeting time {fmt(now - start)}. {left < 600000 ? <strong style={{ color: "#8e2b1b" }}>Ends in {fmt(left)}.</strong> : `Ends by itself in ${fmt(left)}.`}
    </p>
  );
}

function Controls({ host, code, info, onEnd, onLeave, lowData, onToggleLow }) {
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
      <div className="mtg-bar">
        <button className={"btn" + (isMicrophoneEnabled ? " primary" : "")} onClick={mic}>{isMicrophoneEnabled ? "Mute myself" : "Unmute myself"}</button>
        <button className={"btn" + (hand ? " primary" : "")} onClick={toggleHand}><span aria-hidden="true">&#9995; </span>{hand ? "Lower hand" : "Raise hand"}</button>
        <button className={"btn" + (lowData ? " primary" : "")} onClick={onToggleLow} title="Uses less data. You can still talk. It reconnects you for a few seconds.">{lowData ? "Low-data mode: on" : "Low-data mode"}</button>
        {host && <button className="btn" onClick={() => hostDo(() => meetingsApi.muteAll(code), "Everyone else is muted. They can unmute themselves.")}>Mute everyone</button>}
        {host ? <button className="btn danger" onClick={onEnd}>End meeting for everyone</button> : <button className="btn" onClick={onLeave}>Leave</button>}
      </div>
      {host && info.approval && waiting.length > 0 && (
        <div className="mtg-wait" aria-live="polite">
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
      <NetBanner lowData={lowData} onLow={onToggleLow} />
      <Clock startedAt={info.startedAt} maxMinutes={info.maxMinutes} />
      <div className="mtg-sharebar">
        <span className="mtg-sub">Invite people with this link</span>
        <input readOnly value={`${window.location.origin}/meet/${code}`} onFocus={(e) => e.target.select()} aria-label="Meeting link" />
        <button className="btn primary" onClick={async () => { try { await navigator.clipboard.writeText(`${window.location.origin}/meet/${code}`); setNote("Link copied. Paste it in a message or e-mail."); } catch { setNote("Select the link and copy it."); } }}>Copy link</button>
      </div>
      {err && <p className="error-box">{err}</p>}
      {note && <p className="dash-notice">{note}</p>}
      <section className="mtg-card">
      <h2>In the meeting ({people.length})</h2>
      <ul className="mtg-people">
        {sorted.map((p) => (
          <li key={p.identity} className="mtg-person">
            <span className={"mtg-avatar" + (p.isSpeaking ? " speaking" : "")} aria-hidden="true">{(p.name || "G").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
            <span className="name">{p.name || "Guest"}{p.isLocal ? " (you)" : ""}</span>
            <Quality p={p} />
            {p.attributes?.hand ? <span className="mtg-hand" title="Hand raised" aria-label="Hand raised">&#9995;</span> : null}
            {!p.isMicrophoneEnabled && <span className="mtg-tag">muted</span>}
            {host && !p.isLocal && (
              <>
                {p.isMicrophoneEnabled && <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => hostDo(() => meetingsApi.mute(code, p.identity), `${p.name || "Guest"} is muted.`)}>Mute</button>}
                <button className="btn" style={{ padding: "2px 8px", fontSize: 12 }} onClick={() => { if (window.confirm(`Remove ${p.name || "this person"} from the meeting?`)) hostDo(() => meetingsApi.remove(code, p.identity), `${p.name || "Guest"} was removed.`); }}>Remove</button>
              </>
            )}
          </li>
        ))}
      </ul>
      </section>
      <MeetingChat />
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
  const [lowData, setLowData] = useState(storedLow);
  const [reconnecting, setReconnecting] = useState(false);
  const rejoining = useRef(false);
  const rejoinRef = useRef({ kind: "staff" }); // how to get a fresh key if the connection drops

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const i = await meetingsApi.info(code);
        if (dead) return;
        setInfo(i);
        if (i.live && signedIn && !tried.current) {
          tried.current = true;
          rejoinRef.current = { kind: "staff" };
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
    if (s.waiting) {
      rejoinRef.current = { kind: "request", id: s.requestId, key: s.key };
      setWait({ id: s.requestId, key: s.key, denied: false });
    } else setSession(s);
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
      rejoinRef.current = { kind: "guest", name, email };
      accept(await meetingsApi.joinGuest(code, name, email));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  // A weak network can drop the connection. Do not throw the person out: ask for a fresh key and go back in.
  async function rejoin() {
    if (rejoining.current) return;
    rejoining.current = true;
    setSession(null);
    setReconnecting(true);
    let back = false;
    for (let i = 0; i < 60 && !back; i += 1) {
      try {
        const live = await meetingsApi.info(code);
        if (!live.live) break;
        const r = rejoinRef.current;
        let s;
        if (r.kind === "request") {
          const x = await meetingsApi.request(code, r.id, r.key);
          if (x.status !== "admitted") break;
          s = x;
        } else if (r.kind === "guest") s = await meetingsApi.joinGuest(code, r.name, r.email);
        else s = await meetingsApi.join(code);
        if (s.waiting) {
          rejoinRef.current = { kind: "request", id: s.requestId, key: s.key };
          setWait({ id: s.requestId, key: s.key, denied: false });
        } else setSession(s);
        back = true;
      } catch (e) {
        if (/ended/i.test(e.message || "")) break;
        await new Promise((ok) => setTimeout(ok, Math.min(2000 + i * 1000, 8000)));
      }
    }
    rejoining.current = false;
    setReconnecting(false);
    if (!back) setLeft(true);
  }
  function toggleLow() {
    const next = !lowData;
    setLowData(next);
    try {
      localStorage.setItem(LOW_KEY, next ? "1" : "");
    } catch {
      /* the choice is only kept for this meeting */
    }
    rejoin();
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
    <div className="mtg-room">
      <header className="mtg-room-top">
        <strong>{info?.title || "Staff meeting"}</strong>
        <span className="mtg-eyebrow">Varsitor staff meeting</span>
      </header>
      <div className="mtg-room-body">{children}</div>
    </div>
  );

  if (error && !session) return shell(<p className="error-box">{error}</p>);
  if (left) {
    return shell(
      <div className="mtg-card">
        <h2>You have left the meeting</h2>
        <p className="mtg-sub">{signedIn ? "You can go back to your dashboard." : "You can close this page."}</p>
        {signedIn && <button className="btn primary" onClick={() => navigate("/staff/meetings")}>Back to meetings</button>}
      </div>
    );
  }
  if (!info) return shell(<p className="mtg-sub">Loading...</p>);
  if (!info.live) return shell(<p className="error-box">This meeting has ended.</p>);
  if (reconnecting && !session) return shell(<p className="mtg-net bad" role="status">Reconnecting you to the meeting... Please keep this page open.</p>);
  if (!session && wait) {
    return shell(
      <div className="mtg-card" aria-live="polite">
        {wait.denied ? (
          <>
            <h2>The host did not let you in</h2>
            <p className="mtg-sub">You can close this page.</p>
          </>
        ) : (
          <>
            <h2>Waiting for the host to let you in</h2>
            <p className="mtg-sub">Please keep this page open. You will join automatically.</p>
          </>
        )}
      </div>
    );
  }
  if (!session) {
    if (signedIn) return shell(<p className="mtg-sub">Joining...</p>);
    return shell(
      <form className="mtg-card" onSubmit={joinGuest}>
        <h2>Join this meeting as a guest</h2>
        <p className="mtg-sub">You do not need a Varsitor account. Type your name and e-mail address (no e-mail is sent to you). You will join muted{info.approval ? ", after the host lets you in" : ""}.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className="mtg-input" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your e-mail address" type="email" autoComplete="email" className="mtg-input" />
        <label className="mtg-sub" style={{ display: "block", margin: "8px 0" }}>
          <input type="checkbox" checked={lowData} onChange={(e) => { setLowData(e.target.checked); try { localStorage.setItem(LOW_KEY, e.target.checked ? "1" : ""); } catch { /* kept for this meeting only */ } }} /> My internet is weak: use low-data mode (I can still talk)
        </label>
        <button className="btn primary" disabled={busy}>{busy ? "Joining..." : "Join"}</button>
        <p className="mtg-sub" style={{ marginTop: 12 }}>Staff of an institution on Varsitor can <a href="/staff/login">sign in</a> instead.</p>
      </form>
    );
  }
  return shell(
    <LiveKitRoom
      key={session.token}
      serverUrl={session.url}
      token={session.token}
      connect
      audio={false}
      video={false}
      options={lowData ? ROOM_LOW : ROOM_NORMAL}
      onDisconnected={(reason) => {
        if (reason === DisconnectReason.PARTICIPANT_REMOVED || reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.DUPLICATE_IDENTITY) setLeft(true);
        else if (reason !== DisconnectReason.CLIENT_INITIATED) rejoin();
      }}
      onError={(e) => console.error("[meeting]", e)}
    >
      <RoomAudioRenderer />
      <StartAudio label="Tap to turn on sound" />
      <Controls host={session.host} code={code} info={info} onEnd={end} onLeave={() => setLeft(true)} lowData={lowData} onToggleLow={toggleLow} />
    </LiveKitRoom>
  );
}
