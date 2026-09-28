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
  gaze_away: "Head turned away from the camera",
  gaze_lockout: "Screen temporarily locked — repeated gaze violations",
  voice_detected: "Sustained speech detected",
  compliance_timeout: "Screen/fullscreen not restored in time",
  device_detected: "Possible phone visible in camera",
  tab_lockout: "Screen temporarily locked — repeated tab switching",
  device_lockout: "Screen temporarily locked — phone detected",
  penalty_violation: "Exam ended — another violation during a penalty lockout",
  // Deliberately generic — the actual transcribed words are shown only
  // to the invigilator (see StaffDashboard.jsx), not surfaced here,
  // same reasoning as device_detected above not showing its confidence
  // score/bounding box to the student.
  voice_content_match: "Speech content flagged as possibly exam-relevant",
};

// See DECISIONS.md "Network-drop context on violations" — 'delivered_late'
// is concrete proof (a failed live send, not a guess); 'recent_drop' is
// weaker, correlation-only evidence. Worded to reflect that difference
// honestly rather than presenting both the same way.
const NETWORK_CONTEXT_NOTE = {
  delivered_late: "Your connection was down when this happened — it only reached us once you were back online.",
  recent_drop: "Your connection was dropping around the time this happened.",
};

// Appeals, student side: a flag a student thinks is wrong doesn't have to
// just sit in the log looking like unexplained misconduct — they can
// attach a short note right away. Resolving it (accepting the
// explanation, clearing the flag) is a staff action; there's no
// staff login yet, so a contested flag stays visibly "pending review"
// rather than pretending to be resolved.
export default function MyFlags({ sessionId, refreshKey }) {
  const [events, setEvents] = useState([]);
  const [openNoteFor, setOpenNoteFor] = useState(null);
  const [note, setNote] = useState("");
  const [submitting, setSubmitting] = useState(false);

  // Bug fix (2026-09-25, see DECISIONS.md): this used to only refetch when
  // `refreshKey` (the session's integrity_status) changed. integrity_status
  // only has 3 values and only moves at specific flag-count thresholds
  // (see server/src/lib/integrity.js) — a single warn-severity flag like
  // the first gaze_away or voice_detected of the exam does NOT move it at
  // all, so that flag was silently never appearing on the student's own
  // screen even though it was correctly logged server-side. Polling on a
  // plain interval, independent of integrity_status, is what actually
  // guarantees a flag shows up here — refreshKey is kept as a bonus
  // immediate refresh for the moments it does change (e.g. a lockout).
  useEffect(() => {
    let cancelled = false;
    function load() {
      api
        .myEvents(sessionId)
        .then(({ events }) => !cancelled && setEvents(events.filter((e) => e.severity !== "info")))
        .catch(() => {});
    }
    load();
    const id = setInterval(load, 5000);
    return () => {
      cancelled = true;
      clearInterval(id);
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
            {e.network_context && NETWORK_CONTEXT_NOTE[e.network_context] && (
              <div className="flag-network-note">{NETWORK_CONTEXT_NOTE[e.network_context]}</div>
            )}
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
                Sent to your staff: "{e.contest_note}" — pending review
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
