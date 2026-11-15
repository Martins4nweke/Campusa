import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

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

// Platform admin: run a 3D lab pilot at one institution (2026-11-05, stage 90). Named students may use the lab while it
// stays closed to everyone else; their camera checks it is them. Privacy settings must be filled in and the impact
// assessment confirmed before the pilot can start.
const sm = { fontSize: 12.5 };
const th = { textAlign: "left", fontSize: 11, fontWeight: 600, letterSpacing: 0.3, textTransform: "uppercase", color: "var(--ink-soft, #555)", padding: "6px 8px", borderBottom: "1px solid var(--border)" };
const td = { padding: "6px 8px", borderBottom: "1px solid var(--border)", ...sm, verticalAlign: "middle" };
const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };
const input = { ...sm, padding: "5px 8px", border: "1px solid var(--border)", borderRadius: 6, background: "var(--surface, #fff)" };
const STATUS = { invited: "Invited (not yet agreed)", active: "Taking part", locked: "Paused: needs review", withdrawn: "Left / removed" };
const EVENT = {
  pilot_started: "Pilot started", pilot_paused: "Pilot switched off", pilot_ended: "Pilot ended (monitoring records deleted)",
  added: "Added to the pilot", consent: "Agreed to take part", withdrew: "Left the pilot", removed: "Removed from the pilot", unblocked: "Unblocked",
  no_face: "Lab paused: no face seen", two_faces: "Reminder: someone else in view", monitor_unavailable: "Camera check couldn't start on their device",
  camera_refused: "Camera not allowed", camera_lost: "Camera stopped during use (lab paused)", locked: "Paused: a different face",
};

