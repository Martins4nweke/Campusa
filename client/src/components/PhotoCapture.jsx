import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { checkPhotoQuality } from "../lib/qualityCheck.js";
import { getLiveSharedFaceStream, beginFocusGrace } from "../lib/proctorShared.js";

function stampCanvas(ctx, width, height, text) {
  const pad = 10;
  ctx.font = "600 16px monospace";
  const metrics = ctx.measureText(text);
  const boxW = metrics.width + pad * 2;
  const boxH = 28;
  ctx.fillStyle = "rgba(0,0,0,0.55)";
  ctx.fillRect(width - boxW - 8, height - boxH - 8, boxW, boxH);
  ctx.fillStyle = "#ffffff";
  ctx.textBaseline = "middle";
  ctx.fillText(text, width - boxW - 8 + pad, height - boxH / 2 - 8);
}

const QUALITY_LABEL = {
  blurry: "This looks blurry — the text may not be readable.",
  cutoff: "Part of the page looks cut off at the edge of the frame.",
  blurry_cutoff: "This looks blurry and part of the page may be cut off.",
};

const isMobile = () => /Android|iPhone|iPad|iPod/i.test(navigator.userAgent || "");

// True if the canvas is (almost) entirely black, i.e. the camera gave no picture.
function looksBlack(canvas) {
  try {
    const w = 32;
    const h = 24;
    const probe = document.createElement("canvas");
    probe.width = w;
    probe.height = h;
    const pctx = probe.getContext("2d");
    pctx.drawImage(canvas, 0, 0, w, h);
    const d = pctx.getImageData(0, 0, w, h).data;
    let sum = 0;
    for (let i = 0; i < d.length; i += 4) sum += d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
    return sum / (w * h) < 6;
  } catch {
    return false;
  }
}

