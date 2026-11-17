// Screen share in meetings (2026-11-17). Anyone on a computer can share their screen, in two ways:
//   Pictures (the default): the sharer's browser takes a picture of the screen whenever it changes (at most every 2 s),
//     stores it once (two sizes) and everyone downloads it like a shared document: sharp, and no LiveKit video at all.
//   Live video (for things that move): LiveKit video tuned for text, the way Zoom does it: full sharpness and fewer
//     frames when the network is weak (VP9 with 3 speed levels, at most 5 a second and 1280 x 720), sent with lower
//     priority than the voices. Viewers who are not looking (tab hidden, card off screen) receive nothing (the room's
//     adaptive stream). A viewer whose own connection stays poor for 10 s gets pictures instead (refreshed every 5 s
//     while live) until it recovers.
// Who shares, the mode and the latest picture travel as data messages (topic "screen"), repeated every 10 s and when
// someone joins. One share at a time with document share (see MeetingDocShare.jsx); the host and co-hosts can stop it.
import { useCallback, useEffect, useRef, useState } from "react";
import { ConnectionQuality, RoomEvent, Track } from "livekit-client";
import { VideoTrack, useConnectionQualityIndicator, useTracks } from "@livekit/components-react";
import { meetingDocsApi } from "../lib/meetingDocs.js";

const TOPIC = "screen";
export const screenShareSupported = () =>
  typeof navigator !== "undefined" && !!navigator.mediaDevices?.getDisplayMedia && !/Android|iPhone|iPad|iPod|Mobi/i.test(navigator.userAgent || "");
const roleOf = (p) => {
  try {
    return JSON.parse(p?.metadata || "{}").role || "";
  } catch {
    return "";
  }
};

// A tiny grey copy of the screen, to notice changes cheaply.
const SIG_W = 64;
const SIG_H = 36;
function signature(video, canvas) {
  canvas.width = SIG_W;
  canvas.height = SIG_H;
  const g = canvas.getContext("2d", { willReadFrequently: true });
  g.drawImage(video, 0, 0, SIG_W, SIG_H);
  const d = g.getImageData(0, 0, SIG_W, SIG_H).data;
  const out = new Uint8Array(SIG_W * SIG_H);
  for (let i = 0; i < out.length; i++) out[i] = (d[i * 4] * 3 + d[i * 4 + 1] * 6 + d[i * 4 + 2]) / 10;
  return out;
}
const changed = (a, b) => {
  if (!a || !b) return true;
  let n = 0;
  for (let i = 0; i < a.length; i++) if (Math.abs(a[i] - b[i]) > 16) n++;
  return n > a.length * 0.004; // more than a mouse pointer moving
};
function grab(video, maxW, quality) {
  const w = Math.min(maxW, video.videoWidth || maxW);
  const h = Math.round(((video.videoHeight || 9) / (video.videoWidth || 16)) * w);
  const c = document.createElement("canvas");
  c.width = w;
  c.height = h;
  c.getContext("2d").drawImage(video, 0, 0, w, h);
  return new Promise((ok, bad) => c.toBlob((b) => (b ? ok(b) : bad(new Error("Could not take a picture of the screen."))), "image/jpeg", quality));
}

