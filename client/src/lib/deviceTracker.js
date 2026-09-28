// Client-side phone/device detection (decided 2026-09-25, see
// DECISIONS.md "Phone detection: object detection"). Gaze detection
// (gazeTracker.js) only ever answers "which way is the head pointed" —
// it cannot tell a student is holding a phone up close, near the camera,
// without turning their head or losing face tracking. This is a
// genuinely different signal: MediaPipe's Object Detector task, looking
// specifically for the "cell phone" category from its COCO-trained
// EfficientDet-Lite model, independent of head pose entirely.
//
// Same `@mediapipe/tasks-vision` package already loaded for gaze
// detection — no new npm dependency, just a second task from the same
// library, loaded from the same WASM runtime. The model itself is a
// second CDN fetch (Google's model-hosting bucket, same as the face
// landmarker), disclosed the same way.
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/object_detector/efficientdet_lite0/float16/1/efficientdet_lite0.tflite";

// Lowered from 0.5 to 0.35 (decided 2026-09-25, see DECISIONS.md "Phone
// detection: false-negative fix + sensitivity tuning") after a real
// missed-phone incident — explicit tradeoff, made knowingly: this widens
// what counts as a "cell phone" candidate, which will also let through
// more non-phone objects (a calculator, a dark rectangular case, a remote)
// as candidates. That's an acceptable cost here specifically because a
// detection is still just a human-reviewed flag (see DECISIONS.md "log +
// let a human judge"), never an automatic penalty by itself — the
// student's actual screen-lock still requires this same confidence floor
// PLUS the "seen across enough checks" logic in ProctorRuntime.jsx, so a
// one-off misread doesn't lock anyone out on its own. One shared constant,
// used both when configuring the detector itself and when filtering its
// results, so the two can never drift apart.
export const PHONE_SCORE_THRESHOLD = 0.35;

let detectorPromise = null;

// GPU→CPU fallback (added 2026-09-25, see DECISIONS.md "Phone detection:
// diagnostic events made visible"): `delegate: "GPU"` previously had no
// fallback at all — on a machine/browser combo without usable GPU
// acceleration (common on older/low-end laptops, some virtualized or
// remote-desktop setups, some Linux GPU driver combos), MediaPipe's
// createFromOptions can reject outright, which this file's own
// try/catch propagates up to ProctorRuntime.jsx as "detector: failed to
// load" — but until that diagnostic event was actually surfaced (see the
// staff.js/StaffDashboard.jsx changes alongside this one), that
// failure was completely silent to everyone: no crash, no alert, phone
// detection simply never ran for that student's whole exam. Retrying
// once with `delegate: "CPU"` (slower per-frame, but still runs inside
// the existing 2s poll interval — see DEVICE_CHECK_MS in
// ProctorRuntime.jsx) turns a silent total failure into "detection still
// works, just on the CPU path" for that whole class of machine.
export function loadObjectDetector() {
  if (!detectorPromise) {
    detectorPromise = import("@mediapipe/tasks-vision").then(({ ObjectDetector, FilesetResolver }) =>
      FilesetResolver.forVisionTasks(WASM_BASE).then((fileset) =>
        ObjectDetector.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          maxResults: 5,
          scoreThreshold: PHONE_SCORE_THRESHOLD,
        }).catch(() =>
          ObjectDetector.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            maxResults: 5,
            scoreThreshold: PHONE_SCORE_THRESHOLD,
          })
        )
      )
    );
  }
  return detectorPromise;
}

// Returns the top "cell phone" detection above the confidence floor, or
// null. Matched by a loose /phone/i test on the category name rather than
// an exact string, since label casing/spacing can vary by model export —
// deliberately not narrowed further (e.g. excluding "telephone") since a
// false match here just means one extra human-reviewed flag, not an
// automatic penalty (see DECISIONS.md "log + let a human judge").
// *Confidence threshold and the "how long visible before it counts" logic
// in ProctorRuntime.jsx are still tunable defaults, not calibrated
// against a real classroom — expect to keep revisiting after live use,
// same caveat as every other detector in this codebase.*
export function findPhoneDetection(result) {
  const detections = result?.detections || [];
  for (const d of detections) {
    const top = d.categories?.[0];
    if (top && top.score >= PHONE_SCORE_THRESHOLD && /phone/i.test(top.categoryName || "")) return top;
  }
  return null;
}
