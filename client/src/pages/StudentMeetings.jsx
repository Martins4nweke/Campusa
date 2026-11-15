import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { getStoredStudent, getStudentToken } from "../lib/studentApi.js";
import { meetingsApi } from "../lib/meetingsApi.js";
import MeetingInvitePanel from "../components/MeetingInvitePanel.jsx";
import "./StaffDashboard.css";
import "./Meetings.css";

// Meetings v2 stage A1 (2026-11-15): students start audio meetings with classmates or a lecturer of their institution,
// and see the meetings they are invited to. Branded "<Institution> Meeting". Audio only.
export default function StudentMeetings() {
  const navigate = useNavigate();
  const student = getStoredStudent();
  const [data, setData] = useState(null);
  const [title, setTitle] = useState("");
  const [mode, setMode] = useState("now");
  const [when, setWhen] = useState("");
  const [openFloor, setOpenFloor] = useState(true);
  const [testLog, setTestLog] = useState(false); // stage A2
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [inviting, setInviting] = useState(null);
  const [blocks, setBlocks] = useState(null);

  useEffect(() => {
    if (!student || !getStudentToken()) navigate("/student/login");
  }, [student, navigate]);
  const load = useCallback(async () => {
    try { setData(await meetingsApi.studentList()); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => {
    load();
    const t = setInterval(load, 20000);
    return () => clearInterval(t);
  }, [load]);

  async function start(e) {
    e.preventDefault();
    setBusy(true); setError("");
    try {
      if (mode === "later") {
        const d = new Date(when);
        if (!when || Number.isNaN(d.getTime())) throw new Error("Choose the date and time of the meeting.");
        const m = await meetingsApi.studentStart(title.trim() || "Meeting", { openFloor, testLog: testLog && data?.testLog === true, scheduledAt: d.toISOString() });
        setTitle(""); setInviting(m.code); await load();
      } else {
        const m = await meetingsApi.studentStart(title.trim() || "Meeting", { openFloor, testLog: testLog && data?.testLog === true });
        setInviting(m.code); await load();
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function cancel(code) {
    if (!window.confirm("Cancel this meeting?")) return;
    try { await meetingsApi.studentCancel(code); if (inviting === code) setInviting(null); load(); } catch (e) { setError(e.message); }
  }
  async function showBlocks() {
    try { setBlocks((await meetingsApi.blocks("student")).blocks || []); } catch (e) { setError(e.message); }
  }
  async function unblock(b) {
    try { await meetingsApi.setBlock("student", b.kind, b.id, false); showBlocks(); } catch (e) { setError(e.message); }
  }
  if (!student) return null;
  const all = data ? [...(data.meetings || []), ...(data.upcoming || [])] : [];

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Link className="btn" to="/student" style={{ textDecoration: "none" }}>&larr; Portal</Link>
        <div className="dash-header-mid">
          <span className="dash-institution">{student.institutionName || ""}</span>
          <span className="dash-exam-name mono">Meetings</span>
        </div>
      </header>
      <div className="mtg">
        <section className="mtg-hero">
          <span className="mtg-eyebrow">Meetings</span>
          <h1>Meet by voice with classmates and lecturers.</h1>
          <p>Audio meetings with students of your institution, or a lecturer who takes calls from students. Up to 60 minutes.</p>
        </section>
        {error && <div className="error-box">{error}</div>}

        {data && data.canStart === false ? (
          <section className="mtg-card"><p className="mtg-sub">Student meetings are not open at your institution yet. You can still join meetings you are invited to.</p></section>
        ) : (
          <form className="mtg-card" onSubmit={start}>
            <h2>{mode === "later" ? "Plan a meeting" : "Start a meeting"}</h2>
            <div className="mtg-seg" role="tablist">
              <button type="button" className={mode === "now" ? "on" : ""} onClick={() => setMode("now")}>Start now</button>
              <button type="button" className={mode === "later" ? "on" : ""} onClick={() => setMode("later")}>Plan for later</button>
            </div>
            <input className="mtg-input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Title, for example PST 312 revision" maxLength={120} aria-label="Meeting title" />
            {mode === "later" && <input className="mtg-input" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Date and time" />}
            <label className={"mtg-opt" + (openFloor ? " on" : "")}>
              <input type="checkbox" checked={openFloor} onChange={(e) => setOpenFloor(e.target.checked)} />
              <div>
                <strong>Open floor (everyone unmuted)</strong>
                <span>Best for small groups. Use headphones: two phones in one room echo. Untick to have people join muted and raise a hand.</span>
              </div>
            </label>
            {data?.testLog === true && (
              <label className={"mtg-opt" + (testLog ? " on" : "")}>
                <input type="checkbox" checked={testLog} onChange={(e) => setTestLog(e.target.checked)} />
                <div>
                  <strong>Field-test log</strong>
                  <span>Records how well each connection holds up (no voices, no chat), to help improve meetings on weak networks. Kept 14 days; only the platform admin sees it.</span>
                </div>
              </label>
            )}
            <button className="btn primary mtg-go" disabled={busy}>{busy ? "Please wait..." : mode === "later" ? "Plan meeting" : "Start meeting"}</button>
            <p className="mtg-sub" style={{ marginTop: 8 }}>Next, invite people. Only people you invite can join{data?.ringing !== false ? ", and their phones ring while the meeting is running" : ""}.</p>
          </form>
        )}

        {inviting && data?.invites !== false && <MeetingInvitePanel who="student" code={inviting} live={!(data?.upcoming || []).some((u) => u.code === inviting)} onClose={() => setInviting(null)} onChanged={() => load()} />}

        <section className="mtg-card">
          <h2>My meetings and invitations</h2>
          {!data && <p className="mtg-empty">Loading...</p>}
          {data && all.length === 0 && <p className="mtg-empty">Nothing yet. Start a meeting, or wait for an invitation.</p>}
          <div className="mtg-list">
            {all.map((m) => (
              <div key={m.code} className="mtg-item">
                <div className="grow">
                  <strong>{m.pending ? "" : <span className="mtg-live" aria-hidden="true" />}{m.displayName ? `${m.displayName}: ` : ""}{m.title}</strong>
                  <span className="mtg-sub">
                    {m.pending ? `Planned for ${new Date(m.scheduledAt).toLocaleString([], { dateStyle: "medium", timeStyle: "short" })}` : `Started ${new Date(m.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`}
                    {" · "}{m.mine ? "You are the host" : `Invited by ${m.host}`}
                  </span>
                </div>
                {m.mine && data?.invites !== false && <button className="btn" onClick={() => setInviting(m.code)}>Invite</button>}
                {m.mine && <button className="btn" onClick={() => cancel(m.code)}>{m.pending ? "Cancel" : "End"}</button>}
                {(!m.pending || m.mine) && <button className="btn primary" onClick={() => navigate(`/meet/${m.code}`)}>{m.pending ? "Start now" : "Join"}</button>}
              </div>
            ))}
          </div>
        </section>

        <section className="mtg-card">
          <button className="btn" type="button" onClick={showBlocks}>People I blocked</button>
          {blocks && (
            <div className="mtg-list" style={{ marginTop: 8 }}>
              {blocks.length === 0 && <p className="mtg-empty">You have not blocked anyone.</p>}
              {blocks.map((b) => (
                <div key={`${b.kind}:${b.id}`} className="mtg-item">
                  <div className="grow"><strong>{b.name}</strong><span className="mtg-sub">{b.kind === "staff" ? "Staff" : "Student"}</span></div>
                  <button className="btn" type="button" onClick={() => unblock(b)}>Unblock</button>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
