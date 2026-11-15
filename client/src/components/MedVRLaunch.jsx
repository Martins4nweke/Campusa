import { importOrStale } from "../lib/staleBuild.js";
import { Component, Suspense, lazy, useCallback, useEffect, useState } from "react";
import { RoomEvent } from "livekit-client";
import { useRoomContext } from "@livekit/components-react";
import { PROTOCOL, decode, encode } from "../medvr/core/sync";
import { MEDVR_TOPIC, fromLecturerOnly, publishSafe } from "../medvr/core/transports/livekit";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { DeviceLimitCard, OneAtATime } from "./OsseviaDevices.jsx";
import { isOfflineError, offlineGate } from "../lib/offlinePass.js";
import StaffPilotGate from "./StaffPilotGate.jsx";

// Light wrappers for the Ossevia 3D lab in live lectures. The lab itself (Three.js and the 3D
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
// Asks the server whether this lecturer may open the lab (a plan, or the one-time free trial). A fault or a
// slow answer never blocks the lecture: anything unexpected counts as "allowed".
function useMedvrGate(on, mode = "staff", again = 0) {
  const [state, setState] = useState(null);
  useEffect(() => {
    if (!on) {
      setState(null);
      return undefined;
    }
    let dead = false;
    subscriptionApi
      .medvrAccess(mode, true) // stage 81: this device opens the lab (2 devices per account, one at a time)
      .then((r) => !dead && setState(r))
      .catch((e) => !dead && setState(isOfflineError(e) ? offlineGate(mode) : { allowed: true })); // stage 84: no internet: the 7-day offline pass decides
    return () => {
      dead = true;
    };
  }, [on, mode, again]);
  return state;
}

export function LecturerMedVR({ on, onClose, lectureId, side, onSideChange, split, onSplitChange, boardOn, docState, onDoc, gateMode = "staff" }) {
  const room = useRoomContext();
  const [again, setAgain] = useState(0);
  const gate = useMedvrGate(on, gateMode, again);
  if (!on) return null;
  if (!gate) return <div style={loadingBox}>Checking your Ossevia plan...</div>;
  if (!gate.allowed && gate.reason === "device_limit") {
    return (
      <div style={{ ...loadingBox, maxWidth: 520, padding: 0, maxHeight: "80%", overflow: "auto" }}>
        <DeviceLimitCard mode={gateMode} gate={gate} onChanged={() => setAgain((n) => n + 1)} back={<button type="button" className="btn" onClick={onClose}>Close (the lecture continues)</button>} />
      </div>
    );
  }
  if (!gate.allowed && gate.reason === "connect_needed") {
    return (
      <div style={{ ...loadingBox, maxWidth: 340 }} role="alert">
        <strong>Connect to the internet to use Ossevia.</strong>
        <p style={{ margin: "6px 0 10px" }}>Offline use lasts 7 days at a time and needs one connection so your plan can be checked. The lecture continues without the 3D lab.</p>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    );
  }
  if (!gate.allowed && gate.reason === "closed_staff") {
    return (
      <div style={{ ...loadingBox, maxWidth: 340 }} role="alert">
        <strong>The 3D lab isn't open to staff yet.</strong>
        <p style={{ margin: "6px 0 10px" }}>It has been switched off for your institution for now. The lecture continues without it.</p>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    );
  }
  if (!gate.allowed) {
    return (
      <div style={{ ...loadingBox, maxWidth: 340 }} role="alert">
        <strong>{gate.reason === "trial_ended" ? "Your free Ossevia trial has ended." : "Ossevia needs a plan."}</strong>
        <p style={{ margin: "6px 0 10px" }}>Subscribe to keep using the 3D lab in your lectures. The lecture continues without it.</p>
        <a className="btn primary" href={gateMode === "study" ? "/subscription" : "/staff/subscription"} target="_blank" rel="noreferrer" style={{ marginRight: 8, textDecoration: "none" }}>Open Subscription</a>
        <button type="button" className="btn" onClick={onClose}>Close</button>
      </div>
    );
  }
  const pilotGate = gateMode === "staff" && gate.via === "pilot"; // let in by the Ossevia pilot: consent first, no camera
  return (
    <OneAtATime mode={gateMode} compact onClose={onClose}>
    <MaybeStaffPilot on={pilotGate} onClose={onClose}>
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
    </MaybeStaffPilot>
    </OneAtATime>
  );
}

function MaybeStaffPilot({ on, onClose, children }) {
  return on ? <StaffPilotGate compact onClose={onClose}>{children}</StaffPilotGate> : children;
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
