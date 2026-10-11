import { useEffect, useRef } from "react";
import { api } from "../lib/api.js";
import { getSessionToken } from "../lib/sessionToken.js";
import { enqueue } from "../lib/offlineQueue.js";
import { openSignalingSocket, getIceServers } from "../lib/rtc.js";
import { loadFaceLandmarker, isGazeAway, yawSide } from "../lib/gazeTracker.js";
import { createVoiceDetector, isFlatSilence, encodeWav } from "../lib/voiceTracker.js";
import { createSpeechContentDetector, isSpeechRecognitionSupported } from "../lib/speechContentTracker.js";
import { loadObjectDetector, findPhoneDetection } from "../lib/deviceTracker.js";
import { focusGraceOverlaps } from "../lib/proctorShared.js";
import { isPhoneOrTablet } from "../lib/cameraSetup.js";

const FACE_SNAPSHOT_MS = 8000;
const PHONE_MIN_AWAY_SEC = 3; // phones: shorter interruptions are logged, not counted
const SCREEN_SNAPSHOT_MS = 15000;
const GAZE_CHECK_MS = 1000; // how often a frame is run through the face-landmark model
// Slower than GAZE_CHECK_MS on purpose — two vision models running every
// second would be heavy on a modest laptop. Object detection is also a
// coarser, slower-to-change signal than head pose (see DECISIONS.md
// "Phone detection: object detection").
const DEVICE_CHECK_MS = 2000;
// Needs 2 consecutive detections (4s), not 1, before it counts — a
// single misread frame (a calculator, a stapler) shouldn't flag anyone.
const DEVICE_DETECT_THRESHOLD_MS = 4000;
// Lowered from 20s to 10s, then to 5s on explicit request (2026-09-25,
// see DECISIONS.md "Gaze threshold lowered to 5s — rule + tradeoff"), then
// raised to 7s (2026-10-11) so a short glance at a keyboard or a sheet is not
// counted. At 5s, GAZE_LOCKOUT_AFTER=3 separate violations (server/src/routes/
// proctor.js) can now come from three unrelated brief glances spread
// anywhere across the exam, not just one long look-away — a materially
// different, stricter rule than the original 20s version. Still a
// tunable starting point, not a calibrated number.
const GAZE_AWAY_THRESHOLD_MS = 7000;
// How long the mic's raw frames have to stay exactly flat before it's
// worth telling an invigilator "this mic may be muted/disabled" — one
// onFrameProcessed frame alone proves nothing (a real person pauses
// between words too), so this requires a sustained run of flat frames,
// re-armed the same way GAZE_AWAY_THRESHOLD_MS is above.
const MIC_SILENT_THRESHOLD_MS = 20000;

function grabFrame(video, maxW) {
  if (!video || !video.videoWidth) return null;
  const scale = maxW / video.videoWidth;
  const canvas = document.createElement("canvas");
  canvas.width = maxW;
  canvas.height = Math.round(video.videoHeight * scale);
  canvas.getContext("2d").drawImage(video, 0, 0, canvas.width, canvas.height);
  return canvas;
}

