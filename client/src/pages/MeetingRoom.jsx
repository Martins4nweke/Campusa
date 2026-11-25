import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { LiveKitRoom, MediaDeviceMenu, RoomAudioRenderer, useAudioPlayback, useChat, useConnectionQualityIndicator, useConnectionState, useLocalParticipant, useLocalParticipantPermissions, useParticipants, useRoomContext } from "@livekit/components-react";
import { ConnectionQuality, ConnectionState, DisconnectReason, Room, RoomEvent, Track, createLocalAudioTrack } from "livekit-client";
import { connectionStuck } from "../lib/meetingNet.js";
import "@livekit/components-styles";
import { getToken, getStoredStaff, clearSession } from "../lib/staffApi.js";
import { getStudentToken, getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import "./Meetings.css";
import "./MeetingsNet.css";
import { logoSrc } from "../lib/useInstitutionLogo.js";
import MeetingMusic from "./MeetingMusic.jsx";
import MeetingInvitePanel from "../components/MeetingInvitePanel.jsx";
import MeetingNotes from "../components/MeetingNotes.jsx";
import { useMeetingDocs } from "../components/MeetingDocShare.jsx";
import { useMeetingScreen } from "../components/MeetingScreenShare.jsx";
import { Icon, SignalBars, avatarColors } from "../components/MeetingIcons.jsx";
import "./MeetingRoomTidy.css";
import { LEVEL_NAMES, RATES, SAMPLE_MS, newNetState, step, setFloor, lossSince, routeOf, describeRoute, grade } from "../lib/meetingNet.js";
import MicHelp, { micProblem } from "../components/MicHelp.jsx";
import { useSmoothPlayback, useNoiseFilter, soundStatus } from "../lib/meetingSound.js";

// A staff audio meeting room (2026-11-01). Signed-in staff join directly; anyone else types a name and e-mail.
// Everyone starts muted. Raise a hand with the hand button; the host sees who is waiting to speak.
// Weak-network settings (2026-11-03). Built once so the options object never changes identity.
// Sound: one channel, silence sends no data (dtx), and each packet carries a copy of the one before (red), so a voice
// survives lost packets. Normal mode uses about 24 kbps; low-data mode about 12 kbps. You can talk in both.
// A longer reconnect policy: keep trying for about a minute before the room gives up.
const AUDIO_CAPTURE = { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 };
// Staying in the meeting (2026-11-04). People on the same network stayed in Google Meet, but were thrown out here and
// shown "rejoining". Causes found and fixed:
//  1. Low-data mode (and its automatic switch after 20 s of a "weak" reading) left the meeting and joined again.
//     It now only changes how your own voice is sent, while you stay connected.
//  2. LiveKit makes a full fresh join when your connection reads "lost" for 10 s while your microphone is on.
//     That is switched off here; a connection that really fails is still repaired by LiveKit's normal reconnect.
//  3. LiveKit disconnects when the phone pauses the page (screen off, another app opened). Now we stay connected,
//     and if the browser did cut us off we go straight back in when the page wakes.
//  4. Reconnecting now keeps trying for about two and a half minutes in the same meeting before a fresh join.
// Sound: one channel, silence sends no data (dtx), and each packet carries a copy of the one before (red), so a voice
// survives lost packets. Normal speech about 24 kbps; low-data about 12 kbps.
const RECONNECT = { nextRetryDelayInMs: (ctx) => (ctx.retryCount >= 32 ? null : Math.min(300 * 2 ** ctx.retryCount, 5000)) };
// Slow networks need longer to make the first connection, and get three tries before we count it as a failure.
const CONNECT_OPTS = { autoSubscribe: true, maxRetries: 3, peerConnectionTimeout: 30000, websocketTimeout: 25000 };
// Singing and music meetings: the browser still removes echo, but noise suppression and automatic volume are off
// (they chop sustained notes), silence suppression is off, and the sound is better (48 kbps; speech quality in low-data mode).
const MUSIC_CAPTURE = { echoCancellation: true, noiseSuppression: false, autoGainControl: false, channelCount: 1 };
// Sound fix (16 Nov 2026): voices at 8-12 kbps sounded rough and noisy in a call between South Africa and Nigeria, so
// speech is now sent at 32 kbps (low-data 24 kbps) and music at 48 kbps (low-data 32 kbps); automatic switching never
// goes below 16 kbps for speech (lib/meetingNet.js).
const VOICE = { normal: { maxBitrate: 32000 }, low: { maxBitrate: 24000 } };
const MUSIC = { normal: { maxBitrate: 48000 }, low: { maxBitrate: 32000 } };
const publishFor = (music, low) =>
  music ? { audioPreset: low ? MUSIC.low : MUSIC.normal, dtx: false, red: true } : { audioPreset: low ? VOICE.low : VOICE.normal, dtx: true, red: true };
// adaptiveStream + dynacast (screen share, 2026-11-17): a shared screen's video is sent only to people who are looking at
// it (not to a hidden tab or a card scrolled away), at the size it is shown. Voices are not affected.
const roomOptions = (music, low) => ({ audioCaptureDefaults: music ? MUSIC_CAPTURE : AUDIO_CAPTURE, publishDefaults: publishFor(music, low), reconnectPolicy: RECONNECT, disconnectOnPageLeave: false, adaptiveStream: true, dynacast: true });
// Cause 2 above: the engine is made when the room connects (and again after a fresh join), so this is applied each time.
function keepInRoom(room) {
  const e = room && room.engine;
  if (e && typeof e.scheduleLostQualityReconnect === "function" && !e.__varsitorKeep) {
    e.scheduleLostQualityReconnect = () => {};
    e.__varsitorKeep = true;
  }
}
// What a guest needs to come back as the same person after the phone closed the page (kept 12 hours, this meeting only).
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
    /* private browsing: nothing kept */
  }
};
const sleep = (ms) => new Promise((ok) => setTimeout(ok, ms));
const LOW_KEY = "varsitor:meetingLowData";
const storedLow = () => {
  try {
    return localStorage.getItem(LOW_KEY) === "1";
  } catch {
    return false;
  }
};

// Says so when the connection is weak or has dropped, and offers low-data mode.
const AUTO_LOW_KEY = "varsitor:autoLowData";
const readFlag = (k) => {
  try {
    return sessionStorage.getItem(k) === "1";
  } catch {
    return false;
  }
};
function NetBanner({ lowData, onLow, smart = false, autoLevel = 0, netFloor = 0, calm = false }) {
  const state = useConnectionState();
  const { localParticipant } = useLocalParticipant();
  const { quality } = useConnectionQualityIndicator({ participant: localParticipant });
  const weak = quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost;
  const [autoNote, setAutoNote] = useState(lowData && readFlag(AUTO_LOW_KEY));
  // A connection that stays weak for 20 seconds switches low-data mode on by itself, once.
  useEffect(() => {
    if (smart || !weak || lowData || readFlag(AUTO_LOW_KEY)) return undefined; // stage C does this itself, step by step
    const t = setTimeout(() => {
      try {
        sessionStorage.setItem(AUTO_LOW_KEY, "1");
      } catch {
        /* just do it once per page load */
      }
      onLow();
    }, 20000);
    return () => clearTimeout(t);
  }, [weak, lowData]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!autoNote) return undefined;
    const t = setTimeout(() => setAutoNote(false), 12000);
    return () => clearTimeout(t);
  }, [autoNote]);
  // Quieter warning (2026-11-25): a dip that mends itself in a few seconds used to flash "Your connection dropped". It now
  // shows only if the reconnecting lasts more than 5 seconds.
  const dipping = state === ConnectionState.Reconnecting || state === ConnectionState.SignalReconnecting;
  const [dipLate, setDipLate] = useState(false);
  useEffect(() => {
    if (!dipping) {
      setDipLate(false);
      return undefined;
    }
    const t = setTimeout(() => setDipLate(true), 5000);
    return () => clearTimeout(t);
  }, [dipping]);
  if (dipping) {
    return dipLate ? <p className="mtg-net bad" role="status">Your connection dipped. Reconnecting you now. Please keep this page open.</p> : null;
  }
  if (smart && autoLevel > netFloor && calm) {
    // The readings are good again, but the data comes back up only after a while (so the sound does not flip back and forth).
    return <p className="mtg-net tip" role="status">Your connection is better. Your voice goes back to normal shortly ({LEVEL_NAMES[autoLevel]} data for now).</p>;
  }
  if (smart && autoLevel > netFloor) {
    return (
      <p className="mtg-net warn" role="status">
        Your connection is weak, so your voice is being sent with less data ({LEVEL_NAMES[autoLevel]}). You can still talk. It goes back to normal by itself when the connection improves. Mute yourself when you are not speaking.
      </p>
    );
  }
  if (autoNote && lowData && !weak) {
    return <p className="mtg-net warn" role="status">Low-data mode was turned on to keep you in the meeting. You can turn it off with the Low-data button.</p>;
  }
  if (weak) {
    return (
      <p className="mtg-net warn" role="status">
        Your connection is weak. {lowData ? "Low-data mode is on. Mute yourself when you are not speaking." : "Mute yourself when you are not speaking, or use low-data mode (you can still talk)."}
        {!lowData && <> <button className="btn" onClick={onLow}>Switch to low-data mode</button></>}
      </p>
    );
  }
  return null;
}

