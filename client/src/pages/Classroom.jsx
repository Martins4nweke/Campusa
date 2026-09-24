import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import ExaminerNav from "../components/ExaminerNav.jsx";
import { examinerApi, getStoredExaminer, clearSession } from "../lib/examinerApi.js";
import "./ExaminerDashboard.css";
import "./ExamBuilder.css";
import "./Classroom.css";

const AUTO_GEN_LABEL = {
  pending: "Not generated yet",
  running: "Generating…",
  done: "CA quiz ready for review",
  failed: "Generation failed",
  skipped: "Skipped — no notes yet",
};

// If a generation run's process ever dies mid-way (server crash, a
// killed window) with no chance to record 'failed', the lecture row is
// left sitting at 'running' forever — nothing else ever moves it on.
// A real generation normally finishes well within this window even
// with Gemini 503 retries, so treat anything older as abandoned rather
// than leaving the coordinator stuck staring at "Generating…" with no
// way to retry.
const STALE_GENERATION_MS = 5 * 60 * 1000;

function isStaleGeneration(lecture) {
  if (!lecture || lecture.auto_generate_status !== "running" || !lecture.auto_generate_started_at) return false;
  return Date.now() - new Date(lecture.auto_generate_started_at).getTime() > STALE_GENERATION_MS;
}

