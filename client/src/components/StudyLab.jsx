import { Component, lazy, Suspense, useEffect, useMemo, useState } from "react";
import { Room } from "livekit-client";
import { RoomContext } from "@livekit/components-react";
import { STUDY_ID } from "./MedVRDocument.jsx";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import StudyMenu from "./StudyMenu.jsx";
import { DeviceLimitCard, OneAtATime } from "./OsseviaDevices.jsx";
import { isOfflineError, limitToPlan } from "../lib/offlinePass.js";
import { passWords, useMissingModelNotice, useOnline } from "./OfflinePanel.jsx";
import { reloadToNewest } from "../lib/appVersion";

// The 3D lab on its own, for Ossevia Study: the lecture lab with a Room that never connects, so nothing is sent
// anywhere and nobody else is needed. Notes sit beside it (kept in this browser). The bottom 76 px strip, which
// the lab already keeps free for the lecture's call bar, holds the plan status instead.
const MedVRLab = lazy(() => import("./MedVRLab.jsx"));

// Stage 98b: a page left open from before an update asks for the old lab file, which the server no longer has. The
// lab then cannot load at all, and React keeps the failed load, so "Open it again" failed the same way every time.
// A failed load of a part of the app is recognised and the newest version loaded instead (at most once every two
// minutes, so a real outage does not loop); any other error is written to the console so it can be sent to us.
const LOAD_FAILED = /dynamically imported module|Importing a module script failed|error loading dynamically imported|Failed to fetch|ChunkLoadError|Loading chunk/i;
const loadFailed = (e) => LOAD_FAILED.test(String(e?.message || e || ""));
const CHECK_EVERY_MS = 15 * 60 * 1000; // plan check; an expired plan lets the person finish the page they are on

class LabBoundary extends Component {
  state = { failed: false, loadError: false };
  static getDerivedStateFromError(e) {
    return { failed: true, loadError: loadFailed(e) };
  }
  componentDidCatch(e) {
    console.error("[ossevia] 3D lab stopped:", e); // stage 98b
    if (loadFailed(e)) reloadToNewest("ossevia_lab_reload");
  }
  render() {
    if (this.state.failed)
      return (
        <div style={{ position: "absolute", inset: 0, display: "flex", alignItems: "center", justifyContent: "center", color: "#fff", textAlign: "center", padding: 24 }}>
          <div>
            <p>The 3D lab stopped. Your notes are safe on this device.</p>
            {this.state.loadError && <p>Ossevia was updated. Loading the newest version…</p>}
            {/* stage 98b: after a failed load only a full reload helps (React keeps the failed load) */}
            <button
              type="button"
              className="btn primary"
              onClick={() => {
                if (!this.state.loadError) return this.props.onReset();
                try {
                  sessionStorage.removeItem("ossevia_lab_reload");
                } catch {
                  /* reload anyway */
                }
                reloadToNewest("ossevia_lab_reload");
              }}
            >
              Open it again
            </button>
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
  const online = useOnline(); // stage 84
  const [noModels, closeNoModels] = useMissingModelNotice();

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
        if (a.allowed !== false) limitToPlan("study", running?.daysLeft); // stage 84: offline use never outlasts the plan
        const trial = running?.source === "trial";
        setPlan({
          ended: a.allowed === false,
          text: running ? `${trial ? "Free trial" : "Your plan"}: ${running.daysLeft} day${running.daysLeft === 1 ? "" : "s"} left` : a.allowed === false ? "Your plan has ended" : "",
        });
      } catch (e) {
        // offline or a hiccup: keep studying, check again later. Stage 84: offline, the strip says how long offline use lasts.
        if (isOfflineError(e) && !dead) {
          const w = passWords("study");
          setPlan({ ended: false, text: w.tone === "none" ? "" : w.short, offlineTone: w.tone });
        }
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
        {noModels && (
          <div role="alert" style={{ position: "absolute", top: 10, left: "50%", transform: "translateX(-50%)", zIndex: 40, maxWidth: 440, background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--border)", borderRadius: 10, boxShadow: "var(--shadow)", padding: "12px 16px", fontSize: 14 }}>
            <strong>This part of the 3D lab is not saved on this device.</strong>
            <p style={{ margin: "6px 0 10px" }}>You are offline, and this lesson's models were not downloaded. Connect to the internet to use it, or download its region on the Use without internet page next time you are connected.</p>
            <a className="btn" href="/study/offline" style={{ textDecoration: "none", marginRight: 8 }}>Use without internet</a>
            <button type="button" className="btn" onClick={closeNoModels}>Close</button>
          </div>
        )}
        <div style={{ position: "absolute", left: 0, right: 0, bottom: 0, height: 76, display: "flex", alignItems: "center", gap: 10, padding: "0 14px", background: "rgba(10,22,24,0.96)", color: "#e7efee", flexWrap: "wrap", zIndex: 60 }}>
          <strong style={{ fontFamily: "var(--serif)" }}>Ossevia</strong>
          {!online && <span style={{ fontSize: 12, background: "rgba(255,255,255,0.14)", borderRadius: 999, padding: "2px 10px" }}>Offline</span>}
          {plan?.text && <span style={{ fontSize: 13, opacity: 0.85, color: plan.offlineTone === "bad" || plan.offlineTone === "warn" ? "#fbbf24" : undefined }}>{plan.text}</span>}
          {plan?.ended && (
            <a className="btn primary" href="/subscription" style={{ textDecoration: "none" }}>Subscribe to continue</a>
          )}
          <a className="btn" href="/study" style={{ textDecoration: "none" }}>Dashboard</a>
          <a className="btn" href="/study/offline" style={{ textDecoration: "none" }}>Use without internet</a>
          <span style={{ flex: 1 }} />
          <StudyMenu onSignOut={onSignOut} />
        </div>
      </div>
      </OneAtATime>
    </RoomContext.Provider>
  );
}
