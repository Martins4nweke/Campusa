import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { studentApi, getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";
import "./Classroom.css";

// "Courses" is the new tab added for course registration (see
// DECISIONS.md "Course registration: roster = eligibility, registration
// = access") and is now the default landing tab — a student's very
// first stop is registering, before there's anything to attend.
const TABS = ["Courses", "Fees", "Lectures", "Exams / CA", "Grades", "Academic record"];

// The student portal's one page: register for eligible courses, pick a
// registered course, then switch between its lectures (with notes
// download), currently-open exams/CAs (with Start), and this student's
// own tabulated grades. Starting an exam hands off to the existing
// /session/:id/device-check → consent → ExamRoom flow untouched (see
// routes/studentPortal.js's /start route) — every proctoring feature is
// exactly what it already was, this page just skips retyping a matric
// number to get there.
export default function StudentPortal() {
  const navigate = useNavigate();
  const student = getStoredStudent();

  // `courses` holds every course the student is ELIGIBLE for (on the
  // roster), registered or not — the "Courses" tab splits it by
  // `registered_at`. The course-switcher dropdown, though, only ever
  // offers REGISTERED ones, since lectures/exams/grades 404 for a course
  // the student hasn't registered (see studentPortal.js's
  // loadEnrolledCourse).
  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState(null);
  const [tab, setTab] = useState("Courses");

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
      .then(({ courses }) => {
        setCourses(courses);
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
    studentApi.getAcademicRecord().then(setAcademicRecord).catch((err) => setError(err.message));
    refreshTranscript();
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
            {student.departmentName ? ` · ${student.departmentName}` : ""}
          </span>
        </div>
        <div className="dash-header-right">
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      <div className="classroom-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Course</span>
            <select value={courseId || ""} onChange={(e) => setCourseId(e.target.value)} style={{ width: "100%", marginTop: 6 }}>
              {courses.filter((c) => c.registered_at).map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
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
                  <span>{t}</span>
                </button>
              ))}
            </div>
          </div>
        </aside>

        <main>
          {tab === "Courses" && (() => {
            const available = courses.filter((c) => !c.registered_at);
            const registered = courses.filter((c) => c.registered_at);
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
                  {available.length === 0 && <p className="dash-sub">Nothing left to register — you're either registered for everything on your roster, or not yet on any course roster.</p>}
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                    {available.map((c) => (
                      <div key={c.id} className="card" style={{ padding: 12 }}>
                        <div className="row" style={{ justifyContent: "space-between" }}>
                          <strong>
                            {c.code} — {c.title}
                            {c.isCarryover && (
                              <span className="dash-sub" style={{ marginLeft: 8, color: "var(--warn, #a15c00)", fontWeight: 600 }}>
                                Carryover
                              </span>
                            )}
                          </strong>
                          <button
                            className="btn primary"
                            disabled={busyCourseId === c.id || pastDeadline(c)}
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
                  {registered.length === 0 && <p className="dash-sub">You haven't registered any course yet.</p>}
                  <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                    {registered.map((c) => (
                      <div key={c.id} className="card" style={{ padding: 12 }}>
                        <div className="row" style={{ justifyContent: "space-between" }}>
                          <strong>{c.code} — {c.title}</strong>
                          {c.drop_requested_at ? (
                            <button
                              className="btn"
                              disabled={busyCourseId === c.id}
                              onClick={() => cancelDropRequest(c)}
                            >
                              {busyCourseId === c.id ? "Working…" : "Cancel drop request"}
                            </button>
                          ) : (
                            <button
                              className="btn"
                              disabled={busyCourseId === c.id}
                              onClick={() => requestDrop(c)}
                            >
                              {busyCourseId === c.id ? "Working…" : "Drop"}
                            </button>
                          )}
                        </div>
                        <p className="dash-sub" style={{ margin: "4px 0 0" }}>
                          Registered {new Date(c.registered_at).toLocaleDateString()}
                        </p>
                        {c.drop_requested_at && (
                          <p className="dash-sub" style={{ margin: "4px 0 0", color: "var(--warn, #a15c00)" }}>
                            Drop requested {new Date(c.drop_requested_at).toLocaleDateString()} — awaiting your coordinator's approval. You still have full access until then.
                          </p>
                        )}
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
                    {semesterReg.fees?.departmentName
                      ? "No fee amount set yet for your department/level — contact the Accounts office."
                      : "Your department/level hasn't been set yet — contact your Institution admin."}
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

          {activeCourse && tab === "Lectures" && (
            <div className="card builder-card">
              <span className="eyebrow">Lectures — {activeCourse.title}</span>
              {lectures.length === 0 && <p className="dash-sub">No lectures posted yet.</p>}
              <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
                {lectures.map((l) => (
                  <div key={l.id} className="card" style={{ padding: 12 }}>
                    <div className="row" style={{ justifyContent: "space-between" }}>
                      <strong>{l.title}</strong>
                      <span className={`lecture-status-chip ${l.status}`}>{l.status}</span>
                    </div>
                    <div className="row" style={{ gap: 8, marginTop: 8 }}>
                      {l.kind === "live" && l.status === "live" && (
                        <button className="btn primary" onClick={() => navigate(`/l/${l.code}`)}>Join live</button>
                      )}
                      {l.kind === "recorded" && l.status === "ready" && (
                        <button className="btn primary" onClick={() => navigate(`/l/${l.code}`)}>Watch</button>
                      )}
                      {l.kind === "live" && l.status === "ended" && (
                        <button className="btn primary" onClick={() => navigate(`/l/${l.code}`)}>Watch recording</button>
                      )}
                      {l.has_notes && (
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
                    <th>Score</th>
                    <th>%</th>
                  </tr>
                </thead>
                <tbody>
                  {grades.items.map((i) => (
                    <tr key={i.examId} style={{ borderBottom: "1px solid var(--border)" }}>
                      <td style={{ padding: "6px 4px" }}>{i.title}</td>
                      <td>{i.kind === "ca" ? "CA" : "Main"}</td>
                      <td>{i.earned} / {i.possible}</td>
                      <td>{i.percent === null ? "—" : `${i.percent.toFixed(1)}%`}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p style={{ marginTop: 12, fontWeight: 600 }}>
                Combined: {grades.combined.toFixed(1)}% (CA weighted {grades.caWeightPercent}%, Main {100 - grades.caWeightPercent}%)
              </p>
            </div>
          )}

          {tab === "Academic record" && academicRecord && (
            <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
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

              <div className="card builder-card">
                <span className="eyebrow">Official transcript</span>
                <p className="dash-sub">
                  Only available once every course you've registered for is final-approved and passed — this is the
                  permanent record, signed by the Registrar/VC, and carries no component scores, only letter
                  grades/grade points/credit units per course plus your cumulative CGPA and classification.
                </p>
                {transcript.eligibility && !transcript.eligibility.eligible && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>Not yet eligible: {transcript.eligibility.reason}</p>
                )}
                {transcript.status === null && transcript.eligibility?.eligible && (
                  <button className="btn primary tiny" style={{ marginTop: 8 }} onClick={requestTranscript} disabled={transcriptBusy}>
                    {transcriptBusy ? "Requesting…" : "Request official transcript"}
                  </button>
                )}
                {transcript.status && transcript.status.status !== "signed" && (
                  <p className="dash-sub" style={{ marginTop: 8 }}>
                    {transcript.status.status === "pending_payment" && "Requested — awaiting payment confirmation from Accounts."}
                    {transcript.status.status === "payment_confirmed" && "Payment confirmed — awaiting Registrar/VC signature."}
                    {transcript.status.status === "rejected" && `Rejected: ${transcript.status.rejectReason || "no reason given"}. You can request again.`}
                  </p>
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
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
