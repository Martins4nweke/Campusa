import { useEffect, useState, useCallback } from "react";
import { staffApi } from "../lib/staffApi.js";

// Institution admin: academic periods (session + term).
//  - Close a past period so its courses become read-only (and reopen it).
//  - Copy every course of a period into a new session in one go.
export default function AcademicPeriods({ sessions, onMessage, onError }) {
  const [periods, setPeriods] = useState([]);
  const [busy, setBusy] = useState(false);
  const [targets, setTargets] = useState({}); // period key -> chosen target session id

  const load = useCallback(() => {
    staffApi
      .listPeriods()
      .then(({ periods: list }) => setPeriods(list))
      .catch((err) => onError && onError(err.message));
  }, [onError]);
  useEffect(() => { load(); }, [load]);

  const keyOf = (p) => `${p.academicSessionId}|${p.term}`;

  async function setClosed(p, closed) {
    const ok = window.confirm(
      closed
        ? `Close ${p.label}? Its ${p.courses} course(s) become read-only for lecturers (rosters, lectures, exams, marks). You can reopen it later.`
        : `Reopen ${p.label}? Its courses become editable again.`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await staffApi.setPeriodClosed(p.academicSessionId, p.term, closed);
      onMessage && onMessage(closed ? `${p.label} is closed (read-only).` : `${p.label} is open again.`);
      load();
    } catch (err) {
      onError && onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function openNext(p) {
    const toId = targets[keyOf(p)];
    if (!toId) return;
    const toName = (sessions.find((s) => s.id === toId) || {}).name || "that session";
    if (!window.confirm(`Copy the ${p.courses} course(s) of ${p.label} into ${toName}? Rosters, exams and marks are not copied. Courses already open there are skipped. Subjects of professional programmes follow, with the same delivery, parts and weights.`)) return;
    setBusy(true);
    try {
      const { created, alreadyOpen, subjectOfferings = 0, subjectCoursesLinked = 0, subjectCoursesMissing = 0 } = await staffApi.openPeriodInSession(p.academicSessionId, p.term, toId);
      onMessage && onMessage(`Opened ${created} course(s) in ${toName}${alreadyOpen ? ` (${alreadyOpen} already open)` : ""}.${subjectOfferings || subjectCoursesLinked ? ` Subjects carried forward: ${subjectOfferings} new, ${subjectCoursesLinked} course link(s) made${subjectCoursesMissing ? `, ${subjectCoursesMissing} still waiting for their course to be opened` : ""}.` : ""}`);
      load();
    } catch (err) {
      onError && onError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card builder-card">
      <span className="eyebrow">Academic periods</span>
      <p className="dash-sub">
        Close a finished period to make its courses read-only, or copy its courses into a new session so nothing is retyped.
      </p>
      {periods.length === 0 && <p className="dash-sub">No courses are scoped to a session and term yet.</p>}
      {periods.map((p) => (
        <div key={keyOf(p)} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
          <p style={{ margin: 0 }}>
            <strong>{p.label}</strong>{" "}
            <span className="dash-sub">
              · {p.courses} course{p.courses === 1 ? "" : "s"} ·{" "}
              {p.isCurrent ? "current" : p.closed === p.courses ? "closed (read-only)" : p.closed > 0 ? `${p.closed} closed` : "open"}
            </span>
          </p>
          <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
            {!p.isCurrent && p.closed < p.courses && (
              <button className="btn tiny" disabled={busy} onClick={() => setClosed(p, true)}>Close period</button>
            )}
            {p.closed > 0 && (
              <button className="btn tiny" disabled={busy} onClick={() => setClosed(p, false)}>Reopen</button>
            )}
            <select
              aria-label={`Copy ${p.label} courses into a session`}
              value={targets[keyOf(p)] || ""}
              onChange={(e) => setTargets({ ...targets, [keyOf(p)]: e.target.value })}
            >
              <option value="">Copy courses into session…</option>
              {sessions.filter((s) => s.id !== p.academicSessionId).map((s) => (
                <option key={s.id} value={s.id}>{s.name}</option>
              ))}
            </select>
            <button className="btn tiny" disabled={busy || !targets[keyOf(p)]} onClick={() => openNext(p)}>Copy</button>
          </div>
        </div>
      ))}
    </div>
  );
}
