import { useEffect, useRef, useState } from "react";
import { subscriptionApi } from "../lib/subscriptionApi.js";

// Stage 81: one Ossevia account, at most 2 devices, used on one device at a time (see server lib/osseviaDevices.js).

const when = (d) => {
  if (!d) return "";
  const t = new Date(d);
  const days = Math.floor((Date.now() - t.getTime()) / 86_400_000);
  return days <= 0 ? "used today" : days === 1 ? "used yesterday" : `used ${days} days ago`;
};
const dateText = (d) => new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "long" });

// Shown instead of the lab when the account already has 2 devices and this is a third.
export function DeviceLimitCard({ mode, gate, onChanged, back }) {
  const [busy, setBusy] = useState(null);
  const [msg, setMsg] = useState("");
  const [removeFrom, setRemoveFrom] = useState(gate.removeFrom || null);
  async function remove(key) {
    setBusy(key);
    setMsg("");
    try {
      await subscriptionApi.removeDevice(mode, key);
      onChanged();
    } catch (e) {
      setMsg(e.message || "That did not work. Please try again.");
      setBusy(null);
    }
  }
  return (
    <div style={{ minHeight: "100%", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="card" role="alert" style={{ maxWidth: 480, padding: 22 }}>
        <h2 style={{ marginTop: 0 }}>This account is already used on {gate.max || 2} devices.</h2>
        <p className="dash-sub" style={{ marginTop: 0 }}>
          One Ossevia account can be used on {gate.max || 2} devices, one at a time. To use it on this device, remove one of these.
        </p>
        <ul style={{ listStyle: "none", padding: 0, margin: "12px 0" }}>
          {(gate.devices || []).map((d) => (
            <li key={d.key} style={{ display: "flex", alignItems: "center", gap: 10, padding: "8px 0", borderTop: "1px solid var(--border)" }}>
              <span style={{ flex: 1 }}>
                <strong>{d.label}</strong> <span style={{ opacity: 0.7, fontSize: 13 }}>({when(d.lastSeen)})</span>
              </span>
              {!removeFrom && (
                <button type="button" className="btn" disabled={!!busy} onClick={() => remove(d.key)}>
                  {busy === d.key ? "Removing..." : "Remove"}
                </button>
              )}
            </li>
          ))}
        </ul>
        {removeFrom ? (
          <p className="dash-sub">
            You removed a device recently. You can remove another on {dateText(removeFrom)}. If a phone was lost or stolen, ask the platform team to clear your devices.
          </p>
        ) : (
          <p className="dash-sub" style={{ fontSize: 13 }}>You can remove a device once every 7 days.</p>
        )}
        {msg && <p style={{ color: "var(--flag)", fontSize: 13 }}>{msg}</p>}
        {back}
      </div>
    </div>
  );
}

// Around an open lab: every 30 s, is this still the device in use? If the account was opened on the other device,
// the lab is covered with a notice and "Use it here". Offline or a fault: carry on.
export function OneAtATime({ mode, children, compact, onClose }) {
  const [elsewhere, setElsewhere] = useState(null); // { other } | { removed: true }
  const [taking, setTaking] = useState(false);
  const live = useRef(true);
  useEffect(() => {
    live.current = true;
    async function check() {
      try {
        const r = await subscriptionApi.osseviaHere(mode);
        if (!live.current) return;
        setElsewhere(r.here ? null : r.removed ? { removed: true } : { other: r.other });
      } catch {
        /* offline or a hiccup: keep going */
      }
    }
    const t = setInterval(check, 30_000);
    const onShow = () => document.visibilityState === "visible" && check();
    document.addEventListener("visibilitychange", onShow);
    return () => {
      live.current = false;
      clearInterval(t);
      document.removeEventListener("visibilitychange", onShow);
    };
  }, [mode]);
  async function useHere() {
    setTaking(true);
    try {
      const r = await subscriptionApi.osseviaHere(mode, true);
      if (r.here) setElsewhere(null);
      else if (r.removed) setElsewhere({ removed: true });
    } catch {
      /* try again */
    }
    setTaking(false);
  }
  if (compact && elsewhere)
    // in a live lecture only the lab gives way; the lecture (video, audio, chat) carries on
    return (
      <div role="alert" style={{ position: "absolute", top: 8, right: 8, zIndex: 15, maxWidth: 340, background: "var(--surface)", color: "var(--ink)", border: "1px solid var(--border)", borderRadius: 10, boxShadow: "var(--shadow)", padding: "10px 14px", fontSize: 13 }}>
        <strong>{elsewhere.removed ? "This device was removed from your Ossevia account." : `Ossevia is now open on your other device (${elsewhere.other}).`}</strong>
        <p style={{ margin: "6px 0 10px" }}>One account can be used on one device at a time. The lecture continues.</p>
        {!elsewhere.removed && (
          <button type="button" className="btn primary" disabled={taking} onClick={useHere} style={{ marginRight: 8 }}>
            {taking ? "One moment..." : "Use it here"}
          </button>
        )}
        {onClose && <button type="button" className="btn" onClick={onClose}>Close</button>}
      </div>
    );
  return (
    <>
      {children}
      {elsewhere && (
        <div role="alert" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(11,20,22,0.94)", color: "#fff", display: "flex", alignItems: "center", justifyContent: "center", padding: 20, textAlign: "center" }}>
          <div style={{ maxWidth: 440 }}>
            {elsewhere.removed ? (
              <>
                <h2 style={{ marginTop: 0 }}>This device was removed from your Ossevia account.</h2>
                <p>Open the 3D lab again to add it back (an account can have 2 devices).</p>
                <button type="button" className="btn primary" onClick={() => window.location.reload()}>Open again</button>
              </>
            ) : (
              <>
                <h2 style={{ marginTop: 0 }}>Ossevia is now open on your other device ({elsewhere.other}).</h2>
                <p>One account can be used on one device at a time. Your notes on this device are safe.</p>
                <button type="button" className="btn primary" disabled={taking} onClick={useHere}>
                  {taking ? "One moment..." : "Use it here"}
                </button>
              </>
            )}
          </div>
        </div>
      )}
    </>
  );
}
