// Lectures held in class (2026-11-16): calls for the lecturer's panels and the student's check-in page.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, { method = "GET", body, student = false, form } = {}) {
  const headers = { Authorization: `Bearer ${student ? getStudentToken() : getToken()}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: form || (body !== undefined ? JSON.stringify(body) : undefined) });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty answer */
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}

export const inclassApi = {
  settings: (courseId) => call(`/staff/courses/${courseId}/inclass/settings`),
  start: (courseId, body) => call(`/staff/courses/${courseId}/inclass/start`, { method: "POST", body }),
  past: (courseId, body) => call(`/staff/courses/${courseId}/inclass/past`, { method: "POST", body }),
  get: (lectureId) => call(`/staff/lectures/${lectureId}/inclass`),
  end: (lectureId) => call(`/staff/lectures/${lectureId}/inclass/end`, { method: "POST" }),
  marks: (lectureId) => call(`/staff/lectures/${lectureId}/marks`),
  setMarks: (lectureId, present) => call(`/staff/lectures/${lectureId}/marks`, { method: "PUT", body: { present } }),
  upload: (lectureId, file) => {
    const form = new FormData();
    form.append("file", file);
    return call(`/staff/lectures/${lectureId}/marks/upload`, { method: "POST", form });
  },
  async template(lectureId) {
    const res = await fetch(`${BASE}/staff/lectures/${lectureId}/marks.xlsx`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error("The template could not be downloaded. Try again.");
    const name = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "attendance.xlsx";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
  // students
  open: () => call("/student/checkin/open", { student: true }),
  checkin: (code, pos) => call("/student/checkin", { method: "POST", body: { code, ...(pos || {}) }, student: true }),
};

export const CLASS_TYPES = [
  ["lecture", "Lecture"],
  ["practical", "Practical"],
  ["tutorial", "Tutorial"],
  ["clinical", "Clinical"],
];
