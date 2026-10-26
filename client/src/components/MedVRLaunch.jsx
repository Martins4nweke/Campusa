import { Suspense, lazy, useCallback, useEffect, useState } from "react";
import { RoomEvent } from "livekit-client";
import { useRoomContext } from "@livekit/components-react";
import { decode } from "../medvr/core/sync";
import { MEDVR_TOPIC, fromLecturerOnly } from "../medvr/core/transports/livekit";

// Light wrappers for the MedVR 3D lab in live lectures. The lab itself (Three.js and the 3D
// content) is loaded only when it is opened, so lectures that never use it download nothing extra.

const MedVRLab = lazy(() => import("./MedVRLab.jsx"));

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
export function LecturerMedVR({ on, onClose, lectureId }) {
  const room = useRoomContext();
  if (!on) return null;
  return (
    <Suspense fallback={<div style={loadingBox}>Opening the 3D lab...</div>}>
      <MedVRLab role="lecturer" identity={room.localParticipant.identity} lectureId={lectureId} onClose={onClose} />
    </Suspense>
  );
}

// Student: opens by itself when the lecturer opens the 3D lab; can be minimised and reopened.
export function StudentMedVR() {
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
    return () => {
      room.off(RoomEvent.DataReceived, onData);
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
    <Suspense fallback={<div style={loadingBox}>Opening the 3D lab...</div>}>
      <MedVRLab role="student" identity={room.localParticipant.identity} onHide={onHide} />
    </Suspense>
  );
}
