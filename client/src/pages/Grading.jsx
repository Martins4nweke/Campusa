import { useEffect, useState, useCallback, useMemo } from "react";
import { rememberExam, lastExam } from "../components/SectionTabs.jsx"; // Exams tabs keep the chosen exam (2026-11-23)
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import ResultsPanel from "../components/ResultsPanel.jsx";
import ScriptViewer from "../components/ScriptViewer.jsx";
import GradedExamTools from "../components/GradedExamTools.jsx";
import "./StaffDashboard.css";
import RubricView from "../components/RubricView.jsx";
import "./ExamBuilder.css";
import OfficeTabs, { useOfficeTab } from "../components/OfficeTabs.jsx";

export default function Grading() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [exams, setExams] = useState([]);
  const [examId, setExamId] = useState(null);
  useEffect(() => {
    rememberExam(examId); // keep the same exam on the Build and Monitor tabs
  }, [examId]);
  const [examCourseFilter, setExamCourseFilter] = useState("all");
  const [summary, setSummary] = useState([]);
  const [setupWarning, setSetupWarning] = useState(null); // an "answer any" exam that is not set up (2026-11-07)
  const [essays, setEssays] = useState([]);
  const [mcqAnswers, setMcqAnswers] = useState([]);
  const [ungradedOnly, setUngradedOnly] = useState(false);
  const [expandedStudents, setExpandedStudents] = useState(() => new Set());
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [runErrors, setRunErrors] = useState([]);
  const [overrideDrafts, setOverrideDrafts] = useState({}); // answerId -> {score, note}
  const [viewerId, setViewerId] = useState(null); // answer open in the handwritten-script viewer
  const [delConfirm, setDelConfirm] = useState("");
  const [picked, setPicked] = useState(() => new Set()); // matric numbers ticked for a per-student MCQ / AI run
  const [zipMsg, setZipMsg] = useState(null); // { kind: "info" | "ok" | "warn" | "error", text } shown inside the Student scripts menu
  const [zipBusy, setZipBusy] = useState(false);

  // Combined course grades — CA + main exam pooled together (see
  // DECISIONS.md "Continuous assessment"). Independent of the
  // single-exam grading flow above.
  const [courses, setCourses] = useState([]);
  const [gradesCourseId, setGradesCourseId] = useState(null);
  const [courseGrades, setCourseGrades] = useState(null);

  // Tabs (2026-10-21): one job at a time. Essays, MCQs and Scores are for the exam chosen at the top;
  // Course results (raw scores, combined CA + exam grades) is for a course and works without any exam.
  const [tab, setTab] = useOfficeTab("grading", ["essays", "mcqs", "scores", "course"], "essays");

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    // Grading changes a student's score — coordinator, or (per
    // co-teaching, see DECISIONS.md) the exam's own creator; same
    // can_edit check as ExamBuilder. A plain invigilator's or another
    // lecturer's exam is filtered out here exactly like there.
    staffApi
      .listExams()
      .then(({ exams: all }) => {
        const editable = all.filter((e) => e.can_edit);
        setExams(editable);
        const wanted = new URLSearchParams(window.location.search).get("exam") || lastExam(); // ?exam= from the Exams tabs (2026-11-23)
        const pick = editable.find((e) => e.id === wanted) || editable[0];
        if (pick) setExamId(pick.id);
      })
      .catch((err) => setError(err.message));
    staffApi
      .listCourses()
      .then(({ courses: all }) => {
        const coordinated = all.filter((c) => c.role === "coordinator");
        setCourses(coordinated);
        if (coordinated[0]) setGradesCourseId(coordinated[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!gradesCourseId) return;
    staffApi.getCourseGrades(gradesCourseId).then(setCourseGrades).catch((err) => setError(err.message));
  }, [gradesCourseId]);

  async function exportCourseGradesCsv() {
    const course = courses.find((c) => c.id === gradesCourseId);
    try {
      await staffApi.downloadCourseGradesCsv(gradesCourseId, `${course?.code || "course"}-combined-grades.csv`);
    } catch (err) {
      setError(err.message);
    }
  }

  // Returns a promise so callers (the script viewer) can wait for fresh data.
  const refresh = useCallback(() => {
    if (!examId) return Promise.resolve();
    return Promise.all([
      staffApi.getGrades(examId).then(({ summary, setupWarning }) => { setSummary(summary); setSetupWarning(setupWarning || null); }).catch((err) => setError(err.message)),
      staffApi.getEssayGrades(examId).then(({ answers }) => setEssays(answers)).catch((err) => setError(err.message)),
      staffApi.getMcqGrades(examId).then(({ answers }) => setMcqAnswers(answers)).catch((err) => setError(err.message)),
    ]);
  }, [examId]);

  useEffect(() => {
    refresh();
  }, [refresh]);

  const activeExam = exams.find((e) => e.id === examId);

  // Course filter (see DECISIONS.md "Stage 3") — the exam dropdown mixes
  // every course's exams into one flat list once a lecturer has more than
  // a couple; group by course_id and let them narrow it down first.
  const courseOptions = useMemo(() => {
    const seen = new Map();
    for (const ex of exams) {
      if (!seen.has(ex.course_id)) seen.set(ex.course_id, { id: ex.course_id, code: ex.course_code, title: ex.course_title, tag: [ex.course_term, ex.course_session_name].filter(Boolean).join(" · ") });
    }
    return [...seen.values()];
  }, [exams]);

  const filteredExams = useMemo(() => {
    if (examCourseFilter === "all") return exams;
    return exams.filter((ex) => ex.course_id === examCourseFilter);
  }, [exams, examCourseFilter]);

  useEffect(() => {
    if (filteredExams.length === 0) return;
    if (!filteredExams.some((ex) => ex.id === examId)) setExamId(filteredExams[0].id);
  }, [filteredExams]); // eslint-disable-line react-hooks/exhaustive-deps

  // Collapse-by-student + "ungraded only" (see DECISIONS.md "Stage 3") —
  // groups a flat answer list into one row per student, sorted by name,
  // optionally dropping already-scored answers first.
  function groupByStudent(answers) {
    const filtered = ungradedOnly ? answers.filter((a) => a.score === null) : answers;
    const byMatric = new Map();
    for (const a of filtered) {
      if (!byMatric.has(a.matric_number)) {
        byMatric.set(a.matric_number, { matric_number: a.matric_number, full_name: a.full_name, answers: [] });
      }
      byMatric.get(a.matric_number).answers.push(a);
    }
    return [...byMatric.values()].sort((a, b) => String(a.full_name).localeCompare(String(b.full_name)));
  }

  function toggleStudent(matric) {
    setExpandedStudents((prev) => {
      const next = new Set(prev);
      if (next.has(matric)) next.delete(matric);
      else next.add(matric);
      return next;
    });
  }

  const essayGroups = useMemo(() => groupByStudent(essays), [essays, ungradedOnly]);
  const mcqGroups = useMemo(() => groupByStudent(mcqAnswers), [mcqAnswers, ungradedOnly]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  }

  async function runMcq() {
    setBusy(true);
    setError(null);
    try {
      const { graded } = await staffApi.gradeMcq(examId);
      flash(`Auto-scored ${graded} MCQ answer(s).`);
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function runEssays() {
    setBusy(true);
    setError(null);
    setRunErrors([]);
    try {
      const { graded, errors } = await staffApi.gradeEssays(examId);
      flash(`The AI generator suggested scores for ${graded} essay answer(s).`);
      setRunErrors(errors || []);
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // ---- Per-student / selected-student runs ----
  function togglePicked(matric) {
    setPicked((prev) => {
      const next = new Set(prev);
      if (next.has(matric)) next.delete(matric);
      else next.add(matric);
      return next;
    });
  }
  function pickAllShown() {
    setPicked(new Set([...essayGroups, ...mcqGroups].map((g) => g.matric_number)));
  }
  const sessionIdsFor = (answers, matrics) => [...new Set(answers.filter((a) => matrics.has(a.matric_number)).map((a) => a.session_id))];

  async function runEssaysScoped(scope, who) {
    setBusy(true);
    setError(null);
    setRunErrors([]);
    try {
      const { graded, errors } = await staffApi.gradeEssays(examId, scope);
      flash(
        graded
          ? `The AI suggested scores for ${graded} essay answer(s)${who ? ` (${who})` : ""}.`
          : `The AI had nothing to grade${who ? ` for ${who}` : ""}. Answers that already have a final score are skipped.`
      );
      setRunErrors(errors || []);
      await refresh();
      return { graded, errors: errors || [] };
    } catch (err) {
      setError(err.message);
      throw err;
    } finally {
      setBusy(false);
    }
  }
  function gradeStudentEssays(group) {
    return runEssaysScoped({ sessionIds: [group.answers[0].session_id] }, group.full_name).catch(() => {});
  }
  function gradeSelectedEssays() {
    const ids = sessionIdsFor(essays, picked);
    if (!ids.length) return setError("None of the selected students have submitted essay answers.");
    return runEssaysScoped({ sessionIds: ids }, `${ids.length} selected student(s)`).catch(() => {});
  }
  function gradeAnswerEssay(a) {
    return runEssaysScoped({ answerIds: [a.id] }, a.full_name);
  }

  async function markMcqScoped(scope, who) {
    setBusy(true);
    setError(null);
    try {
      const { graded } = await staffApi.gradeMcq(examId, scope);
      flash(`Marked ${graded} MCQ answer(s)${who ? ` for ${who}` : ""} against the answer key.`);
      await refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  function markMcqFor(group) {
    return markMcqScoped({ sessionIds: [group.answers[0].session_id] }, group.full_name);
  }
  function markSelectedMcq() {
    const ids = sessionIdsFor(mcqAnswers, picked);
    if (!ids.length) return setError("None of the selected students have submitted MCQ answers.");
    return markMcqScoped({ sessionIds: ids }, `${ids.length} selected student(s)`);
  }

  async function acceptAi(answerId) {
    try {
      await staffApi.acceptAiGrade(answerId);
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function submitOverride(answerId) {
    const draft = overrideDrafts[answerId];
    if (!draft || draft.score === "" || draft.score === undefined) return;
    try {
      await staffApi.overrideGrade(answerId, Number(draft.score), draft.note);
      setOverrideDrafts((prev) => ({ ...prev, [answerId]: undefined }));
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function finalize() {
    if (!confirm("Finalize grades for this exam? This starts the appeal window and retention countdown, and can't be undone here.")) return;
    setBusy(true);
    setError(null);
    try {
      await staffApi.finalizeGrades(examId);
      flash("Grades finalized — appeal window and retention countdown started.");
      const { exams: all } = await staffApi.listExams();
      setExams(all.filter((e) => e.can_edit));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function exportCsv() {
    try {
      await staffApi.downloadGradesCsv(examId, `${activeExam?.code || "exam"}-grades.csv`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function reloadExams() {
    const { exams: all } = await staffApi.listExams();
    setExams(all.filter((e) => e.can_edit));
  }
  async function downloadAllScripts() {
    setZipBusy(true);
    setZipMsg({ kind: "info", text: "Building the PDFs and the zip. With many handwritten pages this can take a minute. Keep this page open." });
    try {
      const { failed } = await staffApi.downloadScripts(examId, `${activeExam?.code || "exam"}-scripts.zip`);
      setZipMsg(
        failed
          ? { kind: "warn", text: `The zip was saved, but ${failed} script(s) could not be built. They are listed as FAILED files inside it. Download those students one at a time with the PDF button in the table below. Deleting stays locked until a full zip succeeds.` }
          : { kind: "ok", text: "The zip was saved to your Downloads folder." }
      );
      await reloadExams();
    } catch (err) {
      setZipMsg({ kind: "error", text: err.message || "The download failed." });
    } finally {
      setZipBusy(false);
    }
  }
  async function deleteScripts() {
    setBusy(true);
    setError(null);
    try {
      const r = await staffApi.deleteScripts(examId, delConfirm);
      setDelConfirm("");
      flash(`Answer content deleted (${r.photosRemoved} photo${r.photosRemoved === 1 ? "" : "s"} removed). Scores are kept.`);
      await reloadExams();
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function changePurgeDays(v) {
    try {
      await staffApi.updateExam(examId, { scriptsPurgeDays: v === "" ? null : Number(v) });
      await reloadExams();
    } catch (err) {
      setError(err.message);
    }
  }
  async function downloadOneScript(a) {
    try {
      await staffApi.downloadScript(examId, a.session_id, `${activeExam?.code || "exam"}-${a.matric_number || "student"}.pdf`);
    } catch (err) {
      setError(err.message);
    }
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  if (!staff) return null;

  const totalUngraded = summary.reduce((sum, r) => sum + Number(r.ungraded_count || 0), 0);
  const ungradedEssays = essays.filter((a) => a.score === null).length;
  const ungradedMcqs = mcqAnswers.filter((a) => a.score === null).length;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          {courseOptions.length > 1 && (
            <select value={examCourseFilter} onChange={(e) => setExamCourseFilter(e.target.value)}>
              <option value="all">All courses</option>
              {courseOptions.map((c) => (
                <option key={c.id} value={c.id}>{c.code}{c.tag && courseOptions.filter((o) => o.code === c.code).length > 1 ? ` (${c.tag})` : ""}</option>
              ))}
            </select>
          )}
          {filteredExams.length > 1 ? (
            <select value={examId || ""} onChange={(e) => setExamId(e.target.value)}>
              {filteredExams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.code} — {ex.title}{ex.co_grading_badge ? ` · ${ex.co_grading_badge}` : ""}
                </option>
              ))}
            </select>
          ) : (
            <span className="dash-exam-name mono">
              {activeExam ? `${activeExam.code} — ${activeExam.title}` : "No exams yet"}
              {activeExam?.co_grading_badge && (
                <span className="chip-plain mono" style={{ marginLeft: 8 }} title="Co-graded by">{activeExam.co_grading_badge}</span>
              )}
            </span>
          )}
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}

      <div style={{ padding: "0 22px" }}>
        <OfficeTabs
          value={tab}
          onChange={setTab}
          tabs={[
            { key: "essays", label: "Essays", count: ungradedEssays },
            { key: "mcqs", label: "MCQs", count: ungradedMcqs },
            { key: "scores", label: activeExam?.grades_finalized_at ? "Scores (finalized)" : "Scores & finalize" },
            ...(courses.length ? [{ key: "course", label: "Course results" }] : []),
          ]}
        />
        {tab !== "course" && activeExam && (
          <p className="dash-sub" style={{ margin: "-6px 0 0" }}>
            Exam: <strong>{activeExam.code} — {activeExam.title}</strong> (change it at the top of the page)
            {tab === "essays" && ungradedEssays > 0 ? ` · ${ungradedEssays} essay answer${ungradedEssays === 1 ? "" : "s"} to mark` : ""}
            {tab === "mcqs" && ungradedMcqs > 0 ? ` · ${ungradedMcqs} MCQ answer${ungradedMcqs === 1 ? "" : "s"} to mark` : ""}
            {tab === "scores" && totalUngraded > 0 && !activeExam.grades_finalized_at ? ` · ${totalUngraded} answer${totalUngraded === 1 ? "" : "s"} still to mark before finalizing` : ""}
          </p>
        )}
      </div>

      {tab !== "course" && (!activeExam ? (
        <p className="dash-sub" style={{ padding: 22 }}>No exams yet.</p>
      ) : (
        <div className="builder-body" style={{ gridTemplateColumns: "1fr" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {tab === "essays" && (
            <div className="card builder-card builder-exam-head">
              <div>
                <span className="eyebrow">All students: essays (AI-assisted)</span>
                <p className="dash-sub" style={{ marginBottom: 0 }}>
                  The AI generator suggests a score + confidence + feedback for each essay answer — typed, or handwritten (it reads the photos of the answer script) against its rubric. Nothing counts until you accept or override it. To run it for only some students, tick them in the list below and use the bar above it, or use the button inside a student&apos;s row.
                </p>
              </div>
              <button className="btn primary" disabled={busy} onClick={runEssays}>Run AI on all ungraded essays</button>
            </div>
            )}
            {tab === "mcqs" && (
            <div className="card builder-card builder-exam-head">
              <div>
                <span className="eyebrow">All students: MCQs</span>
                <p className="dash-sub" style={{ marginBottom: 0 }}>
                  Marks every student&apos;s MCQs against the answer key (no AI involved). To mark only some students, tick them in the list below and use the bar above it. Re-marking replaces any manual MCQ correction for the students it covers.
                </p>
              </div>
              <button className="btn primary" disabled={busy} onClick={runMcq}>Mark all MCQs (answer key)</button>
            </div>
            )}
            {(tab === "essays" || tab === "mcqs") && (
            <div className="card builder-card" style={{ position: "sticky", top: 0, zIndex: 20, boxShadow: "0 6px 18px rgba(0,0,0,.08)" }}>
              <div className="builder-exam-head" style={{ marginBottom: 4 }}>
                <span className="eyebrow">Grading queue</span>
                <label className="row" style={{ fontSize: 13, gap: 6 }}>
                  <input type="checkbox" checked={ungradedOnly} onChange={(e) => setUngradedOnly(e.target.checked)} />
                  Show ungraded only
                </label>
              </div>
              <p className="dash-sub" style={{ marginTop: 0 }}>
                1. Tick students below. Click a name to expand their answers. 2. Run an action on the ticked students here.
              </p>
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                <button type="button" className="btn tiny" onClick={pickAllShown}>Select all shown</button>
                <button type="button" className="btn tiny" onClick={() => setPicked(new Set())} disabled={picked.size === 0}>Clear ({picked.size})</button>
                <span style={{ flex: 1, minWidth: 12 }} />
                {tab === "essays" && (
                  <button type="button" className="btn primary" disabled={busy || picked.size === 0} onClick={gradeSelectedEssays}>
                    {busy ? "AI is reading…" : `Grade selected with AI (${picked.size})`}
                  </button>
                )}
                {tab === "mcqs" && (
                  <button type="button" className="btn primary" disabled={busy || picked.size === 0} onClick={markSelectedMcq}>
                    Mark selected MCQs ({picked.size})
                  </button>
                )}
              </div>
            </div>
            )}

          {(tab === "essays" || tab === "mcqs") && runErrors.length > 0 && (
            <div className="card builder-card">
              <span className="eyebrow">Grading run notes</span>
              <ul style={{ marginTop: 8, paddingLeft: 18, fontSize: 12.5 }}>
                {runErrors.map((e, i) => (
                  <li key={i} className="dash-sub">{e.error}</li>
                ))}
              </ul>
            </div>
          )}

          {tab === "mcqs" && (
          <div className="card builder-card">
            <span className="eyebrow">MCQ answers (manual override)</span>
            <div className="question-list" style={{ marginTop: 10 }}>
              {mcqAnswers.length === 0 && <p className="dash-sub">No MCQ answers submitted yet.</p>}
              {mcqGroups.length === 0 && mcqAnswers.length > 0 && <p className="dash-sub">Nothing ungraded — nice work.</p>}
              {mcqGroups.map((group) => {
                const expanded = expandedStudents.has(group.matric_number);
                const groupUngraded = group.answers.filter((a) => a.score === null).length;
                return (
                  <div key={group.matric_number} className="question-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    <div className="row" style={{ alignItems: "center", gap: 8, width: "100%" }}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${group.full_name}`}
                        checked={picked.has(group.matric_number)}
                        onChange={() => togglePicked(group.matric_number)}
                      />
                      <button
                        type="button"
                        className="row"
                        style={{ justifyContent: "space-between", background: "none", border: "none", cursor: "pointer", padding: 0, flex: 1 }}
                        onClick={() => toggleStudent(group.matric_number)}
                      >
                        <strong>{expanded ? "▾" : "▸"} {group.full_name}</strong>
                        <span className="row" style={{ gap: 8 }}>
                          {groupUngraded > 0 && <span className="chip warn">{groupUngraded} ungraded</span>}
                          <span className="mono dash-sub">{group.matric_number}</span>
                        </span>
                      </button>
                    </div>
                    {expanded && (
                      <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 10 }}>
                        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                          <button
                            type="button"
                            className="btn tiny"
                            disabled={busy}
                            onClick={() => markMcqFor(group)}
                            title="Marks this student's MCQs from the answer key. It replaces any manual MCQ correction you made for them."
                          >
                            Mark this student&apos;s MCQs (answer key)
                          </button>
                        </div>
                        {group.answers.map((a) => {
                          const draft = overrideDrafts[a.id];
                          return (
                            <div key={a.id} style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                              <p style={{ fontWeight: 600 }}>
                                {a.prompt} <span className="chip-plain">{a.points} pt</span>
                                {a.author_initials && <span className="chip-plain" title="Question added by">{a.author_initials}</span>}
                              </p>
                              <p className="dash-sub">
                                Selected: {a.selected_label ?? "— no answer —"}
                                {a.selected_label && (a.selected_is_correct ? " (correct)" : " (incorrect)")}
                              </p>
                              {a.score !== null ? (
                                <p className="chip ok" style={{ alignSelf: "flex-start" }}>Final score: {a.score}/{a.points}</p>
                              ) : (
                                <div className="row" style={{ marginTop: 6 }}>
                                  <input
                                    type="number" min="0" max={a.points} step="0.5" placeholder="Score"
                                    style={{ width: 80 }}
                                    value={draft?.score ?? ""}
                                    onChange={(e) => setOverrideDrafts((prev) => ({ ...prev, [a.id]: { ...prev[a.id], score: e.target.value } }))}
                                  />
                                  <input
                                    placeholder="Note (optional)"
                                    value={draft?.note ?? ""}
                                    onChange={(e) => setOverrideDrafts((prev) => ({ ...prev, [a.id]: { ...prev[a.id], note: e.target.value } }))}
                                  />
                                  <button className="btn" onClick={() => submitOverride(a.id)}>Save score</button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          )}

          {tab === "essays" && (
          <div className="card builder-card">
            <span className="eyebrow">Essay answers</span>
            <div className="question-list" style={{ marginTop: 10 }}>
              {essays.length === 0 && <p className="dash-sub">No essay answers submitted yet.</p>}
              {essayGroups.length === 0 && essays.length > 0 && <p className="dash-sub">Nothing ungraded — nice work.</p>}
              {essayGroups.map((group) => {
                const expanded = expandedStudents.has(group.matric_number);
                const groupUngraded = group.answers.filter((a) => a.score === null).length;
                return (
                  <div key={group.matric_number} className="question-row" style={{ flexDirection: "column", alignItems: "stretch" }}>
                    <div className="row" style={{ alignItems: "center", gap: 8, width: "100%" }}>
                      <input
                        type="checkbox"
                        aria-label={`Select ${group.full_name}`}
                        checked={picked.has(group.matric_number)}
                        onChange={() => togglePicked(group.matric_number)}
                      />
                      <button
                        type="button"
                        className="row"
                        style={{ justifyContent: "space-between", background: "none", border: "none", cursor: "pointer", padding: 0, flex: 1 }}
                        onClick={() => toggleStudent(group.matric_number)}
                      >
                        <strong>{expanded ? "▾" : "▸"} {group.full_name}</strong>
                        <span className="row" style={{ gap: 8 }}>
                          {groupUngraded > 0 && <span className="chip warn">{groupUngraded} ungraded</span>}
                          <span className="mono dash-sub">{group.matric_number}</span>
                        </span>
                      </button>
                    </div>
                    {expanded && (
                      <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 12 }}>
                        <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                          <button type="button" className="btn tiny primary" disabled={busy} onClick={() => gradeStudentEssays(group)}>
                            {busy ? "AI is reading…" : "Grade this student with AI"}
                          </button>
                        </div>
                        {group.answers.map((a) => {
                          const draft = overrideDrafts[a.id];
                          const isPhotoOnly = !a.typed_text && Number(a.page_count) > 0;
                          return (
                            <div key={a.id} style={{ borderTop: "1px solid var(--border)", paddingTop: 8 }}>
                              <p style={{ fontWeight: 600 }}>
                                {a.prompt} <span className="chip-plain">{a.points} pt</span>
                                {a.author_initials && <span className="chip-plain" title="Question added by">{a.author_initials}</span>}
                              </p>
                              {a.rubric && <RubricView text={a.rubric} />}

                              {isPhotoOnly ? (
                                <p className="dash-sub">Handwritten answer ({a.page_count} page{a.page_count === "1" ? "" : "s"}) — click "Open script" below to read the pages large, download the PDF and type your own score. Or use "Grade this student with AI" to get a suggested score you can accept.</p>
                              ) : (
                                <p style={{ background: "var(--surface)", padding: 10, borderRadius: 8, fontSize: 13.5 }}>{a.typed_text}</p>
                              )}
                              {(a.pages || []).length > 0 && (
                                <div style={{ display: "flex", gap: 8, flexWrap: "wrap", margin: "6px 0" }}>
                                  {a.pages.map((pg) => (
                                    <a key={pg.id} href={pg.url || undefined} onClick={(e) => { e.preventDefault(); setViewerId(a.id); }} title={`Page ${pg.page_number} — open large and mark`}>
                                      {pg.url ? (
                                        <img src={pg.url} alt={`Page ${pg.page_number}`} style={{ height: 120, borderRadius: 6, border: "1px solid var(--border)" }} />
                                      ) : (
                                        <span className="chip-plain">Page {pg.page_number} (unavailable)</span>
                                      )}
                                    </a>
                                  ))}
                                  <button type="button" className="btn tiny primary" onClick={() => setViewerId(a.id)}>Open script</button>
                                </div>
                              )}

                              {a.ai_score !== null && a.score === null && (
                                <div className="notice-box" style={{ margin: "8px 0" }}>
                                  <strong>AI suggests {a.ai_score}/{a.points}</strong> (confidence {Math.round(a.ai_confidence * 100)}%)
                                  <p style={{ marginTop: 4 }}>{a.ai_feedback}</p>
                                  <button className="btn primary" style={{ marginTop: 8 }} onClick={() => acceptAi(a.id)}>Accept {a.ai_score}/{a.points}</button>
                                </div>
                              )}

                              {a.score !== null ? (
                                <p className="chip ok" style={{ alignSelf: "flex-start", marginTop: 4 }}>Final score: {a.score}/{a.points}</p>
                              ) : (
                                <div className="row" style={{ marginTop: 8 }}>
                                  <input
                                    type="number" min="0" max={a.points} step="0.5" placeholder="Score"
                                    style={{ width: 80 }}
                                    value={draft?.score ?? ""}
                                    onChange={(e) => setOverrideDrafts((prev) => ({ ...prev, [a.id]: { ...prev[a.id], score: e.target.value } }))}
                                  />
                                  <input
                                    placeholder="Note (optional)"
                                    value={draft?.note ?? ""}
                                    onChange={(e) => setOverrideDrafts((prev) => ({ ...prev, [a.id]: { ...prev[a.id], note: e.target.value } }))}
                                  />
                                  <button className="btn" onClick={() => submitOverride(a.id)}>Save score</button>
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
          )}
          </div>

          {viewerId && (
            <ScriptViewer
              answers={essays.filter((x) => (x.pages || []).length > 0)}
              startId={viewerId}
              examId={examId}
              examCode={activeExam?.code}
              onClose={() => setViewerId(null)}
              onSaved={refresh}
              onAiGrade={gradeAnswerEssay}
              aiBusy={busy}
            />
          )}

          {tab === "scores" && (
          <div className="card builder-card">
            <div className="builder-exam-head" style={{ marginBottom: 10 }}>
              <span className="eyebrow">Grades summary</span>
              <div className="row">
                <button className="btn" onClick={exportCsv}>Export CSV</button>
                <details style={{ position: "relative" }}>
                  <summary className="btn" style={{ listStyle: "none", cursor: "pointer" }}>Student scripts ▾</summary>
                  <div className="card" style={{ position: "absolute", right: 0, zIndex: 20, width: 320, padding: 12, display: "flex", flexDirection: "column", gap: 8, boxShadow: "0 8px 24px rgba(0,0,0,.15)" }}>
                    {activeExam.scripts_deleted_at ? (
                      <p className="dash-sub" style={{ margin: 0 }}>Answer content was deleted on {new Date(activeExam.scripts_deleted_at).toDateString()}. Scores are kept.</p>
                    ) : (
                      <>
                        <button className="btn" onClick={downloadAllScripts} disabled={zipBusy || !summary.some((r) => Number(r.answered_count) > 0)}>
                          {zipBusy ? "Preparing the zip…" : "Download all scripts (zip of PDFs)"}
                        </button>
                        {zipMsg && (
                          <p className={zipMsg.kind === "error" ? "error-box" : zipMsg.kind === "warn" ? "notice-box" : "dash-sub"} style={{ margin: 0 }}>{zipMsg.text}</p>
                        )}
                        <p className="dash-sub" style={{ margin: 0 }}>
                          Each PDF: MCQ choices, typed essays, scores and handwritten pages. The PDFs are built when you click the button.{" "}
                          {activeExam.scripts_downloaded_at ? `Zip last downloaded ${new Date(activeExam.scripts_downloaded_at).toLocaleString()}.` : "You haven't downloaded the zip yet."}
                        </p>
                        <hr style={{ width: "100%", border: 0, borderTop: "1px solid var(--border)" }} />
                        <label style={{ fontSize: 12.5 }}>
                          Delete automatically{" "}
                          <select className="input" style={{ width: "auto" }} value={activeExam.scripts_purge_days ?? ""} onChange={(e) => changePurgeDays(e.target.value)}>
                            <option value="">Never</option>
                            <option value="0">At the end of the appeal window</option>
                            <option value="30">30 days after it</option>
                            <option value="90">90 days after it</option>
                            <option value="365">1 year after it</option>
                          </select>
                        </label>
                        <p className="dash-sub" style={{ margin: 0 }}>Automatic deletion only happens after grades are finalized and the zip has been downloaded.</p>
                        {activeExam.grades_finalized_at && activeExam.scripts_downloaded_at ? (
                          <div style={{ display: "flex", gap: 6 }}>
                            <input className="input" placeholder={`Type ${activeExam.code} to delete now`} value={delConfirm} onChange={(e) => setDelConfirm(e.target.value)} />
                            <button className="btn" disabled={busy || delConfirm.trim().toUpperCase() !== String(activeExam.code).toUpperCase()} onClick={deleteScripts}>Delete</button>
                          </div>
                        ) : (
                          <p className="dash-sub" style={{ margin: 0 }}>Delete now unlocks after you finalize grades and download the zip.</p>
                        )}
                      </>
                    )}
                  </div>
                </details>
                <button className="btn primary" disabled={busy || totalUngraded > 0 || !!activeExam.grades_finalized_at} onClick={finalize}>
                  {activeExam.grades_finalized_at ? "Grades finalized" : "Finalize grades"}
                </button>
              </div>
            </div>
            {totalUngraded > 0 && !activeExam.grades_finalized_at && (
              <p className="dash-sub">{totalUngraded} submitted answer(s) still need a score before finalizing.</p>
            )}
            <GradedExamTools
              examId={examId}
              finalized={!!activeExam.grades_finalized_at}
              onChanged={async () => {
                const { exams: all } = await staffApi.listExams();
                setExams(all.filter((e) => e.can_edit));
                refresh();
              }}
            />
            {setupWarning && <p className="error-box" role="alert" style={{ marginTop: 8 }}>&#9888; {setupWarning}</p>}
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginTop: 8 }}>
              <thead>
                <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                  <th style={{ padding: "6px 8px" }}>Student</th>
                  <th style={{ padding: "6px 8px" }}>Matric</th>
                  <th style={{ padding: "6px 8px" }}>Score (out of 100)</th>
                  <th style={{ padding: "6px 8px" }}>Ungraded</th>
                  <th style={{ padding: "6px 8px" }}>Integrity</th>
                  <th style={{ padding: "6px 8px" }}>Script</th>
                </tr>
              </thead>
              <tbody>
                {summary.map((r) => (
                  <tr key={r.matric_number} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ padding: "6px 8px" }}>{r.full_name}</td>
                    <td style={{ padding: "6px 8px" }} className="mono">{r.matric_number}</td>
                    <td style={{ padding: "6px 8px", whiteSpace: "nowrap" }}>
                      {r.score_100 == null ? `${r.total_score}/${r.max_score}` : <><strong>{r.score_100} / 100</strong>{Number(r.max_score) !== 100 && <span className="dash-sub"> ({r.total_score} of {r.max_score} marks)</span>}</>}
                      {setupWarning && <span title={setupWarning} aria-label="This total may be wrong" style={{ color: "#b42318", marginLeft: 4 }}>&#9888;</span>}
                    </td>
                    <td style={{ padding: "6px 8px" }}>{r.ungraded_count > 0 ? r.ungraded_count : "—"}</td>
                    <td style={{ padding: "6px 8px", verticalAlign: "middle", whiteSpace: "nowrap" }}>
                      <span
                        className={`chip ${r.integrity_status === "clean" || !r.integrity_status ? "ok" : r.integrity_status === "watch" ? "warn" : "flag"}`}
                        style={{ display: "inline-flex", alignItems: "center", justifyContent: "center", boxSizing: "border-box", width: 96, margin: 0, float: "none", position: "static", transform: "none", whiteSpace: "nowrap", textAlign: "center", verticalAlign: "middle" }}
                      >
                        {r.integrity_status || "not joined"}
                      </span>
                    </td>
                    <td style={{ padding: "6px 8px" }}>
                      {r.session_id && Number(r.answered_count) > 0 && !activeExam.scripts_deleted_at ? (
                        <button type="button" className="btn tiny" onClick={() => downloadOneScript(r)} title="Download this student's full script as one PDF">PDF</button>
                      ) : (
                        "—"
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          )}
        </div>
      ))}

      {tab === "course" && (
        <div className="builder-body" style={{ gridTemplateColumns: "1fr" }}>
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            {gradesCourseId && (
              <ResultsPanel
                key={gradesCourseId}
                mode="narrow"
                title="Results — raw-score entry & bulk upload"
                fetchList={() => staffApi.getResultsList(gradesCourseId)}
                fetchDetail={(matric) => staffApi.getResultDetail(gradesCourseId, matric)}
                onSaveRawScore={(matric, caScore, mainScore) => staffApi.saveRawScore(gradesCourseId, matric, caScore, mainScore)}
                onDownloadTemplate={() => {
                  const course = courses.find((c) => c.id === gradesCourseId);
                  return staffApi.downloadResultsTemplate(gradesCourseId, `${course?.code || "course"}-results-template.csv`);
                }}
                onBulkUpload={(file) => staffApi.bulkUploadResults(gradesCourseId, file)}
              />
            )}

            <div className="card builder-card">
              <div className="builder-exam-head" style={{ marginBottom: 10 }}>
                <span className="eyebrow">Combined course grades (CA + main)</span>
                <div className="row">
                  {courses.length > 1 && (
                    <select value={gradesCourseId || ""} onChange={(e) => setGradesCourseId(e.target.value)}>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.code} — {c.title}{c.is_current_period === false ? ` (${c.period_label})` : ""}{c.period_closed_at ? " · closed" : ""}</option>
                      ))}
                    </select>
                  )}
                  <button className="btn" onClick={exportCourseGradesCsv} disabled={!gradesCourseId}>Export CSV</button>
                </div>
              </div>
              {!courseGrades ? (
                <p className="dash-sub">{courses.length === 0 ? "You don't coordinate any courses yet." : "Loading…"}</p>
              ) : (
                <>
                  <p className="dash-sub">
                    Assignments count {courseGrades.weights?.assignment ?? 0}%, quizzes {courseGrades.weights?.quiz ?? courseGrades.caWeightPercent}%
                    and the exam {courseGrades.weights?.exam ?? 100 - courseGrades.caWeightPercent}% of the combined grade.
                    A student who missed an assignment, quiz or the exam scores 0 for it, but it still
                    counts in the total. An assignment counts once it is past its due date or scored.
                  </p>
                  <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginTop: 8 }}>
                    <thead>
                      <tr style={{ textAlign: "left", borderBottom: "1px solid var(--border)" }}>
                        <th style={{ padding: "6px 8px" }}>Matric Number</th>
                        <th style={{ padding: "6px 8px" }}>Full Name</th>
                        {(courseGrades.weights?.assignment ?? 0) > 0 && <th style={{ padding: "6px 8px" }}>Assignments (%)</th>}
                        <th style={{ padding: "6px 8px" }}>{(courseGrades.weights?.assignment ?? 0) > 0 ? "Quizzes (%)" : "CA (%)"}</th>
                        <th style={{ padding: "6px 8px" }}>Main Exam (%)</th>
                        <th style={{ padding: "6px 8px" }}>Combined (%)</th>
                      </tr>
                    </thead>
                    <tbody>
                      {courseGrades.students.map((s) => (
                        <tr key={s.matricNumber} style={{ borderBottom: "1px solid var(--border)" }}>
                          <td style={{ padding: "6px 8px" }} className="mono">{s.matricNumber}</td>
                          <td style={{ padding: "6px 8px" }}>{s.fullName}</td>
                          {(courseGrades.weights?.assignment ?? 0) > 0 && <td style={{ padding: "6px 8px" }}>{(s.assignmentPercent ?? 0).toFixed(1)}</td>}
                          <td style={{ padding: "6px 8px" }}>{((courseGrades.weights?.assignment ?? 0) > 0 ? (s.quizPercent ?? s.caPercent) : s.caPercent).toFixed(1)}</td>
                          <td style={{ padding: "6px 8px" }}>{s.mainPercent.toFixed(1)}</td>
                          <td style={{ padding: "6px 8px" }}><strong>{s.combined.toFixed(1)}</strong></td>
                        </tr>
                      ))}
                      {courseGrades.students.length === 0 && (
                        <tr><td colSpan={6} className="dash-sub" style={{ padding: "6px 8px" }}>No students on this course's roster yet.</td></tr>
                      )}
                    </tbody>
                  </table>
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