export default function PhotoCapture({ sessionId, questionId, pages, onPagesChange }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const streamRef = useRef(null); // the stream currently shown (shared or our own)
  const ownStreamRef = useRef(null); // only a stream WE opened; the shared exam camera is never stopped here
  const [stream, setStream] = useState(null);
  const [shared, setShared] = useState(false); // true while showing the exam's own camera
  const [stalled, setStalled] = useState(false); // the camera is open but showing nothing
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(null); // { dataUrl, blob, watermark, qualityFlag }

  // Stop only a camera we opened ourselves when this component goes away.
  useEffect(() => {
    return () => {
      ownStreamRef.current?.getTracks().forEach((t) => t.stop());
      ownStreamRef.current = null;
    };
  }, []);

  // A callback ref: it runs every time the <video> element is (re)created, so
  // the picture is re-attached after the quality-warning screen swaps it out.
  // (Before, the stream was only attached when it first changed, and the video
  // came back black after the first capture.)
  const attachVideo = useCallback((el) => {
    videoRef.current = el;
    if (el && streamRef.current && el.srcObject !== streamRef.current) {
      el.srcObject = streamRef.current;
      el.play?.().catch(() => {});
    }
  }, []);

  // After the camera opens, check that it is really producing a picture.
  useEffect(() => {
    if (!stream) return undefined;
    setStalled(false);
    const t = setTimeout(() => {
      const v = videoRef.current;
      const track = stream.getVideoTracks()[0];
      if (!track || track.readyState !== "live" || !v || v.videoWidth === 0) setStalled(true);
    }, 2500);
    return () => clearTimeout(t);
  }, [stream]);

  async function openOwnCamera() {
    const selectedCameraId = sessionStorage.getItem("varsitor:camera:" + sessionId);
    const sharp = { width: { ideal: 1920 }, height: { ideal: 1080 } };
    const attempts = [];
    if (selectedCameraId) attempts.push({ video: { deviceId: { exact: selectedCameraId }, ...sharp } });
    attempts.push({ video: { facingMode: { ideal: "environment" }, ...sharp } });
    attempts.push({ video: true });
    let lastErr;
    for (const constraints of attempts) {
      try {
        return await navigator.mediaDevices.getUserMedia(constraints);
      } catch (err) {
        lastErr = err;
      }
    }
    throw lastErr;
  }

  // forceOwn: used by "Reopen camera" when the shared exam camera shows nothing.
  async function openCamera(forceOwn = false) {
    setError(null);
    setStalled(false);
    let endGrace = null;
    try {
      let s = null;
      let isShared = false;
      // Desktop: reuse the camera the exam is already using. Opening a second
      // stream on the same camera is what produced the black picture. No prompt
      // is involved, so no focus allowance is needed.
      if (!forceOwn && !isMobile()) {
        s = getLiveSharedFaceStream();
        isShared = !!s;
      }
      if (!s) {
        // Only while OUR camera request is open (a permission prompt can take
        // focus) is a focus loss not counted as a tab switch.
        endGrace = beginFocusGrace();
        s = await openOwnCamera();
        ownStreamRef.current = s;
      }
      streamRef.current = s;
      setShared(isShared);
      setStream(s);
      if (videoRef.current) {
        videoRef.current.srcObject = s;
        videoRef.current.play?.().catch(() => {});
      }
    } catch {
      setError("Couldn't open the camera. Check permissions and try again.");
    } finally {
      endGrace?.(1500);
    }
  }

  function closeCamera() {
    ownStreamRef.current?.getTracks().forEach((t) => t.stop());
    ownStreamRef.current = null;
    streamRef.current = null;
    setStream(null);
    setShared(false);
    setStalled(false);
  }

  async function reopenCamera() {
    closeCamera();
    await openCamera(true);
  }

  // Captures a frame and runs it through the blur/cutoff heuristic before
  // ever offering it for upload — a flagged page pauses on a retake
  // prompt instead of silently going into the exam record.
  async function capturePage() {
    if (!videoRef.current) return;
    setError(null);
    const video = videoRef.current;
    const canvas = canvasRef.current;

    // On the shared exam camera (low-resolution video), ask the camera for a
    // full-resolution still where the browser supports it; fall back to the frame.
    let source = video;
    let sw = video.videoWidth || 0;
    let sh = video.videoHeight || 0;
    if (shared && typeof window.ImageCapture === "function") {
      try {
        const track = stream?.getVideoTracks()[0];
        const photo = await new window.ImageCapture(track).takePhoto();
        const bmp = await createImageBitmap(photo);
        if (bmp.width > 0 && bmp.height > 0) {
          source = bmp;
          sw = bmp.width;
          sh = bmp.height;
        }
      } catch {
        // not supported on this camera/browser: use the live frame below
      }
    }
    if (!sw || !sh) {
      setStalled(true);
      setError("The camera isn't giving a picture yet. Press Reopen camera.");
      return;
    }

    // Shrunk in the browser before upload (long side at most 1800 px) so each
    // page is a few hundred KB, not several MB.
    const shrink = Math.min(1, 1800 / Math.max(sw, sh));
    canvas.width = Math.round(sw * shrink);
    canvas.height = Math.round(sh * shrink);
    const ctx = canvas.getContext("2d");
    ctx.drawImage(source, 0, 0, canvas.width, canvas.height);
    if (typeof source.close === "function") source.close();

    // Never upload a black picture as a "page".
    if (looksBlack(canvas)) {
      setStalled(true);
      setError("The camera is showing a black picture, so this page was not saved. Press Reopen camera and try again.");
      return;
    }

    const { flag } = checkPhotoQuality(canvas);

    const watermark = `#${sessionId.slice(0, 8)} · ${new Date().toISOString()}`;
    stampCanvas(ctx, canvas.width, canvas.height, watermark);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.75));
    const dataUrl = canvas.toDataURL("image/jpeg", 0.6);

    if (flag) {
      // Hold for the student's decision instead of uploading.
      setPending({ dataUrl, blob, watermark, qualityFlag: flag });
    } else {
      await doUpload(blob, watermark, null, false);
    }
  }

  // Weak internet: try up to 3 times with a short wait between, and if it still
  // fails keep the photo on screen with a "Try again" button instead of losing it.
  async function doUpload(blob, watermark, qualityFlag, overridden) {
    setUploading(true);
    setError(null);
    let lastErr = null;
    for (let attempt = 0; attempt < 3; attempt++) {
      try {
        const { page } = await api.uploadPage(sessionId, questionId, blob, watermark, qualityFlag, overridden);
        onPagesChange([...pages, page]);
        setPending(null);
        setUploading(false);
        return;
      } catch (err) {
        lastErr = err;
        // A real refusal from the server (window closed, already submitted) won't be fixed by retrying.
        if (/already been submitted|time to scan|not found/i.test(err?.message || "")) break;
        await new Promise((r) => setTimeout(r, 1500 * (attempt + 1)));
      }
    }
    setPending({ dataUrl: URL.createObjectURL(blob), blob, watermark, qualityFlag, overridden, failed: true });
    setError(lastErr?.message && !/failed to fetch|network|abort/i.test(lastErr.message) ? lastErr.message : "Couldn't upload, the connection looks weak.");
    setUploading(false);
  }

  async function retake(pageId) {
    try {
      await api.deletePage(sessionId, questionId, pageId);
      onPagesChange(pages.filter((p) => p.id !== pageId));
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="photo-capture">
      {error && <div className="error-box">{error}</div>}

      {pages.length > 0 && (
        <div className="page-strip">
          {pages.map((p, i) => (
            <div className="page-thumb" key={p.id}>
              {/* p.url is a short-lived Supabase Storage signed URL, handed back
                  by the upload response and by /session/:id/exam (see
                  server/src/routes/answers.js and session.js). Local /uploads
                  is kept only as a fallback for a page uploaded before this
                  change, whose image_path is still a local relative path. */}
              <img src={p.url || `/uploads/${p.image_path}`} alt={`Page ${i + 1}`} />
              <span className="page-num">Page {i + 1}</span>
              {p.quality_flag && (
                <span className="page-quality-tag" title={QUALITY_LABEL[p.quality_flag]}>
                  Kept despite quality warning
                </span>
              )}
              <button type="button" className="page-remove" onClick={() => retake(p.id)}>
                Remove
              </button>
            </div>
          ))}
        </div>
      )}

      {pending ? (
        pending.failed ? (
          <div className="quality-prompt">
            <img src={pending.dataUrl} alt="Captured page, not uploaded yet" />
            <div className="quality-warning">Not uploaded yet. Your photo is kept here. Tap Try again when the connection is better.</div>
            <div className="camera-actions">
              <button type="button" className="btn primary" onClick={() => doUpload(pending.blob, pending.watermark, pending.qualityFlag, !!pending.overridden)} disabled={uploading}>
                {uploading ? "Uploading…" : "Try again"}
              </button>
              <button type="button" className="btn" onClick={() => { setPending(null); setError(null); }} disabled={uploading}>
                Discard
              </button>
            </div>
          </div>
        ) : (
        <div className="quality-prompt">
          <img src={pending.dataUrl} alt="Captured page preview" />
          <div className="quality-warning">{QUALITY_LABEL[pending.qualityFlag]}</div>
          <div className="camera-actions">
            <button
              type="button"
              className="btn primary"
              onClick={() => setPending(null)}
              disabled={uploading}
            >
              Retake
            </button>
            <button
              type="button"
              className="btn"
              onClick={() => doUpload(pending.blob, pending.watermark, pending.qualityFlag, true)}
              disabled={uploading}
            >
              {uploading ? "Saving…" : "Use this page anyway"}
            </button>
          </div>
        </div>
        )
      ) : !stream ? (
        <button type="button" className="btn" onClick={() => openCamera(false)}>
          {pages.length ? "Capture another page" : "Open camera to capture your written answer"}
        </button>
      ) : (
        <div className="camera-live">
          <p className="essay-hint" style={{ marginTop: 0 }}>
            Hold the page flat and close, so it fills the picture. Good light, no shadow across the writing. Then press Capture.
          </p>
          <video ref={attachVideo} autoPlay playsInline muted />
          {stalled && (
            <div className="error-box" style={{ marginTop: 8 }}>
              The camera picture looks blank.{" "}
              <button type="button" className="btn tiny" onClick={reopenCamera}>
                Reopen camera
              </button>
            </div>
          )}
          <div className="camera-actions">
            <button type="button" className="btn primary" onClick={capturePage} disabled={uploading}>
              {uploading ? "Checking…" : `Capture page ${pages.length + 1}`}
            </button>
            <button type="button" className="btn" onClick={closeCamera}>
              Done capturing
            </button>
          </div>
        </div>
      )}
      <canvas ref={canvasRef} style={{ display: "none" }} />
    </div>
  );
}
