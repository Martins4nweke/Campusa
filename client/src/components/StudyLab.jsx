import { Component, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Room } from "livekit-client";
import { RoomContext } from "@livekit/components-react";
import { STUDY_ID } from "./MedVRDocument.jsx";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import StudyMenu from "./StudyMenu.jsx";
import { DeviceLimitCard, OneAtATime } from "./OsseviaDevices.jsx";

// The 3D lab on its own, for Ossevia Study: the lecture lab with a Room that never connects, so nothing is sent
// anywhere and nobody else is needed. Notes sit beside it (kept in this browser). The bottom 76 px strip, which
// the lab already keeps free for the lecture's call bar, holds the plan status instead.
const MedVRLab = lazy(() => import("./MedVRLab.jsx"));
const CHECK_EVERY_MS = 15 * 60 * 1000; // plan check; an expired plan lets the person finish the page they are on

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

export default function StudyLab({ onSignOut }) {
  const room = useMemo(() => new Room(), []);
  const [labKey, setLabKey] = useState(0);
  const [side, setSide] = useState(false);
  const [split, setSplit] = useState(50);
  const [docState, setDocState] = useState(null);
  const [plan, setPlan] = useState(null); // { text, ended }
  const [devices, setDevices] = useState(null); // stage 81: the account's 2 devices, when this would be a third
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let dead = false;
    let first = true;
    async function check() {
      try {
        // stage 81: the first check opens the lab on this device (2 devices per account, one at a time)
        const [a, me] = await Promise.all([subscriptionApi.medvrAccess("study", first), subscriptionApi.me("study")]);
        first = false;
        if (dead) return;
        setDevices(a.reason === "device_limit" ? a : null);
        if (a.reason === "device_limit") return;
        const running = (me.entitlements || []).find((e) => e.running && e.daysLeft > 0);
        const trial = running?.source === "trial";
        setPlan({
          ended: a.allowed === false,
          text: running ? `${trial ? "Free trial" : "Your plan"}: ${running.daysLeft} day${running.daysLeft === 1 ? "" : "s"} left` : a.allowed === false ? "Your plan has ended" : "",
        });
      } catch {
        /* offline or a hiccup: keep studying, check again later */
      }
    }
    check();
    const t = setInterval(check, CHECK_EVERY_MS);
    return () => {
      dead = true;
      clearInterval(t);
    };
  }, [again]);

  if (devices)
    return (
      <div style={{ position: "fixed", inset: 0, overflow: "auto", background: "var(--bg, #f6f7f6)" }}>
        <DeviceLimitCard mode="study" gate={devices} onChanged={() => { setDevices(null); setAgain((n) => n + 1); }} back={<a className="btn" href="/study" style={{ textDecoration: "none" }}>Dashboard</a>} />
      </div>
    );

  return (
    <RoomContext.Provider value={room}>
      <OneAtATime mode="study">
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
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 76, display: "flex", alignItems: "center", gap: 10, padding: "0 14px", background: "rgba(10,22,24,0.96)", color: "#e7efee", flexWrap: "wrap", zIndex: 60 }}>
          <strong style={{ fontFamily: "var(--serif)" }}>Ossevia Study</strong>
          {plan?.text && <span style={{ fontSize: 13, opacity: 0.85 }}>{plan.text}</span>}
          {plan?.ended && (
            <a className="btn primary" href="/subscription" style={{ textDecoration: "none" }}>Subscribe to continue</a>
          )}
          <a className="btn" href="/study" style={{ textDecoration: "none" }}>Dashboard</a>
          <span style={{ flex: 1 }} />
          <StudyMenu onSignOut={onSignOut} />
        </div>
      </div>
      </OneAtATime>
    </RoomContext.Provider>
  );
}
