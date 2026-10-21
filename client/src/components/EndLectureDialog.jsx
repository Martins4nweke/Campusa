import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Asked when the lecturer presses "End lecture" (2026-10-21): end it, and make a CA quiz from the notes or not.
// The quiz is optional; the lecture's own setting ("Make a quiz automatically") is the highlighted answer.
// onChoose(true | false) ends the lecture with that answer; onCancel keeps it running.
export default function EndLectureDialog({ lectureId, onChoose, onCancel }) {
  const [lecture, setLecture] = useState(null);
  useEffect(() => {
    staffApi.getLecture(lectureId).then(({ lecture }) => setLecture(lecture)).catch(() => setLecture({}));
  }, [lectureId]);

  const suggested = !!lecture?.auto_quiz;
  const notesLength = (lecture?.notes_text || "").trim().length;
  const shortNotes = lecture && notesLength < 40;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="end-lecture-title"
      style={{ position: "fixed", inset: 0, background: "rgba(0,0,0,0.45)", display: "flex", alignItems: "center", justifyContent: "center", zIndex: 1000, padding: 16 }}
      onClick={onCancel}
    >
      <div className="card" style={{ maxWidth: 440, width: "100%", padding: 20, background: "#fff", color: "#111" }} onClick={(e) => e.stopPropagation()}>
        <h3 id="end-lecture-title" style={{ marginTop: 0 }}>End this lecture?</h3>
        <p style={{ margin: "0 0 8px" }}>Students will be disconnected and the lecture chat cleared.</p>
        <p style={{ margin: "0 0 14px" }}>
          <strong>Do you want a CA quiz made from your lecture notes?</strong> It is a draft: students see nothing until you review and
          publish it in Exams &amp; Quizzes.
        </p>
        {shortNotes && (
          <p className="dash-sub" style={{ margin: "0 0 14px" }}>
            This lecture has no notes yet, so a quiz can't be made now. You can add notes later and press "Generate CA quiz now" on the lecture page.
          </p>
        )}
        <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
          <button type="button" className={`btn${suggested && !shortNotes ? " primary" : ""}`} disabled={!lecture || shortNotes} onClick={() => onChoose(true)}>
            End and make a quiz
          </button>
          <button type="button" className={`btn${!suggested || shortNotes ? " primary" : ""}`} disabled={!lecture} onClick={() => onChoose(false)}>
            End without a quiz
          </button>
          <button type="button" className="btn" onClick={onCancel}>Keep teaching</button>
        </div>
      </div>
    </div>
  );
}
