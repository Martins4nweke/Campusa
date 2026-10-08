import { useEffect, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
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
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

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
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: deviceId ? { deviceId: { exact: deviceId } } : true,
        audio: true,
      });
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = stream;
      if (videoRef.current) videoRef.current.srcObject = stream;
      setCamera("ok");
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
      setError("Camera or microphone access was blocked. Allow both in your browser's site settings and try again.");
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

  const allPassed = camera === "ok" && (screenShare === "ok" || cameraOnly) && browserOk;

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
            <span className="preview-label">Face camera</span>
          </div>
        </div>

        {camera === "ok" && cameras.length > 1 && (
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
          ) : (
            <span className={`check-status ${camera}`}>{camera === "ok" ? "Working" : "Failed"}</span>
          )}
        </div>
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
