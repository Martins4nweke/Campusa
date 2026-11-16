import { useEffect, useState } from "react";
import { studentApi } from "../lib/studentApi.js";

// The student's own attendance for one course. Live lectures only;
// present = stayed at least half the lecture.
export default function MyAttendance({ courseId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!courseId) return;
    setData(null);
    setError(null);
    studentApi.getCourseAttendance(courseId).then(setData).catch((e) => setError(e.message));
  }, [courseId]);

  return (
    <div className="card builder-card">
      <span className="eyebrow">My attendance</span>
      {error && <div className="error-box">{error}</div>}
      {!data && !error && <p className="dash-sub">Loading…</p>}
      {data && data.total === 0 && <p className="dash-sub">No lecture has been held for this course yet.</p>}
      {data && data.total > 0 && (
        <>
          <p style={{ margin: "6px 0" }}>
            <strong style={{ fontSize: 24 }}>{data.percent}%</strong>{" "}
            <span className="dash-sub">present at {data.present} of {data.total} lecture{data.total === 1 ? "" : "s"} held</span>
          </p>
          <p className="dash-sub" style={{ marginTop: 0 }}>Online: you count as present when you stay at least half the lecture (watching the recording doesn't count). In class: when you check in with the code, or your lecturer marks you present.</p>
          <table style={{ fontSize: 13, borderCollapse: "collapse", width: "100%" }}>
            <thead>
              <tr>
                <th style={{ textAlign: "left", padding: "4px 8px" }}>Date</th>
                <th style={{ textAlign: "left", padding: "4px 8px" }}>Lecture</th>
                <th style={{ padding: "4px 8px" }}>You stayed</th>
                <th style={{ padding: "4px 8px" }}></th>
              </tr>
            </thead>
            <tbody>
              {data.lectures.map((l) => (
                <tr key={l.id}>
                  <td style={{ padding: "4px 8px", whiteSpace: "nowrap" }}>{new Date(l.startedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" })}</td>
                  <td style={{ padding: "4px 8px" }}>{l.title}<div className="dash-sub" style={{ margin: 0 }}>{l.held === "in class" ? "in class" : "online"}</div></td>
                  <td style={{ padding: "4px 8px", textAlign: "center" }}>{l.held === "in class" ? "—" : `${l.minutes} / ${l.durationMinutes} min`}</td>
                  <td style={{ padding: "4px 8px", textAlign: "center", fontWeight: 600, color: l.present ? "#2f855a" : "#b7791f" }}>{l.present ? "Present" : "Absent"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </>
      )}
    </div>
  );
}
