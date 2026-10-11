import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import { loadFaceLandmarker } from "../lib/gazeTracker.js";
import { openFaceCamera, describeCamera, isPhoneOrTablet, stopStream, FACE_CHECK_KEY } from "../lib/cameraSetup.js";
import "./Onboarding.css";

// Phones and tablets (iPhone Safari, most Android browsers) have a camera
// but cannot share their screen. They sit exams camera-only, so only the
// camera API is required of the browser; screen sharing is required only
// where the browser can do it.
const hasCamera =
  typeof navigator !== "undefined" &&
  !!navigator.mediaDevices &&
  !!navigator.mediaDevices.getUserMedia;
const canShareScreen = hasCamera && !!navigator.mediaDevices.getDisplayMedia;
const cameraOnly = hasCamera && !canShareScreen;
const browserOk = hasCamera;

const CAMERA_KEY_PREFIX = "varsitor:camera:";
const FACE_SEEN_MS = 3000; // a face must be in view this long before Continue unlocks
const FACE_LOAD_TIMEOUT_MS = 20000; // the face tool downloads on first use; give up after this
const FACE_HINT_AFTER_MS = 12000; // then tell the student what to fix
const onPhone = isPhoneOrTablet();

export default function DeviceCheck() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const videoRef = useRef(null);
  const streamRef = useRef(null);

  const [camera, setCamera] = useState("pending"); // pending | ok | fail
  const [mic, setMic] = useState("pending");
  const [screenShare, setScreenShare] = useState("pending");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);
  // Face check: idle | looking | notseen | ok | skipped
  const [face, setFace] = useState("idle");
  const [faceProgress, setFaceProgress] = useState(0); // 0..1
  const [streamVersion, setStreamVersion] = useState(0); // bumps each time a new camera stream opens
  const [cameraName, setCameraName] = useState("");

  // Some students proctor from a phone/DSLR/whatever bridged in as a
  // virtual webcam (iVCam, DroidCam, OBS Virtual Camera, a real USB
  // capture card) rather than their laptop's built-in camera. The
  // browser exposes every one of those as an ordinary videoinput
  // device once permission is granted — this just lets the student
  // pick which one Varsitor actually uses, instead of silently
  // defaulting to whichever the browser picks first.
  const [cameras, setCameras] = useState([]); // [{ deviceId, label }]
  const [selectedCameraId, setSelectedCameraId] = useState(
    () => sessionStorage.getItem(CAMERA_KEY_PREFIX + sessionId) || ""
  );

  useEffect(() => {
    return () => {
      stopStream(streamRef.current);
    };
  }, []);

  // The preview <video> only exists once the camera is "ok", which is after the
  // stream was opened, so attach the stream here, when the element is really there.
  useEffect(() => {
    if (camera === "ok" && videoRef.current && streamRef.current) {
      videoRef.current.srcObject = streamRef.current;
      videoRef.current.play?.().catch(() => {});
    }
  }, [camera, streamVersion]);

  // Face check: the face must be seen for about 3 seconds before Continue works.
  // If the face tool cannot load (no internet to its library), the check is
  // skipped and noted, so a student is not blocked by something outside their control.
  useEffect(() => {
    if (camera !== "ok" || !streamVersion) return;
    let cancelled = false;
    let timer = null;
    setFace("looking");
    setFaceProgress(0);
    sessionStorage.removeItem(FACE_CHECK_KEY + sessionId);
    const startedAt = Date.now();
    let seenSince = null;
    let lastSeen = 0;

    (async () => {
      let landmarker;
      try {
        landmarker = await Promise.race([
          loadFaceLandmarker(),
          new Promise((_, reject) => setTimeout(() => reject(new Error("timed out loading the face tool")), FACE_LOAD_TIMEOUT_MS)),
        ]);
      } catch (err) {
        if (cancelled) return;
        sessionStorage.setItem(FACE_CHECK_KEY + sessionId, `skipped: ${err?.message || "face tool could not load"}`);
        setFace("skipped");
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
          const seenFor = now - seenSince;
          setFaceProgress(Math.min(1, seenFor / FACE_SEEN_MS));
          setFace((f) => (f === "notseen" ? "looking" : f));
          if (seenFor >= FACE_SEEN_MS) {
            clearInterval(timer);
            timer = null;
            sessionStorage.setItem(FACE_CHECK_KEY + sessionId, "passed");
            setFace("ok");
          }
        } else {
          if (seenSince !== null && now - lastSeen > 1000) {
            seenSince = null; // the face left the picture: count again from zero
            setFaceProgress(0);
          }
          if (now - startedAt > FACE_HINT_AFTER_MS) setFace((f) => (f === "looking" ? "notseen" : f));
        }
      }, 300);
    })();

    return () => {
      cancelled = true;
      if (timer) clearInterval(timer);
    };
  }, [camera, streamVersion, sessionId]);

  async function refreshCameraList() {
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const cams = devices
        .filter((d) => d.kind === "videoinput")
        .map((d, i) => ({ deviceId: d.deviceId, label: d.label || `Camera ${i + 1}` }));
      setCameras(cams);
      return cams;
    } catch {
      return [];
    }
  }

  // Device labels are blank until the browser has granted camera
  // permission at least once, and a device plugged in after that
  // (e.g. starting iVCam mid-setup) doesn't appear until re-enumerated
  // — both handled by refreshing on the devicechange event too.
  useEffect(() => {
    navigator.mediaDevices?.addEventListener?.("devicechange", refreshCameraList);
    return () => navigator.mediaDevices?.removeEventListener?.("devicechange", refreshCameraList);
  }, []);

  async function testCameraAndMic(deviceId) {
    setError(null);
    setFace("idle");
    setFaceProgress(0);
    try {
      // The old camera is released before the next one is opened (phones cannot
      // hold two), and a phone is only ever given its front camera.
      const previous = streamRef.current;
      streamRef.current = null;
      const stream = await openFaceCamera({ deviceId, audio: true, previous });
      const info = describeCamera(stream);
      if (onPhone && info.facing === "back") {
        stopStream(stream);
        throw Object.assign(new Error("back camera"), { name: "BackCamera" });
      }
      streamRef.current = stream;
      setCameraName(info.label);
      setCamera("ok");
      setStreamVersion((v) => v + 1);
      setMic(stream.getAudioTracks().length ? "ok" : "fail");

      const cams = await refreshCameraList();
      const activeId = stream.getVideoTracks()[0]?.getSettings?.().deviceId || deviceId || "";
      if (activeId) {
        setSelectedCameraId(activeId);
        sessionStorage.setItem(CAMERA_KEY_PREFIX + sessionId, activeId);
      } else if (cams.length && !selectedCameraId) {
        setSelectedCameraId(cams[0].deviceId);
      }
    } catch (err) {
      setCamera("fail");
      setMic("fail");
      setError(
        err?.name === "BackCamera"
          ? "That is the back camera. Switch to the front (selfie) camera and test again."
          : "Camera or microphone access was blocked. Allow both in your browser's site settings and try again."
      );
    }
  }

  function onCameraChange(e) {
    const deviceId = e.target.value;
    setSelectedCameraId(deviceId);
    sessionStorage.setItem(CAMERA_KEY_PREFIX + sessionId, deviceId);
    testCameraAndMic(deviceId);
  }

  async function testScreenShare() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      stream.getTracks().forEach((t) => t.stop()); // this was only a capability check
      setScreenShare("ok");
    } catch (err) {
      setScreenShare("fail");
      setError("Screen sharing was cancelled or blocked. You'll need to allow it to sit this exam.");
    }
  }

  const faceOk = face === "ok" || face === "skipped";
  const allPassed = camera === "ok" && faceOk && (screenShare === "ok" || cameraOnly) && browserOk;

  async function onContinue() {
    setSaving(true);
    try {
      await api.deviceCheck(sessionId, {
        camera: camera === "ok",
        mic: mic === "ok",
        screenShare: screenShare === "ok",
        cameraOnly,
        browserOk,
      });
      navigate(`/session/${sessionId}/consent`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="onboard-shell">
      <Brand size={26} />
      <div className="card onboard-card">
        <div className="step-progress">
          <span className="done" />
          <span className="now" />
          <span />
          <span />
        </div>
        <span className="eyebrow">Step 1 of 3</span>
        <h1 style={{ marginTop: 8 }}>Check your camera & screen</h1>
        <p className="onboard-lede">
          Varsitor watches your camera and screen for the length of the exam. Nothing is
          shared with other students — only your staff.
        </p>

        {error && <div className="error-box">{error}</div>}

        <div className="preview-row">
          <div className="preview-box">
            {camera === "ok" ? (
              <video ref={videoRef} autoPlay playsInline muted />
            ) : (
              <div className="preview-empty">Camera preview<br />not started</div>
            )}
            <span className="preview-label">Face camera{cameraName ? ` · ${cameraName}` : ""}</span>
          </div>
        </div>

        {camera === "ok" && !onPhone && cameras.length > 1 && (
          <div className="check-row" style={{ borderBottom: "none", paddingTop: 0 }}>
            <span>Camera source</span>
            <select
              value={selectedCameraId}
              onChange={onCameraChange}
              style={{
                maxWidth: 220,
                fontFamily: "var(--sans)",
                fontSize: 13,
                padding: "6px 8px",
                border: "1px solid var(--border)",
                borderRadius: 6,
                background: "var(--surface)",
              }}
            >
              {cameras.map((c) => (
                <option key={c.deviceId} value={c.deviceId}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="check-row">
          <span>Camera & microphone</span>
          {camera === "pending" ? (
            <button className="btn" onClick={() => testCameraAndMic(selectedCameraId)} type="button">
              Test
            </button>
          ) : camera === "fail" ? (
            <span style={{ display: "flex", gap: 8, alignItems: "center" }}>
              <span className="check-status fail">Failed</span>
              <button className="btn" onClick={() => testCameraAndMic(selectedCameraId)} type="button">
                Try again
              </button>
            </span>
          ) : (
            <span className="check-status ok">Working</span>
          )}
        </div>
        {camera === "ok" && (
          <div className="check-row">
            <span>Face check</span>
            {face === "ok" && <span className="check-status ok">Face seen</span>}
            {face === "skipped" && <span className="check-status ok">Skipped (noted)</span>}
            {face === "looking" && (
              <span className="check-status pending">
                Looking for your face… {Math.round(faceProgress * 100)}%
              </span>
            )}
            {face === "notseen" && <span className="check-status fail">Not seen</span>}
          </div>
        )}
        {camera === "ok" && face === "notseen" && (
          <p className="onboard-lede" style={{ marginTop: 8 }}>
            We can't see your face. {onPhone ? "Switch to the front camera, hold the phone at eye level, " : "Make sure this is the camera facing you, "}
            with good light on your face, and look at the screen.
          </p>
        )}
        {camera === "ok" && face === "skipped" && (
          <p className="onboard-lede" style={{ marginTop: 8 }}>
            The face check could not load (this usually means the connection is weak), so it was
            skipped and a note was made. You can continue.
          </p>
        )}
        {cameraOnly && (
          <p className="onboard-lede" style={{ marginTop: 12 }}>
            You are on a phone or tablet, which cannot share its screen. You can still sit this
            exam using your camera and microphone only. Keep this page open and in front, and do
            not switch apps or tabs: leaving is logged.
          </p>
        )}
        <div className="check-row">
          <span>Screen sharing</span>
          {cameraOnly ? (
            <span className="check-status ok">Not needed on phones</span>
          ) : screenShare === "pending" ? (
            <button className="btn" onClick={testScreenShare} type="button">
              Test
            </button>
          ) : (
            <span className={`check-status ${screenShare}`}>
              {screenShare === "ok" ? "Working" : "Failed"}
            </span>
          )}
        </div>
        <div className="check-row">
          <span>Browser support</span>
          <span className={`check-status ${browserOk ? "ok" : "fail"}`}>
            {browserOk ? "Supported" : "Unsupported"}
          </span>
        </div>

        <div className="actions" style={{ marginTop: 22 }}>
          <button className="btn primary" onClick={onContinue} disabled={!allPassed || saving}>
            {saving ? "Saving…" : "Continue"}
          </button>
        </div>
      </div>
    </div>
  );
}
