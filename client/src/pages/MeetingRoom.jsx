// Meetings, final build (2026-11-29): joining, staying connected and leaving. The room itself is
// components/MeetRoomView.jsx. Signed-in staff and students join as themselves; anyone else types a name and e-mail
// (guests come back as the same person after a drop, with a signed rejoin pass). Everyone joins muted.
// Connection: LiveKit's own reconnect does the work (it keeps the same connection through network changes). Only when
// LiveKit gives up does the page fetch a fresh key and go back in as the same person.
import { useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LiveKitRoom, RoomAudioRenderer } from "@livekit/components-react";
import { DisconnectReason, Room, RoomEvent } from "livekit-client";
import "@livekit/components-styles";
import { getToken, getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStudentToken, getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import MeetingNotes from "../components/MeetingNotes.jsx";
import MeetRoomView, { AUDIO_CAPTURE, publishFor } from "../components/MeetRoomView.jsx";
import "./Meetings.css";
import "./MeetRoom.css";

const RECONNECT = { nextRetryDelayInMs: (ctx) => (ctx.retryCount >= 30 ? null : Math.min(300 * 2 ** ctx.retryCount, 5000)) };
const CONNECT_OPTS = { autoSubscribe: true, maxRetries: 3, peerConnectionTimeout: 30000, websocketTimeout: 25000 };
const roomOptions = (saver) => ({
  audioCaptureDefaults: AUDIO_CAPTURE,
  publishDefaults: publishFor(saver),
  reconnectPolicy: RECONNECT,
  disconnectOnPageLeave: false, // a phone that switches app must not drop out
  adaptiveStream: true, // a shared screen's video goes only to people looking at it, at the size shown
  dynacast: true,
});
// LiveKit throws everyone out for a full fresh join when their own quality reads "lost" for 10 s while the mic is on.
// On African mobile networks that reading comes and goes while the sound is fine, so it is switched off; a connection
// that really fails is still repaired by LiveKit's normal reconnect.
function keepInRoom(room) {
  const e = room?.engine;
  if (e && typeof e.scheduleLostQualityReconnect === "function" && !e.__varsitorKeep) {
    e.scheduleLostQualityReconnect = () => {};
    e.__varsitorKeep = true;
  }
}

const SAVE_KEY = (code) => "varsitor:meet:" + code;
const loadSaved = (code) => {
  try {
    const v = JSON.parse(localStorage.getItem(SAVE_KEY(code)) || "null");
    return v && v.at > Date.now() - 12 * 3600000 ? v : null;
  } catch {
    return null;
  }
};
const saveRejoin = (code, v) => {
  try {
    if (v) localStorage.setItem(SAVE_KEY(code), JSON.stringify({ ...v, at: Date.now() }));
    else localStorage.removeItem(SAVE_KEY(code));
  } catch {
    /* private browsing */
  }
};
const SAVER_KEY = "varsitor:meetingLowData"; // same key as before, so people keep their choice
const storedSaver = () => {
  try {
    const v = localStorage.getItem(SAVER_KEY);
    if (v === "1") return true;
    if (v === "0") return false;
  } catch {
    /* no storage */
  }
  return !!navigator.connection?.saveData; // the phone itself is set to save data
};
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));

function RoomWatcher({ code }) {
  useEffect(() => {
    const t = setInterval(() => {
      meetingsApi
        .info(code)
        .then((i) => i.live && window.location.reload())
        .catch(() => {});
    }, 12000 + Math.floor(Math.random() * 4000));
    return () => clearInterval(t);
  }, [code]);
  return null;
}

