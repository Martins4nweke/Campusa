import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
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
  }

  useEffect(() => {
    refresh(departmentId, nameFilter);
  }, [departmentId]); // eslint-disable-line react-hooks/exhaustive-deps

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

        {myDepartments.length === 0 ? (
          <p className="dash-sub">You aren't the head of any department yet.</p>
        ) : (
          <>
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

            {overview && (
              <>
                <div className="card builder-card">
                  <span className="eyebrow">Results awaiting your decision</span>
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
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Admissions awaiting your approval</span>
                  <p className="dash-sub">Forwarded by the Registrar — already accepted their offer and paid. Approving assigns a matric number and creates their student record.</p>
                  {admissionQueue.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
                  {admissionQueue.map((c) => (
                    <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                      <p style={{ margin: 0 }}>{c.full_name} — {c.email} · Level {c.level} · {c.session_name}</p>
                      <button className="btn primary tiny" onClick={() => approveAdmission(c.id)}>Approve admission</button>
                    </div>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Carry-over / re-sit students</span>
                  <p className="dash-sub">
                    Students in {overview.department.name} registered for the same course more than once — a retake
                    after an earlier attempt. Each attempt is listed oldest first; how these count toward CGPA is set
                    institution-wide by your Institution Coordinator (Institution admin → settings).
                  </p>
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
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Bulk promotion — {overview.department.name}</span>
                  <p className="dash-sub">
                    Set your department's eligibility criteria (either can be left blank — an unset one just isn't
                    checked), then preview who at a given level currently qualifies before running the actual
                    promotion. A student who fails a course they're carrying over from before shows back up in their
                    own "available to register" list automatically once promoted — no need to recreate the course.
                  </p>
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
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Programmes in {overview.department.name}</span>
                  <p className="dash-sub">
                    A programme (e.g. "B.Sc {overview.department.name}") is just a name + duration for now — courses can
                    optionally tag onto one when created.
                  </p>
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
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Create &amp; assign a course</span>
                  <p className="dash-sub">
                    You create the course shell and hand it straight to a lecturer as coordinator — auto-approved, so
                    it's visible to students the moment the lecturer uploads a roster. The lecturer manages everything
                    else (roster, modules, CA weight) from there, exactly as if they'd created it themselves.
                  </p>
                  <button className="btn" onClick={() => setShowNewCourse((v) => !v)}>
                    {showNewCourse ? "Cancel" : "+ New course"}
                  </button>
                  {showNewCourse && (
                    <form onSubmit={createCourse} className="new-exam-form">
                      <input placeholder="Code (e.g. PST300)" required value={newCourse.code} onChange={(e) => setNewCourse((prev) => ({ ...prev, code: e.target.value }))} />
                      <input placeholder="Title (e.g. Neurobiotics)" required value={newCourse.title} onChange={(e) => setNewCourse((prev) => ({ ...prev, title: e.target.value }))} />
                      <input
                        type="email"
                        placeholder="Lecturer's email — becomes coordinator"
                        required
                        value={newCourse.lecturerEmail}
                        onChange={(e) => setNewCourse((prev) => ({ ...prev, lecturerEmail: e.target.value }))}
                      />
                      <select value={newCourse.programmeId} onChange={(e) => setNewCourse((prev) => ({ ...prev, programmeId: e.target.value }))}>
                        <option value="">No programme</option>
                        {programmes.filter((p) => p.departmentId === departmentId).map((p) => (
                          <option key={p.id} value={p.id}>{p.name}</option>
                        ))}
                      </select>
                      <select value={newCourse.academicSessionId} onChange={(e) => setNewCourse((prev) => ({ ...prev, academicSessionId: e.target.value }))}>
                        <option value="">Unscoped (no session)</option>
                        {sessions.map((s) => (
                          <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>
                        ))}
                      </select>
                      <input placeholder="Level (e.g. 300)" type="number" value={newCourse.level} onChange={(e) => setNewCourse((prev) => ({ ...prev, level: e.target.value }))} />
                      <input placeholder="Term (e.g. First)" value={newCourse.term} onChange={(e) => setNewCourse((prev) => ({ ...prev, term: e.target.value }))} />
                      <input placeholder="Credit units (defaults to 3)" type="number" min="1" value={newCourse.creditUnits} onChange={(e) => setNewCourse((prev) => ({ ...prev, creditUnits: e.target.value }))} />
                      <button className="btn primary" type="submit" disabled={creatingCourse} style={{ width: "100%", justifyContent: "center" }}>
                        {creatingCourse ? "Creating…" : "Create & assign"}
                      </button>
                    </form>
                  )}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Courses awaiting your approval</span>
                  <p className="dash-sub">Self-created by a lecturer in your department — hidden from students until you approve.</p>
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
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Courses in {overview.department.name}</span>
                  {overview.courses.map((c) => (
                    <p key={c.id} className="dash-sub">
                      <strong>{c.code}</strong> — {c.title} · {c.coordinator_name} · {c.result_status}
                      {c.approval_status !== "approved" && ` · ${c.approval_status === "rejected" ? "rejected" : "awaiting approval"}`}
                      {c.archived_at && " · archived"}
                    </p>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Lecturers in {overview.department.name}</span>
                  {overview.lecturers.map((l) => (
                    <p key={l.id} className="dash-sub">{l.full_name} — {l.email}</p>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Students in {overview.department.name}</span>
                  <input
                    placeholder="Filter by name or matric number"
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && refresh(departmentId, nameFilter)}
                    style={{ marginBottom: 10 }}
                  />
                  {overview.students.map((s) => (
                    <p key={s.matric_number} className="dash-sub">{s.full_name} — {s.matric_number}</p>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
