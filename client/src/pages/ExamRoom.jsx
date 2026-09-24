import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import IntegrityBadge from "../components/IntegrityBadge.jsx";
import QuestionNav from "../components/QuestionNav.jsx";
import MyFlags from "../components/MyFlags.jsx";
import McqQuestion from "../components/McqQuestion.jsx";
import EssayQuestion from "../components/EssayQuestion.jsx";
import ProctorRuntime from "../components/ProctorRuntime.jsx";
import { api } from "../lib/api.js";
import { useCountdown, formatMs } from "../lib/useCountdown.js";
import { flush, queueLength } from "../lib/offlineQueue.js";
import "./ExamRoom.css";

// Two things are mandatory for the whole exam, not just checked once at
// the start: sharing the ENTIRE screen (not a window/tab — see
// isEntireScreen below), and staying in fullscreen. Breaking either one
// triggers the same blocking overlay. Two numbers govern the grace
// period once broken: a 3-minute "penalty" delay during which resuming
// is blocked outright (so breaking compliance and instantly fixing it
// isn't free), and a 5-minute hard ceiling after which the exam
// auto-submits whatever's answered, same as running out of time.
const RESUME_DELAY_MS = 3 * 60 * 1000;
const COMPLIANCE_GRACE_MS = 5 * 60 * 1000;

// A web page can hint which capture surface the browser's share picker
// preselects (see displaySurface below) but can never force the choice —
// no browser API allows that. What it CAN do is reject the stream after
// the fact if the student picked "Window" or "Chrome Tab" instead of
// "Entire Screen", which is what this checks. `undefined` means the
// browser doesn't report this at all (some older/non-Chrome browsers) —
// treated as pass, since failing closed there would block a student for
// something outside their control; an info-level event is logged instead
// so it's visible, not silently ignored.
function isEntireScreen(stream) {
  const track = stream?.getVideoTracks?.()[0];
  const surface = track?.getSettings?.().displaySurface;
  return { ok: surface === "monitor" || surface === undefined, surface };
}

function isAnswered(q) {
  if (q.type === "mcq") return !!q.answer?.selected_option_id;
  const hasText = (q.answer?.typed_text || "").trim().length > 0;
  const hasPages = (q.pages || []).length > 0;
  return hasText || hasPages;
}

