import { useEffect, useRef, useState } from "react";
import { loadFaceLandmarker } from "../lib/gazeTracker.js";

const FACE_SEEN_MS = 3000; // the face must be in view this long
const LOAD_TIMEOUT_MS = 20000; // the face tool downloads on first use; give up after this
const NOT_SEEN_AFTER_MS = 20000; // then tell staff, and keep waiting

// Shown after a lock ends or the connection comes back. The exam stays covered
// until the student's face has been seen for about 3 seconds in the exam camera.
// The exam timer keeps running meanwhile. If the face tool cannot load, the check
// is skipped and noted, so a student is not stuck by something outside their control.
//
// onDone(result): { ok: true } | { skipped: true, reason }
// onNotSeen(): called once if no face is seen after 20 seconds (staff are told)
export default function FaceRecheck({ stream, onDone, onNotSeen }) {
  const videoRef = useRef(null);
  const doneRef = useRef(onDone);
  const notSeenRef = useRef(onNotSeen);
  doneRef.current = onDone;
  notSeenRef.current = onNotSeen;
  const [progress, setProgress] = useState(0);
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    const v = videoRef.current;
    if (v && stream) {
      v.srcObject = stream;
      v.play?.().catch(() => {});
    }
  }, [stream]);

  useEffect(() => {
    let cancelled = false;
    let timer = null;
    const startedAt = Date.now();
    let seenSince = null;
    let lastSeen = 0;
    let told = false;

    (async () => {
      let landmarker;
      try {
        landmarker = await Promise.race([
          loadFaceLandmarker(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("timed out loading the face tool")), LOAD_TIMEOUT_MS)),
        ]);
      } catch (err) {
        if (!cancelled) doneRef.current({ skipped: true, reason: err?.message || "face tool could not load" });
        return;
      }
      if (cancelled) return;
      timer = setInterval(() => {
        const video = videoRef.current;
        if (!video || !video.videoWidth) return;
        let result;
        try {
          result = landmarker.detectForVideo(video, performance.now());
        } catch {
          return;
        }
        const now = Date.now();
        if ((result?.faceLandmarks?.length || 0) >= 1) {
          lastSeen = now;
          if (seenSince === null) seenSince = now;
          setProgress(Math.min(1, (now - seenSince) / FACE_SEEN_MS));
          setStuck(false);
          if (now - seenSince >= FACE_SEEN_MS) {
            clearInterval(timer);
            timer = null;
            doneRef.current({ ok: true });
          }
        } else {
          if (seenSince !== null && now - lastSeen > 1000) {
            seenSince = null;
            setProgress(0);
          }
          if (now - startedAt > NOT_SEEN_AFTER_MS) {
            setStuck(true);
            if (!told) {
              told = true;
              notSeenRef.current?.();
            }
          }
        }
      }, 300);
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, []);

  return (
    <div className="screen-lost-overlay" role="alertdialog" aria-label="Face check">
      <div className="card screen-lost-card">
        <span className="eyebrow">Quick face check</span>
        <h1 style={{ marginTop: 8 }}>Look at the camera to continue</h1>
        <p className="onboard-lede">
          Your timer is still running. Face the camera for about 3 seconds and the exam comes back.
        </p>
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          style={{ width: "100%", maxWidth: 320, borderRadius: 8, background: "#000", display: "block", margin: "0 auto 12px" }}
        />
        <div className="screen-lost-countdown mono">Looking for your face… {Math.round(progress * 100)}%</div>
        {stuck && (
          <div className="error-box" style={{ marginTop: 10 }}>
            We can't see your face. Make sure this is the front camera, with good light on your face,
            and look at the screen. Staff have been told.
          </div>
        )}
      </div>
    </div>
  );
}
