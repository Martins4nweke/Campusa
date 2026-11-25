import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import StudentNav from "../components/StudentNav.jsx";
import Brand from "../components/Brand.jsx";
import SurveyPrompt from "../components/SurveyPrompt.jsx";
import { studentApi, getStoredStudent, clearStudentSession, setStudentSession, getStudentToken } from "../lib/studentApi.js";
import StandingFields from "../components/StandingFields.jsx";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { setPilotFlag, pilotKey } from "../lib/pilotFlag.js";
import CourseRegFormCard from "../components/CourseRegFormCard.jsx";
import "./StaffDashboard.css";
import "./ExamBuilder.css";
import "./Classroom.css";
import MyAttendance from "../components/MyAttendance.jsx";
import NavIcon from "../components/NavIcons.jsx";
import StudentAssignments from "../components/StudentAssignments.jsx";
import MyReminders from "../components/MyReminders.jsx";
import { BUILD, builtLabel } from "../lib/appVersion";
import ReminderAlerts from "../components/ReminderAlerts.jsx";
import ReminderPrefs from "../components/ReminderPrefs.jsx";
import StudentSubjectResults from "../components/StudentSubjectResults.jsx";

// "Courses" is the new tab added for course registration (see
// DECISIONS.md "Course registration: roster = eligibility, registration
// = access") and is now the default landing tab — a student's very
// first stop is registering, before there's anything to attend.
const TABS = ["Courses", "Fees", "Lectures", "Exams / CA", "Grades", "Academic record"];
const TAB_ICONS = { "Courses": "courses", "Fees": "accounts", "Lectures": "classroom", "Exams / CA": "exams", "Grades": "grading", "Academic record": "records" };

