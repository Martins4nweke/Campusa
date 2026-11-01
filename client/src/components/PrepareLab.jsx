import { Component, lazy, Suspense, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { Room } from "livekit-client";
import { RoomContext } from "@livekit/components-react";
import { STUDY_ID } from "./MedVRDocument.jsx";

// (Also used by students in their portal.) The 3D lab on its own for lecturers preparing a lecture inside Varsitor (2026-11-01): the lecture lab with a Room that
// never connects, so nothing is sent anywhere. Notes sit beside it and stay in this browser. The bottom 76 px strip,
// which the lab keeps free for a lecture's call bar, holds the way back.
const MedVRLab = lazy(() => import("./MedVRLab.jsx"));

class LabBoundary extends Component {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    if (this.state.failed)
      return (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", textAlign: "center", padding: 24 }}>
          <div>
            <p>The 3D lab stopped. Your notes are safe on this device.</p>
            <button type="button" className="btn primary" onClick={() => this.props.onReset()}>Open it again</button>
          </div>
        </div>
      );
    return this.props.children;
  }
}

export default function PrepareLab({ title = "Prepare a lecture", back = "/staff/classroom", backLabel = "Back to Classroom" }) {
  const room = useMemo(() => new Room(), []);
  const [labKey, setLabKey] = useState(0);
  const [side, setSide] = useState(false);
  const [split, setSplit] = useState(50);
  const [docState, setDocState] = useState(null);
  return (
    <RoomContext.Provider value={room}>
      <div style={{ position: "fixed", inset: 0, background: "#0b1416" }}>
        <LabBoundary key={labKey} onReset={() => setLabKey((k) => k + 1)}>
          <Suspense fallback={<div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#cbd5d4" }}>Opening the 3D lab...</div>}>
            <MedVRLab
              key={labKey}
              role="lecturer"
              identity="study"
              lectureId={STUDY_ID}
              onClose={() => setLabKey((k) => k + 1)}
              side={side}
              onSideChange={setSide}
              split={split}
              onSplitChange={setSplit}
              boardOn={false}
              docState={docState}
              onDoc={setDocState}
            />
          </Suspense>
        </LabBoundary>
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 76, display: "flex", alignItems: "center", gap: 12, padding: "0 14px", background: "rgba(10,22,24,0.96)", color: "#e7efee", zIndex: 60 }}>
          <strong style={{ fontFamily: "var(--serif)" }}>{title}</strong>
          <span style={{ fontSize: 13, opacity: 0.8 }}>Your notes stay on this device. Nothing is shared with anyone.</span>
          <span style={{ flex: 1 }} />
          <Link className="btn" to={back} style={{ textDecoration: "none" }}>{backLabel}</Link>
        </div>
      </div>
    </RoomContext.Provider>
  );
}