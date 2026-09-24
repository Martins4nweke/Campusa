import { useEffect, useState, useCallback } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import ExaminerNav from "../components/ExaminerNav.jsx";
import { examinerApi, getStoredExaminer, clearSession } from "../lib/examinerApi.js";
import "./ExaminerDashboard.css";
import "./ExamBuilder.css";

const BLANK_MCQ = { type: "mcq", prompt: "", points: 2, options: [{ label: "", correct: true }, { label: "", correct: false }, { label: "", correct: false }, { label: "", correct: false }] };
const BLANK_ESSAY = { type: "essay", prompt: "", points: 10, rubric: "" };

// CA title convention (see DECISIONS.md): a CA sitting's title is
// prefixed "CA — " so the exam list is unambiguous at a glance, and so
// one CA reads distinctly from another under the same course (e.g.
// "CA — Neuroplasticity"). Forgiving of a coordinator who already typed
// "CA -" or "ca —" themselves — only prepend if it's not already there.
const CA_PREFIX = "CA — ";
const CA_PREFIX_RE = /^ca\s*[-—]\s*/i;
function withCaPrefix(title) {
  const trimmed = (title || "").trim();
  if (CA_PREFIX_RE.test(trimmed)) return trimmed;
  return trimmed ? `${CA_PREFIX}${trimmed}` : trimmed;
}

