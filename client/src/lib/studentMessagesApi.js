// API calls for student <-> staff messaging and course announcements.
// Kept in its own file (rather than inside staffApi.js / studentApi.js) so
// adding the feature doesn't mean editing those two large files; it reuses
// their token helpers.
import { getToken, clearSession } from "./staffApi.js";
import { getStudentToken, clearStudentSession } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(kind, path, options = {}) {
  const token = kind === "staff" ? getToken() : getStudentToken();
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}`, ...(options.headers || {}) },
  });
  if (res.status === 401) {
    if (kind === "staff") {
      clearSession();
      window.location.href = "/staff/login";
    } else {
      clearStudentSession();
      window.location.href = "/student/login";
    }
    throw new Error("Session expired");
  }
  if (!res.ok) {
    let detail;
    try {
      detail = (await res.json()).error;
    } catch {
      /* no JSON body */
    }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json();
}

const post = (kind, path, body) => call(kind, path, { method: "POST", body: JSON.stringify(body || {}) });

export const studentMsgApi = {
  contacts: () => call("student", "/student/messages/contacts"),
  unread: () => call("student", "/student/messages/unread-count"),
  announcements: () => call("student", "/student/messages/announcements"),
  thread: (staffId) => call("student", `/student/messages/thread/${staffId}`),
  send: (staffId, body) => post("student", `/student/messages/thread/${staffId}`, { body }),
  report: (staffId, reason) => post("student", `/student/messages/thread/${staffId}/report`, { reason }),
};

export const staffStudentMsgApi = {
  inbox: () => call("staff", "/staff/student-messages/inbox"),
  students: (q) => call("staff", `/staff/student-messages/students?q=${encodeURIComponent(q || "")}`),
  myCourses: () => call("staff", "/staff/student-messages/my-courses"),
  thread: (studentId) => call("staff", `/staff/student-messages/thread/${studentId}`),
  send: (studentId, body) => post("staff", `/staff/student-messages/thread/${studentId}`, { body }),
  report: (studentId, reason) => post("staff", `/staff/student-messages/thread/${studentId}/report`, { reason }),
  announce: (courseId, title, body) => post("staff", "/staff/student-messages/announcements", { courseId, title, body }),
  announcements: (courseId) => call("staff", `/staff/student-messages/announcements?courseId=${courseId}`),
  reports: () => call("staff", "/staff/student-messages/reports"),
  reportThread: (id) => call("staff", `/staff/student-messages/reports/${id}/thread`),
  resolveReport: (id) => post("staff", `/staff/student-messages/reports/${id}/resolve`),
};

// Announcements page (2026-10-04): course, department, faculty and
// university-wide announcements (routes/announcements.js).
export const staffAnnApi = {
  options: () => call("staff", "/staff/announcements/options"),
  reach: (target, audience) =>
    call("staff", `/staff/announcements/reach?target=${encodeURIComponent(target)}&audience=${encodeURIComponent(audience)}`),
  post: (payload) => post("staff", "/staff/announcements", payload),
  sent: () => call("staff", "/staff/announcements/sent"),
  received: () => call("staff", "/staff/announcements/received"),
};
