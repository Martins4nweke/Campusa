import { useEffect, useRef, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";
import "./Classroom.css";
import CourseAttendance from "../components/CourseAttendance.jsx";
import CourseAssignments from "../components/CourseAssignments.jsx";
import CourseReminders from "../components/CourseReminders.jsx";
import LectureEditCard from "../components/LectureEditCard.jsx";
import InClassStart from "../components/InClassStart.jsx"; // lectures held in class (2026-11-16)
import InClassLecture from "../components/InClassLecture.jsx";
import { CourseDeliveryBox } from "../components/LectureDelivery.jsx"; // lecture delivery part 2
import RecordingUploadBanner from "../components/RecordingUploadBanner.jsx"; // fast End (2026-11-17)

const AUTO_GEN_LABEL = {
  pending: "Not generated yet",
  running: "Generating…",
  done: "CA quiz ready for review",
  failed: "Generation failed",
  skipped: "No quiz made",
  not_wanted: "No quiz made",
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
  const staff = getStoredStaff();

  const [courses, setCourses] = useState([]);
  const [courseId, setCourseId] = useState(null);
  const [modules, setModules] = useState([]);
  const [lectures, setLectures] = useState([]);
  const [lectureId, setLectureId] = useState(null);
  const [lecture, setLecture] = useState(null);
  const [linkedExam, setLinkedExam] = useState(null);
  const [videoUrl, setVideoUrl] = useState(null);
  const [boardSnapshots, setBoardSnapshots] = useState([]);
  // Video/snapshots start collapsed to a small icon rather than a full
  // player/thumbnail grid (see DECISIONS.md "Live lecture recording +
  // whiteboard: recording made optional, delete + download for
  // snapshots") — a lecture with a recording and several rough-work
  // pages was taking up a lot of vertical space by default; now you
  // click through to actually view/listen, while delete and download
  // stay one click away without needing to open anything first.
  const [videoExpanded, setVideoExpanded] = useState(false);
  const [lightboxSnapshot, setLightboxSnapshot] = useState(null);
  // Re-entrancy guard for confirm()-gated deletes (see DECISIONS.md
  // "Whiteboard snapshot + recording delete: confirm() re-entrancy
  // guard") — keyed per target (video / a specific snapshot id / the
  // lecture itself) so a double click, or any click landing while a
  // previous confirm() for the SAME target hasn't finished resolving
  // yet, can only ever open/act on one confirm() at a time. This is
  // aimed squarely at Chrome's "This page is trying to open several
  // dialog boxes automatically" safeguard: once a page fires more than
  // one confirm()/alert() in a short window, Chrome auto-dismisses the
  // extra ones as if Cancel were pressed — silently, with no error
  // shown — which looks exactly like "the delete button does nothing".
  const pendingConfirmsRef = useRef(new Set());
  // Whether the NEXT live lecture this lecturer starts should record
  // itself at all (see DECISIONS.md) — a checkbox next to "Start
  // broadcasting" below, read once by LectureLive.jsx when it mounts.
  const [recordEnabled, setRecordEnabled] = useState(true);
  // Camera quality for live lectures (remembered on this device): "hd" = 720p, "fullhd" = 1080p.
  const [cameraQuality, setCameraQuality] = useState(() => {
    try {
      return localStorage.getItem("varsitor:lectureCameraQuality") === "fullhd" ? "fullhd" : "hd";
    } catch {
      return "hd";
    }
  });
  function chooseCameraQuality(q) {
    setCameraQuality(q);
    try {
      localStorage.setItem("varsitor:lectureCameraQuality", q);
    } catch {
      /* remembering is optional */
    }
  }

  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  const [showNewLecture, setShowNewLecture] = useState(false);
  const [newLecture, setNewLecture] = useState({ title: "", kind: "live", moduleId: "", weekNumber: "", scheduledAt: "", autoQuiz: false, generateMcqCount: 4, generateEssayCount: 2, generateAvailabilityHours: 2 });

  const [notesDraft, setNotesDraft] = useState("");
  const [notesFile, setNotesFile] = useState(null);
  const [noteFiles, setNoteFiles] = useState([]); // notes files kept as uploaded (2026-11-17)
  const [notesInputKey, setNotesInputKey] = useState(0); // cleared after a save, so a file is not uploaded twice
  const [videoFile, setVideoFile] = useState(null);
  const [uploadQuiz, setUploadQuiz] = useState(null); // null = follow the lecture's "automatic quiz" setting
  const [savingNotes, setSavingNotes] = useState(false);
  const [uploadingVideo, setUploadingVideo] = useState(false);

  // Co-teaching's live-lock (see DECISIONS.md): set when /start comes
  // back 409 because another lecturer on this course is already live.
  // Polled until it clears so the blocked lecturer doesn't have to keep
  // manually retrying.
  const [liveBlock, setLiveBlock] = useState(null);

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    staffApi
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
  const canManageLecture = (l) => isCoordinator || l?.created_by === staff.id;
  const canManageCurrent = canManageLecture(lecture);
  // Presenting (start/end broadcast, entering the live room as the
  // lecturer) is deliberately creator-only, NOT coordinator-overridable
  // — see lectures.js's loadOwnLecture and DECISIONS.md "Co-teaching:
  // start/end is creator-only". The coordinator's override still covers
  // everything under canManageCurrent (delete, notes, video, retry CA).
  const canPresentCurrent = lecture?.created_by === staff.id;

  const refreshLectures = useCallback(() => {
    if (!courseId) return;
    staffApi
      .listLectures(courseId)
      .then(({ lectures: all }) => {
        setLectures(all);
        if (!all.find((l) => l.id === lectureId)) setLectureId(all[0]?.id || null);
      })
      .catch((err) => setError(err.message));
    staffApi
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
    staffApi
      .getLecture(lectureId)
      .then(({ lecture, linkedExam, videoUrl, boardSnapshots, noteFiles: files }) => {
        setLecture(lecture);
        setNoteFiles(files || []);
        setLinkedExam(linkedExam);
        setVideoUrl(videoUrl);
        setBoardSnapshots(boardSnapshots || []);
        setNotesDraft(lecture.notes_text || "");
      })
      .catch((err) => setError(err.message));
  }, [lectureId]);

  useEffect(() => {
    refreshLectureDetail();
    setLiveBlock(null);
    setVideoExpanded(false);
    setLightboxSnapshot(null);
  }, [refreshLectureDetail]);

  // While blocked by another lecturer's live session, poll for it to end
  // (see DECISIONS.md "Co-teaching") — stop as soon as liveBlock clears
  // or the lecture we'd be starting isn't the one waiting anymore.
  useEffect(() => {
    if (!liveBlock) return;
    const interval = setInterval(async () => {
      try {
        const { liveLecture } = await staffApi.getLiveLecture(courseId);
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
      const { lecture } = await staffApi.createLecture(courseId, {
        ...newLecture,
        scheduledAt: newLecture.scheduledAt ? new Date(newLecture.scheduledAt).toISOString() : undefined,
      });
      setShowNewLecture(false);
      setNewLecture({ title: "", kind: "live", moduleId: "", weekNumber: "", scheduledAt: "", autoQuiz: false, generateMcqCount: 4, generateEssayCount: 2, generateAvailabilityHours: 2 });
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
      const { lecture: updated, noteFiles: files, warning } = await staffApi.saveLectureNotes(lecture.id, notesDraft, notesFile);
      setLecture(updated);
      if (files) setNoteFiles(files);
      // The textarea is bound to `notesDraft`, not `lecture.notes_text`
      // directly (it needs to be editable before a save happens) — so
      // without this, uploading a PDF/Word/PowerPoint file would save
      // its extracted text to the database correctly but the box itself
      // would keep showing whatever was typed before, leaving the
      // extraction invisible until an unrelated refresh happened to
      // reload the lecture.
      setNotesDraft(updated.notes_text || "");
      setNotesFile(null);
      setNotesInputKey((k) => k + 1);
      if (warning) setError(`Saved, but: ${warning}`);
      else flash("Notes saved.");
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
      const { autoGenerate } = await staffApi.uploadLectureVideo(lecture.id, videoFile, uploadQuiz ?? !!lecture.auto_quiz);
      setUploadQuiz(null);
      setVideoFile(null);
      e.target.reset();
      refreshLectureDetail();
      refreshLectures();
      flash(
        autoGenerate?.status === "done"
          ? "Video uploaded — a CA quiz was generated from your notes. Review it in Exams & Quizzes."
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
      await staffApi.startLecture(lecture.id);
      // recordEnabled is read once by LectureLive.jsx via navigate state
      // (see DECISIONS.md) rather than a server field — it only matters
      // to this one browser tab's own MediaRecorder, never persisted.
      navigate(`/staff/classroom/live/${lecture.id}`, { state: { recordingEnabled: recordEnabled, cameraQuality } });
    } catch (err) {
      setError(err.message);
      setBusy(false);
      // A 409 here is the one-live-lecture-per-course lock — fetch who's
      // live so the UI can show it and start polling for it to clear,
      // rather than just leaving a dead-end error message.
      try {
        const { liveLecture } = await staffApi.getLiveLecture(courseId);
        if (liveLecture) setLiveBlock(liveLecture);
      } catch {
        // Ignore — the plain error message above still stands.
      }
    }
  }

  async function setAutoQuiz(on) {
    if (!lecture) return;
    setBusy(true);
    setError(null);
    try {
      const { lecture: updated } = await staffApi.updateLecture(lecture.id, { autoQuiz: on });
      setLecture((prev) => ({ ...prev, ...updated, auto_quiz: on }));
      flash(on ? "A quiz will be made from your notes when this lecture ends." : "No automatic quiz for this lecture.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function retryGenerate() {
    if (!lecture) return;
    setBusy(true);
    setError(null);
    try {
      const { lecture: updated, autoGenerate } = await staffApi.generateLectureCa(lecture.id);
      setLecture(updated);
      refreshLectureDetail();
      flash(autoGenerate.status === "done" ? "CA quiz generated — review it in Exams & Quizzes." : `Generation ${autoGenerate.status}.`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  function goReviewQuiz() {
    if (linkedExam) navigate(`/staff/builder?examId=${linkedExam.id}`);
  }

  // Runs `action` behind a confirm() prompt, guarded so the SAME key
  // can never have two confirm()s in flight at once (see the
  // pendingConfirmsRef comment above). Confirmation itself is
  // unchanged — this only ever prevents a second, redundant prompt for
  // the same target, never skips the prompt.
  async function withConfirmGuard(key, message, action) {
    if (pendingConfirmsRef.current.has(key)) return;
    pendingConfirmsRef.current.add(key);
    try {
      if (!window.confirm(message)) return;
      await action();
    } catch (err) {
      setError(err.message);
    } finally {
      pendingConfirmsRef.current.delete(key);
    }
  }

  // Deletes whichever video is on the current lecture — a manually
  // uploaded 'recorded' video, or a 'live' lecture's own recording (see
  // DECISIONS.md "Live lecture recording + whiteboard: recording made
  // optional, delete + download for snapshots").
  async function deleteVideo() {
    if (!lecture) return;
    await withConfirmGuard("video", "Delete this recording? This can't be undone.", async () => {
      const { lecture: updated } = await staffApi.deleteLectureVideo(lecture.id);
      setLecture(updated);
      setVideoUrl(null);
      setVideoExpanded(false);
      flash("Recording deleted.");
    });
  }

  async function deleteSnapshot(snapshot) {
    if (!lecture) return;
    await withConfirmGuard(`snapshot-${snapshot.id}`, "Delete this whiteboard snapshot?", async () => {
      await staffApi.deleteBoardSnapshot(lecture.id, snapshot.id);
      setBoardSnapshots((prev) => prev.filter((s) => s.id !== snapshot.id));
      if (lightboxSnapshot?.id === snapshot.id) setLightboxSnapshot(null);
      flash("Snapshot deleted.");
    });
  }

  function downloadSnapshot(snapshot) {
    staffApi
      .downloadBoardSnapshot(lecture.id, snapshot.id, `${lecture.code}-board-${snapshot.captured_at_seconds}s.png`)
      .catch((err) => setError(err.message));
  }

  function downloadAllSnapshots() {
    staffApi
      .downloadBoardSnapshotsZip(lecture.id, `${lecture.code}-whiteboard-snapshots.zip`)
      .catch((err) => setError(err.message));
  }

  async function removeLecture() {
    if (!lecture) return;
    await withConfirmGuard("lecture", `Delete "${lecture.title}"? This can't be undone.`, async () => {
      await staffApi.deleteLecture(lecture.id);
      setLectureId(null);
      refreshLectures();
      flash("Lecture deleted.");
    });
  }

  // Client-side only — notes_text is already loaded in state, so this
  // needs no server round trip (see DECISIONS.md "Classroom: notes
  // download").
  function downloadNotes() {
    if (!lecture?.notes_text) return;
    const blob = new Blob([lecture.notes_text], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${lecture.code || "lecture"}-notes.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  const joinLink = lecture ? `${import.meta.env.VITE_PUBLIC_APP_URL || window.location.origin}/l/${encodeURIComponent(lecture.code)}` : "";
  async function copyJoinLink() {
    try {
      await navigator.clipboard.writeText(joinLink);
      flash("Join link copied.");
    } catch {
      setError("Couldn't copy automatically — select and copy the link manually.");
    }
  }

  if (!staff) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          <span className="dash-exam-name mono">Classroom</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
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
                <option key={c.id} value={c.id}>{c.code} — {c.title}{c.is_current_period === false ? ` (${c.period_label})` : ""}{c.period_closed_at ? " · closed" : ""}</option>
              ))}
            </select>

            <span className="eyebrow" style={{ marginTop: 16, display: "block" }}>Lectures</span>
            <div className="exam-list">
              {lectures.map((l) => (
                <button key={l.id} className={`lecture-list-item ${l.id === lectureId ? "active" : ""}`} onClick={() => setLectureId(l.id)}>
                  <span>{l.week_number ? `Week ${l.week_number} — ` : ""}{l.title}</span>
                  <span className="dash-sub" style={{ margin: 0 }}>{l.lecturer_name || "Unknown lecturer"}</span>
                  <span className="row" style={{ gap: 4 }}>
                    <span className="chip-plain">{l.kind === "inclass" ? "in class" : l.kind}</span>
                    {l.approval === "pending" && <span className="chip-plain">waiting for HOD</span>}
                    {l.approval === "rejected" && <span className="chip-plain">not approved</span>}
                    <span className={`lecture-status-chip ${l.status}`}>{l.status}</span>
                    {/* Visible right here, with no extra click, per
                        DECISIONS.md "Whiteboard snapshots: surfaced
                        automatically in the lecture list, not just the
                        detail view" — selecting this row (the onClick
                        already on this whole button) still opens the
                        full detail panel below with the actual
                        downloadable images. */}
                    {Number(l.board_snapshot_count) > 0 && (
                      <span className="chip-plain">🖊 {l.board_snapshot_count}</span>
                    )}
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
                    <label className="mini-label" style={{ width: "100%" }}>
                      Scheduled start (optional — lets you set reminders for this lecture)
                      <input type="datetime-local" value={newLecture.scheduledAt} onChange={(e) => setNewLecture({ ...newLecture, scheduledAt: e.target.value })} />
                    </label>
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
                    <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontSize: 14, width: "100%" }}>
                      <input type="checkbox" checked={newLecture.autoQuiz} onChange={(e) => setNewLecture({ ...newLecture, autoQuiz: e.target.checked })} />
                      <span>Make a CA quiz automatically from my notes when this lecture ends{newLecture.kind === "recorded" ? " (or when its video is uploaded)" : ""}. You can also decide when you end it.</span>
                    </label>
                    {newLecture.autoQuiz && (<>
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
                      The AI generator drafts a CA quiz of this many questions from your notes. Nothing goes to students until you review and publish it; once published, students can start it for the number of hours set above.
                    </p>
                    </>)}
                    <button className="btn primary" type="submit">Create</button>
                  </form>
                )}
              </>
            )}
          </div>
        </aside>

        <main>
          <RecordingUploadBanner onSaved={refreshLectureDetail} />
          {courseId && (
            <InClassStart
              courseId={courseId}
              canCreate={canCreateLecture}
              lectures={lectures}
              onOpen={(id) => setLectureId(id)}
              onCreated={(id) => {
                refreshLectures();
                setLectureId(id);
              }}
            />
          )}
          {!lecture && <p className="dash-sub">Pick or create a lecture to manage it.</p>}
          {lecture && lecture.kind === "inclass" && (
            <InClassLecture
              lectureId={lecture.id}
              onChanged={refreshLectures}
              onDeleted={() => {
                setLectureId(null);
                refreshLectures();
              }}
            />
          )}
          {lecture && lecture.kind !== "inclass" && (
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

              {canManageCurrent && lecture.status === "scheduled" && (
                <LectureEditCard
                  key={`${lecture.id}-${lecture.scheduled_at || ""}-${lecture.title}`}
                  lecture={lecture}
                  onSaved={(u) => {
                    setLecture((prev) => ({ ...prev, ...u }));
                    setLectures((prev) => prev.map((x) => (x.id === u.id ? { ...x, ...u } : x)));
                  }}
                />
              )}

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
                    <div className="row" style={{ gap: 10, alignItems: "center", flexWrap: "wrap" }}>
                      <button className="btn primary" disabled={busy} onClick={startLive}>Start broadcasting</button>
                      <label className="row" style={{ gap: 6, fontSize: 12.5, cursor: "pointer" }}>
                        <input type="checkbox" checked={recordEnabled} onChange={(e) => setRecordEnabled(e.target.checked)} />
                        Record this lecture
                      </label>
                      <label className="row" style={{ gap: 6, fontSize: 12.5 }} title="Full HD needs a good connection and a 1080p camera; students on weak connections still get a smaller picture automatically.">
                        Camera
                        <select value={cameraQuality} onChange={(e) => chooseCameraQuality(e.target.value)}>
                          <option value="hd">HD 720p (recommended)</option>
                          <option value="fullhd">Full HD 1080p (good connection)</option>
                        </select>
                      </label>
                    </div>
                  )}
                  {lecture.status === "live" && (
                    <button className="btn primary" onClick={() => navigate(`/staff/classroom/live/${lecture.id}`)}>Return to live room</button>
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
                  <p className="dash-sub">Typed or uploaded here. Students get uploaded files exactly as you uploaded them; the text below is what the AI builds the CA quiz from.</p>
                  {noteFiles.length > 0 && (
                    <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 10px", display: "flex", flexDirection: "column", gap: 6 }}>
                      {noteFiles.map((f) => (
                        <li key={f.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13, background: "var(--surface, #f7fafc)", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 10px" }}>
                          <strong style={{ flex: 1, minWidth: 160 }}>{f.name} <span className="dash-sub" style={{ fontWeight: 400, margin: 0 }}>· students download this file as it is</span></strong>
                          <button className="btn tiny" type="button" onClick={() => staffApi.openNoteFile(lecture.id, f).catch((e) => setError(e.message))}>{/\.pdf$/i.test(f.name) ? "Open" : "Download"}</button>
                          {canManageCurrent && (
                            <button className="btn tiny" type="button" onClick={async () => {
                              if (!window.confirm(`Remove "${f.name}"? Students will no longer see it. The text already added to the notes box stays.`)) return;
                              try {
                                const r = await staffApi.deleteNoteFile(lecture.id, f.id);
                                setNoteFiles(r.noteFiles || []);
                              } catch (e) {
                                setError(e.message);
                              }
                            }}>Remove</button>
                          )}
                        </li>
                      ))}
                    </ul>
                  )}
                  <textarea
                    rows={8}
                    style={{ width: "100%", fontFamily: "inherit", fontSize: 13, padding: 8, borderRadius: 8, border: "1px solid var(--border)" }}
                    value={notesDraft}
                    onChange={(e) => setNotesDraft(e.target.value)}
                    placeholder="Paste or type the lecture notes…"
                  />
                  <div className="notes-actions">
                    <input key={notesInputKey} type="file" accept=".txt,.md,.pdf,.docx,.pptx" onChange={(e) => setNotesFile(e.target.files[0] || null)} />
                    <button className="btn primary" disabled={savingNotes} onClick={saveNotes}>
                      {savingNotes ? "Saving…" : "Save notes"}
                    </button>
                    {/* 2026-11-17: with uploaded files, "Download notes" gives the files as uploaded (what students get);
                        the plain text the quiz is made from has its own, clearly named button. */}
                    {noteFiles.length > 0 ? (
                      <>
                        <button className="btn" type="button" onClick={() => noteFiles.forEach((f) => staffApi.openNoteFile(lecture.id, f).catch((e) => setError(e.message)))}>
                          Download notes{noteFiles.length > 1 ? ` (${noteFiles.length} files)` : ""}
                        </button>
                        <button className="btn" type="button" disabled={!lecture.notes_text} onClick={downloadNotes} title="The plain text the AI quiz is made from">
                          Quiz text (.txt)
                        </button>
                      </>
                    ) : (
                      <button className="btn" type="button" disabled={!lecture.notes_text} onClick={downloadNotes}>
                        Download notes
                      </button>
                    )}
                    {canManageCurrent && (lecture.notes_text || noteFiles.length > 0) && (
                      <button
                        className="btn danger"
                        type="button"
                        disabled={savingNotes}
                        onClick={async () => {
                          const what = noteFiles.length ? `the notes text and ${noteFiles.length} uploaded file${noteFiles.length === 1 ? "" : "s"}` : "the notes text";
                          if (!window.confirm(`Delete ${what} for this lecture? Students will no longer see any notes for it. A CA quiz already made is not affected. This cannot be undone.`)) return;
                          setSavingNotes(true);
                          try {
                            const r = await staffApi.deleteLectureNotes(lecture.id);
                            setLecture(r.lecture);
                            setNoteFiles([]);
                            setNotesDraft("");
                            setNotesFile(null);
                            setNotesInputKey((k) => k + 1);
                            flash("Notes deleted. Students no longer see them.");
                          } catch (e) {
                            setError(e.message);
                          } finally {
                            setSavingNotes(false);
                          }
                        }}
                      >
                        Delete notes
                      </button>
                    )}
                  </div>
                </div>
              )}

              {canManageCurrent && lecture.kind === "recorded" && (
                <div style={{ marginTop: 20 }}>
                  <span className="eyebrow">Video</span>
                  {videoUrl ? (
                    <>
                      {/* Collapsed to a small clickable icon by default
                          (see DECISIONS.md "Live lecture recording +
                          whiteboard: recording made optional, delete +
                          download for snapshots") — delete works right
                          here without opening the player. */}
                      <div className="row" style={{ gap: 10, alignItems: "center", marginTop: 8 }}>
                        <button
                          type="button"
                          className="media-icon-btn"
                          title={videoExpanded ? "Collapse video" : "Click to play"}
                          onClick={() => setVideoExpanded((v) => !v)}
                        >
                          🎬
                        </button>
                        <span className="dash-sub" style={{ margin: 0 }}>{videoExpanded ? "Video" : "Click the icon to play"}</span>
                        <button className="btn tiny danger" type="button" onClick={deleteVideo}>Delete</button>
                      </div>
                      {videoExpanded && (
                        <video controls autoPlay src={videoUrl} style={{ width: "100%", borderRadius: 10, marginTop: 8, background: "#111" }} />
                      )}
                    </>
                  ) : (
                    <p className="dash-sub">No video uploaded yet.</p>
                  )}
                  <form onSubmit={uploadVideo} className="row" style={{ gap: 8, marginTop: 8, flexWrap: "wrap", alignItems: "center" }}>
                    <input type="file" accept="video/*" onChange={(e) => setVideoFile(e.target.files[0] || null)} />
                    <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
                      <input type="checkbox" checked={uploadQuiz ?? !!lecture.auto_quiz} onChange={(e) => setUploadQuiz(e.target.checked)} />
                      Make a CA quiz from my notes after uploading
                    </label>
                    <button className="btn primary" type="submit" disabled={!videoFile || uploadingVideo}>
                      {uploadingVideo ? "Uploading…" : videoUrl ? "Replace video" : "Upload video"}
                    </button>
                  </form>
                </div>
              )}

              {/* A 'live' lecture's own recording, once it's ended (see
                  DECISIONS.md "Live lecture recording + whiteboard") —
                  the lecturer's browser recorded it automatically, so
                  there's no upload form here, just playback + the
                  whiteboard snapshot strip. Visible to anyone who can
                  see this lecture, not just canManageCurrent, since a
                  co-invigilator/co-lecturer reviewing a course's
                  lectures should be able to watch it back too. */}
              {lecture.kind === "live" && lecture.status === "ended" && (
                <div style={{ marginTop: 20 }}>
                  <span className="eyebrow">Recording</span>
                  {videoUrl ? (
                    <>
                      <div className="row" style={{ gap: 10, alignItems: "center", marginTop: 8 }}>
                        <button
                          type="button"
                          className="media-icon-btn"
                          title={videoExpanded ? "Collapse recording" : "Click to play"}
                          onClick={() => setVideoExpanded((v) => !v)}
                        >
                          🎬
                        </button>
                        <span className="dash-sub" style={{ margin: 0 }}>{videoExpanded ? "Recording" : "Click the icon to play"}</span>
                        {canManageCurrent && (
                          <button className="btn tiny danger" type="button" onClick={deleteVideo}>Delete</button>
                        )}
                      </div>
                      {videoExpanded && (
                        <video controls autoPlay src={videoUrl} style={{ width: "100%", borderRadius: 10, marginTop: 8, background: "#111" }} />
                      )}
                    </>
                  ) : (
                    <p className="dash-sub">No recording was captured for this session.</p>
                  )}
                  {boardSnapshots.length > 0 && (
                    <div style={{ marginTop: 14 }}>
                      <div className="row" style={{ gap: 8, alignItems: "center" }}>
                        <span className="dash-sub" style={{ margin: 0 }}>Whiteboard snapshots ({boardSnapshots.length})</span>
                        <button className="btn tiny" type="button" onClick={downloadAllSnapshots}>Download all (zip)</button>
                      </div>
                      {/* Each snapshot is a small icon, not a full
                          thumbnail — clicking it opens the lightbox
                          below to actually view it. Delete and download
                          sit right on the icon itself so neither needs
                          the lightbox open first (see DECISIONS.md
                          "Live lecture recording + whiteboard: recording
                          made optional, delete + download for
                          snapshots"). */}
                      <div className="row" style={{ gap: 10, marginTop: 8, flexWrap: "wrap" }}>
                        {boardSnapshots.map((s) => (
                          <div key={s.id} className="snapshot-icon-card">
                            <button
                              type="button"
                              className="media-icon-btn"
                              title={`View — ${Math.floor(s.captured_at_seconds / 60)}m${s.captured_at_seconds % 60}s into the lecture`}
                              onClick={() => setLightboxSnapshot(s)}
                            >
                              🖼
                            </button>
                            <div className="snapshot-icon-actions">
                              <button type="button" title="Download" onClick={() => downloadSnapshot(s)}>⬇</button>
                              {canManageCurrent && (
                                <button type="button" title="Delete" onClick={() => deleteSnapshot(s)}>✕</button>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {lightboxSnapshot && (
                <div className="snapshot-lightbox" onClick={() => setLightboxSnapshot(null)}>
                  <div className="snapshot-lightbox-inner" onClick={(e) => e.stopPropagation()}>
                    <div className="row" style={{ justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                      <span className="dash-sub" style={{ margin: 0 }}>
                        {Math.floor(lightboxSnapshot.captured_at_seconds / 60)}m{lightboxSnapshot.captured_at_seconds % 60}s into the lecture
                      </span>
                      <div className="row" style={{ gap: 8 }}>
                        <button className="btn tiny" type="button" onClick={() => downloadSnapshot(lightboxSnapshot)}>Download</button>
                        {canManageCurrent && (
                          <button className="btn tiny danger" type="button" onClick={() => deleteSnapshot(lightboxSnapshot)}>Delete</button>
                        )}
                        <button className="btn tiny" type="button" onClick={() => setLightboxSnapshot(null)}>Close</button>
                      </div>
                    </div>
                    <img src={lightboxSnapshot.imageUrl} alt="Whiteboard snapshot" style={{ maxWidth: "100%", maxHeight: "75vh", borderRadius: 8 }} />
                  </div>
                </div>
              )}

              <div style={{ marginTop: 20 }}>
                <span className="eyebrow">Auto-generated CA quiz</span>
                {canManageCurrent && lecture.status !== "ended" && lecture.status !== "ready" && (
                  <label style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14, margin: "4px 0" }}>
                    <input type="checkbox" checked={!!lecture.auto_quiz} disabled={busy} onChange={(e) => setAutoQuiz(e.target.checked)} />
                    Make a quiz automatically when this lecture ends (you are asked again when you press End)
                  </label>
                )}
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
                      {lecture.auto_generate_status === "failed" ? "Retry generation" : "Generate CA quiz now"}
                    </button>
                  )}
                </div>
              </div>
            </div>
          )}
          {/* Course-wide tools sit below the lecture panel so starting or broadcasting a lecture is never pushed down the page. */}
          {courseId && <CourseAssignments courseId={courseId} />}
          {courseId && <CourseReminders courseId={courseId} />}
          {courseId && canCreateLecture && <CourseDeliveryBox courseId={courseId} />}
          {courseId && <CourseAttendance courseId={courseId} />}
        </main>
      </div>
    </div>
  );
}
