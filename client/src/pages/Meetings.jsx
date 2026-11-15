import { useCallback, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, getToken } from "../lib/staffApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import { getActiveDept, getMineCache } from "../lib/departmentBrand.js";
import MyRoom from "./MyRoom.jsx";
import MeetingInvitePanel from "../components/MeetingInvitePanel.jsx";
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
  const [openFloor, setOpenFloor] = useState(true);
  const [testLog, setTestLog] = useState(false); // stage A2: field-test log, off unless the host ticks it
  const [inviting, setInviting] = useState(null); // code of the meeting whose invite panel is open
  const [prefs, setPrefs] = useState(null);
  const [deptBlocks, setDeptBlocks] = useState(null);
  const [myBlocks, setMyBlocks] = useState(null);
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

      <div className="mtg">
        <section className="mtg-hero">
          <span className="mtg-eyebrow">{branded ? "Meetings" : "Staff meetings"}</span>
          <h1>Meet by voice, with as many colleagues as you need.</h1>
          <p>Audio meetings for a department, a faculty or the whole school. Share one link; nobody needs a licence.</p>
          <div className="mtg-chips"><span>Audio only</span><span>Joins muted</span><span>Raise hand</span><span>Up to 3 hours</span><span>&#x23F1;&#xFE0F; Ends if empty for 15 minutes</span></div>
        </section>

        {error && <div className="error-box">{error}</div>}

        {allowed && <MyRoom staffId={staff.id} branded={branded} />}

        <form className="mtg-card" onSubmit={start}>
          <h2>{mode === "later" ? "Schedule a meeting" : "Start a meeting"}</h2>
          <p className="mtg-sub">{mode === "later" ? "Pick a time and get a link to send now. You open the meeting at that time." : "You get a link to send. Colleagues can also join from the list below."}</p>
          <div className="mtg-seg" role="tablist">
            <button type="button" className={mode === "now" ? "on" : ""} onClick={() => { setMode("now"); setDone(null); }}>Start now</button>
            <button type="button" className={mode === "later" ? "on" : ""} onClick={() => setMode("later")}>Schedule for later</button>
          </div>
          <input className="mtg-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Meeting title, for example Faculty board" maxLength={120} aria-label="Meeting title" />
          {mode === "later" && <input className="mtg-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" />}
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
            <label className={"mtg-opt" + (music ? " on" : "")}>
              <input type="checkbox" checked={music} onChange={(e) => setMusic(e.target.checked)} />
              <div>
                <strong>&#x1F3B5; Singing or music</strong>
                <span>Better sound for singing and instruments. Everyone should use headphones when their microphone is open while others are speaking.</span>
              </div>
            </label>
            {prefs?.openFloor !== false && (
              <label className={"mtg-opt" + (openFloor ? " on" : "")}>
                <input type="checkbox" checked={openFloor} onChange={(e) => setOpenFloor(e.target.checked)} />
                <div>
                  <strong>Open floor (everyone unmuted)</strong>
                  <span>Best for small meetings (up to about 15). Ask people to use headphones: two phones in one room echo. Untick for a large meeting: people then join muted and raise a hand.</span>
                </div>
              </label>
            )}
            {prefs?.testLog === true && (
              <label className={"mtg-opt" + (testLog ? " on" : "")}>
                <input type="checkbox" checked={testLog} onChange={(e) => setTestLog(e.target.checked)} />
                <div>
                  <strong>Field-test log</strong>
                  <span>Records how well each person's connection holds up (no voices, no chat), to help improve meetings on weak networks. Kept 14 days; only the platform admin sees it. Everyone in the meeting sees that it is on.</span>
                </div>
              </label>
            )}
          </div>
          <button className="btn primary mtg-go" disabled={busy || !allowed}>{busy ? "Please wait..." : mode === "later" ? "Schedule meeting" : "Start meeting"}</button>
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

        {prefs && prefs.safeguards !== false && prefs.studentMeetings !== false && (
          <section className="mtg-card">
            <h2>Calls from students</h2>
            <p className="mtg-sub">Students of your institution can start meetings. Choose whether they may invite you.</p>
            <select className="mtg-input" value={prefs.fromStudents} onChange={(e) => changePref(e.target.value)} aria-label="Calls from students">
              <option value="courses">Only students on my courses</option>
              <option value="on">Any student of my institution</option>
              <option value="off">No students</option>
            </select>
            <button className="btn" type="button" onClick={showBlocks}>People I blocked{deptBlocks || myBlocks ? "" : " / department blocks"}</button>
            {myBlocks && (
              <div className="mtg-list" style={{ marginTop: 8 }}>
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
              <div style={{ marginTop: 10 }}>
                <strong>Blocks in {deptBlocks.department} (HOD view)</strong>
                {deptBlocks.blocks.length === 0 && <p className="mtg-empty">No blocks.</p>}
                <div className="mtg-list">
                  {deptBlocks.blocks.map((b, n) => (
                    <div key={n} className="mtg-item"><div className="grow"><span>{b.blocker} ({b.blockerKind}) blocked {b.blocked} ({b.blockedKind})</span><span className="mtg-sub">{new Date(b.at).toLocaleString()}</span></div></div>
                  ))}
                </div>
              </div>
            )}
          </section>
        )}

        {upcoming.length > 0 && (
          <section className="mtg-card">
            <h2>Scheduled meetings</h2>
            {editing && (
              <div className="mtg-item" style={{ flexWrap: "wrap", gap: 8 }}>
                <input className="mtg-input" value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} aria-label="Meeting title" />
                <input className="mtg-input" type="datetime-local" value={editing.when} onChange={(e) => setEditing({ ...editing, when: e.target.value })} aria-label="Date and time" />
                <button className="btn primary" onClick={saveEdit}>Save</button>
                <button className="btn" onClick={() => setEditing(null)}>Cancel edit</button>
              </div>
            )}
            <div className="mtg-list">
              {upcoming.map((m) => (
                <div key={m.code} className="mtg-item">
                  <span className="mtg-avatar" aria-hidden="true">{(m.host || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                  <div className="grow">
                    <strong>{m.displayName ? `${m.displayName}: ` : ""}{shownTitle(m.title)}</strong>
                    <span className="mtg-sub">{new Date(m.scheduledAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })} · {m.mine ? "You are the host" : `Host: ${m.host}`}{m.invited ? " · You are invited" : ""}</span>
                  </div>
                  <button className="btn" onClick={() => copy(m.code)}>{copied === m.code ? "Link copied" : "Copy link"}</button>
                  {m.mine && prefs?.invites !== false && <button className="btn" onClick={() => setInviting(m.code)}>Invite</button>}
                  {m.mine && <button className="btn" onClick={() => setEditing({ code: m.code, title: m.title, when: toLocal(m.scheduledAt) })}>Edit</button>}
                  {m.mine && <button className="btn" onClick={() => cancel(m.code)}>Cancel</button>}
                  {m.mine && <button className="btn primary" onClick={() => navigate(`/meet/${m.code}`)}>Start now</button>}
                </div>
              ))}
            </div>
          </section>
        )}

        <section className="mtg-card">
          <h2>Open now in your institution</h2>
          {!list && <p className="mtg-empty">Loading...</p>}
          {list && list.length === 0 && <p className="mtg-empty">No meeting is open right now.</p>}
          <div className="mtg-list">
            {list && list.map((m) => (
              <div key={m.code} className="mtg-item">
                <span className="mtg-avatar" aria-hidden="true">{(m.host || "?").split(/\s+/).map((w) => w[0]).slice(0, 2).join("").toUpperCase()}</span>
                <div className="grow">
                  <strong><span className="mtg-live" aria-hidden="true" />{m.displayName ? `${m.displayName}: ` : ""}{shownTitle(m.title)}</strong>
                  <span className="mtg-sub">Started by {m.host}{m.mine ? " (you)" : ""} at {new Date(m.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{m.invited ? " · You are invited" : ""}{m.hostKind === "student" ? " · Started by a student" : ""}</span>
                </div>
                {m.mine && prefs?.invites !== false && <button className="btn" onClick={() => setInviting(m.code)}>Invite</button>}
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