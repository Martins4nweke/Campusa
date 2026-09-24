import { useEffect, useRef, useState } from "react";
import { openSignalingSocket, getIceServers } from "../lib/rtc.js";
import { getToken } from "../lib/examinerApi.js";

// One escalated live view (face or screen) for one student session.
// Opens its own signaling socket + RTCPeerConnection on mount, tears
// both down on unmount — so closing this component is what actually
// ends the live watch, not a separate "stop" call the caller has to
// remember.
export default function LiveView({ sessionId, kind, onError }) {
  const videoRef = useRef(null);
  const [status, setStatus] = useState("connecting"); // connecting | live | failed | ended

  useEffect(() => {
    let closed = false;
    const ws = openSignalingSocket();
    let pc = null;
    let watchId = null;

    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ type: "register-examiner", token: getToken() }));
    });

    ws.addEventListener("message", async (event) => {
      if (closed) return;
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "registered") {
        ws.send(JSON.stringify({ type: "watch", sessionId, kind }));
      }

      if (msg.type === "watch-error") {
        setStatus("failed");
        onError?.(msg.message);
      }

      if (msg.type === "offer") {
        watchId = msg.watchId;
        pc = new RTCPeerConnection({ iceServers: await getIceServers() });
        pc.ontrack = (e) => {
          if (videoRef.current) videoRef.current.srcObject = e.streams[0];
          setStatus("live");
        };
        pc.onicecandidate = (e) => {
          if (e.candidate) ws.send(JSON.stringify({ type: "ice", watchId, candidate: e.candidate }));
        };
        pc.onconnectionstatechange = () => {
          if (["failed", "disconnected", "closed"].includes(pc.connectionState)) {
            setStatus((s) => (s === "live" ? "ended" : s));
          }
        };
        try {
          await pc.setRemoteDescription(msg.sdp);
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          ws.send(JSON.stringify({ type: "answer", watchId, sdp: pc.localDescription }));
        } catch {
          setStatus("failed");
        }
      }

      if (msg.type === "ice" && msg.candidate && pc) {
        try {
          await pc.addIceCandidate(msg.candidate);
        } catch {
          // benign
        }
      }

      if (msg.type === "stop-watch") {
        setStatus("ended");
      }
    });

    ws.addEventListener("close", () => {
      if (!closed) setStatus((s) => (s === "live" ? "ended" : s));
    });

    return () => {
      closed = true;
      if (watchId) {
        try {
          ws.send(JSON.stringify({ type: "stop-watch", watchId }));
        } catch {
          // socket may already be closing
        }
      }
      pc?.close();
      ws.close();
    };
  }, [sessionId, kind]);

  return (
    <div className="live-view">
      <video ref={videoRef} autoPlay playsInline muted={kind === "screen"} />
      {status !== "live" && (
        <div className="live-view-status">
          {status === "connecting" && "Connecting…"}
          {status === "failed" && "Couldn't connect — the student may be offline."}
          {status === "ended" && "Stream ended."}
        </div>
      )}
    </div>
  );
}
