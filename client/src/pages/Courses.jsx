import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import ExaminerNav from "../components/ExaminerNav.jsx";
import { examinerApi, getStoredExaminer, clearSession } from "../lib/examinerApi.js";
import "./ExaminerDashboard.css";
import "./ExamBuilder.css";

// Course/module management + co-invigilation (see DECISIONS.md). Only
// a course's coordinator can invite/remove co-invigilators or add
// modules — a co-invigilator sees the same course but read-only, which
// is the whole point: they were added, they don't get to add others.
export default function Courses() {
  const navigate = useNavigate();
  const examiner = getStoredExaminer();

  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState(null);
  const [invigilators, setInvigilators] = useState([]);
  const [modules, setModules] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const [showNewCourse, setShowNewCourse] = useState(false);
  const [newCourse, setNewCourse] = useState({ code: "", title: "" });
  const [inviteEmail, setInviteEmail] = useState("");
  const [inviteRole, setInviteRole] = useState("invigilator");
  const [inviting, setInviting] = useState(false);
  const [newModuleTitle, setNewModuleTitle] = useState("");

  // Continuous Assessment: per-course roster + CA/main weight split (see
  // DECISIONS.md "Continuous assessment").
  const [roster, setRoster] = useState([]);
  const [caWeightInput, setCaWeightInput] = useState("");
  const [savingWeight, setSavingWeight] = useState(false);
  const [rosterFile, setRosterFile] = useState(null);
  const [importingRoster, setImportingRoster] = useState(false);

  useEffect(() => {
    if (!examiner) {
      navigate("/examiner/login");
      return;
    }
    examinerApi
      .listCourses()
      .then(({ courses }) => {
        setCourses(courses);
        if (courses[0]) setCourseId(courses[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshCourseDetail = useCallback(() => {
    if (!courseId) return;
    examinerApi
      .listInvigilators(courseId)
      .then(({ invigilators }) => setInvigilators(invigilators))
      .catch((err) => setError(err.message));
    examinerApi
      .listModules(courseId)
      .then(({ modules }) => setModules(modules))
      .catch((err) => setError(err.message));
    // Viewing the roster is coordinator-or-co_lecturer (see
    // DECISIONS.md "Co-teaching: roster is viewable by co-lecturers") —
    // a co-lecturer delivering lectures/grading CA quizzes for this
    // exact roster has real use for seeing who's on it. A plain
    // invigilator still doesn't, and skipping the call for them avoids
    // firing a request that's guaranteed to 404 and stomping the page's
    // error banner with a confusing "Course not found."
    const role = courses.find((c) => c.id === courseId)?.role;
    if (role === "coordinator" || role === "co_lecturer") {
      examinerApi
        .getCourseRoster(courseId)
        .then(({ roster }) => setRoster(roster))
        .catch((err) => setError(err.message));
    } else {
      setRoster([]);
    }
  }, [courseId, courses]);

  useEffect(() => {
    refreshCourseDetail();
  }, [refreshCourseDetail]);

  useEffect(() => {
    const c = courses.find((c) => c.id === courseId);
    setCaWeightInput(c ? String(c.ca_weight_percent) : "");
  }, [courseId, courses]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  const activeCourse = courses.find((c) => c.id === courseId);
  const isCoordinator = activeCourse?.role === "coordinator";
  // Creating a module (topic) is a co-teaching write, open to co_lecturers
  // too — see DECISIONS.md "Co-teaching". Editing/deleting one is
  // narrower: coordinator, or the co-lecturer who created it.
  const canCreateContent = isCoordinator || activeCourse?.role === "co_lecturer";
  const canManageModule = (m) => isCoordinator || m.created_by === examiner.id;

  async function createCourse(e) {
    e.preventDefault();
    setError(null);
    try {
      const { course } = await examinerApi.createCourse(newCourse);
      setCourses((prev) => [course, ...prev]);
      setCourseId(course.id);
      setShowNewCourse(false);
      setNewCourse({ code: "", title: "" });
      flash(`Created "${course.title}" — you're its coordinator.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function inviteInvigilator(e) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setInviting(true);
    setError(null);
    try {
      await examinerApi.addInvigilator(courseId, inviteEmail.trim(), inviteRole);
      setInviteEmail("");
      setInviteRole("invigilator");
      refreshCourseDetail();
      flash(
        inviteRole === "co_lecturer"
          ? "Co-lecturer added — they can now create and manage their own lectures, notes, quizzes and exams on this course."
          : "Co-invigilator added — they can now monitor and chat on this course's exams."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setInviting(false);
    }
  }

  async function removeInvigilator(examinerId, name) {
    if (!confirm(`Remove ${name} from this course?`)) return;
    try {
      await examinerApi.removeInvigilator(courseId, examinerId);
      refreshCourseDetail();
    } catch (err) {
      setError(err.message);
    }
  }

  // Co-teaching (see DECISIONS.md): switch a member between plain
  // invigilator and co_lecturer without a remove-then-re-add round trip.
  async function changeInvigilatorRole(examinerId, role) {
    try {
      await examinerApi.updateInvigilatorRole(courseId, examinerId, role);
      refreshCourseDetail();
      flash(role === "co_lecturer" ? "Promoted to co-lecturer." : "Changed to plain invigilator.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function addModule(e) {
    e.preventDefault();
    if (!newModuleTitle.trim()) return;
    setError(null);
    try {
      await examinerApi.createModule(courseId, newModuleTitle.trim());
      setNewModuleTitle("");
      refreshCourseDetail();
      flash("Module added.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeModule(m) {
    if (!confirm(`Delete the "${m.title}" module? This can't be undone.`)) return;
    try {
      await examinerApi.deleteModule(courseId, m.id);
      refreshCourseDetail();
      flash("Module deleted.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveCaWeight(e) {
    e.preventDefault();
    const n = Number(caWeightInput);
    if (!Number.isFinite(n) || n < 0 || n > 100) {
      setError("CA weight must be a number between 0 and 100.");
      return;
    }
    setSavingWeight(true);
    setError(null);
    try {
      const { course } = await examinerApi.updateCourse(courseId, { caWeightPercent: n });
      setCourses((prev) => prev.map((c) => (c.id === courseId ? { ...c, ca_weight_percent: course.ca_weight_percent } : c)));
      flash(`CA now counts for ${course.ca_weight_percent}% of the combined grade (main exam gets the rest).`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingWeight(false);
    }
  }

  async function importRoster(e) {
    e.preventDefault();
    if (!rosterFile) return;
    setImportingRoster(true);
    setError(null);
    try {
      const { imported, skipped } = await examinerApi.importCourseRoster(courseId, rosterFile);
      setRosterFile(null);
      const { roster } = await examinerApi.getCourseRoster(courseId);
      setRoster(roster);
      flash(`Roster imported: ${imported} added/updated${skipped ? `, ${skipped} skipped` : ""}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setImportingRoster(false);
    }
  }

  function signOut() {
    clearSession();
    navigate("/examiner/login");
  }

  if (!examiner) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{examiner.institutionName}</span>
          <span className="dash-exam-name mono">Courses</span>
        </div>
        <ExaminerNav />
        <div className="dash-header-right">
          <span>{examiner.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}

      <div className="builder-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Your courses</span>
            <div className="exam-list">
              {courses.map((c) => (
                <button
                  key={c.id}
                  className={`exam-list-item ${c.id === courseId ? "active" : ""}`}
                  onClick={() => setCourseId(c.id)}
                >
                  <span>{c.code}</span>
                  <span className={`chip-plain ${c.role === "coordinator" ? "" : "draft"}`}>
                    {c.role === "coordinator" ? "coordinator" : c.role === "co_lecturer" ? "co-lecturer" : "invigilator"}
                  </span>
                </button>
              ))}
              {courses.length === 0 && <p className="dash-sub">No courses yet.</p>}
            </div>
            <button className="btn" style={{ marginTop: 10, width: "100%", justifyContent: "center" }} onClick={() => setShowNewCourse((v) => !v)}>
              {showNewCourse ? "Cancel" : "+ New course"}
            </button>
            {showNewCourse && (
              <form onSubmit={createCourse} className="new-exam-form">
                <input placeholder="Code (e.g. PHY204)" required value={newCourse.code} onChange={(e) => setNewCourse({ ...newCourse, code: e.target.value })} />
                <input placeholder="Title (e.g. Physics 204)" required value={newCourse.title} onChange={(e) => setNewCourse({ ...newCourse, title: e.target.value })} />
                <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Create — you'll be coordinator</button>
              </form>
            )}
          </div>
        </aside>

        <main className="builder-main">
          {!activeCourse ? (
            <p className="dash-sub">No courses yet — create one to get started.</p>
          ) : (
            <>
              <div className="card builder-card builder-exam-head">
                <div>
                  <span className="eyebrow">{activeCourse.code}</span>
                  <h2 style={{ margin: "2px 0 0" }}>{activeCourse.title}</h2>
                  <span className="dash-sub" style={{ marginBottom: 0 }}>
                    Coordinated by {activeCourse.coordinator_name}
                    {activeCourse.role === "co_lecturer" && " · you're a co-lecturer here"}
                    {activeCourse.role === "invigilator" && " · you're a co-invigilator here"}
                  </span>
                </div>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Co-teaching &amp; co-invigilators</span>
                <p className="dash-sub">
                  {isCoordinator
                    ? "A co-lecturer can create and fully manage their own lectures, notes, quizzes and exams on this course (and see everyone else's). A plain invigilator can only monitor exams and use the chat."
                    : "Only the coordinator can add, remove, or change the role of members on this course."}
                </p>
                <div className="question-list">
                  {invigilators.length === 0 && <p className="dash-sub">No co-lecturers or co-invigilators yet.</p>}
                  {invigilators.map((inv) => (
                    <div key={inv.examiner_id} className="question-row">
                      <div>
                        <p style={{ marginTop: 0 }}>
                          {inv.full_name}{" "}
                          <span className={`chip-plain ${inv.role === "co_lecturer" ? "" : "draft"}`} style={{ marginLeft: 4 }}>
                            {inv.role === "co_lecturer" ? "co-lecturer" : "invigilator"}
                          </span>
                        </p>
                        <span className="dash-sub" style={{ marginBottom: 0 }}>{inv.email}</span>
                      </div>
                      {isCoordinator && (
                        <div className="row" style={{ gap: 8 }}>
                          <select
                            value={inv.role}
                            onChange={(e) => changeInvigilatorRole(inv.examiner_id, e.target.value)}
                            style={{ width: "auto" }}
                          >
                            <option value="invigilator">Invigilator</option>
                            <option value="co_lecturer">Co-lecturer</option>
                          </select>
                          <button className="btn danger" onClick={() => removeInvigilator(inv.examiner_id, inv.full_name)}>Remove</button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
                {isCoordinator && (
                  <form onSubmit={inviteInvigilator} className="row" style={{ marginTop: 12 }}>
                    <input
                      type="email"
                      placeholder="Existing examiner's email"
                      value={inviteEmail}
                      onChange={(e) => setInviteEmail(e.target.value)}
                      style={{ flex: 1 }}
                    />
                    <select value={inviteRole} onChange={(e) => setInviteRole(e.target.value)} style={{ width: "auto" }}>
                      <option value="invigilator">Invigilator</option>
                      <option value="co_lecturer">Co-lecturer</option>
                    </select>
                    <button className="btn primary" type="submit" disabled={inviting}>
                      {inviting ? "Adding…" : "Add"}
                    </button>
                  </form>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Modules (topics)</span>
                <p className="dash-sub">Optional grouping for exams within this course — e.g. "Thermodynamics", "Kinetics".</p>
                <div className="question-list">
                  {modules.length === 0 && <p className="dash-sub">No modules yet.</p>}
                  {modules.map((m) => (
                    <div key={m.id} className="question-row">
                      <p style={{ margin: 0 }}>{m.title}</p>
                      {canManageModule(m) && (
                        <button className="btn danger" onClick={() => removeModule(m)}>Delete</button>
                      )}
                    </div>
                  ))}
                </div>
                {canCreateContent && (
                  <form onSubmit={addModule} className="row" style={{ marginTop: 12 }}>
                    <input placeholder="Module title" value={newModuleTitle} onChange={(e) => setNewModuleTitle(e.target.value)} style={{ flex: 1 }} />
                    <button className="btn primary" type="submit">Add module</button>
                  </form>
                )}
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Continuous Assessment weighting</span>
                <p className="dash-sub">
                  All of this course's CA exams pool together and count for this percent of the
                  combined grade — the course's one main exam gets the rest. See the Grading tab
                  for the combined table.
                </p>
                {isCoordinator ? (
                  <form onSubmit={saveCaWeight} className="row" style={{ marginTop: 4 }}>
                    <input
                      type="number"
                      min="0"
                      max="100"
                      step="any"
                      value={caWeightInput}
                      onChange={(e) => setCaWeightInput(e.target.value)}
                      style={{ width: 100 }}
                    />
                    <span className="dash-sub" style={{ marginBottom: 0 }}>
                      % CA · {100 - (Number(caWeightInput) || 0)}% main exam
                    </span>
                    <button className="btn primary" type="submit" disabled={savingWeight}>
                      {savingWeight ? "Saving…" : "Save"}
                    </button>
                  </form>
                ) : (
                  <p className="dash-sub">CA weight: {activeCourse.ca_weight_percent}%. Only the coordinator can change this.</p>
                )}
              </div>

              {canCreateContent && (
              <div className="card builder-card">
                <span className="eyebrow">Course roster</span>
                <p className="dash-sub">
                  One roster per course — every CA and the main exam under {activeCourse.code} share
                  this same list automatically.
                  {isCoordinator
                    ? " Upload a CSV or Excel (.xlsx) file with columns matric_number, full_name, email, extra_minutes."
                    : " Read-only here — only the coordinator can upload or change it."}
                </p>
                {isCoordinator && (
                  <form onSubmit={importRoster} className="row" style={{ marginTop: 4, marginBottom: 12 }}>
                    <input
                      type="file"
                      accept=".csv,.xlsx,.xls"
                      onChange={(e) => setRosterFile(e.target.files[0])}
                      style={{ flex: 1 }}
                    />
                    <button className="btn primary" type="submit" disabled={importingRoster || !rosterFile}>
                      {importingRoster ? "Importing…" : "Upload roster"}
                    </button>
                  </form>
                )}
                <div className="question-list">
                  {roster.length === 0 && <p className="dash-sub">No students on the roster yet.</p>}
                  {roster.map((r) => (
                    <div key={r.id} className="question-row">
                      <div>
                        <p style={{ margin: 0 }}>{r.full_name}</p>
                        <span className="dash-sub" style={{ marginBottom: 0 }}>
                          {r.matric_number}{r.email ? ` · ${r.email}` : ""}
                          {r.extra_minutes ? ` · +${r.extra_minutes} min accommodation` : ""}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
