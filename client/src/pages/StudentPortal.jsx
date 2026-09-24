import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { studentApi, getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import "./ExaminerDashboard.css";
import "./ExamBuilder.css";
import "./Classroom.css";

const TABS = ["Lectures", "Exams / CA", "Grades"];

// The student portal's one page: pick a course, then switch between its
// lectures (with notes download), currently-open exams/CAs (with
// Start), and this student's own tabulated grades. Starting an exam
// hands off to the existing /session/:id/device-check → consent →
// ExamRoom flow untouched (see routes/studentPortal.js's /start route)
// — every proctoring feature is exactly what it already was, this page
// just skips retyping a matric number to get there.
export default function StudentPortal() {
  const navigate = useNavigate();
  const student = getStoredStudent();

  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState(null);
  const [tab, setTab] = useState("Lectures");

  const [lectures, setLectures] = useState([]);
  const [exams, setExams] = useState([]);
  const [grades, setGrades] = useState(null);

  const [error, setError] = useState(null);
  const [busyExamId, setBusyExamId] = useState(null);

  useEffect(() => {
    if (!student) {
      navigate("/student/login");
      return;
    }
    studentApi
      .listCourses()
      .then(({ courses }) => {
        setCourses(courses);
        if (courses[0]) setCourseId(courses[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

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
        navigate(`/session/${session.id}/submitted`);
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
          <span className="dash-exam-name mono">{student.fullName} · {student.matricNumber}</span>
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
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
              ))}
            </select>
            {courses.length === 0 && <p className="dash-sub">You're not on any course roster yet.</p>}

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
          {!activeCourse && <p className="dash-sub">Pick a course to get started.</p>}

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
                      {l.has_notes && (
                        <button className="btn" onClick={() => studentApi.downloadNotes(l.id, `${l.code}-notes.txt`).catch((err) => setError(err.message))}>
                          Download notes
                        </button>
                      )}
                    </div>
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
        </main>
      </div>
    </div>
  );
}