// "Can't hear" (2026-11-04). Phones block sound until the person taps the page, and a phone that slept can stop the
// sound when it wakes. A big button shows whenever sound is blocked, any tap anywhere turns the sound back on, and
// waking the page tries to restart the sound and checks that we are still connected.
// A connection that stays up but carries nothing (2026-11-17, from field log K4SQ6BFZ: a phone's quality went
// "poor" / "lost" in turns for 45 minutes after a reconnect, without ever disconnecting). If, while the page is on
// screen, the last 30 seconds were never better than "poor" and "lost" came at least once, Varsitor reconnects in
// full, at most once every 2 minutes, and turns the mic back on if it was on.
let restoreMicAfterRejoin = false;
let lastAutoRejoin = 0;
let autoRejoins = []; // times of automatic reconnects: at most 3 in 15 minutes
const STUCK_WINDOW_MS = 30000;

function SoundGate({ onLost }) {
  const room = useRoomContext();
  const { canPlayAudio, startAudio } = useAudioPlayback(room);
  const kick = useRef(false);
  const hiddenAt = useRef(0);
  const [note, setNote] = useState("");
  const qualityLog = useRef([]); // [time, quality] of the local connection

  const rejoinNow = useCallback((why) => {
    const now = Date.now();
    if (now - lastAutoRejoin < 120000) return;
    autoRejoins = autoRejoins.filter((t) => now - t < 15 * 60000);
    if (autoRejoins.length >= 3) {
      // Reconnecting hasn't helped: say what might, instead of reconnecting again and again.
      setNote("Your connection still isn't carrying sound. Try moving to a spot with better signal, switching between Wi-Fi and mobile data, or turning on low-data mode.");
      lastAutoRejoin = now;
      setTimeout(() => setNote(""), 15000);
      return;
    }
    autoRejoins.push(now);
    lastAutoRejoin = now;
    restoreMicAfterRejoin = !!room.localParticipant?.isMicrophoneEnabled;
    try {
      sessionStorage.setItem("varsitor_meeting_rejoin_note", why);
    } catch {
      /* no note then */
    }
    onLost(); // rejoin(): a fresh key; this room closes as the new one replaces it
  }, [room, onLost]);

  // After an automatic reconnect: the mic as it was, and a short note saying what happened.
  useEffect(() => {
    let why = "";
    try {
      why = sessionStorage.getItem("varsitor_meeting_rejoin_note") || "";
      sessionStorage.removeItem("varsitor_meeting_rejoin_note");
    } catch {
      /* ignore */
    }
    if (why) {
      setNote(why);
      setTimeout(() => setNote(""), 9000);
    }
    if (!restoreMicAfterRejoin) return undefined;
    const back = () => {
      if (room.state !== ConnectionState.Connected || !restoreMicAfterRejoin) return;
      restoreMicAfterRejoin = false;
      room.localParticipant.setMicrophoneEnabled(true).catch(() => {});
    };
    room.on(RoomEvent.Connected, back);
    back();
    return () => room.off(RoomEvent.Connected, back);
  }, [room]);

  useEffect(() => {
    const onQuality = (q, p) => {
      if (!p?.isLocal) return;
      const now = Date.now();
      qualityLog.current = [...qualityLog.current.filter(([t]) => now - t < STUCK_WINDOW_MS * 2), [now, q]];
    };
    room.on(RoomEvent.ConnectionQualityChanged, onQuality);
    const t = setInterval(() => {
      if (document.visibilityState !== "visible" || room.state !== ConnectionState.Connected) return;
      if (connectionStuck(qualityLog.current, Date.now(), room.localParticipant?.connectionQuality, STUCK_WINDOW_MS)) {
        rejoinNow("Your connection stopped carrying sound, so Varsitor reconnected you.");
      }
    }, 5000);
    return () => {
      clearInterval(t);
      room.off(RoomEvent.ConnectionQualityChanged, onQuality);
    };
  }, [room, rejoinNow]);

  useEffect(() => {
    const wake = () => {
      if (document.visibilityState !== "visible") {
        kick.current = true;
        hiddenAt.current = Date.now();
        return;
      }
      room.startAudio().catch(() => {});
      if (room.state === ConnectionState.Disconnected) {
        onLost();
        return;
      }
      // Back on screen after a while on a phone: the phone may have paused the page's sound. Say so; reconnect if the
      // connection isn't good now.
      const away = hiddenAt.current ? Date.now() - hiddenAt.current : 0;
      hiddenAt.current = 0;
      if (away > 15000 && /Android|iPhone|iPad/i.test(navigator.userAgent || "")) {
        const q = room.localParticipant?.connectionQuality;
        if (q === ConnectionQuality.Lost || q === ConnectionQuality.Poor) rejoinNow("Your phone paused Varsitor while it was in the background, so you were reconnected. Keep Varsitor open on screen during the meeting.");
        else {
          setNote("While Varsitor was in the background your phone may have paused the sound. Keep it open on screen during the meeting.");
          setTimeout(() => setNote(""), 9000);
        }
      }
    };
    const tap = () => {
      if (kick.current || !room.canPlaybackAudio) {
        kick.current = false;
        room.startAudio().catch(() => {});
      }
    };
    document.addEventListener("visibilitychange", wake);
    document.addEventListener("resume", wake);
    document.addEventListener("pointerdown", tap, true);
    document.addEventListener("keydown", tap, true);
    return () => {
      document.removeEventListener("visibilitychange", wake);
      document.removeEventListener("resume", wake);
      document.removeEventListener("pointerdown", tap, true);
      document.removeEventListener("keydown", tap, true);
    };
  }, [room, onLost]);
  return (
    <>
      {note && (
        <div role="status" style={{ position: "fixed", left: 12, right: 12, top: 12, zIndex: 60, margin: "0 auto", maxWidth: 460, background: "#1a365d", color: "#fff", borderRadius: 10, padding: "8px 12px", fontSize: 13, boxShadow: "0 4px 14px rgba(0,0,0,0.25)" }}>
          {note}
        </div>
      )}
      {!canPlayAudio && (
        <button className="mtg-sound" onClick={() => startAudio().catch(() => {})}>
          <span aria-hidden="true">&#x1F50A; </span>Tap here to hear the meeting
        </button>
      )}
    </>
  );
}

// A small dot beside each name: how good that person's connection is.
function Quality({ p }) {
  const { quality } = useConnectionQualityIndicator({ participant: p });
  const kind = quality === ConnectionQuality.Excellent || quality === ConnectionQuality.Good ? "good" : quality === ConnectionQuality.Poor ? "poor" : quality === ConnectionQuality.Lost ? "lost" : "";
  if (!kind) return <span className="mtg-q" title="Not yet measured" aria-label="Not yet measured" />;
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
      <h2>&#x1F4AC; Messages</h2>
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
  // Tidy layout (2026-11-15): a small chip, "0:07:34 · ends in 2:52:25"; red in the last 10 minutes.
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
    <span className={"mtg-chip" + (left < 600000 ? " late" : "")} aria-live="off" title={`Meeting time ${fmt(now - start)}. It ends by itself in ${fmt(left)}.`}>
      <Icon name="clock" size={15} /> {fmt(now - start)} &middot; ends in {fmt(left)}
    </span>
  );
}

// Checks every 12 to 16 seconds whether the host has started a permanent room, then opens the meeting.
function RoomWatcher({ code }) {
  useEffect(() => {
    const t = setInterval(() => {
      meetingsApi
        .info(code)
        .then((i) => {
          if (i.live) window.location.reload();
        })
        .catch(() => {});
    }, 12000 + Math.floor(Math.random() * 4000)); // spread out, so a full room of people waiting does not ask all at once
    return () => clearInterval(t);
  }, [code]);
  return null;
}

const roleOf = (p) => {
  try {
    return JSON.parse(p?.metadata || "{}").role || "";
  } catch {
    return "";
  }
};

// Keeps the phone's screen on while someone is in the meeting. A phone that dims or locks can pause the microphone and the sound.
function useKeepAwake() {
  useEffect(() => {
    let lock = null;
    let dead = false;
    const ask = async () => {
      try {
        if (dead || !navigator.wakeLock || document.visibilityState !== "visible" || (lock && !lock.released)) return;
        lock = await navigator.wakeLock.request("screen");
      } catch {
        /* the browser said no (low battery, for example): nothing to do */
      }
    };
    ask();
    const again = () => {
      if (document.visibilityState === "visible") ask();
    };
    document.addEventListener("visibilitychange", again);
    return () => {
      dead = true;
      document.removeEventListener("visibilitychange", again);
      try {
        if (lock) lock.release();
      } catch {
        /* already released */
      }
    };
  }, []);
}