export function useMeetingScreen({ room, code, canControl, bus }) {
  const me = room?.localParticipant;
  const [view, setView] = useState(null); // { by, who, mode, n, s, l, at }
  const viewRef = useRef(null);
  viewRef.current = view;
  const [mine, setMine] = useState(false);
  const [mode, setMode] = useState("pics");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const [full, setFull] = useState(false);
  const cap = useRef(null); // { stream, track, video, canvas, timer, pub, sig, last, sending, latest }
  const stageRef = useRef(null);
  const modeRef = useRef("pics");
  modeRef.current = mode;

  const send = useCallback(
    (msg) => {
      if (!room || room.state !== "connected") return;
      Promise.resolve(room.localParticipant.publishData(new TextEncoder().encode(JSON.stringify(msg)), { reliable: true, topic: TOPIC })).catch(() => {});
    },
    [room]
  );
  const stateMsg = () => ({ t: "state", mode: modeRef.current, ...(cap.current?.latest || {}) });

  const stopLocal = useCallback(
    (why) => {
      const c = cap.current;
      if (!c) return;
      cap.current = null;
      clearInterval(c.timer);
      if (c.pub) room?.localParticipant.unpublishTrack(c.track, false).catch(() => {});
      c.stream.getTracks().forEach((t) => t.stop());
      c.video.srcObject = null;
      meetingDocsApi.clearShots(code).catch(() => {});
      send({ t: "stop", by: me?.identity });
      setMine(false);
      setMode("pics");
      setView((v) => (v && v.by === me?.identity ? null : v));
      if (why) setNote(why);
    },
    [room, code, send, me]
  );

  // A picture of the screen, when it changed (every 2 s with Pictures, every 5 s during live video for weak viewers).
  const tick = useCallback(async () => {
    const c = cap.current;
    if (!c || c.sending || !c.video.videoWidth) return;
    const gap = modeRef.current === "pics" ? 2000 : 5000;
    if (Date.now() - c.last < gap) return;
    const sig = signature(c.video, c.canvas);
    if (!changed(sig, c.sig)) return;
    c.sending = true;
    try {
      const [small, large] = await Promise.all([grab(c.video, 480, 0.6), grab(c.video, 1600, 0.82)]);
      const r = await meetingDocsApi.shot(code, small, large);
      if (cap.current !== c) return;
      c.sig = sig;
      c.last = Date.now();
      c.latest = { n: r.n, s: r.s, l: r.l };
      setView({ by: me.identity, who: me.name || "You", mode: modeRef.current, ...c.latest, at: Date.now() });
      send(stateMsg());
    } catch (e) {
      if (e.status && e.status !== 429) setNote(e.message || "A picture of your screen could not be sent.");
    } finally {
      c.sending = false;
    }
  }, [code, me, send]); // eslint-disable-line react-hooks/exhaustive-deps

  async function start() {
    setNote("");
    if (!screenShareSupported()) return setNote("Screen sharing works on a computer (Chrome, Edge or Firefox). On a phone, share a document instead.");
    const other = bus.current.doc?.current?.() || (viewRef.current && viewRef.current.by !== me.identity ? viewRef.current : null);
    if (other && !window.confirm(`${other.who} is sharing${other.name ? ` "${other.name}"` : " their screen"}. Share yours instead?`)) return;
    let stream;
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: { ideal: 5, max: 15 }, width: { max: 1920 }, height: { max: 1080 } }, audio: false });
    } catch {
      return; // the person cancelled the browser's picker
    }
    const track = stream.getVideoTracks()[0];
    try {
      track.contentHint = "detail"; // text: keep it sharp, drop frames instead
    } catch {
      /* older browsers */
    }
    const video = document.createElement("video");
    video.muted = true;
    video.playsInline = true;
    video.srcObject = stream;
    await video.play().catch(() => {});
    bus.current.doc?.stopLocal?.(); // my own document share gives way
    cap.current = { stream, track, video, canvas: document.createElement("canvas"), timer: 0, pub: null, sig: null, last: 0, sending: false, latest: null };
    cap.current.timer = setInterval(() => tick(), 500);
    track.addEventListener("ended", () => stopLocal()); // the browser's own "Stop sharing"
    setMode("pics");
    setMine(true);
    setView({ by: me.identity, who: me.name || "You", mode: "pics", at: Date.now() });
    send({ t: "state", mode: "pics" }); // everyone else's view switches now; the first picture follows
  }

  async function switchMode(next) {
    const c = cap.current;
    if (!c || next === modeRef.current || busy) return;
    setBusy(true);
    try {
      if (next === "live") {
        await c.track.applyConstraints({ width: { max: 1280 }, height: { max: 720 }, frameRate: { max: 5 } }).catch(() => {});
        c.pub = await room.localParticipant.publishTrack(c.track, {
          source: Track.Source.ScreenShare,
          name: "screen",
          videoCodec: "vp9",
          backupCodec: true, // older devices get VP8
          scalabilityMode: "L1T3", // 3 speed levels at full sharpness; each viewer gets what their connection carries
          degradationPreference: "maintain-resolution",
          simulcast: false,
          screenShareEncoding: { maxBitrate: 900_000, maxFramerate: 5, priority: "very-low" }, // voices first
        });
      } else {
        if (c.pub) await room.localParticipant.unpublishTrack(c.track, false);
        c.pub = null;
        await c.track.applyConstraints({ width: { max: 1920 }, height: { max: 1080 }, frameRate: { max: 15 } }).catch(() => {});
        c.sig = null; // a fresh picture at once
        c.last = 0;
      }
      setMode(next);
      modeRef.current = next;
      setView((v) => (v ? { ...v, mode: next } : v));
      send(stateMsg());
    } catch (e) {
      setNote(e.message || "Live video could not start. Pictures continue.");
    } finally {
      setBusy(false);
    }
  }

  function stopAny() {
    const v = viewRef.current;
    if (!v) return;
    if (v.by === me.identity) return stopLocal();
    if (!window.confirm(`Stop ${v.who}'s screen share for everyone?`)) return;
    send({ t: "stop", by: v.by });
    setView(null);
  }

  // Receiving.
  useEffect(() => {
    if (!room) return undefined;
    const onData = (payload, participant, _kind, topic) => {
      if (!participant) return;
      let m;
      try {
        m = JSON.parse(new TextDecoder().decode(payload));
      } catch {
        return;
      }
      if (topic === "doc" && m.t === "share") {
        // a document share takes over
        if (cap.current) stopLocal(`${participant.name || "Someone"} is now sharing a document.`);
        setView(null);
        return;
      }
      if (topic !== TOPIC) return;
      if (m.t === "state") {
        if (cap.current) stopLocal(`${participant.name || "Someone"} is now sharing their screen.`); // they took over
        bus.current.doc?.clearRemote?.();
        const cur = viewRef.current;
        const same = cur && cur.by === participant.identity;
        setView({
          by: participant.identity,
          who: participant.name || "Someone",
          mode: m.mode === "live" ? "live" : "pics",
          n: m.n || (same ? cur.n : null),
          s: typeof m.s === "string" ? m.s : same ? cur.s : null,
          l: typeof m.l === "string" ? m.l : same ? cur.l : null,
          at: m.n && (!same || m.n !== cur.n) ? Date.now() : same ? cur.at : Date.now(),
        });
      } else if (m.t === "stop") {
        const by = m.by || participant.identity;
        if (by === room.localParticipant.identity && cap.current && participant.identity !== by) {
          if (["host", "cohost"].includes(roleOf(participant))) stopLocal(`${participant.name || "The host"} stopped your screen share.`);
          return;
        }
        if (viewRef.current?.by === by) setView(null);
      }
    };
    const onLeft = (p) => {
      if (viewRef.current?.by === p.identity) setView(null);
    };
    room.on(RoomEvent.DataReceived, onData);
    room.on(RoomEvent.ParticipantDisconnected, onLeft);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.ParticipantDisconnected, onLeft);
    };
  }, [room, stopLocal, bus]);

  // The sharer repeats the state, for people who join late or missed a message.
  useEffect(() => {
    if (!room || !mine) return undefined;
    const again = () => cap.current && send(stateMsg());
    const soon = () => setTimeout(again, 1500);
    const t = setInterval(again, 10000);
    room.on(RoomEvent.ParticipantConnected, soon);
    return () => {
      clearInterval(t);
      room.off(RoomEvent.ParticipantConnected, soon);
    };
  }, [room, mine, send]); // eslint-disable-line react-hooks/exhaustive-deps

  // Stop sharing when leaving the room.
  useEffect(() => () => stopLocal(), [stopLocal]);

  // Let document share see and stop this share.
  useEffect(() => {
    bus.current.screen = {
      current: () => (viewRef.current ? { who: viewRef.current.who, by: viewRef.current.by } : null),
      stopLocal: () => stopLocal(),
      clearRemote: () => setView((v) => (v && v.by !== room?.localParticipant.identity ? null : v)),
      supported: screenShareSupported(),
      start,
    };
  }); // every render: start() uses the latest state

  // Viewer: the live video, or pictures when this device's connection is weak.
  const { quality } = useConnectionQualityIndicator({ participant: me });
  const [weak, setWeak] = useState(false);
  useEffect(() => {
    const bad = quality === ConnectionQuality.Poor || quality === ConnectionQuality.Lost;
    const good = quality === ConnectionQuality.Good || quality === ConnectionQuality.Excellent;
    if (bad && !weak) {
      const t = setTimeout(() => setWeak(true), 10000);
      return () => clearTimeout(t);
    }
    if (good && weak) {
      const t = setTimeout(() => setWeak(false), 15000);
      return () => clearTimeout(t);
    }
    return undefined;
  }, [quality, weak]);
  const shares = useTracks([{ source: Track.Source.ScreenShare, withPlaceholder: false }], { onlySubscribed: false });
  const live = view && view.by !== me?.identity && view.mode === "live" ? shares.find((r) => r.participant.identity === view.by && r.publication) : null;
  useEffect(() => {
    const pub = live?.publication;
    if (pub && typeof pub.setSubscribed === "function") pub.setSubscribed(!weak);
  }, [live?.publication, weak]);
  const showVideo = !!live && !weak && !!live.publication?.isSubscribed;

  // Pictures: the small one at once, the sharp one when it has arrived.
  const [sharp, setSharp] = useState(null);
  useEffect(() => {
    if (!view?.l) return undefined;
    let ok = true;
    const i = new Image();
    i.onload = () => ok && setSharp(view.l);
    i.src = view.l;
    return () => {
      ok = false;
    };
  }, [view?.l]);
  const picture = view ? (sharp === view.l ? view.l : view.s) : null;
  const [, tickAge] = useState(0);
  useEffect(() => {
    if (!weak || !view || view.mode !== "live") return undefined;
    const t = setInterval(() => tickAge((x) => x + 1), 1000);
    return () => clearInterval(t);
  }, [weak, view]);

  // My own preview while sharing live.
  const previewRef = useCallback(
    (el) => {
      if (el && cap.current) {
        el.srcObject = cap.current.stream;
        el.play().catch(() => {});
      }
    },
    [mine, mode] // eslint-disable-line react-hooks/exhaustive-deps
  );

  function toggleFull() {
    const el = stageRef.current;
    if (!document.fullscreenElement && el?.requestFullscreen) el.requestFullscreen().catch(() => setFull((f) => !f));
    else if (document.fullscreenElement) document.exitFullscreen().catch(() => {});
    else setFull((f) => !f);
  }
  useEffect(() => {
    const on = () => setFull(!!document.fullscreenElement && document.fullscreenElement === stageRef.current);
    document.addEventListener("fullscreenchange", on);
    return () => document.removeEventListener("fullscreenchange", on);
  }, []);

  const iShare = mine && view?.by === me?.identity;
  const age = view?.at ? Math.max(0, Math.round((Date.now() - view.at) / 1000)) : 0;

  const stage = (
    <>
      {note && !view && (
        <div className="mdoc-note">
          {note}
          <button type="button" onClick={() => setNote("")} aria-label="Close">
            ×
          </button>
        </div>
      )}
      {view && (
        <section className={"mtg-card mdoc mscr" + (full ? " full" : "")} aria-label="Shared screen" ref={stageRef}>
          <div className="mdoc-bar">
            <div className="mdoc-title">
              <span aria-hidden="true">&#x1F5A5;&#xFE0F;</span> <b>{iShare ? "You are sharing your screen" : `${view.who}'s screen`}</b>
              {!iShare && <span className="mdoc-who">{view.mode === "live" ? "live" : "pictures"}</span>}
            </div>
            <div className="mdoc-actions">
              {iShare && (
                <span className="mscr-modes" role="group" aria-label="How to share">
                  <button type="button" className={mode === "pics" ? "on" : ""} onClick={() => switchMode("pics")} disabled={busy} aria-pressed={mode === "pics"}>
                    Pictures
                  </button>
                  <button type="button" className={mode === "live" ? "on" : ""} onClick={() => switchMode("live")} disabled={busy} aria-pressed={mode === "live"}>
                    Live video
                  </button>
                </span>
              )}
              <button type="button" className="btn" onClick={toggleFull} title={full ? "Leave full screen" : "Full screen on this device"}>
                {full ? "Exit full screen" : "⛶"}
              </button>
              {(iShare || canControl) && (
                <button type="button" className="btn danger" onClick={stopAny}>
                  {iShare ? "Stop sharing" : "Stop share"}
                </button>
              )}
            </div>
          </div>
          {iShare && <div className="mdoc-note inside busy">{mode === "pics" ? "Pictures: updates when your screen changes (sharp, almost no data). Choose Live video for things that move." : "Live video: for things that move. Switch back to Pictures for slides and documents (sharper on weak connections, almost no data)."}</div>}
          {note && view && (
            <div className="mdoc-note inside">
              {note}
              <button type="button" onClick={() => setNote("")} aria-label="Close">
                ×
              </button>
            </div>
          )}
          {!iShare && view.mode === "live" && weak && <div className="mdoc-note inside">Weak connection: showing pictures of the screen{view.at ? ` (${age} s ago)` : ""}</div>}
          <div className="mdoc-stage mscr-stage">
            {iShare && mode === "live" ? (
              <video ref={previewRef} muted playsInline autoPlay className="mscr-fit" />
            ) : picture ? (
              <img src={picture} alt={`${view.who}'s screen`} className="mscr-fit" />
            ) : (
              <div className="mscr-wait">{iShare ? "Taking the first picture..." : "Waiting for the first picture..."}</div>
            )}
            {showVideo && <VideoTrack trackRef={live} className="mscr-fit mscr-video" />}
          </div>
        </section>
      )}
    </>
  );

  return { stage, start, supported: screenShareSupported(), sharing: !!view };
}
