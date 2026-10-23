import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import Disclosure from "./Disclosure.jsx";
import ShareAdvert from "./ShareAdvert.jsx";

// Admissions setup (Admissions HOD, 2026-09-29): the link to send to
// intending students, whether applications are open, the admission
// session and closing date, the application fee, eligibility rules, and
// per programme the degree awarded, required WAEC/JAMB subjects and
// cut-offs. See server routes/admissionSetup.js.

// part="settings": portal link, application period, fee, general rules.
// part="programmes": per programme degree, subjects, JAMB cut-off and the
// entrance test pass mark.
// Must match the theme list in server routes/admissionSetup.js and the
// .theme-* rules in pages/Apply.css.
const PORTAL_COLOURS = [
  { key: "crimson", label: "Crimson", accent: "#a51c30", deep: "#6e0f1e" },
  { key: "navy", label: "Navy", accent: "#1f3a68", deep: "#0f2245" },
  { key: "green", label: "Forest green", accent: "#1e5b3a", deep: "#0f3a24" },
  { key: "purple", label: "Royal purple", accent: "#4b2e83", deep: "#2c1a52" },
  { key: "teal", label: "Teal", accent: "#0e6e6e", deep: "#074545" },
  { key: "orange", label: "Burnt orange", accent: "#b5520a", deep: "#6b3205" },
];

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
  const [showNew, setShowNew] = useState(false);
  const [newProg, setNewProg] = useState({ name: "", departmentId: "", level: "undergraduate", durationYears: "", degreeAwarded: "" });
  const [levelFilter, setLevelFilter] = useState("all");
  const [readyKey, setReadyKey] = useState(0); // reloads the "Ready to admit?" checklist after a save

  function apply(res) {
    setData(res);
    setSettings({
      ...res.settings,
      applicationFee: res.settings.applicationFee ?? "",
      applicationFeePostgraduate: res.settings.applicationFeePostgraduate ?? "",
      jambCutoff: res.settings.jambCutoff ?? "",
      minAge: res.settings.minAge ?? "",
      applicationCloseDate: res.settings.applicationCloseDate ?? "",
      applicationSessionId: res.settings.applicationSessionId ?? "",
      portalTheme: res.settings.portalTheme || "crimson",
      contactPhone: res.settings.contactPhone || "",
      contactEmail: res.settings.contactEmail || "",
      contactAddress: res.settings.contactAddress || "",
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
      setReadyKey((k) => k + 1);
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
      name: p.name,
      departmentId: p.departmentId || "",
      level: p.level || "undergraduate",
      minDegreeClass: p.minDegreeClass || "",
      minCgpa: p.minCgpa ?? "",
      minCgpaScale: p.minCgpaScale || 5,
      durationYears: p.durationYears ?? "",
      degreeAwarded: p.degreeAwarded || "",
      acceptingApplications: p.acceptingApplications,
      jambCutoff: p.jambCutoff ?? "",
      entranceExamCutoff: p.entranceExamCutoff ?? "",
      noEntranceTest: !!p.noEntranceTest,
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

  // Programme creation sits with the Admissions HOD (2026-10-04): name,
  // department, level and duration; the requirements are then set in Edit.
  async function createProgramme(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await staffApi.createAdmissionProgramme(newProg);
      apply(res);
      setShowNew(false);
      flash(`"${newProg.name.trim()}" created. Now set its entry requirements and pass mark.`);
      setNewProg({ name: "", departmentId: "", level: newProg.level, durationYears: "", degreeAwarded: "" });
      const created = res.programmes.find((x) => x.id === res.createdId);
      if (created) {
        setLevelFilter("all");
        openEditor(created, res.lists.jambEnglish);
      }
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Same as startEdit, but usable straight after creating (before the
  // freshly loaded data has reached this render).
  function openEditor(p, jambEnglish) {
    setEditing(p.id);
    setDraft({
      name: p.name,
      departmentId: p.departmentId || "",
      level: p.level || "undergraduate",
      minDegreeClass: p.minDegreeClass || "",
      minCgpa: p.minCgpa ?? "",
      minCgpaScale: p.minCgpaScale || 5,
      durationYears: p.durationYears ?? "",
      degreeAwarded: p.degreeAwarded || "",
      acceptingApplications: p.acceptingApplications,
      jambCutoff: p.jambCutoff ?? "",
      entranceExamCutoff: p.entranceExamCutoff ?? "",
      noEntranceTest: !!p.noEntranceTest,
      waecSubjects: [0, 1, 2, 3, 4].map((i) => p.waecSubjects[i] || ""),
      jambSubjects: [0, 1, 2, 3].map((i) => (i === 0 ? jambEnglish : "")),
    });
  }

  async function deleteProgramme(p) {
    if (!window.confirm(`Delete "${p.name}"? This can't be undone.`)) return;
    setBusy(true);
    setError(null);
    try {
      apply(await staffApi.deleteAdmissionProgramme(p.id));
      setEditing(null);
      flash(`"${p.name}" deleted.`);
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
          ? "Create every programme here: its department, undergraduate or postgraduate, and duration. Then set its entry requirements and the entrance test pass mark that decides who passes."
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
          <ReadyToAdmit reloadKey={readyKey} />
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
            <ShareAdvert link={link} institutionName={data.institutionName || settings.shortName} closeDate={settings.applicationCloseDate} />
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
                  <span>Undergraduate application fee (blank = free)</span>
                  <input type="number" min="0" step="0.01" placeholder="Not set" value={settings.applicationFee} onChange={(e) => setSettings({ ...settings, applicationFee: e.target.value })} />
                </label>
                <label className="fee-field">
                  <span>Postgraduate application fee (blank = free)</span>
                  <input type="number" min="0" step="0.01" placeholder="Not set" value={settings.applicationFeePostgraduate} onChange={(e) => setSettings({ ...settings, applicationFeePostgraduate: e.target.value })} />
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
              <fieldset className="portal-contact">
                <legend>Contact details on the portal</legend>
                <div className="fee-grid">
                  <label className="fee-field">
                    <span>Phone number(s)</span>
                    <input type="tel" maxLength={120} placeholder="e.g. 0803 123 4567, 0812 765 4321" value={settings.contactPhone} onChange={(e) => setSettings({ ...settings, contactPhone: e.target.value })} />
                  </label>
                  <label className="fee-field">
                    <span>Email address</span>
                    <input type="email" maxLength={160} placeholder="e.g. admissions@university.edu.ng" value={settings.contactEmail} onChange={(e) => setSettings({ ...settings, contactEmail: e.target.value })} />
                  </label>
                </div>
                <label className="fee-field">
                  <span>Address</span>
                  <textarea rows={2} maxLength={300} placeholder="e.g. Admissions Office, Senate Building, PMB 211, Uburu, Ebonyi State" value={settings.contactAddress} onChange={(e) => setSettings({ ...settings, contactAddress: e.target.value })} />
                </label>
                <span className="dash-sub" style={{ display: "block", marginBottom: 0 }}>
                  Shown to applicants on the portal so they can reach the Admissions Office. Leave a box empty to hide it.
                </span>
              </fieldset>
              <fieldset className="portal-colours">
                <legend>Application portal colour</legend>
                {PORTAL_COLOURS.map((c) => (
                  <label key={c.key} className={settings.portalTheme === c.key ? "on" : ""}>
                    <input type="radio" name="portalTheme" value={c.key} checked={settings.portalTheme === c.key} onChange={() => setSettings({ ...settings, portalTheme: c.key })} />
                    <span className="portal-swatch" style={{ background: `linear-gradient(135deg, ${c.deep} 0 50%, ${c.accent} 50% 100%)` }} />
                    {c.label}
                  </label>
                ))}
                <span className="dash-sub" style={{ display: "block", width: "100%", marginBottom: 0 }}>
                  Used for the welcome panel, buttons and programme adverts on the portal. Open the portal link to see it after saving.
                </span>
              </fieldset>
              <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
                <input type="checkbox" checked={settings.applicationsOpen} onChange={(e) => setSettings({ ...settings, applicationsOpen: e.target.checked })} />
                <strong>Applications are open</strong>
              </label>
              <button className="btn primary" type="submit" disabled={busy}>Save settings</button>
            </form>
          </Disclosure>

          </>)}

          {part === "programmes" && (<>
            <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
              <button type="button" className={`btn${showNew ? "" : " primary"}`} onClick={() => setShowNew((v) => !v)}>
                {showNew ? "Cancel" : "+ New programme"}
              </button>
              {[["all", "All"], ["undergraduate", "Undergraduate"], ["postgraduate", "Postgraduate"]].map(([k, l]) => (
                <button key={k} type="button" className={`btn tiny${levelFilter === k ? " primary" : ""}`} onClick={() => setLevelFilter(k)}>
                  {l} · {k === "all" ? data.programmes.length : data.programmes.filter((p) => (p.level || "undergraduate") === k).length}
                </button>
              ))}
            </div>
            {showNew && (
              <form onSubmit={createProgramme} className="admission-newprog">
                <div className="fee-grid">
                  <label className="fee-field">
                    <span>Programme name</span>
                    <input required value={newProg.name} placeholder="e.g. Biochemistry" onChange={(e) => setNewProg({ ...newProg, name: e.target.value })} />
                  </label>
                  <label className="fee-field">
                    <span>Department</span>
                    <select required value={newProg.departmentId} onChange={(e) => setNewProg({ ...newProg, departmentId: e.target.value })}>
                      <option value="">Choose…</option>
                      {(data.departments || []).map((d) => (
                        <option key={d.id} value={d.id}>{d.name}{d.facultyName ? ` (${d.facultyName})` : ""}</option>
                      ))}
                    </select>
                  </label>
                  <label className="fee-field">
                    <span>Level</span>
                    <select value={newProg.level} onChange={(e) => setNewProg({ ...newProg, level: e.target.value })}>
                      <option value="undergraduate">Undergraduate</option>
                      <option value="postgraduate">Postgraduate</option>
                    </select>
                  </label>
                  <label className="fee-field">
                    <span>Duration (years){newProg.level === "postgraduate" ? " — usually 1 to 2" : " — usually 4 to 6"}</span>
                    <input required type="number" min="1" max="10" step="1" value={newProg.durationYears} onChange={(e) => setNewProg({ ...newProg, durationYears: e.target.value })} />
                  </label>
                  <label className="fee-field">
                    <span>Degree awarded (optional now)</span>
                    <input value={newProg.degreeAwarded} placeholder={newProg.level === "postgraduate" ? "e.g. M.Sc. Biochemistry" : "e.g. B.Sc. Biochemistry"} onChange={(e) => setNewProg({ ...newProg, degreeAwarded: e.target.value })} />
                  </label>
                </div>
                <button className="btn primary" type="submit" disabled={busy} style={{ marginTop: 10 }}>{busy ? "Creating…" : "Create programme"}</button>
              </form>
            )}
            <p className="dash-sub">
              Each programme needs its degree name, 5 required WAEC subjects and 4 required JAMB subjects (including {data.lists.jambEnglish}) before it can accept applications.
              Its own JAMB cut-off overrides the university-wide one. The pass mark is out of {settings.entranceExamMaxScore} and applies to that programme's entrance test. Tick "No entrance test" in Edit for a programme that admits on the other rules alone.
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
                  {data.programmes.filter((p) => levelFilter === "all" || (p.level || "undergraduate") === levelFilter).map((p) => [
                    <tr key={p.id}>
                      <td>
                        {p.name}
                        <div className="dash-sub" style={{ marginBottom: 0 }}>{p.departmentName} · {p.durationYears} yrs · {p.level === "postgraduate" ? "Postgraduate" : "Undergraduate"}</div>
                      </td>
                      <td>{p.degreeAwarded || <span className="dash-sub">Not set</span>}</td>
                      <td className="dash-sub" style={{ fontSize: 12.5 }}>
                        {p.level === "postgraduate" ? (
                          <>
                            Min. degree: {(data.lists.degreeClasses || []).find((c) => c.key === p.minDegreeClass)?.label || "not set"}
                            <br />Min. CGPA: {p.minCgpa != null ? `${Number(p.minCgpa).toFixed(2)} / ${p.minCgpaScale}.0` : "not set"}
                          </>
                        ) : (
                          <>
                            WAEC: {p.waecSubjects.length ? p.waecSubjects.join(", ") : "not set"}
                            <br />JAMB: {p.jambSubjects.length ? p.jambSubjects.join(", ") : "not set"}
                          </>
                        )}
                      </td>
                      <td className="dash-sub" style={{ fontSize: 12.5 }}>
                        {p.level !== "postgraduate" && (<>JAMB: {p.jambCutoff ?? (settings.jambCutoff || "—")}<br /></>)}{p.noEntranceTest ? <strong style={{ color: "var(--ink)" }}>No entrance test</strong> : <>Pass mark: <strong style={{ color: "var(--ink)" }}>{p.entranceExamCutoff ?? "not set"}</strong></>}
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
                              <span>Programme name</span>
                              <input value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
                            </label>
                            <label className="fee-field">
                              <span>Department</span>
                              <select value={draft.departmentId} onChange={(e) => setDraft({ ...draft, departmentId: e.target.value })}>
                                {(data.departments || []).map((d) => (
                                  <option key={d.id} value={d.id}>{d.name}{d.facultyName ? ` (${d.facultyName})` : ""}</option>
                                ))}
                              </select>
                            </label>
                            <label className="fee-field">
                              <span>Level</span>
                              <select value={draft.level} onChange={(e) => setDraft({ ...draft, level: e.target.value })}>
                                <option value="undergraduate">Undergraduate</option>
                                <option value="postgraduate">Postgraduate</option>
                              </select>
                            </label>
                            <label className="fee-field">
                              <span>Duration (years){draft.level === "postgraduate" ? " — postgraduate is usually 1 to 2" : ""}</span>
                              <input type="number" min="1" max="10" step="1" value={draft.durationYears} onChange={(e) => setDraft({ ...draft, durationYears: e.target.value })} />
                            </label>
                            <label className="fee-field">
                              <span>Degree awarded</span>
                              <input value={draft.degreeAwarded} placeholder={`e.g. B.Sc. ${p.name}`} onChange={(e) => setDraft({ ...draft, degreeAwarded: e.target.value })} />
                            </label>
                            {draft.level !== "postgraduate" && (
                              <label className="fee-field">
                                <span>JAMB cut-off for this programme (blank = university-wide)</span>
                                <input type="number" min="0" max="400" value={draft.jambCutoff} onChange={(e) => setDraft({ ...draft, jambCutoff: e.target.value })} />
                              </label>
                            )}
                            {draft.level === "postgraduate" && (
                              <>
                                <label className="fee-field">
                                  <span>Minimum first-degree class</span>
                                  <select value={draft.minDegreeClass} onChange={(e) => setDraft({ ...draft, minDegreeClass: e.target.value })}>
                                    <option value="">Choose…</option>
                                    {(data.lists.degreeClasses || []).map((c) => <option key={c.key} value={c.key}>{c.label}</option>)}
                                  </select>
                                </label>
                                <label className="fee-field">
                                  <span>Minimum CGPA</span>
                                  <input type="number" min="0" max={draft.minCgpaScale} step="0.01" value={draft.minCgpa} onChange={(e) => setDraft({ ...draft, minCgpa: e.target.value })} />
                                </label>
                                <label className="fee-field">
                                  <span>CGPA scale</span>
                                  <select value={draft.minCgpaScale} onChange={(e) => setDraft({ ...draft, minCgpaScale: Number(e.target.value) })}>
                                    <option value={5}>Out of 5.0</option>
                                    <option value={4}>Out of 4.0</option>
                                  </select>
                                </label>
                              </>
                            )}
                            {!draft.noEntranceTest && (
                              <label className="fee-field">
                                <span>Entrance test pass mark (out of {settings.entranceExamMaxScore})</span>
                                <input type="number" min="0" step="0.5" value={draft.entranceExamCutoff} onChange={(e) => setDraft({ ...draft, entranceExamCutoff: e.target.value })} />
                              </label>
                            )}
                          </div>
                          {draft.level !== "postgraduate" && (<>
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
                          </>)}
                          <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0 0" }}>
                            <input type="checkbox" checked={draft.noEntranceTest} onChange={(e) => setDraft({ ...draft, noEntranceTest: e.target.checked })} />
                            No entrance test — applicants who meet the rules above qualify without a test
                          </label>
                          <label style={{ display: "flex", alignItems: "center", gap: 8, margin: "12px 0" }}>
                            <input type="checkbox" checked={draft.acceptingApplications} onChange={(e) => setDraft({ ...draft, acceptingApplications: e.target.checked })} />
                            Accepting applications
                          </label>
                          <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                            <button type="button" className="btn primary" disabled={busy} onClick={() => saveProgramme(p.id)}>Save programme</button>
                            {p.submittedCount === 0 && (
                              <button type="button" className="btn" disabled={busy} onClick={() => deleteProgramme(p)}>Delete programme</button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ),
                  ])}
                  {data.programmes.length === 0 && (
                    <tr><td colSpan={6} className="data-table-empty">No programmes yet — create the first one with “+ New programme”.</td></tr>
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

// "Ready to admit?" (2026-10-21): one list of everything admission needs, wherever it is set, with who sets it,
// plus the three fees an applicant pays and the steps from offer to matric number. Read-only.
function money(amount, currency) {
  if (amount == null) return "not set";
  return `${currency} ${Number(amount).toLocaleString()}`;
}

function ReadyToAdmit({ reloadKey }) {
  const [r, setR] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    staffApi.getAdmissionReadiness().then(setR).catch((err) => setError(err.message));
  }, [reloadKey]);
  if (error) return <p className="dash-error">{error}</p>;
  if (!r) return null;
  const cur = r.fees.currency;
  const missing = r.items.filter((i) => !i.ok && !i.optional).length;
  return (
    <Disclosure title={r.ready ? "Ready to admit ✓ — everything admission needs is set" : `Ready to admit? ${missing} thing${missing === 1 ? "" : "s"} still to set`} defaultOpen={!r.ready}>
      <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 12px" }}>
        {r.items.map((i) => (
          <li key={i.key} style={{ display: "flex", gap: 8, padding: "3px 0" }}>
            <span aria-hidden="true" style={{ width: 18, color: i.ok ? "var(--ok, #1e7d3a)" : i.optional ? "var(--muted, #888)" : "var(--danger, #b42318)" }}>
              {i.ok ? "✓" : i.optional ? "–" : "✗"}
            </span>
            <span>
              <strong>{i.label}</strong>{i.optional ? " (optional)" : ""}: {i.detail}
              {!i.ok && <span className="dash-sub" style={{ display: "block", margin: 0 }}>Set by: {i.who}</span>}
            </span>
          </li>
        ))}
      </ul>
      <strong>What an applicant pays</strong>
      <ol style={{ margin: "4px 0 12px", paddingLeft: 20 }}>
        <li>
          Application fee, when applying:{" "}
          {r.fees.applicationFee == null ? "none" : money(r.fees.applicationFee, cur)}
          {r.fees.applicationFeePostgraduate != null ? ` (postgraduate ${money(r.fees.applicationFeePostgraduate, cur)})` : ""}
        </li>
        <li>Acceptance fee, after accepting an offer: {money(r.fees.acceptanceFee, cur)}</li>
        <li>
          School fees (first year), after the acceptance fee:{" "}
          {r.fees.schoolFees.filter((f) => f.level === 100).length === 0
            ? "not set"
            : r.fees.schoolFees.filter((f) => f.level === 100).map((f) => `${f.departmentName} ${money(f.amount, cur)}`).join(" · ")}
        </li>
      </ol>
      <strong>From offer to matric number</strong>
      <ol style={{ margin: "4px 0 0", paddingLeft: 20 }}>
        <li>{r.steps.offersNeedRegistrar ? "Admissions office approves applicants; the Registrar sends the offers." : "Admissions office approves applicants; the offers go out at once."}</li>
        <li>The applicant accepts in the applicant portal and uploads the two receipts.</li>
        <li>Accounts confirms each receipt.</li>
        <li>{r.steps.hodApproval ? "The department HOD approves and the matric number is issued." : "The matric number is issued automatically."}</li>
      </ol>
      <p className="dash-sub" style={{ marginTop: 6 }}>Who approves is set by the Institution admin under Settings → Who approves admission.</p>
    </Disclosure>
  );
}