// Reactions (2026-11-07): a tap sends a small message over the meeting's own connection (no server, almost no data).
// Everyone sees a bubble for 4 seconds, and the emoji beside the sender's name for 10 seconds. The same reaction from
// several people at once is shown as one bubble with a count. One reaction every 2 seconds per person.
const REACTIONS = [
  { k: "clap", e: "\u{1F44F}", w: "Clap" },
  { k: "congrats", e: "\u{1F389}", w: "Congratulations", s: "Congrats" },
  { k: "love", e: "❤️", w: "Love it" },
  { k: "haha", e: "\u{1F602}", w: "Haha" },
  { k: "agree", e: "\u{1F44D}", w: "Agree" },
  { k: "thanks", e: "\u{1F64F}", w: "Thank you" },
];
const REACT_TOPIC = "reaction";
const reactionOf = (k) => REACTIONS.find((r) => r.k === k) || null;
function useReactions() {
  const room = useRoomContext();
  const [recent, setRecent] = useState([]); // { id, k, identity, name, at }
  const [, tick] = useState(0);
  const add = (k, identity, name) => {
    if (!reactionOf(k)) return;
    setRecent((r) => [...r.filter((x) => Date.now() - x.at < 10000), { id: Math.random(), k, identity, name, at: Date.now() }].slice(-200));
  };
  useEffect(() => {
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== REACT_TOPIC || !participant) return;
      try {
        const m = JSON.parse(new TextDecoder().decode(payload));
        add(String(m.k || ""), participant.identity, participant.name || "Guest");
      } catch {
        /* not a reaction */
      }
    };
    room.on(RoomEvent.DataReceived, onData);
    const t = setInterval(() => tick((n) => n + 1), 1000); // fade old ones out
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      clearInterval(t);
    };
  }, [room]); // eslint-disable-line react-hooks/exhaustive-deps
  const last = useRef(0);
  async function send(k) {
    if (Date.now() - last.current < 2000) return false;
    last.current = Date.now();
    const me = room.localParticipant;
    add(k, me.identity, me.name || "You");
    try {
      await me.publishData(new TextEncoder().encode(JSON.stringify({ k })), { reliable: true, topic: REACT_TOPIC });
    } catch {
      /* a weak connection: the reaction is lost, nothing else breaks */
    }
    return true;
  }
  const now = Date.now();
  const live = recent.filter((x) => now - x.at < 10000);
  // beside each name: that person's latest reaction (10 s)
  const byPerson = new Map();
  for (const x of live) byPerson.set(x.identity, x.k);
  // bubbles (4 s): grouped by reaction, newest group last, at most 3
  const groups = new Map();
  for (const x of live.filter((y) => now - y.at < 4000)) {
    const g = groups.get(x.k) || { k: x.k, names: [], at: 0 };
    if (!g.names.includes(x.name)) g.names.push(x.name);
    g.at = Math.max(g.at, x.at);
    groups.set(x.k, g);
  }
  const bubbles = [...groups.values()].sort((a, b) => a.at - b.at).slice(-3);
  return { send, byPerson, bubbles };
}
function ReactionBubbles({ bubbles }) {
  if (!bubbles.length) return null;
  return (
    <div className="mtg-bubbles" aria-live="polite">
      {bubbles.map((g) => {
        const r = reactionOf(g.k);
        const who = g.names.length === 1 ? g.names[0] : `${g.names[0]} and ${g.names.length - 1} other${g.names.length > 2 ? "s" : ""}`;
        return (
          <p key={g.k} className="mtg-bubble">
            <span className="e" aria-hidden="true">{r.e}</span>
            {g.names.length > 1 && <strong>&times;{g.names.length} </strong>}
            {who}: {r.w}
          </p>
        );
      })}
    </div>
  );
}

// Field-test log (stage A2, 2026-11-15). Only when the host ticked it for this meeting: every 20 seconds each person's
// page sends how their connection is doing (quality, round trip, lost packets, data used, network type) and events
// such as reconnecting. No sound, no chat and no names of other people. Kept 14 days; only the platform admin sees it.
const netInfo = () => {
  const c = typeof navigator !== "undefined" ? navigator.connection : null;
  return c ? { net: c.effectiveType || "", downMbps: c.downlink ?? null, netRttMs: c.rtt ?? null, saveData: !!c.saveData } : {};
};
function FieldTestLog({ code, token, lowData }) {
  const room = useRoomContext();
  const queue = useRef([]);
  const last = useRef({ recvLost: 0, recvGot: 0, sentLost: 0, sent: 0, bytesIn: 0, bytesOut: 0, at: Date.now() });
  const lowRef = useRef(lowData);
  lowRef.current = lowData;
  useEffect(() => {
    if (!room) return undefined;
    const push = (kind, data) => {
      queue.current.push({ kind, data: data || null, at: Date.now() }); // when it happened on this device (the log used to show when it arrived)
      if (queue.current.length > 60) queue.current.shift();
    };
    const send = (beacon = false) => {
      if (!queue.current.length) return;
      const events = queue.current.splice(0, 40);
      const url = meetingsApi.testLogUrl(code);
      try {
        if (beacon && navigator.sendBeacon) navigator.sendBeacon(url, new Blob([JSON.stringify({ token, events })], { type: "text/plain" }));
        else fetch(url, { method: "POST", headers: { "Content-Type": "application/json", "x-room-token": token }, body: JSON.stringify({ events }), keepalive: true }).catch(() => {});
      } catch {
        /* the log is best effort */
      }
    };
    const sample = async () => {
      const d = { quality: room.localParticipant?.connectionQuality || "", people: room.numParticipants || room.remoteParticipants?.size + 1 || 1, lowData: !!lowRef.current, ...netInfo() };
      try {
        const mic = room.localParticipant?.getTrackPublication(Track.Source.Microphone)?.track;
        const st = mic?.getSenderStats ? await mic.getSenderStats() : null;
        if (st) {
          if (st.roundTripTime != null) d.rttMs = Math.round(st.roundTripTime * 1000);
          const sent = (st.packetsSent || 0) - last.current.sent;
          const lost = (st.packetsLost || 0) - last.current.sentLost;
          if (sent + lost > 0) d.sendLossPct = Math.round((100 * Math.max(0, lost)) / (sent + Math.max(0, lost)));
          d.kbpsOut = Math.max(0, Math.round((((st.bytesSent || 0) - last.current.bytesOut) * 8) / Math.max(1, Date.now() - last.current.at))); // never negative: a new microphone track starts its count again
          last.current.sent = st.packetsSent || 0;
          last.current.sentLost = st.packetsLost || 0;
          last.current.bytesOut = st.bytesSent || 0;
        }
        let got = 0, lostIn = 0, bytesIn = 0, jitter = 0;
        for (const p of room.remoteParticipants?.values?.() || []) {
          for (const pub of p.audioTrackPublications?.values?.() || []) {
            const rs = pub.track?.getReceiverStats ? await pub.track.getReceiverStats() : null;
            if (!rs) continue;
            got += rs.packetsReceived || 0;
            lostIn += rs.packetsLost || 0;
            bytesIn += rs.bytesReceived || 0;
            jitter = Math.max(jitter, rs.jitter || 0);
          }
        }
        const dGot = got - last.current.recvGot;
        const dLost = lostIn - last.current.recvLost;
        if (dGot + dLost > 0) d.recvLossPct = Math.round((100 * Math.max(0, dLost)) / (dGot + Math.max(0, dLost)));
        if (jitter) d.jitterMs = Math.round(jitter * 1000);
        d.kbpsIn = Math.max(0, Math.round(((bytesIn - last.current.bytesIn) * 8) / Math.max(1, Date.now() - last.current.at)));
        last.current.recvGot = got;
        last.current.recvLost = lostIn;
        last.current.bytesIn = bytesIn;
      } catch {
        /* some browsers give no statistics */
      }
      try {
        // Stage C: direct or relayed, over UDP, TCP or TLS on port 443.
        const mic = room.localParticipant?.getTrackPublication(Track.Source.Microphone)?.track;
        let rep = mic?.getRTCStatsReport ? await mic.getRTCStatsReport() : null;
        if (!routeOf(rep)) {
          for (const p of room.remoteParticipants?.values?.() || []) {
            for (const pub of p.audioTrackPublications?.values?.() || []) if (!rep || !routeOf(rep)) rep = pub.track?.getRTCStatsReport ? await pub.track.getRTCStatsReport() : rep;
          }
        }
        const rt = routeOf(rep);
        if (rt) {
          d.route = rt.route;
          if (d.rttMs == null && rt.rttMs != null) d.rttMs = rt.rttMs;
          window.dispatchEvent(new CustomEvent("mtg-route", { detail: rt.route }));
        }
      } catch {
        /* the route is not known in this browser */
      }
      last.current.at = Date.now();
      d.noise = soundStatus.noise; // sound fix: Krisp noise removal on / off / not on this browser
      d.playoutMs = soundStatus.playoutMs;
      d.lossPct = d.recvLossPct || 0; // what this person heard; loss going up (mostly repaired at the server) stays in sendLossPct
      push("stats", d);
      send();
    };
    push("join", { ...netInfo(), lowData: !!lowRef.current, mobile: /Mobi|Android|iPhone/i.test(navigator.userAgent || "") });
    // How long joining took (field test): from the moment the meeting key arrived, and from the page opening.
    const openedAt = Date.now();
    const pushConnected = () => push("connected", { sinceKeyMs: Date.now() - openedAt, sincePageMs: Math.round(performance.now()), state: room.state, ...(window.__mtgT || {}) });
    if (room.state === "connected") pushConnected();
    else room.once(RoomEvent.Connected, pushConnected);
    const onNetMode = (e) => push("net_mode", e.detail || null); // stage C: an automatic switch, and the readings behind it
    const onMic = (e) => push(e.detail?.kind || "mic", { ms: e.detail?.ms ?? null, reason: e.detail?.reason || null });
    window.addEventListener("mtg-mic", onMic);
    // Sound problem button: who was speaking in the last 8 seconds, so a crackle can be traced to a speaker.
    const spoke = new Map();
    const onSpeakers = (sp) => {
      for (const p of sp || []) if (!p.isLocal) spoke.set(String(p.name || "Guest").slice(0, 40), Date.now());
    };
    const onSound = (e) => {
      const now = Date.now();
      const who = [...spoke.entries()].filter(([, at]) => now - at < 8000).sort((a, b) => b[1] - a[1]).slice(0, 4).map(([n]) => n);
      push("sound_problem", { what: String(e.detail?.what || "").slice(0, 20), who, noise: soundStatus.noise, lowData: !!lowRef.current, ...netInfo() });
      send();
    };
    room.on(RoomEvent.ActiveSpeakersChanged, onSpeakers);
    window.addEventListener("mtg-sound", onSound);
    window.addEventListener("mtg-netmode", onNetMode);
    const onReconnecting = () => push("reconnecting", netInfo());
    const onReconnected = () => push("reconnected", netInfo());
    const onQuality = (q, p) => {
      if (p?.isLocal) push("quality", { quality: q });
    };
    const onLeaveAll = () => {
      push("leave", null);
      send(true);
    };
    room.on(RoomEvent.Reconnecting, onReconnecting).on(RoomEvent.Reconnected, onReconnected).on(RoomEvent.ConnectionQualityChanged, onQuality);
    window.addEventListener("pagehide", onLeaveAll);
    const t = setInterval(sample, 20000);
    const first = setTimeout(sample, 5000);
    return () => {
      clearInterval(t);
      clearTimeout(first);
      room.off(RoomEvent.Connected, pushConnected);
      room.off(RoomEvent.Reconnecting, onReconnecting).off(RoomEvent.Reconnected, onReconnected).off(RoomEvent.ConnectionQualityChanged, onQuality);
      window.removeEventListener("pagehide", onLeaveAll);
      window.removeEventListener("mtg-netmode", onNetMode);
      window.removeEventListener("mtg-mic", onMic);
      window.removeEventListener("mtg-sound", onSound);
      room.off(RoomEvent.ActiveSpeakersChanged, onSpeakers);
      onLeaveAll();
    };
  }, [room, code, token]); // eslint-disable-line react-hooks/exhaustive-deps
  return null;
}

