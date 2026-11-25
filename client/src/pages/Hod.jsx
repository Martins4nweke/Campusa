import { useEffect, useState } from "react";
import WeightFields, { weightsError } from "../components/WeightFields.jsx";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import InstitutionLogo from "../components/InstitutionLogo.jsx";
import AdmissionSetup from "../components/AdmissionSetup.jsx";
import EntranceTestPanel from "../components/EntranceTestPanel.jsx";
import ApplicationsPanel from "../components/ApplicationsPanel.jsx";
import AdmissionStaff from "../components/AdmissionStaff.jsx";
import ProgrammeAdverts from "../components/ProgrammeAdverts.jsx";
import StreamsPanel from "../components/StreamsPanel.jsx";
import RegFormsPanel from "../components/RegFormsPanel.jsx";
import SignatureCard from "../components/SignatureCard.jsx";
import ServicesPanel from "../components/ServicesPanel.jsx";
import ProgrammeCoursesPanel from "../components/ProgrammeCoursesPanel.jsx";
import ClassListPanel from "../components/ClassListPanel.jsx";
import CourseTeamPanel from "../components/CourseTeamPanel.jsx";
import AdmissionListsPanel from "../components/AdmissionListsPanel.jsx";
import AdmissionsOverview from "../components/AdmissionsOverview.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import ResultsPanel from "../components/ResultsPanel.jsx";
import CollapsibleSection from "../components/CollapsibleSection.jsx";
import DepartmentActivity from "../components/DepartmentActivity.jsx";
import StaffActivityPanel from "../components/StaffActivityPanel.jsx";
import LectureDelivery from "../components/LectureDelivery.jsx"; // lecture delivery part 2 (2026-11-16)
import OfficeTabs, { TodoBox, useOfficeTab, NothingWaiting } from "../components/OfficeTabs.jsx";
import SubjectsPanel from "../components/SubjectsPanel.jsx";
import SubjectResultsInbox from "../components/SubjectResultsInbox.jsx";
import DepartmentPlanCard from "../components/DepartmentPlanCard.jsx";
import SubjectCatsPanel from "../components/SubjectCatsPanel.jsx";
import ProgrammeAssessmentPanel from "../components/ProgrammeAssessmentPanel.jsx";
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
  const [policyDraft, setPolicyDraft] = useState(null); // unsaved choice in the registration-policy section
  const [queue, setQueue] = useState([]);
  const [admissionQueue, setAdmissionQueue] = useState([]);
  const [carryOvers, setCarryOvers] = useState([]);
  const [nameFilter, setNameFilter] = useState("");
  const [error, setError] = useState(null);
  const [team, setTeam] = useState(null); // which course the HOD is changing the team of
  // Compulsory / Elective in bulk (2026-11-05): ticked course ids and the level shown.
  const [statusPick, setStatusPick] = useState([]);
  const [statusLevel, setStatusLevel] = useState("");
  const [statusBusy, setStatusBusy] = useState(false);
  const [notice, setNotice] = useState(null);

  const [promoteDeptId, setPromoteDeptId] = useState("");
  const [promoteEmail, setPromoteEmail] = useState("");
  const [decisionNotes, setDecisionNotes] = useState({});

  // Programmes + course creation/approval (see DECISIONS.md "Course
  // creation: HOD create+assign, lecturer self-serve + HOD approval, and
  // Programmes"). All scoped to the currently-selected `departmentId`
  // above, same as overview/queue/admissionQueue.
  const [programmes, setProgrammes] = useState([]);
  const [courseApprovals, setCourseApprovals] = useState([]);
  const [approvalReasons, setApprovalReasons] = useState({});
  const [showNewCourse, setShowNewCourse] = useState(false);
  const [showNewProgramme, setShowNewProgramme] = useState(false);
  const [newProgramme, setNewProgramme] = useState({ name: "", level: "undergraduate", durationYears: "4", degreeAwarded: "", examName: "", examFirst: "", examLast: "" });
  const [editProg, setEditProg] = useState(null);
  const [newCourse, setNewCourse] = useState({ code: "", title: "", lecturerEmail: "", academicSessionId: "", level: "", term: "", programmeId: "", creditUnits: "", quizWeight: "20", assignmentWeight: "10" });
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

  // Tabs (2026-10-21): one group of sections at a time. The admissions office has its own set.
  const admissionsMode = isAdmissionsDept || (showAdmissions && !currentDepartment);
  const [acadTab, setAcadTab] = useOfficeTab("hod", ["todo", "staff", "delivery", "courses", "students", "results", "settings"], "todo");
  const [admTab, setAdmTab] = useOfficeTab("hod-admissions", ["overview", "setup", "tests", "applicants", "staff", "settings"], "overview");
  const tab = admissionsMode ? admTab : acadTab;
  const setTab = admissionsMode ? setAdmTab : setAcadTab;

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
        // A bell notification links here with ?activity=<department>: open that department.
        const linked = new URLSearchParams(window.location.search).get("activity");
        const pick = departments.find((d) => d.id === linked) || departments[0];
        if (pick) setDepartmentId(pick.id);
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

  // HOD create+assign a course directly (see DECISIONS.md) — the
  // assigned lecturer becomes coordinator with full coordinator powers
  // (roster upload, modules, CA weight, everything) exactly as if
  // they'd self-created it; auto-approved, so it's immediately visible
  // to students for registration once the coordinator uploads a roster.
  async function saveProgramme() {
    try {
      await staffApi.hodUpdateProgramme(editProg.id, { name: editProg.name, level: editProg.level, durationYears: Number(editProg.durationYears), degreeAwarded: editProg.degreeAwarded, examName: editProg.examName, examFirst: editProg.examFirst === "" ? null : Number(editProg.examFirst), examLast: editProg.examLast === "" ? null : Number(editProg.examLast) });
      setProgrammes((prev) => prev.map((p) => (p.id === editProg.id ? { ...p, name: editProg.name.trim(), level: editProg.level, durationYears: Number(editProg.durationYears), degreeAwarded: editProg.degreeAwarded.trim() || null, examName: editProg.examName.trim() || null, examFirst: editProg.examFirst === "" ? null : Number(editProg.examFirst), examLast: editProg.examLast === "" ? null : Number(editProg.examLast) } : p)));
      flash(`Programme "${editProg.name.trim()}" updated.`);
      setEditProg(null);
    } catch (err) {
      setError(err.message);
    }
  }
  async function createProgramme(e) {
    e.preventDefault();
    if (!departmentId) return;
    setError(null);
    try {
      const { programme } = await staffApi.hodCreateProgramme(departmentId, { ...newProgramme, durationYears: Number(newProgramme.durationYears) });
      setProgrammes((prev) => [...prev, { id: programme.id, name: programme.name, departmentId: programme.department_id, durationYears: programme.duration_years, level: programme.level, degreeAwarded: programme.degree_awarded, examName: programme.exam_name, examFirst: programme.exam_first ?? null, examLast: programme.exam_last ?? null }]);
      setNewProgramme({ name: "", level: "undergraduate", durationYears: "4", degreeAwarded: "", examName: "", examFirst: "", examLast: "" });
      setShowNewProgramme(false);
      flash(`Programme "${programme.name}" created.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function createCourse(e) {
    e.preventDefault();
    if (!departmentId) return;
    const weightProblem = isAdmissionsDept ? null : weightsError(newCourse.quizWeight, newCourse.assignmentWeight);
    if (weightProblem) return setError(weightProblem);
    setCreatingCourse(true);
    setError(null);
    try {
      const { course, coordinator, coLecturers, notAdded } = await staffApi.hodCreateCourse(departmentId, {
        ...newCourse,
        level: newCourse.level ? Number(newCourse.level) : null,
        creditUnits: newCourse.creditUnits ? Number(newCourse.creditUnits) : null,
        ...(isAdmissionsDept ? {} : { quizWeightPercent: Number(newCourse.quizWeight), assignmentWeightPercent: Number(newCourse.assignmentWeight) }),
      });
      setNewCourse({ code: "", title: "", lecturerEmail: "", academicSessionId: "", level: "", term: "", programmeId: "", creditUnits: "", quizWeight: "20", assignmentWeight: "10" });
      setShowNewCourse(false);
      flash(`"${course.title}" created — ${coordinator.fullName} is its coordinator.${coLecturers?.length ? ` Co-lecturers: ${coLecturers.map((x) => x.fullName).join(", ")}.` : ""}${notAdded?.length ? ` Not added: ${notAdded.join(", ")}.` : ""}`);
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    } finally {
      setCreatingCourse(false);
    }
  }

  // How students of this department may register earlier-semester / earlier-level courses.
  async function saveBackRegPolicy() {
    if (policyDraft == null) return;
    setError(null);
    try {
      await staffApi.hodSetBackRegPolicy(departmentId, policyDraft);
      flash("Registration policy saved.");
      setPolicyDraft(null);
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  // Mark the ticked courses Compulsory (C) or Elective (E).
  async function markCourseStatus(status) {
    // Only this department's courses (ticks left over from another department are ignored).
    const ids = statusPick.filter((id) => (overview?.courses || []).some((c) => c.id === id));
    if (!ids.length) { setStatusPick([]); return; }
    setError(null);
    setStatusBusy(true);
    try {
      const r = await staffApi.hodSetCourseStatus(departmentId, ids, status);
      flash(`${r.changed} course${r.changed === 1 ? "" : "s"} marked ${status === "C" ? "Compulsory (C)" : "Elective (E)"}${r.unchanged ? `, ${r.unchanged} already ${status}` : ""}.`);
      setStatusPick([]);
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    } finally {
      setStatusBusy(false);
    }
  }

  // Carry-over ruling: a course entered for an earlier semester that is a
  // first-time registration, not a carry-over. Applies to every student on
  // it, including those who have already registered.
  async function setCarryoverRuling(courseId, notCarryover) {
    setError(null);
    try {
      await staffApi.hodSetCarryoverRuling(courseId, notCarryover);
      flash(notCarryover ? "Ruled: not a carry-over. Students will see it as a normal first-time registration." : "Ruling removed.");
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  // HOD changes a course's coordinator, or adds a lecturer / invigilator to it.
  async function saveTeam(e) {
    e.preventDefault();
    if (!departmentId || !team) return;
    setError(null);
    try {
      if (team.mode === "coordinator") {
        const r = await staffApi.hodChangeCoordinator(departmentId, team.id, { email: team.email, removeOutgoing: team.remove });
        flash(`${r.coordinator.fullName} is now the coordinator of ${r.course.code}.`);
      } else {
        const r = await staffApi.hodAddCourseTeam(departmentId, team.id, { email: team.email, role: team.role });
        flash(`${r.member.fullName} added as ${r.member.role === "invigilator" ? "an invigilator" : "a co-lecturer"}.`);
      }
      setTeam(null);
      refresh(departmentId, nameFilter);
    } catch (err) {
      setError(err.message);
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

  // Shown above the tabs only when the HOD heads more than one department.
  const departmentPicker = myDepartments.length > 1 ? (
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
  ) : null;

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

        {(myDepartments.length > 0 || showAdmissions) && departmentPicker}
        {(myDepartments.length > 0 || showAdmissions) && (
          <>
            {admissionsMode && (
              <h2 style={{ fontSize: 18, margin: "4px 0 12px" }}>Admissions — {admissions.department?.name || myDepartments.find((d) => d.is_admissions)?.name}</h2>
            )}
            {admissionsMode ? (
              <TodoBox items={[{ label: "test papers to approve", count: courseApprovals.length, tab: "tests" }]} onGo={setTab} />
            ) : (
              <TodoBox
                items={[
                  { label: `result${queue.length === 1 ? "" : "s"} to approve`, count: queue.length, tab: "todo" },
                  { label: `new student${admissionQueue.length === 1 ? "" : "s"} to approve`, count: admissionQueue.length, tab: "todo" },
                  { label: `course${courseApprovals.length === 1 ? "" : "s"} to approve`, count: courseApprovals.length, tab: "todo" },
                ]}
                onGo={setTab}
              />
            )}
            <OfficeTabs
              value={tab}
              onChange={setTab}
              tabs={
                admissionsMode
                  ? [
                      { key: "overview", label: "Overview" },
                      { key: "setup", label: "Setup" },
                      { key: "tests", label: "Entrance tests", count: courseApprovals.length },
                      { key: "applicants", label: "Applicants" },
                      { key: "staff", label: "Staff activity" },
                      { key: "settings", label: "Settings" },
                    ]
                  : [
                      { key: "todo", label: "To do", count: queue.length + admissionQueue.length + courseApprovals.length },
                      { key: "staff", label: "Staff & activity" },
                      { key: "delivery", label: "Lecture delivery" },
                      { key: "courses", label: "Courses & programmes" },
                      { key: "students", label: "Students" },
                      { key: "results", label: "Results" },
                      { key: "settings", label: "Settings" },
                    ]
              }
            />
          </>
        )}

        {showAdmissions && (
          <>
            {tab === "overview" && <AdmissionsOverview defaultOpen />}
            {tab === "setup" && <AdmissionSetup part="settings" />}
            {tab === "setup" && <AdmissionSetup part="programmes" />}
            {tab === "setup" && <ProgrammeAdverts />}
            {tab === "tests" && <EntranceTestPanel />}
            {tab === "applicants" && <ApplicationsPanel defaultOpen role="admissions" />}
            {tab === "applicants" && <AdmissionListsPanel />}
          </>
        )}

        {myDepartments.length === 0 && !showAdmissions && promoteCard}

        {myDepartments.length === 0 ? (
          <p className="dash-sub">You aren't the head of any department yet.</p>
        ) : (
          <>

            {!isAdmissionsDept && tab === "settings" && overview && <DepartmentPlanCard departmentId={overview.department.id} />}

            {!isAdmissionsDept && tab === "settings" && (
            <CollapsibleSection title="Departmental seal" defaultOpen>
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

            {!isAdmissionsDept && tab === "settings" && <SignatureCard hod />}

            {!isAdmissionsDept && tab === "results" && (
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
                {!isAdmissionsDept && tab === "todo" && queue.length + admissionQueue.length + courseApprovals.length === 0 && <NothingWaiting />}
                {!isAdmissionsDept && tab === "todo" && queue.length > 0 && (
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

                {!isAdmissionsDept && tab === "results" && (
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

                {!isAdmissionsDept && tab === "todo" && admissionQueue.length > 0 && (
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

                {!isAdmissionsDept && tab === "students" && <ClassListPanel departmentId={overview.department.id} programmes={programmes} />}
                {!isAdmissionsDept && tab === "students" && (
                <CollapsibleSection title="Registering earlier-semester courses"
                  subtitle={`How students in ${overview.department.name} may register a course from an earlier semester or level.`}>
                  <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
                    {[
                      ["standard", "Standard (current rules)", "An earlier semester of the current session, once a later semester is confirmed. A course from an earlier session only if the student has a confirmed registration for that period."],
                      ["current_only", "Current semester only", "Students register only the current semester's courses. Earlier-semester courses stay closed, except ones you rule out as not a carry-over."],
                      ["earlier_levels", "Earlier semesters and levels", "A student whose current semester registration is confirmed (or who is fee-exempt) may also register courses from any earlier semester or level, for carry-overs and missed courses."],
                    ].map(([value, title, text]) => (
                      <label key={value} style={{ display: "flex", gap: 8, alignItems: "flex-start" }}>
                        <input
                          type="radio"
                          name="back-reg-policy"
                          checked={(policyDraft ?? overview.department.backRegistrationPolicy) === value}
                          onChange={() => setPolicyDraft(value)}
                        />
                        <span><strong>{title}</strong><br /><span className="dash-sub">{text}</span></span>
                      </label>
                    ))}
                    <div>
                      <button
                        className="btn primary tiny"
                        disabled={policyDraft == null || policyDraft === overview.department.backRegistrationPolicy}
                        onClick={saveBackRegPolicy}
                      >
                        Save policy
                      </button>
                    </div>
                  </div>
                </CollapsibleSection>
                )}

                {!isAdmissionsDept && tab === "students" && (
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

                {!isAdmissionsDept && tab === "students" && (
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
                            {s.professional && (
                              <p className="dash-sub" style={{ margin: 0 }}>
                                {s.professional.programmeName} · subjects:{" "}
                                {s.professional.subjects.length === 0 ? "none registered" : s.professional.subjects.map((x) => `${x.code} ${({ passed: "passed", passed_resit: "passed (resit)", failed: "failed", incomplete: "incomplete", pending: "not final" })[x.state] || x.state}${x.detail ? ` (${x.detail})` : ""}`).join(" · ")}
                              </p>
                            )}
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

                {!isAdmissionsDept && tab === "courses" && (
                <CollapsibleSection title={`Programmes in ${overview.department.name}`}
                  subtitle="You create your department's programmes, undergraduate and postgraduate. The Admissions office sets pass marks and opens a programme for applications.">
                  <button className="btn" onClick={() => setShowNewProgramme((v) => !v)}>{showNewProgramme ? "Cancel" : "+ New programme"}</button>
                  {showNewProgramme && (
                    <form onSubmit={createProgramme} className="new-exam-form">
                      <input placeholder="Programme name (e.g. Physiotherapy)" required value={newProgramme.name} onChange={(e) => setNewProgramme((p) => ({ ...p, name: e.target.value }))} />
                      <select value={newProgramme.level} onChange={(e) => setNewProgramme((p) => ({ ...p, level: e.target.value }))}>
                        <option value="undergraduate">Undergraduate</option>
                        <option value="postgraduate">Postgraduate</option>
                      </select>
                      <input type="number" min="1" max="10" placeholder="Duration (years)" required value={newProgramme.durationYears} onChange={(e) => setNewProgramme((p) => ({ ...p, durationYears: e.target.value }))} />
                      <input placeholder="Degree awarded (optional, e.g. B.MR Physiotherapy)" value={newProgramme.degreeAwarded} onChange={(e) => setNewProgramme((p) => ({ ...p, degreeAwarded: e.target.value }))} />
                      <input placeholder="Professional exam name (optional, e.g. DPT or MBBS)" maxLength={30} value={newProgramme.examName} onChange={(e) => setNewProgramme((p) => ({ ...p, examName: e.target.value }))} />
                      <span className="dash-sub" style={{ display: "flex", gap: 6, alignItems: "center" }}>
                        Exam numbers from
                        <input type="number" min="1" max="12" style={{ width: 64 }} placeholder="e.g. 2" value={newProgramme.examFirst} onChange={(e) => setNewProgramme((p) => ({ ...p, examFirst: e.target.value }))} />
                        to
                        <input type="number" min="1" max="12" style={{ width: 64 }} placeholder="e.g. 5" value={newProgramme.examLast} onChange={(e) => setNewProgramme((p) => ({ ...p, examLast: e.target.value }))} />
                        <small>(optional, the exams your school has)</small>
                      </span>
                      <button className="btn" type="submit">Create programme</button>
                    </form>
                  )}
                  <StreamsPanel departmentId={departmentId} programmes={programmes} />
                  {programmes.filter((p) => p.departmentId === departmentId).length === 0 ? (
                    <p className="dash-sub">No programmes in this department yet.</p>
                  ) : (
                    <table className="data-table">
                      <thead><tr><th>Programme</th><th>Level</th><th>Duration</th><th>Degree awarded</th><th>Professional exam</th><th></th></tr></thead>
                      <tbody>
                        {programmes.filter((p) => p.departmentId === departmentId).map((p) => (
                          editProg?.id === p.id ? (
                            <tr key={p.id}>
                              <td><input value={editProg.name} onChange={(e) => setEditProg((x) => ({ ...x, name: e.target.value }))} /></td>
                              <td>
                                <select value={editProg.level} onChange={(e) => setEditProg((x) => ({ ...x, level: e.target.value }))}>
                                  <option value="undergraduate">Undergraduate</option>
                                  <option value="postgraduate">Postgraduate</option>
                                </select>
                              </td>
                              <td><input type="number" min="1" max="10" style={{ width: 70 }} value={editProg.durationYears} onChange={(e) => setEditProg((x) => ({ ...x, durationYears: e.target.value }))} /></td>
                              <td><input value={editProg.degreeAwarded} onChange={(e) => setEditProg((x) => ({ ...x, degreeAwarded: e.target.value }))} /></td>
                              <td>
                                <input maxLength={30} placeholder="DPT, MBBS..." value={editProg.examName} onChange={(e) => setEditProg((x) => ({ ...x, examName: e.target.value }))} />
                                <div style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 4 }}>
                                  <input type="number" min="1" max="12" style={{ width: 56 }} placeholder="from" value={editProg.examFirst} onChange={(e) => setEditProg((x) => ({ ...x, examFirst: e.target.value }))} />
                                  to
                                  <input type="number" min="1" max="12" style={{ width: 56 }} placeholder="to" value={editProg.examLast} onChange={(e) => setEditProg((x) => ({ ...x, examLast: e.target.value }))} />
                                </div>
                              </td>
                              <td style={{ whiteSpace: "nowrap" }}>
                                <button className="btn primary" type="button" onClick={saveProgramme}>Save</button>{" "}
                                <button className="btn" type="button" onClick={() => setEditProg(null)}>Cancel</button>
                              </td>
                            </tr>
                          ) : (
                          <tr key={p.id}>
                            <td>{p.name}</td>
                            <td>{p.level === "postgraduate" ? "Postgraduate" : "Undergraduate"}</td>
                            <td>{p.durationYears} year{p.durationYears === 1 ? "" : "s"}</td>
                            <td>{p.degreeAwarded || "—"}</td>
                            <td>{p.examName || "—"}{p.examFirst && p.examLast ? ` (${p.examFirst} to ${p.examLast})` : ""}</td>
                            <td><button className="btn" type="button" onClick={() => setEditProg({ id: p.id, name: p.name, level: p.level || "undergraduate", durationYears: String(p.durationYears), degreeAwarded: p.degreeAwarded || "", examName: p.examName || "", examFirst: p.examFirst ?? "", examLast: p.examLast ?? "" })}>Edit</button></td>
                          </tr>
                          )
                        ))}
                      </tbody>
                    </table>
                  )}
                </CollapsibleSection>
                )}

                {tab === (isAdmissionsDept ? "tests" : "courses") && (
                <CollapsibleSection title={isAdmissionsDept ? "Create a test paper" : "Create & assign a course"}
                  subtitle={isAdmissionsDept
                    ? "One test paper per programme (e.g. “Medicine entrance test 2025/2026”). Its lead question setter builds the test in Exams & Quizzes; then link it to its programme under Entrance tests."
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
                        <input
                          placeholder="Co-lecturers' emails, comma-separated (optional)"
                          value={newCourse.coLecturerEmails || ""}
                          onChange={(e) => setNewCourse((prev) => ({ ...prev, coLecturerEmails: e.target.value }))}
                        />
                      )}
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
                          <span className="eyebrow">Grade weights</span>
                          <WeightFields
                            quiz={newCourse.quizWeight}
                            assignment={newCourse.assignmentWeight}
                            onChange={(w) => setNewCourse((prev) => ({ ...prev, quizWeight: w.quiz, assignmentWeight: w.assignment }))}
                          />
                        </>
                      )}
                      <button className="btn primary" type="submit" disabled={creatingCourse} style={{ width: "100%", justifyContent: "center" }}>
                        {creatingCourse ? "Creating…" : isAdmissionsDept ? "Create test paper" : "Create & assign"}
                      </button>
                    </form>
                  )}
                </CollapsibleSection>
                )}

                {!(isAdmissionsDept && courseApprovals.length === 0) && (isAdmissionsDept ? tab === "tests" : tab === "todo" && courseApprovals.length > 0) && (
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

                {tab === (isAdmissionsDept ? "tests" : "courses") && (
                <CollapsibleSection title={isAdmissionsDept ? `Test papers (${overview.courses.length})` : `Courses in ${overview.department.name}`}>
                  {(() => {
                    // Compulsory / Elective in bulk: tick courses (optionally one level), then Mark C or Mark E.
                    const shownCourses = isAdmissionsDept || !statusLevel ? overview.courses : overview.courses.filter((c) => String(c.level ?? "none") === statusLevel);
                    const levels = [...new Set(overview.courses.map((c) => c.level ?? "none"))].sort((a, b) => (a === "none" ? 1 : b === "none" ? -1 : a - b));
                    const allTicked = shownCourses.length > 0 && shownCourses.every((c) => statusPick.includes(c.id));
                    const tick = (id) => setStatusPick((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
                    const nC = overview.courses.filter((c) => c.course_status !== "E").length;
                    const nPicked = statusPick.filter((id) => overview.courses.some((c) => c.id === id)).length;
                    return (
                      <>
                  {!isAdmissionsDept && (
                    <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
                      <span className="dash-sub">{nC} compulsory (C) · {overview.courses.length - nC} elective (E)</span>
                      <select value={statusLevel} onChange={(e) => setStatusLevel(e.target.value)} aria-label="Show courses of one level">
                        <option value="">All levels</option>
                        {levels.map((l) => <option key={l} value={String(l)}>{l === "none" ? "No level" : `${l}L`}</option>)}
                      </select>
                      <button className="btn tiny" type="button" onClick={() => setStatusPick((cur) => [...new Set([...cur, ...shownCourses.map((c) => c.id)])])}>Select all{statusLevel ? " shown" : ""}</button>
                      <button className="btn tiny" type="button" onClick={() => setStatusPick([])} disabled={!nPicked}>Clear</button>
                      <button className="btn tiny primary" type="button" onClick={() => markCourseStatus("C")} disabled={!nPicked || statusBusy}>Mark C ({nPicked})</button>
                      <button className="btn tiny" type="button" onClick={() => markCourseStatus("E")} disabled={!nPicked || statusBusy}>Mark E ({nPicked})</button>
                    </div>
                  )}
                  <table className="data-table">
                    <thead><tr>{!isAdmissionsDept && <th><input type="checkbox" aria-label="Tick every course shown" checked={allTicked} onChange={() => setStatusPick((cur) => (allTicked ? cur.filter((id) => !shownCourses.some((c) => c.id === id)) : [...new Set([...cur, ...shownCourses.map((c) => c.id)])]))} /></th>}<th>Code</th>{!isAdmissionsDept && <th title="C = compulsory (must be passed to graduate), E = elective">C/E</th>}<th>Title</th><th>{isAdmissionsDept ? "Lead question setter" : "Coordinator"}</th><th>Status</th>{!isAdmissionsDept && <th title="Rule out carry-over for a course entered for an earlier semester that students are registering for the first time">Carry-over</th>}</tr></thead>
                    <tbody>
                      {shownCourses.map((c) => (
                        <tr key={c.id}>
                          {!isAdmissionsDept && <td><input type="checkbox" aria-label={`Tick ${c.code}`} checked={statusPick.includes(c.id)} onChange={() => tick(c.id)} /></td>}
                          <td className="mono">{c.code}{!isAdmissionsDept && c.level ? <div className="dash-sub" style={{ fontSize: 11 }}>{c.level}L{c.term ? ` · ${c.term}` : ""}</div> : null}</td>
                          {!isAdmissionsDept && <td><strong title={c.course_status === "E" ? "Elective" : "Compulsory"}>{c.course_status === "E" ? "E" : "C"}</strong></td>}
                          <td>{c.title}</td>
                          <td>
                            {c.coordinator_name}
                            {!isAdmissionsDept && (
                              team && team.id === c.id && team.mode === "manage" ? (
                                <CourseTeamPanel departmentId={departmentId} courseId={c.id} onClose={() => setTeam(null)} onChanged={() => refresh(departmentId, nameFilter)} />
                              ) : team && team.id === c.id ? (
                                <form onSubmit={saveTeam} className="row" style={{ gap: 6, flexWrap: "wrap", marginTop: 4 }}>
                                  <input type="email" required autoFocus placeholder="Lecturer's email" value={team.email} onChange={(e) => setTeam((t) => ({ ...t, email: e.target.value }))} style={{ width: 200 }} />
                                  {team.mode === "add" && (
                                    <select value={team.role} onChange={(e) => setTeam((t) => ({ ...t, role: e.target.value }))}>
                                      <option value="co_lecturer">Co-lecturer</option>
                                      <option value="invigilator">Invigilator</option>
                                    </select>
                                  )}
                                  {team.mode === "coordinator" && (
                                    <label style={{ fontSize: 12 }}>
                                      <input type="checkbox" checked={team.remove} onChange={(e) => setTeam((t) => ({ ...t, remove: e.target.checked }))} /> remove previous coordinator
                                    </label>
                                  )}
                                  <button className="btn tiny primary" type="submit">Save</button>
                                  <button className="btn tiny" type="button" onClick={() => setTeam(null)}>Cancel</button>
                                </form>
                              ) : (
                                <div style={{ display: "flex", gap: 6, marginTop: 4, flexWrap: "wrap" }}>
                                  <button className="btn tiny" type="button" onClick={() => setTeam({ id: c.id, mode: "coordinator", email: "", role: "co_lecturer", remove: false })}>Change coordinator</button>
                                  <button className="btn tiny" type="button" onClick={() => setTeam({ id: c.id, mode: "add", email: "", role: "co_lecturer", remove: false })}>Add lecturer</button>
                                  <button className="btn tiny" type="button" onClick={() => setTeam({ id: c.id, mode: "manage" })}>Team / remove</button>
                                </div>
                              )
                            )}
                          </td>
                          <td>
                            {isAdmissionsDept ? (c.approval_status === "approved" ? "active" : "") : c.result_status}
                            {c.approval_status !== "approved" && ` · ${c.approval_status === "rejected" ? "rejected" : "awaiting approval"}`}
                            {c.archived_at && " · archived"}
                          </td>
                          {!isAdmissionsDept && (
                            <td>
                              {c.not_carryover ? (
                                <>Not a carry-over <button className="btn tiny" onClick={() => setCarryoverRuling(c.id, false)}>Undo</button></>
                              ) : (
                                <button className="btn tiny" title="Students registering this earlier-semester course are doing it for the first time" onClick={() => setCarryoverRuling(c.id, true)}>Rule out carry-over</button>
                              )}
                            </td>
                          )}
                        </tr>
                      ))}
                      {shownCourses.length === 0 && <tr><td colSpan={isAdmissionsDept ? 4 : 7} className="data-table-empty">{isAdmissionsDept ? "No test papers yet." : overview.courses.length ? "No courses at this level." : "No courses yet."}</td></tr>}
                    </tbody>
                  </table>
                      </>
                    );
                  })()}
                </CollapsibleSection>
                )}

                {tab === "staff" && <StaffActivityPanel departmentIds={[overview.department.id]} defaultOpen />}
                {!isAdmissionsDept && tab === "delivery" && <LectureDelivery departmentId={overview.department.id} />}
                {!isAdmissionsDept && tab === "staff" && <DepartmentActivity departmentId={overview.department.id} />}
                {!isAdmissionsDept && tab === "results" && <SubjectResultsInbox />}
                {!isAdmissionsDept && tab === "courses" && <SubjectCatsPanel />}
                {!isAdmissionsDept && tab === "courses" && <SubjectsPanel departmentId={overview.department.id} departmentName={overview.department.name} />}
                {!isAdmissionsDept && tab === "courses" && <RegFormsPanel onOpenSettings={() => setTab("settings")} />}
                {!isAdmissionsDept && tab === "courses" && <ServicesPanel departmentId={overview.department.id} departmentName={overview.department.name} />}
                {!isAdmissionsDept && tab === "courses" && <ProgrammeCoursesPanel departmentId={overview.department.id} programmes={programmes} />}
                {!isAdmissionsDept && tab === "courses" && <ProgrammeAssessmentPanel departmentId={overview.department.id} departmentName={overview.department.name} />}

                {isAdmissionsDept ? tab === "tests" && <AdmissionStaff /> : tab === "staff" && (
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

                {!isAdmissionsDept && tab === "students" && (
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

        {tab === "settings" && (myDepartments.length > 0 || showAdmissions) && promoteCard}
      </main>
    </div>
  );
}
