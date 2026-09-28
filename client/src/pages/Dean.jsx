import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Dean dashboard (see PLATFORM_BLUEPRINT.md §3/§5, Phase 4) — same
// shape as Hod.jsx, one tier up: read-only oversight across every
// Department in the Dean's Faculty, plus the Dean leg of the
// results-approval chain. Unlike HOD, Dean assignment isn't self-serve
// here — the Institution Coordinator sets it (faculties.dean_staff_id
// via /institution-admin/faculties/:id), so there's no promote form on
// this page.
export default function Dean() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [myFaculties, setMyFaculties] = useState([]);
  const [facultyId, setFacultyId] = useState("");
  const [overview, setOverview] = useState(null);
  const [queue, setQueue] = useState([]);
  const [nameFilter, setNameFilter] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [decisionNotes, setDecisionNotes] = useState({});

  // Graduation declaration (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6).
  const [graduationCandidates, setGraduationCandidates] = useState([]);
  const [graduationReturned, setGraduationReturned] = useState([]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    staffApi
      .deanMyFaculties()
      .then(({ faculties }) => {
        setMyFaculties(faculties);
        if (faculties[0]) setFacultyId(faculties[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  function refresh(fId, name) {
    if (!fId) return;
    staffApi.deanOverview(fId, name).then(setOverview).catch((err) => setError(err.message));
    staffApi.deanResultsQueue(fId).then(({ courses }) => setQueue(courses)).catch((err) => setError(err.message));
    staffApi.deanGraduationCandidates(fId).then(({ candidates }) => setGraduationCandidates(candidates)).catch((err) => setError(err.message));
    staffApi.deanGraduationReturned(fId).then(({ declarations }) => setGraduationReturned(declarations)).catch((err) => setError(err.message));
  }

  useEffect(() => {
    refresh(facultyId, nameFilter);
  }, [facultyId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(courseId, approve) {
    setError(null);
    try {
      await staffApi.deanDecideResults(courseId, approve, decisionNotes[courseId] || "");
      flash(approve ? "Forwarded to Registrar/VC." : "Returned to HOD.");
      refresh(facultyId, nameFilter);
    } catch (err) {
      setError(err.message);
    }
  }

  async function declareGraduation(studentId) {
    setError(null);
    try {
      await staffApi.deanDeclareGraduation(facultyId, studentId);
      flash("Declared — forwarded to Registrar/VC for ratification.");
      refresh(facultyId, nameFilter);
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

        {myFaculties.length === 0 ? (
          <p className="dash-sub">You aren't the dean of any faculty yet — your institution coordinator assigns this.</p>
        ) : (
          <>
            <div className="card builder-card">
              <span className="eyebrow">Your faculties</span>
              <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
                {myFaculties.map((f) => (
                  <button key={f.id} className={`btn tiny${f.id === facultyId ? " primary" : ""}`} onClick={() => setFacultyId(f.id)}>
                    {f.short_code} — {f.name}
                  </button>
                ))}
              </div>
            </div>

            {overview && (
              <>
                <div className="card builder-card">
                  <span className="eyebrow">Results awaiting your decision</span>
                  {queue.length === 0 && <p className="dash-sub">Nothing waiting.</p>}
                  {queue.map((c) => (
                    <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                      <p style={{ margin: 0 }}>
                        <strong>{c.code}</strong> — {c.title} · {c.department_name} · coordinated by {c.coordinator_name}
                        {c.result_status === "exams_records_returned" && " · returned by Exams & Records"}
                      </p>
                      <input
                        placeholder="Return note (optional, only used if returning to HOD)"
                        value={decisionNotes[c.id] || ""}
                        onChange={(e) => setDecisionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <div style={{ display: "flex", gap: 8 }}>
                        <button className="btn primary tiny" onClick={() => decide(c.id, true)}>Approve → Exams & Records</button>
                        <button className="btn tiny" onClick={() => decide(c.id, false)}>Return to HOD</button>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Graduation candidates</span>
                  <p className="dash-sub">
                    Active students in {overview.faculty.name} with no live graduation declaration yet. Eligibility is
                    checked against your institution's graduation requirements (Institution admin → Graduation
                    requirements) — eligible students are listed first.
                  </p>
                  {graduationCandidates.length === 0 && <p className="dash-sub">No candidates found.</p>}
                  {graduationCandidates.map((c) => (
                    <div key={c.studentId} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                      <p style={{ margin: 0 }}>
                        <strong>{c.fullName}</strong> — {c.matricNumber} · CGPA {c.cgpa == null ? "—" : c.cgpa.toFixed(2)} · {c.totalCreditUnits} credit units
                      </p>
                      {c.eligible ? (
                        <button className="btn primary tiny" style={{ alignSelf: "flex-start" }} onClick={() => declareGraduation(c.studentId)}>
                          Declare eligible for graduation
                        </button>
                      ) : (
                        <p className="dash-sub" style={{ margin: 0 }}>Not yet eligible: {c.reasons.join(" ")}</p>
                      )}
                    </div>
                  ))}
                </div>

                {graduationReturned.length > 0 && (
                  <div className="card builder-card">
                    <span className="eyebrow">Returned by Registrar/VC</span>
                    <p className="dash-sub">No longer eligible at ratification time — re-declare from the candidates list above once fixed.</p>
                    {graduationReturned.map((d) => (
                      <p key={d.id} className="dash-sub">
                        {d.matricNumber}{d.returnNote ? ` — "${d.returnNote}"` : ""}
                      </p>
                    ))}
                  </div>
                )}

                <div className="card builder-card">
                  <span className="eyebrow">Departments in {overview.faculty.name}</span>
                  {overview.departments.map((d) => (
                    <p key={d.id} className="dash-sub">{d.short_code} — {d.name}</p>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Courses</span>
                  {overview.courses.map((c) => (
                    <p key={c.id} className="dash-sub">
                      <strong>{c.code}</strong> — {c.title} · {c.department_name} · {c.coordinator_name} · {c.result_status}
                    </p>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Lecturers</span>
                  {overview.lecturers.map((l) => (
                    <p key={l.id} className="dash-sub">{l.full_name} — {l.email} · {l.department_name}</p>
                  ))}
                </div>

                <div className="card builder-card">
                  <span className="eyebrow">Students</span>
                  <input
                    placeholder="Filter by name or matric number"
                    value={nameFilter}
                    onChange={(e) => setNameFilter(e.target.value)}
                    onKeyDown={(e) => e.key === "Enter" && refresh(facultyId, nameFilter)}
                    style={{ marginBottom: 10 }}
                  />
                  {overview.students.map((s) => (
                    <p key={s.matric_number} className="dash-sub">{s.full_name} — {s.matric_number} · {s.department_name}</p>
                  ))}
                </div>
              </>
            )}
          </>
        )}
      </main>
    </div>
  );
}
