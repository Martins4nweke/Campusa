import { useEffect, useRef } from "react";
import { api } from "../lib/api.js";
import { enqueue } from "../lib/offlineQueue.js";
import { openSignalingSocket, getIceServers } from "../lib/rtc.js";
import { loadFaceLandmarker, isGazeAway, yawSide } from "../lib/gazeTracker.js";
import { createVoiceDetector, isFlatSilence, encodeWav } from "../lib/voiceTracker.js";
import { createSpeechContentDetector, isSpeechRecognitionSupported } from "../lib/speechContentTracker.js";
import { loadObjectDetector, findPhoneDetection } from "../lib/deviceTracker.js";
import { focusGraceOverlaps } from "../lib/proctorShared.js";

const FACE_SNAPSHOT_MS = 8000;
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
// see DECISIONS.md "Gaze threshold lowered to 5s — rule + tradeoff").
// At 5s, GAZE_LOCKOUT_AFTER=3 separate violations (server/src/routes/
// proctor.js) can now come from three unrelated brief glances spread
// anywhere across the exam, not just one long look-away — a materially
// different, stricter rule than the original 20s version. Still a
// tunable starting point, not a calibrated number.
const GAZE_AWAY_THRESHOLD_MS = 5000;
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
  const secondFaceSinceRef = useRef(null);
  const voiceEvidenceModeRef = useRef(voiceEvidenceMode);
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

  useEffect(() => {
    if (faceVideoRef.current && faceStream) faceVideoRef.current.srcObject = faceStream;
  }, [faceStream]);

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
    const NEVER_ESCALATES = new Set(["voice_detected", "voice_content_match", "device_detected", "second_person_detected"]);
    const duringPenalty = severity !== "info" && !NEVER_ESCALATES.has(eventType) && penaltyActiveRef.current;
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
      if (duringPenalty) onViolationDuringPenalty?.(eventType, detail);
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
      // screen (see NEVER_ESCALATES).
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
        // The head-turned frame is attached as evidence, so the examiner
        // can see what the student was doing.
        grabFaceEvidence().then((snapshotId) =>
          reportEvent("gaze_away", "warn", `Head turned away from camera for ${Math.round(offMs / 1000)}s`, snapshotId).then((result2) => {
            if (!result2) return;
            if (result2.autoSubmit) onGazeAutoSubmit?.();
            else if (result2.lockout) onGazeLockout?.(result2.lockout);
            else if (result2.gazeStrike) onGazeWarning?.(result2.gazeStrike);
          })
        );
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
          try {
            const blob = encodeWav(audio, 16000);
            const { snapshot } = await api.proctorSnapshot(sessionId, "audio", blob);
            snapshotId = snapshot?.id || null;
          } catch {
            // see comment above
          }
        }
        reportEvent("voice_detected", "warn", `Sustained speech detected (${seconds}s)`, snapshotId);
      },
      onFrameProcessed: (_probabilities, frame) => {
        if (!isFlatSilence(frame)) {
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
    if (!isSpeechRecognitionSupported()) {
      // Fails open exactly like every other detector here — Firefox/
      // Safari (no/weak Web Speech API support) simply never gets this
      // layer; the acoustic voice_detected flag above is unaffected.
      reportEvent("detector_status", "info", "speech-content detector: unsupported in this browser");
      return;
    }
    let cancelled = false;
    const detector = createSpeechContentDetector({
      onMatch: (matchedText) => {
        reportEvent("voice_content_match", "flag", `Said something exam-relevant: "${matchedText}"`);
      },
      onError: (err) => {
        if (!cancelled) reportEvent("detector_status", "info", `speech-content detector: error — ${err}`);
      },
    });
    detector.start();
    reportEvent("detector_status", "info", "speech-content detector: loaded");
    return () => {
      cancelled = true;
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
    // Switching away (to another tab or another window) is handled here.
    //   * A REAL switch: the page is hidden (another tab, minimised, Win+Tab).
    //     Up to 2 seconds away is a "short" switch, sent as 'info': the server
    //     forgives the first two, and makes the third (and any longer one) a
    //     penalty (see proctor.js). More than 2 seconds away is sent as 'flag'.
    //   * FOCUS ONLY: the window lost focus but the page was never hidden
    //     (Alt+Tab with the exam still fullscreen, but ALSO the browser's own
    //     "sharing your screen" bar, permission prompts, our own camera opening,
    //     a Windows notification). Those used to be counted as switches and
    //     penalised students who never left. Now a focus-only loss is ignored
    //     unless it lasts BLUR_ONLY_MIN_SEC or more AND does not overlap a window
    //     where our own camera/prompt was taking focus (see lib/proctorShared.js).
    //     When it is reported, the detail ends "(window focus only)".
    // A picture of the whole shared screen is taken shortly after the student
    // leaves, so the invigilator can see what was open, and attached to the
    // alert so it can be downloaded.
    const BLUR_ONLY_MIN_SEC = 3;
    let awaySince = null;
    let evidence = null;
    let handled = false; // the visibility handler and the blur handler both fire for one trip; report it once
    let blurOnly = false; // true while the only signal is the window losing focus (the page never hidden)

    function beginAway(fromBlur) {
      if (awaySince !== null) {
        if (!fromBlur) blurOnly = false; // the page really got hidden: a real switch
        return;
      }
      awaySince = Date.now();
      handled = false;
      blurOnly = !!fromBlur && !document.hidden;
      // A focus-only loss waits until it has lasted long enough to matter, so a
      // brief flicker never uploads a screen picture.
      const evidenceDelayMs = blurOnly ? BLUR_ONLY_MIN_SEC * 1000 + 300 : 700;
      evidence = new Promise((resolve) => {
        setTimeout(() => {
          if (awaySince === null) return resolve(null); // already back: nothing useful to show
          grabScreenEvidence().then(resolve);
        }, evidenceDelayMs);
      });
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
      // Focus-only loss that was brief, or that overlapped our own camera/prompt:
      // not a switch. Nothing is reported and nothing counts toward the penalty.
      if (wasBlurOnly && (awaySec < BLUR_ONLY_MIN_SEC || focusGraceOverlaps(startedAt, Date.now()))) {
        handled = true;
        return;
      }
      captureScreenSnapshot();
      captureFaceSnapshot();
      if (handled) return;
      handled = true;
      if (awaySec < 1) return; // a flicker, not a switch
      const severity = awaySec > 2 ? "flag" : "info";
      const detail = `${how} for ${awaySec}s${wasBlurOnly ? " (window focus only)" : ""}`;
      // Already serving a penalty: even a 2-second switch ends the exam.
      // (reportEvent escalates 'flag' ones itself; this covers the 2 s 'info' case.)
      // Skipped when this same Win+Tab-style move also just left fullscreen:
      // that is one incident, already penalised by the fullscreen lock.
      const sameIncident = Date.now() - lastFullscreenExitAtRef.current < awaySec * 1000 + 4000;
      const escalateShort = severity === "info" && awaySec >= 2 && penaltyActiveRef.current && !sameIncident;
      Promise.resolve(pending).then((snapshotId) =>
        reportEvent("tab_switch", severity, detail, snapshotId || undefined).then((result) => {
          if (result?.tabLockout) onTabLockout?.(result.tabLockout);
          if (escalateShort) onViolationDuringPenalty?.("tab_switch", detail);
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
    // Alt+Tab to another window with the exam still fullscreen does not hide
    // the page, so visibilitychange never fires; the window losing focus is
    // the signal for that. Ignored while the submit confirm box is up.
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
        reportEvent("fullscreen_exit", "flag", "Exited fullscreen during exam");
        onFullscreenExited?.();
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
      ws.send(JSON.stringify({ type: "register-student", sessionId }));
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
    <div className="proctor-hidden-video">
      <video ref={faceVideoRef} autoPlay playsInline muted />
      <video ref={screenVideoRef} autoPlay playsInline muted />
    </div>
  );
}
