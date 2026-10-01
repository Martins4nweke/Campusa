import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import Disclosure from "./Disclosure.jsx";

// Admissions setup (Admissions HOD, 2026-09-29): the link to send to
// intending students, whether applications are open, the admission
// session and closing date, the application fee, eligibility rules, and
// per programme the degree awarded, required WAEC/JAMB subjects and
// cut-offs. See server routes/admissionSetup.js.

// part="settings": portal link, application period, fee, general rules.
// part="programmes": per programme degree, subjects, JAMB cut-off and the
// entrance test pass mark.
export default function AdmissionSetup({ part = "settings" }) {
  const [data, setData] = useState(null);
  const [sessions, setSessions] = useState([]);
  const [settings, setSettings] = useState(null);
  const [editing, setEditing] = useState(null); // programme id
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [copied, setCopied] = useState(false);

  function apply(res) {
    setData(res);
    setSettings({
      ...res.settings,
      applicationFee: res.settings.applicationFee ?? "",
      jambCutoff: res.settings.jambCutoff ?? "",
      minAge: res.settings.minAge ?? "",
      applicationCloseDate: res.settings.applicationCloseDate ?? "",
      applicationSessionId: res.settings.applicationSessionId ?? "",
    });
  }

  useEffect(() => {
    staffApi.getAdmissionSetup().then(apply).catch((err) => setError(err.message));
    staffApi.getAcademicStructure().then(({ sessions }) => setSessions(sessions || [])).catch(() => {});
  }, []);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 3500);
  }

  async function saveSettings(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      apply(await staffApi.saveAdmissionSetup(settings));
      flash("Admission settings saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function startEdit(p) {
    setEditing(p.id);
    const jamb = [...p.jambSubjects].sort((a, b) => (a === data.lists.jambEnglish ? -1 : b === data.lists.jambEnglish ? 1 : 0));
    setDraft({
      degreeAwarded: p.degreeAwarded || "",
      acceptingApplications: p.acceptingApplications,
      jambCutoff: p.jambCutoff ?? "",
      entranceExamCutoff: p.entranceExamCutoff ?? "",
      waecSubjects: [0, 1, 2, 3, 4].map((i) => p.waecSubjects[i] || ""),
      jambSubjects: [0, 1, 2, 3].map((i) => jamb[i] || (i === 0 ? data.lists.jambEnglish : "")),
    });
  }

  async function saveProgramme(id) {
    setBusy(true);
    setError(null);
    try {
      apply(await staffApi.saveProgrammeAdmission(id, draft));
      setEditing(null);
      flash("Programme saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const link = data ? `${window.location.origin}/apply/${data.settings.shortName}` : "";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  }

  const openCount = data?.programmes.filter((p) => p.acceptingApplications).length || 0;

  return (
    <CollapsibleSection
      title={part === "programmes" ? `Programmes & pass marks${data ? ` (${data.programmes.length})` : ""}` : "Admission setup"}
      subtitle={
        part === "programmes"
          ? "Per programme: the degree awarded, required WAEC and JAMB subjects, JAMB cut-off, and the entrance test pass mark that decides who passes."
          : "The portal link for intending students, the application period and fee, and the general eligibility rules."
      }
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!data || !settings ? (
        <p className="dash-sub">Loading…</p>
      ) : (
        <>
          {part === "settings" && (<>
          <div className="admission-link">
            <div>
              <strong>Link to send to intending students</strong>
              <div className="dash-sub" style={{ marginBottom: 0 }}>
                No matric number needed — they create an account with their email, apply, and come back here to track their status.
              </div>
            </div>
            <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
              <input readOnly value={link} onFocus={(e) => e.target.select()} style={{ minWidth: 280, flex: 1 }} />
              <button type="button" className="btn" onClick={copyLink}>{copied ? "Copied" : "Copy link"}</button>
              <a className="btn" href={link} target="_blank" rel="noreferrer">Open</a>
            </div>
            <div className="dash-sub" style={{ marginBottom: 0 }}>
              Status: <strong>{settings.applicationsOpen ? "Open" : "Closed"}</strong> · {openCount} programme{openCount === 1 ? "" : "s"} accepting applications
            </div>
          </div>

          <Disclosure title="Application period, fee and eligibility rules" defaultOpen>
            <form onSubmit={saveSettings}>
              <div className="fee-grid">
                <label className="fee-field">
                  <span>Admission session</span>
                  <select value={settings.applicationSessionId} onChange={(e) => setSettings({ ...settings, applicationSessionId: e.target.value })}>
                    <option value="">Choose…</option>
                    {sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
                  </select>
                </label>
                <label className="fee-field">
                  <span>Closing date (optional)</span>
                  <input type="date" value={settings.applicationCloseDate} onChange={(e) => setSettings({ ...settings, applicationCloseDate: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Application fee (blank = free)</span>
                  <input type="number" min="0" step="0.01" placeholder="Not set" value={settings.applicationFee} onChange={(e) => setSettings({ ...settings, applicationFee: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Minimum WAEC grade in each required subject</span>
                  <select value={settings.minWaecGrade} onChange={(e) => setSettings({ ...settings, minWaecGrade: e.target.value })}>
                    {data.lists.waecGrades.map((g) => <option key={g}>{g}</option>)}
                  </select>
                </label>
                <label className="fee-field">
                  <span>WAEC sittings allowed</span>
                  <select value={settings.maxWaecSittings} onChange={(e) => setSettings({ ...settings, maxWaecSittings: Number(e.target.value) })}>
                    <option value={1}>One sitting only</option>
                    <option value={2}>Up to two sittings</option>
                  </select>
                </label>
                <label className="fee-field">
                  <span>JAMB cut-off (university-wide, out of 400)</span>
                  <input type="number" min="0" max="400" placeholder="No cut-off" value={settings.jambCutoff} onChange={(e) => setSettings({ ...settings, jambCutoff: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Minimum age</span>
                  <input type="number" min="10" max="60" placeholder="No minimum" value={settings.minAge} onChange={(e) => setSettings({ ...settings, minAge: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Entrance test — scores out of</span>
                  <input type="number" min="1" max="1000" value={settings.entranceExamMaxScore} onChange={(e) => setSettings({ ...settings, entranceExamMaxScore: e.target.value })} />
                </label>
              </div>
              <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
                <input type="checkbox" checked={settings.applicationsOpen} onChange={(e) => setSettings({ ...settings, applicationsOpen: e.target.checked })} />
                <strong>Applications are open</strong>
              </label>
              <button className="btn primary" type="submit" disabled={busy}>Save settings</button>
            </form>
          </Disclosure>

          </>)}

          {part === "programmes" && (<>
            <p className="dash-sub">
              Each programme needs its degree name, 5 required WAEC subjects and 4 required JAMB subjects (including {data.lists.jambEnglish}) before it can accept applications.
              Its own JAMB cut-off overrides the university-wide one. The pass mark is out of {settings.entranceExamMaxScore} and applies to that programme's entrance test.
            </p>
            <div style={{ overflow: "auto", maxHeight: 520, border: "1px solid var(--border)", borderRadius: 8 }}>
              <table className="data-table">
                <thead style={{ position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
                  <tr>
                    <th>Programme</th>
                    <th>Degree awarded</th>
                    <th>Required subjects</th>
                    <th>JAMB cut-off / pass mark</th>
                    <th>Applications</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.programmes.map((p) => [
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{p.departmentName} · {p.durationYears} yrs</div>
                      </td>
                      <td>{p.degreeAwarded || <span className="dash-sub">Not set</span>}</td>
                      <td className="dash-sub" style={{ fontSize: 12.5 }}>
                        WAEC: {p.waecSubjects.length ? p.waecSubjects.join(", ") : "not set"}
                        <br />JAMB: {p.jambSubjects.length ? p.jambSubjects.join(", ") : "not set"}
                      </td>
                      <td className="dash-sub" style={{ fontSize: 12.5 }}>
                        JAMB: {p.jambCutoff ?? (settings.jambCutoff || "—")}
                        <br />Pass mark: <strong style={{ color: "var(--ink)" }}>{p.entranceExamCutoff ?? "not set"}</strong>
                      </td>
                      <td>
                        <strong style={{ color: p.acceptingApplications ? "#2f7d4f" : "var(--ink-soft)" }}>{p.acceptingApplications ? "Open" : "Closed"}</strong>
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{p.submittedCount} submitted</div>
                      </td>
                      <td>
                        <button type="button" className={`btn tiny${editing === p.id ? " primary" : ""}`} onClick={() => (editing === p.id ? setEditing(null) : startEdit(p))}>
                          {editing === p.id ? "Close" : "Edit"}
                        </button>
                      </td>
                    </tr>,
                    editing === p.id && draft && (
                      <tr key={`${p.id}-edit`} className="data-table-subrow">
                        <td colSpan={6}>
                          <div className="fee-grid">
                            <label className="fee-field">
                              <span>Degree awarded</span>
                              <input value={draft.degreeAwarded} placeholder={`e.g. B.Sc. ${p.name}`} onChange={(e) => setDraft({ ...draft, degreeAwarded: e.target.value })} />
                            </label>
                            <label className="fee-field">
                              <span>JAMB cut-off for this programme (blank = university-wide)</span>
                              <input type="number" min="0" max="400" value={draft.jambCutoff} onChange={(e) => setDraft({ ...draft, jambCutoff: e.target.value })} />
                            </label>
                            <label className="fee-field">
                              <span>Entrance test pass mark (out of {settings.entranceExamMaxScore})</span>
                              <input type="number" min="0" step="0.5" value={draft.entranceExamCutoff} onChange={(e) => setDraft({ ...draft, entranceExamCutoff: e.target.value })} />
                            </label>
                          </div>
                          <div className="fee-grid" style={{ marginTop: 10 }}>
                            {draft.waecSubjects.map((subj, i) => (
                              <label key={`w${i}`} className="fee-field">
                                <span>WAEC subject {i + 1}</span>
                                <select value={subj} onChange={(e) => setDraft({ ...draft, waecSubjects: draft.waecSubjects.map((x, k) => (k === i ? e.target.value : x)) })}>
                                  <option value="">Choose…</option>
                                  {data.lists.waecSubjects.map((s) => (
                                    <option key={s} value={s} disabled={s !== subj && draft.waecSubjects.includes(s)}>{s}</option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </div>
                          <div className="fee-grid" style={{ marginTop: 10 }}>
                            {draft.jambSubjects.map((subj, i) => (
                              <label key={`j${i}`} className="fee-field">
                                <span>JAMB subject {i + 1}{i === 0 ? " (compulsory)" : ""}</span>
                                <select
                                  value={subj}
                                  disabled={i === 0}
                                  onChange={(e) => setDraft({ ...draft, jambSubjects: draft.jambSubjects.map((x, k) => (k === i ? e.target.value : x)) })}
                                >
                                  <option value="">Choose…</option>
                                  {data.lists.jambSubjects.map((s) => (
                                    <option key={s} value={s} disabled={s !== subj && draft.jambSubjects.includes(s)}>{s}</option>
                                  ))}
                                </select>
                              </label>
                            ))}
                          </div>
                          <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
                            <input type="checkbox" checked={draft.acceptingApplications} onChange={(e) => setDraft({ ...draft, acceptingApplications: e.target.checked })} />
                            Accepting applications
                          </label>
                          <button type="button" className="btn primary" disabled={busy} onClick={() => saveProgramme(p.id)}>Save programme</button>
                        </td>
                      </tr>
                    ),
                  ])}
                  {data.programmes.length === 0 && (
                    <tr><td colSpan={6} className="data-table-empty">No programmes yet — HODs create programmes for their departments.</td></tr>
                  )}
                </tbody>
              </table>
            </div>
          </>)}
        </>
      )}
    </CollapsibleSection>
  );
}