// Stage C (2026-11-15): automatic low-data switching. Every 5 seconds the room measures this person's connection (sound
// lost on the way, in both directions, and delay) and lowers or raises how much data their voice uses, in place, with
// no gap in the sound: normal -> low -> extra-low, and back one step at a time once it has been good for a while.
// The Low-data button keeps it at "low" or below. Rules: lib/meetingNet.js. Off (Platform admin > Meetings) = only the
// Low-data button, as before.
async function capVoice(lp, bps) {
  try {
    const sender = lp?.getTrackPublication(Track.Source.Microphone)?.track?.sender;
    if (!sender?.getParameters) return;
    const p = sender.getParameters();
    if (!p.encodings?.length || p.encodings[0].maxBitrate === bps) return;
    p.encodings[0].maxBitrate = bps;
    await sender.setParameters(p);
  } catch {
    /* this browser keeps the rate it chose */
  }
}
function useAutoNetMode({ room, lp, music, manualLow, on }) {
  const net = useRef(newNetState(manualLow ? 1 : 0));
  const counts = useRef({ up: null, down: null });
  const [level, setLevel] = useState(net.current.level);
  const [calm, setCalm] = useState(true); // the last reading was good
  const rates = music ? RATES.music : RATES.speech;
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    net.current = setFloor(net.current, manualLow ? 1 : 0);
    setLevel(net.current.level);
  }, [manualLow]);
  // Apply the rate now, and again whenever the microphone is sent afresh (unmuting the first time, low-data button).
  useEffect(() => {
    if (!lp) return undefined;
    const apply = () => capVoice(lp, rates[net.current.level]);
    apply();
    const later = () => setTimeout(apply, 500);
    room?.on(RoomEvent.LocalTrackPublished, later);
    return () => room?.off(RoomEvent.LocalTrackPublished, later);
  }, [level, lp, room, music]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!on || !room || !lp) return undefined;
    let busy = false;
    const t = setInterval(async () => {
      if (busy || room.state !== ConnectionState.Connected) return;
      busy = true;
      const r = { quality: lp.connectionQuality || "" };
      try {
        const mic = lp.getTrackPublication(Track.Source.Microphone)?.track;
        if (mic && !mic.isMuted && mic.getSenderStats) {
          const st = await mic.getSenderStats();
          if (st) {
            const c = { got: st.packetsSent || 0, lost: st.packetsLost || 0 };
            const up = lossSince(counts.current.up, c);
            counts.current.up = c;
            if (up != null) r.sendLossPct = up; // lost on the way up (mostly repaired at the server)
            if (Number.isFinite(st.roundTripTime)) r.rttMs = Math.round(st.roundTripTime * 1000);
          }
        }
        let got = 0, lost = 0, any = false;
        for (const p of room.remoteParticipants.values()) {
          for (const pub of p.audioTrackPublications.values()) {
            const rs = pub.track?.getReceiverStats ? await pub.track.getReceiverStats() : null;
            if (!rs) continue;
            any = true;
            got += rs.packetsReceived || 0;
            lost += rs.packetsLost || 0;
          }
        }
        if (any) {
          const c = { got, lost };
          const down = lossSince(counts.current.down, c);
          counts.current.down = c;
          if (down != null) r.lossPct = down; // lost on the way to this person: what they actually hear
        }
      } catch {
        /* no statistics this time: the connection quality reading still counts */
      }
      setCalm(grade(r) === "good");
      const res = step(net.current, r);
      net.current = res.state;
      if (res.changed) {
        setLevel(res.to);
        window.dispatchEvent(new CustomEvent("mtg-netmode", { detail: { from: LEVEL_NAMES[res.from], to: LEVEL_NAMES[res.to], why: res.why, lossPct: r.lossPct ?? null, sendLossPct: r.sendLossPct ?? null, rttMs: r.rttMs ?? null, quality: r.quality } }));
      }
      busy = false;
    }, SAMPLE_MS);
    return () => clearInterval(t);
  }, [on, room, lp]);
  return { level, floor: net.current.floor, calm };
}

