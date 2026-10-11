// Opening the face camera, the same way on the device check and in the exam.
//
// Phones and tablets have two cameras: the front (selfie) one looks at the
// student, the back one looks away. Only the front camera is ever requested on
// a phone. Laptops and desktops keep the camera the student picked.
//
// Any camera already open is released BEFORE the next one is requested. Phones
// (Android especially) cannot hold two cameras at once, and a second request
// while the first is still open is what leaves a black preview.

export function isPhoneOrTablet() {
  if (typeof navigator === "undefined") return false;
  if (navigator.userAgentData?.mobile) return true;
  const ua = navigator.userAgent || "";
  if (/Android|iPhone|iPad|iPod|Mobile/i.test(ua)) return true;
  // iPadOS reports itself as a Mac but has a touch screen.
  return /Macintosh/i.test(ua) && (navigator.maxTouchPoints || 0) > 1;
}

export function stopStream(stream) {
  stream?.getTracks?.().forEach((t) => {
    try {
      t.stop();
    } catch {
      // already stopped
    }
  });
}

// previous: a stream to release first (optional). deviceId: the laptop camera
// the student chose (ignored on phones). audio: also open the microphone.
export async function openFaceCamera({ deviceId = "", audio = true, previous = null } = {}) {
  stopStream(previous);
  if (previous) await new Promise((r) => setTimeout(r, 150)); // let the device settle before reopening

  const size = { width: { ideal: 1280 }, height: { ideal: 720 } };
  // Raw microphone for proctoring: browser noise suppression / echo
  // cancellation can gate quiet speech to digital silence, which is what the
  // voice detector then "hears". Gain control stays on so distant talking is audible.
  const audioConstraints = audio ? { echoCancellation: false, noiseSuppression: false, autoGainControl: true } : false;
  if (isPhoneOrTablet()) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { facingMode: { exact: "user" }, ...size }, audio: audioConstraints });
    } catch (err) {
      if (err?.name === "NotAllowedError" || err?.name === "SecurityError") throw err;
      // Some phones do not accept "exact": ask for the front camera as a preference.
      return navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: "user" }, ...size }, audio: audioConstraints });
    }
  }
  if (deviceId) {
    try {
      return await navigator.mediaDevices.getUserMedia({ video: { deviceId: { exact: deviceId } }, audio: audioConstraints });
    } catch (err) {
      // The chosen camera (often a virtual one) went away: fall back to the default.
      if (err?.name !== "OverconstrainedError" && err?.name !== "NotFoundError") throw err;
    }
  }
  return navigator.mediaDevices.getUserMedia({ video: true, audio: audioConstraints });
}

// { label, facing: 'front' | 'back' | 'unknown' } for the camera in a stream.
export function describeCamera(stream) {
  const track = stream?.getVideoTracks?.()[0];
  const label = track?.label || "";
  const mode = track?.getSettings?.().facingMode;
  let facing = "unknown";
  if (mode === "user") facing = "front";
  else if (mode === "environment") facing = "back";
  else if (/back|rear|environment|facing back/i.test(label)) facing = "back";
  else if (/front|user|facetime|facing front/i.test(label)) facing = "front";
  return { label, facing };
}

export const FACE_CHECK_KEY = "varsitor:facecheck:";
