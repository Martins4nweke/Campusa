// Live lecture recordings that are still uploading (2026-11-17, fast End). After End, the lecturer goes straight back
// to Classroom while the recording keeps uploading in this tab (the app does not reload when moving between pages).
// Classroom shows the progress, warns before the tab is closed, and offers Try again if the upload fails. The
// recording stays in memory until it is saved.
import { getToken } from "./staffApi.js";
import { deleteSegment } from "./recordingSafe.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const jobs = new Map(); // lectureId -> { lectureId, title, blob, status: "uploading" | "failed" | "done", percent, error }
const listeners = new Set();
const emit = () => listeners.forEach((f) => f([...jobs.values()]));

export function subscribeRecordingUploads(fn) {
  listeners.add(fn);
  fn([...jobs.values()]);
  return () => listeners.delete(fn);
}

function warn(e) {
  if ([...jobs.values()].some((j) => j.status === "uploading" || j.status === "failed")) {
    e.preventDefault();
    e.returnValue = "A lecture recording is still being saved. Leave anyway?";
    return e.returnValue;
  }
  return undefined;
}
if (typeof window !== "undefined") window.addEventListener("beforeunload", warn);

function send(job) {
  job.status = "uploading";
  job.percent = 0;
  job.error = "";
  emit();
  const form = new FormData();
  form.append("video", job.blob, "recording.webm");
  const xhr = new XMLHttpRequest();
  xhr.open("POST", `${BASE}/staff/lectures/${job.lectureId}/live-recording`);
  xhr.setRequestHeader("Authorization", `Bearer ${getToken()}`);
  xhr.upload.onprogress = (e) => {
    if (e.lengthComputable) {
      job.percent = Math.round((e.loaded / e.total) * 100);
      emit();
    }
  };
  xhr.onload = () => {
    if (xhr.status >= 200 && xhr.status < 300) {
      job.status = "done";
      job.blob = null;
      deleteSegment(job.segId); // the safety copy is no longer needed
      emit();
      setTimeout(() => {
        jobs.delete(job.lectureId);
        emit();
      }, 15000);
    } else {
      let msg = `The server said no (${xhr.status}).`;
      try {
        msg = JSON.parse(xhr.responseText).error || msg;
      } catch {
        /* not JSON */
      }
      job.status = "failed";
      job.error = msg;
      emit();
    }
  };
  xhr.onerror = () => {
    job.status = "failed";
    job.error = "The connection dropped.";
    emit();
  };
  xhr.send(form);
}

export function startRecordingUpload(lectureId, blob, title = "", segId = null) {
  if (!blob || !blob.size) return;
  const job = { lectureId, title, blob, segId, status: "uploading", percent: 0, error: "", sizeMb: Math.round((blob.size / 1048576) * 10) / 10 };
  jobs.set(lectureId, job);
  send(job);
}
export function retryRecordingUpload(lectureId) {
  const job = jobs.get(lectureId);
  if (job?.blob) send(job);
}
export function saveRecordingToDevice(lectureId) {
  const job = jobs.get(lectureId);
  if (!job?.blob) return;
  const a = document.createElement("a");
  a.href = URL.createObjectURL(job.blob);
  a.download = `lecture-recording-${(job.title || lectureId).replace(/[^A-Za-z0-9]+/g, "-").slice(0, 60)}.webm`;
  document.body.appendChild(a);
  a.click();
  a.remove();
}
export function dismissRecordingUpload(lectureId) {
  deleteSegment(jobs.get(lectureId)?.segId);
  jobs.delete(lectureId);
  emit();
}
