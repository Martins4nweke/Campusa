import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Lecturer's attendance sheet for one course: each rostered student's
// percentage, and present/absent per live lecture that took place.
// Present = stayed at least half the lecture; percentage = present /
// lectures that took place. Watching a recording does not count.
function dateLabel(iso) {
  return new Date(iso).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "2-digit" });
}

function csvCell(v) {
  const s = String(v ?? "");
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export default function CourseAttendance({ courseId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!courseId) return;
    setData(null);
    setError(null);
    staffApi.getCourseAttendance(courseId).then(setData).catch((e) => setError(e.message));
  }, [courseId]);

  function downloadCsv() {
    const head = ["Matric number", "Name", "Present", "Lectures held", "Attendance %", ...data.lectures.map((l) => `${dateLabel(l.startedAt)} ${l.title} (${l.held || "online"})`)];
    const rows = data.students.map((s) => [
      s.matricNumber, s.fullName, s.present, s.total, s.percent ?? "",
      ...data.lectures.map((l) => (s.byLecture[l.id]?.present ? "Present" : "Absent")),
    ]);
    const csv = [head, ...rows].map((r) => r.map(csvCell).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    a.download = `attendance-${data.course?.code || "course"}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  }

  return (
    <CollapsibleSection
      title="Attendance"
      subtitle="Online and in-class lectures together. Online: present means the student stayed at least half the lecture. In class: checked in with the code, ticked, or marked Y in the Excel upload. Percentage = lectures present ÷ lectures held."
    >
      {error && <div className="error-box">{error}</div>}
      {!data && !error && <p className="dash-sub">Loading…</p>}
      {data && data.lectures.length === 0 && <p className="dash-sub">No lecture has been held for this course yet.</p>}
      {data && data.lectures.length > 0 && (
        <>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span className="dash-sub" style={{ margin: 0 }}>{data.lectures.length} lecture{data.lectures.length === 1 ? "" : "s"} held · {data.students.length} students</span>
            <button className="btn tiny" onClick={downloadCsv}>Download CSV</button>
          </div>
          <div style={{ overflowX: "auto" }}>
            <table style={{ fontSize: 13, borderCollapse: "collapse", minWidth: "100%" }}>
              <thead>
                <tr>
                  <th style={{ textAlign: "left", padding: "4px 8px" }}>Student</th>
                  <th style={{ padding: "4px 8px" }}>%</th>
                  {data.lectures.map((l) => (
                    <th key={l.id} title={`${l.title} · ${l.held || "online"} · ${l.durationMinutes} min`} style={{ padding: "4px 8px", whiteSpace: "nowrap", fontWeight: 500 }}>
                      {dateLabel(l.startedAt)}
                      <div className="dash-sub" style={{ margin: 0, fontWeight: 400 }}>{l.held === "in class" ? "class" : "online"}</div>
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.students.map((s) => (
                  <tr key={s.matricNumber}>
                    <td style={{ padding: "4px 8px" }}>
                      {s.fullName}
                      <div className="mono dash-sub" style={{ margin: 0 }}>{s.matricNumber}</div>
                    </td>
                    <td style={{ padding: "4px 8px", textAlign: "center", fontWeight: 600, color: s.percent !== null && s.percent < 50 ? "#b7791f" : undefined }}>
                      {s.percent === null ? "—" : `${s.percent}%`}
                    </td>
                    {data.lectures.map((l) => {
                      const c = s.byLecture[l.id];
                      return (
                        <td key={l.id} title={`${c?.minutes ?? 0} of ${l.durationMinutes} min`} style={{ padding: "4px 8px", textAlign: "center" }}>
                          {c?.present ? "✓" : "–"}
                        </td>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </CollapsibleSection>
  );
}
