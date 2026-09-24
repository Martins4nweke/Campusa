import { useEffect, useRef } from "react";
import { api } from "../lib/api.js";
import { enqueue } from "../lib/offlineQueue.js";
import { openSignalingSocket, getIceServers } from "../lib/rtc.js";

const FACE_SNAPSHOT_MS = 8000;
const SCREEN_SNAPSHOT_MS = 15000;

function grabFrame(video, maxW) {
  if (!video || !video.videoWidth) return null;
  const scale = maxW / video.videoWidth;
  const canvas = document.createElement("canvas");
  canvas.width = maxW;
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Runs the background half of proctoring: periodic face/screen snapshots,
// plus a small set of real browser-signal detectors (tab visibility,
// fullscreen, screen-share ended). It reports everything through the same
// /proctor/:sessionId/event endpoint the examiner dashboard's alert feed
// reads from.
//
// One piece is intentionally a stand-in: `checkPresenceHeuristic` below
// flags "no face" using frame brightness variance rather than a real
// face-detection model. That's enough to demonstrate the alert pipeline
// end-to-end in this prototype; swapping in a real model (e.g. a
// lightweight face-landmark model run client-side) is next milestone,
// not a design decision this build makes for you.
export default function ProctorRuntime({
  sessionId,
  faceStream,
  screenStream,
  onIntegrityChange,
  onScreenShareEnded,
  onFullscreenEntered,
  onFullscreenExited,
}) {
  const faceVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const hiddenSinceRef = useRef(null);

  useEffect(() => {
    if (faceVideoRef.current && faceStream) faceVideoRef.current.srcObject = faceStream;
  }, [faceStream]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) screenVideoRef.current.srcObject = screenStream;
  }, [screenStream]);

  async function reportEvent(eventType, severity, detail) {
    try {
      const { session } = await api.proctorEvent(sessionId, eventType, severity, detail);
      onIntegrityChange?.(session.integrity_status);
    } catch {
      // Connection dropped rather than a real rejection — queue the flag
      // so it still lands once reconnected, instead of silently losing
      // integrity signal for whatever window the student was offline.
      enqueue(sessionId, "event", [sessionId, eventType, severity, detail]);
    }
  }

  function checkPresenceHeuristic() {
    const canvas = grabFrame(faceVideoRef.current, 40);
    if (!canvas) return;
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0,
      sumSq = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += lum;
      sumSq += lum * lum;
    }
    const mean = sum / n;
    const variance = sumSq / n - mean * mean;
    if (variance < 12) {
      reportEvent(
        "no_face",
        "warn",
        `Low frame variance (${variance.toFixed(1)}) — camera may be covered or no face present`
      );
    }
  }

  // Pulled out of the interval callbacks below so the visibilitychange
  // handler can also call them directly, on demand, outside the regular
  // cadence — see that handler for why.
  function captureFaceSnapshot() {
    const canvas = grabFrame(faceVideoRef.current, 480);
    canvas?.toBlob(
      (blob) => blob && api.proctorSnapshot(sessionId, "face", blob).catch(() => {}),
      "image/jpeg",
      0.6
    );
  }

  function captureScreenSnapshot() {
    const canvas = grabFrame(screenVideoRef.current, 640);
    canvas?.toBlob(
      (blob) => blob && api.proctorSnapshot(sessionId, "screen", blob).catch(() => {}),
      "image/jpeg",
      0.6
    );
  }

  useEffect(() => {
    if (!faceStream) return;
    const id = setInterval(() => {
      captureFaceSnapshot();
      checkPresenceHeuristic();
    }, FACE_SNAPSHOT_MS);
    return () => clearInterval(id);
  }, [faceStream, sessionId]);

  useEffect(() => {
    if (!screenStream) return;
    const id = setInterval(captureScreenSnapshot, SCREEN_SNAPSHOT_MS);
    return () => clearInterval(id);
  }, [screenStream, sessionId]);

  useEffect(() => {
    // The periodic snapshots above run on a fixed timer (every 8s/15s),
    // so a quick Alt+Tab — switch out, glance at something, switch back
    // in under that window — can land entirely between two scheduled
    // snapshots and leave no actual screenshot of what was on screen,
    // even though the tab_switch flag below still logs that it happened.
    // Firing one extra snapshot right at each edge of the visibility
    // change (going away, and coming back) brackets even a very short
    // excursion with real image evidence, not just a text log line.
    function onVisibility() {
      if (document.hidden) {
        hiddenSinceRef.current = Date.now();
        captureScreenSnapshot();
        captureFaceSnapshot();
      } else if (hiddenSinceRef.current) {
        const awaySec = Math.round((Date.now() - hiddenSinceRef.current) / 1000);
        hiddenSinceRef.current = null;
        captureScreenSnapshot();
        captureFaceSnapshot();
        if (awaySec >= 1) {
          reportEvent("tab_switch", awaySec >= 10 ? "flag" : "warn", `Away from tab for ${awaySec}s`);
        }
      }
    }
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, [sessionId]);

  useEffect(() => {
    function onFullscreenChange() {
      if (document.fullscreenElement) {
        onFullscreenEntered?.();
      } else {
        reportEvent("fullscreen_exit", "flag", "Exited fullscreen during exam");
        onFullscreenExited?.();
      }
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deterrents, not a lockdown: a web page cannot actually block devtools
  // or force a native kiosk mode the way a dedicated proctoring client
  // can. This blocks the easy paths (right-click, copy/paste/cut
  // anywhere on the exam) and logs a best-effort devtools-open guess —
  // useful signal for a human reviewer, not a guarantee nothing happened.
  useEffect(() => {
    function block(e) {
      e.preventDefault();
      reportEvent(e.type, "warn", `Blocked ${e.type} during exam`);
    }
    document.addEventListener("contextmenu", block);
    document.addEventListener("copy", block);
    document.addEventListener("cut", block);
    document.addEventListener("paste", block);
    return () => {
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("copy", block);
      document.removeEventListener("cut", block);
      document.removeEventListener("paste", block);
    };
  }, [sessionId]);

  useEffect(() => {
    let wasOpen = false;
    const THRESHOLD = 160; // px gap between outer/inner window size — a common devtools heuristic
    const id = setInterval(() => {
      const isOpen =
        window.outerWidth - window.innerWidth > THRESHOLD ||
        window.outerHeight - window.innerHeight > THRESHOLD;
      if (isOpen && !wasOpen) {
        reportEvent("devtools_suspected", "flag", "Window size gap suggests devtools may be open");
      }
      wasOpen = isOpen;
    }, 4000);
    return () => clearInterval(id);
  }, [sessionId]);

  useEffect(() => {
    const track = screenStream?.getVideoTracks()[0];
    if (!track) return;
    const onEnded = () => {
      reportEvent("screen_share_stopped", "flag", "Screen sharing stopped mid-exam");
      // Screen sharing is mandatory throughout the exam (see ExamRoom's
      // blocking overlay) — logging the flag isn't enough on its own,
      // the exam needs to actually stop accepting answers until it's
      // restored, which ExamRoom owns since it holds the stream refs.
      onScreenShareEnded?.();
    };
    track.addEventListener("ended", onEnded);
    return () => track.removeEventListener("ended", onEnded);
  }, [screenStream, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live-escalation responder: answers an examiner's "watch" request by
  // opening a peer-to-peer WebRTC connection over the same face/screen
  // streams already being sampled for snapshots above. The signaling
  // socket (offer/answer/ICE relay only — no media touches the server)
  // is server/src/ws/signaling.js.
  useEffect(() => {
    if (!faceStream && !screenStream) return;
    const ws = openSignalingSocket();
    const peers = new Map(); // watchId -> RTCPeerConnection

    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ type: "register-student", sessionId }));
    });

    ws.addEventListener("message", async (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "watch-request") {
        const stream = msg.kind === "screen" ? screenStream : faceStream;
        if (!stream) return;
        const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        pc.onicecandidate = (e) => {
          if (e.candidate) {
            ws.send(JSON.stringify({ type: "ice", watchId: msg.watchId, candidate: e.candidate }));
          }
        };
        peers.set(msg.watchId, pc);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: "offer", watchId: msg.watchId, sdp: pc.localDescription }));
        } catch {
          pc.close();
          peers.delete(msg.watchId);
        }
      }

      if (msg.type === "answer") {
        const pc = peers.get(msg.watchId);
        if (pc) {
          try {
            await pc.setRemoteDescription(msg.sdp);
          } catch {
            // ignore — a stale/duplicate answer after the watch already ended
          }
        }
      }

      if (msg.type === "ice" && msg.candidate) {
        const pc = peers.get(msg.watchId);
        if (pc) {
          try {
            await pc.addIceCandidate(msg.candidate);
          } catch {
            // benign — a candidate can arrive after the connection already closed
          }
        }
      }

      if (msg.type === "stop-watch") {
        const pc = peers.get(msg.watchId);
        if (pc) {
          pc.close();
          peers.delete(msg.watchId);
        }
      }
    });

    return () => {
      peers.forEach((pc) => pc.close());
      peers.clear();
      ws.close();
    };
  }, [sessionId, faceStream, screenStream]);

  return (
    <div className="proctor-hidden-video">
      <video ref={faceVideoRef} autoPlay playsInline muted />
      <video ref={screenVideoRef} autoPlay playsInline muted />
    </div>
  );
}
