import { useEffect, useState } from "react";
import { api } from "../lib/api.js";

const LABEL = {
  no_face: "No face detected",
  tab_switch: "Switched away from the exam tab",
  fullscreen_exit: "Exited fullscreen",
  screen_share_stopped: "Screen sharing stopped",
  contextmenu: "Right-click blocked",
  copy: "Copy blocked",
  cut: "Cut blocked",
  paste: "Paste blocked",
  devtools_suspected: "Developer tools may have been opened",
};

// Appeals, student side: a flag a student thinks is wrong doesn't have to
// just sit in the log looking like unexplained misconduct — they can
// attach a short note right away. Resolving it (accepting the
// explanation, clearing the flag) is an examiner action; there's no
// examiner login yet, so a contested flag stays visibly "pending review"
// rather than pretending to be resolved.
export default function MyFlags({ sessionId, refreshKey }) {
  const [events, setEvents] = useState([]);
  const [openNoteFor, setOpenNoteFor] = useState(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    api
      .myEvents(sessionId)
      .then(({ events }) => !cancelled && setEvents(events.filter((e) => e.severity !== "info")))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [sessionId, refreshKey]);

  async function submitContest(eventId) {
    if (!note.trim()) return;
    setSubmitting(true);
    try {
      const { event } = await api.contestEvent(sessionId, eventId, note.trim());
      setEvents((prev) => prev.map((e) => (e.id === event.id ? event : e)));
      setOpenNoteFor(null);
      setNote("");
    } catch {
      // leave the form open so the student can retry
    } finally {
      setSubmitting(false);
    }
  }

  if (events.length === 0) return null;

  return (
    <div className="my-flags">
      <h4>Your flags</h4>
      <div className="my-flags-list">
        {events.map((e) => (
          <div className={`flag-row severity-${e.severity}`} key={e.id}>
            <div className="flag-row-top">
              <span>{LABEL[e.event_type] || e.event_type}</span>
              <span className="mono flag-time">
                {new Date(e.occurred_at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}
              </span>
            </div>
            {e.status === "open" &&
              (openNoteFor === e.id ? (
                <div className="contest-form">
                  <textarea
                    value={note}
                    onChange={(ev) => setNote(ev.target.value)}
                    placeholder="What actually happened?"
                    rows={2}
                  />
                  <div className="contest-actions">
                    <button
                      type="button"
                      className="btn primary"
                      onClick={() => submitContest(e.id)}
                      disabled={submitting || !note.trim()}
                    >
                      {submitting ? "Sending…" : "Send"}
                    </button>
                    <button type="button" className="btn" onClick={() => setOpenNoteFor(null)}>
                      Cancel
                    </button>
                  </div>
                </div>
              ) : (
                <button
                  type="button"
                  className="contest-link"
                  onClick={() => {
                    setOpenNoteFor(e.id);
                    setNote("");
                  }}
                >
                  This wasn't what it looks like — explain
                </button>
              ))}
            {e.status === "contested" && (
              <div className="contest-note-display">
                Sent to your examiner: "{e.contest_note}" — pending review
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
