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

let graces = []; // { from, until } timestamps

// Call when something of OURS is about to take window focus (a camera or
// permission prompt). It returns a function to call as soon as that is over;
// the grace then lasts only a moment longer. Capped at 30 s so a bug can never
// leave focus loss unwatched. It must cover only the real prompt: a longer
// grace would let a student switch tabs inside it.
export function beginFocusGrace() {
  const now = Date.now();
  graces = graces.filter((g) => g.until > now - 60000);
  const g = { from: now, until: now + 30000 };
  graces.push(g);
  return (afterMs = 1500) => {
    g.until = Date.now() + afterMs;
  };
}

// True if the window [from, to] overlaps any grace window.
export function focusGraceOverlaps(from, to) {
  return graces.some((g) => from <= g.until && to >= g.from);
}
