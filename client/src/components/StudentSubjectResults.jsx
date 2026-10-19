import { useEffect, useState } from "react";
import { studentApi } from "../lib/studentApi.js";

const OUTCOME = { pass: "Pass", pass_resit: "Pass, with a course to resit", fail: "Fail", incomplete: "Incomplete" };
const pc = (n) => (n === null || n === undefined ? "—" : `${Number(n).toFixed(1)}%`);

// A student's own final results for subjects shared across departments (Professional programmes such as
// MBBS and DPT). Shows nothing for students without any, so it sits on the Academic record tab for everyone.
export default function StudentSubjectResults() {
  const [results, setResults] = useState(null);
  useEffect(() => { studentApi.getSubjectResults().then((r) => setResults(r.results)).catch(() => setResults([])); }, []);
  if (!results || results.length === 0) return null;
  return (
    <div className="card builder-card">
      <span className="eyebrow">Subject results</span>
      <p className="dash-sub">Results of subjects taught across departments, after final approval. Each subject combines your CAT in every course with the subject's main exam.</p>
      {results.map((r) => (
        <div key={r.resultId} style={{ marginBottom: 18 }}>
          <p style={{ margin: "0 0 4px", fontWeight: 600 }}>
            {r.subjectCode} — {r.subjectName} · {r.sessionName}{r.term ? ` · ${r.term}` : ""}
          </p>
          <p style={{ margin: "0 0 6px", fontSize: 14 }}>
            {pc(r.totalPercent)}{r.letterGrade ? ` · grade ${r.letterGrade}` : ""} · <b>{OUTCOME[r.outcome] || r.outcome}{r.distinction ? " (distinction)" : ""}</b>
          </p>
          {r.resitCourses.length > 0 && <p className="dash-notice">You passed the subject but must clear: {r.resitCourses.join(", ")}.</p>}
          {r.outcome === "incomplete" && r.reasons.length > 0 && <p className="dash-sub">{r.reasons.join("; ")}</p>}
          <div style={{ overflowX: "auto" }}>
            <table style={{ width: "100%", fontSize: 13, borderCollapse: "collapse" }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                  <th style={{ padding: "6px 4px" }}>Course</th><th>CAT %</th><th>Course total %</th><th>Grade</th><th>Units</th>
                </tr>
              </thead>
              <tbody>
                {r.courses.map((c) => (
                  <tr key={c.code} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "6px 4px" }}>{c.code}{c.title ? ` — ${c.title}` : ""}</td>
                    <td>{pc(c.catPercent)}</td><td>{pc(c.totalPercent)}</td><td>{c.letterGrade || "—"}</td><td>{c.creditUnits}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="dash-sub" style={{ margin: "4px 0 0" }}>Main exam {pc(r.mainPercent)} (shared by all the courses above) · CAT average {pc(r.catPercent)}.</p>
        </div>
      ))}
    </div>
  );
}
