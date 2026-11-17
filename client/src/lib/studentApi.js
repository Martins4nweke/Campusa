// Student portal auth + API — mirrors staffApi.js's token-in-
// localStorage pattern exactly, under its own keys so a student and an
// staff session can coexist in the same browser (e.g. a lecturer
// checking their own course as "a student would see it" in a second
// tab) without clobbering each other.
import { rememberFromResponse, getDeviceId } from "./sessionToken.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "varsitor_student_token";
const STUDENT_KEY = "varsitor_student";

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
  register: (institutionShortName, matricNumber, password, code, level, stage, surname, otherNames, programmeId) =>
    fetch(`${BASE}/student/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ institutionShortName, matricNumber, password, code, level, stage: stage || undefined, surname, otherNames, programmeId: programmeId || undefined }),
    }).then(handle),
  // Level of study and professional exam stage (the student sets their own until staff set it).
  getStanding: () => authedFetch(`/student/standing`),
  // Course registration form: view, send to the HOD, download the stamped copy.
  regForm: () => authedFetch(`/student/reg-form`),
  regFormRequest: () => authedJson(`/student/reg-form/request`, "POST", {}),
  // The form PDF. `tab` is a window opened at the click (so pop-up blockers allow it); the PDF is shown in it when ready.
  regFormPdf: async (download, tab = null) => {
    const res = await fetch(`${BASE}/student/reg-form/pdf${download ? "?download=1" : ""}`, { headers: { Authorization: `Bearer ${getStudentToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not open the form.");
    const url = URL.createObjectURL(await res.blob());
    if (download) {
      const a = document.createElement("a");
      a.href = url;
      a.download = "course-registration-form.pdf";
      a.click();
    } else if (tab && !tab.closed) tab.location.href = url;
    else window.open(url, "_blank");
  },
  // A student with no programme picks it once (the portal asks before anything else).
  setProgramme: (programmeId) => authedJson(`/student/programme`, "POST", { programmeId }),
  setStanding: (level, stage, streamId, programmeId) => authedJson(`/student/standing`, "PATCH", { level, stage: stage || null, streamId: streamId || undefined, programmeId: programmeId || undefined }),

  // Step 1 of sign-up: emails a one-time code to the address on file.
  sendSignupCode: (institutionShortName, matricNumber) =>
    fetch(`${BASE}/student/register/send-code`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ institutionShortName, matricNumber }),
    }).then(handle),

  login: (institutionShortName, matricNumber, password) =>
    fetch(`${BASE}/student/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ institutionShortName, matricNumber, password }),
    }).then(handle),

  // Forgot password (see DECISIONS.md "Forgot password: staff + student
  // portal") — public, no session yet.
  forgotPassword: (institutionShortName, matricNumber) =>
    fetch(`${BASE}/student/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ institutionShortName, matricNumber }),
    }).then(handle),
  resetPassword: (token, password) =>
    fetch(`${BASE}/student/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    }).then(handle),

  me: () => authedFetch("/student/me"),
  // University logo — read side for the student portal header (see
  // routes/studentPortal.js's /student/institution-logo). Returns
  // { url: null } when no logo has been uploaded yet.
  getInstitutionLogo: () => authedFetch("/student/institution-logo"),
  listCourses: () => authedFetch("/student/courses"),
  // Course registration (see DECISIONS.md "Course registration: roster
  // = eligibility, registration = access") — named registerCourse etc.,
  // not register/unregister, so as not to collide with the student
  // ACCOUNT register() above (matric+password signup), a completely
  // different thing.
  registerCourse: (courseId) => authedJson(`/student/courses/${courseId}/register`, "POST", {}),
  // Dropping now requires coordinator approval (see DECISIONS.md
  // "Course drop: requires coordinator approval") — this only raises
  // the request; registration itself doesn't change until the
  // coordinator resolves it. requestDropCourse replaces the old
  // instant unregisterCourse.
  requestDropCourse: (courseId) => authedJson(`/student/courses/${courseId}/drop-request`, "POST", {}),
  cancelDropRequestCourse: (courseId) => authedJson(`/student/courses/${courseId}/cancel-drop-request`, "POST", {}),
  getReminderPrefs: (courseId) => authedFetch(`/student/courses/${courseId}/reminder-prefs`),
  setReminderPrefs: (courseId, body) => authedJson(`/student/courses/${courseId}/reminder-prefs`, "PUT", body),
  getDueReminders: () => authedFetch(`/student/reminders/due`),
  saveTimeZone: (timeZone) => authedJson(`/student/time-zone`, "POST", { timeZone }),
  listAssignments: (courseId) => authedFetch(`/student/courses/${courseId}/assignments`),
  submitAssignment: (id, file, note) => {
    const f = new FormData();
    f.append("file", file);
    if (note) f.append("note", note);
    return authedFetch(`/student/assignments/${id}/submit`, { method: "POST", body: f });
  },
  getReminders: (courseId) => authedFetch(`/student/courses/${courseId}/reminders`),
  getCourseAttendance: (courseId) => authedFetch(`/student/courses/${courseId}/attendance`),
  listLectures: (courseId) => authedFetch(`/student/courses/${courseId}/lectures`),
  getRecording: (lectureId) => authedFetch(`/student/lectures/${lectureId}/recording`), // recording page (2026-11-17)
  getBoardSnapshots: (lectureId) => authedFetch(`/student/lectures/${lectureId}/board-snapshots`),
  listExams: (courseId) => authedFetch(`/student/courses/${courseId}/exams`),
  startExam: (courseId, examId) => authedJson(`/student/courses/${courseId}/exams/${examId}/start`, "POST", { deviceId: getDeviceId() }).then(rememberFromResponse),
  getGrades: (courseId) => authedFetch(`/student/courses/${courseId}/grades`),
  // Cumulative CGPA + classification + per-semester GPA breakdown (see
  // DECISIONS.md "Per-semester GPA") — not tied to any one course.
  getAcademicRecord: () => authedFetch("/student/academic-record"),
  getSubjectResults: () => authedFetch("/student/subject-results"),

  // Transcript (see DECISIONS.md "Transcript: eligibility-gated request
  // + sign-off") — eligibility/request/status use authedFetch/authedJson
  // like everything else here; download is its own thing since it
  // streams a PDF rather than JSON.
  getTranscriptEligibility: () => authedFetch("/student/transcript/eligibility"),
  getTranscriptStatus: () => authedFetch("/student/transcript/status"),
  requestTranscript: () => authedJson("/student/transcript/request", "POST", {}),
  // Receipt upload (2026-09-29) — same shape as semester registration's
  // own receipt upload just below: proof of payment Accounts can see
  // before confirming, instead of trusting a typed reference alone.
  uploadTranscriptReceipt: (file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch("/student/transcript/receipt", { method: "POST", body: form });
  },

  // Official transcript (see varsitor-pending-corrections.md Section B)
  // — the institution-to-institution copy, grouped with Student
  // transcript above under one "Transcript Request" area on the
  // student portal. A student can have several open at once (one per
  // destination organization), so this is fee-lookup + request +
  // per-request receipt upload + full history, not a single status.
  getOfficialTranscriptFees: () => authedFetch("/student/official-transcript/fees"),
  requestOfficialTranscript: (destinationOrgName, destinationEmail, region) =>
    authedJson("/student/official-transcript/request", "POST", { destinationOrgName, destinationEmail, region }),
  uploadOfficialTranscriptReceipt: (requestId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/student/official-transcript/${requestId}/receipt`, { method: "POST", body: form });
  },
  getOfficialTranscriptHistory: () => authedFetch("/student/official-transcript/history"),

  // Verification of Academic Records (see varsitor-pending-corrections.md
  // Section H) — an external body asks the University to confirm a
  // student's records are authentic. Same "fee lookup, request, receipt,
  // history" shape as Official transcript, one flat university-wide fee
  // instead of a 5-tier regional schedule.
  getAcademicVerificationFees: () => authedFetch("/student/academic-verification/fees"),
  requestAcademicVerification: (destinationOrgName, destinationEmail, requestDetail) =>
    authedJson("/student/academic-verification/request", "POST", { destinationOrgName, destinationEmail, requestDetail }),
  uploadAcademicVerificationReceipt: (requestId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/student/academic-verification/${requestId}/receipt`, { method: "POST", body: form });
  },
  getAcademicVerificationHistory: () => authedFetch("/student/academic-verification/history"),

  // Graduation status — read-only (see PLATFORM_BLUEPRINT.md §6/§9 Phase
  // 6): whether the Dean has declared them and, once ratified, when they
  // graduated. Separate from the transcript flow above.
  getGraduationStatus: () => authedFetch("/student/graduation/status"),

  // Semester registration (see DECISIONS.md "Semester registration:
  // separate from course registration, gated by payment or exemption")
  // — distinct from per-course registerCourse() below.
  getCurrentSemesterRegistration: () => authedFetch("/student/semester-registration/current"),
  requestSemesterRegistration: () => authedJson("/student/semester-registration/request", "POST", {}),
  // Receipt upload (see DECISIONS.md "Semester registration: receipt
  // upload") — same FormData shape as staffApi.js's file uploads;
  // authedFetch doesn't set a Content-Type, so the browser adds the
  // correct multipart boundary itself.
  uploadSemesterRegistrationReceipt: (file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch("/student/semester-registration/receipt", { method: "POST", body: form });
  },
  async downloadTranscript(filename) {
    const res = await fetch(`${BASE}/student/transcript/download`, {
      headers: { Authorization: `Bearer ${getStudentToken()}` },
    });
    if (!res.ok) {
      const body = await res.json().catch(() => ({}));
      throw new Error(body.error || "Download failed.");
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "transcript.pdf";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },

  // A notes file as the lecturer uploaded it (2026-11-17): PDFs open in a new tab, others download.
  async openNoteFile(lectureId, file) {
    const pdf = /\.pdf$/i.test(file.name);
    const win = pdf ? window.open("", "_blank") : null;
    const res = await fetch(`${BASE}/student/lectures/${lectureId}/note-files/${file.id}${pdf ? "?open=1" : ""}`, { headers: { Authorization: `Bearer ${getStudentToken()}` } });
    if (!res.ok) {
      if (win) win.close();
      throw new Error("The notes could not be opened. Try again.");
    }
    const url = URL.createObjectURL(await res.blob());
    if (win) win.location.href = url;
    else {
      const a = document.createElement("a");
      a.href = url;
      a.download = file.name;
      document.body.appendChild(a);
      a.click();
      a.remove();
    }
    setTimeout(() => URL.revokeObjectURL(url), 60000);
  },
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
