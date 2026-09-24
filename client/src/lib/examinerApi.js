// See client/src/lib/api.js for why this isn't just "/api" anymore.
const BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "invigil_examiner_token";
const EXAMINER_KEY = "invigil_examiner";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredExaminer() {
  try {
    const raw = localStorage.getItem(EXAMINER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token, examiner) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(EXAMINER_KEY, JSON.stringify(examiner));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(EXAMINER_KEY);
}

// `redirectOn401` distinguishes "your existing session went stale" (an
// authedFetch call, which carries a bearer token that the server just
// rejected — genuinely worth clearing and bouncing to login) from "this
// particular request happened to fail with 401" (login/register, which
// never had a session to begin with — a wrong password there is just a
// wrong password, not an expired session, and shouldn't force-navigate
// away from a form the person is actively filling in).
async function handle(res, { redirectOn401 = true } = {}) {
  if (res.status === 401 && redirectOn401) {
    clearSession();
    window.location.href = "/examiner/login";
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
    headers: {
      ...(options.headers || {}),
      Authorization: `Bearer ${getToken()}`,
    },
  }).then(handle);
}

function authedJson(path, method, body) {
  return authedFetch(path, {
    method,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export const examinerApi = {
  login: (email, password) =>
    fetch(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }).then((res) => handle(res, { redirectOn401: false })),

  register: (fullName, email, password) =>
    fetch(`${BASE}/examiner/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, password }),
    }).then((res) => handle(res, { redirectOn401: false })),

  listExams: () => authedFetch("/examiner/exams"),
  getRoster: (examId) => authedFetch(`/examiner/exam/${examId}/roster`),
  getEvents: (examId) => authedFetch(`/examiner/exam/${examId}/events`),
  resolveEvent: (eventId, resolution, note) =>
    authedFetch(`/examiner/event/${eventId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resolution, note }),
    }),

  // ---- Courses / modules / co-invigilation ----
  listCourses: () => authedFetch("/examiner/courses"),
  createCourse: (fields) => authedJson("/examiner/courses", "POST", fields),
  updateCourse: (courseId, fields) => authedJson(`/examiner/courses/${courseId}`, "PATCH", fields),

  // ---- Per-course roster (see DECISIONS.md "Continuous assessment") ----
  getCourseRoster: (courseId) => authedFetch(`/examiner/courses/${courseId}/roster`),
  importCourseRoster: (courseId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/examiner/courses/${courseId}/roster/import`, { method: "POST", body: form });
  },

  // ---- Combined course grades (CA + main pooling) ----
  getCourseGrades: (courseId) => authedFetch(`/examiner/courses/${courseId}/grades`),
  async downloadCourseGradesCsv(courseId, filename) {
    const res = await fetch(`${BASE}/examiner/courses/${courseId}/grades/export.csv`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error("Export failed.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "combined-grades.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  listModules: (courseId) => authedFetch(`/examiner/courses/${courseId}/modules`),
  createModule: (courseId, title) => authedJson(`/examiner/courses/${courseId}/modules`, "POST", { title }),
  updateModule: (courseId, moduleId, title) => authedJson(`/examiner/courses/${courseId}/modules/${moduleId}`, "PATCH", { title }),
  deleteModule: (courseId, moduleId) => authedFetch(`/examiner/courses/${courseId}/modules/${moduleId}`, { method: "DELETE" }),
  listInvigilators: (courseId) => authedFetch(`/examiner/courses/${courseId}/invigilators`),
  // role: 'invigilator' (default, monitor + chat only) or 'co_lecturer'
  // (full create/manage rights over their own content — see
  // DECISIONS.md "Co-teaching").
  addInvigilator: (courseId, email, role) => authedJson(`/examiner/courses/${courseId}/invigilators`, "POST", { email, role }),
  updateInvigilatorRole: (courseId, examinerId, role) =>
    authedJson(`/examiner/courses/${courseId}/invigilators/${examinerId}`, "PATCH", { role }),
  removeInvigilator: (courseId, examinerId) =>
    authedFetch(`/examiner/courses/${courseId}/invigilators/${examinerId}`, { method: "DELETE" }),

  // ---- Per-exam co-invigilator chat ----
  getChatMessages: (examId) => authedFetch(`/examiner/exam/${examId}/chat`),
  postChatMessage: (examId, body) => authedJson(`/examiner/exam/${examId}/chat`, "POST", { body }),

  // ---- Question builder ----
  createExam: (fields) => authedJson("/examiner/exams", "POST", fields),
  updateExam: (examId, fields) => authedJson(`/examiner/exams/${examId}`, "PATCH", fields),
  publishExam: (examId) => authedFetch(`/examiner/exams/${examId}/publish`, { method: "POST" }),
  unpublishExam: (examId) => authedFetch(`/examiner/exams/${examId}/unpublish`, { method: "POST" }),
  getQuestions: (examId) => authedFetch(`/examiner/exams/${examId}/questions`),
  addQuestion: (examId, question) => authedJson(`/examiner/exams/${examId}/questions`, "POST", question),
  updateQuestion: (examId, questionId, question) =>
    authedJson(`/examiner/exams/${examId}/questions/${questionId}`, "PUT", question),
  deleteQuestion: (examId, questionId) =>
    authedFetch(`/examiner/exams/${examId}/questions/${questionId}`, { method: "DELETE" }),
  importQuestionsJson: (examId, questions) =>
    authedJson(`/examiner/exams/${examId}/questions/import-json`, "POST", { questions }),
  importQuestionsCsv: (examId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/examiner/exams/${examId}/questions/import-csv`, { method: "POST", body: form });
  },
  generateQuestions: (examId, { notesText, mcqCount, essayCount, notesFile }) => {
    const form = new FormData();
    form.append("notesText", notesText || "");
    form.append("mcqCount", mcqCount);
    form.append("essayCount", essayCount);
    if (notesFile) form.append("notesFile", notesFile);
    return authedFetch(`/examiner/exams/${examId}/questions/generate`, { method: "POST", body: form });
  },

  // ---- Grading ----
  gradeMcq: (examId) => authedFetch(`/examiner/exam/${examId}/grade-mcq`, { method: "POST" }),
  gradeEssays: (examId) => authedFetch(`/examiner/exam/${examId}/grade-essays`, { method: "POST" }),
  getEssayGrades: (examId) => authedFetch(`/examiner/exam/${examId}/grades/essays`),
  getMcqGrades: (examId) => authedFetch(`/examiner/exam/${examId}/grades/mcq`),
  acceptAiGrade: (answerId) => authedFetch(`/examiner/answer/${answerId}/accept-ai`, { method: "POST" }),
  overrideGrade: (answerId, score, note) => authedJson(`/examiner/answer/${answerId}/override`, "POST", { score, note }),
  getGrades: (examId) => authedFetch(`/examiner/exam/${examId}/grades`),
  finalizeGrades: (examId) => authedFetch(`/examiner/exam/${examId}/finalize-grades`, { method: "POST" }),

  // ---- Platform admin (institution billing — see DECISIONS.md) ----
  listInstitutions: () => authedFetch("/platform-admin/institutions"),
  updateInstitutionBilling: (institutionId, billingStatus, billingNote) =>
    authedJson(`/platform-admin/institutions/${institutionId}/billing`, "PATCH", { billingStatus, billingNote }),
  createInstitution: (fields) => authedJson("/platform-admin/institutions", "POST", fields),
  listPlatformAdmins: () => authedFetch("/platform-admin/admins"),
  promotePlatformAdmin: (fields) => authedJson("/platform-admin/admins", "POST", fields),
  revokePlatformAdmin: (examinerId) => authedFetch(`/platform-admin/admins/${examinerId}`, { method: "DELETE" }),

  // ---- Classroom: lectures (live or pre-recorded) ----
  listLectures: (courseId) => authedFetch(`/examiner/courses/${courseId}/lectures`),
  createLecture: (courseId, fields) => authedJson(`/examiner/courses/${courseId}/lectures`, "POST", fields),
  getLecture: (lectureId) => authedFetch(`/examiner/lectures/${lectureId}`),
  updateLecture: (lectureId, fields) => authedJson(`/examiner/lectures/${lectureId}`, "PATCH", fields),
  deleteLecture: (lectureId) => authedFetch(`/examiner/lectures/${lectureId}`, { method: "DELETE" }),
  saveLectureNotes: (lectureId, notesText, notesFile) => {
    const form = new FormData();
    form.append("notesText", notesText || "");
    if (notesFile) form.append("notesFile", notesFile);
    return authedFetch(`/examiner/lectures/${lectureId}/notes`, { method: "POST", body: form });
  },
  uploadLectureVideo: (lectureId, file) => {
    const form = new FormData();
    form.append("video", file);
    return authedFetch(`/examiner/lectures/${lectureId}/video`, { method: "POST", body: form });
  },
  startLecture: (lectureId) => authedFetch(`/examiner/lectures/${lectureId}/start`, { method: "POST" }),
  endLecture: (lectureId) => authedFetch(`/examiner/lectures/${lectureId}/end`, { method: "POST" }),
  generateLectureCa: (lectureId) => authedFetch(`/examiner/lectures/${lectureId}/generate-ca`, { method: "POST" }),
  getLectureChat: (lectureId) => authedFetch(`/examiner/lectures/${lectureId}/chat`),
  // Co-teaching's one-live-lecture-per-course lock (see DECISIONS.md) —
  // polled while a co-lecturer is blocked from going live because
  // someone else on the course already is, so the "go live" button can
  // re-enable itself the moment the course frees up.
  getLiveLecture: (courseId) => authedFetch(`/examiner/courses/${courseId}/live-lecture`),

  // A plain <a href> can't carry the Bearer token, so the CSV is fetched
  // as a blob and "downloaded" via a throwaway object URL instead.
  async downloadGradesCsv(examId, filename) {
    const res = await fetch(`${BASE}/examiner/exam/${examId}/grades/export.csv`, {
      headers: { Authorization: `Bearer ${getToken()}` },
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