function Controls({ host, roomToken, code, info, onEnd, onLeave, lowData, onToggleLow, who }) {
  useKeepAwake();
  const { localParticipant, isMicrophoneEnabled } = useLocalParticipant();
  const people = useParticipants();
  const perms = useLocalParticipantPermissions();
  const cohost = !host && roleOf(localParticipant) === "cohost";
  const canControl = host || cohost;
  // Screen share (2026-11-17): everyone may publish a screen, so speaking is the microphone permission itself (2).
  const canSpeak = canControl || (perms?.canPublish !== false && (!perms?.canPublishSources?.length || perms.canPublishSources.includes(2)));
  useEffect(() => {
    meetingsApi.setRoomToken(roomToken);
  }, [roomToken]);
  // Everyone joins muted and unmutes themselves to speak (owner's choice, 2026-11-15: the stage A1 "open floor", which
  // switched each microphone on at the start, is gone, to avoid echo).
  // If the host drops out, tell everyone else to stay. The meeting itself keeps running.
  const hostHere = host || people.some((p) => roleOf(p) === "host");
  const cohostHere = people.some((p) => roleOf(p) === "cohost");
  const [hostAway, setHostAway] = useState(false);
  useEffect(() => {
    if (hostHere) {
      setHostAway(false);
      return undefined;
    }
    const t = setTimeout(() => setHostAway(true), 10000);
    return () => clearTimeout(t);
  }, [hostHere]);
  const [floor, setFloor] = useState({ on: false, allowed: [] });
  const [tip, setTip] = useState(true);
  const [hand, setHand] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [inviteOpen, setInviteOpen] = useState(false); // stage A2: the host invites and rings people from inside the room
  const lkRoom = useRoomContext(); // stage B: lets the notes panel say "look now" to the others
  const shareBus = useRef({}); // document share and screen share: one at a time
  const screen = useMeetingScreen({ room: lkRoom, code, canControl, bus: shareBus }); // screen share (2026-11-17)
  const docs = useMeetingDocs({ room: lkRoom, code, roomToken, canControl, bus: shareBus }); // document share (2026-11-17)
  const smart = info.smartLowData !== false;
  const auto = useAutoNetMode({ room: lkRoom, lp: localParticipant, music: !!info.music, manualLow: lowData, on: smart }); // stage C
  useSmoothPlayback(lkRoom); // sound fix: about 0.2 s of incoming sound kept in reserve, so short stalls do not break speech
  const noise = useNoiseFilter({ room: lkRoom, lp: localParticipant, music: !!info.music, lowData, allowed: info.noiseFilter !== false }); // Krisp
  const [route, setRoute] = useState(""); // stage C: how this device is connected (shown while the field-test log is on)
  useEffect(() => {
    const f = (e) => setRoute(e.detail || "");
    window.addEventListener("mtg-route", f);
    return () => window.removeEventListener("mtg-route", f);
  }, []);
  const [waiting, setWaiting] = useState([]);
  useEffect(() => {
    if (!canControl || !info.approval) return undefined;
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
    const t = setInterval(tick, lowData ? 8000 : 3000); // low-data mode asks less often
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [canControl, code, info.approval, lowData]);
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
  useEffect(() => {
    if (!canControl) return;
    meetingsApi.floor(code).then(setFloor).catch(() => {});
  }, [canControl, code]);
  useEffect(() => {
    if (cohost) setNote("You are now a co-host. You can let people in, allow people to speak, and mute or remove people.");
  }, [cohost]);
  async function toggleFloor() {
    setErr("");
    setNote("");
    try {
      const next = await meetingsApi.setFloor(code, !floor.on);
      setFloor(next);
      setNote(next.on ? "Everyone else is muted. Press Allow to speak beside the people who may speak. You can allow several." : "The floor is open. Everyone can unmute themselves again.");
    } catch (e) {
      setErr(e.message);
    }
  }
  async function allow(identity, yes) {
    setErr("");
    try {
      setFloor(await meetingsApi.allow(code, identity, yes));
    } catch (e) {
      setErr(e.message);
    }
  }
  // Low-data mode changes how your own voice is sent, without leaving the meeting: the microphone is sent again at the new
  // quality (if it is on), and stays muted if it was muted.
  const lowSeen = useRef(lowData);
  useEffect(() => {
    if (lowSeen.current === lowData) return;
    lowSeen.current = lowData;
    const pub = localParticipant.getTrackPublication(Track.Source.Microphone);
    if (!pub || !pub.track) return;
    const wasOn = !pub.isMuted;
    (async () => {
      try {
        await localParticipant.unpublishTrack(pub.track, true);
        if (wasOn) await localParticipant.setMicrophoneEnabled(true, undefined, publishFor(!!info.music, lowData));
      } catch {
        setErr("Low-data mode is changed. Press Unmute myself if your microphone went off.");
      }
    })();
  }, [lowData]); // eslint-disable-line react-hooks/exhaustive-deps
  const [micHelp, setMicHelp] = useState(""); // why the microphone was refused (components/MicHelp.jsx)
  const [micBusy, setMicBusy] = useState(""); // "on" while the phone starts the microphone ("Turning on..."), "off" while muting
  const micBusyRef = useRef("");
  // Faster unmute (2026-11-25, from the field logs): the first unmute after joining took 3 to 7 seconds (the microphone starts, then
  // the sound is set up with the server over a slow link) while later ones took 20 ms. If this browser has already been allowed to use
  // the microphone, it is now got ready right after joining, muted and sending nothing, so the first unmute is as quick as the rest.
  // A browser that has not allowed it yet still asks at the first unmute, as before. Someone who never unmutes is not affected.
  const warmRef = useRef(null);
  useEffect(() => {
    if (!lkRoom || !localParticipant) return undefined;
    let dead = false;
    const warm = async () => {
      if (dead || warmRef.current || micBusyRef.current || localParticipant.getTrackPublication(Track.Source.Microphone)) return;
      try {
        const p = await navigator.permissions.query({ name: "microphone" });
        if (p.state !== "granted" || dead) return;
      } catch {
        return; // this browser cannot say: the first unmute asks, as before
      }
      const t0 = Date.now();
      const job = (async () => {
        let track = null;
        try {
          track = await createLocalAudioTrack(info.music ? MUSIC_CAPTURE : AUDIO_CAPTURE);
          await track.mute();
          if (dead || localParticipant.getTrackPublication(Track.Source.Microphone)) {
            track.stop();
            return;
          }
          await localParticipant.publishTrack(track, { ...publishFor(!!info.music, lowData), source: Track.Source.Microphone });
          window.dispatchEvent(new CustomEvent("mtg-mic", { detail: { kind: "mic_ready", ms: Date.now() - t0 } }));
        } catch (e) {
          try {
            track?.stop();
          } catch {
            /* nothing to stop */
          }
          window.dispatchEvent(new CustomEvent("mtg-mic", { detail: { kind: "mic_ready_fail", ms: Date.now() - t0, reason: String(e?.name || "error").slice(0, 40) } }));
        }
      })();
      warmRef.current = job;
      await job;
      if (warmRef.current === job) warmRef.current = null;
    };
    if (lkRoom.state === ConnectionState.Connected) warm();
    else lkRoom.once(RoomEvent.Connected, warm);
    lkRoom.on(RoomEvent.Reconnected, warm); // after a fresh connection the track may be gone
    return () => {
      dead = true;
      lkRoom.off(RoomEvent.Connected, warm);
      lkRoom.off(RoomEvent.Reconnected, warm);
    };
  }, [lkRoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const [reportOpen, setReportOpen] = useState(false); // field test: the "Sound problem" menu
  function soundProblem(what) {
    try {
      window.dispatchEvent(new CustomEvent("mtg-sound", { detail: { what } }));
    } catch {
      /* the log is best effort */
    }
    setReportOpen(false);
    setNote("Thank you. The sound problem is noted for the test log.");
  }
  async function mic() {
    if (micBusyRef.current) return; // a second tap while the phone is still starting the microphone used to start it again
    if (warmRef.current) {
      // The microphone is being got ready in the background (see below): wait for that, then carry on with this tap.
      micBusyRef.current = "wait";
      try {
        await warmRef.current;
      } catch {
        /* the tap goes on as before */
      }
      micBusyRef.current = "";
    }
    setErr("");
    const turningOn = !localParticipant.isMicrophoneEnabled;
    micBusyRef.current = turningOn ? "on" : "off";
    setMicBusy(micBusyRef.current);
    const t0 = Date.now();
    // Field test: how long the microphone took, and why it failed (read by the test log, no sound is recorded).
    const note = (kind, extra) => {
      try {
        window.dispatchEvent(new CustomEvent("mtg-mic", { detail: { kind, ms: Date.now() - t0, ...extra } }));
      } catch {
        /* the log is best effort */
      }
    };
    note(turningOn ? "mic_try" : "mic_mute_try");
    let timer;
    try {
      const work = localParticipant.setMicrophoneEnabled(turningOn, undefined, publishFor(!!info.music, lowData));
      // A phone that neither allows nor refuses the microphone used to leave the button looking dead: after 8 seconds the help box shows.
      const slow = new Promise((_, no) => {
        timer = setTimeout(() => no(Object.assign(new Error("The phone did not answer the microphone request."), { name: "MicTimeout" })), 8000);
      });
      await (turningOn ? Promise.race([work, slow]) : work);
      setMicHelp("");
      note(turningOn ? "mic_on" : "mic_off");
    } catch (e) {
      note("mic_fail", { reason: String(e?.name || "error").slice(0, 40) });
      setMicHelp(await micProblem(e));
    } finally {
      clearTimeout(timer);
      micBusyRef.current = "";
      setMicBusy("");
    }
  }
  function toggleHand() {
    const next = !hand;
    setHand(next);
    localParticipant.setAttributes({ hand: next ? "1" : "" }).catch(() => {});
  }
  const reactions = useReactions();
  const [picking, setPicking] = useState(false);
  async function react(k) {
    if (await reactions.send(k)) setPicking(false);
  }
  const spotOf = (p) => (p.attributes?.spot ? 1 : 0);
  const lead = (p) => (["host", "cohost"].includes(roleOf(p)) ? 1 : 0);
  const sorted = [...people].sort(
    (a, b) => spotOf(b) - spotOf(a) || (b.attributes?.hand ? 1 : 0) - (a.attributes?.hand ? 1 : 0) || lead(b) - lead(a) || (b.isMicrophoneEnabled ? 1 : 0) - (a.isMicrophoneEnabled ? 1 : 0)
  );
  // Big meetings (2026-11-04): drawing hundreds of names on a cheap phone, again every time someone speaks, slows the
  // phone. The list shows the first 40 (spotlight, raised hands, hosts and open microphones come first); the rest
  // are one tap away, and a search box finds anyone.
  const [showAll, setShowAll] = useState(false);
  const [find, setFind] = useState("");
  const q = find.trim().toLowerCase();
  const matched = q ? sorted.filter((p) => (p.name || "guest").toLowerCase().includes(q)) : sorted;
  const shown = q || showAll ? matched.slice(0, 400) : matched.slice(0, 40);
  // Tidy layout (2026-11-15): one line per person, with the host's actions behind a menu button.
  const [menuFor, setMenuFor] = useState("");
  const [soundOpen, setSoundOpen] = useState(false);
  const [hostOpen, setHostOpen] = useState(false);
  const initials = (p) => (p.name || "G").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const copyLink = async () => {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/meet/${code}`);
      setNote("Link copied. Paste it in a message or e-mail.");
    } catch {
      setNote("Select the link and copy it.");
    }
  };
  return (
    <div className="mtg-tidy">
      <div className="mtg-status">
        <Clock startedAt={info.startedAt} maxMinutes={info.maxMinutes} />
        {!host && <button className="btn mtg-leave" onClick={onLeave}>Leave</button>}
      </div>
      {canControl && info.approval && waiting.length > 0 && (
        <div className="mtg-wait" aria-live="polite">
          <strong>&#x23F3; {waiting.length} waiting to join</strong>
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
      {hostAway && (
        <p className="mtg-net warn" role="status">
          <Icon name="alert" size={16} /> {cohostHere ? "Host lost connection. A co-host is in charge." : "Host lost connection. Stay here, the meeting goes on."}
        </p>
      )}
      {!canSpeak && <p className="mtg-net warn" role="status"><Icon name="alert" size={16} /> Only chosen people can speak now. Raise your hand to ask.</p>}
      {canControl && !info.music && people.filter((x) => x.isMicrophoneEnabled).length > 3 && (
        <p className="mtg-net warn" role="status"><Icon name="alert" size={16} /> Several microphones are open: echo is likely. Ask people to mute, or use "Let only chosen people speak".</p>
      )}
      <NetBanner lowData={lowData} onLow={onToggleLow} smart={smart} autoLevel={auto.level} netFloor={auto.floor} calm={auto.calm} />
      {tip && (
        <p className="mtg-net tip" role="note">
          &#x1F3A7; {info.music ? "Use headphones if your microphone is open while others sing or play." : "Use headphones if you can, to avoid echo."}{" "}
          <button className="btn" onClick={() => setTip(false)}>Got it</button>
        </p>
      )}
      {info.testLog && <p className="mtg-net" role="status">&#x1F4CA; Field-test log is on: it records only how well each connection holds up, never what anyone says or types. Kept 14 days.{route ? ` Connection: ${describeRoute(route)}.` : ""}</p>}
      {err && <p className="error-box">{err}</p>}
      {note && <p className="dash-notice">{note}</p>}

      {screen.stage}
      {docs.stage}
      <section className="mtg-card" aria-label="People in the meeting">
        <h2><Icon name="users" /> In the meeting ({people.length})</h2>
        {people.length > 40 && <input className="mtg-input" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a person by name" aria-label="Find a person" style={{ marginBottom: 8 }} />}
        <ul className="mtg-rows">
          {shown.map((p) => {
            const [bg, fg] = avatarColors(p.identity);
            const actions = canControl; // host and co-hosts: spotlight, co-host, allow, mute, remove
            const open = menuFor === p.identity;
            const r = reactions.byPerson.get(p.identity);
            return [
              <li key={p.identity} className={"mtg-row" + (spotOf(p) ? " spot" : "")}>
                <span className={"mtg-av" + (p.isSpeaking ? " speaking" : "")} style={{ background: bg, color: fg }} aria-hidden="true">{initials(p)}</span>
                <span className="mtg-row-name">
                  {p.name || "Guest"}{p.isLocal ? " (you)" : ""}
                  {roleOf(p) === "host" && <span className="mtg-pill">host</span>}
                  {roleOf(p) === "cohost" && <span className="mtg-pill">co-host</span>}
                  {spotOf(p) ? <span className="mtg-pill spot">spotlight</span> : null}
                  {r && <span className="mtg-react" title={reactionOf(r).w}> {reactionOf(r).e}</span>}
                </span>
                {p.attributes?.hand ? <Icon name="hand" color="#BA7517" label="Hand raised" /> : null}
                <SignalBars p={p} weak={p.isLocal && smart && auto.level > auto.floor && !auto.calm} />
                {p.isMicrophoneEnabled ? <Icon name="mic" color="#3B6D11" label="Microphone on" /> : <Icon name="micOff" color="#5F5E5A" label="Muted" />}
                {actions && (
                  <button type="button" className="mtg-iconbtn" aria-expanded={open} aria-label={`Actions for ${p.name || "Guest"}`} onClick={() => setMenuFor(open ? "" : p.identity)}>
                    <Icon name="dots" />
                  </button>
                )}
              </li>,
              open && actions && (
                <li key={`${p.identity}-actions`} className="mtg-row-actions">
                  <button className="btn" onClick={() => hostDo(() => meetingsApi.spotlight(code, p.identity, !spotOf(p)), spotOf(p) ? `${p.name || "Guest"} is no longer in the spotlight.` : `${p.name || "Guest"} is in the spotlight.`)}>{spotOf(p) ? "Remove spotlight" : "Spotlight"}</button>
                  {!p.isLocal && roleOf(p) !== "host" && (
                    <>
                      {host && <button className="btn" onClick={() => hostDo(() => meetingsApi.cohost(code, p.identity, roleOf(p) !== "cohost"), roleOf(p) === "cohost" ? `${p.name || "Guest"} is no longer a co-host.` : `${p.name || "Guest"} is now a co-host.`)}>{roleOf(p) === "cohost" ? "Remove co-host" : "Make co-host"}</button>}
                      {floor.on && <button className={"btn" + (floor.allowed.includes(p.identity) ? " primary" : "")} onClick={() => allow(p.identity, !floor.allowed.includes(p.identity))}>{floor.allowed.includes(p.identity) ? "\u26D4 Stop speaking" : "\u2705 Allow to speak"}</button>}
                      {p.isMicrophoneEnabled && <button className="btn" onClick={() => hostDo(() => meetingsApi.mute(code, p.identity), `${p.name || "Guest"} is muted.`)}>Mute</button>}
                      <button className="btn" onClick={() => { if (window.confirm(`Remove ${p.name || "this person"} from the meeting?`)) hostDo(() => meetingsApi.remove(code, p.identity), `${p.name || "Guest"} was removed.`); }}>Remove</button>
                    </>
                  )}
                </li>
              ),
            ];
          })}
        </ul>
        {!q && matched.length > 40 && (
          <button className="btn" onClick={() => setShowAll((x) => !x)}>{showAll ? "Show fewer" : `Show everyone (${matched.length})`}</button>
        )}
      </section>

      {/* Music for listeners: the player shows here while the host plays music (hosts have it inside Host tools). */}
      {!canControl && <MeetingMusic canControl={false} host={host} code={code} initial={info.jam} />}

      {/* Stage B: messages and voice notes go through the server, so they get through when the sound does not.
          Switched off in Platform admin > Meetings, the room shows the old live-only messages instead. */}
      <MeetingNotes code={code} token={roomToken} room={lkRoom} host={host} fallback={<MeetingChat />} />

      <section className="mtg-card mtg-fold">
        <button type="button" className="mtg-fold-head" aria-expanded={soundOpen} onClick={() => setSoundOpen((v) => !v)}>
          <Icon name="settings" /> <span>Sound, low-data and invite link</span> <Icon name="chevron" />
        </button>
        {soundOpen && (
          <div className="mtg-fold-body">
            <span className="mtg-dev"><MediaDeviceMenu kind="audioinput">{"\u{1F399}\uFE0F Microphone"}</MediaDeviceMenu></span>
            <span className="mtg-dev"><MediaDeviceMenu kind="audiooutput">{"\u{1F50A} Speaker"}</MediaDeviceMenu></span>
            <button className={"btn" + (lowData ? " primary" : "")} onClick={onToggleLow} title="Sends your voice with less data. You can still talk, and you stay in the meeting.">{smart && auto.level > auto.floor ? `\u{1F4F6} Low-data: automatic (${LEVEL_NAMES[auto.level]})` : lowData ? "\u{1F4F6} Low-data mode: on" : "\u{1F4F6} Low-data mode"}</button>
            {noise.possible && (
              <button className={"btn" + (noise.wanted ? " primary" : "")} onClick={noise.toggle} title="Removes background noise (generators, fans, traffic, voices around you) from your microphone before your voice is sent. A one-time download of about 2 MB the first time you unmute.">
                {"\u{1F92B} Noise removal: "}{!noise.wanted ? "off" : { on: "on", loading: "starting...", waiting: "on when you unmute", unavailable: "not on this browser", off: "off" }[noise.state] || "on"}
              </button>
            )}
            <div className="mtg-sharebar">
              <input readOnly value={`${window.location.origin}/meet/${code}`} onFocus={(e) => e.target.select()} aria-label="Meeting link" />
              <button className="btn primary" onClick={copyLink}>Copy link</button>
            </div>
          </div>
        )}
      </section>

      {canControl && (
        <section className="mtg-card mtg-fold">
          <button type="button" className="mtg-fold-head" aria-expanded={hostOpen} onClick={() => setHostOpen((v) => !v)}>
            <Icon name="shield" /> <span>Host tools <span className="sub">({host ? "host" : "co-host"} only)</span></span> <Icon name="chevron" />
          </button>
          <div className="mtg-fold-body" style={hostOpen ? undefined : { paddingBottom: 0 }}>
            {hostOpen && (
              <>
                <button className={"btn" + (floor.on ? " primary" : "")} onClick={toggleFloor} title="Mutes everyone. Then you choose who may speak or sing. You can allow several people at once.">{floor.on ? "\u{1F513} Open the floor to everyone" : "\u{1F512} Let only chosen people speak"}</button>
                <button className="btn" onClick={() => hostDo(() => meetingsApi.muteAll(code), "Everyone else is muted. They can unmute themselves.")}>{"\u{1F92B} Mute everyone"}</button>
              </>
            )}
            {/* Always mounted, so music keeps playing with the tools folded; its Music button shows only when open. */}
            <MeetingMusic canControl={canControl} host={host} code={code} initial={info.jam} controlsVisible={hostOpen} />
            {hostOpen && host && who && info.hostKind === who && (
              <button type="button" className="btn" onClick={() => setInviteOpen((v) => !v)}>{inviteOpen ? "Hide invites" : "\u{1F4DE} Invite and ring people"}</button>
            )}
            {hostOpen && host && <button className="btn danger" onClick={onEnd}>{"\u23F9\uFE0F End meeting for everyone"}</button>}
            {hostOpen && inviteOpen && host && who && info.hostKind === who && (
              <div className="mtg-full"><MeetingInvitePanel who={who} code={code} onClose={() => setInviteOpen(false)} /></div>
            )}
          </div>
        </section>
      )}

      <MicHelp kind={micHelp} onRetry={mic} onClose={() => setMicHelp("")} docked />
      <ReactionBubbles bubbles={reactions.bubbles} />
      {reportOpen && (
        <div className="mtg-pick" role="menu" aria-label="What is wrong with the sound?">
          {[["crackle", "\u{1F4A5}", "Crackle"], ["cuts", "\u2702", "Cuts out"], ["echo", "\u{1F501}", "Echo"], ["quiet", "\u{1F508}", "Too quiet"]].map(([k, e, s]) => (
            <button key={k} type="button" role="menuitem" onClick={() => soundProblem(k)}>
              <span aria-hidden="true">{e}</span>
              <small>{s}</small>
            </button>
          ))}
        </div>
      )}
      {picking && (
        <div className="mtg-pick" role="menu" aria-label="Send a reaction">
          {REACTIONS.map((r) => (
            <button key={r.k} type="button" role="menuitem" onClick={() => react(r.k)}>
              <span aria-hidden="true">{r.e}</span>
              <small>{r.s || r.w}</small>
            </button>
          ))}
        </div>
      )}
      {/* The three buttons people use most stay at the bottom of the screen (2026-11-07), so nobody scrolls to unmute. */}
      <div className="mtg-dock">
        <button className={"btn" + (isMicrophoneEnabled ? " primary" : "")} onClick={mic} disabled={!canSpeak || !!micBusy} aria-busy={!!micBusy} title={canSpeak ? "" : "The host has the floor. Raise your hand to be allowed to speak."}>
          {micBusy ? (
            <span>{micBusy === "on" ? "Turning on..." : "Muting..."}</span>
          ) : (
            <>
              {isMicrophoneEnabled ? "\u{1F3A4} " : "\u{1F507} "}<span className="long">{isMicrophoneEnabled ? "Mute myself" : "Unmute myself"}</span><span className="short">{isMicrophoneEnabled ? "Mute" : "Unmute"}</span>
            </>
          )}
        </button>
        <button className={"btn" + (hand ? " primary" : "")} onClick={toggleHand}>
          <span aria-hidden="true">&#9995; </span><span className="long">{hand ? "Lower hand" : "Raise hand"}</span><span className="short">{hand ? "Lower" : "Hand"}</span>
        </button>
        <button className={"btn" + (picking ? " primary" : "")} onClick={() => setPicking((x) => !x)} aria-expanded={picking}>
          <span aria-hidden="true">&#x1F60A; </span>React
        </button>
        {docs.button}
        {info.testLog && (
          <button className={"btn" + (reportOpen ? " primary" : "")} onClick={() => setReportOpen((x) => !x)} aria-expanded={reportOpen}>
            <span aria-hidden="true">&#x1F50A; </span><span className="long">Sound problem</span><span className="short">Sound</span>
          </button>
        )}
      </div>
    </div>
  );
}

export default function MeetingRoom() {
  const { code } = useParams();
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const signedIn = !!(staff && getToken());
  // A signed-in student joins as themselves (stage A1); staff sign-in wins on a shared device.
  const studentIn = !signedIn && !!(getStoredStudent() && getStudentToken());
  const saved = useMemo(() => (signedIn || studentIn ? null : loadSaved(code)), [code, signedIn, studentIn]);
  const [info, setInfo] = useState(null);
  const [session, setSession] = useState(null);
  const [left, setLeft] = useState(false);
  const [leftWhy, setLeftWhy] = useState("");
  const [error, setError] = useState("");
  const [trouble, setTrouble] = useState(""); // the sound service could not be reached after several tries
  const [expired, setExpired] = useState(""); // "staff" | "student": the sign-in saved on this device had expired
  const [name, setName] = useState(saved?.name || "");
  const [email, setEmail] = useState(saved?.email || "");
  const [busy, setBusy] = useState(false);
  const tried = useRef(false);
  const [wait, setWait] = useState(null); // { id, key, denied } while the host decides
  const [lowData, setLowData] = useState(storedLow);
  const [reconnecting, setReconnecting] = useState(false);
  const lastToken = useRef(""); // stage B: the last room key, so messages and voice notes still work while the sound reconnects
  if (session?.token) lastToken.current = session.token;
  const rejoining = useRef(false);
  const leaving = useRef(false); // true once the person chose to leave (or the meeting ended): never rejoin then
  const fails = useRef(0); // connection attempts in a row that never got in
  const everIn = useRef(false); // this connection got into the meeting at least once
  const lastErr = useRef("");
  const rejoinRef = useRef(saved?.kind === "request" ? { kind: "request", id: saved.id, key: saved.key } : { kind: studentIn ? "student" : "staff" }); // how to get a fresh key if the connection drops

  // One room per key, made here so it can be told to stay in the meeting (see keepInRoom above).
  const room = useMemo(() => {
    if (!session) return null;
    const r = new Room(roomOptions(!!info?.music, lowData));
    const keep = () => keepInRoom(r);
    r.on(RoomEvent.SignalConnected, keep).on(RoomEvent.ConnectionStateChanged, keep).on(RoomEvent.Reconnected, keep);
    return r;
  }, [session?.token]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    everIn.current = false; // a new key: not yet in with it
  }, [session?.token]);

  // Closing the tab or the window: leave properly, so others see it at once. (Not "pagehide": some phones send it when
  // the person only switches to another app, and that must not take them out.) A page the browser froze and brings
  // back from memory is reloaded, because its connection is dead (as for the lecture pages, 2026-09-23).
  useEffect(() => {
    if (!room) return undefined;
    const bye = () => {
      leaving.current = true;
      room.disconnect().catch(() => {});
    };
    const show = (e) => {
      if (e.persisted) window.location.reload();
    };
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
        // Where joining time goes (read in the test log): the room's details, then the key. Page time is in sincePageMs.
        const tm = (window.__mtgT = { infoAtMs: 0, keyAtMs: 0 });
        const i = await meetingsApi.info(code);
        tm.infoAtMs = Math.round(performance.now());
        if (dead) return;
        setInfo(i);
        if (i.live && signedIn && !tried.current) {
          tried.current = true;
          rejoinRef.current = { kind: "staff" };
          const s = await meetingsApi.join(code);
          tm.keyAtMs = Math.round(performance.now());
          if (!dead) accept(s);
        } else if (i.live && studentIn && !tried.current) {
          tried.current = true;
          rejoinRef.current = { kind: "student" };
          const s = await meetingsApi.studentJoin(code);
          if (!dead) accept(s);
        } else if (i.live && saved?.kind === "request" && !tried.current) {
          tried.current = true; // a guest who was waiting (or let in) before the page closed carries on
          setWait({ id: saved.id, key: saved.key, denied: false });
        }
      } catch (e) {
        if (dead) return;
        // An old sign-in saved on this device has expired (2026-11-15): forget it and offer the guest form (or the
        // other sign-in, if there is one) instead of stopping at an error.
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
    } else {
      if (s.rejoin && rejoinRef.current.kind === "guest") {
        rejoinRef.current = { ...rejoinRef.current, pass: s.rejoin };
        saveRejoin(code, { kind: "guest", name: rejoinRef.current.name, email: rejoinRef.current.email, pass: s.rejoin });
      }
      setSession(s);
    }
  }
  // While waiting to be admitted, ask the server every 3 seconds.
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
    }, lowData ? 6000 : 3000); // low-data mode asks less often
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [wait, session, code, lowData]);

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
  // Only when LiveKit itself has given up: get a fresh key and go back in as the same person.
  async function rejoin() {
    if (rejoining.current || leaving.current) return;
    rejoining.current = true;
    setSession(null);
    setReconnecting(true);
    let back = false;
    let over = false;
    await sleep(Math.floor(Math.random() * 1500)); // a whole room cut off at once does not all knock in the same second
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
      setLeftWhy("You opened this meeting on another phone, computer or tab, so this one was closed. Use the other one.");
      setLeft(true);
      return;
    }
    // A connection that never got in, again and again, is not a weak network: say so instead of trying forever.
    if (!everIn.current) {
      fails.current += 1;
      if (reason === DisconnectReason.USER_REJECTED || fails.current >= 4) {
        setSession(null);
        setTrouble(lastErr.current || "The meeting's sound service did not let us connect.");
        return;
      }
    }
    rejoin(); // includes a page the phone paused (the browser cuts the connection then): straight back in
  }
  function tryAgain() {
    fails.current = 0;
    setTrouble("");
    rejoin();
  }
  function toggleLow() {
    const next = !lowData;
    setLowData(next);
    try {
      localStorage.setItem(LOW_KEY, next ? "1" : "");
    } catch {
      /* the choice is only kept for this meeting */
    }
  }
  function leave() {
    leaving.current = true;
    saveRejoin(code, null);
    setLeft(true);
  }
  function end() {
    // Leave at once and let the server close the room in the background (End used to wait for the answer, and could take long).
    leaving.current = true;
    saveRejoin(code, null);
    meetingsApi.end(code).catch(() => {}); // the room closes anyway when the time is up
    setLeft(true);
  }

  const shell = (children) => (
    <div className="mtg-room">
      <header className="mtg-room-top">
        {(info?.brand?.logoPath || info?.institution?.logoPath) && <img className="mtg-brand-logo" src={logoSrc(info.brand?.logoPath || info.institution.logoPath)} alt="" />}
        <div className="mtg-room-title">
          {/* Stage A1: the institution's name, e.g. "DUFUHS Staff Meeting" or "DUFUHS Meeting", with the host's title under it. */}
          {info?.displayName ? (
            <>
              <strong>{info.displayName}</strong>
              {info.title && !["Meeting", "Staff meeting"].includes(info.title) && <small>{info.title}</small>}
            </>
          ) : (
            <>
              <strong>{info?.brand && (!info?.title || info.title === "Staff meeting") ? "Meeting" : info?.title || "Staff meeting"}</strong>
              {info?.brand && <small>{info.brand.name} &middot; Part of {info.brand.parent}</small>}
            </>
          )}
        </div>
        <span className="mtg-eyebrow">{info?.brand || info?.audience === "mixed" ? "Varsitor meeting" : "Varsitor staff meeting"}</span>
      </header>
      <div className="mtg-room-body">{children}</div>
    </div>
  );

  if (error && !session) return shell(<div><p className="error-box">{error}</p><button className="btn primary" onClick={() => window.location.reload()}>Try again</button></div>);
  if (left) {
    return shell(
      <div className="mtg-card">
        <h2>You have left the meeting</h2>
        {leftWhy && <p className="mtg-sub">{leftWhy}</p>}
        <p className="mtg-sub">{signedIn || studentIn ? "You can go back to your meetings." : "You can close this page."}</p>
        {signedIn && <button className="btn primary" onClick={() => navigate("/staff/meetings")}>Back to meetings</button>}
        {studentIn && <button className="btn primary" onClick={() => navigate("/student/meetings")}>Back to meetings</button>}
      </div>
    );
  }
  if (trouble) {
    return shell(
      <div className="mtg-card" role="alert">
        <h2>We could not connect you to the meeting</h2>
        <p className="mtg-sub">{trouble}</p>
        <p className="mtg-sub">Check that your phone has data or Wi-Fi, then try again. If several people see this at the same time, tell the host: the meeting service may have reached its limit of people.</p>
        <button className="btn primary" onClick={tryAgain}>Try again</button>
        {lastToken.current && <MeetingNotes code={code} token={lastToken.current} standalone />}
      </div>
    );
  }
  if (!info) return shell(<p className="mtg-sub">Loading...</p>);
  if (!info.live && info.room) {
    return shell(
      <div className="mtg-card" aria-live="polite">
        <h2>Waiting for the host</h2>
        <p className="mtg-sub">The host has not started this room yet. Please keep this page open. It will open by itself when they start.</p>
        <RoomWatcher code={code} />
      </div>
    );
  }
  if (!info.live) return shell(<p className="error-box">This meeting has ended.</p>);
  if (reconnecting && !session) {
    return shell(
      <>
        <p className="mtg-net bad" role="status">Reconnecting you to the meeting... Please keep this page open.</p>
        {lastToken.current && <MeetingNotes code={code} token={lastToken.current} standalone />}
      </>
    );
  }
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
    if (signedIn || studentIn) return shell(<p className="mtg-sub">Joining...</p>);
    return shell(
      <form className="mtg-card" onSubmit={joinGuest}>
        <h2>{saved?.kind === "guest" ? "Welcome back. Tap Join to go back into the meeting" : "Join this meeting as a guest"}</h2>
        {expired && (
          <p className="mtg-net" role="status">
            Your Varsitor sign-in on this device had expired. <a href={`/${expired}/login`}>Sign in again</a> to join as yourself, or join as a guest below.
          </p>
        )}
        <p className="mtg-sub">You do not need a Varsitor account. Type your name and e-mail address (no e-mail is sent to you). You will join muted{info.approval ? ", after the host lets you in" : ""}.</p>
        <input value={name} onChange={(e) => setName(e.target.value)} placeholder="Your name" autoComplete="name" className="mtg-input" />
        <input value={email} onChange={(e) => setEmail(e.target.value)} placeholder="Your e-mail address" type="email" autoComplete="email" className="mtg-input" />
        <label className="mtg-sub" style={{ display: "block", margin: "8px 0" }}>
          <input type="checkbox" checked={lowData} onChange={(e) => { setLowData(e.target.checked); try { localStorage.setItem(LOW_KEY, e.target.checked ? "1" : ""); } catch { /* kept for this meeting only */ } }} /> My internet is weak: use low-data mode (I can still talk)
        </label>
        <button className="btn primary" disabled={busy}>{busy ? "Joining..." : "Join"}</button>
        <p className="mtg-sub" style={{ marginTop: 12 }}>Staff of an institution on Varsitor can <a href="/staff/login">sign in</a> instead. Students: <a href="/student/login">sign in</a> to join a meeting you were invited to.</p>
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
      <SoundGate onLost={rejoin} />
      {info.testLog && <FieldTestLog code={code} token={session.token} lowData={lowData} />}
      <Controls host={session.host} roomToken={session.token} code={code} info={info} onEnd={end} onLeave={leave} lowData={lowData} onToggleLow={toggleLow} who={signedIn ? "staff" : studentIn ? "student" : null} />
    </LiveKitRoom>
  );
}
