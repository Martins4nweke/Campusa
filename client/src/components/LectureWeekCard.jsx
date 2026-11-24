// Timetable (2026-11-25): "Lectures this week" on the staff overview and the student home. Lecturers see the lectures
// they're allocated (and any they missed); an HOD also sees the department's week; students see their courses'
// lectures with the lecturer. Shows nothing when there's nothing scheduled, or when the tool is turned off.
import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { ttApi, when } from "../lib/timetableApi.js";
import "../pages/Timetable.css";

export default function LectureWeekCard({ mode }) {
  const [d, setD] = useState(null);
  useEffect(() => {
    (mode === "student" ? ttApi.studentWeek() : ttApi.week()).then(setD).catch(() => setD(null));
  }, [mode]);
  if (!d) return null;
  const dept = d.department;
  if (!d.lectures.length && !d.missed && !(dept && dept.held + dept.missed + dept.upcoming)) return null;
  const to = mode === "student" ? "/student/timetable" : "/staff/timetable";
  return (
    <section className="hm-card tt-card" style={{ marginBottom: 16 }}>
      <h2>{mode === "student" ? "Lectures this week" : "Your lectures this week"}</h2>
      {mode !== "student" && d.missed > 0 && <p className="hm-sub" style={{ color: "#9b1c1c" }}>{d.missed} of your scheduled lectures in the last two weeks weren't held.</p>}
      {!d.lectures.length && <p className="hm-empty">No lectures in the next 7 days.</p>}
      <ul>
        {d.lectures.slice(0, 6).map((l) => (
          <li key={l.id}>
            <Link to={mode === "student" ? "/student?tab=Lectures" : "/staff/classroom"}>
              <b>{l.code}</b> · {l.title}
              {mode === "student" && l.lecturer ? ` · ${l.lecturer}` : ""}
              {l.status === "live" && <span className="hm-live">LIVE</span>}
            </Link>
            <span>{when(l.scheduled_at, l.tz)}</span>
          </li>
        ))}
      </ul>
      {dept && (
        <div className="tt-sum">
          <b>{dept.name} this week:</b>
          <span>{dept.held} held</span>
          <span>{dept.upcoming} coming up</span>
          <span style={{ color: dept.missed ? "#9b1c1c" : undefined }}>{dept.missed} missed</span>
        </div>
      )}
      <Link className="hm-link" to={to}>
        {mode === "student" ? "Full timetable →" : "Timetable and reports →"}
      </Link>
    </section>
  );
}