export default function MeetingRoom() {
  const { code } = useParams();
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const signedIn = !!(staff && getToken());
  const studentIn = !signedIn && !!(getStoredStudent() && getStudentToken());
  const saved = useMemo(() => (signedIn || studentIn ? null : loadSaved(code)), [code, signedIn, studentIn]);
  const [info, setInfo] = useState(null);
  const [session, setSession] = useState(null);
  const [left, setLeft] = useState(false);
  const [leftWhy, setLeftWhy] = useState("");
  const [error, setError] = useState("");
  const [trouble, setTrouble] = useState("");
  const [expired, setExpired] = useState("");
  const [name, setName] = useState(saved?.name || "");
  const [email, setEmail] = useState(saved?.email || "");
  const [busy, setBusy] = useState(false);
  const [wait, setWait] = useState(null);
  const [saver, setSaver] = useState(storedSaver);
  const [reconnecting, setReconnecting] = useState(false);
  const tried = useRef(false);
  const lastToken = useRef("");
  if (session?.token) lastToken.current = session.token;
  const rejoining = useRef(false);
  const leaving = useRef(false);
  const fails = useRef(0);
  const everIn = useRef(false);
  const lastErr = useRef("");
  const rejoinRef = useRef(saved?.kind === "request" ? { kind: "request", id: saved.id, key: saved.key } : { kind: studentIn ? "student" : "staff" });

  const room = useMemo(() => {
    if (!session) return null;
    const r = new Room(roomOptions(saver));
    const keep = () => keepInRoom(r);
    r.on(RoomEvent.SignalConnected, keep).on(RoomEvent.ConnectionStateChanged, keep).on(RoomEvent.Reconnected, keep);
    return r;
  }, [session?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    everIn.current = false;
  }, [session?.token]);

  // Closing the tab leaves properly; a page the browser froze and brings back from memory is reloaded.
  useEffect(() => {
    if (!room) return undefined;
    const bye = () => {
      leaving.current = true;
      room.disconnect().catch(() => {});
    };
    const show = (e) => e.persisted && window.location.reload();
    window.addEventListener("beforeunload", bye);
    window.addEventListener("pageshow", show);
    return () => {
      window.removeEventListener("beforeunload", bye);
      window.removeEventListener("pageshow", show);
    };
  }, [room]);

  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        const i = await meetingsApi.info(code);
        if (dead) return;
        setInfo(i);
        if (!i.live || tried.current) return;
        if (signedIn) {
          tried.current = true;
          rejoinRef.current = { kind: "staff" };
          const s = await meetingsApi.join(code);
          if (!dead) accept(s);
        } else if (studentIn) {
          tried.current = true;
          rejoinRef.current = { kind: "student" };
          const s = await meetingsApi.studentJoin(code);
          if (!dead) accept(s);
        } else if (saved?.kind === "request") {
          tried.current = true;
          setWait({ id: saved.id, key: saved.key, denied: false });
        }
      } catch (e) {
        if (dead) return;
        if (e.status === 401 && (signedIn || studentIn)) {
          if (signedIn) clearSession();
          else clearStudentSession();
          tried.current = false;
          setExpired(signedIn ? "staff" : "student");
          return;
        }
        setError(e.message);
      }
    })();
    return () => {
      dead = true;
    };
  }, [code, signedIn, studentIn]); // eslint-disable-line react-hooks/exhaustive-deps

  function accept(s) {
    if (s.waiting) {
      rejoinRef.current = { kind: "request", id: s.requestId, key: s.key };
      if (!signedIn) saveRejoin(code, { kind: "request", id: s.requestId, key: s.key, name, email });
      setWait({ id: s.requestId, key: s.key, denied: false });
      return;
    }
    if (s.rejoin && rejoinRef.current.kind === "guest") {
      rejoinRef.current = { ...rejoinRef.current, pass: s.rejoin };
      saveRejoin(code, { kind: "guest", name: rejoinRef.current.name, email: rejoinRef.current.email, pass: s.rejoin });
    }
    setSession(s);
  }

  // Waiting room: ask every 3 seconds.
  useEffect(() => {
    if (!wait || wait.denied || session) return undefined;
    let dead = false;
    const t = setInterval(async () => {
      try {
        const r = await meetingsApi.request(code, wait.id, wait.key);
        if (dead) return;
        if (r.status === "admitted") {
          rejoinRef.current = { kind: "request", id: wait.id, key: wait.key };
          setSession(r);
        } else if (r.status === "denied") {
          saveRejoin(code, null);
          setWait((w) => ({ ...w, denied: true }));
        }
      } catch (e) {
        if (!dead) {
          saveRejoin(code, null);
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
      const pass = saved?.kind === "guest" ? saved.pass : null;
      rejoinRef.current = { kind: "guest", name, email, pass };
      accept(await meetingsApi.joinGuest(code, name, email, pass));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function rejoin() {
    if (rejoining.current || leaving.current) return;
    rejoining.current = true;
    setSession(null);
    setReconnecting(true);
    let back = false;
    let over = false;
    await sleep(Math.floor(Math.random() * 1500));
    for (let i = 0; i < 60 && !back && !leaving.current; i += 1) {
      try {
        const r = rejoinRef.current;
        let s;
        if (r.kind === "request") {
          const x = await meetingsApi.request(code, r.id, r.key);
          if (x.status === "denied") {
            over = true;
            break;
          }
          if (x.status !== "admitted") {
            setWait({ id: r.id, key: r.key, denied: false });
            back = true;
            break;
          }
          s = x;
        } else if (r.kind === "guest") s = await meetingsApi.joinGuest(code, r.name, r.email, r.pass);
        else if (r.kind === "student") s = await meetingsApi.studentJoin(code);
        else s = await meetingsApi.join(code);
        accept(s);
        back = true;
      } catch (e) {
        if (/ended|removed|not found|not right|only for/i.test(e.message || "")) {
          over = true;
          setLeftWhy(e.message);
          break;
        }
        await sleep(Math.min(2000 + i * 1000, 8000));
      }
    }
    rejoining.current = false;
    setReconnecting(false);
    if (!back && !leaving.current) {
      if (over) setLeft(true);
      else setTrouble("We could not reach the meeting for several minutes.");
    }
  }

  function onDisconnected(reason) {
    if (leaving.current) return;
    if (reason === DisconnectReason.PARTICIPANT_REMOVED || reason === DisconnectReason.ROOM_DELETED || reason === DisconnectReason.ROOM_CLOSED) {
      leaving.current = true;
      saveRejoin(code, null);
      setLeftWhy(reason === DisconnectReason.PARTICIPANT_REMOVED ? "The host removed you from the meeting." : "The meeting has ended.");
      setLeft(true);
      return;
    }
    if (reason === DisconnectReason.DUPLICATE_IDENTITY) {
      leaving.current = true;
      setLeftWhy("You opened this meeting on another phone, computer or tab, so this one was closed.");
      setLeft(true);
      return;
    }
    if (!everIn.current) {
      fails.current += 1;
      if (reason === DisconnectReason.USER_REJECTED || fails.current >= 4) {
        setSession(null);
        setTrouble(lastErr.current || "The meeting's sound service did not let us connect.");
        return;
      }
    }
    rejoin();
  }

  function toggleSaver() {
    const next = !saver;
    setSaver(next);
    try {
      localStorage.setItem(SAVER_KEY, next ? "1" : "0");
    } catch {
      /* this meeting only */
    }
  }
  function leave() {
    leaving.current = true;
    saveRejoin(code, null);
    room?.disconnect().catch(() => {});
    setLeft(true);
  }
  function end() {
    leaving.current = true;
    saveRejoin(code, null);
    meetingsApi.end(code).catch(() => {});
    room?.disconnect().catch(() => {});
    setLeft(true);
  }
  function rejoinAfterLeaving() {
    leaving.current = false;
    setLeft(false);
    setLeftWhy("");
    fails.current = 0;
    rejoin();
  }

  const logo = info?.brand?.logoPath || info?.institution?.logoPath;
  const title = info?.displayName || (info?.brand ? "Meeting" : info?.title || "Staff meeting");
  const sub = info?.displayName ? (info.title && !["Meeting", "Staff meeting"].includes(info.title) ? info.title : "") : info?.brand ? `${info.brand.name} · Part of ${info.brand.parent}` : "";
  const inRoom = !!session && !left && !trouble;

  const shell = (children) => (
    <div className={"mr" + (inRoom ? " in" : "")}>
      <header className="mr-top">
        {logo && <img className="mr-logo" src={logoSrc(logo)} alt="" />}
        <div className="mr-title">
          <strong>{title}</strong>
          {sub && <small>{sub}</small>}
        </div>
        <span className="mr-brand">Varsitor</span>
      </header>
      {inRoom ? children : <div className="mr-lobby">{children}</div>}
    </div>
  );

  if (error && !session) {
    return shell(
      <div className="mr-card">
        <p className="error-box">{error}</p>
        <button className="btn primary" onClick={() => window.location.reload()}>
          Try again
        </button>
      </div>
    );
  }
  if (left) {
    return shell(
      <div className="mr-card">
        <h2>You left the meeting</h2>
        {leftWhy && <p className="mtg-sub">{leftWhy}</p>}
        <div className="mr-row">
          {!/ended|removed/i.test(leftWhy) && info?.live && (
            <button className="btn" onClick={rejoinAfterLeaving}>
              Rejoin
            </button>
          )}
          {signedIn && (
            <button className="btn primary" onClick={() => navigate("/staff/meetings")}>
              Back to meetings
            </button>
          )}
          {studentIn && (
            <button className="btn primary" onClick={() => navigate("/student/meetings")}>
              Back to meetings
            </button>
          )}
        </div>
        {!signedIn && !studentIn && <p className="mtg-sub">You can close this page.</p>}
      </div>
    );
  }
  if (trouble) {
    return shell(
      <div className="mr-card" role="alert">
        <h2>We could not connect you</h2>
        <p className="mtg-sub">{trouble}</p>
        <p className="mtg-sub">Check that your phone has data or Wi-Fi, then try again. If many people see this at once, tell the host: the meeting service may be full.</p>
        <button
          className="btn primary"
          onClick={() => {
            fails.current = 0;
            setTrouble("");
            rejoin();
          }}
        >
          Try again
        </button>
        {lastToken.current && <MeetingNotes code={code} token={lastToken.current} standalone />}
      </div>
    );
  }
  if (!info) return shell(<div className="mr-card mr-load">Loading the meeting...</div>);
  if (!info.live && info.room) {
    return shell(
      <div className="mr-card" aria-live="polite">
        <h2>Waiting for the host</h2>
        <p className="mtg-sub">The host has not started this room yet. Keep this page open; it opens by itself when they start.</p>
        <RoomWatcher code={code} />
      </div>
    );
  }
  if (!info.live) return shell(<div className="mr-card"><h2>This meeting has ended</h2></div>);
  if (reconnecting && !session) {
    return shell(
      <div className="mr-card" role="status">
        <h2>Reconnecting...</h2>
        <p className="mtg-sub">Keep this page open. You go back in as yourself.</p>
        {lastToken.current && <MeetingNotes code={code} token={lastToken.current} standalone />}
      </div>
    );
  }
  if (!session && wait) {
    return shell(
      <div className="mr-card" aria-live="polite">
        {wait.denied ? (
          <>
            <h2>The host did not let you in</h2>
            <p className="mtg-sub">You can close this page.</p>
          </>
        ) : (
          <>
            <h2>Asking to join...</h2>
            <p className="mtg-sub">The host will let you in soon. Keep this page open.</p>
          </>
        )}
      </div>
    );
  }
  if (!session) {
    if (signedIn || studentIn) return shell(<div className="mr-card mr-load">Joining...</div>);
    return shell(
      <form className="mr-card" onSubmit={joinGuest}>
        <h2>{saved?.kind === "guest" ? "Welcome back" : "Join the meeting"}</h2>
        {expired && (
          <p className="mtg-sub">
            Your Varsitor sign-in on this device had expired. <a href={`/${expired}/login`}>Sign in again</a> to join as yourself, or join as a guest.
          </p>
        )}
        <p className="mtg-sub">No Varsitor account needed. No e-mail is sent to you. You join muted{info.approval ? ", after the host lets you in" : ""}.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className="mtg-input" required />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your e-mail address" type="email" autoComplete="email" className="mtg-input" required />
        <label className="mr-check">
          <input type="checkbox" checked={saver} onChange={toggleSaver} /> Data saver (weak internet; you can still talk)
        </label>
        <button className="btn primary mr-join" disabled={busy}>
          {busy ? "Joining..." : saved?.kind === "guest" ? "Rejoin" : "Join now"}
        </button>
        <p className="mtg-sub mr-signin">
          Staff: <a href="/staff/login">sign in</a>. Students: <a href="/student/login">sign in</a> to join a meeting you were invited to.
        </p>
      </form>
    );
  }
  return shell(
    <LiveKitRoom
      key={session.token}
      room={room}
      serverUrl={session.url}
      token={session.token}
      connect
      connectOptions={CONNECT_OPTS}
      audio={false}
      video={false}
      onConnected={() => {
        everIn.current = true;
        fails.current = 0;
      }}
      onDisconnected={onDisconnected}
      onError={(e) => {
        lastErr.current = e?.message ? `The sound service said: ${e.message}` : "";
        console.error("[meeting]", e);
      }}
    >
      <RoomAudioRenderer />
      <MeetRoomView
        host={session.host}
        roomToken={session.token}
        code={code}
        info={info}
        who={signedIn ? "staff" : studentIn ? "student" : null}
        dataSaver={saver}
        onDataSaver={toggleSaver}
        onEnd={end}
        onLeave={leave}
        onLost={rejoin}
      />
    </LiveKitRoom>
  );
}
