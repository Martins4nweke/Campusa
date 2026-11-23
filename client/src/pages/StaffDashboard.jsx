import { useEffect, useState, useCallback, useRef } from "react";
import { rememberExam, lastExam } from "../components/SectionTabs.jsx"; // Exams tabs keep the chosen exam (2026-11-23)
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import LiveView from "../components/LiveView.jsx";
import ExamChat from "../components/ExamChat.jsx";
import InvigilatorSessionChat from "../components/InvigilatorSessionChat.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

const ROSTER_POLL_MS = 5000;
const EVENTS_POLL_MS = 6000;

// Friendly labels for the alert feed (see DECISIONS.md "Proctoring:
// voice detection", Stage 4) — previously every event type fell through
// to a generic underscore-to-space replace, which was legible but plain.
// Anything not listed here still falls back to that same replace, so a
// future event type never renders as literally nothing.
const EVENT_LABELS = {
  no_face: "No face detected",
  tab_switch: "Switched away from exam tab",
  fullscreen_exit: "Exited fullscreen",
  screen_share_stopped: "Screen sharing stopped",
  screen_share_resumed: "Screen sharing resumed",
  contextmenu: "Right-click blocked",
  copy: "Copy blocked",
  cut: "Cut blocked",
  paste: "Paste blocked",
  devtools_suspected: "Developer tools may have been opened",
  gaze_away: "Head turned away from camera",
  gaze_lockout: "Screen locked — repeated gaze violations",
  voice_detected: "Sustained speech detected",
  camera_used: "Camera in use",
  face_check: "Face check passed",
  face_check_skipped: "Face check skipped",
  face_recheck: "Face re-check passed",
  face_recheck_skipped: "Face re-check skipped",
  face_recheck_failed: "Face not seen after a lock or reconnect",
  mic_silent: "Microphone may be muted or disabled",
  compliance_timeout: "Screen/fullscreen not restored in time",
  exam_submitted: "Submitted the exam",
  exam_reinstated: "Exam reinstated by staff",
  time_added: "Extra time added",
  break_approved: "Break approved — monitoring paused",
  break_ended: "Returned from break",
  chat_message: "New chat message",
  device_detected: "Possible phone visible in camera",
  tab_lockout: "Screen locked — repeated tab switching",
  device_lockout: "Screen locked — phone detected",
  penalty_violation: "Exam ended — another violation while serving a penalty",
  capture_surface_unknown: "Capture surface could not be verified",
  // Added 2026-09-25 (see DECISIONS.md "Phone detection: diagnostic
  // events made visible") — these are 'info' severity, forensic/
  // diagnostic only, not a violation. Labeled and styled distinctly
  // (see .feed-row.severity-info + .feed-diagnostic-tag below) so an
  // invigilator doesn't mistake "device detector: loaded" for an actual
  // phone sighting.
  detector_status: "Detector status (diagnostic)",
  device_detected_brief: "Possible phone briefly glimpsed — not sustained (diagnostic)",
  // Added 2026-09-25 (see DECISIONS.md "Voice content matching:
  // transcribing exam-relevant speech") — unlike voice_detected (which
  // only proves *that* speech happened), this event's `detail` field
  // carries the actual transcribed words that matched, in quotes, so
  // the label here stays generic and the transcript itself is what the
  // invigilator reads in the feed row's detail line.
  voice_content_match: "Said something exam-relevant (transcript match)",
  second_person_detected: "Another person in the camera",
};

// Actionable alerts are shown by default. These are minor or diagnostic:
// hidden unless "Show minor events" is ticked.
const MINOR_EVENT_TYPES = new Set([
  "detector_status",
  "camera_used",
  "face_check",
  "face_check_skipped",
  "face_recheck",
  "face_recheck_skipped",
  "device_detected_brief",
  "capture_surface_unknown",
  "screen_share_resumed",
  "camera_only_device",
  "mic_silent",
  "contextmenu",
  "copy",
  "cut",
  "paste",
]);

