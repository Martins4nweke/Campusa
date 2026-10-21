import { useState } from "react";
import { getToken, getStoredStaff, setSession } from "../lib/staffApi.js";
import PasswordInput from "./PasswordInput.jsx";

const BASE = import.meta.env.VITE_API_URL || "/api";

// Card on the Security page (2026-10-21): change your own password. Every other device is signed out, so anyone
// who knew the old password loses access at once; this device stays signed in.
export default function ChangePassword() {
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState(null);
  const [err, setErr] = useState(null);

  async function save(e) {
    e.preventDefault();
    setMsg(null);
    setErr(null);
    if (next !== again) return setErr("The two new passwords are not the same.");
    setBusy(true);
    try {
      const res = await fetch(`${BASE}/staff/security/change-password`, {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
        body: JSON.stringify({ currentPassword: current, newPassword: next }),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
      setSession(data.token, getStoredStaff());
      setCurrent("");
      setNext("");
      setAgain("");
      setMsg("Password changed. Every other device signed in to your account has been signed out; this one stays signed in.");
    } catch (e2) {
      setErr(e2.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card builder-card">
      <h2 style={{ fontSize: 18 }}>Change password</h2>
      <p className="dash-sub">At least 10 characters, not a common password, and not your email or name.</p>
      {err && <div className="error-box">{err}</div>}
      {msg && <div className="dash-sub" style={{ color: "var(--ok, #167a3e)" }}>{msg}</div>}
      <form onSubmit={save} className="new-exam-form" style={{ maxWidth: 420 }}>
        <PasswordInput placeholder="Current password" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" required />
        <PasswordInput placeholder="New password" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" required />
        <PasswordInput placeholder="New password again" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" required />
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Change password"}</button>
      </form>
    </div>
  );
}
