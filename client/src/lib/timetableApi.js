// Timetable (2026-11-25): course outlines and department timetables (staff), the student timetable.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(mode, path, method = "GET", body, isForm) {
  const tok = mode === "student" ? getStudentToken() : getToken();
  const res = await fetch(`${BASE}/${mode === "student" ? "student" : "staff"}/timetable${path}`, {
    method,
    headers: { Authorization: `Bearer ${tok}`, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
    body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
  }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { status: res.status, locked: !!data.toolLocked, needOutline: data.needOutline });
  return data;
}
// a file from the server, saved by the browser
async function download(mode, path, fallback) {
  const tok = mode === "student" ? getStudentToken() : getToken();
  const res = await fetch(`${BASE}/${mode === "student" ? "student" : "staff"}/timetable${path}`, { headers: { Authorization: `Bearer ${tok}` } }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file couldn't be made.");
  const blob = await res.blob();
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = m ? m[1] : fallback;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const ttApi = {
  pdf: (id, query = "") => download("staff", `/timetables/${id}/pdf${query}`, "timetable.pdf"),
  my: () => call("staff", "/my"),
  myPdf: () => download("staff", "/my.pdf", "My timetable.pdf"),
  template: (cid) => download("staff", `/courses/${cid}/outline/template`, "course outline.docx"),
  studentPdf: () => download("student", "/pdf", "My timetable.pdf"),
  studentOutlinePdf: (cid) => download("student", `/courses/${cid}/outline.pdf`, "course outline.pdf"),
  me: () => call("staff", "/me"),
  setCoordinator: (departmentId, staffId) => call("staff", "/coordinator", "PUT", { departmentId, staffId }),
  staff: (q, department) => call("staff", `/staff?q=${encodeURIComponent(q || "")}${department ? `&department=${department}` : ""}`),
  courses: (q, sessionId, term) => call("staff", `/courses?q=${encodeURIComponent(q || "")}${sessionId ? `&sessionId=${sessionId}` : ""}${term ? `&term=${encodeURIComponent(term)}` : ""}`),
  create: (departmentId, term, title, sessionId, programmeId) => call("staff", "/timetables", "POST", { departmentId, term, title, sessionId, programmeId }),
  importCount: (x) => call("staff", `/import-count?${new URLSearchParams({ departmentId: x.departmentId || "", sessionId: x.sessionId || "", term: x.term || "", programmeId: x.programmeId || "" })}`),
  get: (id) => call("staff", `/timetables/${id}`),
  save: (id, body) => call("staff", `/timetables/${id}`, "PUT", body),
  auto: (id, body) => call("staff", `/timetables/${id}/auto`, "POST", body),
  reimport: (id) => call("staff", `/timetables/${id}/import`, "POST", {}),
  publish: (id, allowClashes, noOutline) => call("staff", `/timetables/${id}/publish`, "POST", { allowClashes, noOutline }),
  finalise: (id) => call("staff", `/timetables/${id}/finalise`, "POST", {}),
  unlock: (id) => call("staff", `/timetables/${id}/unlock`, "POST", {}),
  unpublish: (id) => call("staff", `/timetables/${id}/unpublish`, "POST", {}),
  remove: (id) => call("staff", `/timetables/${id}`, "DELETE"),
  report: (id) => call("staff", `/timetables/${id}/report`),
  week: () => call("staff", "/week"),
  myLectures: (id) => call("staff", `/timetables/${id}/my-lectures`),
  outline: (cid) => call("staff", `/courses/${cid}/outline`),
  saveOutline: (cid, body) => call("staff", `/courses/${cid}/outline`, "PUT", body),
  resolve: (id, body) => call("staff", `/timetables/${id}/resolve`, "POST", body),
  workload: (id, body) => call("staff", `/timetables/${id}/workload`, "POST", body || {}),
  resolveUndo: (id, undo) => call("staff", `/timetables/${id}/resolve/undo`, "POST", { undo }),
  saveOutlineFile: (cid, file) => {
    const fd = new FormData();
    fd.append("file", file);
    return call("staff", `/courses/${cid}/outline/file`, "POST", fd, true);
  },
  outlineFile: (cid) => download("staff", `/courses/${cid}/outline/file`, "course outline.docx"),
  studentOutlineFile: (cid) => download("student", `/courses/${cid}/outline/file`, "course outline.docx"),
  bulkOutlines: (id, files, map, apply) => {
    const fd = new FormData();
    for (const f of files) fd.append("files", f);
    fd.append("map", JSON.stringify(map || {}));
    if (apply) fd.append("apply", "1");
    return call("staff", `/timetables/${id}/outlines`, "POST", fd, true);
  },
  readOutline: (cid, file, text) => {
    if (file) {
      const fd = new FormData();
      fd.append("file", file);
      return call("staff", `/courses/${cid}/outline/read`, "POST", fd, true);
    }
    return call("staff", `/courses/${cid}/outline/read`, "POST", { text });
  },
  student: () => call("student", ""),
  studentWeek: () => call("student", "/week"),
};
export const DAYS = ["", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
export const hhmm = (m) => `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
export const toMin = (s) => {
  const m = String(s || "").match(/^(\d{1,2}):(\d{2})$/);
  return m ? Number(m[1]) * 60 + Number(m[2]) : 0;
};
// Lecture times in the timetable's own time zone (the institution's), so everyone sees the time on the timetable.
export const when = (d, tz) => {
  const o = { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" };
  try {
    return new Date(d).toLocaleString("en-GB", tz ? { ...o, timeZone: tz } : o);
  } catch {
    return new Date(d).toLocaleString("en-GB", o);
  }
};
