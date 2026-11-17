import { useEffect, useState } from "react";
import { subscribeRecordingUploads, retryRecordingUpload, saveRecordingToDevice, dismissRecordingUpload } from "../lib/recordingUploads.js";

// Classroom banner for live lecture recordings still being saved after End (2026-11-17).
export default function RecordingUploadBanner({ onSaved }) {
  const [jobs, setJobs] = useState([]);
  useEffect(() => subscribeRecordingUploads((list) => {
    setJobs(list);
    if (list.some((j) => j.status === "done")) onSaved?.();
  }), [onSaved]);
  if (!jobs.length) return null;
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
              <strong>The recording of {j.title || "your lecture"} didn't save.</strong> {j.error} It is still in this tab, so nothing is lost yet.
              <div style={{ display: "flex", gap: 8, marginTop: 6, flexWrap: "wrap" }}>
                <button className="btn primary" type="button" onClick={() => retryRecordingUpload(j.lectureId)}>Try again</button>
                <button className="btn" type="button" onClick={() => saveRecordingToDevice(j.lectureId)}>Save it to this computer</button>
                <button className="btn" type="button" onClick={() => { if (window.confirm("Throw the recording away? It cannot be got back.")) dismissRecordingUpload(j.lectureId); }}>Discard</button>
              </div>
            </>
          )}
        </div>
      ))}
    </div>
  );
}
