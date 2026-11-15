import { useCallback, useEffect, useRef, useState } from "react";
import { RoomEvent, ConnectionState } from "livekit-client";
import { meetingsApi } from "../lib/meetingsApi.js";
import { Icon } from "./MeetingIcons.jsx";
import MicHelp, { micProblem } from "./MicHelp.jsx";

// Meetings v2 stage B (2026-11-15): messages and voice notes that get through when the sound does not.
// They go through the Varsitor server, not the sound connection. Anything sent while the phone is offline waits on the
// phone (IndexedDB) and sends itself when the internet is back, even after the page is reopened. Each note has its own
// id, so one sent twice is kept once. Voice notes are up to 60 seconds; a meeting holds up to 20 MB of them; all are
// deleted when the meeting ends. If the platform admin switches "Voice notes" off, the room shows `fallback` instead
// (the old live-only messages).
const MAX_MS = 60000;
const TOPIC = "mtg-notes"; // a one-byte "look now" sent over the sound connection when it is up, so others fetch at once
const DBNAME = "varsitor-meeting-notes";

// ---------- the waiting list on this device ----------
const memory = new Map();
function openDb() {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === "undefined") return reject(new Error("no IndexedDB"));
    const r = indexedDB.open(DBNAME, 1);
    r.onupgradeneeded = () => r.result.createObjectStore("queue", { keyPath: "clientId" });
    r.onsuccess = () => resolve(r.result);
    r.onerror = () => reject(r.error);
  });
}
async function qRun(mode, fn) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction("queue", mode);
    const req = fn(tx.objectStore("queue"));
    tx.oncomplete = () => {
      db.close();
      resolve(req?.result);
    };
    tx.onerror = () => {
      db.close();
      reject(tx.error);
    };
  });
}
const queue = {
  all: async (code) => {
    try {
      return ((await qRun("readonly", (s) => s.getAll())) || []).filter((x) => x.code === code).sort((a, b) => a.at - b.at);
    } catch {
      return [...memory.values()].filter((x) => x.code === code).sort((a, b) => a.at - b.at);
    }
  },
  put: async (item) => {
    memory.set(item.clientId, item);
    try {
      await qRun("readwrite", (s) => s.put(item));
    } catch {
      /* kept in memory for this page only */
    }
  },
  del: async (clientId) => {
    memory.delete(clientId);
    try {
      await qRun("readwrite", (s) => s.delete(clientId));
    } catch {
      /* nothing kept */
    }
  },
};
const newId = () => `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
const pickMime = () => {
  if (typeof MediaRecorder === "undefined") return null;
  for (const t of ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4", "audio/webm"]) {
    try {
      if (MediaRecorder.isTypeSupported(t)) return t;
    } catch {
      /* try the next */
    }
  }
  return "";
};
const secs = (ms) => `${Math.max(1, Math.round(ms / 1000))}s`;
const mb = (b) => `${(b / 1048576).toFixed(1)} MB`;

export default function MeetingNotes({ code, token, room = null, host = false, fallback = null, standalone = false }) {
  const [on, setOn] = useState(() => {
    try {
      const v = sessionStorage.getItem(`mtg-notes-on-${code}`);
      return v === "1" ? true : v === "0" ? false : null;
    } catch {
      return null;
    }
  });
  const [notes, setNotes] = useState([]);
  const [waiting, setWaiting] = useState([]); // on this device, not yet sent
  const [text, setText] = useState("");
  const [err, setErr] = useState("");
  const [space, setSpace] = useState(null); // { used, cap }
  const [rec, setRec] = useState(null); // { started } while recording
  const [recMs, setRecMs] = useState(0);
  const [urls, setUrls] = useState({}); // id -> object URL of a fetched voice note
  const [micHelp, setMicHelp] = useState(""); // why the microphone was refused
  const [offline, setOffline] = useState(typeof navigator !== "undefined" && navigator.onLine === false);
  const lastId = useRef(0);
  const timer = useRef(null);
  const flushing = useRef(false);
  const stopped = useRef(false);
  const recorder = useRef(null);
  const listEnd = useRef(null);
  const headers = useCallback((extra = {}) => ({ "x-room-token": token, ...extra }), [token]);
  const mime = useRef(pickMime());

  const loadWaiting = useCallback(async () => setWaiting(await queue.all(code)), [code]);

  const ping = useCallback(() => {
    try {
      if (room && room.state === ConnectionState.Connected) room.localParticipant.publishData(new Uint8Array([1]), { reliable: true, topic: TOPIC }).catch(() => {});
    } catch {
      /* the others will see it at their next look */
    }
  }, [room]);

  // Send what is waiting, oldest first. Stops at the first network failure (still offline).
  const flush = useCallback(async () => {
    if (flushing.current || !token) return;
    flushing.current = true;
    let sent = false;
    try {
      for (const item of await queue.all(code)) {
        if (item.failed) continue;
        let r;
        try {
          r = item.kind === "voice"
            ? await fetch(meetingsApi.notesUrl(code), { method: "POST", headers: headers({ "Content-Type": item.mime || "audio/webm", "x-note-id": item.clientId, "x-note-ms": String(item.ms) }), body: item.blob })
            : await fetch(meetingsApi.notesUrl(code), { method: "POST", headers: headers({ "Content-Type": "application/json" }), body: JSON.stringify({ clientId: item.clientId, text: item.text }) });
        } catch {
          setOffline(true);
          break; // no internet: try again later
        }
        setOffline(false);
        const body = await r.json().catch(() => ({}));
        if (r.ok) {
          await queue.del(item.clientId);
          sent = true;
          if (body.note) {
            setNotes((n) => (n.some((x) => x.id === body.note.id) ? n : [...n, body.note].slice(-100)));
            lastId.current = Math.max(lastId.current, body.note.id);
          }
        } else if (r.status === 401 && !standalone) {
          break; // a fresh room key is on its way (the room reconnects); keep it
        } else {
          await queue.put({ ...item, failed: body.error || "Could not be sent." });
        }
      }
    } finally {
      flushing.current = false;
      await loadWaiting();
      if (sent) ping();
    }
  }, [code, token, headers, loadWaiting, ping, standalone]);

  const poll = useCallback(async () => {
    clearTimeout(timer.current);
    if (!token || stopped.current) return;
    try {
      const r = await fetch(meetingsApi.notesUrl(code, `?after=${lastId.current}`), { headers: headers() });
      setOffline(false);
      if (r.status === 410) {
        stopped.current = true; // the meeting ended: nothing more to fetch
        return;
      }
      if (r.ok) {
        const d = await r.json();
        setOn(d.on);
        try {
          sessionStorage.setItem(`mtg-notes-on-${code}`, d.on ? "1" : "0");
        } catch {
          /* fine */
        }
        if (d.on) {
          if (d.notes?.length) {
            setNotes((n) => {
              const seen = new Set(n.map((x) => x.id));
              return [...n, ...d.notes.filter((x) => !seen.has(x.id))].slice(-100);
            });
            lastId.current = Math.max(lastId.current, ...d.notes.map((x) => x.id));
          }
          setSpace({ used: d.used, cap: d.cap });
          await flush();
        }
      }
    } catch {
      setOffline(true);
    }
    const connected = room && room.state === ConnectionState.Connected;
    const hidden = typeof document !== "undefined" && document.visibilityState === "hidden";
    timer.current = setTimeout(() => poll(), hidden ? 30000 : connected ? 15000 : 5000);
  }, [code, token, headers, flush, room]);

  useEffect(() => {
    stopped.current = false;
    loadWaiting();
    poll();
    const back = () => poll();
    const vis = () => document.visibilityState === "visible" && poll();
    window.addEventListener("online", back);
    document.addEventListener("visibilitychange", vis);
    return () => {
      clearTimeout(timer.current);
      window.removeEventListener("online", back);
      document.removeEventListener("visibilitychange", vis);
    };
  }, [poll, loadWaiting]);

  // Someone sent something: look now instead of waiting for the next turn.
  useEffect(() => {
    if (!room) return undefined;
    const onData = (_p, _who, _kind, topic) => {
      if (topic === TOPIC) poll();
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => room.off(RoomEvent.DataReceived, onData);
  }, [room, poll]);

  useEffect(() => {
    listEnd.current?.scrollIntoView?.({ block: "nearest" });
  }, [notes.length, waiting.length]);
  useEffect(() => () => Object.values(urls).forEach((u) => URL.revokeObjectURL(u)), []); // eslint-disable-line react-hooks/exhaustive-deps

  async function sendText(e) {
    e.preventDefault();
    const t = text.trim().slice(0, 500);
    if (!t) return;
    setText("");
    setErr("");
    await queue.put({ clientId: newId(), code, kind: "text", text: t, at: Date.now() });
    await loadWaiting();
    flush();
  }

  async function startRec() {
    setErr("");
    if (mime.current === null) return setErr("This browser cannot record voice notes. Type a message instead.");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1 } });
      const opts = { audioBitsPerSecond: 16000 };
      if (mime.current) opts.mimeType = mime.current;
      const mr = new MediaRecorder(stream, opts);
      const chunks = [];
      const started = Date.now();
      mr.ondataavailable = (ev) => ev.data?.size && chunks.push(ev.data);
      mr.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        clearInterval(mr._tick);
        clearTimeout(mr._cap);
        setRec(null);
        if (mr._cancel || !chunks.length) return;
        const ms = Math.min(MAX_MS, Date.now() - started);
        const type = (mr.mimeType || mime.current || "audio/webm").split(";")[0];
        await queue.put({ clientId: newId(), code, kind: "voice", blob: new Blob(chunks, { type }), mime: type, ms, at: Date.now() });
        await loadWaiting();
        flush();
      };
      mr._tick = setInterval(() => setRecMs(Date.now() - started), 250);
      mr._cap = setTimeout(() => mr.state === "recording" && mr.stop(), MAX_MS);
      recorder.current = mr;
      setRecMs(0);
      setRec({ started });
      mr.start(1000);
      setMicHelp("");
    } catch (e) {
      setMicHelp(await micProblem(e)); // says why, and what to do on this kind of phone
    }
  }
  function stopRec(cancel = false) {
    const mr = recorder.current;
    if (!mr || mr.state !== "recording") return;
    mr._cancel = cancel;
    mr.stop();
  }

  async function play(n) {
    if (urls[n.id]) return;
    try {
      const r = await fetch(meetingsApi.notesUrl(code, `/${n.id}/audio`), { headers: headers() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not load the voice note.");
      const u = URL.createObjectURL(await r.blob());
      setUrls((x) => ({ ...x, [n.id]: u }));
    } catch (e) {
      setErr(e.message || "Could not load the voice note. Try again when the internet is better.");
    }
  }
  async function remove(n) {
    try {
      const r = await fetch(meetingsApi.notesUrl(code, `/${n.id}`), { method: "DELETE", headers: headers() });
      if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "Could not delete it.");
      setNotes((x) => x.filter((y) => y.id !== n.id));
    } catch (e) {
      setErr(e.message);
    }
  }
  async function dropWaiting(w) {
    await queue.del(w.clientId);
    loadWaiting();
  }

  if (on === false || (on === null && fallback && !standalone)) return fallback;
  return (
    <section className="mtg-card" aria-label="Messages and voice notes">
      <h2><Icon name="message" /> Messages and voice notes</h2>
      {offline && <p className="mtg-net bad" role="status">No internet right now. What you send waits here and goes when you are back online.</p>}
      <ul className="mtg-chat" aria-live="polite">
        {notes.length === 0 && waiting.length === 0 && <li className="mtg-sub">No messages yet.</li>}
        {notes.map((n) => (
          <li key={n.id}>
            <strong>{n.name || "Guest"}{n.mine ? " (you)" : ""}</strong>{" "}
            {n.kind === "voice" ? (
              urls[n.id] ? (
                <audio src={urls[n.id]} controls autoPlay style={{ height: 32, verticalAlign: "middle", maxWidth: "100%" }} />
              ) : (
                <button type="button" className="btn" style={{ padding: "2px 10px" }} onClick={() => play(n)}><Icon name="play" size={14} /> Voice note {secs(n.ms)}</button>
              )
            ) : (
              n.text
            )}{" "}
            <span className="mtg-sub" style={{ fontSize: 11 }}>{new Date(n.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
            {(n.mine || host) && <button type="button" className="btn" style={{ padding: "0 6px", fontSize: 11, marginLeft: 6 }} onClick={() => remove(n)} aria-label="Delete">Delete</button>}
          </li>
        ))}
        {waiting.map((w) => (
          <li key={w.clientId} style={{ opacity: 0.75 }}>
            <strong>You</strong> {w.kind === "voice" ? `Voice note (${secs(w.ms)})` : w.text}{" "}
            {w.failed ? (
              <>
                <span style={{ color: "#dc2626", fontSize: 12 }}>Not sent: {w.failed}</span>{" "}
                <button type="button" className="btn" style={{ padding: "0 6px", fontSize: 11 }} onClick={() => dropWaiting(w)}>Remove</button>
              </>
            ) : (
              <span className="mtg-sub" style={{ fontSize: 12 }}>&#x23F3; waiting to send</span>
            )}
          </li>
        ))}
        <li ref={listEnd} aria-hidden="true" style={{ listStyle: "none", height: 0 }} />
      </ul>
      {err && <p className="error-box" role="alert">{err}</p>}
      <MicHelp kind={micHelp} onRetry={startRec} onClose={() => setMicHelp("")} />
      {rec ? (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <span role="status" style={{ color: "#dc2626", fontWeight: 600 }}>&#x1F534; Recording {Math.floor(recMs / 1000)}s / 60s</span>
          <button type="button" className="btn primary" onClick={() => stopRec(false)}>Stop and send</button>
          <button type="button" className="btn" onClick={() => stopRec(true)}>Cancel</button>
        </div>
      ) : (
        <form className="mtg-chatform" onSubmit={sendText}>
          <input className="mtg-input" value={text} maxLength={500} onChange={(e) => setText(e.target.value)} placeholder="Type a message" aria-label="Message" />
          <button className="btn" disabled={!text.trim()} aria-label="Send" title="Send"><Icon name="send" /></button>
          {mime.current !== null && <button type="button" className="btn" onClick={startRec} aria-label="Record a voice note (up to 60 seconds)" title="Record a voice note (up to 60 seconds)"><Icon name="mic" /></button>}
        </form>
      )}
      {space && space.used > space.cap * 0.5 && <p className="mtg-sub" style={{ fontSize: 12 }}>Voice-note space used: {mb(space.used)} of {mb(space.cap)}.</p>}
    </section>
  );
}
