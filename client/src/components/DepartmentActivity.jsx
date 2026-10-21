import { useEffect, useMemo, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// What is happening in the department, for its HOD: lectures (which, by
// whom, when, which week), exams and quizzes (which course, who wrote it,
// which week's quiz), and who teaches what with the coordinator marked CO.
// Read-only; limited to lectures and exams.
const fmtDate = (iso) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—";

const LECTURE_STATUS = { scheduled: "Scheduled", live: "Live now", ended: "Delivered", ready: "Delivered (recording ready)" };

function Names({ list }) {
  if (!list || list.length === 0) return <span className="dash-sub">—</span>;
  return list.map((p, i) => (
    <span key={p.id || i}>
      {i > 0 && (i === list.length - 1 ? " and " : ", ")}
      {p.name}{p.isCoordinator ? " (CO)" : ""}
    </span>
  ));
}

export default function DepartmentActivity({ departmentId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("lectures");
  const [courseId, setCourseId] = useState("");
  const [week, setWeek] = useState("");
  const [onlyDelivered, setOnlyDelivered] = useState(false);

  useEffect(() => {
    if (!departmentId) return;
    setData(null);
    setError(null);
    staffApi.hodActivity(departmentId).then(setData).catch((err) => setError(err.message));
  }, [departmentId]);

  const lectures = useMemo(() => {
    if (!data) return [];
    return data.lectures.filter((l) =>
      (!courseId || l.courseId === courseId) &&
      (!week || (week === "none" ? l.week == null : String(l.week) === week)) &&
      (!onlyDelivered || l.delivered)
    );
  }, [data, courseId, week, onlyDelivered]);

  const exams = useMemo(() => {
    if (!data) return [];
    return data.exams.filter((e) =>
      (!courseId || e.courseId === courseId) &&
      (!week || (week === "none" ? e.week == null : String(e.week) === week))
    );
  }, [data, courseId, week]);

  const weeks = useMemo(() => {
    if (!data) return [];
    const set = new Set();
    data.lectures.forEach((l) => l.week != null && set.add(l.week));
    data.exams.forEach((e) => e.week != null && set.add(e.week));
    return [...set].sort((a, b) => a - b);
  }, [data]);

  const delivered = data ? data.lectures.filter((l) => l.delivered).length : 0;

  return (
    <CollapsibleSection
      title="Courses — lectures, exams and who teaches what"
      subtitle="Course by course: which lectures were delivered and by whom, which exams and quizzes exist, and who teaches each course. CO marks the course coordinator. For who did what and when, see Staff activity."
    >
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="dash-sub">Loading…</p>}
      {data && (
        <>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            {[["lectures", `Lectures (${data.lectures.length})`], ["exams", `Exams & quizzes (${data.exams.length})`], ["staff", "Lecturers & courses"]].map(([k, label]) => (
              <button key={k} type="button" className={`btn small${tab === k ? " primary" : ""}`} onClick={() => setTab(k)}>{label}</button>
            ))}
          </div>

          {tab !== "staff" && (
            <div className="row" style={{ gap: 10, flexWrap: "wrap", marginBottom: 10 }}>
              <label className="mini-label">Course
                <select value={courseId} onChange={(e) => setCourseId(e.target.value)}>
                  <option value="">All courses</option>
                  {data.courses.map((c) => <option key={c.id} value={c.id}>{c.code}</option>)}
                </select>
              </label>
              <label className="mini-label">Week
                <select value={week} onChange={(e) => setWeek(e.target.value)}>
                  <option value="">All weeks</option>
                  {weeks.map((w) => <option key={w} value={String(w)}>Week {w}</option>)}
                  <option value="none">No week set</option>
                </select>
              </label>
              {tab === "lectures" && (
                <label className="mini-label" style={{ flexDirection: "row", alignItems: "center", gap: 6 }}>
                  <input type="checkbox" checked={onlyDelivered} onChange={(e) => setOnlyDelivered(e.target.checked)} /> Delivered only
                </label>
              )}
            </div>
          )}

          {tab === "lectures" && (
            <>
              <p className="dash-sub" style={{ marginBottom: 6 }}>{delivered} lecture(s) delivered of {data.lectures.length} created.</p>
              <div style={{ overflowX: "auto" }}>
                <table className="data-table">
                  <thead><tr><th>Date</th><th>Course</th><th>Week</th><th>Lecture</th><th>Delivered by</th><th>Status</th></tr></thead>
                  <tbody>
                    {lectures.map((l) => (
                      <tr key={l.id}>
                        <td>{l.delivered || l.status === "live" ? fmtDate(l.date) : "—"}</td>
                        <td><strong>{l.courseCode}</strong></td>
                        <td>{l.week != null ? `Week ${l.week}` : "—"}</td>
                        <td>{l.title}{l.kind === "recorded" ? " (recorded)" : ""}</td>
                        <td>{l.byName ? `${l.byName}${l.byIsCoordinator ? " (CO)" : ""}` : "—"}</td>
                        <td>{LECTURE_STATUS[l.status] || l.status}</td>
                      </tr>
                    ))}
                    {lectures.length === 0 && <tr><td colSpan={6} className="data-table-empty">No lectures match.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}

          {tab === "exams" && (
            <div style={{ overflowX: "auto" }}>
              <table className="data-table">
                <thead><tr><th>Date</th><th>Course</th><th>Exam / quiz</th><th>Week</th><th>By</th><th>Questions</th><th>Status</th></tr></thead>
                <tbody>
                  {exams.map((e) => (
                    <tr key={e.id}>
                      <td>{fmtDate(e.date)}</td>
                      <td><strong>{e.courseCode}</strong></td>
                      <td>
                        {e.title}
                        <div className="dash-sub">{e.kind === "main" ? "Main exam" : e.week != null ? `Week ${e.week} quiz` : `CA quiz${e.moduleTitle ? ` — ${e.moduleTitle}` : ""}`}</div>
                      </td>
                      <td>{e.week != null ? `Week ${e.week}` : "—"}</td>
                      <td><Names list={e.by} /></td>
                      <td>{e.questionCount}</td>
                      <td>{e.published ? "Published" : "Draft"}</td>
                    </tr>
                  ))}
                  {exams.length === 0 && <tr><td colSpan={7} className="data-table-empty">No exams or quizzes match.</td></tr>}
                </tbody>
              </table>
            </div>
          )}

          {tab === "staff" && (
            <>
              <span className="eyebrow">Courses and who runs them</span>
              <div style={{ overflowX: "auto", marginBottom: 14 }}>
                <table className="data-table">
                  <thead><tr><th>Course</th><th>Coordinator</th><th>Co-lecturers</th><th>Invigilators</th></tr></thead>
                  <tbody>
                    {data.courses.map((c) => (
                      <tr key={c.id}>
                        <td><strong>{c.code}</strong><div className="dash-sub">{c.title}{c.archived ? " (archived)" : ""}</div></td>
                        <td>{c.coordinator ? <>{c.coordinator.name} (CO)</> : "—"}</td>
                        <td><Names list={c.coLecturers} /></td>
                        <td><Names list={c.invigilators} /></td>
                      </tr>
                    ))}
                    {data.courses.length === 0 && <tr><td colSpan={4} className="data-table-empty">No courses yet.</td></tr>}
                  </tbody>
                </table>
              </div>
              <span className="eyebrow">Lecturers and the courses assigned to them</span>
              <div style={{ overflowX: "auto" }}>
                <table className="data-table">
                  <thead><tr><th>Lecturer</th><th>Courses</th></tr></thead>
                  <tbody>
                    {data.lecturers.map((p) => (
                      <tr key={p.id}>
                        <td>{p.name}{p.email && <div className="dash-sub">{p.email}</div>}</td>
                        <td>
                          {p.assignments.length === 0 && <span className="dash-sub">No course assigned yet</span>}
                          {p.assignments.map((a, i) => (
                            <div key={i}><strong>{a.code}</strong> {a.title} — {a.role === "Coordinator" ? "Coordinator (CO)" : a.role}</div>
                          ))}
                        </td>
                      </tr>
                    ))}
                    {data.lecturers.length === 0 && <tr><td colSpan={2} className="data-table-empty">No lecturers yet.</td></tr>}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}
