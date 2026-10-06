import { useState } from "react";
import { getToken, getStoredStaff, setSession } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

// Card on the Security page: ends every other sign-in of this account.
export default function SignOutEverywhere() {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  async function go() {
    setBusy(true); setMsg(null); setErr(null);
    try {
      const res = await fetch(`${BASE}/staff/sign-out-everywhere`, { method: "POST", headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` }, body: "{}" });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
      setSession(data.token, getStoredStaff());
      setMsg("Done. Every other phone and computer signed in to your account has been signed out. This device stays signed in.");
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }

  return (
    <div className="card builder-card">
      <h2 style={{ fontSize: 18 }}>Sign out everywhere</h2>
      <p className="dash-sub">
        Lost a phone, used a shared computer, or got a "new sign-in" email that wasn't you? This signs your account out on every other device. You stay signed in here.
      </p>
      {err && <div className="error-box">{err}</div>}
      {msg && <div className="dash-sub" style={{ color: "var(--ok, #167a3e)" }}>{msg}</div>}
      <button className="btn" onClick={go} disabled={busy}>{busy ? "Working…" : "Sign out all other devices"}</button>
    </div>
  );
}