export default function ExamBuilder() {
  const navigate = useNavigate();
  const examiner = getStoredExaminer();
  // Deep-link from Classroom: ending a lecture (or uploading a recorded
  // one) that auto-generated a CA quiz sends the coordinator here with
  // ?examId=<the new draft> so they land straight on it to review
  // Gemini's questions, instead of whatever exam happened to be first
  // in the list.
  const [searchParams] = useSearchParams();
  const deepLinkExamId = searchParams.get("examId");

  const [exams, setExams] = useState([]);
  const [examId, setExamId] = useState(null);
  const [questions, setQuestions] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  // Building/editing is coordinator-only (see DECISIONS.md) — a
  // co-invigilated exam simply never shows up in this list, same as an
  // exam belonging to a course you have no access to at all.
  const [courses, setCourses] = useState([]); // courses you coordinate
  const [showNewExam, setShowNewExam] = useState(false);
  const [newExam, setNewExam] = useState({ code: "", title: "", subject: "", durationMinutes: 30, maxStudents: 150, courseId: "", moduleId: "", kind: "main", totalMarks: "", defaultAvailabilityHours: "" });
  const [modulesForNewExam, setModulesForNewExam] = useState([]);

  const [manual, setManual] = useState(BLANK_MCQ);
  const [csvFile, setCsvFile] = useState(null);

  const [notesText, setNotesText] = useState("");
  const [notesFile, setNotesFile] = useState(null);
  const [mcqCount, setMcqCount] = useState(4);
  const [essayCount, setEssayCount] = useState(2);
  const [drafts, setDrafts] = useState(null); // AI-generated, awaiting review
  const [generating, setGenerating] = useState(false);
  const [savingDrafts, setSavingDrafts] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!examiner) {
      navigate("/examiner/login");
      return;
    }
    examinerApi
      .listExams()
      .then(({ exams: all }) => {
        // can_edit (coordinator OR this exam's own creator) is the
        // co-teaching-aware check — a co_lecturer's own exams need to
        // show up here even though they're not the course coordinator;
        // is_coordinator alone would hide them. See examiner.js.
        const editable = all.filter((e) => e.can_edit);
        setExams(editable);
        const deepLinked = deepLinkExamId && editable.find((e) => e.id === deepLinkExamId);
        if (deepLinked) setExamId(deepLinked.id);
        else if (editable[0]) setExamId(editable[0].id);
      })
      .catch((err) => setError(err.message));
    examinerApi
      .listCourses()
      .then(({ courses: all }) => {
        // Coordinator or co_lecturer can create a new exam (see
        // loadCourseForContentCreation) — a plain invigilator can't, so
        // isn't offered a course to pick here.
        const canCreateIn = all.filter((c) => c.role === "coordinator" || c.role === "co_lecturer");
        setCourses(canCreateIn);
        if (canCreateIn[0]) setNewExam((prev) => ({ ...prev, courseId: canCreateIn[0].id }));
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!newExam.courseId) {
      setModulesForNewExam([]);
      return;
    }
    examinerApi
      .listModules(newExam.courseId)
      .then(({ modules }) => setModulesForNewExam(modules))
      .catch(() => setModulesForNewExam([]));
  }, [newExam.courseId]);

  const refreshQuestions = useCallback(() => {
    if (!examId) return;
    examinerApi
      .getQuestions(examId)
      .then(({ questions }) => setQuestions(questions))
      .catch((err) => setError(err.message));
  }, [examId]);

  useEffect(() => {
    refreshQuestions();
  }, [refreshQuestions]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  const activeExam = exams.find((e) => e.id === examId);

  async function createExam(e) {
    e.preventDefault();
    setError(null);
    if (!newExam.courseId) {
      setError("Pick a course for this exam first — create one under the Courses tab if you don't have one yet.");
      return;
    }
    try {
      const submittedTitle = newExam.kind === "ca" ? withCaPrefix(newExam.title) : newExam.title;
      const { exam } = await examinerApi.createExam({ ...newExam, title: submittedTitle, moduleId: newExam.moduleId || undefined });
      setExams((prev) => [{ ...exam, can_edit: true }, ...prev]);
      setExamId(exam.id);
      setShowNewExam(false);
      setNewExam((prev) => ({ code: "", title: "", subject: "", durationMinutes: 30, maxStudents: 150, courseId: prev.courseId, moduleId: "", kind: "main", totalMarks: "", defaultAvailabilityHours: "" }));
      flash(`Created "${exam.title}" as a draft — add questions, then publish.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function togglePublish() {
    if (!activeExam) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = activeExam.is_published
        ? await examinerApi.unpublishExam(activeExam.id)
        : await examinerApi.publishExam(activeExam.id);
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(exam.is_published ? "Published — students can now join with the exam code." : "Unpublished — hidden from students again.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  // Sole vs co-graded (see DECISIONS.md "Co-teaching: co-grading") — the
  // creator's own choice, editable here any time before grading starts;
  // the server locks it (400) once any answer's been graded, which just
  // surfaces as a plain error message rather than a separate "locked" flag.
  async function changeGradingMode(mode) {
    if (!activeExam || activeExam.grading_mode === mode) return;
    setBusy(true);
    setError(null);
    try {
      const { exam } = await examinerApi.updateExam(activeExam.id, { gradingMode: mode });
      setExams((prev) => prev.map((e) => (e.id === exam.id ? exam : e)));
      flash(mode === "co_graded" ? "Switched to co-grading — other lecturers can now add their own questions here too." : "Switched to sole grading — only you can add questions or grade this exam.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function submitManual(e) {
    e.preventDefault();
    setError(null);
    try {
      await examinerApi.addQuestion(examId, manual);
      setManual(manual.type === "mcq" ? { ...BLANK_MCQ, options: BLANK_MCQ.options.map((o) => ({ ...o })) } : { ...BLANK_ESSAY });
      refreshQuestions();
      flash("Question added.");
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeQuestion(qid) {
    if (!confirm("Remove this question from the exam?")) return;
    try {
      await examinerApi.deleteQuestion(examId, qid);
      refreshQuestions();
    } catch (err) {
      setError(err.message);
    }
  }

  async function uploadCsv(e) {
    e.preventDefault();
    if (!csvFile) return;
    setError(null);
    try {
      const { questions: added } = await examinerApi.importQuestionsCsv(examId, csvFile);
      setCsvFile(null);
      e.target.reset();
      refreshQuestions();
      flash(`Imported ${added.length} question(s) from CSV.`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function runGenerate(e) {
    e.preventDefault();
    setError(null);
    setGenerating(true);
    setDrafts(null);
    try {
      const { questions: generated } = await examinerApi.generateQuestions(examId, { notesText, mcqCount, essayCount, notesFile });
      setDrafts(generated);
    } catch (err) {
      setError(err.message);
    } finally {
      setGenerating(false);
    }
  }

  function updateDraft(i, patch) {
    setDrafts((prev) => prev.map((d, idx) => (idx === i ? { ...d, ...patch } : d)));
  }
  function removeDraft(i) {
    setDrafts((prev) => prev.filter((_, idx) => idx !== i));
  }

  async function saveDrafts() {
    if (!drafts || drafts.length === 0) return;
    setSavingDrafts(true);
    setError(null);
    try {
      await examinerApi.importQuestionsJson(examId, drafts);
      setDrafts(null);
      setNotesText("");
      setNotesFile(null);
      refreshQuestions();
      flash("AI-drafted questions saved to the exam.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingDrafts(false);
    }
  }

  function signOut() {
    clearSession();
    navigate("/examiner/login");
  }

  const joinLink = activeExam ? `${window.location.origin}/j/${activeExam.code}` : "";

  async function copyJoinLink() {
    try {
      await navigator.clipboard.writeText(joinLink);
      flash("Join link copied.");
    } catch {
      setError("Couldn't copy automatically — select and copy the link manually.");
    }
  }

  // No SMTP is wired up here — this opens the examiner's own email
  // client with the roster already filled in as BCC (so students don't
  // see each other's addresses) and the join link in the body, rather
  // than pretending Invigil has its own mail sender.
  async function emailJoinLink() {
    if (!activeExam) return;
    setError(null);
    try {
      const { roster } = await examinerApi.getRoster(activeExam.id);
      const emails = roster.map((r) => r.email).filter(Boolean);
      if (emails.length === 0) {
        setError("No student emails on this exam's roster to send to — check your roster CSV had an email column.");
        return;
      }
      const subject = encodeURIComponent(`Join link for ${activeExam.title} (${activeExam.code})`);
      const body = encodeURIComponent(
        `You're on the roster for ${activeExam.title}.\n\nJoin using this link (it fills in the exam code for you — just enter your matric number when you get there):\n${joinLink}\n\nIf the link doesn't work, go to the Invigil join page and enter code ${activeExam.code} with your matric number instead.`
      );
      window.location.href = `mailto:?bcc=${emails.join(",")}&subject=${subject}&body=${body}`;
      if (emails.length < roster.length) {
        flash(`Opened your email client with ${emails.length} of ${roster.length} students (some had no email on file).`);
      }
    } catch (err) {
      setError(err.message);
    }
  }

  if (!examiner) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{examiner.institutionName}</span>
          <span className="dash-exam-name mono">Question builder</span>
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
            <span className="eyebrow">Exams</span>
            <div className="exam-list">
              {exams.map((ex) => (
                <button
                  key={ex.id}
                  className={`exam-list-item ${ex.id === examId ? "active" : ""}`}
                  onClick={() => setExamId(ex.id)}
                >
                  <span>{ex.code}</span>
                  <span className="row" style={{ gap: 4 }}>
                    {ex.co_grading_badge && (
                      <span className="chip-plain mono" title="Co-graded by">{ex.co_grading_badge}</span>
                    )}
                    <span className={`chip-plain ${ex.kind === "ca" ? "kind-ca" : "kind-main"}`}>
                      {ex.kind === "ca" ? "CA" : "Main"}
                    </span>
                    <span className={`chip-plain ${ex.is_published ? "" : "draft"}`}>
                      {ex.is_published ? "published" : "draft"}
                    </span>
                  </span>
                </button>
              ))}
            </div>
            <button className="btn" style={{ marginTop: 10, width: "100%", justifyContent: "center" }} onClick={() => setShowNewExam((v) => !v)}>
              {showNewExam ? "Cancel" : "+ New exam"}
            </button>
            {showNewExam && (
              courses.length === 0 ? (
                <p className="dash-sub">
                  You don't coordinate any courses yet — create one under the{" "}
                  <a href="/examiner/courses">Courses</a> tab first, then come back here.
                </p>
              ) : (
                <form onSubmit={createExam} className="new-exam-form">
                  <label className="mini-label" style={{ width: "100%" }}>
                    Course
                    <select value={newExam.courseId} onChange={(e) => setNewExam({ ...newExam, courseId: e.target.value, moduleId: "" })}>
                      {courses.map((c) => (
                        <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
                      ))}
                    </select>
                  </label>
                  {modulesForNewExam.length > 0 && (
                    <label className="mini-label" style={{ width: "100%" }}>
                      Module (optional)
                      <select value={newExam.moduleId} onChange={(e) => setNewExam({ ...newExam, moduleId: e.target.value })}>
                        <option value="">No module</option>
                        {modulesForNewExam.map((m) => (
                          <option key={m.id} value={m.id}>{m.title}</option>
                        ))}
                      </select>
                    </label>
                  )}
                  <input placeholder="Code (e.g. CHM101)" required value={newExam.code} onChange={(e) => setNewExam({ ...newExam, code: e.target.value })} />
                  <input
                    placeholder={newExam.kind === "ca" ? "Descriptive name (e.g. Neuroplasticity) — “CA — ” is added automatically" : "Title"}
                    required
                    value={newExam.title}
                    onChange={(e) => setNewExam({ ...newExam, title: e.target.value })}
                  />
                  {newExam.kind === "ca" && newExam.title.trim() && (
                    <p className="dash-sub" style={{ margin: "-4px 0 0" }}>
                      Will be saved as: <strong>{withCaPrefix(newExam.title)}</strong>
                    </p>
                  )}
                  <input placeholder="Subject (optional)" value={newExam.subject} onChange={(e) => setNewExam({ ...newExam, subject: e.target.value })} />
                  <label className="mini-label" style={{ width: "100%" }}>
                    Kind
                    <select value={newExam.kind} onChange={(e) => setNewExam({ ...newExam, kind: e.target.value })}>
                      <option value="main">Main exam</option>
                      <option value="ca">Continuous Assessment (CA)</option>
                    </select>
                  </label>
                  {newExam.kind === "ca" && (
                    <input
                      type="number"
                      min="0.01"
                      step="any"
                      placeholder="Total marks (e.g. 20)"
                      required
                      value={newExam.totalMarks}
                      onChange={(e) => setNewExam({ ...newExam, totalMarks: e.target.value })}
                    />
                  )}
                  <div className="row">
                    <input type="number" min="1" placeholder="Minutes" required value={newExam.durationMinutes} onChange={(e) => setNewExam({ ...newExam, durationMinutes: Number(e.target.value) })} />
                    <input type="number" min="1" placeholder="Max students" value={newExam.maxStudents} onChange={(e) => setNewExam({ ...newExam, maxStudents: Number(e.target.value) })} />
                  </div>
                  <label className="mini-label" style={{ width: "100%" }}>
                    Auto-unpublish this many hours after I publish it (blank = never)
                    <input
                      type="number"
                      min="0.1"
                      step="any"
                      placeholder="e.g. 2"
                      value={newExam.defaultAvailabilityHours}
                      onChange={(e) => setNewExam({ ...newExam, defaultAvailabilityHours: e.target.value })}
                    />
                  </label>
                  <p className="dash-sub" style={{ margin: "-4px 0 0" }}>
                    The exam itself still only runs for the minutes above once a student starts it — this only limits how long after publishing they're allowed to start it at all.
                  </p>
                  <button className="btn primary" type="submit" style={{ width: "100%", justifyContent: "center" }}>Create draft</button>
                </form>
              )
            )}
          </div>
        </aside>

        <main className="builder-main">
          {!activeExam ? (
            <p className="dash-sub">No exams yet — create one to get started.</p>
          ) : (
            <>
              <div className="card builder-card builder-exam-head">
                <div>
                  <span className="eyebrow">{activeExam.code}</span>
                  <h2 style={{ margin: "2px 0 0" }}>
                    <span className={`chip-plain ${activeExam.kind === "ca" ? "kind-ca" : "kind-main"}`} style={{ marginRight: 8, verticalAlign: "middle" }}>
                      {activeExam.kind === "ca" ? "CA" : "Main"}
                    </span>
                    {activeExam.title}
                    {activeExam.co_grading_badge && (
                      <span className="chip-plain mono" style={{ marginLeft: 8, verticalAlign: "middle" }} title="Co-graded by">
                        {activeExam.co_grading_badge}
                      </span>
                    )}
                  </h2>
                  <span className="dash-sub" style={{ marginBottom: 0 }}>
                    {questions.length} question{questions.length === 1 ? "" : "s"} · {activeExam.duration_minutes} min · cap {activeExam.max_students}
                    {activeExam.is_published && activeExam.available_until && (
                      <> · closes to new starts at {new Date(activeExam.available_until).toLocaleString()}</>
                    )}
                    {!activeExam.is_published && activeExam.default_availability_hours && (
                      <> · will auto-unpublish {activeExam.default_availability_hours}h after publishing</>
                    )}
                  </span>
                </div>
                <button className="btn primary" disabled={busy} onClick={togglePublish}>
                  {activeExam.is_published ? "Unpublish" : "Publish"}
                </button>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Grading</span>
                <p className="dash-sub">
                  {activeExam.grading_mode === "co_graded"
                    ? "Co-graded: other lecturers can add their own questions here too, and each of you grades only the ones you added. The coordinator sees every question (tagged with who added it) but can only grade their own. Only the coordinator can publish a co-graded exam."
                    : "Sole grading: only you may add questions, grade, or publish this exam — not even the coordinator can override the grading."}
                </p>
                <div className="row" style={{ marginTop: 4 }}>
                  <button
                    className={`btn ${activeExam.grading_mode === "sole" ? "primary" : ""}`}
                    disabled={busy}
                    onClick={() => changeGradingMode("sole")}
                  >
                    Sole grading
                  </button>
                  <button
                    className={`btn ${activeExam.grading_mode === "co_graded" ? "primary" : ""}`}
                    disabled={busy}
                    onClick={() => changeGradingMode("co_graded")}
                  >
                    Co-graded
                  </button>
                </div>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Share with students</span>
                <p className="dash-sub">
                  {activeExam.is_published
                    ? "Students join with this link — it fills in the exam code for them, so they only have to type their matric number."
                    : "Publish this exam first — the link won't let anyone in until then."}
                </p>
                <div className="row" style={{ marginTop: 4 }}>
                  <input readOnly value={joinLink} onFocus={(e) => e.target.select()} style={{ flex: 1 }} />
                  <button className="btn" type="button" onClick={copyJoinLink}>Copy link</button>
                  <button className="btn primary" type="button" onClick={emailJoinLink}>Email roster</button>
                </div>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Questions on this exam</span>
                <div className="question-list">
                  {questions.length === 0 && <p className="dash-sub">No questions yet — add some below.</p>}
                  {questions.map((q) => (
                    <div key={q.id} className="question-row">
                      <div>
                        <span className="chip-plain">{q.type}</span>{" "}
                        <span className="chip-plain">{q.points} pt</span>{" "}
                        <span className="chip-plain">{q.source}</span>
                        {q.author_initials && <span className="chip-plain" title="Added by">{" "}{q.author_initials}</span>}
                        <p style={{ marginTop: 6 }}>{q.prompt}</p>
                        {q.type === "mcq" && (
                          <ul className="option-preview">
                            {q.options.map((o) => (
                              <li key={o.id} className={o.is_correct ? "correct" : ""}>{o.label}</li>
                            ))}
                          </ul>
                        )}
                        {q.type === "essay" && q.rubric && <p className="dash-sub">Rubric: {q.rubric}</p>}
                      </div>
                      {!activeExam.is_published && (
                        <button className="btn danger" onClick={() => removeQuestion(q.id)}>Remove</button>
                      )}
                    </div>
                  ))}
                </div>
              </div>

              {activeExam.is_published ? (
                <div className="card builder-card">
                  <span className="eyebrow">Editing questions</span>
                  <p className="dash-sub">This exam is published, so its questions are locked. Unpublish it first if you need to add, edit, or remove any.</p>
                </div>
              ) : (
              <>
              <div className="card builder-card">
                <span className="eyebrow">Add a question manually</span>
                <div className="row" style={{ margin: "10px 0" }}>
                  <button className={`btn ${manual.type === "mcq" ? "primary" : ""}`} onClick={() => setManual({ ...BLANK_MCQ, options: BLANK_MCQ.options.map((o) => ({ ...o })) })}>MCQ</button>
                  <button className={`btn ${manual.type === "essay" ? "primary" : ""}`} onClick={() => setManual({ ...BLANK_ESSAY })}>Essay</button>
                </div>
                <form onSubmit={submitManual}>
                  <textarea placeholder="Question prompt" required rows={2} value={manual.prompt} onChange={(e) => setManual({ ...manual, prompt: e.target.value })} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <label className="mini-label">Points<input type="number" min="0" step="0.5" value={manual.points} onChange={(e) => setManual({ ...manual, points: Number(e.target.value) })} /></label>
                  </div>
                  {manual.type === "mcq" ? (
                    <div className="mcq-options-edit">
                      {manual.options.map((o, i) => (
                        <div key={i} className="row">
                          <input
                            type="radio"
                            name="correct-manual"
                            checked={o.correct}
                            onChange={() => setManual({ ...manual, options: manual.options.map((oo, ii) => ({ ...oo, correct: ii === i })) })}
                          />
                          <input
                            placeholder={`Option ${i + 1}`}
                            required
                            value={o.label}
                            onChange={(e) => setManual({ ...manual, options: manual.options.map((oo, ii) => (ii === i ? { ...oo, label: e.target.value } : oo)) })}
                          />
                        </div>
                      ))}
                    </div>
                  ) : (
                    <textarea style={{ marginTop: 8 }} rows={2} placeholder="Rubric — what a correct answer should cover" value={manual.rubric} onChange={(e) => setManual({ ...manual, rubric: e.target.value })} />
                  )}
                  <button className="btn primary" type="submit" style={{ marginTop: 10 }}>Add question</button>
                </form>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Upload a prepared question set (CSV)</span>
                <p className="dash-sub">
                  Columns: type,prompt,points,rubric,option_1,option_1_correct,option_2,option_2_correct,option_3,option_3_correct,option_4,option_4_correct
                </p>
                <form onSubmit={uploadCsv} className="row">
                  <input type="file" accept=".csv,.xlsx,.xls" onChange={(e) => setCsvFile(e.target.files[0])} />
                  <button className="btn primary" type="submit" disabled={!csvFile}>Import CSV</button>
                </form>
              </div>

              <div className="card builder-card">
                <span className="eyebrow">Generate draft questions from notes (Gemini)</span>
                <p className="dash-sub">
                  Paste notes or upload a .txt, .md, .pdf, .docx, or .pptx file. Drafts are shown for review — nothing is added to the exam until you save them.
                </p>
                <form onSubmit={runGenerate}>
                  <textarea rows={5} placeholder="Paste lecture notes here…" value={notesText} onChange={(e) => setNotesText(e.target.value)} />
                  <div className="row" style={{ marginTop: 8 }}>
                    <input type="file" accept=".txt,.md,.pdf,.docx,.pptx" onChange={(e) => setNotesFile(e.target.files[0])} />
                    <label className="mini-label">MCQs<input type="number" min="0" max="20" value={mcqCount} onChange={(e) => setMcqCount(Number(e.target.value))} /></label>
                    <label className="mini-label">Essays<input type="number" min="0" max="10" value={essayCount} onChange={(e) => setEssayCount(Number(e.target.value))} /></label>
                    <button className="btn primary" type="submit" disabled={generating}>{generating ? "Generating…" : "Generate"}</button>
                  </div>
                </form>

                {drafts && (
                  <div className="draft-review">
                    <span className="eyebrow">Review before saving ({drafts.length})</span>
                    {drafts.map((d, i) => (
                      <div key={i} className="question-row">
                        <div style={{ width: "100%" }}>
                          <span className="chip-plain">{d.type}</span>{" "}
                          <span className="chip-plain">{d.points} pt</span>{" "}
                          <span className="chip-plain">ai_generated</span>
                          <textarea rows={2} style={{ marginTop: 6 }} value={d.prompt} onChange={(e) => updateDraft(i, { prompt: e.target.value })} />
                          {d.type === "mcq" ? (
                            <ul className="option-preview">
                              {(d.options || []).map((o, oi) => (
                                <li key={oi} className={o.correct ? "correct" : ""}>{o.label}</li>
                              ))}
                            </ul>
                          ) : (
                            <textarea rows={2} placeholder="Rubric" value={d.rubric || ""} onChange={(e) => updateDraft(i, { rubric: e.target.value })} />
                          )}
                        </div>
                        <button className="btn danger" onClick={() => removeDraft(i)}>Discard</button>
                      </div>
                    ))}
                    {drafts.length > 0 && (
                      <button className="btn primary" disabled={savingDrafts} onClick={saveDrafts} style={{ marginTop: 10 }}>
                        {savingDrafts ? "Saving…" : `Save ${drafts.length} question(s) to exam`}
                      </button>
                    )}
                  </div>
                )}
              </div>
              </>
              )}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