export default function MedvrPilotPanel({ institutions }) {
  const [iid, setIid] = useState("");
  const [data, setData] = useState(null);
  const [draft, setDraft] = useState(null);
  const [matrics, setMatrics] = useState("");
  const [tellPortal, setTellPortal] = useState(true);
  const [tellEmail, setTellEmail] = useState(false);
  const [ticked, setTicked] = useState([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [chk, setChk] = useState("");
  const [chkOut, setChkOut] = useState(null);
  // Lecturers (2026-11-15): added by email, no camera check.
  const [emails, setEmails] = useState("");
  const [tellNotice, setTellNotice] = useState(true);
  const [tellStaffEmail, setTellStaffEmail] = useState(false);
  const [tickedStaff, setTickedStaff] = useState([]);
  const [chkStaff, setChkStaff] = useState("");
  const [chkStaffOut, setChkStaffOut] = useState(null);

  const load = useCallback(async () => {
    if (!iid) { setData(null); return; }
    try { const d = await call(`/platform-admin/medvr-pilot/${iid}`); setData(d); setDraft(d.settings); setError(null); } catch (e) { setError(e.message); }
  }, [iid]);
  useEffect(() => { setTicked([]); setTickedStaff([]); setNotice(null); load(); }, [load]);

  async function run(fn, done) {
    setBusy(true); setError(null); setNotice(null);
    try { const d = await fn(); setData(d); setDraft(d.settings); if (typeof done === "function") setNotice(done(d)); else if (done) setNotice(done); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const saveSettings = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/settings`, "PUT", draft), "Privacy settings saved.");
  const setOn = (on) => run(() => call(`/platform-admin/medvr-pilot/${iid}/on`, "PUT", { on }), on ? "Pilot started." : "Pilot switched off. Students in it can't open the lab until you switch it on again.");
  const endPilot = () => {
    if (!window.confirm("End this pilot? Every student is taken out of it and the monitoring records are deleted. A short record of who took part stays.")) return;
    run(() => call(`/platform-admin/medvr-pilot/${iid}/end`, "POST", {}), "Pilot ended. Monitoring records deleted.");
  };
  const inviteNote = (v) => !v ? "" : [
    v.portal ? ` Portal notice sent to ${v.portal}.` : "",
    v.emailQueued ? ` Email is being sent to ${v.emailQueued}.` : "",
    v.mailerOff ? " Email is not set up on the server, so no email was sent." : "",
    v.noEmail?.length ? ` No email address on file: ${v.noEmail.join(", ")}.` : "",
  ].join("");
  const notifyTicked = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/students/notify`, "POST", { studentIds: ticked, notifyPortal: tellPortal, notifyEmail: tellEmail }), (d) => `Invitation sent.${inviteNote(d.invite)}${d.invite && !d.invite.portal && !d.invite.emailQueued && !d.invite.mailerOff ? " Nobody ticked was waiting to agree." : ""}`);
  const add = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/students`, "POST", { matrics, notifyPortal: tellPortal, notifyEmail: tellEmail }), (d) => {
    setMatrics("");
    return `${d.added} added.${inviteNote(d.invite)}${d.notFound?.length ? ` Not found: ${d.notFound.join(", ")}.` : ""}${d.notActive?.length ? ` Not active (skipped): ${d.notActive.join(", ")}.` : ""}`;
  });
  const act = (what) => {
    if (what === "remove" && !window.confirm(`Remove ${ticked.length} student(s) from the pilot? Their pilot records are deleted.`)) return;
    run(() => call(`/platform-admin/medvr-pilot/${iid}/students/${what}`, "POST", { studentIds: ticked }), () => { setTicked([]); return what === "remove" ? "Removed." : "Unblocked."; });
  };

  const staffInviteNote = (v) => !v ? "" : [
    v.notice ? ` Varsitor notice sent to ${v.notice}.` : "",
    v.emailQueued ? ` Email is being sent to ${v.emailQueued}.` : "",
    v.mailerOff ? " Email is not set up on the server, so no email was sent." : "",
    v.noEmail?.length ? ` No valid email on file: ${v.noEmail.join(", ")}.` : "",
  ].join("");
  const addStaff = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/staff`, "POST", { emails, notifyNotice: tellNotice, notifyEmail: tellStaffEmail }), (d) => {
    setEmails("");
    return `${d.added} lecturer(s) added.${staffInviteNote(d.invite)}${d.notFound?.length ? ` Not found at this institution: ${d.notFound.join(", ")}.` : ""}`;
  });
  const notifyStaff = () => run(() => call(`/platform-admin/medvr-pilot/${iid}/staff/notify`, "POST", { staffIds: tickedStaff, notifyNotice: tellNotice, notifyEmail: tellStaffEmail }), (d) => `Invitation sent.${staffInviteNote(d.invite)}${d.invite && !d.invite.notice && !d.invite.emailQueued && !d.invite.mailerOff ? " Nobody ticked was waiting to agree." : ""}`);
  const removeStaff = () => {
    if (!window.confirm(`Remove ${tickedStaff.length} lecturer(s) from the pilot?`)) return;
    run(() => call(`/platform-admin/medvr-pilot/${iid}/staff/remove`, "POST", { staffIds: tickedStaff }), () => { setTickedStaff([]); return "Removed."; });
  };
  const checkStaff = async () => {
    setBusy(true); setError(null);
    try { setChkStaffOut(await call(`/platform-admin/medvr-pilot/${iid}/check-staff?email=${encodeURIComponent(chkStaff)}`)); } catch (e) { setError(e.message); setChkStaffOut(null); } finally { setBusy(false); }
  };
  const lecturers = data?.staff || [];
  const allStaffTicked = lecturers.length > 0 && lecturers.every((s) => tickedStaff.includes(s.staffId));

  const checkStudent = async () => {
    setBusy(true); setError(null);
    try { setChkOut(await call(`/platform-admin/medvr-pilot/${iid}/check?matric=${encodeURIComponent(chk)}`)); } catch (e) { setError(e.message); setChkOut(null); } finally { setBusy(false); }
  };
  const students = data?.students || [];
  const allTicked = students.length > 0 && students.every((s) => ticked.includes(s.studentId));
  const set = (k) => (e) => setDraft((d) => ({ ...d, [k]: e.target.type === "checkbox" ? e.target.checked : e.target.value }));

  return (
    <section className="card" style={{ padding: 16, marginTop: 14, ...sm }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>3D lab pilot</h3>
      <p className="dash-sub" style={{ margin: "0 0 10px", ...sm }}>
        Let named students use the 3D lab while it stays closed to others. Their camera checks that someone is at the screen and whether anyone else is in view
        (recognising who it is comes later). Checks run in their browser and nothing is recorded.
        Before starting, fill in the privacy settings and confirm the impact assessment for that institution's country.
      </p>
      <select value={iid} onChange={(e) => setIid(e.target.value)} style={{ ...input, minWidth: 280 }} aria-label="Institution">
        <option value="">Choose an institution</option>
        {(institutions || []).map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
      {error && <p className="error-box" style={{ ...sm, marginTop: 8 }}>{error}</p>}
      {notice && <p className="dash-notice" style={{ ...sm, marginTop: 8 }}>{notice}</p>}
      {data && draft && (
        <>
          <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", margin: "12px 0" }}>
            <strong>Pilot is {data.on ? "ON" : "off"}</strong>
            {data.on
              ? <button type="button" style={btn} disabled={busy} onClick={() => setOn(false)}>Switch off</button>
              : <button type="button" style={{ ...btn, borderColor: "var(--verify, #1f7a5c)", color: "var(--verify, #1f7a5c)" }} disabled={busy || !data.settings.dpiaDone} onClick={() => setOn(true)}>Start the pilot</button>}
            <button type="button" style={btn} disabled={busy} onClick={endPilot}>End the pilot</button>
            {data.on && <span className="dash-sub" style={{ ...sm, margin: 0 }}>While the pilot is on, only the students named below can use the lab, whatever the student switch says. Pilot students need the internet to open it. Lecturers named below get in while staff are closed.</span>}
          </div>

          <div style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", marginBottom: 12 }}>
            <strong>Why can't a student see Ossevia?</strong>
            <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
              <input style={{ ...input, minWidth: 240 }} value={chk} onChange={(e) => setChk(e.target.value)} placeholder="Matric number" aria-label="Matric number" />
              <button type="button" style={btn} disabled={busy || !chk.trim()} onClick={checkStudent}>Check</button>
            </div>
            {chkOut && (
              <div style={{ marginTop: 8 }}>
                {chkOut.found && <div style={{ fontWeight: 600 }}>{chkOut.name} <span className="dash-sub" style={{ fontSize: 11 }}>· {chkOut.matric}</span></div>}
                {chkOut.checks && (
                  <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                    {chkOut.checks.map((c) => <li key={c.label}><strong>{c.ok ? "OK" : "Problem"}</strong>: {c.label}{c.ok ? "" : ` - ${c.fix}`}</li>)}
                  </ul>
                )}
                {chkOut.found && <p className="dash-sub" style={{ ...sm, margin: "4px 0" }}>Lab for all students of this institution: {chkOut.labOpenForEveryone ? "open" : "closed"} (the pilot works either way). {chkOut.agreed ? "The student has agreed to take part." : "The student has not agreed yet."}</p>}
                <p style={{ ...sm, margin: "4px 0", fontWeight: 600 }}>{chkOut.verdict}</p>
              </div>
            )}
          </div>

          <details open={!data.settings.dpiaDone} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", marginBottom: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>Privacy settings</summary>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))", gap: 8, marginTop: 8 }}>
              <label>Country<br /><input style={{ ...input, width: "100%" }} value={draft.country} onChange={set("country")} placeholder="e.g. Nigeria" /></label>
              <label>Data protection contact<br /><input style={{ ...input, width: "100%" }} value={draft.contact} onChange={set("contact")} placeholder="Name and email of the DPO" /></label>
              <label>Keep monitoring records for (days)<br /><input style={{ ...input, width: 90 }} type="number" min={1} max={365} value={draft.retentionDays} onChange={set("retentionDays")} /></label>
              <label style={{ display: "flex", gap: 6, alignItems: "center", marginTop: 16 }}><input type="checkbox" checked={draft.snapshots} onChange={set("snapshots")} /> Save one camera snapshot when access is paused for a different face (stage 91)</label>
            </div>
            <label style={{ display: "block", marginTop: 8 }}>Consent text shown to students (leave empty for the default)
              <textarea style={{ ...input, width: "100%", minHeight: 90, marginTop: 4 }} value={draft.consentText} onChange={set("consentText")} placeholder={data.defaultConsent} />
            </label>
            <label style={{ display: "block", marginTop: 8 }}>Consent text shown to lecturers (no camera; leave empty for the default)
              <textarea style={{ ...input, width: "100%", minHeight: 80, marginTop: 4 }} value={draft.staffConsentText || ""} onChange={set("staffConsentText")} placeholder={data.defaultStaffConsent} />
            </label>
            <label style={{ display: "flex", gap: 6, alignItems: "flex-start", marginTop: 8 }}>
              <input type="checkbox" checked={draft.dpiaDone} onChange={set("dpiaDone")} style={{ marginTop: 2 }} />
              <span>A data protection impact assessment (or this country's equivalent) for the pilot has been done and approved by the institution.</span>
            </label>
            <input style={{ ...input, width: "100%", marginTop: 6 }} value={draft.dpiaNote} onChange={set("dpiaNote")} placeholder="Reference or note, e.g. approved by the DPO on 10 Nov 2026" />
            <button type="button" style={{ ...btn, marginTop: 8 }} disabled={busy} onClick={saveSettings}>Save privacy settings</button>
          </details>

          <details open={!!draft.surveyId} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "8px 10px", marginBottom: 12 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>End-of-pilot survey</summary>
            <p className="dash-sub" style={{ ...sm, margin: "6px 0" }}>
              Choose a survey you have written under Surveys. It is then shown only to this pilot's students (and lecturers, when the survey is also for staff) who agreed to take part, and to nobody else. Answers stay anonymous.
            </p>
            <select value={draft.surveyId || ""} onChange={set("surveyId")} style={{ ...input, minWidth: 260 }} aria-label="Survey">
              <option value="">No survey</option>
              {(data.surveys || []).map((x) => <option key={x.id} value={x.id}>{x.title}{x.forStudents && x.forStaff ? " (students and staff)" : x.forStaff ? " (staff)" : ""}{x.closed ? " (closed)" : ""}</option>)}
            </select>
            {draft.surveyId && (
              <>
                <div style={{ marginTop: 8 }}>
                  <label style={{ display: "block" }}>
                    <input type="radio" name="svmode" checked={!draft.surveyWeeks} onChange={() => setDraft((d) => ({ ...d, surveyWeeks: "" }))} /> On the survey's own dates (the same time for everyone)
                  </label>
                  <label style={{ display: "block", marginTop: 4 }}>
                    <input type="radio" name="svmode" checked={!!draft.surveyWeeks} onChange={() => setDraft((d) => ({ ...d, surveyWeeks: d.surveyWeeks || 4 }))} /> A number of weeks after each student agreed to take part:{" "}
                    <input type="number" min={1} max={52} style={{ ...input, width: 70 }} value={draft.surveyWeeks || ""} disabled={!draft.surveyWeeks} onChange={set("surveyWeeks")} /> weeks
                  </label>
                </div>
                <p className="dash-sub" style={{ ...sm, margin: "6px 0" }}>Either way the survey is only shown while it is open on its own dates, so set its end date after the last student's weeks are up.</p>
                {data.surveyStats && (
                  <p className="dash-sub" style={{ ...sm, margin: "4px 0" }}>
                    {data.surveyStats.agreed} agreed to take part; {data.surveyStats.due} are due the survey now. So far {data.surveyStats.shown} have been shown it, {data.surveyStats.answered} answered and {data.surveyStats.declined} declined. Counts only.
                  </p>
                )}
              </>
            )}
            <button type="button" style={{ ...btn, marginTop: 8 }} disabled={busy} onClick={saveSettings}>Save survey setting</button>
          </details>

          <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 8 }}>
            <textarea style={{ ...input, flex: 1, minWidth: 240, minHeight: 50 }} value={matrics} onChange={(e) => setMatrics(e.target.value)} placeholder="Paste matric numbers of students to add (one per line, or separated by commas)" />
            <button type="button" style={btn} disabled={busy || !matrics.trim()} onClick={add}>Add to the pilot</button>
          </div>
          <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", margin: "0 0 8px" }}>
            <span>Tell them:</span>
            <label><input type="checkbox" checked={tellPortal} onChange={(e) => setTellPortal(e.target.checked)} /> Notice in their student portal</label>
            <label><input type="checkbox" checked={tellEmail} onChange={(e) => setTellEmail(e.target.checked)} /> Email</label>
            <span className="dash-sub" style={{ fontSize: 11 }}>A reminder goes automatically after 3 days to anyone who has not agreed.</span>
          </div>
          <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0" }}>
            <span>{students.filter((s) => s.status !== "withdrawn").length} in the pilot</span>
            <button type="button" style={btn} disabled={busy || !ticked.length || (!tellPortal && !tellEmail)} onClick={notifyTicked}>Send invitation to ticked</button>
            <button type="button" style={btn} disabled={busy || !ticked.length} onClick={() => act("unblock")}>Unblock ticked</button>
            <button type="button" style={btn} disabled={busy || !ticked.length} onClick={() => act("remove")}>Remove ticked</button>
          </div>
          <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr>
                <th style={{ ...th, width: 26 }}><input type="checkbox" aria-label="Tick everyone" checked={allTicked} onChange={() => setTicked(allTicked ? [] : students.map((s) => s.studentId))} /></th>
                <th style={th}>Student</th><th style={th}>Department</th><th style={th}>Status</th><th style={th}>Agreed</th>
              </tr></thead>
              <tbody>
                {students.map((s) => (
                  <tr key={s.studentId} style={{ opacity: s.status === "withdrawn" ? 0.55 : 1 }}>
                    <td style={td}><input type="checkbox" aria-label={`Tick ${s.matric}`} checked={ticked.includes(s.studentId)} onChange={() => setTicked((c) => (c.includes(s.studentId) ? c.filter((x) => x !== s.studentId) : [...c, s.studentId]))} /></td>
                    <td style={td}>{s.name} <span className="dash-sub" style={{ fontSize: 11 }}>· {s.matric}</span></td>
                    <td style={td}>{s.department}{s.level ? ` · ${s.level}L` : ""}</td>
                    <td style={{ ...td, color: s.status === "locked" ? "var(--flag, #b3261e)" : undefined, fontWeight: s.status === "locked" ? 600 : 400 }}>{STATUS[s.status] || s.status}</td>
                    <td style={td}>{s.consentAt ? new Date(s.consentAt).toLocaleDateString() : "-"}</td>
                  </tr>
                ))}
                {students.length === 0 && <tr><td style={td} colSpan={5}>Nobody in the pilot yet.</td></tr>}
              </tbody>
            </table>
          </div>
          <div style={{ border: "1px solid var(--border)", borderRadius: 8, padding: "10px 10px", marginTop: 14 }}>
            <strong>Lecturers in the pilot</strong>
            <p className="dash-sub" style={{ ...sm, margin: "4px 0 8px" }}>
              While Ossevia is closed to this institution's staff (it is {data.institution.staffOpen ? "OPEN to all staff now, so this list changes nothing yet" : "closed to staff now"}),
              only the lecturers named here can open it, through the same pilot. No camera check for lecturers. They see the lecturers' consent screen first and can leave at any time.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
              <input style={{ ...input, minWidth: 240 }} value={chkStaff} onChange={(e) => setChkStaff(e.target.value)} placeholder="Why can't this lecturer open it? (email)" aria-label="Lecturer email to check" />
              <button type="button" style={btn} disabled={busy || !chkStaff.trim()} onClick={checkStaff}>Check</button>
            </div>
            {chkStaffOut && (
              <div style={{ marginBottom: 8 }}>
                {chkStaffOut.found && <div style={{ fontWeight: 600 }}>{chkStaffOut.name} <span className="dash-sub" style={{ fontSize: 11 }}>· {chkStaffOut.email}</span></div>}
                {chkStaffOut.checks && (
                  <ul style={{ margin: "6px 0", paddingLeft: 18 }}>
                    {chkStaffOut.checks.map((c) => <li key={c.label}><strong>{c.ok ? "OK" : "Problem"}</strong>: {c.label}{c.ok ? "" : ` - ${c.fix}`}</li>)}
                  </ul>
                )}
                {chkStaffOut.found && <p className="dash-sub" style={{ ...sm, margin: "4px 0" }}>{chkStaffOut.agreed ? "The lecturer has agreed to take part." : "The lecturer has not agreed yet."}</p>}
                <p style={{ ...sm, margin: "4px 0", fontWeight: 600 }}>{chkStaffOut.verdict}</p>
              </div>
            )}
            <div style={{ display: "flex", gap: 8, alignItems: "flex-start", flexWrap: "wrap", marginBottom: 8 }}>
              <textarea style={{ ...input, flex: 1, minWidth: 240, minHeight: 50 }} value={emails} onChange={(e) => setEmails(e.target.value)} placeholder="Paste staff email addresses to add (one per line, or separated by commas)" />
              <button type="button" style={btn} disabled={busy || !emails.trim()} onClick={addStaff}>Add lecturers</button>
            </div>
            <div style={{ display: "flex", gap: 14, alignItems: "center", flexWrap: "wrap", margin: "0 0 8px" }}>
              <span>Tell them:</span>
              <label><input type="checkbox" checked={tellNotice} onChange={(e) => setTellNotice(e.target.checked)} /> Notice in Varsitor</label>
              <label><input type="checkbox" checked={tellStaffEmail} onChange={(e) => setTellStaffEmail(e.target.checked)} /> Email</label>
              <span className="dash-sub" style={{ fontSize: 11 }}>A reminder goes automatically after 3 days to anyone who has not agreed.</span>
            </div>
            <div style={{ display: "flex", gap: 8, alignItems: "center", margin: "6px 0" }}>
              <span>{lecturers.filter((s) => s.status !== "withdrawn").length} lecturer(s) in the pilot</span>
              <button type="button" style={btn} disabled={busy || !tickedStaff.length || (!tellNotice && !tellStaffEmail)} onClick={notifyStaff}>Send invitation to ticked</button>
              <button type="button" style={btn} disabled={busy || !tickedStaff.length} onClick={removeStaff}>Remove ticked</button>
            </div>
            <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>
                  <th style={{ ...th, width: 26 }}><input type="checkbox" aria-label="Tick every lecturer" checked={allStaffTicked} onChange={() => setTickedStaff(allStaffTicked ? [] : lecturers.map((s) => s.staffId))} /></th>
                  <th style={th}>Lecturer</th><th style={th}>Department</th><th style={th}>Status</th><th style={th}>Agreed</th>
                </tr></thead>
                <tbody>
                  {lecturers.map((s) => (
                    <tr key={s.staffId} style={{ opacity: s.status === "withdrawn" ? 0.55 : 1 }}>
                      <td style={td}><input type="checkbox" aria-label={`Tick ${s.email}`} checked={tickedStaff.includes(s.staffId)} onChange={() => setTickedStaff((c) => (c.includes(s.staffId) ? c.filter((x) => x !== s.staffId) : [...c, s.staffId]))} /></td>
                      <td style={td}>{s.name} <span className="dash-sub" style={{ fontSize: 11 }}>· {s.email}</span></td>
                      <td style={td}>{s.department}</td>
                      <td style={td}>{STATUS[s.status] || s.status}</td>
                      <td style={td}>{s.consentAt ? new Date(s.consentAt).toLocaleDateString() : "-"}</td>
                    </tr>
                  ))}
                  {lecturers.length === 0 && <tr><td style={td} colSpan={5}>No lecturers in the pilot yet.</td></tr>}
                </tbody>
              </table>
            </div>
          </div>

          <details style={{ marginTop: 10 }}>
            <summary style={{ cursor: "pointer" }}>Pilot log ({data.events.length})</summary>
            <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
              {data.events.map((e, n) => <li key={n}>{new Date(e.at).toLocaleString()}: {EVENT[e.kind] || e.kind}{e.matric ? ` (${e.matric})` : ""}{e.email ? ` (lecturer ${e.email})` : ""}</li>)}
            </ul>
          </details>
        </>
      )}
    </section>
  );
}
