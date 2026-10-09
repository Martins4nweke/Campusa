// Small shared helpers between the exam page, the proctoring runtime and the
// page-photo camera, so they don't have to be wired through props.
//
// 1. The exam's live face camera. PhotoCapture used to open a SECOND camera
//    stream next to the one proctoring already holds. On many laptops that gives
//    a black or frozen picture. It now reuses this one while the exam is running.
// 2. "Focus grace" windows. Our own camera, permission prompts and the browser's
//    screen-sharing bar can take window focus for a moment. That is not the
//    student switching windows, so ProctorRuntime ignores a focus loss that
//    overlaps one of these windows.

let faceStream = null;

export function setSharedFaceStream(stream) {
  faceStream = stream || null;
}

// The face stream, only if its camera track is still live (never an ended one).
export function getLiveSharedFaceStream() {
  const track = faceStream?.getVideoTracks?.()[0];
  return track && track.readyState === "live" ? faceStream : null;
}

let graces = []; // [from, until] timestamps

export function markFocusGrace(ms = 8000) {
  const now = Date.now();
  graces = graces.filter(([, until]) => until > now - 60000);
  graces.push([now, now + ms]);
}

// True if the window [from, to] overlaps any grace window.
export function focusGraceOverlaps(from, to) {
  return graces.some(([gFrom, gUntil]) => from <= gUntil && to >= gFrom);
}
