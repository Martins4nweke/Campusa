// Student portal auth + API — mirrors examinerApi.js's token-in-
// localStorage pattern exactly, under its own keys so a student and an
// examiner session can coexist in the same browser (e.g. a lecturer
// checking their own course as "a student would see it" in a second
// tab) without clobbering each other.
const BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "invigil_student_token";
const STUDENT_KEY = "invigil_student";

export function getStudentToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function getStoredStudent() {
  try {
    const raw = localStorage.getItem(STUDENT_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function setStudentSession(token, student) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(STUDENT_KEY, JSON.stringify(student));
}
export function clearStudentSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(STUDENT_KEY);
}

async function handle(res) {
  if (res.status === 401) {
    clearStudentSession();
    window.location.href = "/student/login";
    throw new Error("Session expired");
  }
  if (!res.ok) {
    let detail;
    try {
      detail = (await res.json()).error;
    } catch {
      detail = res.statusText;
    }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json();
}

function authedFetch(path, options = {}) {
  return fetch(`${BASE}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${getStudentToken()}` },
  }).then(handle);
}
function authedJson(path, method, body) {
  return authedFetch(path, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
}

export const studentApi = {
  register: (institutionShortName, matricNumber, password) =>
    fetch(`${BASE}/student/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ institutionShortName, matricNumber, password }),
    }).then(handle),

  login: (institutionShortName, matricNumber, password) =>
    fetch(`${BASE}/student/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ institutionShortName, matricNumber, password }),
    }).then(handle),

  me: () => authedFetch("/student/me"),
  listCourses: () => authedFetch("/student/courses"),
  listLectures: (courseId) => authedFetch(`/student/courses/${courseId}/lectures`),
  listExams: (courseId) => authedFetch(`/student/courses/${courseId}/exams`),
  startExam: (courseId, examId) => authedJson(`/student/courses/${courseId}/exams/${examId}/start`, "POST", {}),
  getGrades: (courseId) => authedFetch(`/student/courses/${courseId}/grades`),

  async downloadNotes(lectureId, filename) {
    const res = await fetch(`${BASE}/student/lectures/${lectureId}/notes`, {
      headers: { Authorization: `Bearer ${getStudentToken()}` },
    });
    if (!res.ok) throw new Error("Couldn't download notes.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "notes.txt";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  async downloadGradesCsv(courseId, filename) {
    const res = await fetch(`${BASE}/student/courses/${courseId}/grades/export.csv`, {
      headers: { Authorization: `Bearer ${getStudentToken()}` },
    });
    if (!res.ok) throw new Error("Export failed.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "grades.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};