// Runs the background half of proctoring: periodic face/screen snapshots,
// plus a small set of real browser-signal detectors (tab visibility,
// fullscreen, screen-share ended). It reports everything through the same
// /proctor/:sessionId/event endpoint the staff dashboard's alert feed
// reads from.
//
// One piece is intentionally a stand-in: `checkPresenceHeuristic` below
// flags "no face" using frame brightness variance rather than a real
// face-detection model. That's enough to demonstrate the alert pipeline
// end-to-end in this prototype; swapping in a real model (e.g. a
// lightweight face-landmark model run client-side) is next milestone,
// not a design decision this build makes for you.
export default function ProctorRuntime({
  sessionId,
  faceStream,
  screenStream,
  penaltyActive, // see DECISIONS.md "Continued tracking during penalty lockouts" — true while a gaze/tab/device lockout overlay is currently up. No longer used to stop detection (it used to); only used to decide whether a fresh violation should end the exam outright.
  onIntegrityChange,
  onScreenShareEnded,
  onFullscreenEntered,
  onFullscreenExited,
  onGazeWarning,
  onGazeLockout,
  onGazeAutoSubmit, // 4th gaze violation: server says the exam must end
  onTabLockout, // see DECISIONS.md "Tab-switch lockout"
  onViolationDuringPenalty, // see DECISIONS.md "Continued tracking during penalty lockouts" — called for any non-info violation reported while penaltyActive is true
  isNetworkRecentlyLost, // () => boolean — see DECISIONS.md "Network-drop context on violations". A function, not a boolean prop, so it's always read fresh at the exact moment an event is about to be sent rather than closed over from whenever this component last rendered.
  voiceEvidenceMode, // 'alert_only' | 'record_clip' — see DECISIONS.md; switchable mid-exam, so this is read fresh each render, not cached
  paused, // true during an approved break: no detection, nothing reported
  scratchSide, // 'left' | 'right' while the student is in Scratch mode, else null: looking that way is not flagged
  suppressFullscreenExitRef, // set true by ExamRoom for the moment its own window.confirm("Submit now?") is on screen — see DECISIONS.md "Submit no longer triggers a false fullscreen-exit flag"
}) {
  const faceVideoRef = useRef(null);
  const screenVideoRef = useRef(null);
  const hiddenSinceRef = useRef(null);
  const gazeOffSinceRef = useRef(null);
  const phoneDetectedSinceRef = useRef(null);
  // Both decided 2026-09-25, see DECISIONS.md "Phone detection:
  // false-negative fix + sensitivity tuning" — phoneMissStreakRef backs
  // the one-miss-tolerance fix, lastBriefSightingLoggedAtRef rate-limits
  // the new "briefly glimpsed but not confirmed" forensic log line.
  const phoneMissStreakRef = useRef(0);
  const lastBriefSightingLoggedAtRef = useRef(0);
  const micSilentSinceRef = useRef(null);
  const micLiveSeenRef = useRef(false); // the voice detector has received real (non-flat) audio
  const speechStopRef = useRef(null); // stops the speech-content detector if the mic goes flat
  const secondFaceSinceRef = useRef(null);
  const voiceEvidenceModeRef = useRef(voiceEvidenceMode);
  // The latest voice clip { endedAt, promise -> snapshot id }, so the "said something
  // exam-relevant" alert can carry the clip of the same speech.
  const lastClipRef = useRef(null);
  voiceEvidenceModeRef.current = voiceEvidenceMode;
  // Read fresh on every reportEvent call rather than closed over — a
  // lockout can start or lift mid-detection-cycle, and this needs to see
  // the state at the moment each event fires, not whatever it was when
  // the effect that scheduled the detection last (re)ran.
  const lastFullscreenExitAtRef = useRef(0);
  const penaltyActiveRef = useRef(penaltyActive);
  penaltyActiveRef.current = penaltyActive;
  const pausedRef = useRef(!!paused);
  pausedRef.current = !!paused;
  const scratchSideRef = useRef(scratchSide || null);
  scratchSideRef.current = scratchSide || null;

  // Phones and tablets only: a 1-pixel, near-invisible <video> is not decoded
  // by mobile browsers, so the picture goes blank once the exam starts and the
  // face checks see an empty frame. There the camera is shown as a small
  // self-view in the corner and is told to keep playing. Computers are unchanged.
  const onPhone = isPhoneOrTablet();

  useEffect(() => {
    const v = faceVideoRef.current;
    if (v && faceStream) {
      v.srcObject = faceStream;
      if (onPhone) v.play?.().catch(() => {});
    }
    if (!onPhone || !faceStream) return;
    const keepPlaying = () => {
      const el = faceVideoRef.current;
      if (el && el.srcObject && el.paused) el.play?.().catch(() => {});
    };
    const id = setInterval(keepPlaying, 2000);
    document.addEventListener("visibilitychange", keepPlaying);
    document.addEventListener("fullscreenchange", keepPlaying);
    window.addEventListener("orientationchange", keepPlaying);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", keepPlaying);
      document.removeEventListener("fullscreenchange", keepPlaying);
      window.removeEventListener("orientationchange", keepPlaying);
    };
  }, [faceStream, onPhone]);

  useEffect(() => {
    if (screenVideoRef.current && screenStream) screenVideoRef.current.srcObject = screenStream;
  }, [screenStream]);

  // Grabs the current face-camera frame, uploads it, and returns the
  // snapshot id to attach to an event (or null if anything fails: the
  // event is still reported, just without the picture).
  function grabFaceEvidence() {
    return new Promise((resolve) => {
      if (pausedRef.current) return resolve(null);
      const canvas = grabFrame(faceVideoRef.current, 480);
      if (!canvas) return resolve(null);
      canvas.toBlob(
        async (blob) => {
          if (!blob) return resolve(null);
          try {
            const { snapshot } = await api.proctorSnapshot(sessionId, "face", blob);
            resolve(snapshot?.id || null);
          } catch {
            resolve(null);
          }
        },
        "image/jpeg",
        0.7
      );
    });
  }

  // Same as grabFaceEvidence, but of the whole shared screen — what the student
  // switched to. Phones and tablets share no screen, so they fall back to the face camera.
  function grabScreenEvidence() {
    return new Promise((resolve) => {
      if (pausedRef.current) return resolve(null);
      if (!screenVideoRef.current?.srcObject) return grabFaceEvidence().then(resolve);
      const canvas = grabFrame(screenVideoRef.current, 960);
      if (!canvas) return resolve(null);
      canvas.toBlob(
        async (blob) => {
          if (!blob) return resolve(null);
          try {
            const { snapshot } = await api.proctorSnapshot(sessionId, "screen", blob);
            resolve(snapshot?.id || null);
          } catch {
            resolve(null);
          }
        },
        "image/jpeg",
        0.75
      );
    });
  }

  async function reportEvent(eventType, severity, detail, snapshotId) {
    if (pausedRef.current) return null; // approved break: proctoring is paused
    // Escalation (decided 2026-09-25, see DECISIONS.md "Continued
    // tracking during penalty lockouts"): a real (non-'info') violation
    // reported while the student is already serving a gaze/tab penalty
    // means they used the lockout window to do something else — switch
    // tabs again, get caught on camera again, etc. Read BEFORE the await
    // below, not after: the very report that first crosses a lockout
    // threshold (e.g. the 3rd gaze_away) must not immediately re-trigger
    // this, and penaltyActiveRef only flips true once React has
    // re-rendered with the lockout state that report produces, which
    // hasn't happened yet at this point in the same call.
    //
    // voice_detected/voice_content_match/device_detected are explicitly
    // excluded here (added 2026-09-26, see DECISIONS.md "Device + voice
    // detection: excluded from penalty escalation too") — both are
    // strictly human-reviewed signals now (see "Device + voice
    // detection: no longer lock the screen"), and "at any time" was
    // explicit: this escalation path ending the exam outright is a
    // heavier consequence than the lockout itself, so it can't be the
    // back door those two signals still reach that consequence through.
    // Still logged, still shown to student and invigilator exactly as
    // before — only this one downstream effect is turned off for them.
    // Changed 2026-10-10: an allow-list, not a deny-list. Only these three
    // can end an exam while a penalty is running; everything else (voice,
    // phone, second person, suspected devtools, no face, copy blocked...) is
    // logged for a human to judge and can never penalise a student.
    const ESCALATES = new Set(["tab_switch", "gaze_away", "fullscreen_exit"]);
    const duringPenalty = severity !== "info" && ESCALATES.has(eventType) && penaltyActiveRef.current;
    // Network-drop context (decided 2026-09-25, see DECISIONS.md
    // "Network-drop context on violations") — 'recent_drop' when the
    // student's own connectivity was down, or had only just come back,
    // in the seconds right around this report (weaker, correlation-only
    // evidence). If the live attempt below actually fails, the catch
    // block overrides this with 'delivered_late' instead — concrete
    // proof of a real gap, not a guess, since the failure itself IS the
    // evidence.
    const networkContext = isNetworkRecentlyLost?.() ? "recent_drop" : undefined;
    try {
      const result = await api.proctorEvent(sessionId, eventType, severity, detail, snapshotId, networkContext);
      onIntegrityChange?.(result.session.integrity_status);
      // The server decides second-strike auto-submits (second tab switch,
      // second fullscreen exit). Gaze is handled where it is reported.
      if (result?.autoSubmit && eventType !== "gaze_away") onGazeAutoSubmit?.(result.autoSubmitReason || eventType);
      else if (duringPenalty) onViolationDuringPenalty?.(eventType, detail);
      return result;
    } catch {
      // Connection dropped rather than a real rejection — queue the flag
      // so it still lands once reconnected, instead of silently losing
      // integrity signal for whatever window the student was offline.
      // 'delivered_late' overrides whatever networkContext was guessed
      // above — a failed live POST is definitive proof of a connectivity
      // gap, not a correlation.
      enqueue(sessionId, "event", [sessionId, eventType, severity, detail, snapshotId, "delivered_late"]);
      if (duringPenalty) onViolationDuringPenalty?.(eventType, detail);
      return null;
    }
  }

  function checkPresenceHeuristic() {
    const canvas = grabFrame(faceVideoRef.current, 40);
    if (!canvas) return;
    const data = canvas.getContext("2d").getImageData(0, 0, canvas.width, canvas.height).data;
    let sum = 0,
      sumSq = 0;
    const n = data.length / 4;
    for (let i = 0; i < data.length; i += 4) {
      const lum = 0.299 * data[i] + 0.587 * data[i + 1] + 0.114 * data[i + 2];
      sum += lum;
      sumSq += lum * lum;
    }
    const mean = sum / n;
    const variance = sumSq / n - mean * mean;
    if (variance < 12) {
      reportEvent(
        "no_face",
        "warn",
        `Low frame variance (${variance.toFixed(1)}) — camera may be covered or no face present`
      );
    }
  }

  // Pulled out of the interval callbacks below so the visibilitychange
  // handler can also call them directly, on demand, outside the regular
  // cadence — see that handler for why.
  function captureFaceSnapshot() {
    if (pausedRef.current) return;
    const canvas = grabFrame(faceVideoRef.current, 480);
    canvas?.toBlob(
      (blob) => blob && api.proctorSnapshot(sessionId, "face", blob).catch(() => {}),
      "image/jpeg",
      0.6
    );
  }

  function captureScreenSnapshot() {
    if (pausedRef.current) return;
    const canvas = grabFrame(screenVideoRef.current, 640);
    canvas?.toBlob(
      (blob) => blob && api.proctorSnapshot(sessionId, "screen", blob).catch(() => {}),
      "image/jpeg",
      0.6
    );
  }

  // Gaze/head-shift detection (see DECISIONS.md "Proctoring: gaze +
  // voice monitoring") — separate from the presence heuristic above,
  // which only asks "is there a face at all," not "is it turned away."
  // Loads the face-landmark model once (module-level singleton in
  // gazeTracker.js, shared if this component ever remounted) and polls
  // it against the face stream at GAZE_CHECK_MS. gazeOffSinceRef tracks
  // how long the head has been continuously off-center; crossing
  // GAZE_AWAY_THRESHOLD_MS fires one gaze_away event and restarts the
  // timer from now, so one very long look-away still fires repeatedly
  // (each additional threshold-worth of continued away-ness is its own
  // violation) rather than only ever counting once no matter how long
  // it lasts. Bug fix (2026-09-25, see DECISIONS.md "Continued tracking
  // during penalty lockouts"): this used to also stop while `paused`
  // (screen/fullscreen blocked, or already in a gaze/tab/device lockout)
  // — the reasoning was "nothing useful to detect behind a blocking
  // overlay," but that also meant a student could use a lockout's own
  // penalty window to look at a phone or get help with zero chance of
  // being caught. It now keeps running the whole time the camera stream
  // exists; reportEvent above is what turns a violation caught here
  // during an active lockout into an immediate end-of-exam instead of
  // just another lockout.
  useEffect(() => {
    if (!faceStream) return;
    let cancelled = false;
    let landmarker = null;
    loadFaceLandmarker()
      .then((lm) => {
        if (!cancelled) landmarker = lm;
        // Diagnostic logging (decided 2026-09-25, see DECISIONS.md "Phone
        // detection: false-negative fix + sensitivity tuning") — this used
        // to be entirely silent either way, so a report like "gaze
        // detection never caught anything" was unanswerable: nobody could
        // tell whether it ran and saw nothing, or never ran at all. One
        // quiet info-severity line per session settles that.
        if (!cancelled) reportEvent("detector_status", "info", "gaze detector: loaded");
      })
      .catch((err) => {
        // CDN unreachable, WebGPU/WebGL unavailable, etc. — gaze
        // detection just never activates for this session; every other
        // proctoring signal (snapshots, tab/fullscreen/devtools checks)
        // is unaffected, and this is never allowed to block the exam. Now
        // at least logged, so "it never caught anything" is answerable.
        if (!cancelled) reportEvent("detector_status", "info", `gaze detector: failed to load — ${err?.message || "unknown error"}`);
      });
    const id = setInterval(() => {
      if (!landmarker || !faceVideoRef.current?.videoWidth) return;
      let result;
      try {
        result = landmarker.detectForVideo(faceVideoRef.current, performance.now());
      } catch {
        return; // a mid-frame resize/track-swap can throw transiently — skip this tick, not fatal
      }
      // A second face in frame, held for ~8s, is reported once with a
      // picture, then re-armed. Reviewed by a person; never locks the
      // screen (see ESCALATES).
      if ((result?.faceLandmarks?.length || 0) >= 2) {
        if (secondFaceSinceRef.current === null) secondFaceSinceRef.current = Date.now();
        else if (Date.now() - secondFaceSinceRef.current >= 8000) {
          secondFaceSinceRef.current = Date.now();
          grabFaceEvidence().then((snapshotId) =>
            reportEvent("second_person_detected", "flag", "A second person appears in the camera", snapshotId)
          );
        }
      } else {
        secondFaceSinceRef.current = null;
      }
      if (pausedRef.current) {
        gazeOffSinceRef.current = null;
        secondFaceSinceRef.current = null;
        return;
      }
      let away = isGazeAway(result);
      // Scratch mode: the student chose a side for their paper. Looking that
      // way (or down at it, where the face is briefly lost) is not flagged;
      // turning the other way still is.
      if (away && scratchSideRef.current) {
        const side = yawSide(result);
        if (side === null || side === scratchSideRef.current) away = false;
      }
      if (!away) {
        gazeOffSinceRef.current = null;
        return;
      }
      if (gazeOffSinceRef.current === null) {
        gazeOffSinceRef.current = Date.now();
        return;
      }
      const offMs = Date.now() - gazeOffSinceRef.current;
      if (offMs >= GAZE_AWAY_THRESHOLD_MS) {
        gazeOffSinceRef.current = Date.now(); // re-arm — see comment above
        // Text only (decided 2026-10-10): no picture is attached to a gaze
        // alert. Only a tab switch carries a downloadable screen picture.
        reportEvent("gaze_away", "warn", `Head turned away from camera for ${Math.round(offMs / 1000)}s`).then((result2) => {
          if (!result2) return;
          if (result2.autoSubmit) onGazeAutoSubmit?.("gaze_away");
          else if (result2.lockout) onGazeLockout?.(result2.lockout);
          else if (result2.gazeStrike) onGazeWarning?.(result2.gazeStrike);
        });
      }
    }, GAZE_CHECK_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
      gazeOffSinceRef.current = null;
    };
  }, [faceStream, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Phone/device detection (decided 2026-09-25, see DECISIONS.md "Phone
  // detection: object detection") — separate from gaze entirely: a
  // student can hold a phone up close, right in front of the camera,
  // without turning their head enough to trip isGazeAway at all. This
  // effect runs MediaPipe's Object Detector (deviceTracker.js) looking
  // specifically for a "cell phone" match, independent of head pose.
  // Also no longer stopped by a lockout in progress — see the gaze
  // effect's comment above for why.
  useEffect(() => {
    if (!faceStream) return;
    let cancelled = false;
    let detector = null;
    loadObjectDetector()
      .then((d) => {
        if (!cancelled) detector = d;
        // Diagnostic logging — see the gaze effect's identical comment
        // above and DECISIONS.md "Phone detection: false-negative fix +
        // sensitivity tuning". This is the detector a real missed-phone
        // report turned out to have zero visibility into either way; this
        // is the direct fix for that blind spot, not just the threshold
        // tuning below.
        if (!cancelled) reportEvent("detector_status", "info", "device detector: loaded");
      })
      .catch((err) => {
        // CDN unreachable, WebGPU/WebGL unavailable, etc. — same fail-open
        // contract as gaze/voice detection above; nothing else about the
        // exam is affected. Now logged instead of silent.
        if (!cancelled) reportEvent("detector_status", "info", `device detector: failed to load — ${err?.message || "unknown error"}`);
      });
    const id = setInterval(() => {
      if (!detector || !faceVideoRef.current?.videoWidth) return;
      let result;
      try {
        result = detector.detectForVideo(faceVideoRef.current, performance.now());
      } catch {
        return; // a mid-frame resize/track-swap can throw transiently — skip this tick, not fatal
      }
      const detection = findPhoneDetection(result);
      if (!detection) {
        // Bug fix (2026-09-25, see DECISIONS.md "Phone detection:
        // false-negative fix + sensitivity tuning"): this used to reset
        // phoneDetectedSinceRef to null on a SINGLE missed tick, discarding
        // all accumulated progress — meaning a phone genuinely held in
        // frame the whole time could still never cross the threshold if
        // even one of the ~2-second checks along the way had a bad angle,
        // motion blur, or a momentary model miscue. Now tolerates one
        // consecutive miss before actually giving up; a real, sustained
        // sighting survives an occasional flaky frame, while a single
        // stray misread (no real object, briefly misclassified) still
        // clears out after two checks in a row see nothing.
        phoneMissStreakRef.current += 1;
        if (phoneMissStreakRef.current >= 2) {
          // Forensic trail for a sighting that started but never
          // confirmed (see DECISIONS.md) — previously left zero trace,
          // which is exactly the kind of gap that makes "did it even try"
          // unanswerable after the fact. Rate-limited so a genuinely
          // flickery false candidate (dark phone-shaped shadow, etc.)
          // can't spam the log every few seconds.
          if (
            phoneDetectedSinceRef.current !== null &&
            Date.now() - (lastBriefSightingLoggedAtRef.current || 0) > 15000
          ) {
            lastBriefSightingLoggedAtRef.current = Date.now();
            reportEvent(
              "device_detected_brief",
              "info",
              `Possible phone briefly glimpsed (~${Math.round((Date.now() - phoneDetectedSinceRef.current) / 1000)}s) but not sustained long enough to confirm`
            );
          }
          phoneDetectedSinceRef.current = null;
          phoneMissStreakRef.current = 0;
        }
        return;
      }
      phoneMissStreakRef.current = 0;
      if (phoneDetectedSinceRef.current === null) {
        phoneDetectedSinceRef.current = Date.now();
        return;
      }
      const detectedMs = Date.now() - phoneDetectedSinceRef.current;
      if (detectedMs >= DEVICE_DETECT_THRESHOLD_MS) {
        phoneDetectedSinceRef.current = Date.now(); // re-arm — same repeating-violation pattern as gaze
        // Evidence snapshot captured and linked the same way a
        // record_clip voice detection is (Stage 4 pattern) — a human
        // reviewer needs to actually see the frame that triggered this,
        // not just a text log line, especially since object detection is
        // the least precise of the three detectors here.
        const canvas = grabFrame(faceVideoRef.current, 480);
        canvas?.toBlob(
          async (blob) => {
            let snapshotId = null;
            if (blob) {
              try {
                const { snapshot } = await api.proctorSnapshot(sessionId, "face", blob);
                snapshotId = snapshot?.id || null;
              } catch {
                // see comment above other snapshot-upload try/catches — log without evidence rather than lose the signal
              }
            }
            // No lockout follow-up (see DECISIONS.md "Device + voice
            // detection: no longer lock the screen") — this is now
            // strictly a human-reviewed flag, same as voice detection
            // always was; the server response never includes a
            // deviceLockout to act on.
            reportEvent(
              "device_detected",
              "flag",
              `Possible phone visible in camera (${Math.round(detection.score * 100)}% confidence)`,
              snapshotId
            );
          },
          "image/jpeg",
          0.7
        );
      }
    }, DEVICE_CHECK_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
      phoneDetectedSinceRef.current = null;
      phoneMissStreakRef.current = 0;
    };
  }, [faceStream, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Voice detection (see DECISIONS.md "Proctoring: gaze + voice
  // monitoring", Stage 3) — a Silero-VAD model (voiceTracker.js) listens
  // to the SAME audio track already captured for the face stream and
  // fires onSpeechEnd only for confirmed, sustained speech (its own
  // built-in "misfire" rejection is what tells a keyboard click or cough
  // apart from talking — see voiceTracker.js for the full reasoning).
  // Every confirmed speech segment is logged; a short WAV clip is
  // uploaded alongside it only when the exam is currently in
  // 'record_clip' mode (checked fresh via the ref at the moment speech
  // ends, not the value this effect closed over, so a mid-exam mode
  // switch takes effect on the very next detection without needing to
  // restart the detector). onFrameProcessed doubles as the mic_silent
  // flatline check, at essentially no extra cost since vad-web is
  // already handing every frame back. Also no longer stopped by a
  // lockout in progress — see the gaze effect's comment above for why.
  useEffect(() => {
    if (!faceStream) return;
    let cancelled = false;
    let vad = null;
    createVoiceDetector(faceStream, {
      onSpeechEnd: async (audio) => {
        const seconds = (audio.length / 16000).toFixed(1);
        // Clip uploads BEFORE the event report (when in record_clip mode)
        // so the snapshot's id can travel along on the event insert
        // itself — see DECISIONS.md "Proctoring: voice detection", Stage
        // 4. If the upload fails (offline, storage misconfigured), the
        // detection is still logged, just without a clip attached,
        // rather than losing the signal entirely.
        let snapshotId = null;
        if (voiceEvidenceModeRef.current === "record_clip") {
          let resolveClip;
          lastClipRef.current = { endedAt: Date.now(), promise: new Promise((r) => (resolveClip = r)) };
          try {
            const blob = encodeWav(audio, 16000);
            const { snapshot } = await api.proctorSnapshot(sessionId, "audio", blob);
            snapshotId = snapshot?.id || null;
          } catch {
            // see comment above
          }
          resolveClip(snapshotId);
        }
        reportEvent("voice_detected", "warn", `Sustained speech detected (${seconds}s)`, snapshotId);
      },
      onFrameProcessed: (_probabilities, frame) => {
        if (!isFlatSilence(frame)) {
          micLiveSeenRef.current = true;
          micSilentSinceRef.current = null;
          return;
        }
        if (micSilentSinceRef.current === null) {
          micSilentSinceRef.current = Date.now();
          return;
        }
        if (Date.now() - micSilentSinceRef.current >= MIC_SILENT_THRESHOLD_MS) {
          micSilentSinceRef.current = Date.now(); // re-arm — same pattern as gaze above
          reportEvent("mic_silent", "info", "Microphone audio is exactly flat — mic may be muted or disabled");
          if (speechStopRef.current) {
            speechStopRef.current();
            speechStopRef.current = null;
            reportEvent("detector_status", "info", "speech-content detector: switched off — the microphone went silent while it was running");
          }
        }
      },
    })
      .then((detector) => {
        if (cancelled) {
          detector.destroy().catch(() => {});
          return;
        }
        vad = detector;
        vad.start();
        try {
          const t = faceStream.getAudioTracks()[0];
          reportEvent(
            "detector_status",
            "info",
            t
              ? `microphone: ${t.label || "unnamed"} (state ${t.readyState}, muted ${t.muted}, enabled ${t.enabled})`
              : "microphone: no audio track in the camera stream"
          );
        } catch { /* diagnostics only */ }
        // Diagnostic logging — see the gaze/device effects' identical
        // comment above and DECISIONS.md "Phone detection: false-negative
        // fix + sensitivity tuning".
        reportEvent("detector_status", "info", "voice detector: loaded");
      })
      .catch((err) => {
        // CDN unreachable, mic permission revoked, WASM unsupported, etc.
        // — voice detection just never activates for this session, same
        // fail-open contract as gaze detection above. Now logged instead
        // of silent.
        if (!cancelled) reportEvent("detector_status", "info", `voice detector: failed to load — ${err?.message || "unknown error"}`);
      });
    return () => {
      cancelled = true;
      micSilentSinceRef.current = null;
      vad?.destroy().catch(() => {});
    };
  }, [faceStream, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Speech CONTENT detection (see DECISIONS.md "Voice content matching:
  // transcribing exam-relevant speech") — a second, independent layer on
  // top of the VAD effect above. VAD already logs voice_detected for any
  // sustained speech; this additionally transcribes it and, only when
  // the words themselves look exam-relevant ("number 4", "option A", a
  // bare digit/letter said alone, "help me"...), raises a separate,
  // stronger flag carrying the actual matched words as evidence. Not
  // gated behind voiceEvidenceMode — that toggle is about whether an
  // AUDIO CLIP is attached to the plain voice_detected flag; this is a
  // different, always-on (when supported) signal, and its own evidence
  // IS the transcript text, no clip needed.
  useEffect(() => {
    if (!faceStream) return;
    // Phones: the browser speech recogniser fights the camera microphone
    // (audio-capture errors) and leaves the clip recorder with silence, so
    // phones rely on the voice detector + clips only.
    if (isPhoneOrTablet()) {
      reportEvent("detector_status", "info", "speech-content detector: skipped on phones (voice clips are used instead)");
      return;
    }
    if (!isSpeechRecognitionSupported()) {
      // Fails open exactly like every other detector here — Firefox/
      // Safari (no/weak Web Speech API support) simply never gets this
      // layer; the acoustic voice_detected flag above is unaffected.
      reportEvent("detector_status", "info", "speech-content detector: unsupported in this browser");
      return;
    }
    let cancelled = false;
    const detector = createSpeechContentDetector({
      onMatch: async (matchedText) => {
        // Attach the voice clip of this same speech. The transcript and the clip
        // finish at slightly different moments, so use a clip that ended in the
        // last 15 s, or wait a few seconds for it.
        const recentClip = () =>
          lastClipRef.current && Date.now() - lastClipRef.current.endedAt < 15000 ? lastClipRef.current.promise : null;
        let clip = recentClip();
        if (!clip && voiceEvidenceModeRef.current === "record_clip") {
          for (let i = 0; i < 6 && !clip; i++) {
            await new Promise((r) => setTimeout(r, 500));
            clip = recentClip();
          }
        }
        const snapshotId = clip ? await clip : null;
        reportEvent("voice_content_match", "flag", `Said something exam-relevant: "${matchedText}"`, snapshotId);
      },
      onError: (err) => {
        if (!cancelled) reportEvent("detector_status", "info", `speech-content detector: error — ${err}`);
      },
    });
    // Start only once the voice detector has heard real audio, so the two
    // never compete for a microphone that is not delivering sound yet.
    let started = false;
    const begin = () => {
      if (cancelled || started) return;
      started = true;
      detector.start();
      speechStopRef.current = () => detector.stop();
      reportEvent("detector_status", "info", "speech-content detector: loaded");
    };
    const waitStart = Date.now();
    const poll = setInterval(() => {
      if (micLiveSeenRef.current) {
        clearInterval(poll);
        begin();
      } else if (Date.now() - waitStart > 15000) {
        clearInterval(poll);
        reportEvent("detector_status", "info", "speech-content detector: not started — the microphone gave no live audio");
      }
    }, 500);
    return () => {
      cancelled = true;
      clearInterval(poll);
      speechStopRef.current = null;
      detector.stop();
    };
  }, [faceStream, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!faceStream) return;
    const id = setInterval(() => {
      captureFaceSnapshot();
      checkPresenceHeuristic();
    }, FACE_SNAPSHOT_MS);
    return () => clearInterval(id);
  }, [faceStream, sessionId]);

  useEffect(() => {
    if (!screenStream) return;
    const id = setInterval(captureScreenSnapshot, SCREEN_SNAPSHOT_MS);
    return () => clearInterval(id);
  }, [screenStream, sessionId]);

  useEffect(() => {
    // Switching away (rules decided 2026-10-10). A SWITCH is the browser telling
    // us the exam page was hidden: another tab, a minimised window, or another
    // window covering the exam. Every switch is a violation, however short, and
    // is sent as 'flag'. The server turns the first into a lock (2 minutes, or 5
    // if the student was away 10 s or more) and the second into an auto-submit.
    // Only a switch carries a picture of the whole shared screen, taken while the
    // student is away, so staff can download it from the alert.
    //
    // The window merely LOSING FOCUS while the page stays visible (the browser's
    // own "sharing your screen" bar, a notification, a permission prompt, a click
    // into the browser's own controls) is NOT a switch. It is never counted and
    // never locks or ends an exam. If it lasts FOCUS_NOTE_MIN_SEC or more, outside
    // our own camera prompt (lib/proctorShared.js), it is logged as a text-only
    // 'window_focus_lost' warning for a human to review.
    //
    // A switch that is part of a fullscreen exit already counted there is sent as
    // 'info', so one incident is never two strikes.
    const FOCUS_NOTE_MIN_SEC = 2;
    let awaySince = null;
    let evidence = null;
    let handled = false; // the visibility handler and the blur handler both fire for one trip; report it once
    let blurOnly = false; // true while the only signal is the window losing focus (the page never hidden)

    // Starts the screen picture, only once the page is really hidden.
    function startEvidence() {
      if (evidence) return;
      evidence = new Promise((resolve) => {
        setTimeout(() => {
          if (awaySince === null) return resolve(null); // already back: nothing useful to show
          grabScreenEvidence().then(resolve);
        }, 500);
      });
    }

    function beginAway(fromBlur) {
      if (awaySince !== null) {
        if (!fromBlur) {
          blurOnly = false; // the page really got hidden: a switch
          startEvidence();
        }
        return;
      }
      awaySince = Date.now();
      handled = false;
      blurOnly = !!fromBlur && !document.hidden;
      if (!blurOnly) startEvidence();
    }

    function endAway(how) {
      if (awaySince === null) return;
      const startedAt = awaySince;
      const awaySec = Math.round((Date.now() - startedAt) / 1000);
      const wasBlurOnly = blurOnly;
      const pending = evidence;
      awaySince = null;
      evidence = null;
      blurOnly = false;
      if (handled) return;
      handled = true;
      if (wasBlurOnly) {
        // Not a switch. Logged for review only when it lasted a while and was not
        // our own camera prompt. No strike, no lock, no picture.
        if (awaySec >= FOCUS_NOTE_MIN_SEC && !focusGraceOverlaps(startedAt, Date.now())) {
          reportEvent("window_focus_lost", "warn", `Window lost focus for ${awaySec}s while the exam page stayed visible (not counted as a tab switch)`);
        }
        return;
      }
      // Phones and tablets: an interruption under 3 seconds (a pulled-down notification,
      // a call banner) is only logged for review, never counted as leaving the exam.
      if (isPhoneOrTablet() && awaySec < PHONE_MIN_AWAY_SEC) {
        reportEvent("tab_switch", "info", `${how} for ${awaySec}s (phone: under ${PHONE_MIN_AWAY_SEC}s, brief interruption, not counted)`);
        return;
      }
      captureScreenSnapshot();
      captureFaceSnapshot();
      // Phones and tablets: leaving the app is the one violation, counted here
      // (the fullscreen exit it causes is only logged, see below). The "(phone)"
      // tag tells the server to use the phone rules: 2-minute lock, and an
      // automatic submit if the student was away for more than 20 seconds.
      const sameIncident = !isPhoneOrTablet() && Date.now() - lastFullscreenExitAtRef.current < awaySec * 1000 + 4000;
      const severity = sameIncident ? "info" : "flag";
      const detail = `${how} for ${awaySec}s${sameIncident ? " (same incident as the fullscreen exit, counted there)" : ""}${isPhoneOrTablet() ? " (phone)" : ""}`;
      Promise.resolve(pending).then((snapshotId) =>
        reportEvent("tab_switch", severity, detail, snapshotId || undefined).then((result) => {
          if (result?.tabLockout) onTabLockout?.(result.tabLockout);
        })
      );
    }

    function onVisibility() {
      if (document.hidden) {
        hiddenSinceRef.current = Date.now();
        beginAway(false);
      } else {
        hiddenSinceRef.current = null;
        endAway("Away from the exam tab");
      }
    }
    // The window losing focus is tracked only so that, if the page then turns
    // hidden, the switch is timed from the first moment; on its own it is not a
    // switch (see above). Ignored while the submit confirm box is up.
    function onBlur() {
      if (suppressFullscreenExitRef?.current) return;
      beginAway(true);
    }
    function onFocus() {
      if (document.hidden) return; // still hidden: the visibility handler will end it
      endAway("Switched to another window");
    }
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("blur", onBlur);
    window.addEventListener("focus", onFocus);
    return () => {
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("blur", onBlur);
      window.removeEventListener("focus", onFocus);
    };
  }, [sessionId]);

  useEffect(() => {
    function onFullscreenChange() {
      if (document.fullscreenElement) {
        onFullscreenEntered?.();
      } else if (suppressFullscreenExitRef?.current) {
        // The student's own "Submit now?" confirm() dialog forces most
        // browsers out of fullscreen as a side effect of showing a native
        // dialog — that's not a violation, and it was previously flagging
        // and showing the "you left fullscreen" lockout overlay right in
        // the middle of a normal, intentional submission. See DECISIONS.md.
      } else {
        lastFullscreenExitAtRef.current = Date.now();
        if (isPhoneOrTablet()) {
          // Phone rule: leaving the app is what is penalised (see the tab-switch
          // handler above), so a fullscreen exit here is only written to the log.
          reportEvent("fullscreen_exit", "info", "Exited fullscreen during exam (phone: logged only)");
        } else {
          reportEvent("fullscreen_exit", "flag", "Exited fullscreen during exam");
          onFullscreenExited?.();
        }
      }
    }
    document.addEventListener("fullscreenchange", onFullscreenChange);
    return () => document.removeEventListener("fullscreenchange", onFullscreenChange);
  }, [sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Deterrents, not a lockdown: a web page cannot actually block devtools
  // or force a native kiosk mode the way a dedicated proctoring client
  // can. This blocks the easy paths (right-click, copy/paste/cut
  // anywhere on the exam) and logs a best-effort devtools-open guess —
  // useful signal for a human reviewer, not a guarantee nothing happened.
  useEffect(() => {
    function block(e) {
      e.preventDefault();
      reportEvent(e.type, "warn", `Blocked ${e.type} during exam`);
    }
    document.addEventListener("contextmenu", block);
    document.addEventListener("copy", block);
    document.addEventListener("cut", block);
    document.addEventListener("paste", block);
    return () => {
      document.removeEventListener("contextmenu", block);
      document.removeEventListener("copy", block);
      document.removeEventListener("cut", block);
      document.removeEventListener("paste", block);
    };
  }, [sessionId]);

  useEffect(() => {
    let wasOpen = false;
    const THRESHOLD = 160; // px gap between outer/inner window size — a common devtools heuristic
    const id = setInterval(() => {
      const isOpen =
        window.outerWidth - window.innerWidth > THRESHOLD ||
        window.outerHeight - window.innerHeight > THRESHOLD;
      if (isOpen && !wasOpen) {
        reportEvent("devtools_suspected", "flag", "Window size gap suggests devtools may be open");
      }
      wasOpen = isOpen;
    }, 4000);
    return () => clearInterval(id);
  }, [sessionId]);

  useEffect(() => {
    const track = screenStream?.getVideoTracks()[0];
    if (!track) return;
    const onEnded = () => {
      reportEvent("screen_share_stopped", "flag", "Screen sharing stopped mid-exam");
      // Screen sharing is mandatory throughout the exam (see ExamRoom's
      // blocking overlay) — logging the flag isn't enough on its own,
      // the exam needs to actually stop accepting answers until it's
      // restored, which ExamRoom owns since it holds the stream refs.
      onScreenShareEnded?.();
    };
    track.addEventListener("ended", onEnded);
    return () => track.removeEventListener("ended", onEnded);
  }, [screenStream, sessionId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Live-escalation responder: answers a staff member's "watch" request by
  // opening a peer-to-peer WebRTC connection over the same face/screen
  // streams already being sampled for snapshots above. The signaling
  // socket (offer/answer/ICE relay only — no media touches the server)
  // is server/src/ws/signaling.js.
  useEffect(() => {
    if (!faceStream && !screenStream) return;
    const ws = openSignalingSocket();
    const peers = new Map(); // watchId -> RTCPeerConnection

    ws.addEventListener("open", () => {
      ws.send(JSON.stringify({ type: "register-student", sessionId, token: getSessionToken(String(sessionId).toLowerCase()) }));
    });

    ws.addEventListener("message", async (event) => {
      let msg;
      try {
        msg = JSON.parse(event.data);
      } catch {
        return;
      }

      if (msg.type === "watch-request") {
        const stream = msg.kind === "screen" ? screenStream : faceStream;
        if (!stream) return;
        const pc = new RTCPeerConnection({ iceServers: await getIceServers() });
        stream.getTracks().forEach((track) => pc.addTrack(track, stream));
        pc.onicecandidate = (e) => {
          if (e.candidate) {
            ws.send(JSON.stringify({ type: "ice", watchId: msg.watchId, candidate: e.candidate }));
          }
        };
        peers.set(msg.watchId, pc);
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          ws.send(JSON.stringify({ type: "offer", watchId: msg.watchId, sdp: pc.localDescription }));
        } catch {
          pc.close();
          peers.delete(msg.watchId);
        }
      }

      if (msg.type === "answer") {
        const pc = peers.get(msg.watchId);
        if (pc) {
          try {
            await pc.setRemoteDescription(msg.sdp);
          } catch {
            // ignore — a stale/duplicate answer after the watch already ended
          }
        }
      }

      if (msg.type === "ice" && msg.candidate) {
        const pc = peers.get(msg.watchId);
        if (pc) {
          try {
            await pc.addIceCandidate(msg.candidate);
          } catch {
            // benign — a candidate can arrive after the connection already closed
          }
        }
      }

      if (msg.type === "stop-watch") {
        const pc = peers.get(msg.watchId);
        if (pc) {
          pc.close();
          peers.delete(msg.watchId);
        }
      }
    });

    return () => {
      peers.forEach((pc) => pc.close());
      peers.clear();
      ws.close();
    };
  }, [sessionId, faceStream, screenStream]);

  return (
    <div className={onPhone ? "proctor-hidden-video proctor-phone-selfview" : "proctor-hidden-video"}>
      <video ref={faceVideoRef} autoPlay playsInline muted />
      <video ref={screenVideoRef} autoPlay playsInline muted />
    </div>
  );
}
