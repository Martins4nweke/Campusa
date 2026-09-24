import { useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";
import { checkPhotoQuality } from "../lib/qualityCheck.js";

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

export default function PhotoCapture({ sessionId, questionId, pages, onPagesChange }) {
  const videoRef = useRef(null);
  const canvasRef = useRef(null);
  const [stream, setStream] = useState(null);
  const [error, setError] = useState(null);
  const [uploading, setUploading] = useState(false);
  const [pending, setPending] = useState(null); // { dataUrl, blob, watermark, qualityFlag }

  useEffect(() => {
    return () => stream?.getTracks().forEach((t) => t.stop());
  }, [stream]);

  async function openCamera() {
    setError(null);
    try {
      const s = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: { ideal: "environment" } },
      });
      setStream(s);
      if (videoRef.current) videoRef.current.srcObject = s;
    } catch {
      setError("Couldn't open the camera. Check permissions and try again.");
    }
  }

  function closeCamera() {
    stream?.getTracks().forEach((t) => t.stop());
    setStream(null);
  }

  // Captures a frame and runs it through the blur/cutoff heuristic before
  // ever offering it for upload — a flagged page pauses on a retake
  // prompt instead of silently going into the exam record.
  async function capturePage() {
    if (!videoRef.current) return;
    setError(null);
    const video = videoRef.current;
    const canvas = canvasRef.current;
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 960;
    const ctx = canvas.getContext("2d");
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    const { flag } = checkPhotoQuality(canvas);

    const watermark = `#${sessionId.slice(0, 8)} · ${new Date().toISOString()}`;
    stampCanvas(ctx, canvas.width, canvas.height, watermark);

    const blob = await new Promise((resolve) => canvas.toBlob(resolve, "image/jpeg", 0.88));
    const dataUrl = canvas.toDataURL("image/jpeg", 0.6);

    if (flag) {
      // Hold for the student's decision instead of uploading.
      setPending({ dataUrl, blob, watermark, qualityFlag: flag });
    } else {
      await doUpload(blob, watermark, null, false);
    }
  }

  async function doUpload(blob, watermark, qualityFlag, overridden) {
    setUploading(true);
    setError(null);
    try {
      const { page } = await api.uploadPage(sessionId, questionId, blob, watermark, qualityFlag, overridden);
      onPagesChange([...pages, page]);
      setPending(null);
    } catch (err) {
      setError(err.message || "Couldn't save that page — try again.");
    } finally {
      setUploading(false);
    }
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
      ) : !stream ? (
        <button type="button" className="btn" onClick={openCamera}>
          {pages.length ? "Capture another page" : "Open camera to capture your written answer"}
        </button>
      ) : (
        <div className="camera-live">
          <video ref={videoRef} autoPlay playsInline muted />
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
