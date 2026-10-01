import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import InstitutionLogo from "../components/InstitutionLogo.jsx";
import AdmissionSetup from "../components/AdmissionSetup.jsx";
import EntranceTestPanel from "../components/EntranceTestPanel.jsx";
import ApplicationsPanel from "../components/ApplicationsPanel.jsx";
import AdmissionStaff from "../components/AdmissionStaff.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import ResultsPanel from "../components/ResultsPanel.jsx";
import CollapsibleSection from "../components/CollapsibleSection.jsx";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Head of Department dashboard (see PLATFORM_BLUEPRINT.md §3, Phase 3)
// — self-serve HOD promotion/handoff, a read-only cross-department
// overview, and the Coordinator → HOD leg of the results-approval
// chain. Anyone can open this page; "my departments" is simply empty
// if they don't head one yet, and the promote form works even then (a
// qualifying course coordinator can appoint the first HOD for their
// department without heading it themselves first).
export default function Hod() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [myDepartments, setMyDepartments] = useState([]);
  const [allDepartments, setAllDepartments] = useState([]);
  const [sessions, setSessions] = useState([]);
  const [departmentId, setDepartmentId] = useState("");
  const [overview, setOverview] = useState(null);
  const [queue, setQueue] = useState([]);
  const [admissionQueue, setAdmissionQueue] = useState([]);
  const [carryOvers, setCarryOvers] = useState([]);
  const [nameFilter, setNameFilter] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [promoteDeptId, setPromoteDeptId] = useState("");
  const [promoteEmail, setPromoteEmail] = useState("");
  const [decisionNotes, setDecisionNotes] = useState({});

  // Programmes + course creation/approval (see DECISIONS.md "Course
  // creation: HOD create+assign, lecturer self-serve + HOD approval, and
  // Programmes"). All scoped to the currently-selected `departmentId`
  // above, same as overview/queue/admissionQueue.
  const [programmes, setProgrammes] = useState([]);
  const [showNewProgramme, setShowNewProgramme] = useState(false);
  const [newProgramme, setNewProgramme] = useState({ name: "", durationYears: "" });
  const [editProgrammeId, setEditProgrammeId] = useState(null);
  const [editProgrammeFields, setEditProgrammeFields] = useState({ name: "", durationYears: "" });
  const [courseApprovals, setCourseApprovals] = useState([]);
  const [approvalReasons, setApprovalReasons] = useState({});
  const [showNewCourse, setShowNewCourse] = useState(false);
  const [newCourse, setNewCourse] = useState({ code: "", title: "", lecturerEmail: "", academicSessionId: "", level: "", term: "", programmeId: "", creditUnits: "" });
  const [creatingCourse, setCreatingCourse] = useState(false);

  // Bulk promotion (see DECISIONS.md "Bulk promotion: HOD-set criteria,
  // per-student overrides, automatic carryover flagging") — all scoped
  // to the currently-selected departmentId, same as overview/queue.
  const [promotionCriteria, setPromotionCriteria] = useState({ minCgpa: "", maxCarriedCourses: "" });
  const [savingCriteria, setSavingCriteria] = useState(false);
  const [fromLevel, setFromLevel] = useState("");
  const [toLevel, setToLevel] = useState("");
  const [promotionPreview, setPromotionPreview] = useState(null);
  const [overrideNotes, setOverrideNotes] = useState({});
  const [promoting, setPromoting] = useState(false);
  const [promotionResult, setPromotionResult] = useState(null);

  // Departmental Seal (see schema.sql "Departmental Seal (HOD) / Faculty
  // Seal (Dean)", 2026-09-29) — one image per department, stamped onto
  // a course's snapshot the moment this HOD approves it.
  const [seal, setSeal] = useState(null);
  const [sealUploading, setSealUploading] = useState(false);

  // Bulk Result Sheet download (2026-09-29, "bulk downloading, more than
  // one student... by level/session") — session/level are both
  // optional; leaving level blank bundles every level together.
  const [bulkFilters, setBulkFilters] = useState({ academicSessionId: "", level: "" });
  const [bulkBusy, setBulkBusy] = useState(false);

  const currentDepartment = myDepartments.find((d) => d.id === departmentId) || null;
  // Admissions HOD (2026-09-29): the HOD of the department the University
  // admin marked as the admissions department sees the admissions
  // sections below — every admission setting is theirs.
  const [admissions, setAdmissions] = useState({ isAdmissionsHod: false, department: null });
  useEffect(() => {
    staffApi.getAdmissionsMe().then(setAdmissions).catch(() => {});
  }, []);
  // A department row the HOD heads also says whether it's the admissions
  // department (is_admissions), so the page doesn't depend on one call.
  const headsAdmissions = admissions.isAdmissionsHod || myDepartments.some((d) => d.is_admissions);
  const admissionsDeptId = admissions.department?.id || myDepartments.find((d) => d.is_admissions)?.id || null;
  const showAdmissions = headsAdmissions && (!currentDepartment || currentDepartment.id === admissionsDeptId);
  // The admissions department has no students, results or promotions of
  // its own — its HOD page keeps only course/staff management (for the
  // entrance test) plus the admissions sections.
  const isAdmissionsDept = !!currentDepartment && (currentDepartment.is_admissions || currentDepartment.id === admissions.department?.id);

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
      .hodMyDepartments()
      .then(({ departments }) => {
        setMyDepartments(departments);
        if (departments[0]) setDepartmentId(departments[0].id);
      })
      .catch((err) => setError(err.message));
    // Populates the "Promote to HOD" department picker below — see
    // DECISIONS.md "HOD self-serve promote: department picker instead
    // of a raw ID field". Any staff can read this (same
    // requireStaff-only route Courses/InstitutionAdmin already use),
    // and the server still enforces the actual qualifying-coordinator
    // check on submit, so listing every department here is safe — it
    // just replaces "type a UUID you have no way to see" with "pick
    // your department by name."
    staffApi
      .getAcademicStructure()
      .then(({ departments, sessions, programmes }) => {
        setAllDepartments(departments);
        setSessions(sessions);
        setProgrammes(programmes);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function refresh(deptId, name) {
    if (!deptId) return;
    staffApi
      .hodOverview(deptId, name)
      .then(setOverview)
      .catch((err) => setError(err.message));
    staffApi
      .hodResultsQueue(deptId)
      .then(({ courses }) => setQueue(courses))
      .catch((err) => setError(err.message));
    staffApi
      .getAdmissionQueue(deptId)
      .then(({ candidates }) => setAdmissionQueue(candidates))
      .catch((err) => setError(err.message));
    staffApi
      .hodCourseApprovals(deptId)
      .then(({ courses }) => setCourseApprovals(courses))
      .catch((err) => setError(err.message));
    staffApi
      .hodCarryOver(deptId)
      .then(({ carryOvers }) => setCarryOvers(carryOvers))
      .catch((err) => setError(err.message));
    staffApi
      .hodGetPromotionCriteria(deptId)
      .then(({ criteria }) =>
        setPromotionCriteria({
          minCgpa: criteria.minCgpa != null ? String(criteria.minCgpa) : "",
          maxCarriedCourses: criteria.maxCarriedCourses != null ? String(criteria.maxCarriedCourses) : "",
        })
      )
      .catch((err) => setError(err.message));
    setPromotionPreview(null);
    setPromotionResult(null);
    staffApi
      .getDepartmentSeal(deptId)
      .then(({ seal }) => setSeal(seal))
      .catch(() => setSeal(null));
  }

  useEffect(() => {
    refresh(departmentId, nameFilter);
  }, [departmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function uploadSeal(file) {
    if (!file || !departmentId) return;
    setError(null);
    setSealUploading(true);
    try {
      const { seal } = await staffApi.uploadDepartmentSeal(departmentId, file);
      setSeal(seal);
      flash("Departmental seal uploaded — it will be stamped on results you approve from now on.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSealUploading(false);
    }
  }

  async function removeSeal() {
    if (!departmentId) return;
    setError(null);
    try {
      await staffApi.removeDepartmentSeal(departmentId);
      setSeal(null);
      flash("Removed.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function downloadBulkResultSheets() {
    if (!departmentId) return;
    setError(null);
    setBulkBusy(true);
    try {
      await staffApi.hodDownloadBulkResultSheets(departmentId, bulkFilters);
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkBusy(false);
    }
  }

  async function promote(e) {
    e.preventDefault();
    setError(null);
    try {
      const { newHead } = await staffApi.hodPromote(promoteDeptId, promoteEmail.trim());
      flash(`${newHead.fullName} is now head of department.`);
      setPromoteEmail("");
      staffApi.hodMyDepartments().then(({ departments }) => setMyDepartments(departments));
    } catch (err) {
      setError(err.message);
    }
  }

  async function decide(courseId, approve) {
    setError(null);
    try {
      await staffApi.hodDecideResults(courseId, approve, decisionNotes[courseId] || "");
      flash(approve ? "Results approved." : "Returned to coordinator.");
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  // Admission-approval desk (see PLATFORM_BLUEPRINT.md §3, Phase 5) —
  // approve is the only decision available here; HOD has no reject
  // power in this chain, only the Registrar does (see routes/
  // admission.js's withdraw comment).
  async function approveAdmission(candidateId) {
    setError(null);
    try {
      const { student } = await staffApi.approveAdmissionCandidate(candidateId);
      flash(`Admitted — matric number ${student.matric_number} assigned.`);
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  // Programmes (see DECISIONS.md "Course creation: HOD create+assign,
  // lecturer self-serve + HOD approval, and Programmes") — just a
  // department + name + duration container for now, no required-course
  // list.
  async function createProgramme(e) {
    e.preventDefault();
    if (!departmentId) return;
    setError(null);
    try {
      const { programme } = await staffApi.hodCreateProgramme(departmentId, {
        name: newProgramme.name.trim(),
        durationYears: Number(newProgramme.durationYears),
      });
      setProgrammes((prev) => [...prev, programme]);
      setNewProgramme({ name: "", durationYears: "" });
      setShowNewProgramme(false);
      flash(`"${programme.name}" created.`);
    } catch (err) {
      setError(err.message);
    }
  }

  function startEditProgramme(p) {
    setEditProgrammeId(p.id);
    setEditProgrammeFields({ name: p.name, durationYears: String(p.duration_years) });
  }

  async function saveEditProgramme(e) {
    e.preventDefault();
    setError(null);
    try {
      const { programme } = await staffApi.hodUpdateProgramme(editProgrammeId, {
        name: editProgrammeFields.name.trim(),
        durationYears: Number(editProgrammeFields.durationYears),
      });
      setProgrammes((prev) => prev.map((p) => (p.id === programme.id ? programme : p)));
      setEditProgrammeId(null);
      flash(`"${programme.name}" updated.`);
    } catch (err) {
      setError(err.message);
    }
  }

  // HOD create+assign a course directly (see DECISIONS.md) — the
  // assigned lecturer becomes coordinator with full coordinator powers
  // (roster upload, modules, CA weight, everything) exactly as if
  // they'd self-created it; auto-approved, so it's immediately visible
  // to students for registration once the coordinator uploads a roster.
  async function createCourse(e) {
    e.preventDefault();
    if (!departmentId) return;
    setCreatingCourse(true);
    setError(null);
    try {
      const { course, coordinator } = await staffApi.hodCreateCourse(departmentId, {
        ...newCourse,
        level: newCourse.level ? Number(newCourse.level) : null,
        creditUnits: newCourse.creditUnits ? Number(newCourse.creditUnits) : null,
      });
      setNewCourse({ code: "", title: "", lecturerEmail: "", academicSessionId: "", level: "", term: "", programmeId: "", creditUnits: "" });
      setShowNewCourse(false);
      flash(`"${course.title}" created — ${coordinator.fullName} is its coordinator.`);
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingCourse(false);
    }
  }

  // Approval queue for lecturer-self-created courses (see DECISIONS.md).
  async function decideCourseApproval(courseId, approve) {
    setError(null);
    try {
      await staffApi.hodDecideCourseApproval(courseId, approve, approvalReasons[courseId] || "");
      flash(approve ? "Course approved — visible to students now." : "Course rejected.");
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveCriteria(e) {
    e.preventDefault();
    if (!departmentId) return;
    setSavingCriteria(true);
    setError(null);
    try {
      const { criteria } = await staffApi.hodSetPromotionCriteria(departmentId, {
        minCgpa: promotionCriteria.minCgpa === "" ? null : Number(promotionCriteria.minCgpa),
        maxCarriedCourses: promotionCriteria.maxCarriedCourses === "" ? null : Number(promotionCriteria.maxCarriedCourses),
      });
      setPromotionCriteria({
        minCgpa: criteria.minCgpa != null ? String(criteria.minCgpa) : "",
        maxCarriedCourses: criteria.maxCarriedCourses != null ? String(criteria.maxCarriedCourses) : "",
      });
      flash("Promotion criteria saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingCriteria(false);
    }
  }

  async function runPreview(e) {
    e.preventDefault();
    if (!departmentId || !fromLevel) return;
    setError(null);
    try {
      const preview = await staffApi.hodPromotionPreview(departmentId, Number(fromLevel));
      setPromotionPreview(preview);
      setPromotionResult(null);
    } catch (err) {
      setError(err.message);
    }
  }

  async function setOverride(studentId, decision) {
    setError(null);
    try {
      await staffApi.hodSetPromotionOverride(departmentId, studentId, decision, overrideNotes[studentId] || "");
      flash(`Override set: ${decision}.`);
      runPreview({ preventDefault: () => {} });
    } catch (err) {
      setError(err.message);
    }
  }

  async function clearOverride(studentId) {
    setError(null);
    try {
      await staffApi.hodClearPromotionOverride(departmentId, studentId);
      flash("Override cleared.");
      runPreview({ preventDefault: () => {} });
    } catch (err) {
      setError(err.message);
    }
  }

  async function runPromote() {
    if (!departmentId || !fromLevel || !toLevel) return;
    setPromoting(true);
    setError(null);
    try {
      const result = await staffApi.hodPromoteStudents(departmentId, Number(fromLevel), Number(toLevel));
      setPromotionResult(result);
      setPromotionPreview(null);
      flash(`${result.promoted.length} student(s) promoted to ${toLevel}L, ${result.held.length} held back.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setPromoting(false);
    }
  }

  // The HOD hand-off card: at the top for academic HODs; at the bottom,
  // collapsed, on the admissions office page.
  const promoteCard = (
        <div className="card builder-card">
          <span className="eyebrow">Promote / hand off Head of Department</span>
          <p className="dash-sub">
            If a department has no HOD yet, any course coordinator in that department can appoint its first one. Once a
            department has an HOD, only that HOD can hand the role to someone else. The person being promoted must already
            have this department set as their home department (ask your institution coordinator to set it if needed).
          </p>
          <form onSubmit={promote} className="new-exam-form">
            <select required value={promoteDeptId} onChange={(e) => setPromoteDeptId(e.target.value)}>
              <option value="">Department…</option>
              {allDepartments.map((d) => (
                <option key={d.id} value={d.id}>{d.shortCode} — {d.name}</option>
              ))}
            </select>
            <input type="email" placeholder="New HOD's email" required value={promoteEmail} onChange={(e) => setPromoteEmail(e.target.value)} />
            <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Promote to HOD</button>
          </form>
        </div>
  );

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
        {/* Department on one side, University on the other (2026-09-29,
            your follow-up: "the name of the Department should appear on
            side while University on the other hand" — then "University
            logo should appear there" instead of the institution's name
            as text). The currently selected department (see "Your
            departments" below, for an HOD of more than one) sits next to
            Brand; the University's own logo sits on the right, next to
            the signed-in staff member. */}
        <div className="dash-header-mid">
          {currentDepartment && (
            <span className="dash-institution">{currentDepartment.name} ({currentDepartment.short_code})</span>
          )}
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <InstitutionLogo />
          <span className="dash-sub" style={{ marginBottom: 0 }}>{staff?.fullName}</span>
          <button className="btn tiny" onClick={() => { clearSession(); navigate("/staff/login"); }}>Sign out</button>
        </div>
      </header>

      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}

        {currentDepartment && !isAdmissionsDept && /admission/i.test(currentDepartment.name) && (
          <p style={{ marginBottom: 14, background: "#fbf1dc", color: "#7a5412", borderRadius: 10, padding: "12px 14px", fontSize: 14 }}>
            <strong>{currentDepartment.name} isn't marked as the admissions department yet,</strong> so this page shows the normal academic
            sections. Ask your Institution Coordinator to open <strong>Institution admin → Departments</strong> and click
            <strong> “Make admissions dept”</strong> beside {currentDepartment.name}, then refresh this page.
          </p>
        )}

        {showAdmissions && (
          <>
            <h2 style={{ fontSize: 18, margin: "4px 0 12px" }}>Admissions — {admissions.department?.name || myDepartments.find((d) => d.is_admissions)?.name}</h2>
            <AdmissionSetup part="settings" />
            <AdmissionSetup part="programmes" />
            <EntranceTestPanel />
            <ApplicationsPanel defaultOpen={false} role="admissions" />
          </>
        )}

        {!isAdmissionsDept && promoteCard}

        {myDepartments.length === 0 ? (
          <p className="dash-sub">You aren't the head of any department yet.</p>
        ) : (
          <>
            {!(isAdmissionsDept && myDepartments.length === 1) && (
            <div className="card builder-card">
              <span className="eyebrow">Your departments</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {myDepartments.map((d) => (
                  <button
                    key={d.id}
                    className={`btn tiny${d.id === departmentId ? " primary" : ""}`}
                    onClick={() => setDepartmentId(d.id)}
                  >
                    {d.short_code} — {d.name}
                  </button>
                ))}
              </div>
            </div>
            )}

            {!isAdmissionsDept && (
            <CollapsibleSection title="Departmental seal">
              <p className="dash-sub">
                Uploaded here, it's automatically snapshotted onto a course's record the moment you approve its results —
                a permanent "approved under this seal" marker, ready for wherever it needs to show up on a document later
                (e.g. the transcript). PNG or JPEG only; uploading again replaces it.
              </p>
              <div className="question-row" style={{ alignItems: "center", gap: 12 }}>
                {seal?.url ? (
                  <img src={seal.url} alt="Departmental seal" style={{ height: 60, maxWidth: 160, objectFit: "contain", background: "#fff", border: "1px solid var(--border)", borderRadius: 4 }} />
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

            {!isAdmissionsDept && (
            <CollapsibleSection title="Bulk download result sheets">
              <p className="dash-sub">
                One combined, stamped PDF covering every approved course in this department — narrow it to a session and/or
                a level, or leave both blank to bundle everything, level by level.
              </p>
              <div className="question-row" style={{ alignItems: "center", gap: 12 }}>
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
                {!isAdmissionsDept && (
                <CollapsibleSection title={`Results awaiting your decision${queue.length ? ` (${queue.length})` : ""}`} defaultOpen={queue.length > 0}>
                  {queue.length === 0 && <p className="dash-sub">Nothing waiting.</p>}
                  {queue.map((c) => (
                    <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                      <p style={{ margin: 0 }}><strong>{c.code}</strong> — {c.title} · coordinated by {c.coordinator_name}</p>
                      <input
                        placeholder="Return note (optional, only used if returning)"
                        value={decisionNotes[c.id] || ""}
                        onChange={(e) => setDecisionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn primary tiny" onClick={() => decide(c.id, true)}>Approve</button>
                        <button className="btn tiny" onClick={() => decide(c.id, false)}>Return to coordinator</button>
                      </div>
                    </div>
                  ))}
                </CollapsibleSection>
                )}

                {!isAdmissionsDept && (
                <ResultsPanel
                  key={departmentId}
                  mode="broad"
                  title={`Results — ${overview.department.name} (every student, every course institution-wide)`}
                  fetchList={() => staffApi.hodResultsStudents(departmentId)}
                  fetchDetail={(matric) => staffApi.hodResultsStudentDetail(departmentId, matric)}
                  onBulkUpload={(file) => staffApi.hodBulkUploadResults(departmentId, file)}
                  onDecide={(courseId, approve) => staffApi.hodDecideResults(courseId, approve)}
                  awaitingStatus={["submitted_to_hod", "dean_returned"]}
                  decideLabel="Approve"
                  onDownloadResultSheet={(courseId) => staffApi.hodDownloadResultSheet(courseId)}
                />
                )}

                {!isAdmissionsDept && (
                <CollapsibleSection title={`Admissions awaiting your approval${admissionQueue.length ? ` (${admissionQueue.length})` : ""}`}
                  subtitle="Forwarded by the Registrar — already accepted their offer and paid. Approving assigns a matric number and creates their student record.">
                  {admissionQueue.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
                  {admissionQueue.map((c) => (
                    <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                      <p style={{ margin: 0 }}>{c.full_name} — {c.email} · Level {c.level} · {c.session_name}</p>
                      <button className="btn primary tiny" onClick={() => approveAdmission(c.id)}>Approve admission</button>
                    </div>
                  ))}
                </CollapsibleSection>
                )}

                {!isAdmissionsDept && (
                <CollapsibleSection title="Carry-over / re-sit students"
                  subtitle={`Students in ${overview.department.name} registered for the same course more than once — a retake after an earlier attempt. Each attempt is listed oldest first; how these count toward CGPA is set institution-wide by your Institution Coordinator (Institution admin → settings).`}>
                  {carryOvers.length === 0 && <p className="dash-sub">No repeated course registrations.</p>}
                  {carryOvers.map((co) => (
                    <div key={`${co.matricNumber}::${co.code}`} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                      <p style={{ margin: 0 }}><strong>{co.fullName}</strong> ({co.matricNumber}) — {co.code} {co.title}</p>
                      <ul style={{ margin: "0 0 0 18px", padding: 0 }}>
                        {co.attempts.map((a) => (
                          <li key={a.courseId} className="dash-sub" style={{ margin: 0 }}>
                            {a.sessionName || "No session"} — {a.resultStatus}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </CollapsibleSection>
                )}

                {!isAdmissionsDept && (
                <CollapsibleSection title={`Bulk promotion — ${overview.department.name}`}
                  subtitle={`Set your department's eligibility criteria (either can be left blank — an unset one just isn't checked), then preview who at a given level currently qualifies before running the actual promotion. A student who fails a course they're carrying over from before shows back up in their own "available to register" list automatically once promoted — no need to recreate the course.`}>
                  <form onSubmit={saveCriteria} className="new-exam-form">
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Min CGPA (blank = no minimum)"
                      value={promotionCriteria.minCgpa}
                      onChange={(e) => setPromotionCriteria((prev) => ({ ...prev, minCgpa: e.target.value }))}
                    />
                    <input
                      type="number"
                      min="0"
                      step="1"
                      placeholder="Max carried-over courses (blank = no limit)"
                      value={promotionCriteria.maxCarriedCourses}
                      onChange={(e) => setPromotionCriteria((prev) => ({ ...prev, maxCarriedCourses: e.target.value }))}
                    />
                    <button className="btn tiny" type="submit" disabled={savingCriteria}>
                      {savingCriteria ? "Saving…" : "Save criteria"}
                    </button>
                  </form>

                  <form onSubmit={runPreview} className="new-exam-form" style={{ marginTop: 14 }}>
                    <input type="number" min="1" step="1" placeholder="From level (e.g. 200)" required value={fromLevel} onChange={(e) => setFromLevel(e.target.value)} style={{ width: 160 }} />
                    <input type="number" min="1" step="1" placeholder="To level (e.g. 300)" required value={toLevel} onChange={(e) => setToLevel(e.target.value)} style={{ width: 160 }} />
                    <button className="btn tiny" type="submit">Preview</button>
                  </form>

                  {promotionPreview && (
                    <>
                      {promotionPreview.students.length === 0 ? (
                        <p className="dash-sub" style={{ marginTop: 10 }}>No active students at level {promotionPreview.fromLevel}.</p>
                      ) : (
                        promotionPreview.students.map((s) => (
                          <div key={s.studentId} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, marginTop: 8 }}>
                            <p style={{ margin: 0 }}>
                              <strong>{s.fullName}</strong> ({s.matricNumber}) — CGPA {s.cgpa ?? "—"} · {s.carriedOverCourses.length} carried-over
                              {" · "}
                              <span style={{ color: s.eligible ? "var(--ok, #1a7f37)" : "var(--danger, #c0392b)" }}>
                                {s.eligible ? "Eligible" : "Not eligible"}
                              </span>
                            </p>
                            <p className="dash-sub" style={{ margin: 0 }}>{s.reason}</p>
                            {s.carriedOverCourses.length > 0 && (
                              <ul style={{ margin: "0 0 0 18px", padding: 0 }}>
                                {s.carriedOverCourses.map((c) => (
                                  <li key={c.code} className="dash-sub" style={{ margin: 0 }}>{c.code} — {c.title} ({c.reason})</li>
                                ))}
                              </ul>
                            )}
                            {s.override ? (
                              <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                                <span className="dash-sub" style={{ margin: 0 }}>Override: {s.override.decision}{s.override.note ? ` — ${s.override.note}` : ""}</span>
                                <button className="btn tiny" onClick={() => clearOverride(s.studentId)}>Clear override</button>
                              </div>
                            ) : (
                              <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                                <input
                                  placeholder="Override note (optional)"
                                  value={overrideNotes[s.studentId] || ""}
                                  onChange={(e) => setOverrideNotes((prev) => ({ ...prev, [s.studentId]: e.target.value }))}
                                  style={{ flex: 1, minWidth: 160 }}
                                />
                                <button className="btn tiny" onClick={() => setOverride(s.studentId, "promote")}>Force promote</button>
                                <button className="btn tiny" onClick={() => setOverride(s.studentId, "hold")}>Force hold</button>
                              </div>
                            )}
                          </div>
                        ))
                      )}
                      <button className="btn primary" style={{ marginTop: 12 }} disabled={promoting} onClick={runPromote}>
                        {promoting ? "Promoting…" : `Promote eligible students from ${fromLevel}L to ${toLevel}L`}
                      </button>
                    </>
                  )}

                  {promotionResult && (
                    <div style={{ marginTop: 12 }}>
                      <p className="dash-sub"><strong>{promotionResult.promoted.length}</strong> promoted to {promotionResult.toLevel}L, <strong>{promotionResult.held.length}</strong> held at {promotionResult.fromLevel}L.</p>
                      {promotionResult.held.map((h) => (
                        <p key={h.studentId} className="dash-sub" style={{ margin: 0 }}>{h.fullName} ({h.matricNumber}) — {h.reason}</p>
                      ))}
                    </div>
                  )}
                </CollapsibleSection>
                )}

                {!isAdmissionsDept && (
                <CollapsibleSection title={`Programmes in ${overview.department.name}`}
                  subtitle={`A programme (e.g. "B.Sc ${overview.department.name}") is just a name + duration for now — courses can optionally tag onto one when created.`}>
                  {programmes.filter((p) => p.departmentId === departmentId).length === 0 && <p className="dash-sub">No programmes yet.</p>}
                  {programmes.filter((p) => p.departmentId === departmentId).map((p) =>
                    editProgrammeId === p.id ? (
                      <form key={p.id} onSubmit={saveEditProgramme} className="row" style={{ marginBottom: 8 }}>
                        <input
                          value={editProgrammeFields.name}
                          onChange={(e) => setEditProgrammeFields((prev) => ({ ...prev, name: e.target.value }))}
                          style={{ flex: 1 }}
                        />
                        <input
                          type="number"
                          min="1"
                          step="1"
                          value={editProgrammeFields.durationYears}
                          onChange={(e) => setEditProgrammeFields((prev) => ({ ...prev, durationYears: e.target.value }))}
                          style={{ width: 90 }}
                        />
                        <button className="btn primary tiny" type="submit">Save</button>
                        <button className="btn tiny" type="button" onClick={() => setEditProgrammeId(null)}>Cancel</button>
                      </form>
                    ) : (
                      <div key={p.id} className="question-row">
                        <p style={{ margin: 0 }}>{p.name} — {p.duration_years} year{p.duration_years === 1 ? "" : "s"}</p>
                        <button className="btn tiny" onClick={() => startEditProgramme(p)}>Edit</button>
                      </div>
                    )
                  )}
                  <button className="btn" style={{ marginTop: 8 }} onClick={() => setShowNewProgramme((v) => !v)}>
                    {showNewProgramme ? "Cancel" : "+ New programme"}
                  </button>
                  {showNewProgramme && (
                    <form onSubmit={createProgramme} className="new-exam-form">
                      <input
                        placeholder={`Name (e.g. B.Sc ${overview.department.name})`}
                        required
                        value={newProgramme.name}
                        onChange={(e) => setNewProgramme((prev) => ({ ...prev, name: e.target.value }))}
                      />
                      <input
                        type="number"
                        min="1"
                        step="1"
                        placeholder="Duration (years, e.g. 4)"
                        required
                        value={newProgramme.durationYears}
                        onChange={(e) => setNewProgramme((prev) => ({ ...prev, durationYears: e.target.value }))}
                      />
                      <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Create programme</button>
                    </form>
                  )}
                </CollapsibleSection>
                )}

                <CollapsibleSection title={isAdmissionsDept ? "Create a test paper" : "Create & assign a course"}
                  subtitle={isAdmissionsDept
                    ? "One test paper per programme (e.g. “Medicine entrance test 2025/2026”). Its lead question setter builds the test in the Question builder; then link it to its programme under Entrance tests."
                    : "You create the course shell and hand it straight to a lecturer as coordinator — auto-approved, so it's visible to students the moment the lecturer uploads a roster. The lecturer manages everything else (roster, modules, CA weight) from there, exactly as if they'd created it themselves."}>
                  <button className="btn" onClick={() => setShowNewCourse((v) => !v)}>
                    {showNewCourse ? "Cancel" : isAdmissionsDept ? "+ New test paper" : "+ New course"}
                  </button>
                  {showNewCourse && (
                    <form onSubmit={createCourse} className="new-exam-form">
                      <input placeholder={isAdmissionsDept ? "Code (e.g. ENT-MED-2526)" : "Code (e.g. PST300)"} required value={newCourse.code} onChange={(e) => setNewCourse((prev) => ({ ...prev, code: e.target.value }))} />
                      <input placeholder={isAdmissionsDept ? "Title (e.g. Medicine entrance test 2025/2026)" : "Title (e.g. Neurobiotics)"} required value={newCourse.title} onChange={(e) => setNewCourse((prev) => ({ ...prev, title: e.target.value }))} />
                      <input
                        type="email"
                        placeholder={isAdmissionsDept ? "Lead question setter's email" : "Lecturer's email — becomes coordinator"}
                        required
                        value={newCourse.lecturerEmail}
                        onChange={(e) => setNewCourse((prev) => ({ ...prev, lecturerEmail: e.target.value }))}
                      />
                      {!isAdmissionsDept && (
                      <select value={newCourse.programmeId} onChange={(e) => setNewCourse((prev) => ({ ...prev, programmeId: e.target.value }))}>
                        <option value="">No programme</option>
                        {programmes.filter((p) => p.departmentId === departmentId).map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      )}
                      <select value={newCourse.academicSessionId} onChange={(e) => setNewCourse((prev) => ({ ...prev, academicSessionId: e.target.value }))}>
                        <option value="">Unscoped (no session)</option>
                        {sessions.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>
                        ))}
                      </select>
                      {!isAdmissionsDept && (
                        <>
                          <input placeholder="Level (e.g. 300)" type="number" value={newCourse.level} onChange={(e) => setNewCourse((prev) => ({ ...prev, level: e.target.value }))} />
                          <input placeholder="Term (e.g. First)" value={newCourse.term} onChange={(e) => setNewCourse((prev) => ({ ...prev, term: e.target.value }))} />
                          <input placeholder="Credit units (defaults to 3)" type="number" min="1" value={newCourse.creditUnits} onChange={(e) => setNewCourse((prev) => ({ ...prev, creditUnits: e.target.value }))} />
                        </>
                      )}
                      <button className="btn primary" type="submit" disabled={creatingCourse} style={{ width: "100%", justifyContent: "center" }}>
                        {creatingCourse ? "Creating…" : isAdmissionsDept ? "Create test paper" : "Create & assign"}
                      </button>
                    </form>
                  )}
                </CollapsibleSection>

                {!(isAdmissionsDept && courseApprovals.length === 0) && (
                <CollapsibleSection title={`${isAdmissionsDept ? "Test papers" : "Courses"} awaiting your approval${courseApprovals.length ? ` (${courseApprovals.length})` : ""}`}
                  subtitle={isAdmissionsDept ? "Created by admission staff themselves — approve before applicants can take them." : "Self-created by a lecturer in your department — hidden from students until you approve."} defaultOpen={courseApprovals.length > 0}>
                  {courseApprovals.length === 0 && <p className="dash-sub">Nothing waiting.</p>}
                  {courseApprovals.map((c) => (
                    <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                      <p style={{ margin: 0 }}><strong>{c.code}</strong> — {c.title} · coordinated by {c.coordinator_name} ({c.coordinator_email})</p>
                      <input
                        placeholder="Reject reason (optional, only used if rejecting)"
                        value={approvalReasons[c.id] || ""}
                        onChange={(e) => setApprovalReasons((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn primary tiny" onClick={() => decideCourseApproval(c.id, true)}>Approve</button>
                        <button className="btn tiny" onClick={() => decideCourseApproval(c.id, false)}>Reject</button>
                      </div>
                    </div>
                  ))}
                </CollapsibleSection>
                )}

                <CollapsibleSection title={isAdmissionsDept ? `Test papers (${overview.courses.length})` : `Courses in ${overview.department.name}`}>
                  <table className="data-table">
                    <thead><tr><th>Code</th><th>Title</th><th>{isAdmissionsDept ? "Lead question setter" : "Coordinator"}</th><th>Status</th></tr></thead>
                    <tbody>
                      {overview.courses.map((c) => (
                        <tr key={c.id}>
                          <td className="mono">{c.code}</td>
                          <td>{c.title}</td>
                          <td>{c.coordinator_name}</td>
                          <td>
                            {isAdmissionsDept ? (c.approval_status === "approved" ? "active" : "") : c.result_status}
                            {c.approval_status !== "approved" && ` · ${c.approval_status === "rejected" ? "rejected" : "awaiting approval"}`}
                            {c.archived_at && " · archived"}
                          </td>
                        </tr>
                      ))}
                      {overview.courses.length === 0 && <tr><td colSpan={4} className="data-table-empty">{isAdmissionsDept ? "No test papers yet." : "No courses yet."}</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>

                {isAdmissionsDept ? <AdmissionStaff /> : (
                <CollapsibleSection title={`Lecturers in ${overview.department.name}`}>
                  <table className="data-table">
                    <thead><tr><th>Name</th><th>Email</th></tr></thead>
                    <tbody>
                      {overview.lecturers.map((l) => (
                        <tr key={l.id}><td>{l.full_name}</td><td>{l.email}</td></tr>
                      ))}
                      {overview.lecturers.length === 0 && <tr><td colSpan={2} className="data-table-empty">No lecturers yet.</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>
                )}

                {!isAdmissionsDept && (
                <CollapsibleSection title={`Students in ${overview.department.name}`}>
                  <input
                    placeholder="Filter by name or matric number"
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && refresh(departmentId, nameFilter)}
                    style={{ marginBottom: 10 }}
                  />
                  <table className="data-table">
                    <thead><tr><th>Name</th><th>Matric number</th></tr></thead>
                    <tbody>
                      {overview.students.map((s) => (
                        <tr key={s.matric_number}><td>{s.full_name}</td><td className="mono">{s.matric_number}</td></tr>
                      ))}
                      {overview.students.length === 0 && <tr><td colSpan={2} className="data-table-empty">No students found.</td></tr>}
                    </tbody>
                  </table>
                </CollapsibleSection>
                )}
              </>
            )}
          </>
        )}

        {isAdmissionsDept && (
          <CollapsibleSection title="Hand off Head of Department" defaultOpen={false}>
            {promoteCard}
          </CollapsibleSection>
        )}
      </main>
    </div>
  );
}
