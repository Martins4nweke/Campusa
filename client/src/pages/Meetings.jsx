import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, getToken } from "../lib/staffApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import "./StaffDashboard.css";

// Staff audio meetings (2026-11-01): start a meeting, share its link, or join one that is open in your institution.
export default function Meetings() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [list, setList] = useState(null);
  const [allowed, setAllowed] = useState(true);
  const [title, setTitle] = useState("");
  const [guests, setGuests] = useState(true);
  const [instOnly, setInstOnly] = useState(false);
  const [approval, setApproval] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");

  useEffect(() => {
    if (!staff || !getToken()) navigate("/staff/login");
  }, [staff, navigate]);

  const load = useCallback(async () => {
    try {
      const r = await meetingsApi.list();
      setList(r.meetings);
      setAllowed(r.allowed);
    } catch (e) {
      setError(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  async function start(e) {
    e.preventDefault();
    setBusy(true);
    setError("");
    try {
      const m = await meetingsApi.start(title.trim() || "Staff meeting", { guests, instOnly, approval });
      navigate(`/meet/${m.code}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
    }
  }
  const link = (code) => `${window.location.origin}/meet/${code}`;
  async function copy(code) {
    try {
      await navigator.clipboard.writeText(link(code));
      setCopied(code);
      setTimeout(() => setCopied(""), 2000);
    } catch {
      setError(`Copy this link: ${link(code)}`);
    }
  }
  function signOut() {
    clearSession();
    navigate("/staff/login");
  }
  if (!staff) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          <span className="dash-exam-name mono">Meetings</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <div style={{ maxWidth: 760, margin: "0 auto", padding: "20px 16px 60px", display: "flex", flexDirection: "column", gap: 14 }}>
        {error && <div className="error-box">{error}</div>}

        <form className="card builder-card" onSubmit={start}>
          <h2 style={{ fontSize: 18 }}>Start a staff meeting</h2>
          <p className="dash-sub">Audio only, for a department, a faculty or the whole school. Everyone joins muted and can raise a hand. You get a link to send; colleagues can also join from the list below.</p>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Meeting title, for example Faculty board" maxLength={120} style={{ width: "100%", margin: "8px 0" }} />
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14 }}>
            <input type="checkbox" checked={guests} onChange={(e) => setGuests(e.target.checked)} />
            Let people who are not on Varsitor yet join with the link as guests (they type a name and e-mail; no e-mail is sent)
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginTop: 6 }}>
            <input type="checkbox" checked={instOnly} onChange={(e) => setInstOnly(e.target.checked)} />
            My institution only: staff signed in from other institutions are refused
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 14, marginTop: 6 }}>
            <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
            I will admit people one by one: guests{instOnly ? "" : " and staff from other institutions"} wait until I let them in. Leave this off to keep the meeting open.
          </label>
          <div style={{ marginTop: 10 }}>
            <button className="btn primary" disabled={busy || !allowed}>{busy ? "Starting..." : "Start meeting"}</button>
          </div>
          {!allowed && <p className="dash-sub" style={{ marginTop: 8 }}>Staff meetings are part of the Suite. Ask your institution to include it, or open Subscription.</p>}
        </form>

        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Open now in your institution</h2>
          {!list && <p className="dash-sub">Loading...</p>}
          {list && list.length === 0 && <p className="dash-sub">No meeting is open right now.</p>}
          {list && list.map((m) => (
            <div key={m.code} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", padding: "8px 0", borderTop: "1px solid #e3e6e3" }}>
              <div style={{ flex: "1 1 200px" }}>
                <strong>{m.title}</strong>
                <div className="dash-sub">Started by {m.host}{m.mine ? " (you)" : ""} at {new Date(m.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</div>
              </div>
              <button className="btn" onClick={() => copy(m.code)}>{copied === m.code ? "Link copied" : "Copy link"}</button>
              <button className="btn primary" onClick={() => navigate(`/meet/${m.code}`)}>Join</button>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
