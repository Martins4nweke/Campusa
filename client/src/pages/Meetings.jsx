import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, getToken } from "../lib/staffApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import "./StaffDashboard.css";
import "./Meetings.css";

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

      <div className="mtg">
        <section className="mtg-hero">
          <span className="mtg-eyebrow">Staff meetings</span>
          <h1>Meet by voice, with as many colleagues as you need.</h1>
          <p>Audio meetings for a department, a faculty or the whole school. Share one link; nobody needs a licence.</p>
          <div className="mtg-chips"><span>Audio only</span><span>Joins muted</span><span>Raise hand</span><span>Up to 3 hours</span></div>
        </section>

        {error && <div className="error-box">{error}</div>}

        <form className="mtg-card" onSubmit={start}>
          <h2>Start a meeting</h2>
          <p className="mtg-sub">You get a link to send. Colleagues can also join from the list below.</p>
          <input className="mtg-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Meeting title, for example Faculty board" maxLength={120} aria-label="Meeting title" />
          <div className="mtg-opts">
            <label className={"mtg-opt" + (guests ? " on" : "")}>
              <input type="checkbox" checked={guests} onChange={(e) => setGuests(e.target.checked)} />
              <div>
                <strong>Allow guests with the link</strong>
                <span>People who are not on Varsitor yet can join by typing a name and e-mail. No e-mail is sent to them.</span>
              </div>
            </label>
            <label className={"mtg-opt" + (instOnly ? " on" : "")}>
              <input type="checkbox" checked={instOnly} onChange={(e) => setInstOnly(e.target.checked)} />
              <div>
                <strong>My institution only</strong>
                <span>Staff signed in from other institutions are refused.</span>
              </div>
            </label>
            <label className={"mtg-opt" + (approval ? " on" : "")}>
              <input type="checkbox" checked={approval} onChange={(e) => setApproval(e.target.checked)} />
              <div>
                <strong>I will admit people one by one</strong>
                <span>Guests{instOnly ? "" : " and staff from other institutions"} wait until you let them in. Leave this off to keep the meeting open.</span>
              </div>
            </label>
          </div>
          <button className="btn primary mtg-go" disabled={busy || !allowed}>{busy ? "Starting..." : "Start meeting"}</button>
          {!allowed && <p className="mtg-sub" style={{ marginTop: 10 }}>Staff meetings are part of the Suite. Ask your institution to include it, or open Subscription.</p>}
        </form>

        <section className="mtg-card">
          <h2>Open now in your institution</h2>
          {!list && <p className="mtg-empty">Loading...</p>}
          {list && list.length === 0 && <p className="mtg-empty">No meeting is open right now.</p>}
          <div className="mtg-list">
            {list && list.map((m) => (
              <div key={m.code} className="mtg-item">
                <span className="mtg-avatar" aria-hidden="true">{(m.host || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                <div className="grow">
                  <strong><span className="mtg-live" aria-hidden="true" />{m.title}</strong>
                  <span className="mtg-sub">Started by {m.host}{m.mine ? " (you)" : ""} at {new Date(m.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}</span>
                </div>
                <button className="btn" onClick={() => copy(m.code)}>{copied === m.code ? "Link copied" : "Copy link"}</button>
                <button className="btn primary" onClick={() => navigate(`/meet/${m.code}`)}>Join</button>
              </div>
            ))}
          </div>
        </section>
      </div>
    </div>
  );
}