// The student portal's one page: register for eligible courses, pick a
// registered course, then switch between its lectures (with notes
// download), currently-open exams/CAs (with Start), and this student's
// own tabulated grades. Starting an exam hands off to the existing
// /session/:id/device-check → consent → ExamRoom flow untouched (see
// routes/studentPortal.js's /start route) — every proctoring feature is
// exactly what it already was, this page just skips retyping a matric
// number to get there.
// Compulsory / Elective badge (2026-11-05): C solid, E outlined.
function StatusBadge({ status }) {
  const e = status === "E";
  return (
    <span title={e ? "Elective: a failed elective does not stop you graduating" : "Compulsory: you must take and pass it to graduate"}
      style={{ flexShrink: 0, fontSize: 11, fontWeight: 700, padding: "1px 8px", borderRadius: 999, whiteSpace: "nowrap",
        border: "1px solid var(--ink, #1f2a24)", background: e ? "transparent" : "var(--ink, #1f2a24)", color: e ? "var(--ink, #1f2a24)" : "var(--paper, #fff)" }}>
      {e ? "E" : "C"}
    </span>
  );
}
// One line per course: the code, the title (cut with "..." when too long; hover shows all of it), the C/E badge, then the button.
const COURSE_ROW = { justifyContent: "space-between", alignItems: "center", gap: 10, flexWrap: "nowrap" };
const COURSE_TITLE = { flex: "1 1 0", minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", fontWeight: 700 };
const COURSE_BTN = { flexShrink: 0, whiteSpace: "nowrap" };

export default function StudentPortal() {
  const navigate = useNavigate();
  const [student, setStudent] = useState(getStoredStudent());
  const [editStanding, setEditStanding] = useState(false);
  const [stLevel, setStLevel] = useState("");
  const [stStage, setStStage] = useState("");
  const [stError, setStError] = useState("");
  const [stStreams, setStStreams] = useState([]);
  const [stStream, setStStream] = useState("");
  const [stProgrammes, setStProgrammes] = useState([]);
  const [stProgramme, setStProgramme] = useState("");
  const [stRange, setStRange] = useState(null); // the exam numbers this student's programme has
  // No programme yet: a box the student must fill before using the portal (2026-11-05).
  const [needsProgramme, setNeedsProgramme] = useState(false);
  // Remember on this device whether the 3D lab pilot is running for this student (2026-11-05). Since 2026-11-17 the
  // Ossevia link always shows in the side menu; the lab page says when it isn't open to this student.
  useEffect(() => { subscriptionApi.medvrOpen("student").then((r) => { setPilotFlag(pilotKey(getStoredStudent()), r.pilot === true); }).catch(() => {}); }, []);
  const [pickProgramme, setPickProgramme] = useState("");
  const [pickError, setPickError] = useState("");
  const [pickSaving, setPickSaving] = useState(false);
  // Keep the level and professional exam up to date with what staff may have set.
  useEffect(() => {
    studentApi.getStanding().then((s) => {
      setStudent((cur) => {
        if (!cur) return cur;
        setStStreams(s.streams || []);
        setStProgrammes(s.programmes || []);
        setStProgramme(s.programmeId || "");
        setNeedsProgramme(!!s.needsProgramme);
        setStRange({ first: s.examFirst, last: s.examLast, examName: s.programmeExamName });
        setStStream(s.streamId || "");
        const next = { ...cur, currentLevel: s.currentLevel, professionalStage: s.professionalStage, examLabel: s.examLabel, levelSource: s.levelSource, standingLocked: s.locked, streamName: s.streamName };
        setStudentSession(getStudentToken(), next);
        return next;
      });
    }).catch(() => {});
  }, []);
  async function saveProgramme(e) {
    e.preventDefault();
    if (!pickProgramme) return;
    setPickError("");
    setPickSaving(true);
    try {
      const s = await studentApi.setProgramme(pickProgramme);
      setStProgrammes(s.programmes || []);
      setStProgramme(s.programmeId || "");
      setStStreams(s.streams || []);
      setStRange({ first: s.examFirst, last: s.examLast, examName: s.programmeExamName });
      setNeedsProgramme(!!s.needsProgramme);
    } catch (err) {
      setPickError(err.message);
    } finally {
      setPickSaving(false);
    }
  }
  async function saveStanding(e) {
    e.preventDefault();
    setStError("");
    try {
      const s = await studentApi.setStanding(Number(stLevel), stStage ? Number(stStage) : null, stStream, stProgramme);
      setStRange({ first: s.examFirst, last: s.examLast, examName: s.programmeExamName });
      setStStreams(s.streams || []);
      const next = { ...student, currentLevel: s.currentLevel, professionalStage: s.professionalStage, examLabel: s.examLabel, levelSource: s.levelSource, standingLocked: s.locked, streamName: s.streamName };
      setStudentSession(getStudentToken(), next);
      setStudent(next);
      setEditStanding(false);
    } catch (err) {
      setStError(err.message);
    }
  }

  // `courses` holds every course the student is ELIGIBLE for (on the
  // roster), registered or not — the "Courses" tab splits it by
  // `registered_at`. The course-switcher dropdown, though, only ever
  // offers REGISTERED ones, since lectures/exams/grades 404 for a course
  // the student hasn't registered (see studentPortal.js's
  // loadEnrolledCourse).
  const [courses, setCourses] = useState([]);
  // Which semester's courses the "Available to register" list shows:
  // null = the institution's current semester (the default).
  const [semesterInfo, setSemesterInfo] = useState({ currentLabel: null, semesters: [] });
  const [viewSemester, setViewSemester] = useState(null);
  // "" = current semester (default); "__all" = whole record; else a group key.
  const [recordView, setRecordView] = useState("");
  const [recordGroups, setRecordGroups] = useState([]);
  const [courseId, setCourseId] = useState(null);
  const [tab, setTab] = useState(() => {
    const t = new URLSearchParams(window.location.search).get("tab"); // ?tab=Grades from the student home (2026-11-23)
    return TABS.includes(t) ? t : "Courses";
  });

  const [lectures, setLectures] = useState([]);
  const [exams, setExams] = useState([]);
  const [grades, setGrades] = useState(null);
  // Cumulative CGPA/classification + per-semester GPA (see DECISIONS.md
  // "Per-semester GPA") — institution-wide, not scoped to `courseId` like
  // the tabs above, so this loads once on mount rather than in the
  // per-course `refresh` below.
  const [academicRecord, setAcademicRecord] = useState(null);
  // Transcript (see DECISIONS.md "Transcript: eligibility-gated request
  // + sign-off") — eligibility and status are separate calls since
  // eligibility is checked freshly each load (it can flip as results
  // move through the chain) while status tracks a specific request once
  // one exists.
  const [transcript, setTranscript] = useState({ eligibility: null, status: null });
  const [transcriptBusy, setTranscriptBusy] = useState(false);

  // Official transcript (see varsitor-pending-corrections.md Section B)
  // — the institution-to-institution copy, grouped under the same
  // "Transcript Request" area as Student transcript above, but its own
  // state: a student can have several of these open at once (one per
  // destination organization), so this tracks a fee schedule, a request
  // form, and a full history list rather than one status object.
  const [officialTranscript, setOfficialTranscript] = useState({ fees: null, history: [] });
  const [officialTranscriptForm, setOfficialTranscriptForm] = useState({ destinationOrgName: "", destinationEmail: "", region: "national" });
  const [officialTranscriptBusy, setOfficialTranscriptBusy] = useState(false);
  const [officialTranscriptReceiptBusy, setOfficialTranscriptReceiptBusy] = useState(null); // holds the request id currently uploading

  // Verification of Academic Records (see varsitor-pending-corrections.md
  // Section H) — same shape as Official transcript above, one flat fee
  // instead of a 5-tier regional schedule.
  const [academicVerification, setAcademicVerification] = useState({ fees: null, history: [] });
  const [academicVerificationForm, setAcademicVerificationForm] = useState({ destinationOrgName: "", destinationEmail: "", requestDetail: "" });
  const [academicVerificationBusy, setAcademicVerificationBusy] = useState(false);
  const [academicVerificationReceiptBusy, setAcademicVerificationReceiptBusy] = useState(null);

  // Graduation status (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6) —
  // read-only: null until a Dean has ever declared this student.
  const [graduation, setGraduation] = useState(null);

  // Semester registration (see DECISIONS.md "Semester registration:
  // separate from course registration, gated by payment or exemption")
  // — distinct from per-course registration below: a one-time-per-term
  // administrative step (Accounts confirms payment, or it's auto/
  // exempt) that has to be done before a session/term-scoped course can
  // be registered for at all. `semesterReg.session`/`term` come from
  // whatever the institution currently has marked "current" — there's
  // nothing to pick here, same "default to now" convention as the rest
  // of the app.
  const [semesterReg, setSemesterReg] = useState({ session: null, term: null, registration: null, fees: null });
  const [semesterRegBusy, setSemesterRegBusy] = useState(false);
  // Receipt upload (see DECISIONS.md "Semester registration: receipt
  // upload") — proof of payment attached to a pending_payment row;
  // `receiptBusy` only guards the upload button, not the whole card.
  const [receiptBusy, setReceiptBusy] = useState(false);
  // Same receipt-upload pattern, applied to the transcript request below
  // (2026-09-29) — a separate busy flag since the two upload buttons are
  // independent of each other.
  const [transcriptReceiptBusy, setTranscriptReceiptBusy] = useState(false);

  const [error, setError] = useState(null);
  const [busyExamId, setBusyExamId] = useState(null);
  const [busyCourseId, setBusyCourseId] = useState(null);
  // Whiteboard snapshots, shown inline right in the lecture list (see
  // DECISIONS.md "Whiteboard snapshots: surfaced automatically in the
  // lecture list, not just the detail view") rather than only inside
  // the recording page. `openSnapshotsLectureId` is which lecture's
  // strip is currently expanded (null = none); `snapshotsByLecture`
  // caches each lecture's fetched images by id so re-toggling open
  // doesn't re-fetch.
  const [openSnapshotsLectureId, setOpenSnapshotsLectureId] = useState(null);
  const [snapshotsByLecture, setSnapshotsByLecture] = useState({});

  async function toggleSnapshots(lecture) {
    if (openSnapshotsLectureId === lecture.id) {
      setOpenSnapshotsLectureId(null);
      return;
    }
    setOpenSnapshotsLectureId(lecture.id);
    if (snapshotsByLecture[lecture.id]) return; // already fetched
    try {
      const { boardSnapshots } = await studentApi.getBoardSnapshots(lecture.id);
      setSnapshotsByLecture((prev) => ({ ...prev, [lecture.id]: boardSnapshots }));
    } catch (err) {
      setError(err.message);
    }
  }

  const loadCourses = useCallback(() => {
    return studentApi
      .listCourses()
      .then(({ courses, semester, recordGroups: groups }) => {
        setCourses(courses);
        if (semester) setSemesterInfo(semester);
        setRecordGroups(groups || []);
        const registered = courses.filter((c) => c.registered_at);
        // Keep the current selection if it's still registered; otherwise
        // fall back to the first registered course (or none).
        setCourseId((prev) => (registered.some((c) => c.id === prev) ? prev : registered[0]?.id || null));
        return courses;
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!student) {
      navigate("/student/login");
      return;
    }
    loadCourses();
    try { studentApi.saveTimeZone(Intl.DateTimeFormat().resolvedOptions().timeZone).catch(() => {}); } catch { /* ignore */ }
    studentApi.getAcademicRecord().then(setAcademicRecord).catch((err) => setError(err.message));
    refreshTranscript();
    refreshOfficialTranscript();
    refreshAcademicVerification();
    refreshSemesterReg();
    studentApi.getGraduationStatus().then(({ declaration }) => setGraduation(declaration)).catch(() => {});
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function refreshSemesterReg() {
    studentApi.getCurrentSemesterRegistration().then(setSemesterReg).catch((err) => setError(err.message));
  }

  async function requestSemesterReg() {
    setSemesterRegBusy(true);
    setError(null);
    try {
      await studentApi.requestSemesterRegistration();
      refreshSemesterReg();
    } catch (err) {
      setError(err.message);
    } finally {
      setSemesterRegBusy(false);
    }
  }

  async function uploadSemesterReceipt(e) {
    const file = e.target.files?.[0];
    e.target.value = ""; // let the same file be picked again if the upload fails
    if (!file) return;
    setReceiptBusy(true);
    setError(null);
    try {
      await studentApi.uploadSemesterRegistrationReceipt(file);
      refreshSemesterReg();
    } catch (err) {
      setError(err.message);
    } finally {
      setReceiptBusy(false);
    }
  }

  async function uploadTranscriptReceipt(e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setTranscriptReceiptBusy(true);
    setError(null);
    try {
      await studentApi.uploadTranscriptReceipt(file);
      refreshTranscript();
    } catch (err) {
      setError(err.message);
    } finally {
      setTranscriptReceiptBusy(false);
    }
  }

  function refreshTranscript() {
    Promise.all([studentApi.getTranscriptEligibility(), studentApi.getTranscriptStatus()])
      .then(([eligibility, { request }]) => setTranscript({ eligibility, status: request }))
      .catch((err) => setError(err.message));
  }

  async function requestTranscript() {
    setTranscriptBusy(true);
    setError(null);
    try {
      await studentApi.requestTranscript();
      refreshTranscript();
    } catch (err) {
      setError(err.message);
    } finally {
      setTranscriptBusy(false);
    }
  }

  async function downloadTranscript() {
    setError(null);
    try {
      await studentApi.downloadTranscript(`transcript-${student?.matricNumber || "me"}.pdf`);
    } catch (err) {
      setError(err.message);
    }
  }

  // ---- Official transcript ---------------------------------------------
  function refreshOfficialTranscript() {
    Promise.all([studentApi.getOfficialTranscriptFees(), studentApi.getOfficialTranscriptHistory()])
      .then(([fees, { requests }]) => setOfficialTranscript({ fees, history: requests }))
      .catch((err) => setError(err.message));
  }

  async function submitOfficialTranscriptRequest() {
    if (!officialTranscriptForm.destinationOrgName.trim() || !officialTranscriptForm.destinationEmail.trim()) {
      setError("Destination organization name and email are both required.");
      return;
    }
    setOfficialTranscriptBusy(true);
    setError(null);
    try {
      await studentApi.requestOfficialTranscript(
        officialTranscriptForm.destinationOrgName.trim(),
        officialTranscriptForm.destinationEmail.trim(),
        officialTranscriptForm.region
      );
      setOfficialTranscriptForm({ destinationOrgName: "", destinationEmail: "", region: "national" });
      refreshOfficialTranscript();
    } catch (err) {
      setError(err.message);
    } finally {
      setOfficialTranscriptBusy(false);
    }
  }

  async function uploadOfficialTranscriptReceipt(requestId, e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setOfficialTranscriptReceiptBusy(requestId);
    setError(null);
    try {
      await studentApi.uploadOfficialTranscriptReceipt(requestId, file);
      refreshOfficialTranscript();
    } catch (err) {
      setError(err.message);
    } finally {
      setOfficialTranscriptReceiptBusy(null);
    }
  }

  // ---- Verification of Academic Records ---------------------------------
  function refreshAcademicVerification() {
    Promise.all([studentApi.getAcademicVerificationFees(), studentApi.getAcademicVerificationHistory()])
      .then(([fees, { requests }]) => setAcademicVerification({ fees, history: requests }))
      .catch((err) => setError(err.message));
  }

  async function submitAcademicVerificationRequest() {
    if (!academicVerificationForm.destinationOrgName.trim() || !academicVerificationForm.destinationEmail.trim()) {
      setError("The requesting organization's name and email are both required.");
      return;
    }
    setAcademicVerificationBusy(true);
    setError(null);
    try {
      await studentApi.requestAcademicVerification(
        academicVerificationForm.destinationOrgName.trim(),
        academicVerificationForm.destinationEmail.trim(),
        academicVerificationForm.requestDetail.trim()
      );
      setAcademicVerificationForm({ destinationOrgName: "", destinationEmail: "", requestDetail: "" });
      refreshAcademicVerification();
    } catch (err) {
      setError(err.message);
    } finally {
      setAcademicVerificationBusy(false);
    }
  }

  async function uploadAcademicVerificationReceipt(requestId, e) {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setAcademicVerificationReceiptBusy(requestId);
    setError(null);
    try {
      await studentApi.uploadAcademicVerificationReceipt(requestId, file);
      refreshAcademicVerification();
    } catch (err) {
      setError(err.message);
    } finally {
      setAcademicVerificationReceiptBusy(null);
    }
  }

  // Shared status label for Official transcript / Academic verification —
  // "Pending" covers both stages before the Registrar/VC actually sends
  // it (per Uchay's explicit instruction), so a student isn't shown the
  // internal payment_confirmed/pending_payment distinction as if it were
  // two different kinds of waiting.
  function sendableRequestStatusLabel(request) {
    if (request.status === "pending_payment") return "Pending — awaiting payment confirmation from Accounts.";
    if (request.status === "payment_confirmed") return "Pending — payment confirmed, awaiting the Registrar/VC to send it.";
    if (request.status === "sent") return `Sent to ${request.destinationOrgName}.`;
    if (request.status === "rejected") return `Rejected: ${request.rejectReason || "no reason given"}.`;
    return request.status;
  }

  async function registerCourse(course) {
    setBusyCourseId(course.id);
    setError(null);
    try {
      await studentApi.registerCourse(course.id);
      await loadCourses();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyCourseId(null);
    }
  }

  // Dropping now requires coordinator approval (see DECISIONS.md
  // "Course drop: requires coordinator approval") — this only raises a
  // request; the course stays fully registered (full access) until the
  // coordinator resolves it one way or the other.
  async function requestDrop(course) {
    setBusyCourseId(course.id);
    setError(null);
    try {
      await studentApi.requestDropCourse(course.id);
      await loadCourses();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyCourseId(null);
    }
  }

  async function cancelDropRequest(course) {
    setBusyCourseId(course.id);
    setError(null);
    try {
      await studentApi.cancelDropRequestCourse(course.id);
      await loadCourses();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusyCourseId(null);
    }
  }

  const refresh = useCallback(() => {
    if (!courseId) return;
    studentApi.listLectures(courseId).then(({ lectures }) => setLectures(lectures)).catch((err) => setError(err.message));
    studentApi.listExams(courseId).then(({ exams }) => setExams(exams)).catch((err) => setError(err.message));
    studentApi.getGrades(courseId).then((data) => setGrades(data)).catch((err) => setError(err.message));
  }, [courseId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  async function startExam(exam) {
    setBusyExamId(exam.id);
    setError(null);
    try {
      const { session } = await studentApi.startExam(courseId, exam.id);
      if (session.status === "submitted" || session.status === "auto_submitted") {
        // { from: "portal" } tells Submitted.jsx this student arrived via
        // "View result" from here, not fresh off finishing an exam — see
        // DECISIONS.md "Submitted page returns to the right place". Router
        // state, not a query param, so it's invisible in the URL and gone
        // on a manual refresh/reshare of the link (matches how little this
        // should matter to anyone else who might open the same URL).
        navigate(`/session/${session.id}/submitted`, { state: { from: "portal" } });
      } else if (session.started_at) {
        navigate(`/session/${session.id}/exam`);
      } else {
        navigate(`/session/${session.id}/device-check`);
      }
    } catch (err) {
      setError(err.message);
      setBusyExamId(null);
    }
  }

  function signOut() {
    clearStudentSession();
    navigate("/student/login");
  }

  if (!student) return null;

  const activeCourse = courses.find((c) => c.id === courseId);

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{student.institutionName}</span>
          <span className="dash-exam-name mono">
            {student.fullName} · {student.matricNumber}
            {student.currentLevel ? ` · ${student.currentLevel} Level` : ""}
            {student.examLabel ? ` · ${student.examLabel}` : ""}
            {student.streamName ? ` · ${student.streamName}` : ""}
            {student.departmentName ? ` · ${student.departmentName}` : ""}
          </span>
        </div>
        {/* Side menu (2026-11-17): Ossevia, Check in, Meetings, Messages, and My account (security, subscription,
            tutorials) moved out of this bar. Ossevia always shows; the lab page decides who gets in. */}
        <StudentNav />
        <div className="dash-header-right">
          <SurveyPrompt kind="student" />
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      {needsProgramme && (
        <div role="dialog" aria-modal="true" aria-labelledby="pick-programme-title"
          style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
          <form className="card" onSubmit={saveProgramme} style={{ maxWidth: 460, width: "100%", padding: 20 }}>
            <h3 id="pick-programme-title" style={{ marginTop: 0 }}>Choose your programme</h3>
            <p className="dash-sub">Your department, courses and exams depend on it. Choose it once to continue.</p>
            <div className="field">
              <label htmlFor="pick-programme">Your programme</label>
              <select id="pick-programme" value={pickProgramme} onChange={(e) => setPickProgramme(e.target.value)} required>
                <option value="">Choose your programme</option>
                {stProgrammes.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
              </select>
            </div>
            {pickError && <p className="error-box">{pickError}</p>}
            <button className="btn primary" type="submit" disabled={!pickProgramme || pickSaving}>{pickSaving ? "Saving…" : "Save"}</button>
            <button className="btn" type="button" style={{ marginLeft: 8 }} onClick={signOut}>Sign out</button>
          </form>
        </div>
      )}

      {(!student.currentLevel || editStanding) ? (
        <form className="card" onSubmit={saveStanding} style={{ maxWidth: 520, margin: "12px auto", padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>{student.currentLevel ? "Change your level" : "Tell us your level of study"}</h3>
          <p className="dash-sub">Your lectures, fees and results use this. You can correct it later unless your department has set it.</p>
          <StandingFields level={stLevel} stage={stStage} onLevel={setStLevel} onStage={setStStage} idPrefix="portal" streams={stStreams} streamId={stStream} onStream={setStStream}
            programmes={stProgrammes} programmeId={stProgramme} onProgramme={(id) => { setStProgramme(id); setStStage(""); }}
            range={(() => { const p = stProgrammes.find((x) => x.id === stProgramme); return p ? { first: p.examFirst, last: p.examLast, examName: p.examName } : stRange; })()} />
          {stError && <p className="error-box">{stError}</p>}
          <button className="btn primary" type="submit" disabled={!stLevel}>Save</button>
          {student.currentLevel && <button className="btn" type="button" style={{ marginLeft: 8 }} onClick={() => setEditStanding(false)}>Cancel</button>}
        </form>
      ) : (
        <p className="dash-sub" style={{ margin: "6px 16px" }}>
          {student.currentLevel} level{student.examLabel ? ` · ${student.examLabel}` : ""}{student.streamName ? ` · ${student.streamName}` : ""}{" "}
          {student.levelSource === "staff" ? "(set by your department)" : <button className="login-link" type="button" onClick={() => { setStLevel(String(student.currentLevel)); setStStage(student.professionalStage ? String(student.professionalStage) : ""); setEditStanding(true); }}>Change</button>}
        </p>
      )}

      <div className="classroom-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Course</span>
            <select value={courseId || ""} onChange={(e) => setCourseId(e.target.value)} style={{ width: "100%", marginTop: 6 }}>
              {courses.filter((c) => c.registered_at).map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.title}{c.isCurrentSemester ? "" : ` (${c.recordLabel})`}</option>
              ))}
            </select>
            {courses.length === 0 && <p className="dash-sub">You're not on any course roster yet.</p>}
            {courses.length > 0 && courses.every((c) => !c.registered_at) && (
              <p className="dash-sub">Register a course under the "Courses" tab to get started.</p>
            )}

            <span className="eyebrow" style={{ marginTop: 16, display: "block" }}>View</span>
            <div className="exam-list">
              {TABS.map((t) => (
                <button key={t} className={`lecture-list-item ${tab === t ? "active" : ""}`} onClick={() => setTab(t)}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 10 }}><NavIcon name={TAB_ICONS[t]} />{t}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main>
          {tab === "Courses" && <CourseRegFormCard />}
          {tab === "Courses" && (() => {
            // Default view: the current semester, plus any course the HOD ruled a
            // first-time registration. Another semester is picked from the selector
            // (that is where earlier-semester / carry-over courses are registered).
            const unregistered = courses.filter((c) => !c.registered_at);
            const otherSemesters = semesterInfo.semesters.filter((s) => !s.isCurrent && unregistered.some((c) => c.semesterKey === s.key && !c.notCarryover && !c.backRegBlocked));
            // Compulsory courses first, then electives (the server already sorts by code within each).
            const byStatus = (a, b) => (a.courseStatus === "E") - (b.courseStatus === "E");
            const available = (viewSemester
              ? unregistered.filter((c) => c.semesterKey === viewSemester)
              : unregistered.filter((c) => c.isCurrentSemester || c.notCarryover)).sort(byStatus);
            const allRegistered = courses.filter((c) => c.registered_at);
            // My courses: the current semester by default; the whole record
            // (every level and semester) or one group on request.
            const hasPast = allRegistered.some((c) => !c.isCurrentSemester);
            const hasCurrent = allRegistered.some((c) => c.isCurrentSemester);
            const view = recordView || (hasCurrent ? "" : "__all");
            const registered = allRegistered.filter((c) =>
              view === "__all" ? true : view === "" ? c.isCurrentSemester : c.recordKey === view);
            const pastDeadline = (c) => c.registration_deadline && new Date(c.registration_deadline) < new Date();
            return (
              <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
                {semesterReg.registration && semesterReg.registration.status !== "confirmed" && (
                  <p className="dash-sub">
                    Semester registration for {semesterReg.session?.name}{semesterReg.term ? `, ${semesterReg.term}` : ""} isn't confirmed yet — see the "Fees" tab.
                  </p>
                )}

                <div className="card builder-card">
                  <span className="eyebrow">Available to register</span>
                  {(otherSemesters.length > 0 || viewSemester) && (
                    <div className="row" style={{ gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <label className="dash-sub" htmlFor="sem-select">Semester</label>
                      <select id="sem-select" value={viewSemester || ""} onChange={(e) => setViewSemester(e.target.value || null)}>
                        <option value="">{semesterInfo.currentLabel ? `Current — ${semesterInfo.currentLabel}` : "Current semester"}</option>
                        {semesterInfo.semesters.filter((s) => !s.isCurrent).map((s) => (
                          <option key={s.key} value={s.key}>{s.label} (earlier — carry-over / missed courses)</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {available.length > 0 && (
                    <p className="dash-sub" style={{ margin: "8px 0 0", fontSize: 12 }}>
                      <strong>C</strong> = compulsory: you must take and pass it to graduate. <strong>E</strong> = elective: choose among these; a failed elective does not stop you graduating.
                    </p>
                  )}
                  {available.length === 0 && <p className="dash-sub">{viewSemester ? "No courses left to register in this semester." : "Nothing left to register for the current semester. If you need to register a carry-over or a course you missed, pick its semester above."}</p>}
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                    {available.map((c) => (
                      <div key={c.id} className="card" style={{ padding: 12 }}>
                        <div className="row" style={COURSE_ROW}>
                          <strong style={COURSE_TITLE} title={`${c.code} — ${c.title}`}>{c.code} — {c.title}</strong>
                          <StatusBadge status={c.courseStatus} />
                          <button
                            className="btn primary"
                            style={COURSE_BTN}
                            disabled={busyCourseId === c.id || pastDeadline(c) || c.backRegBlocked}
                            onClick={() => registerCourse(c)}
                          >
                            {busyCourseId === c.id ? "Registering…" : "Register"}
                          </button>
                        </div>
                        {c.isCarryover && (
                          <p className="dash-sub" style={{ margin: "4px 0 0" }}>
                            A course you previously didn't pass — register again to retake it.
                          </p>
                        )}
                        {c.semesterLabel && (
                          <p className="dash-sub" style={{ margin: "4px 0 0" }}>
                            {c.levelShown ? `${c.levelShown} Level · ` : ""}{c.semesterLabel}
                            {c.isCarryover && <span style={{ marginLeft: 8, color: "var(--warn, #a15c00)", fontWeight: 600 }}>Carryover</span>}
                            {!c.isCarryover && c.isEarlierSemester && !c.notCarryover && <span style={{ marginLeft: 8, color: "var(--warn, #a15c00)", fontWeight: 600 }}>Earlier semester</span>}
                          </p>
                        )}
                        {c.backRegBlocked && c.backRegNote && <p className="dash-sub" style={{ margin: "4px 0 0", color: "var(--warn, #a15c00)" }}>{c.backRegNote}</p>}
                        {c.registration_deadline && (
                          <p className="dash-sub" style={{ margin: "4px 0 0" }}>
                            {pastDeadline(c)
                              ? `Registration closed ${new Date(c.registration_deadline).toLocaleDateString()}`
                              : `Register by ${new Date(c.registration_deadline).toLocaleDateString()}`}
                          </p>
                        )}
                      </div>
                    ))}
                  </div>
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">My courses</span>
                  {hasPast && (
                    <div className="row" style={{ gap: 8, marginTop: 8, alignItems: "center", flexWrap: "wrap" }}>
                      <label className="dash-sub" htmlFor="rec-select">Show</label>
                      <select id="rec-select" value={view} onChange={(e) => setRecordView(e.target.value)}>
                        <option value="">{semesterInfo.currentLabel ? `Current — ${semesterInfo.currentLabel}` : "Current semester"}</option>
                        <option value="__all">Everything — by level and semester</option>
                        {recordGroups.filter((g) => !g.isCurrent).map((g) => (
                          <option key={g.key} value={g.key}>{g.label}</option>
                        ))}
                      </select>
                    </div>
                  )}
                  {registered.length === 0 && <p className="dash-sub">{allRegistered.length === 0 ? "You haven't registered any course yet." : "No registered courses in this view."}</p>}
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                    {registered.map((c, i) => (
                      <div key={c.id}>
                        {(i === 0 || registered[i - 1].recordKey !== c.recordKey) && (view === "__all" || hasPast) && (
                          <p className="eyebrow" style={{ margin: "6px 0 6px" }}>{c.recordLabel}</p>
                        )}
                      <div className="card" style={{ padding: 12 }}>
                        <div className="row" style={COURSE_ROW}>
                          <strong style={COURSE_TITLE} title={`${c.code} — ${c.title}`}>{c.code} — {c.title}</strong>
                          <StatusBadge status={c.courseStatus} />
                          {c.drop_requested_at ? (
                            <button
                              className="btn"
                              style={COURSE_BTN}
                              disabled={busyCourseId === c.id}
                              onClick={() => cancelDropRequest(c)}
                            >
                              {busyCourseId === c.id ? "Working…" : "Cancel drop request"}
                            </button>
                          ) : (
                            <button
                              className="btn"
                              style={COURSE_BTN}
                              disabled={busyCourseId === c.id}
                              onClick={() => requestDrop(c)}
                            >
                              {busyCourseId === c.id ? "Working…" : "Drop"}
                            </button>
                          )}
                        </div>
                        <p className="dash-sub" style={{ margin: "4px 0 0" }}>
                          {c.recordLabel ? `${c.recordLabel} · ` : ""}Registered {new Date(c.registered_at).toLocaleDateString()}
                        </p>
                        {c.drop_requested_at && (
                          <p className="dash-sub" style={{ margin: "4px 0 0", color: "var(--warn, #a15c00)" }}>
                            Drop requested {new Date(c.drop_requested_at).toLocaleDateString()} — awaiting your coordinator's approval. You still have full access until then.
                          </p>
                        )}
                      </div>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
            );
          })()}

          {tab === "Fees" && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <div className="card builder-card">
                <span className="eyebrow">
                  School fees{semesterReg.fees?.departmentName ? ` — ${semesterReg.fees.departmentName}, ${semesterReg.fees.level}L` : ""}
                </span>
                {semesterReg.fees?.amount != null ? (
                  <p>
                    {semesterReg.fees.currency} {Number(semesterReg.fees.amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                ) : (
                  <p className="dash-sub">
                    {semesterReg.fees?.missing === "department"
                      ? "Your student record has no department yet, so your fee can't be looked up. This is on your record, not the fee schedule. Please ask your Institution admin to set your department."
                      : semesterReg.fees?.missing === "level"
                      ? "Your student record has no level yet, so your fee can't be looked up. Please ask your Institution admin to set your level (for example 300L)."
                      : `The fee schedule has no amount for ${semesterReg.fees?.departmentName || "your department"}, ${semesterReg.fees?.level}L. Please ask your Institution admin to add the ${semesterReg.fees?.level}L fee for your department.`}
                  </p>
                )}
                {(semesterReg.fees?.bankName || semesterReg.fees?.bankAccountNumber) && (
                  <p className="dash-sub">
                    {semesterReg.fees.bankName && <>Bank: {semesterReg.fees.bankName}<br /></>}
                    {semesterReg.fees.bankAccountName && <>Account name: {semesterReg.fees.bankAccountName}<br /></>}
                    {semesterReg.fees.bankAccountNumber && <>Account number: {semesterReg.fees.bankAccountNumber}<br /></>}
                    {semesterReg.fees.paymentCode && <>Payment reference (quote this): <strong>{semesterReg.fees.paymentCode}</strong></>}
                  </p>
                )}
              </div>

              {semesterReg.session && (
                <div className="card builder-card">
                  <span className="eyebrow">Semester registration — {semesterReg.session.name}{semesterReg.term ? `, ${semesterReg.term}` : ""}</span>
                  {!semesterReg.registration && (
                    <>
                      <p className="dash-sub">
                        Required once per term before you can register for any session-scoped course — separate from
                        registering for individual courses under the "Courses" tab.
                      </p>
                      <button className="btn primary" disabled={semesterRegBusy} onClick={requestSemesterReg}>
                        {semesterRegBusy ? "Requesting…" : "Register for this semester"}
                      </button>
                    </>
                  )}
                  {semesterReg.registration?.status === "pending_payment" && (
                    <>
                      <p className="dash-sub">Awaiting Accounts to confirm your payment before you can register for courses.</p>
                      <p className="dash-sub">
                        {semesterReg.registration.hasReceipt
                          ? "Receipt uploaded — Accounts can review it."
                          : "Upload your payment receipt so Accounts can verify it (optional, but speeds up confirmation)."}
                      </p>
                      <label className="btn tiny" style={{ display: "inline-block", cursor: "pointer" }}>
                        {receiptBusy ? "Uploading…" : semesterReg.registration.hasReceipt ? "Replace receipt" : "Upload receipt"}
                        <input
                          type="file"
                          accept="application/pdf,image/*"
                          style={{ display: "none" }}
                          disabled={receiptBusy}
                          onChange={uploadSemesterReceipt}
                        />
                      </label>
                    </>
                  )}
                  {semesterReg.registration?.status === "confirmed" && (
                    <p className="dash-sub">
                      {semesterReg.registration.exempted ? "Exempted — " : ""}Confirmed. You can register for this term's courses under the "Courses" tab.
                    </p>
                  )}
                </div>
              )}
            </div>
          )}

          {tab !== "Courses" && tab !== "Fees" && !activeCourse && <p className="dash-sub">Register and pick a course under the "Courses" tab to get started.</p>}

          <ReminderAlerts />

          {activeCourse && tab !== "Courses" && tab !== "Fees" && <MyReminders courseId={activeCourse.id} />}
          {activeCourse && tab !== "Courses" && tab !== "Fees" && <ReminderPrefs kind="student" courseId={activeCourse.id} />}

          {activeCourse && tab === "Lectures" && <MyAttendance courseId={activeCourse.id} />}

          {activeCourse && tab === "Lectures" && <StudentAssignments courseId={activeCourse.id} courseTitle={activeCourse.title} />}

          {activeCourse && tab === "Lectures" && (
            <div className="card builder-card">
              <span className="eyebrow">Lectures — {activeCourse.title}</span>
              {lectures.length === 0 && <p className="dash-sub">No lectures posted yet.</p>}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                {lectures.map((l) => (
                  <div key={l.id} className="card" style={{ padding: 12 }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <strong>{l.title}</strong>
                      <span className={`lecture-status-chip ${l.status}`}>{l.kind === "inclass" ? (l.status === "live" ? "in class now" : "held in class") : l.status}</span>
                    </div>
                    <div className="row" style={{ gap: 8, marginTop: 8 }}>
                      {l.kind === "inclass" && l.status === "live" && (
                        <button className="btn primary" onClick={() => navigate("/student/checkin")}>Check in</button>
                      )}
                      {l.kind === "live" && l.status === "live" && (
                        <button className="btn primary" onClick={() => navigate(`/l/${encodeURIComponent(l.code)}`)}>Join live</button>
                      )}
                      {l.kind === "recorded" && l.status === "ready" && (
                        <button className="btn primary" onClick={() => navigate(`/l/${encodeURIComponent(l.code)}`)}>Watch</button>
                      )}
                      {l.kind === "live" && l.status === "ended" && l.has_recording !== false && (
                        <button className="btn primary" onClick={() => navigate(`/student/recording/${l.id}`)}>Watch recording</button>
                      )}
                      {l.kind === "live" && l.status === "ended" && l.has_recording === false && (
                        <span className="dash-sub" style={{ margin: 0, alignSelf: "center" }}>No recording yet</span>
                      )}
                      {/* Notes as the lecturer uploaded them (2026-11-17); the typed text is still offered when there is no file. */}
                      {(l.note_files || []).map((f) => (
                        <button key={f.id} className="btn" title={f.name} onClick={() => studentApi.openNoteFile(l.id, f).catch((err) => setError(err.message))}>
                          {/\.pdf$/i.test(f.name) ? "Open" : "Download"} notes{(l.note_files || []).length > 1 ? `: ${f.name.length > 28 ? `${f.name.slice(0, 26)}…` : f.name}` : ""}
                        </button>
                      ))}
                      {l.has_notes && !(l.note_files || []).length && (
                        <button className="btn" onClick={() => studentApi.downloadNotes(l.id, `${l.code}-notes.txt`).catch((err) => setError(err.message))}>
                          Download notes
                        </button>
                      )}
                      {Number(l.board_snapshot_count) > 0 && (
                        <button className="btn" onClick={() => toggleSnapshots(l)}>
                          {openSnapshotsLectureId === l.id ? "Hide whiteboard" : `Whiteboard (${l.board_snapshot_count})`}
                        </button>
                      )}
                    </div>
                    {openSnapshotsLectureId === l.id && (
                      <div className="row" style={{ gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                        {!snapshotsByLecture[l.id] && <p className="dash-sub">Loading…</p>}
                        {snapshotsByLecture[l.id]?.map((s) => (
                          <a
                            key={s.id}
                            href={s.imageUrl}
                            target="_blank"
                            rel="noreferrer"
                            title={`${Math.floor(s.captured_at_seconds / 60)}m${s.captured_at_seconds % 60}s into the lecture — click to open/download`}
                          >
                            <img src={s.imageUrl} alt="Whiteboard snapshot" style={{ width: 120, borderRadius: 6, border: "1px solid var(--border)" }} />
                          </a>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeCourse && tab === "Exams / CA" && (
            <div className="card builder-card">
              <span className="eyebrow">Exams &amp; CA — {activeCourse.title}</span>
              {exams.length === 0 && <p className="dash-sub">Nothing open right now.</p>}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                {exams.map((e) => (
                  <div key={e.id} className="card" style={{ padding: 12 }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <strong>{e.title}</strong>
                      <span className="chip-plain">{e.kind === "ca" ? "CA" : "Main"}</span>
                    </div>
                    <p className="dash-sub" style={{ margin: "4px 0" }}>
                      {e.duration_minutes} min
                      {e.session_id ? ` — ${e.session_status}` : e.ready ? " — ready" : " — not currently open"}
                    </p>
                    <button
                      className="btn primary"
                      disabled={busyExamId === e.id || (!e.ready && !e.session_id)}
                      onClick={() => startExam(e)}
                    >
                      {busyExamId === e.id
                        ? "Starting…"
                        : e.session_status === "submitted" || e.session_status === "auto_submitted"
                        ? "View result"
                        : e.session_id
                        ? "Continue"
                        : "Start"}
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeCourse && tab === "Grades" && grades && (
            <div className="card builder-card">
              <div className="row" style={{ justifyContent: "space-between" }}>
                <span className="eyebrow">My grades — {activeCourse.title}</span>
                <button className="btn" onClick={() => studentApi.downloadGradesCsv(courseId, `${activeCourse.code}-my-grades.csv`).catch((err) => setError(err.message))}>
                  Download CSV
                </button>
              </div>
              <table style={{ width: "100%", marginTop: 10, fontSize: 13, borderCollapse: "collapse" }}>
                <thead>
                  <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                    <th style={{ padding: "6px 4px" }}>Exam</th>
                    <th>Kind</th>
                    <th>Score (out of 100)</th>
                    <th>Marks</th>
                  </tr>
                </thead>
                <tbody>
                  {(grades.assignmentItems || []).map((a) => (
                    <tr key={a.id} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "6px 4px" }}>{a.title}</td>
                      <td>Assignment</td>
                      <td>{a.earned === null ? (a.dueAt && new Date(a.dueAt) < new Date() ? "0 / 100 (missed)" : "pending") : <strong>{`${((a.earned / a.possible) * 100).toFixed(1)} / 100`}</strong>}</td>
                      <td>{a.earned === null ? "—" : a.earned} of {a.possible}</td>
                    </tr>
                  ))}
                  {grades.items.map((i) => (
                    <tr key={i.examId} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "6px 4px" }}>{i.title}</td>
                      <td>{i.kind === "ca" ? "CA" : "Main"}</td>
                      <td>{i.percent === null ? "—" : <strong>{`${i.percent.toFixed(1)} / 100`}</strong>}</td>
                      <td>{i.earned} of {i.possible}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ marginTop: 12, fontWeight: 600 }}>
                Combined: {grades.combined.toFixed(1)} / 100 (
                {grades.weights && grades.weights.assignment > 0 ? `assignments ${grades.weights.assignment}%, quizzes ${grades.weights.quiz}%, exam ${grades.weights.exam}%` : `CA weighted ${grades.caWeightPercent}%, Main ${100 - grades.caWeightPercent}%`})
              </p>
            </div>
          )}

          {tab === "Academic record" && academicRecord && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
              <StudentSubjectResults />
              <div className="card builder-card">
                <span className="eyebrow">Cumulative</span>
                <p style={{ margin: "10px 0 0", fontSize: 20, fontWeight: 700 }}>
                  {academicRecord.cgpa === null ? "—" : academicRecord.cgpa.toFixed(2)} CGPA
                </p>
                <p className="dash-sub" style={{ margin: "4px 0 0" }}>
                  {academicRecord.classification || "Not yet classified"} · {academicRecord.totalCreditUnits} credit units so far · status: {academicRecord.status}
                </p>
                {academicRecord.cgpa === null && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    No approved results yet — this fills in as courses clear HOD/Dean/Exams & Records/Registrar approval.
                  </p>
                )}
                {graduation && graduation.status === "pending_registrar" && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    Your Dean has declared you eligible for graduation — awaiting Registrar/VC ratification.
                  </p>
                )}
                {graduation && graduation.status === "registrar_returned" && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    Your graduation declaration was returned to your Dean{graduation.returnNote ? `: "${graduation.returnNote}"` : "."}
                  </p>
                )}
                {graduation && graduation.status === "ratified" && (
                  <p className="dash-sub" style={{ marginTop: 8, fontWeight: 600 }}>
                    Congratulations — your graduation was ratified{graduation.classificationAtDeclaration ? ` (${graduation.classificationAtDeclaration})` : ""}.
                  </p>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Semester results</span>
                <p className="dash-sub">
                  Ongoing, not the official record — updates live as results clear HOD/Dean/Exams & Records/Registrar
                  approval. Component scores (CA%/Exam%) are shown here for your own tracking; the official transcript
                  below carries only the letter grade, grade point, and credit units per course.
                </p>
                {academicRecord.semesterGpas.length === 0 && <p className="dash-sub">Nothing to show yet.</p>}
                {academicRecord.semesterGpas.map((sem, i) => (
                  <div key={i} style={{ marginBottom: 18 }}>
                    <p style={{ margin: "0 0 6px", fontWeight: 600 }}>
                      {sem.sessionName} · {sem.term} — {sem.gpa === null ? "—" : sem.gpa.toFixed(2)} GPA ({sem.totalCreditUnits} credit units)
                    </p>
                    <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
                      <thead>
                        <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                          <th style={{ padding: "6px 4px" }}>Course</th>
                          <th>CA %</th>
                          <th>Exam %</th>
                          <th>Combined %</th>
                          <th>Grade</th>
                          <th>Point</th>
                          <th>Units</th>
                        </tr>
                      </thead>
                      <tbody>
                        {sem.courses.map((c) => (
                          <tr key={c.code} style={{ borderBottom: "1px solid var(--border)" }}>
                            <td style={{ padding: "6px 4px" }}>{c.code} — {c.title}</td>
                            <td>{c.caPercent.toFixed(1)}%</td>
                            <td>{c.mainPercent.toFixed(1)}%</td>
                            <td>{c.combined.toFixed(1)}%</td>
                            <td>{c.letterGrade}</td>
                            <td>{c.gradePoint}</td>
                            <td>{c.creditUnits}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ))}
              </div>

              <div style={{ margin: "28px 0 10px" }}>
                <h3 style={{ margin: "0 0 4px" }}>Transcript &amp; verification requests</h3>
                <p className="dash-sub" style={{ margin: 0 }}>
                  Three separate services: a copy for yourself, a copy sent directly to another institution or
                  employer, and a third party asking the University to confirm your records are genuine.
                </p>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Student transcript</span>
                <p className="dash-sub">
                  Only available once every course you've registered for is final-approved and passed — this is the
                  permanent record, signed by the Registrar/VC, and carries no component scores, only letter
                  grades/grade points/credit units per course plus your cumulative CGPA and classification. Downloads
                  as a PDF straight to you — for a copy sent directly to another institution or employer, use
                  Official transcript below instead.
                </p>
                {transcript.eligibility && !transcript.eligibility.eligible && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>Not yet eligible: {transcript.eligibility.reason}</p>
                )}
                {transcript.status === null && transcript.eligibility?.eligible && (
                  <button className="btn primary tiny" style={{ marginTop: 8 }} onClick={requestTranscript} disabled={transcriptBusy}>
                    {transcriptBusy ? "Requesting…" : "Request student transcript"}
                  </button>
                )}
                {transcript.status && transcript.status.status !== "signed" && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    {transcript.status.status === "pending_payment" && "Requested — awaiting payment confirmation from Accounts."}
                    {transcript.status.status === "payment_confirmed" && "Payment confirmed — awaiting Registrar/VC signature."}
                    {transcript.status.status === "rejected" && `Rejected: ${transcript.status.rejectReason || "no reason given"}. You can request again.`}
                  </p>
                )}
                {transcript.status?.status === "pending_payment" && (
                  <>
                    <p className="dash-sub" style={{ marginTop: 4 }}>
                      {transcript.status.hasReceipt
                        ? "Receipt uploaded — Accounts can review it."
                        : "Upload your payment receipt so Accounts can verify it (optional, but speeds up confirmation)."}
                    </p>
                    <label className="btn tiny" style={{ display: "inline-block", cursor: "pointer" }}>
                      {transcriptReceiptBusy ? "Uploading…" : transcript.status.hasReceipt ? "Replace receipt" : "Upload receipt"}
                      <input
                        type="file"
                        accept="application/pdf,image/*"
                        style={{ display: "none" }}
                        disabled={transcriptReceiptBusy}
                        onChange={uploadTranscriptReceipt}
                      />
                    </label>
                  </>
                )}
                {transcript.status?.status === "rejected" && (
                  <button className="btn primary tiny" style={{ marginTop: 8 }} onClick={requestTranscript} disabled={transcriptBusy}>
                    {transcriptBusy ? "Requesting…" : "Request again"}
                  </button>
                )}
                {transcript.status?.status === "signed" && (
                  <button className="btn primary tiny" style={{ marginTop: 8 }} onClick={downloadTranscript}>
                    Download signed transcript (PDF)
                  </button>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Official transcript</span>
                <p className="dash-sub">
                  Sent directly to another institution or employer on your behalf — you never see or download this
                  copy. You can have more than one open at a time, each addressed to a different organization.
                </p>
                {officialTranscript.fees && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    Fee — National: {officialTranscript.fees.fees.national == null ? "not set" : `${officialTranscript.fees.currency} ${officialTranscript.fees.fees.national.toLocaleString()}`}
                    {" · "}International (Africa/America/Europe/Asia): varies by region, shown after you pick one below.
                    {officialTranscript.fees.bankName && (
                      <> Pay into {officialTranscript.fees.bankName}, {officialTranscript.fees.bankAccountName} — {officialTranscript.fees.bankAccountNumber}.</>
                    )}
                  </p>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  <input
                    placeholder="Destination organization name"
                    value={officialTranscriptForm.destinationOrgName}
                    onChange={(e) => setOfficialTranscriptForm((prev) => ({ ...prev, destinationOrgName: e.target.value }))}
                  />
                  <input
                    placeholder="Destination email"
                    type="email"
                    value={officialTranscriptForm.destinationEmail}
                    onChange={(e) => setOfficialTranscriptForm((prev) => ({ ...prev, destinationEmail: e.target.value }))}
                  />
                  <select
                    value={officialTranscriptForm.region}
                    onChange={(e) => setOfficialTranscriptForm((prev) => ({ ...prev, region: e.target.value }))}
                  >
                    <option value="national">National (within the country)</option>
                    <option value="africa">International — Africa</option>
                    <option value="america">International — America</option>
                    <option value="europe">International — Europe</option>
                    <option value="asia">International — Asia</option>
                  </select>
                  {officialTranscript.fees && officialTranscript.fees.fees[officialTranscriptForm.region] != null && (
                    <p className="dash-sub" style={{ margin: 0 }}>
                      This region's fee: {officialTranscript.fees.currency} {officialTranscript.fees.fees[officialTranscriptForm.region].toLocaleString()}
                    </p>
                  )}
                  <button className="btn primary tiny" onClick={submitOfficialTranscriptRequest} disabled={officialTranscriptBusy}>
                    {officialTranscriptBusy ? "Requesting…" : "Request official transcript"}
                  </button>
                </div>
                {officialTranscript.history.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <p className="dash-sub" style={{ fontWeight: 600, margin: "0 0 6px" }}>Your requests</p>
                    {officialTranscript.history.map((r) => (
                      <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                        <p style={{ margin: 0 }}>{r.destinationOrgName} ({r.region})</p>
                        <p className="dash-sub" style={{ margin: 0 }}>{sendableRequestStatusLabel(r)}</p>
                        {r.status === "pending_payment" && (
                          <label className="btn tiny" style={{ display: "inline-block", cursor: "pointer", width: "fit-content" }}>
                            {officialTranscriptReceiptBusy === r.id ? "Uploading…" : r.hasReceipt ? "Replace receipt" : "Upload receipt"}
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              style={{ display: "none" }}
                              disabled={officialTranscriptReceiptBusy === r.id}
                              onChange={(e) => uploadOfficialTranscriptReceipt(r.id, e)}
                            />
                          </label>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Verification of Academic Records</span>
                <p className="dash-sub">
                  For when an external body (an employer, another institution, an agency) has asked the University
                  directly to confirm your records are genuine. The University sends the verification details to
                  them once payment is confirmed and the Registrar/VC has reviewed it.
                </p>
                {academicVerification.fees?.feeAmount != null && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    Fee: {academicVerification.fees.currency} {academicVerification.fees.feeAmount.toLocaleString()}
                    {academicVerification.fees.bankName && (
                      <> — pay into {academicVerification.fees.bankName}, {academicVerification.fees.bankAccountName} — {academicVerification.fees.bankAccountNumber}.</>
                    )}
                  </p>
                )}
                <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
                  <input
                    placeholder="Requesting organization's name"
                    value={academicVerificationForm.destinationOrgName}
                    onChange={(e) => setAcademicVerificationForm((prev) => ({ ...prev, destinationOrgName: e.target.value }))}
                  />
                  <input
                    placeholder="Requesting organization's email"
                    type="email"
                    value={academicVerificationForm.destinationEmail}
                    onChange={(e) => setAcademicVerificationForm((prev) => ({ ...prev, destinationEmail: e.target.value }))}
                  />
                  <textarea
                    placeholder="Anything the University should know about this request (optional)"
                    rows={2}
                    value={academicVerificationForm.requestDetail}
                    onChange={(e) => setAcademicVerificationForm((prev) => ({ ...prev, requestDetail: e.target.value }))}
                  />
                  <button className="btn primary tiny" onClick={submitAcademicVerificationRequest} disabled={academicVerificationBusy}>
                    {academicVerificationBusy ? "Requesting…" : "Request verification"}
                  </button>
                </div>
                {academicVerification.history.length > 0 && (
                  <div style={{ marginTop: 14 }}>
                    <p className="dash-sub" style={{ fontWeight: 600, margin: "0 0 6px" }}>Your requests</p>
                    {academicVerification.history.map((r) => (
                      <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                        <p style={{ margin: 0 }}>{r.destinationOrgName}</p>
                        <p className="dash-sub" style={{ margin: 0 }}>{sendableRequestStatusLabel(r)}</p>
                        {r.status === "pending_payment" && (
                          <label className="btn tiny" style={{ display: "inline-block", cursor: "pointer", width: "fit-content" }}>
                            {academicVerificationReceiptBusy === r.id ? "Uploading…" : r.hasReceipt ? "Replace receipt" : "Upload receipt"}
                            <input
                              type="file"
                              accept="application/pdf,image/*"
                              style={{ display: "none" }}
                              disabled={academicVerificationReceiptBusy === r.id}
                              onChange={(e) => uploadAcademicVerificationReceipt(r.id, e)}
                            />
                          </label>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>
          )}
          <p style={{ margin: "24px 0 8px", textAlign: "center", fontSize: 11, color: "var(--ink-soft, #6b7280)" }} title={`Version ${BUILD}`}>
            Version {String(BUILD).split("-")[0]} · {builtLabel()}
          </p>
        </main>
      </div>
    </div>
  );
}