export default function ExamRoom() {
  const { sessionId } = useParams();
  const navigate = useNavigate();

  const [data, setData] = useState(null); // { exam, session, questions }
  const [loadError, setLoadError] = useState(null);
  const [current, setCurrent] = useState(0);
  const [integrityStatus, setIntegrityStatus] = useState("clean");
  const [gated, setGated] = useState(true);
  const [gateError, setGateError] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const faceStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const [streamsReady, setStreamsReady] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [pendingSync, setPendingSync] = useState(0);

  // Compliance enforcement (see constants above). Two independent flags —
  // either one being true blocks the exam. violationSince is when the
  // FIRST of the two broke, and drives one shared countdown; it's
  // cleared only once both flags are false again.
  const [screenShareBroken, setScreenShareBroken] = useState(false);
  const [fullscreenBroken, setFullscreenBroken] = useState(false);
  const [violationSince, setViolationSince] = useState(null);
  const [violationNow, setViolationNow] = useState(() => Date.now());
  const [resumeError, setResumeError] = useState(null);
  const [resuming, setResuming] = useState(false);
  const submittedRef = useRef(false);
  const violationTimeoutFiredRef = useRef(false);
  // Fullscreen entry at the exam's start is still best-effort (some
  // browser/OS combos block it outright) — this only starts enforcing
  // "stay in fullscreen" once it's confirmed the student actually got
  // there at least once, so nobody's penalized for something the
  // browser itself never allowed.
  const hasEnteredFullscreenRef = useRef(false);

  const blocked = screenShareBroken || fullscreenBroken;
  useEffect(() => {
    if (blocked) {
      setViolationSince((prev) => prev ?? Date.now());
    } else {
      setViolationSince(null);
      violationTimeoutFiredRef.current = false;
    }
  }, [blocked]);

  useEffect(() => {
    let cancelled = false;
    api
      .getExam(sessionId)
      .then(({ exam, session, questions }) => {
        if (cancelled) return;
        if (!session.started_at) {
          navigate(`/session/${sessionId}/device-check`);
          return;
        }
        if (session.status === "submitted" || session.status === "auto_submitted") {
          navigate(`/session/${sessionId}/submitted`);
          return;
        }
        setData({ exam, session, questions });
        setIntegrityStatus(session.integrity_status);
      })
      .catch((err) => setLoadError(err.message));
    return () => {
      cancelled = true;
    };
  }, [sessionId, navigate]);

  useEffect(() => {
    return () => {
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const doSubmit = useCallback(
    async (auto) => {
      // Multiple independent timers (the exam deadline, the compliance
      // grace period) can fire near-simultaneously — guard so only the
      // first one actually submits.
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      try {
        await api.submit(sessionId, auto);
      } finally {
        faceStreamRef.current?.getTracks().forEach((t) => t.stop());
        screenStreamRef.current?.getTracks().forEach((t) => t.stop());
        navigate(`/session/${sessionId}/submitted`);
      }
    },
    [sessionId, navigate]
  );

  const onElapsed = useCallback(() => doSubmit(true), [doSubmit]);
  const msLeft = useCountdown(data?.session?.deadline_at, onElapsed);

  // Blocking overlay + grace-period countdown once compliance breaks.
  // The overlay itself (rendered below) is what actually prevents
  // interaction — this effect only owns the ticking clock and the
  // hard cutoff.
  useEffect(() => {
    if (!violationSince) return;
    const id = setInterval(() => setViolationNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [violationSince]);

  useEffect(() => {
    if (!violationSince || violationTimeoutFiredRef.current) return;
    if (violationNow - violationSince >= COMPLIANCE_GRACE_MS) {
      violationTimeoutFiredRef.current = true;
      const reasons = [screenShareBroken && "screen sharing", fullscreenBroken && "fullscreen"].filter(Boolean).join(" and ");
      // Distinct from the generic "time's up" auto-submit — the examiner
      // dashboard's alert feed should be able to tell these apart, even
      // though the student-facing Submitted page shows the same message
      // for both (see DECISIONS.md).
      api
        .proctorEvent(sessionId, "compliance_timeout", "flag", `${reasons} not restored within 5 minutes — exam auto-submitted`)
        .catch(() => {})
        .finally(() => doSubmit(true));
    }
  }, [violationSince, violationNow, screenShareBroken, fullscreenBroken, sessionId, doSubmit]);

  const handleScreenShareEnded = useCallback(() => {
    setScreenShareBroken(true);
    setResumeError(null);
  }, []);

  const handleFullscreenEntered = useCallback(() => {
    hasEnteredFullscreenRef.current = true;
    setFullscreenBroken(false);
  }, []);

  const handleFullscreenExited = useCallback(() => {
    if (!hasEnteredFullscreenRef.current) return; // never engaged — don't penalize what the browser itself blocked
    setFullscreenBroken(true);
    setResumeError(null);
  }, []);

  async function resumeCompliance() {
    setResuming(true);
    setResumeError(null);
    try {
      if (fullscreenBroken && !document.fullscreenElement) {
        // Must run before any await below — browsers only honor
        // requestFullscreen() inside the synchronous part of a user
        // gesture (this button's click handler), not after one.
        await document.documentElement.requestFullscreen();
        hasEnteredFullscreenRef.current = true;
        setFullscreenBroken(false);
      }
      if (screenShareBroken) {
        const screen = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: "monitor" }, // hints the browser's picker toward "Entire screen"
        });
        const { ok, surface } = isEntireScreen(screen);
        if (!ok) {
          screen.getTracks().forEach((t) => t.stop());
          throw new Error(`Please share your Entire Screen, not a ${surface === "window" ? "window" : "tab"}.`);
        }
        screenStreamRef.current?.getTracks().forEach((t) => t.stop());
        screenStreamRef.current = screen;
        setScreenShareBroken(false);
        api.proctorEvent(sessionId, "screen_share_resumed", "info", "Screen sharing resumed").catch(() => {});
        if (surface === undefined) {
          api
            .proctorEvent(
              sessionId,
              "capture_surface_unknown",
              "info",
              "Browser did not report capture surface type on resume — entire-screen requirement could not be verified"
            )
            .catch(() => {});
        }
      }
    } catch (err) {
      setResumeError(err?.message || "Compliance wasn't restored — try again.");
    } finally {
      setResuming(false);
    }
  }

  const violationElapsed = violationSince ? violationNow - violationSince : 0;
  const resumeAllowed = violationElapsed >= RESUME_DELAY_MS;
  const violationMsLeft = Math.max(0, COMPLIANCE_GRACE_MS - violationElapsed);

  // Network resilience: heartbeat keeps the server's connection_status
  // fresh (see the sweep in index.js), and every tick also tries to
  // flush anything the offline queue picked up while a save failed.
  useEffect(() => {
    if (!streamsReady) return;
    const handlers = {
      typed: api.saveTyped,
      mcq: api.saveMcq,
      event: api.proctorEvent,
    };
    async function tick() {
      try {
        await api.heartbeat(sessionId);
        setIsOffline(false);
      } catch {
        setIsOffline(true);
      }
      await flush(sessionId, handlers, setPendingSync);
      setPendingSync(queueLength(sessionId));
    }
    tick();
    const id = setInterval(tick, 15000);
    window.addEventListener("online", tick);
    return () => {
      clearInterval(id);
      window.removeEventListener("online", tick);
    };
  }, [streamsReady, sessionId]);

  async function beginMonitoring() {
    setGateError(null);
    try {
      // Honors whichever camera the student picked on the device-check
      // step (built-in, USB webcam, or a virtual camera like iVCam/
      // DroidCam/OBS) rather than always grabbing the browser's default.
      const selectedCameraId = sessionStorage.getItem("invigil:camera:" + sessionId);
      let face;
      try {
        face = await navigator.mediaDevices.getUserMedia({
          video: selectedCameraId ? { deviceId: { exact: selectedCameraId } } : true,
          audio: true,
        });
      } catch (err) {
        // The chosen camera (often a virtual one like iVCam) may have
        // gone away between the device-check step and now — fall back
        // to the browser's default rather than hard-failing the whole
        // gate over a stale device id.
        if (selectedCameraId && err?.name === "OverconstrainedError") {
          face = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
        } else {
          throw err;
        }
      }
      const screen = await navigator.mediaDevices.getDisplayMedia({
        video: { displaySurface: "monitor" }, // hints the browser's picker toward "Entire screen"
      });
      const { ok, surface } = isEntireScreen(screen);
      if (!ok) {
        face.getTracks().forEach((t) => t.stop());
        screen.getTracks().forEach((t) => t.stop());
        setGateError(
          `You shared a ${surface === "window" ? "window" : "browser tab"}, not your entire screen. This exam requires your whole screen to be visible — try again and choose "Entire Screen".`
        );
        return;
      }
      if (surface === undefined) {
        api
          .proctorEvent(
            sessionId,
            "capture_surface_unknown",
            "info",
            "Browser did not report capture surface type at exam start — entire-screen requirement could not be verified"
          )
          .catch(() => {});
      }
      faceStreamRef.current = face;
      screenStreamRef.current = screen;
      try {
        await document.documentElement.requestFullscreen?.();
        hasEnteredFullscreenRef.current = true;
      } catch {
        // Fullscreen is best-effort — some browsers/OS combos block it; if
        // it never engages here, the "stay in fullscreen" rule below
        // never activates either (see hasEnteredFullscreenRef).
      }
      setStreamsReady(true);
      setGated(false);
    } catch {
      setGateError(
        "Invigil needs your camera and full screen shared to begin. Allow both, then try again."
      );
    }
  }

  function onAnswerSaved(questionId, patch) {
    setData((prev) => ({
      ...prev,
      questions: prev.questions.map((q) =>
        q.id === questionId ? { ...q, answer: { ...q.answer, ...patch } } : q
      ),
    }));
  }

  if (loadError) {
    return <div className="exam-error">Couldn't load this exam: {loadError}</div>;
  }
  if (!data) {
    return <div className="exam-error">Loading exam…</div>;
  }

  const { exam, questions } = data;
  const question = questions[current];
  const unansweredCount = questions.filter((q) => !isAnswered(q)).length;
  const warningWindow = (exam.submit_warning_seconds || 300) * 1000;
  const showSubmitWarning =
    msLeft != null && msLeft <= warningWindow && unansweredCount > 0 && msLeft > 0;

  if (gated) {
    return (
      <div className="gate-shell">
        <Brand size={26} />
        <div className="card gate-card">
          <span className="eyebrow">Step 3 of 3</span>
          <h1 style={{ marginTop: 8 }}>Share your screen to begin</h1>
          <p className="onboard-lede">
            Your {exam.duration_minutes}-minute timer starts the moment you share — there's no
            pause once it's running.
          </p>
          {gateError && <div className="error-box">{gateError}</div>}
          <button className="btn primary" onClick={beginMonitoring}>
            Share screen &amp; start timer
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="exam-shell">
      <header className="exam-header">
        <Brand size={20} />
        <div className="exam-header-mid">
          <span className="exam-title">{exam.title}</span>
          <span className="exam-subject mono">{exam.subject}</span>
        </div>
        <div className="exam-header-right">
          <IntegrityBadge status={integrityStatus} />
          <div className={`timer ${msLeft != null && msLeft < 120000 ? "urgent" : ""}`}>
            {formatMs(msLeft)}
          </div>
        </div>
      </header>

      {(isOffline || pendingSync > 0) && (
        <div className="submit-warning offline-warning">
          {isOffline
            ? "You're offline — your answers are saved on this device and will sync automatically once you're back online."
            : `Reconnected — syncing ${pendingSync} saved change${pendingSync === 1 ? "" : "s"}…`}
        </div>
      )}

      {showSubmitWarning && (
        <div className="submit-warning">
          {formatMs(msLeft)} left — {unansweredCount} question{unansweredCount === 1 ? "" : "s"}{" "}
          still unanswered. Anything unfinished submits as-is when the timer hits zero.
        </div>
      )}

      <div className="exam-body">
        <aside className="exam-side">
          <QuestionNav questions={questions} current={current} onSelect={setCurrent} />
          <MyFlags sessionId={sessionId} refreshKey={integrityStatus} />
          <button
            className="btn primary submit-btn"
            onClick={() => {
              if (window.confirm("Submit now? You won't be able to change any answers after this.")) {
                doSubmit(false);
              }
            }}
            disabled={submitting}
          >
            {submitting ? "Submitting…" : "Submit exam"}
          </button>
        </aside>

        <main className="exam-main">
          <div className="question-head">
            <span className="mono question-tag">
              QUESTION {current + 1} OF {questions.length} · {question.type === "mcq" ? "MCQ" : "ESSAY"} ·{" "}
              {question.points} PT{question.points === 1 ? "" : "S"}
            </span>
            <p className="question-prompt">{question.prompt}</p>
          </div>

          {question.type === "mcq" ? (
            <McqQuestion
              sessionId={sessionId}
              question={question}
              locked={false}
              onSaved={(a) => onAnswerSaved(question.id, a)}
            />
          ) : (
            <EssayQuestion
              key={question.id}
              sessionId={sessionId}
              question={question}
              locked={false}
              onSaved={(a) => onAnswerSaved(question.id, a)}
            />
          )}

          <div className="question-footer">
            <button
              className="btn"
              onClick={() => setCurrent((c) => Math.max(0, c - 1))}
              disabled={current === 0}
            >
              Previous
            </button>
            <button
              className="btn"
              onClick={() => setCurrent((c) => Math.min(questions.length - 1, c + 1))}
              disabled={current === questions.length - 1}
            >
              Next
            </button>
          </div>
        </main>
      </div>

      {streamsReady && (
        <ProctorRuntime
          sessionId={sessionId}
          faceStream={faceStreamRef.current}
          screenStream={screenStreamRef.current}
          onIntegrityChange={setIntegrityStatus}
          onScreenShareEnded={handleScreenShareEnded}
          onFullscreenEntered={handleFullscreenEntered}
          onFullscreenExited={handleFullscreenExited}
        />
      )}

      {blocked && (
        <div className="screen-lost-overlay">
          <div className="card screen-lost-card">
            <span className="eyebrow" style={{ color: "var(--flag)" }}>
              {screenShareBroken && fullscreenBroken
                ? "Screen sharing stopped and you left fullscreen"
                : screenShareBroken
                ? "Screen sharing stopped"
                : "You left fullscreen"}
            </span>
            <h1 style={{ marginTop: 8 }}>This exam requires your whole screen visible, the whole time</h1>
            <p className="onboard-lede">
              Your timer is still running. Fix the issue below to keep answering — if it isn't
              resolved within the window below, this exam will submit automatically with whatever
              you've answered so far.
            </p>
            <div className="screen-lost-countdown mono">
              {resumeAllowed
                ? `Auto-submits in ${formatMs(violationMsLeft)}`
                : `You may resume in ${formatMs(RESUME_DELAY_MS - violationElapsed)} · auto-submits in ${formatMs(violationMsLeft)}`}
            </div>
            {resumeError && <div className="error-box">{resumeError}</div>}
            <button className="btn primary" disabled={!resumeAllowed || resuming} onClick={resumeCompliance}>
              {resuming
                ? "Waiting…"
                : !resumeAllowed
                ? "Resuming isn't available yet"
                : screenShareBroken && fullscreenBroken
                ? "Re-enter fullscreen & resume sharing"
                : screenShareBroken
                ? "Resume screen sharing"
                : "Re-enter fullscreen"}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
