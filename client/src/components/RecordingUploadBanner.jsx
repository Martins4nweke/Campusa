import { useCallback, useEffect, useState } from "react";
import { subscribeRecordingUploads, startRecordingUpload, retryRecordingUpload, saveRecordingToDevice, dismissRecordingUpload } from "../lib/recordingUploads.js";
import { listSegments, segmentBlob, deleteSegment } from "../lib/recordingSafe.js";

// Classroom banner (2026-11-17): live lecture recordings still being saved after End, and recordings left on this
// computer by a lecture whose tab closed or crashed before its recording was uploaded (the safety copy).
const mb = (b) => Math.round((b / 1048576) * 10) / 10;
const day = (t) => new Date(t).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function RecordingUploadBanner({ onSaved }) {
  const [jobs, setJobs] = useState([]);
  const [left, setLeft] = useState([]);
  const [busy, setBusy] = useState("");

  useEffect(() => subscribeRecordingUploads((list) => {
    setJobs(list);
    if (list.some((j) => j.status === "done")) onSaved?.();
  }), [onSaved]);

  const findLeftovers = useCallback(async () => {
    const segs = await listSegments();
    // Not one being uploaded now, and not one still being recorded in another tab (written to in the last minute).
    setLeft(segs.filter((s) => Date.now() - s.updatedAt > 60000));
  }, []);
  useEffect(() => {
    findLeftovers();
    const t = setInterval(findLeftovers, 30000);
    return () => clearInterval(t);
  }, [findLeftovers]);
  const leftovers = left.filter((s) => !jobs.some((j) => j.segId === s.id));

  async function upload(s) {
    setBusy(s.id);
    try {
      const blob = await segmentBlob(s.id);
      if (blob) startRecordingUpload(s.lectureId, blob, s.title, s.id);
    } finally {
      setBusy("");
    }
  }
  async function saveLocal(s) {
    const blob = await segmentBlob(s.id);
    if (!blob) return;
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lecture-recording-${(s.title || s.lectureId).replace(/[^A-Za-z0-9]+/g, "-").slice(0, 60)}.webm`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }
  async function discard(s) {
    if (!window.confirm("Throw this recording away? It cannot be got back.")) return;
    await deleteSegment(s.id);
    findLeftovers();
  }

  if (!jobs.length && !leftovers.length) return null;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
      {jobs.map((j) => (
        <div key={j.lectureId} role="status" className={j.status === "failed" ? "error-box" : "notice-box"} style={{ margin: 0 }}>
          {j.status === "uploading" && (
            <>
              <strong>Saving the recording of {j.title || "your lecture"}: {j.percent}%</strong> ({j.sizeMb} MB). Keep this tab open until it finishes; you can carry on using Varsitor.
              <div style={{ height: 6, background: "#e2e8f0", borderRadius: 3, marginTop: 6, overflow: "hidden" }}>
                <div style={{ width: `${j.percent}%`, height: "100%", background: "#2f855a" }} />
              </div>
            </>
          )}
          {j.status === "done" && <strong>Recording of {j.title || "your lecture"} saved. Students can watch it now.</strong>}
          {j.status === "failed" && (
            <>
              <strong>The recording of {j.title || "your lecture"} didn't save.</strong> {j.error} It is still on this computer, so nothing is lost yet.
              <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                <button className="btn primary" type="button" onClick={() => retryRecordingUpload(j.lectureId)}>Try again</button>
                <button className="btn" type="button" onClick={() => saveRecordingToDevice(j.lectureId)}>Save it to this computer</button>
                <button className="btn" type="button" onClick={() => { if (window.confirm("Throw the recording away? It cannot be got back.")) dismissRecordingUpload(j.lectureId); }}>Discard</button>
              </div>
            </>
          )}
        </div>
      ))}
      {leftovers.map((s) => (
        <div key={s.id} role="status" className="notice-box" style={{ margin: 0 }}>
          <strong>A recording of {s.title || "a lecture"} ({day(s.startedAt)}, {mb(s.bytes)} MB) wasn't uploaded.</strong> The lecture's tab closed before it could be saved, but this computer kept a copy. Uploading it replaces any recording already saved for that lecture.
          <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
            <button className="btn primary" type="button" disabled={busy === s.id} onClick={() => upload(s)}>{busy === s.id ? "Preparing..." : "Upload now"}</button>
            <button className="btn" type="button" onClick={() => saveLocal(s)}>Save it to this computer</button>
            <button className="btn" type="button" onClick={() => discard(s)}>Discard</button>
          </div>
        </div>
      ))}
    </div>
  );
}
