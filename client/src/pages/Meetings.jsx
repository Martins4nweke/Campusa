import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, getToken } from "../lib/staffApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import { getActiveDept, getMineCache } from "../lib/departmentBrand.js";
import MyRoom from "./MyRoom.jsx";
import MeetingInvitePanel from "../components/MeetingInvitePanel.jsx";
import { Icon } from "../components/MeetingIcons.jsx";
import "./MeetingsCompact.css";
import "./StaffDashboard.css";
import "./Meetings.css";

// Staff audio meetings (2026-11-01): start a meeting, share its link, or join one that is open in your institution.
export default function Meetings() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  // Institutions with department branding (The Church) never say "staff" in their meetings.
  const mine = staff ? getMineCache(staff.id) : null;
  const branded = !!(mine && mine.enabled && (mine.homeBranded !== false || !!getActiveDept(staff.id)));
  const shownTitle = (t) => (branded && t === "Staff meeting" ? "Meeting" : t);
  const [list, setList] = useState(null);
  const [upcoming, setUpcoming] = useState([]);
  const [allowed, setAllowed] = useState(true);
  const [title, setTitle] = useState("");
  const [guests, setGuests] = useState(true);
  const [instOnly, setInstOnly] = useState(false);
  const [approval, setApproval] = useState(false);
  const [music, setMusic] = useState(false);
  const [mode, setMode] = useState("now");
  const [when, setWhen] = useState("");
  const [done, setDone] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState("");
  const [editing, setEditing] = useState(null);
  // Stage A1 (2026-11-15): open floor, invites, calls from students, blocks.
  const openFloor = false; // everyone joins muted and unmutes themselves (2026-11-15; open floor removed)
  const [testLog, setTestLog] = useState(true); // field-test log: ticked by default (owner, 2026-11-15); the host can untick it
  const [inviting, setInviting] = useState(null); // code of the meeting whose invite panel is open
  const [prefs, setPrefs] = useState(null);
  const [deptBlocks, setDeptBlocks] = useState(null);
  const [myBlocks, setMyBlocks] = useState(null);
  // Compact layout (2026-11-15)
  const [showHelp, setShowHelp] = useState(false);
  const [callsOpen, setCallsOpen] = useState(false);
  const [menuFor, setMenuFor] = useState("");
  useEffect(() => {
    meetingsApi.prefs().then(setPrefs).catch(() => setPrefs(null));
  }, []);
  async function changePref(v) {
    try { const r = await meetingsApi.setPrefs(v); setPrefs((p) => ({ ...p, fromStudents: r.fromStudents })); } catch (e) { setError(e.message); }
  }
  async function showBlocks() {
    try { setMyBlocks((await meetingsApi.blocks("staff")).blocks || []); } catch (e) { setError(e.message); }
    meetingsApi.departmentBlocks().then(setDeptBlocks).catch(() => setDeptBlocks(null)); // HOD only
  }
  async function unblock(b) {
    try { await meetingsApi.setBlock("staff", b.kind, b.id, false); showBlocks(); } catch (e) { setError(e.message); }
  }

  useEffect(() => {
    if (!staff || !getToken()) navigate("/staff/login");
  }, [staff, navigate]);

  const load = useCallback(async () => {
    try {
      const r = await meetingsApi.list();
      setList(r.meetings);
      setUpcoming(r.upcoming || []);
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
      if (mode === "later") {
        const d = new Date(when);
        if (!when || Number.isNaN(d.getTime())) throw new Error("Choose the date and time of the meeting.");
        const m = await meetingsApi.start(title.trim() || (branded ? "Meeting" : "Staff meeting"), { guests, instOnly, approval, music, openFloor: openFloor && prefs?.openFloor !== false, testLog: testLog && prefs?.testLog === true, scheduledAt: d.toISOString(), departmentId: getActiveDept(staff.id) || undefined });
        setDone(m);
        setTitle("");
        setBusy(false);
        load();
        return;
      }
      const m = await meetingsApi.start(title.trim() || (branded ? "Meeting" : "Staff meeting"), { guests, instOnly, approval, music, openFloor: openFloor && prefs?.openFloor !== false, testLog: testLog && prefs?.testLog === true, departmentId: getActiveDept(staff.id) || undefined });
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
  const toLocal = (iso) => {
    const d = new Date(iso);
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
  };
  async function saveEdit() {
    try {
      await meetingsApi.edit(editing.code, { title: editing.title, scheduledAt: new Date(editing.when).toISOString() });
      setEditing(null);
      load();
    } catch (e) {
      setError(e.message);
    }
  }
  async function cancel(code) {
    if (!window.confirm("Cancel this scheduled meeting?")) return;
    try {
      await meetingsApi.end(code);
      load();
    } catch (e) {
      setError(e.message);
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

      {/* Compact layout (2026-11-15, owner-approved drawing): slim title bar, start card with option chips, short rows
          for open and scheduled meetings, and My room / Calls from students as one-line cards that open when tapped. */}
      <div className="mtg mtg-compact">
        <section className="mtgc-bar">
          <div className="mtgc-bar-text">
            <h1>{branded ? "Meetings" : "Staff meetings"}</h1>
            <p>Audio meetings for your department, faculty or school. One link, no licence.</p>
          </div>
          <div className="mtgc-tags"><span>Audio only</span><span>Joins muted</span><span>Up to 3 hours</span><span>Ends if empty 15 min</span></div>
        </section>

        {error && <div className="error-box">{error}</div>}

        <form className="mtg-card mtgc-start" onSubmit={start}>
          <div className="mtgc-head">
            <h2><Icon name="mic" /> {mode === "later" ? "Schedule a meeting" : "Start a meeting"}</h2>
            <div className="mtgc-seg" role="tablist" aria-label="When">
              <button type="button" role="tab" aria-selected={mode === "now"} className={mode === "now" ? "on" : ""} onClick={() => { setMode("now"); setDone(null); }}>Now</button>
              <button type="button" role="tab" aria-selected={mode === "later"} className={mode === "later" ? "on" : ""} onClick={() => setMode("later")}>Later</button>
            </div>
          </div>
          <div className="mtgc-row">
            <input className="mtg-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, for example Faculty board" maxLength={120} aria-label="Meeting title" />
            {mode === "later" && <input className="mtg-input mtgc-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" />}
            <button className="btn primary mtgc-go" disabled={busy || !allowed}>{busy ? "Please wait..." : mode === "later" ? "Schedule" : "Start now"}</button>
          </div>
          <div className="mtgc-chips" role="group" aria-label="Options">
            {[
              ["guests", guests, setGuests, "Guests with link", "People who are not on Varsitor yet can join by typing a name and e-mail. No e-mail is sent to them."],
              ["instOnly", instOnly, setInstOnly, "My institution only", "Staff signed in from other institutions are refused."],
              ["approval", approval, setApproval, "Admit one by one", `Guests${instOnly ? "" : " and staff from other institutions"} wait until you let them in.`],
              ["music", music, setMusic, "Singing or music", "Better sound for singing and instruments. Everyone should use headphones when their microphone is open while others sing or play."],
              ...(prefs?.testLog === true ? [["testLog", testLog, setTestLog, "Field-test log", "Records only how well each person's internet connection holds up, to help improve meetings on weak networks. It never records what anyone says or types. Kept 14 days; only the platform admin sees it."]] : []),
            ].map(([k, on, set, label, help]) => (
              <button key={k} type="button" className={"mtgc-chip" + (on ? " on" : "")} aria-pressed={on} title={help} onClick={() => set(!on)}>
                {on && <Icon name="check" size={14} />} {label}
              </button>
            ))}
          </div>
          <p className="mtgc-hint">
            Everyone joins muted.{" "}
            <button type="button" className="mtgc-link" onClick={() => setShowHelp((v) => !v)}><Icon name="info" size={14} /> {showHelp ? "Hide what the options do" : "What do these options do?"}</button>
          </p>
          {showHelp && (
            <ul className="mtgc-help">
              <li><strong>Guests with link:</strong> people not on Varsitor can join with a name and e-mail (no e-mail is sent).</li>
              <li><strong>My institution only:</strong> staff of other institutions are refused.</li>
              <li><strong>Admit one by one:</strong> guests{instOnly ? "" : " and staff from other institutions"} wait until you let them in.</li>
              <li><strong>Singing or music:</strong> better sound for singing and instruments; use headphones.</li>
              {prefs?.testLog === true && <li><strong>Field-test log:</strong> records only how well each connection holds up, never what anyone says or types. Kept 14 days; only the platform admin sees it.</li>}
            </ul>
          )}
          {done && (
            <div className="mtg-done">
              <strong>Scheduled: {shownTitle(done.title)}</strong>
              <span className="mtg-sub">{new Date(done.scheduledAt).toLocaleString([], { dateStyle: "full", timeStyle: "short" })}</span>
              {prefs?.invites !== false && <button type="button" className="btn" style={{ margin: "6px 0" }} onClick={() => setInviting(done.code)}>Invite people</button>}
              <div className="mtg-sharebar"><input readOnly value={link(done.code)} onFocus={(e) => e.target.select()} aria-label="Meeting link" /><button type="button" className="btn primary" onClick={() => copy(done.code)}>{copied === done.code ? "Link copied" : "Copy link"}</button></div>
            </div>
          )}
          {!allowed && <p className="mtg-sub" style={{ marginTop: 10 }}>Staff meetings are part of the Suite. Ask your institution to include it, or open Subscription.</p>}
        </form>

        {inviting && <MeetingInvitePanel who="staff" code={inviting} live={!upcoming.some((u) => u.code === inviting)} onClose={() => setInviting(null)} onChanged={() => load()} />}

        <section className="mtg-card">
          <h2><span className="mtg-live" aria-hidden="true" /> Open now{list && list.length ? ` (${list.length})` : ""}</h2>
          {!list && <p className="mtg-empty">Loading...</p>}
          {list && list.length === 0 && <p className="mtg-empty">No meeting is open right now.</p>}
          <ul className="mtgc-rows">
            {list && list.map((m) => (
              <li key={m.code} className="mtgc-line">
                <span className="mtgc-name">
                  {m.displayName ? `${m.displayName}: ` : ""}{shownTitle(m.title)}
                  <small> &middot; {m.host}{m.mine ? " (you)" : ""} &middot; {new Date(m.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{m.invited ? " · invited" : ""}{m.hostKind === "student" ? " · student" : ""}</small>
                </span>
                {m.mine && prefs?.invites !== false && <button className="btn mtgc-icon" onClick={() => setInviting(m.code)} aria-label="Invite and ring people" title="Invite and ring people"><Icon name="phone" /></button>}
                <button className="btn mtgc-icon" onClick={() => copy(m.code)} aria-label="Copy link" title={copied === m.code ? "Link copied" : "Copy link"}><Icon name={copied === m.code ? "check" : "copy"} /></button>
                <button className="btn primary" onClick={() => navigate(`/meet/${m.code}`)}>Join</button>
              </li>
            ))}
          </ul>
        </section>

        {upcoming.length > 0 && (
          <section className="mtg-card">
            <h2><Icon name="calendar" /> Scheduled ({upcoming.length})</h2>
            {editing && (
              <div className="mtgc-row" style={{ flexWrap: "wrap", marginBottom: 8 }}>
                <input className="mtg-input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} aria-label="Meeting title" />
                <input className="mtg-input mtgc-when" type="datetime-local" value={editing.when} onChange={(e) => setEditing({ ...editing, when: e.target.value })} aria-label="Date and time" />
                <button className="btn primary" onClick={saveEdit}>Save</button>
                <button className="btn" onClick={() => setEditing(null)}>Cancel edit</button>
              </div>
            )}
            <ul className="mtgc-rows">
              {upcoming.map((m) => [
                <li key={m.code} className="mtgc-line">
                  <span className="mtgc-date">{new Date(m.scheduledAt).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>
                  <span className="mtgc-name">
                    {m.displayName ? `${m.displayName}: ` : ""}{shownTitle(m.title)}
                    <small> &middot; {m.mine ? "you" : m.host}{m.invited ? " · invited" : ""}</small>
                  </span>
                  <button className="btn mtgc-icon" onClick={() => copy(m.code)} aria-label="Copy link" title={copied === m.code ? "Link copied" : "Copy link"}><Icon name={copied === m.code ? "check" : "copy"} /></button>
                  {m.mine && (
                    <button className="btn mtgc-icon" aria-expanded={menuFor === m.code} aria-label="More" title="Invite, edit, cancel or start" onClick={() => setMenuFor(menuFor === m.code ? "" : m.code)}><Icon name="dots" /></button>
                  )}
                </li>,
                m.mine && menuFor === m.code && (
                  <li key={`${m.code}-more`} className="mtgc-actions">
                    {prefs?.invites !== false && <button className="btn" onClick={() => setInviting(m.code)}>Invite</button>}
                    <button className="btn" onClick={() => setEditing({ code: m.code, title: m.title, when: toLocal(m.scheduledAt) })}>Edit</button>
                    <button className="btn" onClick={() => cancel(m.code)}>Cancel meeting</button>
                    <button className="btn primary" onClick={() => navigate(`/meet/${m.code}`)}>Start now</button>
                  </li>
                ),
              ])}
            </ul>
          </section>
        )}

        {allowed && <MyRoom staffId={staff.id} branded={branded} compact />}

        {prefs && prefs.safeguards !== false && prefs.studentMeetings !== false && (
          <section className="mtg-card mtgc-fold">
            <button type="button" className="mtgc-fold-head" aria-expanded={callsOpen} onClick={() => { const next = !callsOpen; setCallsOpen(next); if (next && !myBlocks) showBlocks(); }}>
              <Icon name="users" /> <strong>Calls from students</strong>
              <span className="mtgc-summary">{{ courses: "Students on my courses", on: "Any student", off: "No students" }[prefs.fromStudents] || ""}{myBlocks ? ` · ${myBlocks.length} blocked` : ""}</span>
              <Icon name="chevron" />
            </button>
            {callsOpen && (
              <div className="mtgc-fold-body">
                <p className="mtg-sub">Students of your institution can start meetings. Choose whether they may invite you.</p>
                <select className="mtg-input" value={prefs.fromStudents} onChange={(e) => changePref(e.target.value)} aria-label="Calls from students">
                  <option value="courses">Only students on my courses</option>
                  <option value="on">Any student of my institution</option>
                  <option value="off">No students</option>
                </select>
                {myBlocks && (
                  <div className="mtg-list">
                    {myBlocks.length === 0 && <p className="mtg-empty">You have not blocked anyone.</p>}
                    {myBlocks.map((b) => (
                      <div key={`${b.kind}:${b.id}`} className="mtg-item">
                        <div className="grow"><strong>{b.name}</strong><span className="mtg-sub">{b.kind === "staff" ? "Staff" : "Student"} · blocked {new Date(b.at).toLocaleDateString()}</span></div>
                        <button className="btn" type="button" onClick={() => unblock(b)}>Unblock</button>
                      </div>
                    ))}
                  </div>
                )}
                {deptBlocks && (
                  <div style={{ marginTop: 6 }}>
                    <strong>Blocks in {deptBlocks.department} (HOD view)</strong>
                    {deptBlocks.blocks.length === 0 && <p className="mtg-empty">No blocks.</p>}
                    <div className="mtg-list">
                      {deptBlocks.blocks.map((b, n) => (
                        <div key={n} className="mtg-item"><div className="grow"><span>{b.blocker} ({b.blockerKind}) blocked {b.blocked} ({b.blockedKind})</span><span className="mtg-sub">{new Date(b.at).toLocaleString()}</span></div></div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}
          </section>
        )}
      </div>
    </div>
  );
}