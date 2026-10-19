import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import SubjectResultsInbox from "../components/SubjectResultsInbox.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Exams and Records office dashboard (see DECISIONS.md "Exams and
// Records office") — the ratification gate inserted between Dean and
// Registrar/VC, plus the appeals/exceptions log. Any current member of
// the office can act here (no separate "head only" gate on day-to-day
// work — see routes/examsRecords.js's comment); membership itself has
// no static flag on the stored staff record (same reasoning as
// Dean.jsx), so this page just tries the results-queue call and shows an
// empty-ish "not a member" state if it 403s, same pattern Registrar.jsx
// uses for its own role check.
export default function ExamsRecords() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [queue, setQueue] = useState([]);
  const [allCourses, setAllCourses] = useState([]);
  const [appeals, setAppeals] = useState([]);
  const [appealFilter, setAppealFilter] = useState("open");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [forbidden, setForbidden] = useState(false);
  const [decisionNotes, setDecisionNotes] = useState({});
  const [resolutionNotes, setResolutionNotes] = useState({});
  const [newAppeal, setNewAppeal] = useState({ courseId: "", matricNumber: "", note: "" });

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  function refreshQueue() {
    staffApi
      .examsRecordsResultsQueue()
      .then(({ courses }) => setQueue(courses))
      .catch((err) => {
        if (err.message.includes("Exams and Records")) setForbidden(true);
        else setError(err.message);
      });
    staffApi.examsRecordsCourses().then(({ courses }) => setAllCourses(courses)).catch(() => {});
  }

  function refreshAppeals(status) {
    staffApi
      .examsRecordsListAppeals(status)
      .then(({ appeals }) => setAppeals(appeals))
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    refreshQueue();
    refreshAppeals(appealFilter);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!forbidden) refreshAppeals(appealFilter);
  }, [appealFilter]); // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(courseId, approve) {
    setError(null);
    try {
      await staffApi.examsRecordsDecideResults(courseId, approve, decisionNotes[courseId] || "");
      flash(approve ? "Forwarded to Registrar/VC." : "Returned to Dean.");
      refreshQueue();
    } catch (err) {
      setError(err.message);
    }
  }

  async function raiseAppeal(e) {
    e.preventDefault();
    setError(null);
    try {
      await staffApi.examsRecordsRaiseAppeal(newAppeal.courseId, newAppeal.matricNumber, newAppeal.note);
      setNewAppeal({ courseId: "", matricNumber: "", note: "" });
      flash("Appeal logged.");
      refreshAppeals(appealFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  async function resolveAppeal(id) {
    setError(null);
    try {
      await staffApi.examsRecordsResolveAppeal(id, resolutionNotes[id] || "");
      flash("Appeal resolved.");
      refreshAppeals(appealFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
        <StaffNav />
        <div className="dash-header-right">
          <span className="dash-sub" style={{ marginBottom: 0 }}>{staff?.fullName}</span>
          <button className="btn tiny" onClick={() => { clearSession(); navigate("/staff/login"); }}>Sign out</button>
        </div>
      </header>

      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}
        <SubjectResultsInbox />

        {forbidden ? (
          <p className="dash-sub">You aren't a member of the Exams and Records office yet — your institution coordinator assigns this.</p>
        ) : (
          <>
            <div className="card builder-card">
              <span className="eyebrow">Results awaiting ratification</span>
              <p className="dash-sub">Approving here forwards a course's results to Registrar/VC for final sign-off.</p>
              {queue.length === 0 && <p className="dash-sub">Nothing waiting.</p>}
              {queue.map((c) => (
                <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>
                    <strong>{c.code}</strong> — {c.title} · {c.faculty_name} / {c.department_name} · coordinated by {c.coordinator_name}
                    {c.result_status === "registrar_returned" && " · returned by Registrar/VC"}
                  </p>
                  <input
                    placeholder="Return note (optional, only used if returning to Dean)"
                    value={decisionNotes[c.id] || ""}
                    onChange={(e) => setDecisionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn primary tiny" onClick={() => decide(c.id, true)}>Approve → Registrar/VC</button>
                    <button className="btn tiny" onClick={() => decide(c.id, false)}>Return to Dean</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card builder-card">
              <span className="eyebrow">Appeals / exceptions</span>
              <p className="dash-sub">
                Flag-only, by design: logging or resolving an appeal here never changes a result or a score — an actual
                correction still has to go back through the course's HOD via the normal chain.
              </p>
              <div style={{ display: "flex", gap: 8, marginBottom: 10 }}>
                <button className={`btn tiny${appealFilter === "open" ? " primary" : ""}`} onClick={() => setAppealFilter("open")}>Open</button>
                <button className={`btn tiny${appealFilter === "resolved" ? " primary" : ""}`} onClick={() => setAppealFilter("resolved")}>Resolved</button>
              </div>
              {appeals.length === 0 && <p className="dash-sub">None.</p>}
              {appeals.map((a) => (
                <div key={a.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>
                    <strong>{a.matric_number}</strong> — {a.course_code} {a.course_title} · raised by {a.raised_by_name || "unknown"}
                  </p>
                  <p className="dash-sub" style={{ margin: 0 }}>{a.note}</p>
                  {a.status === "resolved" ? (
                    <p className="dash-sub" style={{ margin: 0 }}>
                      Resolved by {a.resolved_by_name || "unknown"}: {a.resolution_note}
                    </p>
                  ) : (
                    <>
                      <input
                        placeholder="Resolution note"
                        value={resolutionNotes[a.id] || ""}
                        onChange={(e) => setResolutionNotes((prev) => ({ ...prev, [a.id]: e.target.value }))}
                      />
                      <button className="btn tiny" onClick={() => resolveAppeal(a.id)}>Mark resolved</button>
                    </>
                  )}
                </div>
              ))}

              <form onSubmit={raiseAppeal} className="new-exam-form">
                <select
                  required
                  value={newAppeal.courseId}
                  onChange={(e) => setNewAppeal({ ...newAppeal, courseId: e.target.value })}
                >
                  <option value="">Course…</option>
                  {allCourses.map((c) => (
                    <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                  ))}
                </select>
                <input
                  placeholder="Matric number"
                  required
                  value={newAppeal.matricNumber}
                  onChange={(e) => setNewAppeal({ ...newAppeal, matricNumber: e.target.value })}
                />
                <input
                  placeholder="Appeal note"
                  required
                  value={newAppeal.note}
                  onChange={(e) => setNewAppeal({ ...newAppeal, note: e.target.value })}
                />
                <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Log appeal</button>
              </form>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
