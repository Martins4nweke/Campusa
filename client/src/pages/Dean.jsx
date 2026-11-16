import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import SubjectResultsInbox from "../components/SubjectResultsInbox.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import ResultsPanel from "../components/ResultsPanel.jsx";
import CollapsibleSection from "../components/CollapsibleSection.jsx";
import StaffActivityPanel from "../components/StaffActivityPanel.jsx";
import OfficeTabs, { TodoBox, useOfficeTab, NothingWaiting } from "../components/OfficeTabs.jsx";
import LectureDelivery from "../components/LectureDelivery.jsx"; // lecture delivery part 2 (2026-11-16)
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Dean dashboard (see PLATFORM_BLUEPRINT.md §3/§5, Phase 4) — same
// shape as Hod.jsx, one tier up: read-only oversight across every
// Department in the Dean's Faculty, plus the Dean leg of the
// results-approval chain. Unlike HOD, Dean assignment isn't self-serve
// here — the Institution Coordinator sets it (faculties.dean_staff_id
// via /institution-admin/faculties/:id), so there's no promote form on
// this page.
export default function Dean() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [myFaculties, setMyFaculties] = useState([]);
  const [facultyId, setFacultyId] = useState("");
  const [overview, setOverview] = useState(null);
  const [queue, setQueue] = useState([]);
  const [nameFilter, setNameFilter] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [decisionNotes, setDecisionNotes] = useState({});

  // Graduation declaration (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6).
  const [graduationCandidates, setGraduationCandidates] = useState([]);
  const [graduationReturned, setGraduationReturned] = useState([]);
  // Tabs (2026-10-21): one group of sections at a time.
  const [tab, setTab] = useOfficeTab("dean", ["todo", "results", "graduation", "staff", "delivery", "faculty", "settings"], "todo");

  // Dean's batch "Declare" action (see DECISIONS.md "Dean declares +
  // stamps seal — Option 2") — separate from the per-course approve
  // above: batches a Department+Level+Session group of already-approved
  // ('pending_registrar') courses in one action once the whole group is
  // through.
  const [declareQueue, setDeclareQueue] = useState([]);

  // Faculty Seal (see schema.sql "Departmental Seal (HOD) / Faculty Seal
  // (Dean)", 2026-09-29) — one image per faculty, stamped onto a
  // course's snapshot the moment this Dean approves it.
  const [seal, setSeal] = useState(null);
  const [sealUploading, setSealUploading] = useState(false);

  // Bulk Result Sheet download (2026-09-29, "for faculty for each
  // department, level by level and so on") — department is optional
  // here (blank = every department in the faculty, department by
  // department, level by level); session/level are also optional.
  const [sessions, setSessions] = useState([]);
  const [bulkFilters, setBulkFilters] = useState({ departmentId: "", academicSessionId: "", level: "" });
  const [bulkBusy, setBulkBusy] = useState(false);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    staffApi
      .deanMyFaculties()
      .then(({ faculties }) => {
        setMyFaculties(faculties);
        if (faculties[0]) setFacultyId(faculties[0].id);
      })
      .catch((err) => setError(err.message));
    staffApi
      .getAcademicStructure()
      .then(({ sessions }) => setSessions(sessions))
      .catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function downloadBulkResultSheets() {
    if (!facultyId) return;
    setError(null);
    setBulkBusy(true);
    try {
      await staffApi.deanDownloadBulkResultSheets(facultyId, bulkFilters);
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkBusy(false);
    }
  }

  function refresh(fId, name) {
    if (!fId) return;
    staffApi.deanOverview(fId, name).then(setOverview).catch((err) => setError(err.message));
    staffApi.deanResultsQueue(fId).then(({ courses }) => setQueue(courses)).catch((err) => setError(err.message));
    staffApi.deanGraduationCandidates(fId).then(({ candidates }) => setGraduationCandidates(candidates)).catch((err) => setError(err.message));
    staffApi.deanGraduationReturned(fId).then(({ declarations }) => setGraduationReturned(declarations)).catch((err) => setError(err.message));
    staffApi.deanDeclareQueue(fId).then(({ groups }) => setDeclareQueue(groups)).catch((err) => setError(err.message));
    staffApi.getFacultySeal(fId).then(({ seal }) => setSeal(seal)).catch(() => setSeal(null));
  }

  useEffect(() => {
    refresh(facultyId, nameFilter);
  }, [facultyId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function uploadSeal(file) {
    if (!file || !facultyId) return;
    setError(null);
    setSealUploading(true);
    try {
      const { seal } = await staffApi.uploadFacultySeal(facultyId, file);
      setSeal(seal);
      flash("Faculty seal uploaded — it will be stamped on results you approve from now on.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSealUploading(false);
    }
  }

  async function removeSeal() {
    if (!facultyId) return;
    setError(null);
    try {
      await staffApi.removeFacultySeal(facultyId);
      setSeal(null);
      flash("Removed.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function decide(courseId, approve) {
    setError(null);
    try {
      await staffApi.deanDecideResults(courseId, approve, decisionNotes[courseId] || "");
      flash(approve ? "Approved — forwarded straight to Registrar/VC." : "Returned to HOD.");
      refresh(facultyId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  async function declare(group) {
    setError(null);
    try {
      const { declaredCourseIds } = await staffApi.deanDeclare(group.department_id, group.academic_session_id);
      flash(`Declared ${declaredCourseIds.length} course result(s) for ${group.department_name}, ${group.session_name || "unassigned session"} (every level) — forwarded to Registrar/VC.`);
      refresh(facultyId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  async function declareGraduation(studentId) {
    setError(null);
    try {
      await staffApi.deanDeclareGraduation(facultyId, studentId);
      flash("Declared — forwarded to Registrar/VC for ratification.");
      refresh(facultyId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
        <StaffNav />
        <div className="dash-header-right">
          <span className="dash-sub" style={{ marginBottom: 0 }}>{staff?.fullName}</span>
          <button className="btn tiny" onClick={() => { clearSession(); navigate("/staff/login"); }}>Sign out</button>
        </div>
      </header>

      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}
        {tab === "results" && <SubjectResultsInbox />}

        {myFaculties.length === 0 ? (
          <p className="dash-sub">You aren't the dean of any faculty yet — your institution coordinator assigns this.</p>
        ) : (
          <>
            {myFaculties.length > 1 && (
            <div className="card builder-card">
              <span className="eyebrow">Your faculties</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {myFaculties.map((f) => (
                  <button key={f.id} className={`btn tiny${f.id === facultyId ? " primary" : ""}`} onClick={() => setFacultyId(f.id)}>
                    {f.short_code} — {f.name}
                  </button>
                ))}
              </div>
            </div>
            )}
            <TodoBox
              items={[
                { label: `result${queue.length === 1 ? "" : "s"} to approve`, count: queue.length, tab: "todo" },
                { label: `ready to declare`, count: declareQueue.length, tab: "todo" },
                { label: `graduation candidate${graduationCandidates.length === 1 ? "" : "s"}`, count: graduationCandidates.length, tab: "graduation" },
                { label: `returned by Registrar/VC`, count: graduationReturned.length, tab: "graduation" },
              ]}
              onGo={setTab}
            />
            <OfficeTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { key: "todo", label: "To do", count: queue.length + declareQueue.length },
                { key: "results", label: "Results" },
                { key: "graduation", label: "Graduation", count: graduationCandidates.length + graduationReturned.length },
                { key: "staff", label: "Staff activity" },
                { key: "delivery", label: "Lecture delivery" },
                { key: "faculty", label: "Faculty" },
                { key: "settings", label: "Settings" },
              ]}
            />

            {tab === "settings" && (
            <CollapsibleSection title="Faculty seal">
              <p className="dash-sub">
                Uploaded here, it's automatically snapshotted onto a course's record the moment you approve its results —
                a permanent "approved under this seal" marker, ready for wherever it needs to show up on a document later
                (e.g. the transcript). PNG or JPEG only; uploading again replaces it.
              </p>
              <div className="question-row" style={{ alignItems: "center", gap: 12 }}>
                {seal?.url ? (
                  <img src={seal.url} alt="Faculty seal" style={{ height: 60, maxWidth: 160, objectFit: "contain", background: "#fff", border: "1px solid var(--border)", borderRadius: 4 }} />
                ) : (
                  <span className="dash-sub" style={{ width: 160 }}>Not uploaded</span>
                )}
                <input
                  type="file"
                  accept="image/png,image/jpeg"
                  style={{ maxWidth: 220 }}
                  disabled={sealUploading}
                  onChange={(e) => uploadSeal(e.target.files[0])}
                />
                {seal && <button className="btn tiny" onClick={removeSeal}>Remove</button>}
              </div>
            </CollapsibleSection>
            )}

            {tab === "results" && (
            <CollapsibleSection title="Bulk download result sheets">
              <p className="dash-sub">
                One combined, stamped PDF — leave Department blank to bundle every department in this faculty, department by
                department, level by level. Narrow further with a session and/or level, or leave both blank for everything.
              </p>
              <div className="question-row" style={{ alignItems: "center", gap: 12, flexWrap: "wrap" }}>
                <select
                  value={bulkFilters.departmentId}
                  onChange={(e) => setBulkFilters((prev) => ({ ...prev, departmentId: e.target.value }))}
                >
                  <option value="">All departments</option>
                  {(overview?.departments || []).map((d) => (
                    <option key={d.id} value={d.id}>{d.short_code} — {d.name}</option>
                  ))}
                </select>
                <select
                  value={bulkFilters.academicSessionId}
                  onChange={(e) => setBulkFilters((prev) => ({ ...prev, academicSessionId: e.target.value }))}
                >
                  <option value="">All sessions</option>
                  {sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input
                  type="number"
                  placeholder="Level (e.g. 300, blank = all)"
                  style={{ maxWidth: 200 }}
                  value={bulkFilters.level}
                  onChange={(e) => setBulkFilters((prev) => ({ ...prev, level: e.target.value }))}
                />
                <button className="btn primary tiny" disabled={bulkBusy} onClick={downloadBulkResultSheets}>
                  {bulkBusy ? "Preparing…" : "Download bundle"}
                </button>
              </div>
            </CollapsibleSection>
            )}

            {overview && (
              <>
                {tab === "todo" && queue.length + declareQueue.length === 0 && <NothingWaiting />}
                {tab === "todo" && queue.length > 0 && (
                <CollapsibleSection title={`Results awaiting your decision${queue.length ? ` (${queue.length})` : ""}`} defaultOpen={queue.length > 0}>
                  {queue.length === 0 && <p className="dash-sub">Nothing waiting.</p>}
                  {queue.map((c) => (
                    <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                      <p style={{ margin: 0 }}>
                        <strong>{c.code}</strong> — {c.title} · {c.department_name} · coordinated by {c.coordinator_name}
                        {c.result_status === "exams_records_returned" && " · returned by Exams & Records"}
                      </p>
                      <input
                        placeholder="Return note (optional, only used if returning to HOD)"
                        value={decisionNotes[c.id] || ""}
                        onChange={(e) => setDecisionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn primary tiny" onClick={() => decide(c.id, true)}>Approve → Registrar/VC</button>
                        <button className="btn tiny" onClick={() => decide(c.id, false)}>Return to HOD</button>
                      </div>
                    </div>
                  ))}
                </CollapsibleSection>
                )}

                {tab === "todo" && declareQueue.length > 0 && (
                <CollapsibleSection title={`Ready to declare${declareQueue.length ? ` (${declareQueue.length})` : ""}`}
                  subtitle="Once every course in a Department + Session group is individually approved above — across every level together, the way a session's results are actually released — Declare the whole group in one action, the formal batch event the University seal is attached to. This doesn't change any course's status again; Registrar/VC still makes the real final decision on each."
                  defaultOpen={declareQueue.length > 0}>
                  {declareQueue.length === 0 && <p className="dash-sub">Nothing ready to declare yet.</p>}
                  {declareQueue.length > 0 && (
                    <table className="data-table">
                      <thead>
                        <tr><th>Department</th><th>Levels</th><th>Session</th><th>Courses</th><th></th></tr>
                      </thead>
                      <tbody>
                        {declareQueue.map((g) => (
                          <tr key={`${g.department_id}|${g.academic_session_id}`}>
                            <td>{g.department_name}</td>
                            <td>{(g.levels || []).filter((l) => l != null).map((l) => `${l}L`).join(", ") || "—"}</td>
                            <td>{g.session_name || "Unassigned session"}</td>
                            <td>{g.course_count}</td>
                            <td><button className="btn primary tiny" onClick={() => declare(g)}>Declare</button></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  )}
                </CollapsibleSection>
                )}

                {tab === "results" && (
                <ResultsPanel
                  key={facultyId}
                  mode="broad"
                  title={`Results — ${overview.faculty.name} (every student, every course institution-wide)`}
                  fetchList={() => staffApi.deanResultsStudents(facultyId)}
                  fetchDetail={(matric) => staffApi.deanResultsStudentDetail(facultyId, matric)}
                  onDecide={(courseId, approve) => staffApi.deanDecideResults(courseId, approve)}
                  awaitingStatus={["pending_dean", "exams_records_returned"]}
                  decideLabel="Approve"
                  onDownloadResultSheet={(courseId) => staffApi.deanDownloadResultSheet(courseId)}
                />
                )}

                {tab === "graduation" && (
                <CollapsibleSection title={`Graduation candidates${graduationCandidates.length ? ` (${graduationCandidates.length})` : ""}`}
                  subtitle={`Active students in ${overview.faculty.name} with no live graduation declaration yet. Eligibility is checked against your institution's graduation requirements (Institution admin → Graduation requirements) — eligible students are listed first.`}>
                  {graduationCandidates.length === 0 && <p className="dash-sub">No candidates found.</p>}
                  {graduationCandidates.map((c) => (
                    <div key={c.studentId} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                      <p style={{ margin: 0 }}>
                        <strong>{c.fullName}</strong> — {c.matricNumber} · CGPA {c.cgpa == null ? "—" : c.cgpa.toFixed(2)} · {c.totalCreditUnits} credit units
                      </p>
                      {c.eligible ? (
                        <button className="btn primary tiny" style={{ alignSelf: "flex-start" }} onClick={() => declareGraduation(c.studentId)}>
                          Declare eligible for graduation
                        </button>
                      ) : (
                        <p className="dash-sub" style={{ margin: 0 }}>Not yet eligible: {c.reasons.join(" ")}</p>
                      )}
                    </div>
                  ))}
                </CollapsibleSection>
                )}

                {graduationReturned.length > 0 && tab === "graduation" && (
                  <CollapsibleSection title={`Returned by Registrar/VC (${graduationReturned.length})`}
                    subtitle="No longer eligible at ratification time — re-declare from the candidates list above once fixed." defaultOpen>
                    {graduationReturned.map((d) => (
                      <p key={d.id} className="dash-sub">
                        {d.matricNumber}{d.returnNote ? ` — "${d.returnNote}"` : ""}
                      </p>
                    ))}
                  </CollapsibleSection>
                )}

                {tab === "staff" && <StaffActivityPanel asDean title="Staff activity by department" defaultOpen />}
                {tab === "delivery" && <LectureDelivery />}

                {tab === "faculty" && (
                <CollapsibleSection title={`Departments in ${overview.faculty.name}`}>
                  <table className="data-table">
                    <thead><tr><th>Code</th><th>Name</th></tr></thead>
                    <tbody>
                      {overview.departments.map((d) => (
                        <tr key={d.id}><td className="mono">{d.short_code}</td><td>{d.name}</td></tr>
                      ))}
                      {overview.departments.length === 0 && <tr><td colSpan={2} className="data-table-empty">No departments yet.</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>
                )}

                {tab === "faculty" && (
                <CollapsibleSection title="Courses">
                  <table className="data-table">
                    <thead><tr><th>Code</th><th>Title</th><th>Department</th><th>Coordinator</th><th>Status</th></tr></thead>
                    <tbody>
                      {overview.courses.map((c) => (
                        <tr key={c.id}>
                          <td className="mono">{c.code}</td><td>{c.title}</td><td>{c.department_name}</td>
                          <td>{c.coordinator_name}</td><td>{c.result_status}</td>
                        </tr>
                      ))}
                      {overview.courses.length === 0 && <tr><td colSpan={5} className="data-table-empty">No courses yet.</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>
                )}

                {tab === "faculty" && (
                <CollapsibleSection title="Lecturers">
                  <table className="data-table">
                    <thead><tr><th>Name</th><th>Email</th><th>Department</th></tr></thead>
                    <tbody>
                      {overview.lecturers.map((l) => (
                        <tr key={l.id}><td>{l.full_name}</td><td>{l.email}</td><td>{l.department_name}</td></tr>
                      ))}
                      {overview.lecturers.length === 0 && <tr><td colSpan={3} className="data-table-empty">No lecturers yet.</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>
                )}

                {tab === "faculty" && (
                <CollapsibleSection title="Students">
                  <input
                    placeholder="Filter by name or matric number"
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && refresh(facultyId, nameFilter)}
                    style={{ marginBottom: 10 }}
                  />
                  <table className="data-table">
                    <thead><tr><th>Name</th><th>Matric number</th><th>Department</th></tr></thead>
                    <tbody>
                      {overview.students.map((s) => (
                        <tr key={s.matric_number}><td>{s.full_name}</td><td className="mono">{s.matric_number}</td><td>{s.department_name}</td></tr>
                      ))}
                      {overview.students.length === 0 && <tr><td colSpan={3} className="data-table-empty">No students found.</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>
                )}
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