// Classroom: create/manage a course's lectures (live or pre-recorded),
// write/attach notes, upload a recorded lecture's video, start/end a
// live session (the actual broadcast happens on LectureLive.jsx — this
// page is the course-level list + authoring surface around it), and
// track the auto-generated CA quiz each lecture produces from its notes
// (see DECISIONS.md "Classroom").
export default function Classroom() {
  const navigate = useNavigate();
  const examiner = getStoredExaminer();

  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState(null);
  const [modules, setModules] = useState([]);
  const [lectures, setLectures] = useState([]);
  const [lectureId, setLectureId] = useState(null);
  const [lecture, setLecture] = useState(null);
  const [linkedExam, setLinkedExam] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);

  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const [showNewLecture, setShowNewLecture] = useState(false);
  const [newLecture, setNewLecture] = useState({ title: "", kind: "live", moduleId: "", weekNumber: "", generateMcqCount: 4, generateEssayCount: 2, generateAvailabilityHours: 2 });

  const [notesDraft, setNotesDraft] = useState("");
  const [notesFile, setNotesFile] = useState(null);
  const [videoFile, setVideoFile] = useState(null);
  const [savingNotes, setSavingNotes] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Co-teaching's live-lock (see DECISIONS.md): set when /start comes
  // back 409 because another lecturer on this course is already live.
  // Polled until it clears so the blocked lecturer doesn't have to keep
  // manually retrying.
  const [liveBlock, setLiveBlock] = useState(null);

  useEffect(() => {
    if (!examiner) {
      navigate("/examiner/login");
      return;
    }
    examinerApi
      .listCourses()
      .then(({ courses: all }) => {
        setCourses(all);
        if (all[0]) setCourseId(all[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // Three-tier model (see DECISIONS.md "Co-teaching"): coordinator has
  // full run of the course; co_lecturer can create lectures and fully
  // manage their own (canManageLecture below, per-lecture); a plain
  // invigilator gets neither — same as before co-teaching existed.
  const courseRole = courses.find((c) => c.id === courseId)?.role;
  const isCoordinator = courseRole === "coordinator";
  const canCreateLecture = isCoordinator || courseRole === "co_lecturer";
  const canManageLecture = (l) => isCoordinator || l?.created_by === examiner.id;
  const canManageCurrent = canManageLecture(lecture);
  // Presenting (start/end broadcast, entering the live room as the
  // lecturer) is deliberately creator-only, NOT coordinator-overridable
  // — see lectures.js's loadOwnLecture and DECISIONS.md "Co-teaching:
  // start/end is creator-only". The coordinator's override still covers
  // everything under canManageCurrent (delete, notes, video, retry CA).
  const canPresentCurrent = lecture?.created_by === examiner.id;

  const refreshLectures = useCallback(() => {
    if (!courseId) return;
    examinerApi
      .listLectures(courseId)
      .then(({ lectures: all }) => {
        setLectures(all);
        if (!all.find((l) => l.id === lectureId)) setLectureId(all[0]?.id || null);
      })
      .catch((err) => setError(err.message));
    examinerApi
      .listModules(courseId)
      .then(({ modules }) => setModules(modules))
      .catch(() => setModules([]));
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    refreshLectures();
  }, [refreshLectures]);

  const refreshLectureDetail = useCallback(() => {
    if (!lectureId) {
      setLecture(null);
      return;
    }
    examinerApi
      .getLecture(lectureId)
      .then(({ lecture, linkedExam, videoUrl }) => {
        setLecture(lecture);
        setLinkedExam(linkedExam);
        setVideoUrl(videoUrl);
        setNotesDraft(lecture.notes_text || "");
      })
      .catch((err) => setError(err.message));
  }, [lectureId]);

  useEffect(() => {
    refreshLectureDetail();
    setLiveBlock(null);
  }, [refreshLectureDetail]);

  // While blocked by another lecturer's live session, poll for it to end
  // (see DECISIONS.md "Co-teaching") — stop as soon as liveBlock clears
  // or the lecture we'd be starting isn't the one waiting anymore.
  useEffect(() => {
    if (!liveBlock) return;
    const interval = setInterval(async () => {
      try {
        const { liveLecture } = await examinerApi.getLiveLecture(courseId);
        if (!liveLecture) {
          setLiveBlock(null);
          flash("The course is free now — you can go live.");
        } else {
          setLiveBlock(liveLecture);
        }
      } catch {
        // Transient poll failure — try again next tick.
      }
    }, 5000);
    return () => clearInterval(interval);
  }, [liveBlock, courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  // The CA quiz auto-generate pipeline runs server-side and can take a
  // little while (a Gemini call, occasionally with retries on a 503).
  // Without this, the page only ever knows the status it saw at load
  // time — if that happened to land while generation was still
  // "running", it would keep showing "Generating…" forever even long
  // after the real status moved on to "done"/"failed", with no way to
  // tell the difference from a genuinely stuck run short of a manual
  // refresh. Poll while running, and stop as soon as it isn't (the
  // effect re-runs whenever auto_generate_status changes and simply
  // doesn't re-arm the interval once it's out of "running").
  useEffect(() => {
    if (!lecture || lecture.auto_generate_status !== "running" || isStaleGeneration(lecture)) return;
    const interval = setInterval(refreshLectureDetail, 4000);
    return () => clearInterval(interval);
  }, [lecture?.auto_generate_status, lecture?.auto_generate_started_at, lectureId, refreshLectureDetail]);

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 5000);
  }

  async function createLecture(e) {
    e.preventDefault();
    setError(null);
    try {
      const { lecture } = await examinerApi.createLecture(courseId, newLecture);
      setShowNewLecture(false);
      setNewLecture({ title: "", kind: "live", moduleId: "", weekNumber: "", generateMcqCount: 4, generateEssayCount: 2, generateAvailabilityHours: 2 });
      refreshLectures();
      setLectureId(lecture.id);
      flash(`Created "${lecture.title}".`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveNotes() {
    if (!lecture) return;
    setSavingNotes(true);
    setError(null);
    try {
      const { lecture: updated } = await examinerApi.saveLectureNotes(lecture.id, notesDraft, notesFile);
      setLecture(updated);
      // The textarea is bound to `notesDraft`, not `lecture.notes_text`
      // directly (it needs to be editable before a save happens) — so
      // without this, uploading a PDF/Word/PowerPoint file would save
      // its extracted text to the database correctly but the box itself
      // would keep showing whatever was typed before, leaving the
      // extraction invisible until an unrelated refresh happened to
      // reload the lecture.
      setNotesDraft(updated.notes_text || "");
      setNotesFile(null);
      flash("Notes saved.");
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingNotes(false);
    }
  }

  async function uploadVideo(e) {
    e.preventDefault();
    if (!lecture || !videoFile) return;
    setUploadingVideo(true);
    setError(null);
    try {
      const { lecture: updated, autoGenerate } = await examinerApi.uploadLectureVideo(lecture.id, videoFile);
      setVideoFile(null);
      e.target.reset();
      refreshLectureDetail();
      refreshLectures();
      flash(
        autoGenerate?.status === "done"
          ? "Video uploaded — a CA quiz was generated from your notes. Review it in the Question builder."
          : "Video uploaded."
      );
    } catch (err) {
      setError(err.message);
    } finally {
      setUploadingVideo(false);
    }
  }

  async function startLive() {
    if (!lecture) return;
    setBusy(true);
    setError(null);
    try {
      await examinerApi.startLecture(lecture.id);
      navigate(`/examiner/classroom/live/${lecture.id}`);
    } catch (err) {
      setError(err.message);
      setBusy(false);
      // A 409 here is the one-live-lecture-per-course lock — fetch who's
      // live so the UI can show it and start polling for it to clear,
      // rather than just leaving a dead-end error message.
      try {
        const { liveLecture } = await examinerApi.getLiveLecture(courseId);
        if (liveLecture) setLiveBlock(liveLecture);
      } catch {
        // Ignore — the plain error message above still stands.
      }
    }
  }

  async function retryGenerate() {
    if (!lecture) return;
    setBusy(true);
    setError(null);
    try {
      const { lecture: updated, autoGenerate } = await examinerApi.generateLectureCa(lecture.id);
      setLecture(updated);
      refreshLectureDetail();
      flash(autoGenerate.status === "done" ? "CA quiz generated — review it in the Question builder." : `Generation ${autoGenerate.status}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function goReviewQuiz() {
    if (linkedExam) navigate(`/examiner/builder?examId=${linkedExam.id}`);
  }

  async function removeLecture() {
    if (!lecture || !confirm(`Delete "${lecture.title}"? This can't be undone.`)) return;
    try {
      await examinerApi.deleteLecture(lecture.id);
      setLectureId(null);
      refreshLectures();
      flash("Lecture deleted.");
    } catch (err) {
      setError(err.message);
    }
  }

  function signOut() {
    clearSession();
    navigate("/examiner/login");
  }

  const joinLink = lecture ? `${window.location.origin}/l/${lecture.code}` : "";
  async function copyJoinLink() {
    try {
      await navigator.clipboard.writeText(joinLink);
      flash("Join link copied.");
    } catch {
      setError("Couldn't copy automatically — select and copy the link manually.");
    }
  }

  if (!examiner) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{examiner.institutionName}</span>
          <span className="dash-exam-name mono">Classroom</span>
        </div>
        <ExaminerNav />
        <div className="dash-header-right">
          <span>{examiner.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {notice && <div className="notice-box dash-error">{notice}</div>}

      <div className="classroom-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Course</span>
            <select value={courseId || ""} onChange={(e) => setCourseId(e.target.value)} style={{ width: "100%", marginTop: 6 }}>
              {courses.map((c) => (
                <option key={c.id} value={c.id}>{c.code} — {c.title}</option>
              ))}
            </select>

            <span className="eyebrow" style={{ marginTop: 16, display: "block" }}>Lectures</span>
            <div className="exam-list">
              {lectures.map((l) => (
                <button key={l.id} className={`lecture-list-item ${l.id === lectureId ? "active" : ""}`} onClick={() => setLectureId(l.id)}>
                  <span>{l.week_number ? `Week ${l.week_number} — ` : ""}{l.title}</span>
                  <span className="dash-sub" style={{ margin: 0 }}>{l.lecturer_name || "Unknown lecturer"}</span>
                  <span className="row" style={{ gap: 4 }}>
                    <span className="chip-plain">{l.kind}</span>
                    <span className={`lecture-status-chip ${l.status}`}>{l.status}</span>
                  </span>
                </button>
              ))}
              {lectures.length === 0 && <p className="dash-sub">No lectures yet.</p>}
            </div>

            {canCreateLecture && (
              <>
                <button className="btn" style={{ marginTop: 10, width: "100%", justifyContent: "center" }} onClick={() => setShowNewLecture((v) => !v)}>
                  {showNewLecture ? "Cancel" : "+ New lecture"}
                </button>
                {showNewLecture && (
                  <form onSubmit={createLecture} className="new-exam-form">
                    <input
                      placeholder="Lecture title"
                      required
                      value={newLecture.title}
                      onChange={(e) => setNewLecture({ ...newLecture, title: e.target.value })}
                    />
                    <div className="row" style={{ gap: 8 }}>
                      <label className="mini-label" style={{ flex: 1 }}>
                        Type
                        <select value={newLecture.kind} onChange={(e) => setNewLecture({ ...newLecture, kind: e.target.value })}>
                          <option value="live">Live (broadcast now/later)</option>
                          <option value="recorded">Pre-recorded (upload a video)</option>
                        </select>
                      </label>
                      <label className="mini-label">
                        Week (optional)
                        <input
                          type="number"
                          min={1}
                          placeholder="e.g. 1"
                          value={newLecture.weekNumber}
                          onChange={(e) => setNewLecture({ ...newLecture, weekNumber: e.target.value })}
                          style={{ width: 90 }}
                        />
                      </label>
                    </div>
                    {modules.length > 0 && (
                      <label className="mini-label" style={{ width: "100%" }}>
                        Module (optional)
                        <select value={newLecture.moduleId} onChange={(e) => setNewLecture({ ...newLecture, moduleId: e.target.value })}>
                          <option value="">No module</option>
                          {modules.map((m) => (
                            <option key={m.id} value={m.id}>{m.title}</option>
                          ))}
                        </select>
                      </label>
                    )}
                    <div className="row" style={{ gap: 8 }}>
                      <label className="mini-label">
                        MCQs
                        <input type="number" min={0} max={20} value={newLecture.generateMcqCount} onChange={(e) => setNewLecture({ ...newLecture, generateMcqCount: e.target.value })} style={{ width: 60 }} />
                      </label>
                      <label className="mini-label">
                        Essays
                        <input type="number" min={0} max={10} value={newLecture.generateEssayCount} onChange={(e) => setNewLecture({ ...newLecture, generateEssayCount: e.target.value })} style={{ width: 60 }} />
                      </label>
                      <label className="mini-label">
                        Open for (hrs)
                        <input type="number" min={0.1} step="any" value={newLecture.generateAvailabilityHours} onChange={(e) => setNewLecture({ ...newLecture, generateAvailabilityHours: e.target.value })} style={{ width: 70 }} />
                      </label>
                    </div>
                    <p className="dash-sub" style={{ margin: 0 }}>
                      When this lecture ends (or its video is uploaded), Gemini auto-generates a CA quiz of this many questions from the notes. Once you publish that quiz, students can start it for the number of hours set above — the quiz itself still only runs for whatever duration you set on it in the Question builder.
                    </p>
                    <button className="btn primary" type="submit">Create</button>
                  </form>
                )}
              </>
            )}
          </div>
        </aside>

        <main>
          {!lecture && <p className="dash-sub">Pick or create a lecture to manage it.</p>}
          {lecture && (
            <div className="card builder-card">
              <div className="row" style={{ justifyContent: "space-between", alignItems: "flex-start" }}>
                <div>
                  <span className="eyebrow">
                    {lecture.kind === "live" ? "Live lecture" : "Pre-recorded lecture"}
                    {lecture.week_number ? ` · Week ${lecture.week_number}` : ""}
                  </span>
                  <h1 style={{ margin: "4px 0" }}>{lecture.title}</h1>
                  <p className="dash-sub" style={{ margin: "0 0 4px" }}>By {lecture.lecturer_name || "Unknown lecturer"}</p>
                  <span className={`lecture-status-chip ${lecture.status}`}>{lecture.status}</span>
                </div>
                {canManageCurrent && (
                  <button className="btn" onClick={removeLecture}>Delete</button>
                )}
              </div>

              <div style={{ marginTop: 16 }}>
                <span className="mini-label">Student join link</span>
                <div className="row" style={{ gap: 8 }}>
                  <input readOnly value={joinLink} style={{ flex: 1 }} />
                  <button className="btn" type="button" onClick={copyJoinLink}>Copy</button>
                </div>
                <p className="dash-sub" style={{ margin: "4px 0 0" }}>Or share the code: <strong>{lecture.code}</strong></p>
              </div>

              {canPresentCurrent && lecture.kind === "live" && (
                <div className="lecture-controls">
                  {lecture.status === "scheduled" && liveBlock && (
                    <div className="notice-box" style={{ margin: 0 }}>
                      <strong>{liveBlock.lecturer_name || "Another lecturer"}</strong> is already live with "{liveBlock.title}" on this course.
                      Only one lecture per course can be live at a time — this will re-check automatically and let you go live as soon as it frees up.
                    </div>
                  )}
                  {lecture.status === "scheduled" && !liveBlock && (
                    <button className="btn primary" disabled={busy} onClick={startLive}>Start broadcasting</button>
                  )}
                  {lecture.status === "live" && (
                    <button className="btn primary" onClick={() => navigate(`/examiner/classroom/live/${lecture.id}`)}>Return to live room</button>
                  )}
                  {lecture.status === "ended" && <p className="dash-sub" style={{ margin: 0 }}>This lecture has ended.</p>}
                </div>
              )}
              {/* Coordinator viewing a lecture they didn't create: read-only
                  status, no start/end/enter-room controls — presenting is
                  creator-only (see canPresentCurrent above). They can still
                  watch a live session from Monitoring, same as any exam. */}
              {canManageCurrent && !canPresentCurrent && lecture.kind === "live" && (
                <div className="lecture-controls">
                  <p className="dash-sub" style={{ margin: 0 }}>
                    {lecture.status === "scheduled" && "Not started yet — only the lecturer who created this lecture can start it."}
                    {lecture.status === "live" && `Currently live, presented by ${lecture.lecturer_name || "its creator"}.`}
                    {lecture.status === "ended" && "This lecture has ended."}
                  </p>
                </div>
              )}

              {canManageCurrent && (
                <div style={{ marginTop: 20 }}>
                  <span className="eyebrow">Lecture notes</span>
                  <p className="dash-sub">Typed or uploaded here — this is what Gemini generates the CA quiz from.</p>
                  <textarea
                    rows={8}
                    style={{ width: "100%", fontFamily: "inherit", fontSize: 13, padding: 8, borderRadius: 8, border: "1px solid var(--border)" }}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Paste or type the lecture notes…"
                  />
                  <div className="row" style={{ gap: 8, marginTop: 8, alignItems: "center" }}>
                    <input type="file" accept=".txt,.md,.pdf,.docx,.pptx" onChange={(e) => setNotesFile(e.target.files[0] || null)} />
                    <button className="btn primary" disabled={savingNotes} onClick={saveNotes}>
                      {savingNotes ? "Saving…" : "Save notes"}
                    </button>
                  </div>
                </div>
              )}

              {canManageCurrent && lecture.kind === "recorded" && (
                <div style={{ marginTop: 20 }}>
                  <span className="eyebrow">Video</span>
                  {videoUrl ? (
                    <video controls src={videoUrl} style={{ width: "100%", borderRadius: 10, marginTop: 8, background: "#111" }} />
                  ) : (
                    <p className="dash-sub">No video uploaded yet.</p>
                  )}
                  <form onSubmit={uploadVideo} className="row" style={{ gap: 8, marginTop: 8 }}>
                    <input type="file" accept="video/*" onChange={(e) => setVideoFile(e.target.files[0] || null)} />
                    <button className="btn primary" type="submit" disabled={!videoFile || uploadingVideo}>
                      {uploadingVideo ? "Uploading…" : videoUrl ? "Replace video" : "Upload video"}
                    </button>
                  </form>
                </div>
              )}

              <div style={{ marginTop: 20 }}>
                <span className="eyebrow">Auto-generated CA quiz</span>
                <p className="dash-sub" style={{ margin: "4px 0" }}>
                  {isStaleGeneration(lecture) ? "Generation seems stuck — the process behind it likely stopped before finishing." : (AUTO_GEN_LABEL[lecture.auto_generate_status] || lecture.auto_generate_status)}
                </p>
                <p className="dash-sub" style={{ margin: "0 0 4px" }}>
                  Once published, students can start it for {lecture.generate_availability_hours} hour{Number(lecture.generate_availability_hours) === 1 ? "" : "s"}.
                </p>
                {lecture.auto_generate_status === "failed" && lecture.auto_generate_error && (
                  <div className="error-box">{lecture.auto_generate_error}</div>
                )}
                {lecture.auto_generate_status === "skipped" && lecture.auto_generate_error && (
                  <p className="dash-sub">{lecture.auto_generate_error}</p>
                )}
                <div className="row" style={{ gap: 8, marginTop: 6 }}>
                  {linkedExam && (
                    <button className="btn primary" onClick={goReviewQuiz}>
                      Review generated questions{linkedExam.is_published ? " (published)" : ""}
                    </button>
                  )}
                  {canManageCurrent && lecture.auto_generate_status !== "done" && (lecture.auto_generate_status !== "running" || isStaleGeneration(lecture)) && (
                    <button className="btn" disabled={busy} onClick={retryGenerate}>
                      {lecture.auto_generate_status === "pending" ? "Generate CA quiz now" : "Retry generation"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
