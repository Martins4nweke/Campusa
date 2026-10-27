import { importOrStale } from "../lib/staleBuild.js";
import { Component, Suspense, lazy, useCallback, useEffect, useState } from "react";
import { RoomEvent } from "livekit-client";
import { useRoomContext } from "@livekit/components-react";
import { PROTOCOL, decode, encode } from "../medvr/core/sync";
import { MEDVR_TOPIC, fromLecturerOnly, publishSafe } from "../medvr/core/transports/livekit";

// Light wrappers for the MedVR 3D lab in live lectures. The lab itself (Three.js and the 3D
// content) is loaded only when it is opened, so lectures that never use it download nothing extra.

const MedVRLab = lazy(() => importOrStale(() => import("./MedVRLab.jsx")));

// If the 3D lab ever fails, show a short message in its place; the lecture (video, audio, chat) keeps running.
class LabBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = { failed: false };
  }
  static getDerivedStateFromError() {
    return { failed: true };
  }
  componentDidCatch(err) {
    console.error("[medvr] 3D lab stopped:", err);
  }
  render() {
    if (!this.state.failed) return this.props.children;
    return (
      <div style={{ ...loadingBox, display: "flex", gap: 10, alignItems: "center" }} role="alert">
        The 3D lab stopped working. The lecture continues.
        {this.props.onClose && (
          <button type="button" className="btn" onClick={this.props.onClose}>Close</button>
        )}
      </div>
    );
  }
}

const loadingBox = {
  position: "absolute",
  top: 8,
  right: 8,
  zIndex: 15,
  background: "var(--surface)",
  color: "var(--ink)",
  border: "1px solid var(--border)",
  borderRadius: 10,
  boxShadow: "var(--shadow)",
  padding: "10px 14px",
  fontSize: 13,
};

// Lecturer: shown while `on`; closing it closes every student's panel too.
export function LecturerMedVR({ on, onClose, lectureId, side, onSideChange, split, onSplitChange, boardOn, docState, onDoc }) {
  const room = useRoomContext();
  if (!on) return null;
  return (
    <LabBoundary onClose={onClose}>
      <Suspense fallback={<div style={loadingBox}>Opening the 3D lab...</div>}>
        <MedVRLab
          role="lecturer"
          identity={room.localParticipant.identity}
          lectureId={lectureId}
          onClose={onClose}
          side={side}
          onSideChange={onSideChange}
          split={split}
          onSplitChange={onSplitChange}
          boardOn={boardOn}
          docState={docState}
          onDoc={onDoc}
        />
      </Suspense>
    </LabBoundary>
  );
}

// Student: opens by itself when the lecturer opens the 3D lab; can be minimised and reopened.
export function StudentMedVR({ attendanceId, docState }) {
  const room = useRoomContext();
  const [view, setView] = useState("closed"); // closed | open | min

  useEffect(() => {
    const onData = (payload, participant, _kind, topic) => {
      if (topic !== MEDVR_TOPIC || !fromLecturerOnly(participant)) return;
      const m = decode(payload);
      if (!m) return;
      if (m.t === "close") setView("closed");
      else if (m.t === "state") setView((v) => (v === "closed" ? "open" : v));
    };
    room.on(RoomEvent.DataReceived, onData);
    // Ask for the current view as soon as connected (the lab may already be open when the student joins).
    const hello = () => publishSafe(room, encode({ p: PROTOCOL, t: "hello", from: room.localParticipant.identity || "student" }), MEDVR_TOPIC);
    hello();
    room.on(RoomEvent.Connected, hello);
    room.on(RoomEvent.Reconnected, hello);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
      room.off(RoomEvent.Connected, hello);
      room.off(RoomEvent.Reconnected, hello);
    };
  }, [room]);

  const onHide = useCallback((closedByLecturer) => setView(closedByLecturer ? "closed" : "min"), []);

  if (view === "closed") return null;
  if (view === "min") {
    return (
      <button type="button" className="btn primary" style={{ ...loadingBox, cursor: "pointer" }} onClick={() => setView("open")}>
        3D lab is open · Show
      </button>
    );
  }
  return (
    <LabBoundary onClose={() => setView("min")}>
      <Suspense fallback={<div style={loadingBox}>Opening the 3D lab...</div>}>
        <MedVRLab role="student" identity={room.localParticipant.identity} onHide={onHide} attendanceId={attendanceId} docState={docState} />
      </Suspense>
    </LabBoundary>
  );
}
