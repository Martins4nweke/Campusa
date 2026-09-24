import { useEffect, useState, useCallback } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import ExaminerNav from "../components/ExaminerNav.jsx";
import LiveView from "../components/LiveView.jsx";
import ExamChat from "../components/ExamChat.jsx";
import { examinerApi, getStoredExaminer, clearSession } from "../lib/examinerApi.js";
import "./ExaminerDashboard.css";
import "./ExamBuilder.css";

const ROSTER_POLL_MS = 5000;
const EVENTS_POLL_MS = 6000;

function timeAgo(iso) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
}

export default function ExaminerDashboard() {
  const navigate = useNavigate();
  const examiner = getStoredExaminer();

  const [exams, setExams] = useState([]);
  const [examId, setExamId] = useState(null);
  const [roster, setRoster] = useState([]);
  const [events, setEvents] = useState([]);
  const [liveTarget, setLiveTarget] = useState(null); // { sessionId, name }
  const [error, setError] = useState(null);
  const [resolvingId, setResolvingId] = useState(null);

  useEffect(() => {
    if (!examiner) {
      navigate("/examiner/login");
      return;
    }
    examinerApi
      .listExams()
      .then(({ exams }) => {
        setExams(exams);
        if (exams[0]) setExamId(exams[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshRoster = useCallback(() => {
    if (!examId) return;
    examinerApi
      .getRoster(examId)
      .then(({ roster }) => setRoster(roster))
      .catch((err) => setError(err.message));
  }, [examId]);

  const refreshEvents = useCallback(() => {
    if (!examId) return;
    examinerApi
      .getEvents(examId)
      .then(({ events }) => setEvents(events))
      .catch((err) => setError(err.message));
  }, [examId]);

  useEffect(() => {
    refreshRoster();
    refreshEvents();
    const r = setInterval(refreshRoster, ROSTER_POLL_MS);
    const e = setInterval(refreshEvents, EVENTS_POLL_MS);
    return () => {
      clearInterval(r);
      clearInterval(e);
    };
  }, [refreshRoster, refreshEvents]);

  async function resolve(eventId, resolution) {
    setResolvingId(eventId);
    try {
      await examinerApi.resolveEvent(eventId, resolution);
      refreshEvents();
      refreshRoster();
    } catch (err) {
      setError(err.message);
    } finally {
      setResolvingId(null);
    }
  }

  function signOut() {
    clearSession();
    navigate("/examiner/login");
  }

  if (!examiner) return null;

  const activeExam = exams.find((e) => e.id === examId);
  const openFlags = events.filter((e) => e.status === "open");
  const contested = events.filter((e) => e.status === "contested");

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{examiner.institutionName}</span>
          {exams.length > 1 ? (
            <select value={examId || ""} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.code} — {ex.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="dash-exam-name mono">
              {activeExam ? `${activeExam.code} — ${activeExam.title}` : "No exams yet"}
            </span>
          )}
        </div>
        <ExaminerNav />
        <div className="dash-header-right">
          <span>{examiner.fullName}</span>
          <button className="btn" onClick={signOut}>
            Sign out
          </button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      <div className="dash-body">
        <section className="dash-wall">
          <h2>Monitoring wall</h2>
          <p className="dash-sub">
            {roster.filter((r) => r.status === "in_progress").length} in progress ·{" "}
            {openFlags.length} open flag{openFlags.length === 1 ? "" : "s"} ·{" "}
            {contested.length} pending appeal{contested.length === 1 ? "" : "s"}
          </p>
          <div className="tile-grid">
            {roster.map((r) => (
              <div key={r.matric_number} className={`d-tile status-${r.integrity_status || "clean"}`}>
                <div className="d-tile-img">
                  {r.face_snapshot ? (
                    // face_snapshot_url is a short-lived Supabase Storage
                    // signed URL from GET /examiner/exam/:examId/roster (see
                    // server/src/routes/examiner.js). /uploads fallback is
                    // for a snapshot captured before this change.
                    <img src={r.face_snapshot_url || `/uploads/${r.face_snapshot}`} alt={r.full_name} />
                  ) : (
                    <div className="d-tile-empty">No snapshot yet</div>
                  )}
                  {r.connection_status === "lost" && <span className="d-tile-lost">Connection lost</span>}
                </div>
                <div className="d-tile-info">
                  <span className="d-tile-name">{r.full_name}</span>
                  <span className="d-tile-matric mono">{r.matric_number}</span>
                  <div className="d-tile-chips">
                    <span className={`chip ${r.integrity_status === "clean" ? "ok" : r.integrity_status === "watch" ? "warn" : "flag"}`}>
                      {r.integrity_status || "clean"}
                    </span>
                    <span className="chip-plain">{r.status || "not joined"}</span>
                  </div>
                  <span className="d-tile-time mono">Last seen {timeAgo(r.face_captured_at)}</span>
                  {r.session_id && (
                    <button
                      className="btn watch-btn"
                      onClick={() => setLiveTarget({ sessionId: r.session_id, name: r.full_name })}
                    >
                      Watch live
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="dash-feed">
          <h2>Alert feed</h2>
          <div className="feed-list">
            {events.length === 0 && <p className="dash-sub">No alerts yet.</p>}
            {events.map((e) => (
              <div key={e.id} className={`feed-row severity-${e.severity}`}>
                <div className="feed-row-top">
                  <span className="feed-name">{e.full_name}</span>
                  <span className="mono feed-time">{timeAgo(e.occurred_at)}</span>
                </div>
                <div className="feed-type">{e.event_type.replace(/_/g, " ")}</div>
                {e.detail && <div className="feed-detail">{e.detail}</div>}
                {e.status === "contested" && (
                  <div className="feed-contest">
                    <div className="feed-note">"{e.contest_note}"</div>
                    <div className="feed-actions">
                      <button
                        className="btn primary"
                        disabled={resolvingId === e.id}
                        onClick={() => resolve(e.id, "accepted")}
                      >
                        Accept
                      </button>
                      <button
                        className="btn"
                        disabled={resolvingId === e.id}
                        onClick={() => resolve(e.id, "rejected")}
                      >
                        Reject
                      </button>
                    </div>
                  </div>
                )}
                {e.status === "resolved" && (
                  <div className="feed-resolved">
                    {e.resolution === "accepted" ? "Appeal accepted" : "Reviewed — flag stands"}
                  </div>
                )}
              </div>
            ))}
          </div>

          {examId && <ExamChat examId={examId} />}
        </aside>
      </div>

      {liveTarget && (
        <div className="live-modal-backdrop" onClick={() => setLiveTarget(null)}>
          <div className="live-modal" onClick={(e) => e.stopPropagation()}>
            <div className="live-modal-head">
              <span>{liveTarget.name} — live</span>
              <button className="btn" onClick={() => setLiveTarget(null)}>
                Close
              </button>
            </div>
            <div className="live-modal-body">
              <div>
                <span className="eyebrow">Face</span>
                <LiveView sessionId={liveTarget.sessionId} kind="face" />
              </div>
              <div>
                <span className="eyebrow">Screen</span>
                <LiveView sessionId={liveTarget.sessionId} kind="screen" />
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
