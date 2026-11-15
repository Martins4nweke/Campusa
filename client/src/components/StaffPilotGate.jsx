import { useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";
// Ossevia pilot, lecturer side (2026-11-15): the same consent step as students, but no camera check.
// Shown only when the pilot is what lets this lecturer in (Ossevia closed to the institution's staff).
// compact: inside a live lecture (a box over the lecture, which carries on); otherwise a full page.
const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
const small = { fontSize: 13 };

export default function StaffPilotGate({ children, compact = false, onClose, backTo = "/staff/classroom" }) {
  const [info, setInfo] = useState(null);
  const [err, setErr] = useState("");
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [left, setLeft] = useState(false);
  const load = () => call("/staff/medvr-pilot").then(setInfo).catch(() => setInfo({ inPilot: false })); // a hiccup never blocks a lecturer
  useEffect(() => { load(); }, []);

  async function consent() {
    setBusy(true); setErr("");
    try { await call("/staff/medvr-pilot/consent", "POST", { agree: true }); await load(); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function leave() {
    if (!window.confirm("Leave the Ossevia pilot? Your pilot records are deleted and you won't be able to open the 3D lab until it opens for all staff.")) return;
    setBusy(true);
    try { await call("/staff/medvr-pilot/withdraw", "POST", {}); setLeft(true); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  const wrap = (body) => compact
    ? <div className="card" style={{ position: "absolute", zIndex: 30, top: 16, right: 16, maxWidth: 520, maxHeight: "85%", overflow: "auto", padding: 18, boxShadow: "var(--shadow)", ...small }}>{body}</div>
    : <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}><div className="card" style={{ maxWidth: 560, padding: 22, ...small }}>{body}</div></div>;
  const back = compact
    ? <button type="button" className="btn" onClick={onClose}>Close (the lecture continues)</button>
    : <a className="btn" href={backTo} style={{ textDecoration: "none" }}>Back to Classroom</a>;

  if (left) {
    return wrap(
      <>
        <h2 style={{ marginTop: 0, fontSize: 20 }}>You've left the pilot.</h2>
        <p className="dash-sub" style={small}>Your pilot records have been deleted. The 3D lab will be available when it opens for all staff.</p>
        {back}
      </>
    );
  }
  if (!info) return compact ? null : <div style={{ padding: 40 }}>Loading…</div>;
  if (!info.inPilot || info.consented) {
    if (!info.inPilot) return children;
    return (
      <>
        {children}
        {!compact && (
          <button type="button" className="login-link" onClick={leave} disabled={busy}
            style={{ position: "fixed", bottom: 8, left: 10, zIndex: 40, fontSize: 11, opacity: 0.75 }}>
            Ossevia pilot · Leave the pilot
          </button>
        )}
      </>
    );
  }
  return wrap(
    <>
      <h2 style={{ marginTop: 0, fontSize: 20 }}>Ossevia pilot: please read before you start</h2>
      <p className="dash-sub" style={small}>{info.institutionName} has invited you to try the 3D lab while it is closed to other staff.</p>
      <div style={{ whiteSpace: "pre-line", background: "var(--paper, #f3f4ef)", border: "1px solid var(--border)", borderRadius: 8, padding: 12, margin: "10px 0", lineHeight: 1.5 }}>
        {info.consentText}
      </div>
      {(info.contact || info.country) && (
        <p className="dash-sub" style={small}>
          {info.contact ? `Questions about your data: ${info.contact}.` : ""}{info.country ? ` (${info.country})` : ""}
        </p>
      )}
      <label style={{ display: "flex", gap: 8, alignItems: "flex-start", margin: "12px 0" }}>
        <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} style={{ marginTop: 3 }} />
        <span>I have read this and agree to take part in the pilot.</span>
      </label>
      {err && <p className="error-box">{err}</p>}
      <button className="btn primary" type="button" disabled={!agree || busy} onClick={consent}>{busy ? "Saving…" : "Agree and open the 3D lab"}</button>{" "}
      {back}
      <button className="login-link" type="button" style={{ display: "block", marginTop: 12, fontSize: 12 }} onClick={leave}>I don't want to take part (leave the pilot)</button>
    </>
  );
}
