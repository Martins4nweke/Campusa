import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { clearStudentSession, getStoredStudent, getStudentToken, studentApi } from "../lib/studentApi.js";
import "./StaffDashboard.css";

// A lecture's recording inside the student portal (2026-11-17). Replaces sending students to the "join a live lecture"
// form (matric number, "where are you?") for lectures that have ended. Watching never changes attendance.
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");

export default function StudentRecording() {
  const navigate = useNavigate();
  const { lectureId } = useParams();
  const student = getStoredStudent();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [snaps, setSnaps] = useState(null);
  const [videoFailed, setVideoFailed] = useState(false);

  useEffect(() => {
    if (!student || !getStudentToken()) {
      navigate("/student/login");
      return;
    }
    studentApi.getRecording(lectureId).then(setD).catch((e) => setErr(e.message));
  }, [lectureId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function showSnaps() {
    if (snaps) return setSnaps(null);
    try {
      const r = await studentApi.getBoardSnapshots(lectureId);
      setSnaps(r.boardSnapshots || []);
    } catch (e) {
      setErr(e.message);
    }
  }
  function signOut() {
    clearStudentSession();
    navigate("/student/login");
  }

  if (!student) return null;
  const l = d?.lecture;
  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{student.institutionName}</span>
          <span className="dash-exam-name mono">Recording</span>
        </div>
        <StudentNav />
        <div className="dash-header-right">
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>
      <div style={{ maxWidth: 900, margin: "0 auto", padding: "18px 16px 60px" }}>
        {err && <div className="error-box">{err}</div>}
        {!d && !err && <p className="dash-sub">Loading...</p>}
        {d && (
          <div className="card builder-card">
            <button type="button" className="dash-sub" style={{ background: "none", border: 0, padding: 0, cursor: "pointer", textDecoration: "underline", margin: 0 }} onClick={() => navigate("/student")}>
              {d.course.code} {d.course.title} · back to my courses
            </button>
            <h1 style={{ margin: "4px 0" }}>{l.title}</h1>
            <p className="dash-sub" style={{ margin: 0 }}>
              {l.kind === "live" ? "Live lecture" : "Recorded lecture"}{l.lecturer ? ` by ${l.lecturer}` : ""}
              {l.startedAt ? ` · ${when(l.startedAt)}${l.endedAt ? `–${clock(l.endedAt)}` : ""}` : ""}
            </p>

            {d.videoUrl && !videoFailed ? (
              <video
                src={d.videoUrl}
                controls
                playsInline
                preload="metadata"
                onError={() => setVideoFailed(true)}
                style={{ width: "100%", marginTop: 12, borderRadius: 10, background: "#000", maxHeight: "70vh" }}
              />
            ) : (
              <div className="notice-box" style={{ marginTop: 12 }}>
                {videoFailed
                  ? "The recording could not be played in this browser. Try Chrome or Edge, or reload the page."
                  : l.status === "live"
                  ? "This lecture is still live. Join it from your courses."
                  : "Your lecturer hasn't saved a recording for this lecture."}
              </div>
            )}

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 12 }}>
              {d.noteFiles.map((f) => (
                <button key={f.id} className="btn" type="button" onClick={() => studentApi.openNoteFile(l.id, f).catch((e) => setErr(e.message))}>
                  {/\.pdf$/i.test(f.name) ? "Open" : "Download"} notes{d.noteFiles.length > 1 ? `: ${f.name}` : ""}
                </button>
              ))}
              {d.hasNotesText && !d.noteFiles.length && (
                <button className="btn" type="button" onClick={() => studentApi.downloadNotes(l.id, `${l.code}-notes.txt`).catch((e) => setErr(e.message))}>Download notes</button>
              )}
              {d.whiteboardCount > 0 && (
                <button className="btn" type="button" onClick={showSnaps}>{snaps ? "Hide whiteboard" : `Whiteboard pictures (${d.whiteboardCount})`}</button>
              )}
            </div>
            {snaps && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(200px, 1fr))", gap: 10, marginTop: 10 }}>
                {snaps.map((s) => s.imageUrl && (
                  <a key={s.id} href={s.imageUrl} target="_blank" rel="noreferrer"><img src={s.imageUrl} alt="Whiteboard" style={{ width: "100%", borderRadius: 8, border: "1px solid var(--border)" }} /></a>
                ))}
              </div>
            )}
            <p className="dash-sub" style={{ marginTop: 14 }}>Watching the recording doesn't change your attendance.</p>
          </div>
        )}
      </div>
    </div>
  );
}
