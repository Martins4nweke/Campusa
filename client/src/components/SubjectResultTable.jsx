// Shared by the owner's result panel and the approvers' review: one programme's result sheet for a subject.
export const OUTCOME = {
  pass: "Pass", pass_resit: "Pass, resit needed", fail: "Fail", incomplete: "Incomplete",
};
const fmt = (n) => (n === null || n === undefined ? "—" : `${n}%`);

export function SummaryLine({ summary }) {
  if (!summary) return null;
  return (
    <span className="dash-sub" style={{ margin: 0 }}>
      {summary.students} student{summary.students === 1 ? "" : "s"}: {summary.pass} pass
      {summary.passResit ? `, ${summary.passResit} pass with a course to resit` : ""}, {summary.fail} fail, {summary.incomplete} incomplete
      {summary.distinction ? `, ${summary.distinction} distinction` : ""}
    </span>
  );
}

export default function SubjectResultTable({ lines }) {
  if (!lines || lines.length === 0) return <p className="dash-sub">No students.</p>;
  return (
    <div style={{ overflowX: "auto", maxHeight: 380, overflowY: "auto" }}>
      <table className="data-table">
        <thead><tr><th>Matric number</th><th>Name</th><th>CAT</th><th>Main exam</th><th>Subject total</th><th>Outcome</th><th>Why / notes</th></tr></thead>
        <tbody>
          {lines.map((l) => (
            <tr key={l.matricNumber}>
              <td>{l.matricNumber}</td><td>{l.fullName}</td>
              <td>{fmt(l.catPercent)}</td><td>{fmt(l.mainPercent)}</td><td><b>{fmt(l.totalPercent)}</b></td>
              <td>{OUTCOME[l.outcome] || l.outcome}{l.distinction ? " (distinction)" : ""}</td>
              <td className="dash-sub" style={{ margin: 0 }}>
                {l.reasons.join("; ")}
                {l.resitCourses.length ? `Resit: ${l.resitCourses.join(", ")}` : ""}
                {l.courses.length > 0 && !l.reasons.length && !l.resitCourses.length ? l.courses.map((c) => `${c.code} ${fmt(c.total)}`).join(" · ") : ""}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
