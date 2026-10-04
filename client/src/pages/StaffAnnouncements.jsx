import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import AnnouncementCard from "../components/AnnouncementCard.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { staffAnnApi } from "../lib/studentMessagesApi.js";
import "./StaffDashboard.css";
import "../components/Announcements.css";

// Staff announcements (2026-10-04): read announcements addressed to staff,
// send new ones to whatever this person's roles allow (course,
// department, faculty, whole university), and see what they've sent.
// The server decides the options (routes/announcements.js); this page
// only offers what it returns.

const AUDIENCE_LABELS = { students: "All students", staff: "All staff", both: "Students and staff" };

function reachText(reach, audience) {
  if (!reach) return "Counting…";
  const parts = [];
  if (audience !== "staff") parts.push(`${reach.students.toLocaleString()} student${reach.students === 1 ? "" : "s"}`);
  if (audience !== "students") parts.push(`${reach.staff.toLocaleString()} staff`);
  return parts.join(" and ");
}

export default function StaffAnnouncements() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [tab, setTab] = useState("received");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [received, setReceived] = useState(null);
  const [lastReadAt, setLastReadAt] = useState(null);
  const [sent, setSent] = useState(null);
  const [options, setOptions] = useState(null);

  const [target, setTarget] = useState("");
  const [audience, setAudience] = useState("students");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [reach, setReach] = useState(null);
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!staff) navigate("/staff/login");
  }, [staff, navigate]);

  useEffect(() => {
    staffAnnApi
      .options()
      .then(({ options: list }) => {
        setOptions(list);
        if (list[0]) {
          setTarget(list[0].key);
          setAudience(list[0].audiences[0]);
        }
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (tab !== "received") return;
    staffAnnApi
      .received()
      .then(({ announcements, lastReadAt: lr }) => {
        setReceived(announcements);
        setLastReadAt(lr);
      })
      .catch((err) => setError(err.message));
  }, [tab]);

  useEffect(() => {
    if (tab !== "sent") return;
    staffAnnApi.sent().then(({ announcements }) => setSent(announcements)).catch((err) => setError(err.message));
  }, [tab]);

  const option = useMemo(() => (options || []).find((o) => o.key === target) || null, [options, target]);

  useEffect(() => {
    if (!option) return undefined;
    setReach(null);
    setConfirming(false);
    let stale = false;
    staffAnnApi
      .reach(option.key, audience)
      .then((r) => {
        if (!stale) setReach(r);
      })
      .catch(() => {});
    return () => {
      stale = true;
    };
  }, [option, audience]);

  const groups = useMemo(() => {
    const m = new Map();
    for (const o of options || []) {
      if (!m.has(o.group)) m.set(o.group, []);
      m.get(o.group).push(o);
    }
    return [...m.entries()];
  }, [options]);

  function chooseTarget(key) {
    setTarget(key);
    const o = (options || []).find((x) => x.key === key);
    if (o && !o.audiences.includes(audience)) setAudience(o.audiences[0]);
  }

  const wide = option && (option.scope === "institution" || option.scope === "faculty");
  const ready = option && title.trim().length >= 2 && body.trim().length >= 2;

  async function send(e) {
    e?.preventDefault();
    if (!ready) return;
    if (wide && !confirming) {
      setConfirming(true);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await staffAnnApi.post({ target: option.key, audience, title: title.trim(), body: body.trim() });
      setTitle("");
      setBody("");
      setConfirming(false);
      setNotice(`Sent — ${option.signature}. It reaches ${reachText(reach, audience)}.`);
      setTimeout(() => setNotice(null), 8000);
      setSent(null);
      setTab("sent");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  if (!staff) return null;
  const unread = (received || []).filter((a) => !a.mine && (!lastReadAt || new Date(a.created_at) > new Date(lastReadAt))).length;
  const canSend = options && options.length > 0;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <div className="ann-page">
        <span className="eyebrow">Announcements</span>
        <div className="ann-tabs" role="tablist">
          <button role="tab" aria-selected={tab === "received"} className={`btn ${tab === "received" ? "primary" : ""}`} onClick={() => setTab("received")}>
            For staff{unread > 0 && <span className="count">{unread}</span>}
          </button>
          {canSend && (
            <button role="tab" aria-selected={tab === "new"} className={`btn ${tab === "new" ? "primary" : ""}`} onClick={() => setTab("new")}>
              New announcement
            </button>
          )}
          {canSend && (
            <button role="tab" aria-selected={tab === "sent"} className={`btn ${tab === "sent" ? "primary" : ""}`} onClick={() => setTab("sent")}>
              Sent by you
            </button>
          )}
        </div>

        {error && <div className="error-box" style={{ marginBottom: 12 }}>{error}</div>}
        {notice && <p className="dash-notice">{notice}</p>}

        {tab === "received" && (
          <>
            <p className="dash-sub">Announcements from your Dean and from the university to staff.</p>
            {received === null && <p className="dash-sub">Loading…</p>}
            {received && received.length === 0 && <p className="dash-sub">No announcements for staff yet.</p>}
            <div className="ann-list">
              {(received || []).map((a) => (
                <AnnouncementCard key={a.id} a={a} isNew={!a.mine && (!lastReadAt || new Date(a.created_at) > new Date(lastReadAt))} />
              ))}
            </div>
          </>
        )}

        {tab === "new" && canSend && (
          <form className="card builder-card ann-form" onSubmit={send}>
            <label>
              <span>Send to</span>
              <select value={target} onChange={(e) => chooseTarget(e.target.value)}>
                {groups.map(([group, list]) => (
                  <optgroup key={group} label={group}>
                    {list.map((o) => <option key={o.key} value={o.key}>{o.label}</option>)}
                  </optgroup>
                ))}
              </select>
            </label>

            {option && option.audiences.length > 1 && (
              <fieldset className="ann-audiences">
                <legend>Who should receive it</legend>
                {option.audiences.map((k) => (
                  <label key={k} className={audience === k ? "on" : ""}>
                    <input type="radio" name="audience" value={k} checked={audience === k} onChange={() => setAudience(k)} />
                    {AUDIENCE_LABELS[k]}
                  </label>
                ))}
              </fieldset>
            )}

            <label>
              <span>Title</span>
              <input value={title} maxLength={120} onChange={(e) => setTitle(e.target.value)} placeholder="e.g. Second semester examinations begin 12 January" />
            </label>
            <label>
              <span>Announcement</span>
              <textarea rows={6} value={body} maxLength={4000} onChange={(e) => setBody(e.target.value)} />
            </label>

            {option && (
              <div className="ann-preview">
                <span>Signed: <strong>— {option.signature}</strong></span>
                <span>Reaches: <strong>{reachText(reach, audience)}</strong></span>
              </div>
            )}

            {confirming ? (
              <div className="ann-confirm">
                <p>
                  This goes to <strong>{reachText(reach, audience)}</strong> and can't be taken back. Send it now?
                </p>
                <button type="button" className="btn primary" disabled={busy} onClick={send}>{busy ? "Sending…" : "Yes, send"}</button>
                <button type="button" className="btn" disabled={busy} onClick={() => setConfirming(false)}>Cancel</button>
              </div>
            ) : (
              <div>
                <button className="btn primary" type="submit" disabled={!ready || busy}>{busy ? "Sending…" : "Send announcement"}</button>
              </div>
            )}
          </form>
        )}

        {tab === "sent" && canSend && (
          <>
            {sent === null && <p className="dash-sub">Loading…</p>}
            {sent && sent.length === 0 && <p className="dash-sub">You haven't sent any announcements yet.</p>}
            <div className="ann-list">
              {(sent || []).map((a) => <AnnouncementCard key={a.id} a={a} showAudience showName={false} />)}
            </div>
          </>
        )}
      </div>
    </div>
  );
}
