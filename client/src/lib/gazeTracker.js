// Client-side gaze/head-pose detection (see DECISIONS.md "Proctoring:
// gaze + voice monitoring", Stage 2). Runs entirely in the student's
// browser via a small face-landmark model loaded through WebAssembly —
// no server round trip per frame, no image ever leaves the browser for
// this specific check (the existing periodic face *snapshot* upload in
// ProctorRuntime.jsx is separate and unrelated).
//
// External dependency, disclosed like the TURN provider in
// DEPLOYMENT.md: both the WASM runtime and the ~6MB model weights load
// from public CDNs (jsDelivr / Google's model-hosting bucket) the first
// time a student's browser needs them per session, then are
// browser-cached. This is the standard, documented way to use
// MediaPipe's Face Landmarker — the model file itself isn't published
// to npm (too large to ship in the repo). If either fails to load (CDN
// outage, restrictive network), gaze detection simply never activates
// for that session rather than blocking the exam — see the try/catch
// around `loadFaceLandmarker()`'s caller in ProctorRuntime.jsx.
//
// `@mediapipe/tasks-vision`'s own JS wrapper is a genuinely large
// dependency (~150KB gzipped) that only ExamRoom's proctoring ever
// needs — this app has no route-based code-splitting, so a static
// top-level import here would land that weight in every single page's
// bundle (a lecturer opening Grading would download it for no reason).
// A dynamic import() instead makes Vite split it into its own chunk,
// fetched only the first time loadFaceLandmarker() actually runs.
const WASM_BASE = "https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm";
const MODEL_URL =
  "https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task";

let landmarkerPromise = null;

// GPU→CPU fallback (added 2026-09-25, see DECISIONS.md "Phone detection:
// diagnostic events made visible" — same reasoning applied here for
// consistency: this file had the identical no-fallback gap as
// deviceTracker.js, just for gaze instead of phone detection).
export function loadFaceLandmarker() {
  if (!landmarkerPromise) {
    landmarkerPromise = import("@mediapipe/tasks-vision").then(({ FaceLandmarker, FilesetResolver }) =>
      FilesetResolver.forVisionTasks(WASM_BASE).then((fileset) =>
        FaceLandmarker.createFromOptions(fileset, {
          baseOptions: { modelAssetPath: MODEL_URL, delegate: "GPU" },
          runningMode: "VIDEO",
          numFaces: 2, // 2 so a second person in frame can be noticed (see ProctorRuntime second_person_detected)
          minFaceDetectionConfidence: 0.5,
          minFacePresenceConfidence: 0.5,
        }).catch(() =>
          FaceLandmarker.createFromOptions(fileset, {
            baseOptions: { modelAssetPath: MODEL_URL, delegate: "CPU" },
            runningMode: "VIDEO",
            numFaces: 2,
            minFaceDetectionConfidence: 0.5,
            minFacePresenceConfidence: 0.5,
          })
        )
      )
    );
  }
  return landmarkerPromise;
}

// Landmark indices from MediaPipe's face-mesh topology (468/478-point
// model): the nose tip and the two outer eye corners. A ratio between
// these three points, rather than decomposing the (also available)
// facial transformation matrix — the ratio's meaning is trivial to
// verify by inspection (0.5 = nose horizontally centered between the
// eyes, further from 0.5 = head turned), where a 4x4 matrix's
// row/column-major convention is not something to get right from
// memory without a camera to actually test against.
const NOSE_TIP = 1;
const LEFT_EYE_OUTER = 33;
const RIGHT_EYE_OUTER = 263;

// Returns null if no face was found (or the detection is too degenerate
// to trust), else a number that is ~0.5 when facing the camera and
// moves away from 0.5 as the head turns to either side. Deliberately
// doesn't report *which* side — video isn't guaranteed unmirrored in
// every browser/OS combo, and only the magnitude matters for "is the
// head turned away," not the direction.
export function yawOffCenterRatio(result) {
  const landmarks = result?.faceLandmarks?.[0];
  if (!landmarks) return null;
  const nose = landmarks[NOSE_TIP];
  const left = landmarks[LEFT_EYE_OUTER];
  const right = landmarks[RIGHT_EYE_OUTER];
  if (!nose || !left || !right) return null;
  const span = right.x - left.x;
  if (Math.abs(span) < 1e-6) return null; // degenerate detection (eyes ~coincide) — ignore this frame
  return (nose.x - left.x) / span;
}

// How far the ratio above may drift from dead-center (0.5) before it
// counts as "looking away." *This number is a starting default, not a
// calibrated one* — it can't be tuned without a real camera, real
// lighting, and real head geometry to test against, which this build
// environment has no way to do. Expect to adjust it after watching how
// it behaves for actual students; see DECISIONS.md.
export const YAW_OFF_CENTER_THRESHOLD = 0.15;

export function isYawOffCenter(result) {
  const ratio = yawOffCenterRatio(result);
  if (ratio === null) return false; // no face / bad detection — see isGazeAway below, which is what ProctorRuntime actually uses
  return Math.abs(ratio - 0.5) > YAW_OFF_CENTER_THRESHOLD;
}

// Bug fix (2026-09-25, see DECISIONS.md): isYawOffCenter alone missed the
// single most common real-world violation — a student tilting their head
// DOWN to look at a phone/notes in their lap. Yaw only measures
// left-right turn, and a downward tilt at a typical laptop-camera angle
// very often makes the face-landmark model lose the face entirely (the
// camera mostly sees the top of the head), which the yaw check treated as
// "fine" (deferring to the separate, much slower/coarser "no_face" pixel-
// variance heuristic — which a hand or desk edge in frame usually doesn't
// trip either). isGazeAway is what ProctorRuntime now actually polls: no
// face landmarks detected at all now counts as "away," same as a
// confirmed off-center yaw — either way, the student isn't demonstrably
// facing the camera.
// Which way the student's head is turned, from the student's own point of
// view ("left" = toward their left hand). Used for Scratch mode, where
// looking toward the side the student chose (where their paper is) is allowed.
// Assumes the camera frame is NOT mirrored (the raw frame MediaPipe sees).
// If real-camera testing shows the sides swapped, flip this one constant.
export const FRAME_IS_MIRRORED = false;
export function yawSide(result) {
  const ratio = yawOffCenterRatio(result);
  if (ratio === null || Math.abs(ratio - 0.5) <= YAW_OFF_CENTER_THRESHOLD) return null;
  const towardStudentsRight = ratio < 0.5; // nose toward image-left = student's right
  const right = FRAME_IS_MIRRORED ? !towardStudentsRight : towardStudentsRight;
  return right ? "right" : "left";
}

export function isGazeAway(result) {
  const landmarks = result?.faceLandmarks?.[0];
  if (!landmarks) return true;
  return isYawOffCenter(result);
}
