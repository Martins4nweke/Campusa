import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import IntegrityBadge from "../components/IntegrityBadge.jsx";
import QuestionNav from "../components/QuestionNav.jsx";
import MyFlags from "../components/MyFlags.jsx";
import StudentSessionChat from "../components/StudentSessionChat.jsx";
import McqQuestion from "../components/McqQuestion.jsx";
import EssayQuestion from "../components/EssayQuestion.jsx";
import ProctorRuntime from "../components/ProctorRuntime.jsx";
import FaceRecheck from "../components/FaceRecheck.jsx";
import { api } from "../lib/api.js";
import { setSharedFaceStream } from "../lib/proctorShared.js";
import { openFaceCamera, describeCamera, isPhoneOrTablet, stopStream, FACE_CHECK_KEY } from "../lib/cameraSetup.js";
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
// Changed 2026-10-08 (agreed with Uchay): leaving fullscreen (or stopping the
// screen share) locks the screen at once, with no warning first, for 2 minutes.
const RESUME_DELAY_MS = 2 * 60 * 1000;
const COMPLIANCE_GRACE_MS = 5 * 60 * 1000;

// Display-only — must match GAZE_LOCKOUT_AFTER in server/src/routes/
// proctor.js, which is the actual, authoritative enforcement (the
// server counts violations and decides the lockout, this constant only
// affects the wording of the on-screen "warning X of Y" toast).
const GAZE_LOCKOUT_AFTER = 3;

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

  // Scratch/Standard working mode and permission breaks (Stage 4).
  const [workMode, setWorkMode] = useState("standard"); // 'standard' | 'scratch'
  const [scratchSide, setScratchSide] = useState(null); // 'left' | 'right', fixed once chosen
  const [sidePick, setSidePick] = useState(null); // open dialog: the side currently highlighted
  const [modeError, setModeError] = useState(null);
  const [brk, setBrk] = useState(null); // server break state
  const brkSkewRef = useRef(0); // server clock minus this device's clock
  const [brkNow, setBrkNow] = useState(() => Date.now());
  const [breakDialog, setBreakDialog] = useState(false);
  const [breakMinutes, setBreakMinutes] = useState(5);
  const [breakError, setBreakError] = useState(null);
  const [breakNotice, setBreakNotice] = useState(null);
  const [breakBusy, setBreakBusy] = useState(false);
  const prevPendingRef = useRef(null);
  const onBreak = !!brk?.active;

  const faceStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const [streamsReady, setStreamsReady] = useState(false);
  const [isOffline, setIsOffline] = useState(false);
  const [timeAddedNote, setTimeAddedNote] = useState(null); // shown when a lecturer adds time during the exam
  const deadlineRef = useRef(null); // the deadline this screen is currently counting down to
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
  // Bug fix (2026-09-25, see DECISIONS.md): the native window.confirm()
  // in the Submit button below forces most browsers out of fullscreen as
  // a side effect of showing any native dialog — that was being caught by
  // the exact same listener as a real violation, flagging "fullscreen_exit"
  // and popping the "you left fullscreen" lockout overlay right on top of
  // a normal, intentional submission. This ref tells ProctorRuntime (and
  // this component's own fullscreen-exit handler) to ignore that one exit.
  const suppressFullscreenExitRef = useRef(false);

  // An approved break pauses the screen/fullscreen rules too.
  const blocked = !onBreak && (screenShareBroken || fullscreenBroken);
  useEffect(() => {
    if (blocked) {
      setViolationSince((prev) => prev ?? Date.now());
    } else {
      setViolationSince(null);
      violationTimeoutFiredRef.current = false;
    }
  }, [blocked]);

  // Gaze-shift lockout (see DECISIONS.md "Proctoring: gaze + voice
  // monitoring") — separate, simpler mechanism from the screen/
  // fullscreen compliance overlay above: it's server-timed (the exact
  // lockout length comes back from POST /proctor/:id/event, computed
  // server-side off the exam's duration), auto-lifts on its own with no
  // "resume" button, and doesn't share state with the compliance
  // tracking since the two are unrelated violations.
  const [gazeLockoutUntil, setGazeLockoutUntil] = useState(null);
  const [gazeLockoutNow, setGazeLockoutNow] = useState(() => Date.now());
  const [gazeFinal, setGazeFinal] = useState(false); // lock served: next gaze violation submits
  const [gazeWarning, setGazeWarning] = useState(null); // { strike } — a brief on-screen toast, not a block

  useEffect(() => {
    if (!gazeLockoutUntil) return;
    const id = setInterval(() => setGazeLockoutNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [gazeLockoutUntil]);

  useEffect(() => {
    if (gazeLockoutUntil && gazeLockoutNow >= gazeLockoutUntil) setGazeLockoutUntil(null);
  }, [gazeLockoutNow, gazeLockoutUntil]);

  const gazeLocked = !!gazeLockoutUntil && gazeLockoutNow < gazeLockoutUntil;
  const gazeLockoutMsLeft = gazeLockoutUntil ? Math.max(0, gazeLockoutUntil - gazeLockoutNow) : 0;

  const handleGazeLockout = useCallback((lockout) => {
    setGazeLockoutUntil(Date.now() + lockout.seconds * 1000);
    setGazeWarning(null);
    setGazeFinal(true);
  }, []);
  // Violations count only for an hour (server, routes/proctor.js): the final warning lifts an hour after the lock.
  useEffect(() => {
    if (!gazeFinal) return undefined;
    const id = setTimeout(() => setGazeFinal(false), 60 * 60 * 1000);
    return () => clearTimeout(id);
  }, [gazeFinal]);

  // Tab-switch lockout (decided 2026-09-25, see DECISIONS.md "Tab-switch
  // lockout") — same server-timed, auto-lifting mechanism as the gaze
  // lockout just above, kept as its own separate state rather than
  // merged with it: they're unrelated violations with different
  // thresholds/durations, and keeping them independent means one
  // resolving early never accidentally clears the other.
  const [tabLockoutUntil, setTabLockoutUntil] = useState(null);
  const [tabLockoutNow, setTabLockoutNow] = useState(() => Date.now());

  useEffect(() => {
    if (!tabLockoutUntil) return;
    const id = setInterval(() => setTabLockoutNow(Date.now()), 250);
    return () => clearInterval(id);
  }, [tabLockoutUntil]);

  useEffect(() => {
    if (tabLockoutUntil && tabLockoutNow >= tabLockoutUntil) setTabLockoutUntil(null);
  }, [tabLockoutNow, tabLockoutUntil]);

  const tabLocked = !!tabLockoutUntil && tabLockoutNow < tabLockoutUntil;
  const tabLockoutMsLeft = tabLockoutUntil ? Math.max(0, tabLockoutUntil - tabLockoutNow) : 0;

  // Tab/window-switch penalty: locked for `seconds` (2 minutes), then the student
  // must press Resume; if they have not resumed within `resumeWithinSeconds`
  // (5 minutes) of the violation, the exam is submitted.
  const [tabPenalty, setTabPenalty] = useState(null); // { deadlineAt }
  const [tabPenaltyNow, setTabPenaltyNow] = useState(() => Date.now());
  const tabPenaltyFiredRef = useRef(false);
  const handleTabLockout = useCallback((lockout) => {
    const now = Date.now();
    setTabLockoutUntil(now + lockout.seconds * 1000);
    setTabPenalty({ deadlineAt: now + (lockout.resumeWithinSeconds || 300) * 1000 });
    setTabPenaltyNow(now);
    tabPenaltyFiredRef.current = false;
  }, []);
  useEffect(() => {
    if (!tabPenalty) return;
    const id = setInterval(() => setTabPenaltyNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [tabPenalty]);

  // Phone detection no longer locks the screen (decided 2026-09-26, see
  // DECISIONS.md "Device + voice detection: no longer lock the screen")
  // — device_detected is still logged and shown to the invigilator, it
  // just never returns a lockout to act on here anymore. No local
  // lockout state needed for it at all now.

  const handleGazeWarning = useCallback((strike) => {
    setGazeWarning({ strike, at: Date.now() });
  }, []);

  // See the handleViolationDuringPenalty definition below (after doSubmit
  // exists) for the escalation this drives; penaltyActive itself only
  // depends on state already declared above.
  const penaltyActive = gazeLocked || tabLocked || !!tabPenalty || blocked;

  // Face re-check: after any lock ends, and after a connection that was down for
  // 30 s or more comes back, the exam stays covered until the face has been seen
  // for about 3 seconds (see components/FaceRecheck.jsx). The timer keeps running.
  const [faceRecheck, setFaceRecheck] = useState(false);
  const wasLockedRef = useRef(false);
  useEffect(() => {
    if (wasLockedRef.current && !penaltyActive && streamsReady && !submittedRef.current) setFaceRecheck(true);
    wasLockedRef.current = penaltyActive;
  }, [penaltyActive, streamsReady]);
  const offlineSinceRef = useRef(null);
  useEffect(() => {
    if (isOffline) {
      if (offlineSinceRef.current === null) offlineSinceRef.current = Date.now();
    } else if (offlineSinceRef.current !== null) {
      const downMs = Date.now() - offlineSinceRef.current;
      offlineSinceRef.current = null;
      if (downMs >= 30000 && streamsReady && !submittedRef.current) setFaceRecheck(true);
    }
  }, [isOffline, streamsReady]);
  function onFaceRecheckDone(result) {
    setFaceRecheck(false);
    const note = result.ok
      ? ["face_recheck", "Face seen for 3 seconds after a lock or reconnect"]
      : ["face_recheck_skipped", `Face re-check skipped (${result.reason})`];
    api.proctorEvent(sessionId, note[0], "info", note[1]).catch(() => {});
  }
  function onFaceRecheckNotSeen() {
    api
      .proctorEvent(sessionId, "face_recheck_failed", "warn", "No face seen for 20 s in the re-check after a lock or reconnect")
      .catch(() => {});
  }

  // Warning toast auto-dismisses on its own — it's informational, not
  // something the student needs to acknowledge.
  useEffect(() => {
    if (!gazeWarning) return;
    const id = setTimeout(() => setGazeWarning((prev) => (prev?.at === gazeWarning.at ? null : prev)), 8000);
    return () => clearTimeout(id);
  }, [gazeWarning]);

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
        deadlineRef.current = session.deadline_at ? new Date(session.deadline_at).getTime() : null;
        setIntegrityStatus(session.integrity_status);
      })
      .catch((err) => setLoadError(err.message));
    return () => {
      cancelled = true;
    };
  }, [sessionId, navigate]);

  useEffect(() => {
    return () => {
      setSharedFaceStream(null);
      faceStreamRef.current?.getTracks().forEach((t) => t.stop());
      screenStreamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const doSubmit = useCallback(
    // reason says why an auto-submit happened ("time", "tab_switch",
    // "fullscreen_exit", "gaze_away", ...) so the Submitted page can tell the
    // student the truth instead of always saying the timer ran out.
    async (auto, reason) => {
      // Multiple independent timers (the exam deadline, the compliance
      // grace period) can fire near-simultaneously — guard so only the
      // first one actually submits.
      if (submittedRef.current) return;
      submittedRef.current = true;
      setSubmitting(true);
      try {
        await api.submit(sessionId, auto);
      } finally {
        setSharedFaceStream(null);
        faceStreamRef.current?.getTracks().forEach((t) => t.stop());
        screenStreamRef.current?.getTracks().forEach((t) => t.stop());
        // replace: the exam page leaves the history, so Back can't return to it.
        navigate(`/session/${sessionId}/submitted`, { replace: true, state: { reason: auto ? reason || "auto" : "manual" } });
      }
    },
    [sessionId, navigate]
  );

  // Network-drop context (decided 2026-09-25, see DECISIONS.md
  // "Network-drop context on violations") — tracks connectivity truth
  // independent of, and faster than, the 15s heartbeat tick below: the
  // browser's own 'offline' event fires the instant the OS reports no
  // network, not on the next scheduled tick. lastOfflineAtRef marks the
  // most recent moment connectivity was known to be down (from either
  // signal); isNetworkRecentlyLost() — read fresh by ProctorRuntime at
  // the exact moment a violation is about to be reported — is true if
  // still offline right now, or was within the lookback window. Kept as
  // refs, not state, on purpose: this is read from inside a detection
  // loop's report call, not rendered, so there's no reason to trigger a
  // re-render every time it changes. Defined here (before
  // handleViolationDuringPenalty/the compliance-timeout effect below,
  // both of which reference it) rather than lower in the file, purely so
  // neither of those useCallback/useEffect dependency arrays tries to
  // read it before this line has run.
  const CONNECTIVITY_LOOKBACK_MS = 20000; // a little over one missed 15s heartbeat tick
  const lastOfflineAtRef = useRef(null);
  const isOfflineRef = useRef(false);
  useEffect(() => {
    isOfflineRef.current = isOffline;
    if (isOffline) lastOfflineAtRef.current = Date.now();
  }, [isOffline]);
  useEffect(() => {
    function markOffline() {
      lastOfflineAtRef.current = Date.now();
    }
    window.addEventListener("offline", markOffline);
    return () => window.removeEventListener("offline", markOffline);
  }, []);
  const isNetworkRecentlyLost = useCallback(() => {
    if (isOfflineRef.current) return true;
    return !!lastOfflineAtRef.current && Date.now() - lastOfflineAtRef.current < CONNECTIVITY_LOOKBACK_MS;
  }, []);

  // Penalty escalation (decided 2026-09-25, see DECISIONS.md "Continued
  // tracking during penalty lockouts"): gaze/voice/device detection keep
  // running the whole time a lockout overlay is up (ProctorRuntime no
  // longer pauses them for that) specifically so this can exist — any
  // further non-info violation caught while gazeLocked/tabLocked is
  // already true means the lockout window itself was used to do
  // something else (switch tabs again, get help), so instead of just
  // another timed lockout, the exam ends outright: logged as its own
  // flagged event (for the invigilator's record of *why* it ended here,
  // distinct from the generic 'exam_submitted' info line every
  // submission gets) and auto-submitted exactly like running out of
  // time or the screen/fullscreen compliance timeout below. Deliberately
  // scoped to the two remaining lockout categories (gaze/tab) only —
  // device detection no longer locks the screen at all (see DECISIONS.md
  // "Device + voice detection: no longer lock the screen"), so there's
  // no device lockout window left for this to apply to — and not the
  // separate screen-share/fullscreen `blocked` state either, which
  // already has its own distinct compliance flow (a resume button, a
  // mandatory 3-minute wait, then its own 5-minute hard auto-submit)
  // that predates this and behaves differently on purpose.
  const handleViolationDuringPenalty = useCallback(
    (eventType, detail) => {
      if (submittedRef.current) return;
      api
        .proctorEvent(
          sessionId,
          "penalty_violation",
          "flag",
          `Further violation (${eventType}${detail ? `: ${detail}` : ""}) while already serving a penalty lockout — exam ended and auto-submitted.`,
          undefined,
          isNetworkRecentlyLost() ? "recent_drop" : undefined
        )
        .catch(() => {})
        .finally(() => doSubmit(true, `penalty_${eventType}`));
    },
    [sessionId, doSubmit, isNetworkRecentlyLost]
  );

  // 4th gaze violation (server decides): final step of the gaze ladder.
  // Also used for the second tab switch and the second fullscreen exit (the
  // server decides; `reason` says which).
  const handleGazeAutoSubmit = useCallback((reason) => {
    if (submittedRef.current) return;
    doSubmit(true, typeof reason === "string" ? reason : "gaze_away");
  }, [doSubmit]);

  const onElapsed = useCallback(() => doSubmit(true, "time"), [doSubmit]);
  const msLeft = useCountdown(data?.session?.deadline_at, onElapsed);

  // ---- Scratch/Standard + breaks wiring ----------------------------------
  useEffect(() => {
    if (!data?.session) return;
    setWorkMode(data.session.work_mode === "scratch" && data.exam.scratch_allowed ? "scratch" : "standard");
    setScratchSide(data.session.scratch_side || null);
  }, [data?.session?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const refreshBreaks = useCallback(() => {
    api
      .getBreaks(sessionId)
      .then((st) => {
        brkSkewRef.current = Date.parse(st.serverNow) - Date.now();
        if (prevPendingRef.current && !st.pending && !st.active) {
          const mine = st.breaks.find((b) => b.id === prevPendingRef.current);
          if (mine?.status === "denied") setBreakNotice("The invigilator declined your break request.");
        }
        prevPendingRef.current = st.pending?.id || null;
        setBrk(st);
      })
      .catch(() => {});
  }, [sessionId]);

  useEffect(() => {
    if (!data || gated) return;
    refreshBreaks();
    const id = setInterval(refreshBreaks, 3000);
    return () => clearInterval(id);
  }, [data?.session?.id, gated, refreshBreaks]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!onBreak) return;
    const id = setInterval(() => setBrkNow(Date.now()), 500);
    return () => clearInterval(id);
  }, [onBreak]);

  const breakMsLeft = brk?.active ? Date.parse(brk.active.approved_until) - (brkNow + brkSkewRef.current) : 0;

  // Went past the approved time: the exam submits (the server also does this
  // on its own, so closing the tab does not avoid it).
  useEffect(() => {
    if (onBreak && breakMsLeft < -10000) doSubmit(true, "break_overrun");
  }, [onBreak, breakMsLeft, doSubmit]);

  async function sendBreakRequest() {
    setBreakBusy(true);
    setBreakError(null);
    try {
      const st = await api.requestBreak(sessionId, Number(breakMinutes));
      prevPendingRef.current = st.pending?.id || null;
      setBrk(st);
      setBreakDialog(false);
      setBreakNotice(null);
    } catch (err) {
      setBreakError(err.message);
    } finally {
      setBreakBusy(false);
    }
  }
  async function cancelBreakRequest() {
    if (!brk?.pending) return;
    try {
      setBrk(await api.cancelBreak(sessionId, brk.pending.id));
      prevPendingRef.current = null;
    } catch {
      /* the next poll corrects it */
    }
  }
  async function imBack() {
    if (!brk?.active) return;
    setBreakBusy(true);
    try {
      const st = await api.breakBack(sessionId, brk.active.id);
      if (st.autoSubmitted) {
        submittedRef.current = true;
        navigate(`/session/${sessionId}/submitted`);
        return;
      }
      setBrk(st);
    } catch {
      /* the next poll corrects it */
    } finally {
      setBreakBusy(false);
    }
  }

  async function chooseMode(mode) {
    setModeError(null);
    try {
      const r = await api.setWorkMode(sessionId, mode);
      setWorkMode(r.work_mode);
      setScratchSide(r.scratch_side || null);
      setCurrent(0);
    } catch (err) {
      setModeError(err.message);
    }
  }
  async function confirmSide() {
    setModeError(null);
    try {
      const r = await api.setScratchSide(sessionId, sidePick);
      setScratchSide(r.scratch_side);
      setSidePick(null);
      await chooseMode("scratch");
    } catch (err) {
      setModeError(err.message);
    }
  }
  function startScratch() {
    if (scratchSide) chooseMode("scratch");
    else setSidePick("left");
  }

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
      // Distinct from the generic "time's up" auto-submit — the staff
      // dashboard's alert feed should be able to tell these apart, even
      // though the student-facing Submitted page shows the same message
      // for both (see DECISIONS.md).
      api
        .proctorEvent(
          sessionId,
          "compliance_timeout",
          "flag",
          `${reasons} not restored within 5 minutes — exam auto-submitted`,
          undefined,
          isNetworkRecentlyLost() ? "recent_drop" : undefined
        )
        .catch(() => {})
        .finally(() => doSubmit(true, "compliance"));
    }
  }, [violationSince, violationNow, screenShareBroken, fullscreenBroken, sessionId, doSubmit, isNetworkRecentlyLost]);

  // Did not press Resume within 5 minutes of a tab/window-switch penalty.
  useEffect(() => {
    if (!tabPenalty || tabPenaltyFiredRef.current) return;
    if (tabPenaltyNow >= tabPenalty.deadlineAt) {
      tabPenaltyFiredRef.current = true;
      api
        .proctorEvent(sessionId, "compliance_timeout", "flag", "Did not resume within 5 minutes of the tab-switch lock — exam auto-submitted", undefined, isNetworkRecentlyLost() ? "recent_drop" : undefined)
        .catch(() => {})
        .finally(() => doSubmit(true, "resume_deadline"));
    }
  }, [tabPenalty, tabPenaltyNow, sessionId, doSubmit, isNetworkRecentlyLost]);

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
    if (suppressFullscreenExitRef.current) return; // the submit confirm() dialog itself — see the ref's own comment above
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
        const hb = await api.heartbeat(sessionId);
        setIsOffline(false);
        // A lecturer can add time during the exam: the server sends the current deadline with every
        // heartbeat, and the clock follows it. (Only ever later than what we already count down to.)
        if (hb?.deadlineAt) {
          const next = new Date(hb.deadlineAt).getTime();
          const had = deadlineRef.current;
          if (had && next > had + 1000) {
            const mins = Math.round((next - had) / 60000);
            setTimeAddedNote(`${mins} minute${mins === 1 ? "" : "s"} added to your exam time by your invigilator.`);
            setTimeout(() => setTimeAddedNote(null), 20000);
            setData((prev) => (prev ? { ...prev, session: { ...prev.session, deadline_at: hb.deadlineAt } } : prev));
          }
          deadlineRef.current = next;
        }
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
    let face = null;
    try {
      // Honors whichever camera the student picked on the device-check
      // step (built-in, USB webcam, or a virtual camera like iVCam/
      // DroidCam/OBS) rather than always grabbing the browser's default.
      // A phone or tablet is only ever given its front camera, and any camera
      // left open by an earlier attempt is released first (see lib/cameraSetup.js).
      const selectedCameraId = sessionStorage.getItem("varsitor:camera:" + sessionId) || "";
      const earlier = faceStreamRef.current;
      faceStreamRef.current = null;
      face = await openFaceCamera({ deviceId: selectedCameraId, audio: true, previous: earlier });
      // Phones and tablets (iPhone Safari, most Android browsers) cannot
      // share their screen at all. Rather than locking those students out,
      // they sit the exam camera-only: face camera, voice, tab-switch
      // logging, no screen snapshots. The staff side is told via an event.
      const canShareScreen = !!navigator.mediaDevices.getDisplayMedia;
      let screen = null;
      let surface;
      if (canShareScreen) {
        screen = await navigator.mediaDevices.getDisplayMedia({
          video: { displaySurface: "monitor" }, // hints the browser's picker toward "Entire screen"
        });
        const check = isEntireScreen(screen);
        surface = check.surface;
        if (!check.ok) {
          stopStream(face);
          face = null;
          screen.getTracks().forEach((t) => t.stop());
          setGateError(
            `You shared a ${surface === "window" ? "window" : "browser tab"}, not your entire screen. This exam requires your whole screen to be visible — try again and choose "Entire Screen".`
          );
          return;
        }
      } else {
        api
          .proctorEvent(
            sessionId,
            "camera_only_device",
            "info",
            "Student is on a phone/tablet: screen sharing is not available, proctored with camera only"
          )
          .catch(() => {});
      }
      if (canShareScreen && surface === undefined) {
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
      setSharedFaceStream(face); // the page-photo camera reuses this one instead of opening a second
      // Session log: which camera was used, and how the pre-exam face check went.
      // (A back camera is a warning; the rest are quiet log lines.)
      {
        const cam = describeCamera(face);
        const where = isPhoneOrTablet() ? "phone/tablet" : "computer";
        api
          .proctorEvent(
            sessionId,
            "camera_used",
            cam.facing === "back" ? "warn" : "info",
            `Camera: ${cam.label || "unnamed camera"} (${cam.facing}, ${where})`
          )
          .catch(() => {});
        const fc = sessionStorage.getItem(FACE_CHECK_KEY + sessionId);
        if (fc === "passed") {
          api.proctorEvent(sessionId, "face_check", "info", "Face seen for 3 seconds in the pre-exam check").catch(() => {});
        } else if (fc) {
          api.proctorEvent(sessionId, "face_check_skipped", "info", `Pre-exam face check skipped (${fc.replace(/^skipped: ?/, "")})`).catch(() => {});
        }
      }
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
      // Do not leave a camera running behind a failed start: the next try opens a fresh one.
      if (face && face !== faceStreamRef.current) stopStream(face);
      setGateError(
        "Varsitor needs your camera and full screen shared to begin. Allow both, then try again."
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
  // Scratch mode shows only the essays (grouped at the end of the paper).
  const essayQs = questions.filter((q) => q.type !== "mcq");
  const inScratch = workMode === "scratch" && !!exam.scratch_allowed && essayQs.length > 0;
  const shown = inScratch ? essayQs : questions;
  const safeCurrent = Math.min(current, shown.length - 1);
  const question = shown[safeCurrent];
  const startNumber = inScratch ? questions.length - essayQs.length + 1 : 1;
  // "Answer any N" sections (exam.section_rules): only N answers count per section,
  // so "still unanswered" must not count the questions the student is free to skip.
  const sectionRules = Array.isArray(exam.section_rules) ? exam.section_rules : [];
  const ruleFor = (name) => sectionRules.find((r) => String(r.section).trim().toLowerCase() === String(name || "").trim().toLowerCase());
  const sectionProgress = sectionRules.map((r) => {
    const inSection = questions.filter((q) => ruleFor(q.section) === r);
    const answered = inSection.filter((q) => isAnswered(q)).length;
    return { section: r.section, need: Math.min(Number(r.answerAny), inSection.length), total: inSection.length, answered };
  });
  const unansweredCount =
    questions.filter((q) => !ruleFor(q.section) && !isAnswered(q)).length +
    sectionProgress.reduce((sum, sp) => sum + Math.max(0, sp.need - sp.answered), 0);
  const currentRule = question ? ruleFor(question.section) : null;
  const currentProgress = currentRule ? sectionProgress.find((sp) => sp.section === currentRule.section) : null;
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

      {timeAddedNote && <div className="submit-warning" style={{ background: "var(--ok-bg, #e8f6ee)", color: "var(--ok, #14532d)" }}>{timeAddedNote}</div>}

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
          <QuestionNav questions={shown} current={safeCurrent} onSelect={setCurrent} startNumber={startNumber} />
          <div className="card" style={{ padding: 10, display: "grid", gap: 6 }}>
            <span className="eyebrow">Break</span>
            {brk?.pending ? (
              <>
                <span style={{ fontSize: 13 }}>Waiting for an invigilator to approve your {brk.pending.minutes}-minute break. Your exam keeps running.</span>
                <button className="btn" onClick={cancelBreakRequest}>Cancel request</button>
              </>
            ) : (
              <>
                <span style={{ fontSize: 13 }}>Breaks used: {brk?.used ?? 0} of {brk?.max ?? 2} (up to 10 minutes each). The exam clock does not stop.</span>
                {breakNotice && <span style={{ fontSize: 13, color: "var(--flag)" }}>{breakNotice}</span>}
                <button
                  className="btn"
                  disabled={!brk || (brk.used >= brk.max)}
                  onClick={() => {
                    setBreakError(null);
                    setBreakDialog(true);
                  }}
                >
                  Request a break
                </button>
              </>
            )}
          </div>
          <MyFlags sessionId={sessionId} refreshKey={integrityStatus} />
          <StudentSessionChat sessionId={sessionId} />
          <button
            className="btn primary submit-btn"
            onClick={() => {
              suppressFullscreenExitRef.current = true;
              const confirmed = window.confirm("Submit now? You won't be able to change any answers after this.");
              if (confirmed) {
                doSubmit(false);
              } else {
                suppressFullscreenExitRef.current = false; // student backed out — resume normal fullscreen-exit detection
              }
            }}
            disabled={submitting}
          >
            {submitting ? "Submitting…" : "Submit exam"}
          </button>
        </aside>

        <main className="exam-main">
          {exam.instructions && exam.instructions.trim() && (
            <details className="card exam-instructions" open style={{ padding: 12, marginBottom: 10 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Instructions</summary>
              <p style={{ whiteSpace: "pre-wrap", margin: "8px 0 0", fontSize: 14 }}>{exam.instructions}</p>
            </details>
          )}
          {exam.scratch_allowed && essayQs.length > 0 && (
            <div className="card" style={{ padding: 10, display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 10 }}>
              {inScratch ? (
                <>
                  <span style={{ flex: 1, minWidth: 200, fontSize: 13 }}>
                    <strong>Scratch mode</strong> — essays only. Paper on your <strong>{scratchSide}</strong> side. Type, or write on paper and upload a clear photo of each page; photos go to your lecturer for marking.
                    {Number(exam.scratch_scan_minutes) > 0 && <> After you submit you get <strong>{exam.scratch_scan_minutes} extra minutes</strong> to photograph your pages.</>}
                  </span>
                  <button className="btn primary" onClick={() => chooseMode("standard")}>Standard</button>
                </>
              ) : (
                <>
                  <span style={{ flex: 1, minWidth: 200, fontSize: 13 }}>
                    <strong>Standard mode</strong> — MCQs, then essays typed. Your lecturer allows Scratch (pen and paper) for the essays.
                  </span>
                  <button className="btn" onClick={startScratch}>Switch to Scratch</button>
                </>
              )}
              {modeError && <span style={{ width: "100%", fontSize: 13, color: "var(--flag)" }}>{modeError}</span>}
            </div>
          )}
          <div className="question-head">
            <span className="mono question-tag">
              QUESTION {startNumber + safeCurrent} OF {questions.length} · {question.type === "mcq" ? "MCQ" : "ESSAY"} ·{" "}
              {question.points} PT{question.points === 1 ? "" : "S"}
              {question.section ? ` · ${String(question.section).toUpperCase()}` : ""}
            </span>
            {sectionProgress.length > 0 && (
              <div className="section-progress" style={{ fontSize: 13, margin: "6px 0 0", display: "flex", flexWrap: "wrap", gap: 6 }}>
                {sectionProgress.map((sp) => {
                  const left = Math.max(0, sp.need - sp.answered);
                  const isCurrent = currentProgress && currentProgress.section === sp.section;
                  return (
                    <span
                      key={sp.section}
                      className="mono"
                      style={{
                        padding: "3px 8px",
                        borderRadius: 6,
                        border: "1px solid var(--line, #c8c8c8)",
                        fontWeight: isCurrent ? 700 : 400,
                        color: left === 0 ? "var(--ok, #1a7f4b)" : "inherit",
                      }}
                    >
                      {sp.section}: {Math.min(sp.answered, sp.need)} of {sp.need} answered
                      {left > 0 ? ` · ${left} remaining` : " · done"}
                    </span>
                  );
                })}
              </div>
            )}
            {currentRule && currentProgress && (
              <p className="muted" style={{ fontSize: 13, margin: "4px 0 0" }}>
                {question.section}: answer any {currentRule.answerAny} of {currentProgress.total}.
                {currentProgress.answered > currentRule.answerAny ? " You have answered more than needed, so only your best " + currentRule.answerAny + " will be marked." : ""}
              </p>
            )}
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
              key={question.id + (inScratch ? ":scratch" : ":std")}
              typedOnly={!inScratch}
              sessionId={sessionId}
              question={question}
              locked={false}
              onSaved={(a) => onAnswerSaved(question.id, a)}
            />
          )}

          <div className="question-footer">
            <button
              className="btn"
              onClick={() => setCurrent(Math.max(0, safeCurrent - 1))}
              disabled={safeCurrent === 0}
            >
              Previous
            </button>
            <button
              className="btn"
              onClick={() => setCurrent(Math.min(shown.length - 1, safeCurrent + 1))}
              disabled={safeCurrent === shown.length - 1}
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
          penaltyActive={penaltyActive}
          onIntegrityChange={setIntegrityStatus}
          onScreenShareEnded={handleScreenShareEnded}
          onFullscreenEntered={handleFullscreenEntered}
          onFullscreenExited={handleFullscreenExited}
          onGazeLockout={handleGazeLockout}
          onGazeAutoSubmit={handleGazeAutoSubmit}
          onGazeWarning={handleGazeWarning}
          onTabLockout={handleTabLockout}
          onViolationDuringPenalty={handleViolationDuringPenalty}
          isNetworkRecentlyLost={isNetworkRecentlyLost}
          voiceEvidenceMode={exam.voice_evidence_mode}
          paused={onBreak}
          scratchSide={inScratch ? scratchSide : null}
          suppressFullscreenExitRef={suppressFullscreenExitRef}
        />
      )}

      {sidePick && (
        <div className="screen-lost-overlay">
          <div className="card screen-lost-card">
            <span className="eyebrow">Scratch mode</span>
            <h1 style={{ marginTop: 8 }}>Which side will your paper be on?</h1>
            <p className="onboard-lede">
              Choose once — it cannot be changed during this exam. Looking toward that side will not be
              flagged. Looking the other way still is.
            </p>
            <div className="row" style={{ gap: 8 }}>
              <button className={`btn ${sidePick === "left" ? "primary" : ""}`} onClick={() => setSidePick("left")}>Left</button>
              <button className={`btn ${sidePick === "right" ? "primary" : ""}`} onClick={() => setSidePick("right")}>Right</button>
            </div>
            {modeError && <div className="error-box">{modeError}</div>}
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
              <button className="btn primary" onClick={confirmSide}>Confirm {sidePick} and start Scratch</button>
              <button className="btn" onClick={() => { setSidePick(null); setModeError(null); }}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {breakDialog && (
        <div className="screen-lost-overlay">
          <div className="card screen-lost-card">
            <span className="eyebrow">Request a break</span>
            <h1 style={{ marginTop: 8 }}>How long do you need?</h1>
            <p className="onboard-lede">
              An invigilator must approve it. While you are on a break, monitoring pauses but your exam
              clock keeps running. If you are not back within the time you ask for, your exam is
              submitted automatically. Maximum 10 minutes; 2 breaks in total.
            </p>
            <div className="row" style={{ gap: 8, alignItems: "center" }}>
              <input
                type="number"
                min={1}
                max={10}
                value={breakMinutes}
                onChange={(e) => setBreakMinutes(e.target.value)}
                style={{ width: 80 }}
              />
              <span>minutes</span>
              <button className="btn" onClick={() => setBreakMinutes(5)}>5</button>
              <button className="btn" onClick={() => setBreakMinutes(10)}>10</button>
            </div>
            {breakError && <div className="error-box">{breakError}</div>}
            <div className="row" style={{ gap: 8, marginTop: 12 }}>
              <button className="btn primary" disabled={breakBusy} onClick={sendBreakRequest}>Send request</button>
              <button className="btn" onClick={() => setBreakDialog(false)}>Cancel</button>
            </div>
          </div>
        </div>
      )}

      {onBreak && (
        <div className="screen-lost-overlay">
          <div className="card screen-lost-card">
            <span className="eyebrow">On a break · monitoring paused</span>
            <h1 style={{ marginTop: 8 }}>Come back before the time runs out</h1>
            <p className="onboard-lede">
              Your exam clock is still running ({formatMs(msLeft)} left). Press "I'm back" when you
              return. If your break goes over, the exam submits automatically.
            </p>
            <div className="screen-lost-countdown mono">
              {breakMsLeft > 0 ? `Break ends in ${formatMs(breakMsLeft)}` : "Break time is up — press I'm back now"}
            </div>
            <button className="btn primary" disabled={breakBusy} onClick={imBack}>I'm back</button>
          </div>
        </div>
      )}

      {faceRecheck && !penaltyActive && faceStreamRef.current && (
        <FaceRecheck stream={faceStreamRef.current} onDone={onFaceRecheckDone} onNotSeen={onFaceRecheckNotSeen} />
      )}

      {gazeWarning && !gazeLocked && (
        <div className="gaze-warning-toast" role="alert">
          <strong>Look at your camera</strong> — your head was turned away from the screen for a
          sustained stretch (warning {gazeWarning.strike} of {GAZE_LOCKOUT_AFTER - 1} before your
          screen is temporarily locked).
        </div>
      )}

      {gazeFinal && !gazeLocked && (
        <div className="gaze-warning-toast" role="alert" style={{ borderColor: "var(--flag)" }}>
          <strong>Final warning</strong> — one more violation in the next hour (looking away{workMode === "scratch" ? " to the wrong side" : ""}, switching to another tab or window, or leaving fullscreen) and your exam is submitted automatically. Warnings start afresh after an hour.
        </div>
      )}

      {gazeLocked && (
        <div className="screen-lost-overlay">
          <div className="card screen-lost-card">
            <span className="eyebrow" style={{ color: "var(--flag)" }}>Screen temporarily locked</span>
            <h1 style={{ marginTop: 8 }}>Keep your head facing the camera during the exam</h1>
            <p className="onboard-lede">
              Your camera detected your head turned away from the screen for a sustained stretch,
              more than once. Your timer is still running — this lockout is the penalty, not an
              extension, and it lifts automatically.
            </p>
            <div className="screen-lost-countdown mono">Unlocks in {formatMs(gazeLockoutMsLeft)}</div>
          </div>
        </div>
      )}

      {tabPenalty && (
        <div className="screen-lost-overlay">
          <div className="card screen-lost-card">
            <span className="eyebrow" style={{ color: "var(--flag)" }}>Screen locked — you left the exam</span>
            <h1 style={{ marginTop: 8 }}>Stay on the exam tab and window</h1>
            <p className="onboard-lede">
              You left the exam tab or window. Your timer is still running — this lock is the
              penalty, not an extension. When the lock ends you must press Resume, within 5 minutes,
              or the exam is submitted automatically with whatever you have answered. If you leave
              the exam tab or window again within the next hour, your exam is submitted immediately.
            </p>
            <div className="screen-lost-countdown mono">
              {tabLocked
                ? `You can resume in ${formatMs(tabLockoutMsLeft)} · auto-submits in ${formatMs(Math.max(0, tabPenalty.deadlineAt - tabPenaltyNow))}`
                : `Auto-submits in ${formatMs(Math.max(0, tabPenalty.deadlineAt - tabPenaltyNow))}`}
            </div>
            <button
              className="btn primary"
              disabled={tabLocked}
              onClick={() => {
                setTabPenalty(null);
                setTabLockoutUntil(null);
              }}
            >
              {tabLocked ? "Resuming isn't available yet" : "Resume exam"}
            </button>
          </div>
        </div>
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
              you've answered so far.{fullscreenBroken && " If you leave fullscreen again within the next hour, your exam is submitted immediately."}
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