function eventLabel(type) {
  return EVENT_LABELS[type] || type.replace(/_/g, " ");
}

// See DECISIONS.md "Network-drop context on violations" — 'delivered_late'
// is concrete evidence (the live send actually failed and was retried
// once back online); 'recent_drop' is weaker, correlation-only evidence
// (connectivity was down/flaky right around this report, but it still
// reached the server on the first try). Worded for an invigilator
// weighing a flag or a contested appeal, not for the student.
const NETWORK_CONTEXT_LABEL = {
  delivered_late: "Reached us late — this student's connection was down when it happened",
  recent_drop: "This student's connection was dropping around this time",
};

function timeAgo(iso) {
  if (!iso) return "never";
  const s = Math.round((Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return `${s}s ago`;
  if (s < 3600) return `${Math.round(s / 60)}m ago`;
  return `${Math.round(s / 3600)}h ago`;
}

export default function StaffDashboard() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [searchParams, setSearchParams] = useSearchParams();

  const [exams, setExams] = useState([]);
  const [showMinor, setShowMinor] = useState(false); // (declared up here: hooks must not come after the early return below)
  const [examId, setExamId] = useState(null);
  useEffect(() => {
    rememberExam(examId); // keep the same exam on the Build and Grade tabs
  }, [examId]);
  const [roster, setRoster] = useState([]);
  const [events, setEvents] = useState([]);
  const [liveTarget, setLiveTarget] = useState(null); // { sessionId, name }
  const [chatTarget, setChatTarget] = useState(null); // { sessionId, name } — see DECISIONS.md "Student-invigilator chat"
  const [error, setError] = useState(null);
  const [resolvingId, setResolvingId] = useState(null);
  // Per-student alert feed filter (see DECISIONS.md "Alert feed: filter
  // to one student") — matric_number, since that's what both roster
  // tiles and event rows already carry, and it's stable/unique unlike
  // full_name. null means "show everyone," the feed's normal state.
  const [feedFilter, setFeedFilter] = useState(null); // { matricNumber, fullName } | null
  // Review queue: only penalised events that carry a network note (connection was down or dropping).
  const [networkOnly, setNetworkOnly] = useState(false);
  // Reinstating an auto-submitted exam: { sessionId, name } while the form is open.
  const [reinstateTarget, setReinstateTarget] = useState(null);
  const [reinstateForm, setReinstateForm] = useState({ reason: "", extraMinutes: 0, resetStrikes: true });
  const [reinstateBusy, setReinstateBusy] = useState(false);
  const [reinstateError, setReinstateError] = useState(null);
  // Adding time during the exam: { scope: "everyone" } or { scope: "student", sessionId, name }.
  const [timeTarget, setTimeTarget] = useState(null);
  const [timeForm, setTimeForm] = useState({ minutes: 10, reason: "" });
  const [timeBusy, setTimeBusy] = useState(false);
  const [timeError, setTimeError] = useState(null);
  const [timeNote, setTimeNote] = useState(null);
  // Clicking an alert in the feed pops up that student's own monitoring-
  // wall card (photo, chips, Watch live/Chat/filter) — see DECISIONS.md
  // "Alert feed: click an alert to pop up that student's card". Holds
  // the roster row itself (not just an id) so the popup can show the
  // same photo/chips the tile does without a second lookup.
  const [cardTarget, setCardTarget] = useState(null);

  function toggleFeedFilter(matricNumber, fullName) {
    setFeedFilter((prev) => (prev?.matricNumber === matricNumber ? null : { matricNumber, fullName }));
  }

  function openStudentCard(matricNumber) {
    const row = roster.find((r) => r.matric_number === matricNumber);
    if (row) setCardTarget(row);
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    // Platform Admin is a cross-institution role, never scoped to one
    // (see DECISIONS.md "Platform admin login redirect") — bounce away
    // even if they land here via a stale bookmark or typed URL, not
    // just at login time.
    if (staff.isPlatformAdmin) {
      navigate("/platform-admin");
      return;
    }
    staffApi
      .listExams()
      .then(({ exams }) => {
        setExams(exams);
        // Deep link from the notification bell (?examChat=<examId>) wins
        // over the "just pick the first exam" default — see DECISIONS.md
        // "Notifications: cross-app unread bell".
        const deepLinkExam = searchParams.get("exam") || searchParams.get("examChat"); // ?exam= from the overview (2026-11-23)
        const remembered = lastExam(); // the exam last chosen on the Build or Grade tab
        if (deepLinkExam) setExamId(deepLinkExam);
        else if (remembered && exams.some((e) => e.id === remembered)) setExamId(remembered);
        else if (exams[0]) setExamId(exams[0].id);
      })
      .catch((err) => setError(err.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshRoster = useCallback(() => {
    if (!examId) return;
    staffApi
      .getRoster(examId)
      .then(({ roster }) => setRoster(roster))
      .catch((err) => setError(err.message));
  }, [examId]);

  // Deep link from the notification bell (?sessionChat=<sessionId>) — see
  // DECISIONS.md "Notifications: cross-app unread bell". Waits on the
  // roster (not just the query param) since the chat modal needs the
  // student's name, which only the roster row carries.
  useEffect(() => {
    const deepLinkSession = searchParams.get("sessionChat");
    if (!deepLinkSession || !roster.length) return;
    const row = roster.find((r) => r.session_id === deepLinkSession);
    if (row) {
      setChatTarget({ sessionId: row.session_id, name: row.full_name });
      // Used once: take it out of the address. Otherwise every roster refresh
      // re-ran this effect and re-opened the chat right after "Close".
      const next = new URLSearchParams(searchParams);
      next.delete("sessionChat");
      setSearchParams(next, { replace: true });
    }
  }, [roster, searchParams]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshEvents = useCallback(() => {
    if (!examId) return;
    staffApi
      .getEvents(examId)
      .then(({ events }) => setEvents(events))
      .catch((err) => setError(err.message));
  }, [examId]);

  // Break requests (Stage 4): polled faster than the rest because a student
  // is waiting on the answer.
  const [breaks, setBreaks] = useState([]);
  const [breakNow, setBreakNow] = useState(() => Date.now());
  const breakSkewRef = useRef(0);
  const refreshBreaks = useCallback(() => {
    if (!examId) return;
    staffApi
      .getBreaks(examId)
      .then(({ breaks, serverNow }) => {
        breakSkewRef.current = Date.parse(serverNow) - Date.now();
        setBreaks(breaks);
      })
      .catch(() => {});
  }, [examId]);
  useEffect(() => {
    refreshBreaks();
    const a = setInterval(refreshBreaks, 4000);
    const b = setInterval(() => setBreakNow(Date.now()), 1000);
    return () => {
      clearInterval(a);
      clearInterval(b);
    };
  }, [refreshBreaks]);
  async function decideBreak(id, approve) {
    try {
      if (approve) await staffApi.approveBreak(id);
      else await staffApi.denyBreak(id);
      refreshBreaks();
    } catch (err) {
      setError(err.message);
      refreshBreaks();
    }
  }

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
      await staffApi.resolveEvent(eventId, resolution);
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
    navigate("/staff/login");
  }

  if (!staff) return null;

  const activeExam = exams.find((e) => e.id === examId);
  const openFlags = events.filter((e) => e.status === "open");
  const contested = events.filter((e) => e.status === "contested");
  // Counts above stay whole-exam even while filtered — filtering the
  // feed is a viewing convenience, not a different exam state, so
  // "0 in progress · 100 open flags" shouldn't change just because one
  // student's alerts are isolated on screen.
  // Speech alerts ("Sustained speech detected", "Said something exam-relevant") stay
  // in the feed, each with its voice clip, a player and a download link when a clip exists.
  // A back-camera warning is shown too; the other camera / face-check lines are minor.
  const isMinor = (e) => MINOR_EVENT_TYPES.has(e.event_type) && !(e.event_type === "camera_used" && e.severity !== "info");
  const shownEvents = showMinor ? events : events.filter((e) => !isMinor(e));
  const isNetworkAffected = (e) => !!e.network_context && e.severity !== "info";
  const networkCount = events.filter(isNetworkAffected).length;
  const byStudent = feedFilter ? shownEvents.filter((e) => e.matric_number === feedFilter.matricNumber) : shownEvents;
  const visibleEvents = networkOnly ? events.filter((e) => isNetworkAffected(e) && (!feedFilter || e.matric_number === feedFilter.matricNumber)) : byStudent;

  function openAddTime(target) {
    setTimeForm({ minutes: 10, reason: "" });
    setTimeError(null);
    setTimeTarget(target);
  }
  async function submitAddTime(ev) {
    ev.preventDefault();
    setTimeBusy(true);
    setTimeError(null);
    try {
      const body = { minutes: Number(timeForm.minutes), reason: timeForm.reason };
      if (timeTarget.scope === "everyone") {
        const out = await staffApi.addTimeToExam(examId, body);
        setTimeNote(`Added ${out.minutes} minute${out.minutes === 1 ? "" : "s"} for everyone: ${out.running} running exam${out.running === 1 ? "" : "s"} updated, and anyone who starts later gets it too.`);
      } else {
        await staffApi.addTimeToStudent(timeTarget.sessionId, body);
        setTimeNote(`Added ${body.minutes} minute${body.minutes === 1 ? "" : "s"} for ${timeTarget.name}.`);
      }
      setTimeTarget(null);
      refreshRoster();
      refreshEvents();
    } catch (err) {
      setTimeError(err.message);
    } finally {
      setTimeBusy(false);
    }
  }

  function openReinstate(sessionId, name) {
    setReinstateForm({ reason: "", extraMinutes: 0, resetStrikes: true });
    setReinstateError(null);
    setReinstateTarget({ sessionId, name });
  }
  async function submitReinstate(ev) {
    ev.preventDefault();
    setReinstateBusy(true);
    setReinstateError(null);
    try {
      await staffApi.reinstateSession(reinstateTarget.sessionId, {
        reason: reinstateForm.reason,
        extraMinutes: Number(reinstateForm.extraMinutes) || 0,
        resetStrikes: reinstateForm.resetStrikes,
      });
      setReinstateTarget(null);
      setCardTarget(null);
      refreshRoster();
      refreshEvents();
    } catch (err) {
      setReinstateError(err.message);
    } finally {
      setReinstateBusy(false);
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          {exams.length > 1 ? (
            <select value={examId || ""} onChange={(e) => setExamId(e.target.value)}>
              {exams.map((ex) => (
                <option key={ex.id} value={ex.id}>
                  {ex.unread_chat && ex.id !== examId ? "● " : ""}
                  {ex.code} — {ex.title}
                </option>
              ))}
            </select>
          ) : (
            <span className="dash-exam-name mono">
              {activeExam ? `${activeExam.code} — ${activeExam.title}` : "No exams yet"}
            </span>
          )}
          {/* Unread co-invigilator chat dot (see DECISIONS.md "Chat
              unread indicators") — only for exams other than the one
              already open, since opening one marks it read. A <select>
              can't style individual options, so this sits next to it. */}
          {exams.some((ex) => ex.unread_chat && ex.id !== examId) && (
            <span
              title="Unread co-invigilator chat on another exam"
              style={{ color: "var(--flag, #c0392b)", fontSize: 12, marginLeft: -4 }}
            >
              ●
            </span>
          )}
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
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
          <div className="row" style={{ gap: 8, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
            <button className="btn" onClick={() => openAddTime({ scope: "everyone" })}>Add time for everyone</button>
            {timeNote && <span className="dash-sub">{timeNote}</span>}
          </div>
          {breaks.length > 0 && (
            <div className="card" style={{ padding: 12, marginBottom: 12, display: "grid", gap: 8 }}>
              <span className="eyebrow">Break requests</span>
              {breaks.map((b) => {
                const left = b.approved_until ? Date.parse(b.approved_until) - (breakNow + breakSkewRef.current) : null;
                const mm = left == null ? null : Math.max(0, Math.ceil(left / 1000));
                return (
                  <div key={b.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
                    <span style={{ flex: 1, minWidth: 200 }}>
                      <strong>{b.full_name}</strong> <span className="mono">{b.matric_number}</span>
                      {b.status === "pending"
                        ? ` asks for ${b.minutes} min (break ${Number(b.used) + 1} of 2)`
                        : ` is on a ${b.minutes}-minute break · ${Math.floor(mm / 60)}:${String(mm % 60).padStart(2, "0")} left · proctoring paused`}
                    </span>
                    {b.status === "pending" && (
                      <>
                        <button className="btn primary" onClick={() => decideBreak(b.id, true)}>Approve</button>
                        <button className="btn" onClick={() => decideBreak(b.id, false)}>Decline</button>
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}
          <div className="tile-grid">
            {roster.map((r) => (
              <div key={r.matric_number} className={`d-tile status-${r.integrity_status || "clean"}`}>
                <div className="d-tile-img">
                  {r.face_snapshot ? (
                    // face_snapshot_url is a short-lived Supabase Storage
                    // signed URL from GET /staff/exam/:examId/roster (see
                    // server/src/routes/staff.js). /uploads fallback is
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
                  {Number(r.reinstated_count) > 0 && <span className="chip-plain" style={{ marginTop: 4 }}>reinstated {r.reinstated_count}×</span>}
                  {r.session_id && r.status === "auto_submitted" && (
                    <button className="btn primary" style={{ marginTop: 6 }} onClick={() => openReinstate(r.session_id, r.full_name)}>
                      Reinstate exam
                    </button>
                  )}
                  {r.session_id && r.status === "in_progress" && (
                    <button className="btn" style={{ marginTop: 6 }} onClick={() => openAddTime({ scope: "student", sessionId: r.session_id, name: r.full_name })}>
                      Add time
                    </button>
                  )}
                  {r.session_id && (
                    <div className="row" style={{ gap: 6, marginTop: 6 }}>
                      <button
                        className="btn watch-btn"
                        onClick={() => setLiveTarget({ sessionId: r.session_id, name: r.full_name })}
                      >
                        Watch live
                      </button>
                      <button
                        className="btn"
                        onClick={() => setChatTarget({ sessionId: r.session_id, name: r.full_name })}
                      >
                        Chat{r.unread_session_chat ? " ●" : ""}
                      </button>
                      <button
                        type="button"
                        className={`btn icon-btn feed-filter-btn ${feedFilter?.matricNumber === r.matric_number ? "active" : ""}`}
                        title={feedFilter?.matricNumber === r.matric_number ? "Showing only this student — click to show everyone" : "Show only this student's alerts"}
                        onClick={() => toggleFeedFilter(r.matric_number, r.full_name)}
                      >
                        {/* Funnel/filter glyph — kept as inline SVG rather than an
                            icon font so this page doesn't pick up a new dependency
                            for one small button. */}
                        <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                          <path d="M2 3h12l-4.5 5.2V13l-3 1.5V8.2L2 3z" />
                        </svg>
                      </button>
                    </div>
                  )}
                </div>
              </div>
            ))}
          </div>
        </section>

        <aside className="dash-feed">
          <h2>Alert feed</h2>
          <label className="dash-sub" style={{ display: "flex", gap: 6, alignItems: "center", margin: "0 0 8px" }}>
            <input type="checkbox" checked={showMinor} onChange={(ev) => setShowMinor(ev.target.checked)} />
            Show minor events
          </label>
          <label className="dash-sub" style={{ display: "flex", gap: 6, alignItems: "center", margin: "0 0 8px" }}>
            <input type="checkbox" checked={networkOnly} onChange={(ev) => setNetworkOnly(ev.target.checked)} />
            Network-affected only ({networkCount})
          </label>
          {feedFilter && (
            <button type="button" className="feed-filter-pill" onClick={() => setFeedFilter(null)}>
              Showing: {feedFilter.fullName} <span className="feed-filter-pill-x">✕</span>
            </button>
          )}
          <div className="feed-list">
            {visibleEvents.length === 0 && (
              <p className="dash-sub">{feedFilter ? `No alerts yet for ${feedFilter.fullName}.` : "No alerts yet."}</p>
            )}
            {visibleEvents.map((e) => (
              <div
                key={e.id}
                className={`feed-row severity-${e.severity} clickable`}
                onClick={() => openStudentCard(e.matric_number)}
                title={`View ${e.full_name}'s card`}
              >
                <div className="feed-row-top">
                  <span className="feed-name">{e.full_name}</span>
                  <span className="mono feed-time">{timeAgo(e.occurred_at)}</span>
                </div>
                <div className="feed-type">{eventLabel(e.event_type)}</div>
                {e.detail && <div className="feed-detail">{e.detail}</div>}
                {e.network_context && NETWORK_CONTEXT_LABEL[e.network_context] && (
                  <div className="feed-network-note">⚠ {NETWORK_CONTEXT_LABEL[e.network_context]}</div>
                )}
                {e.clip_url && (
                  // Only present for a voice_detected event captured while
                  // the exam was in 'record_clip' mode (see DECISIONS.md
                  // "Proctoring: voice detection", Stage 4) — a private,
                  // short-lived signed URL, never a bare storage path.
                  // stopPropagation so pressing play/scrubbing doesn't also
                  // pop up the student card underneath it.
                  e.clip_kind === "audio" ? (
                    <div onClick={(ev) => ev.stopPropagation()}>
                      <div className="dash-sub" style={{ margin: "6px 0 2px" }}>Voice clip</div>
                      <audio className="feed-clip" controls preload="none" src={e.clip_url}>
                        Your browser does not support inline audio playback.
                      </audio>
                      <a href={e.clip_url} download={`voice-clip-${e.id}.wav`} className="dash-sub">Download voice clip</a>
                    </div>
                  ) : (
                    <div onClick={(ev) => ev.stopPropagation()}>
                      <div className="dash-sub" style={{ margin: "6px 0 2px" }}>Image</div>
                      <a href={e.clip_url} target="_blank" rel="noreferrer">
                        <img src={e.clip_url} alt="Evidence snapshot" style={{ width: "100%", maxWidth: 220, borderRadius: 6, display: "block" }} />
                      </a>
                      <a href={e.clip_url} download={`snapshot-${e.id}.jpg`} className="dash-sub">Download image</a>
                    </div>
                  )
                )}
                {e.event_type === "chat_message" && (
                  <button
                    type="button"
                    className="btn"
                    style={{ marginTop: 6 }}
                    onClick={(ev) => {
                      ev.stopPropagation();
                      setChatTarget({ sessionId: e.session_id, name: e.full_name });
                    }}
                  >
                    Reply
                  </button>
                )}
                {e.status === "contested" && (
                  <div className="feed-contest" onClick={(ev) => ev.stopPropagation()}>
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

      {cardTarget && (
        // Same student card content as a Monitoring wall tile — photo,
        // name/matric, chips, and the three actions (Watch live, Chat,
        // filter) — popped up from clicking an alert in the feed instead
        // of scrolling the wall to find that tile (see DECISIONS.md
        // "Alert feed: click an alert to pop up that student's card").
        // Each action below both performs itself AND closes this popup,
        // rather than leaving it stacked behind whichever modal (or the
        // filtered feed) it just opened.
        <div className="live-modal-backdrop" onClick={() => setCardTarget(null)}>
          <div className="live-modal student-card-modal" onClick={(e) => e.stopPropagation()}>
            <div className="live-modal-head">
              <span>{cardTarget.full_name}</span>
              <button className="btn" onClick={() => setCardTarget(null)}>
                Close
              </button>
            </div>
            <div className="student-card-body">
              <div className="d-tile-img">
                {cardTarget.face_snapshot ? (
                  <img src={cardTarget.face_snapshot_url || `/uploads/${cardTarget.face_snapshot}`} alt={cardTarget.full_name} />
                ) : (
                  <div className="d-tile-empty">No snapshot yet</div>
                )}
              </div>
              <span className="d-tile-matric mono">{cardTarget.matric_number}</span>
              <div className="d-tile-chips">
                <span className={`chip ${cardTarget.integrity_status === "clean" ? "ok" : cardTarget.integrity_status === "watch" ? "warn" : "flag"}`}>
                  {cardTarget.integrity_status || "clean"}
                </span>
                <span className="chip-plain">{cardTarget.status || "not joined"}</span>
              </div>
              <span className="d-tile-time mono">Last seen {timeAgo(cardTarget.face_captured_at)}</span>
              {cardTarget.session_id && cardTarget.status === "in_progress" && (
                <button className="btn" style={{ marginTop: 10 }} onClick={() => { openAddTime({ scope: "student", sessionId: cardTarget.session_id, name: cardTarget.full_name }); setCardTarget(null); }}>
                  Add time
                </button>
              )}
              {cardTarget.session_id && cardTarget.status === "auto_submitted" && (
                <button className="btn primary" style={{ marginTop: 10 }} onClick={() => { openReinstate(cardTarget.session_id, cardTarget.full_name); setCardTarget(null); }}>
                  Reinstate exam
                </button>
              )}
              {cardTarget.session_id ? (
                <div className="row" style={{ gap: 6, marginTop: 10 }}>
                  <button
                    className="btn watch-btn"
                    onClick={() => {
                      setLiveTarget({ sessionId: cardTarget.session_id, name: cardTarget.full_name });
                      setCardTarget(null);
                    }}
                  >
                    Watch live
                  </button>
                  <button
                    className="btn"
                    onClick={() => {
                      setChatTarget({ sessionId: cardTarget.session_id, name: cardTarget.full_name });
                      setCardTarget(null);
                    }}
                  >
                    Chat{cardTarget.unread_session_chat ? " ●" : ""}
                  </button>
                  <button
                    type="button"
                    className={`btn icon-btn feed-filter-btn ${feedFilter?.matricNumber === cardTarget.matric_number ? "active" : ""}`}
                    title="Show only this student's alerts"
                    onClick={() => {
                      toggleFeedFilter(cardTarget.matric_number, cardTarget.full_name);
                      setCardTarget(null);
                    }}
                  >
                    <svg viewBox="0 0 16 16" width="13" height="13" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M2 3h12l-4.5 5.2V13l-3 1.5V8.2L2 3z" />
                    </svg>
                  </button>
                </div>
              ) : (
                <p className="dash-sub" style={{ marginTop: 10 }}>Not joined yet — no live session to watch or chat with.</p>
              )}
            </div>
          </div>
        </div>
      )}

      {timeTarget && (
        <div className="live-modal-backdrop" onClick={() => !timeBusy && setTimeTarget(null)}>
          <form className="live-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitAddTime} style={{ maxWidth: 440 }}>
            <div className="live-modal-head">
              <span>{timeTarget.scope === "everyone" ? "Add time for everyone" : `Add time for ${timeTarget.name}`}</span>
              <button type="button" className="btn" disabled={timeBusy} onClick={() => setTimeTarget(null)}>Close</button>
            </div>
            <div className="live-modal-body" style={{ display: "grid", gap: 10 }}>
              <p className="dash-sub" style={{ margin: 0 }}>
                {timeTarget.scope === "everyone"
                  ? "Every running exam gets the minutes, and students who start later in the sitting get them too. "
                  : "This student's clock goes up. "}
                Their timer updates within about 15 seconds. It can run past the exam window's closing time. Your name and reason are recorded.
              </p>
              {timeError && <div className="error-box">{timeError}</div>}
              <div className="row" style={{ gap: 6, flexWrap: "wrap" }}>
                {[5, 10, 15, 30].map((m) => (
                  <button type="button" key={m} className={`btn ${Number(timeForm.minutes) === m ? "primary" : ""}`} onClick={() => setTimeForm({ ...timeForm, minutes: m })}>+{m} min</button>
                ))}
              </div>
              <label className="mini-label">
                Minutes to add (1–180)
                <input type="number" min="1" max="180" required value={timeForm.minutes} onChange={(e) => setTimeForm({ ...timeForm, minutes: e.target.value })} />
              </label>
              <label className="mini-label">
                Reason (required)
                <textarea rows={2} required maxLength={300} value={timeForm.reason} placeholder="e.g. Power cut in the hall, lost 10 minutes"
                  onChange={(e) => setTimeForm({ ...timeForm, reason: e.target.value })} />
              </label>
              <button className="btn primary" type="submit" disabled={timeBusy || timeForm.reason.trim().length < 5 || !(Number(timeForm.minutes) >= 1)}>
                {timeBusy ? "Adding…" : "Add time"}
              </button>
            </div>
          </form>
        </div>
      )}

      {reinstateTarget && (
        <div className="live-modal-backdrop" onClick={() => !reinstateBusy && setReinstateTarget(null)}>
          <form className="live-modal" onClick={(e) => e.stopPropagation()} onSubmit={submitReinstate} style={{ maxWidth: 480 }}>
            <div className="live-modal-head">
              <span>Reinstate {reinstateTarget.name}'s exam</span>
              <button type="button" className="btn" disabled={reinstateBusy} onClick={() => setReinstateTarget(null)}>Close</button>
            </div>
            <div className="live-modal-body" style={{ display: "grid", gap: 10 }}>
              <p className="dash-sub" style={{ margin: 0 }}>
                The exam reopens with the time the student had left when it ended, and their answers are kept. They reopen the
                exam from their portal or link and share their screen and camera again. This is recorded with your name and reason.
              </p>
              {reinstateError && <div className="error-box">{reinstateError}</div>}
              <label className="mini-label">
                Reason (required)
                <textarea rows={3} required maxLength={500} value={reinstateForm.reason} placeholder="e.g. Network dropped, confirmed with the student by phone"
                  onChange={(e) => setReinstateForm({ ...reinstateForm, reason: e.target.value })} />
              </label>
              <label className="mini-label">
                Extra minutes (optional)
                <input type="number" min="0" max="120" value={reinstateForm.extraMinutes}
                  onChange={(e) => setReinstateForm({ ...reinstateForm, extraMinutes: e.target.value })} />
              </label>
              <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                <input type="checkbox" checked={reinstateForm.resetStrikes} onChange={(e) => setReinstateForm({ ...reinstateForm, resetStrikes: e.target.checked })} />
                Reset the strike counts (the violation records stay as evidence)
              </label>
              <button className="btn primary" type="submit" disabled={reinstateBusy || reinstateForm.reason.trim().length < 5}>
                {reinstateBusy ? "Reinstating…" : "Reinstate exam"}
              </button>
            </div>
          </form>
        </div>
      )}

      {chatTarget && (
        <div className="live-modal-backdrop" onClick={() => setChatTarget(null)}>
          <div className="live-modal" onClick={(e) => e.stopPropagation()} style={{ maxWidth: 480 }}>
            <div className="live-modal-head">
              <span>Chat with {chatTarget.name}</span>
              <button className="btn" onClick={() => setChatTarget(null)}>
                Close
              </button>
            </div>
            <div className="live-modal-body" style={{ display: "block" }}>
              <InvigilatorSessionChat sessionId={chatTarget.sessionId} />
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
