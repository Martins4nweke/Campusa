// See client/src/lib/api.js for why this isn't just "/api" anymore.
const BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "varsitor_staff_token";
const STAFF_KEY = "varsitor_staff";

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function getStoredStaff() {
  try {
    const raw = localStorage.getItem(STAFF_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export function setSession(token, staff) {
  localStorage.setItem(TOKEN_KEY, token);
  localStorage.setItem(STAFF_KEY, JSON.stringify(staff));
}

export function clearSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(STAFF_KEY);
}

// Builds a query string from a filters object, skipping blank values.
function toQuery(filters) {
  const params = new URLSearchParams();
  for (const [k, v] of Object.entries(filters || {})) if (v !== undefined && v !== null && v !== "") params.set(k, v);
  return params.toString();
}

// Result Sheet PDF (see lib/resultSheet.js) — opened in a new tab rather
// than force-downloaded (server sends it `inline`).
async function openResultSheet(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    throw new Error(body.error || "Could not generate the result sheet.");
  }
  const blob = await res.blob();
  const url = URL.createObjectURL(blob);
  window.open(url, "_blank");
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
    window.location.href = "/staff/login";
    throw new Error("Session expired");
  }
  if (!res.ok) {
    let detail;
    try {
      // On a 5xx, index.js's global error handler deliberately masks
      // `error` down to the generic "Internal error" (a reasonable
      // default for a real deployment) but still includes the actual
      // thrown message under `detail` — surface that here instead so a
      // failure while building/testing locally is actually
      // diagnosable from the browser, without needing the server
      // terminal. A 4xx's `error` is already the real, intended
      // message, so it still wins over `detail` when both are present.
      const body = await res.json();
      detail = body.error && body.error !== "Internal error" ? body.error : body.detail || body.error;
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

// Public — no Bearer token, no redirect-on-401 (there's no session to
// expire). Used only by the candidate-facing accept-offer flow (see
// pages/AcceptOffer.jsx), which authenticates by possessing the token
// in the URL instead of logging in.
function publicFetch(path, options = {}) {
  return fetch(`${BASE}${path}`, options).then((res) => handle(res, { redirectOn401: false }));
}

function saveBlob(blob, filename) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export const staffApi = {
  login: (email, password) =>
    fetch(`${BASE}/auth/login`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
    }).then((res) => handle(res, { redirectOn401: false })),

  register: (fullName, email, password, department) =>
    fetch(`${BASE}/staff/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ fullName, email, password, department }),
    }).then((res) => handle(res, { redirectOn401: false })),

  // Forgot password (see DECISIONS.md "Forgot password: staff + student
  // portal") — public, no session yet, same redirectOn401:false
  // reasoning as login/register above.
  forgotPassword: (email) =>
    fetch(`${BASE}/auth/forgot-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ email }),
    }).then((res) => handle(res, { redirectOn401: false })),
  resetPassword: (token, password) =>
    fetch(`${BASE}/auth/reset-password`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ token, password }),
    }).then((res) => handle(res, { redirectOn401: false })),

  listExams: () => authedFetch("/staff/exams"),
  // Cross-app unread notifications (see DECISIONS.md "Notifications:
  // cross-app unread bell") — polled by NotificationBell.jsx.
  getNotifications: () => authedFetch("/staff/notifications"),
  getRoster: (examId) => authedFetch(`/staff/exam/${examId}/roster`),
  getEvents: (examId) => authedFetch(`/staff/exam/${examId}/events`),
  addTimeToStudent: (sessionId, body) => authedJson(`/staff/session/${sessionId}/add-time`, "POST", body),
  addTimeToExam: (examId, body) => authedJson(`/staff/exam/${examId}/add-time`, "POST", body),
  reinstateSession: (sessionId, body) => authedJson(`/staff/session/${sessionId}/reinstate`, "POST", body),
  getReinstatements: (sessionId) => authedFetch(`/staff/session/${sessionId}/reinstatements`),
  resolveEvent: (eventId, resolution, note) =>
    authedFetch(`/staff/event/${eventId}/resolve`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ resolution, note }),
    }),

  // ---- Department/Faculty/Academic-Session foundation (see
  // PLATFORM_BLUEPRINT.md §2) ---- Read-only lookup any staff can
  // call (populates the department/session dropdowns on course
  // creation, and will drive the student/lecturer drill-down UI as more
  // phases land).
  getAcademicStructure: () => authedFetch("/staff/academic-structure"),

  // ---- Courses / modules / co-invigilation ----
  listCourses: () => authedFetch("/staff/courses"),
  openCourseForSession: (courseId, academicSessionId) =>
    authedJson(`/staff/courses/${courseId}/open-for-session`, "POST", { academicSessionId }),
  createCourse: (fields) => authedJson("/staff/courses", "POST", fields),
  updateCourse: (courseId, fields) => authedJson(`/staff/courses/${courseId}`, "PATCH", fields),
  transferCoordinator: (courseId, newCoordinatorEmail, removeOutgoing) =>
    authedJson(`/staff/courses/${courseId}/transfer-coordinator`, "PATCH", { newCoordinatorEmail, removeOutgoing }),
  submitResultsForHod: (courseId) => authedJson(`/staff/courses/${courseId}/results/submit`, "PATCH", {}),

  // ---- HOD (see PLATFORM_BLUEPRINT.md §3, Phase 3) ----
  hodMyDepartments: () => authedFetch("/staff/hod/my-departments"),
  hodNavCheck: () => authedFetch("/staff/hod/nav-check"),
  hodPromote: (departmentId, newHeadEmail) =>
    authedJson(`/staff/hod/departments/${departmentId}/promote`, "POST", { newHeadEmail }),
  hodSetBackRegPolicy: (departmentId, policy) =>
    authedJson(`/staff/hod/departments/${departmentId}/back-registration-policy`, "PATCH", { policy }),
  hodOverview: (departmentId, name) =>
    authedFetch(`/staff/hod/departments/${departmentId}/overview${name ? `?name=${encodeURIComponent(name)}` : ""}`),
  hodActivity: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/activity`),
  // Professional programmes: subjects, exam parts, programme assessment rules (routes/subjects.js)
  subjectsList: () => authedFetch("/staff/subjects"),
  subjectCreate: (fields) => authedJson("/staff/subjects", "POST", fields),
  subjectDetail: (id) => authedFetch(`/staff/subjects/${id}`),
  subjectUpdate: (id, fields) => authedJson(`/staff/subjects/${id}`, "PATCH", fields),
  subjectOfferingCreate: (subjectId, fields) => authedJson(`/staff/subjects/${subjectId}/offerings`, "POST", fields),
  subjectOfferingUpdate: (id, fields) => authedJson(`/staff/subject-offerings/${id}`, "PATCH", fields),
  subjectOfferingDelete: (id) => authedFetch(`/staff/subject-offerings/${id}`, { method: "DELETE" }),
  subjectOfferingParts: (id, parts, component = "main") => authedJson(`/staff/subject-offerings/${id}/parts`, "PUT", { parts, component }),
  subjectScores: (id, partId, courseId) => authedFetch(`/staff/subject-offerings/${id}/scores?partId=${encodeURIComponent(partId)}${courseId ? `&courseId=${encodeURIComponent(courseId)}` : ""}`),
  subjectScoresSave: (id, partId, entries, courseId) => authedJson(`/staff/subject-offerings/${id}/scores`, "PUT", { partId, courseId, entries }),
  subjectScoresUpload: (id, partId, file, courseId) => {
    const form = new FormData();
    form.append("partId", partId);
    if (courseId) form.append("courseId", courseId);
    form.append("file", file);
    return authedFetch(`/staff/subject-offerings/${id}/scores/upload`, { method: "POST", body: form });
  },
  subjectSheet: (resultId) => openResultSheet(`/staff/subject-results/${resultId}/sheet.pdf`),
  subjectSheetsAll: (offeringId) => openResultSheet(`/staff/subject-offerings/${offeringId}/results/sheets.pdf`),
  subjectResults: (id) => authedFetch(`/staff/subject-offerings/${id}/results`),
  subjectConfirm: (id, body) => authedJson(`/staff/subject-offerings/${id}/confirm`, "POST", body || {}),
  subjectResultsInbox: () => authedFetch(`/staff/subject-results/inbox`),
  subjectResultDetail: (id) => authedFetch(`/staff/subject-results/${id}`),
  subjectResultApprove: (id) => authedJson(`/staff/subject-results/${id}/approve`, "POST", {}),
  subjectResultReturn: (id, note) => authedJson(`/staff/subject-results/${id}/return`, "POST", { note }),
  subjectCats: () => authedFetch(`/staff/subject-cats`),
  subjectsDefaults: (departmentId) => authedFetch(`/staff/subjects-defaults/${departmentId}`),
  subjectsDefaultsSave: (departmentId, fields) => authedJson(`/staff/subjects-defaults/${departmentId}`, "PUT", fields),
  subjectExamLink: (id) => authedFetch(`/staff/subject-offerings/${id}/exam-link`),
  subjectExamLinkSave: (id, partId, examId) => authedJson(`/staff/subject-offerings/${id}/exam-link`, "PUT", { partId, examId }),
  subjectExamScoresSync: (id, partId) => authedJson(`/staff/subject-offerings/${id}/exam-scores/sync`, "POST", { partId }),
  subjectOfferingCourses: (id, courseIds) => authedJson(`/staff/subject-offerings/${id}/courses`, "PUT", { courseIds }),
  subjectOfferingAvailableCourses: (id) => authedFetch(`/staff/subject-offerings/${id}/available-courses`),
  subjectOfferingCopyForward: (id, toAcademicSessionId) => authedJson(`/staff/subject-offerings/${id}/copy-forward`, "POST", { toAcademicSessionId }),
  assessmentProgrammes: () => authedFetch("/staff/assessment/programmes"),
  programmeAssessmentSave: (programmeId, fields) => authedJson(`/staff/programmes/${programmeId}/assessment`, "PUT", fields),
  hodResultsQueue: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/results-queue`),
  hodDecideResults: (courseId, approve, note) =>
    authedJson(`/staff/hod/courses/${courseId}/results/decision`, "PATCH", { approve, note }),
  hodCarryOver: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/carry-over`),

  // Bulk promotion (see DECISIONS.md "Bulk promotion: HOD-set criteria,
  // per-student overrides, automatic carryover flagging").
  hodGetPromotionCriteria: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/promotion-criteria`),
  hodSetPromotionCriteria: (departmentId, fields) =>
    authedJson(`/staff/hod/departments/${departmentId}/promotion-criteria`, "PATCH", fields),
  hodPromotionPreview: (departmentId, fromLevel) =>
    authedFetch(`/staff/hod/departments/${departmentId}/promotion-preview?fromLevel=${encodeURIComponent(fromLevel)}`),
  hodSetPromotionOverride: (departmentId, studentId, decision, note) =>
    authedJson(`/staff/hod/departments/${departmentId}/promotion-overrides`, "POST", { studentId, decision, note }),
  hodClearPromotionOverride: (departmentId, studentId) =>
    authedFetch(`/staff/hod/departments/${departmentId}/promotion-overrides/${studentId}`, { method: "DELETE" }),
  hodPromoteStudents: (departmentId, fromLevel, toLevel) =>
    authedJson(`/staff/hod/departments/${departmentId}/promote`, "POST", { fromLevel, toLevel }),

  // Course creation: HOD create+assign, approval queue, Programmes (see
  // DECISIONS.md "Course creation: HOD create+assign, lecturer self-serve
  // + HOD approval, and Programmes").
  hodCreateProgramme: (departmentId, fields) => authedJson(`/staff/hod/departments/${departmentId}/programmes`, "POST", fields),
  hodStreams: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/streams`),
  hodCreateStream: (departmentId, fields) => authedJson(`/staff/hod/departments/${departmentId}/streams`, "POST", fields),
  hodAdvanceStream: (streamId, fields) => authedJson(`/staff/hod/streams/${streamId}/advance`, "POST", fields),
  hodStreamStudents: (streamId, matrics) => authedJson(`/staff/hod/streams/${streamId}/students`, "POST", { matrics }),
  hodDeleteStream: (streamId) => authedFetch(`/staff/hod/streams/${streamId}`, { method: "DELETE" }),
  hodClassList: (departmentId, filters) => authedFetch(`/staff/hod/departments/${departmentId}/students?${toQuery(filters)}`),
  hodClassListXlsx: async (departmentId, filters) => {
    const res = await fetch(`${BASE}/staff/hod/departments/${departmentId}/students.xlsx?${toQuery(filters)}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not export the class list.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = "class-list.xlsx";
    a.click();
  },
  // Choices for the class list's professional exam and subject filters.
  hodClassListOptions: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/class-list-options`),
  // Programme course list, professional exam per level and per course, Excel downloads (2026-11-05).
  hodProgrammeCourses: (programmeId) => authedFetch(`/staff/hod/programmes/${programmeId}/courses`),
  hodSetLevelExams: (programmeId, levels) => authedJson(`/staff/hod/programmes/${programmeId}/level-exams`, "PUT", { levels }),
  hodSetCourseExams: (programmeId, courseIds, exam) => authedJson(`/staff/hod/programmes/${programmeId}/course-exams`, "PATCH", { courseIds, exam }),
  hodProgrammeXlsx: async (programmeId, kind, fileName) => {
    const res = await fetch(`${BASE}/staff/hod/programmes/${programmeId}/${kind === "subjects" ? "subjects" : "courses"}.xlsx`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not prepare the download.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = fileName || "download.xlsx";
    a.click();
  },
  // Class list upload for a department (its HOD, or the Institution admin), and its template (2026-11-05).
  uploadClassList: (departmentId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/departments/${departmentId}/class-list-upload`, { method: "POST", body: form });
  },
  classListTemplate: async (departmentId) => {
    const res = await fetch(`${BASE}/staff/departments/${departmentId}/class-list-template.xlsx`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Could not download the template.");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = "class-list-template.xlsx";
    a.click();
  },
  // Automatic rosters for a programme.
  hodSetAutoRoster: (programmeId, enabled, nightly) => authedJson(`/staff/hod/programmes/${programmeId}/auto-roster`, "PUT", { enabled, nightly }),
  hodSyncAutoRoster: (programmeId) => authedJson(`/staff/hod/programmes/${programmeId}/auto-roster/sync`, "POST", {}),
  hodRegForms: () => authedFetch(`/staff/hod/reg-forms`),
  hodSignRegForm: (id) => authedJson(`/staff/hod/reg-forms/${id}/sign`, "POST", {}),
  hodRejectRegForm: (id, note) => authedJson(`/staff/hod/reg-forms/${id}/reject`, "POST", { note }),
  getMySignature: () => authedFetch(`/staff/me/signature`),
  uploadMySignature: (file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/me/signature`, { method: "POST", body: form });
  },
  removeMySignature: () => authedFetch(`/staff/me/signature`, { method: "DELETE" }),
  hodUpdateProgramme: (programmeId, fields) => authedJson(`/staff/hod/programmes/${programmeId}`, "PATCH", fields),
  hodCreateCourse: (departmentId, fields) => authedJson(`/staff/hod/departments/${departmentId}/courses`, "POST", fields),
  hodChangeCoordinator: (departmentId, courseId, fields) => authedJson(`/staff/hod/departments/${departmentId}/courses/${courseId}/coordinator`, "PATCH", fields),
  leaveCourse: (courseId) => authedJson(`/staff/courses/${courseId}/leave`, "POST", {}),
  hodServices: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/services`),
  hodAddService: (departmentId, body) => authedJson(`/staff/hod/departments/${departmentId}/services`, "POST", body),
  // Which programmes of the receiving department take courses already served (one receiving department at a time).
  hodSetServicePrograms: (departmentId, serviceIds, programmeIds) => authedJson(`/staff/hod/departments/${departmentId}/services/programmes`, "PATCH", { serviceIds, programmeIds }),
  hodRemoveService: (departmentId, serviceId) => authedFetch(`/staff/hod/departments/${departmentId}/services/${serviceId}`, { method: "DELETE" }),
  hodServiceResults: (departmentId, courseId) => authedFetch(`/staff/hod/departments/${departmentId}/services/received/${courseId}`),
  hodCourseTeam: (departmentId, courseId) => authedFetch(`/staff/hod/departments/${departmentId}/courses/${courseId}/team`),
  hodRemoveCourseMember: (departmentId, courseId, staffId, replacementEmail) =>
    authedJson(`/staff/hod/departments/${departmentId}/courses/${courseId}/team/${staffId}`, "DELETE", { replacementEmail }),
  hodAddCourseTeam: (departmentId, courseId, fields) => authedJson(`/staff/hod/departments/${departmentId}/courses/${courseId}/team`, "POST", fields),
  hodCourseApprovals: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/course-approvals`),
  hodDecideCourseApproval: (courseId, approve, reason) =>
    authedJson(`/staff/hod/courses/${courseId}/approval`, "PATCH", { approve, reason }),
  hodSetCarryoverRuling: (courseId, notCarryover) =>
    authedJson(`/staff/hod/courses/${courseId}/carryover-ruling`, "PATCH", { notCarryover }),
  // Compulsory (C) / Elective (E) for several courses at once.
  hodSetCourseStatus: (departmentId, courseIds, status) =>
    authedJson(`/staff/hod/departments/${departmentId}/course-status`, "PATCH", { courseIds, status }),

  // ---- Dean (see PLATFORM_BLUEPRINT.md §3/§5, Phase 4) ----
  deanMyFaculties: () => authedFetch("/staff/dean/my-faculties"),
  deanOverview: (facultyId, name) =>
    authedFetch(`/staff/dean/faculties/${facultyId}/overview${name ? `?name=${encodeURIComponent(name)}` : ""}`),
  deanResultsQueue: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/results-queue`),
  deanDecideResults: (courseId, approve, note) =>
    authedJson(`/staff/dean/courses/${courseId}/results/decision`, "PATCH", { approve, note }),

  // Graduation: Dean declares (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6).
  deanGraduationCandidates: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/graduation/candidates`),
  deanGraduationReturned: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/graduation/returned`),
  deanDeclareGraduation: (facultyId, studentId) =>
    authedJson(`/staff/dean/faculties/${facultyId}/graduation/declare`, "POST", { studentId }),

  // ---- Registrar / VC (see PLATFORM_BLUEPRINT.md §1/§5, Phase 4) ----
  registrarResultsQueue: () => authedFetch("/registrar/results-queue"),
  registrarDecideResults: (courseId, approve, note) =>
    authedJson(`/registrar/courses/${courseId}/results/decision`, "PATCH", { approve, note }),
  // Institution-wide oversight (see DECISIONS.md "who reports to the VC")
  // — Deans, HODs, Exams & Records officers, and Accounts officers, all
  // in one call.
  registrarInstitutionOverview: () => authedFetch("/registrar/institution-overview"),

  // Graduation: Registrar/VC ratifies (see PLATFORM_BLUEPRINT.md §6/§9
  // Phase 6).
  registrarGraduationQueue: () => authedFetch("/registrar/graduation-queue"),
  registrarDecideGraduation: (declarationId, approve, note) =>
    authedJson(`/registrar/graduation-declarations/${declarationId}/decision`, "PATCH", { approve, note }),

  // ---- Exams and Records (see DECISIONS.md "Exams and Records office")
  // — the ratification gate between Dean and Registrar/VC, plus the
  // appeals/exceptions log. Any office member can act on both. ----
  examsRecordsCourses: () => authedFetch("/staff/exams-records/courses"),
  examsRecordsResultsQueue: () => authedFetch("/staff/exams-records/results-queue"),
  examsRecordsDecideResults: (courseId, approve, note) =>
    authedJson(`/staff/exams-records/courses/${courseId}/results/decision`, "PATCH", { approve, note }),
  examsRecordsListAppeals: (status) =>
    authedFetch(`/staff/exams-records/appeals${status ? `?status=${status}` : ""}`),
  examsRecordsRaiseAppeal: (courseId, matricNumber, note) =>
    authedJson("/staff/exams-records/appeals", "POST", { courseId, matricNumber, note }),
  examsRecordsResolveAppeal: (appealId, resolutionNote) =>
    authedJson(`/staff/exams-records/appeals/${appealId}/resolve`, "PATCH", { resolutionNote }),

  // ---- Institution Coordinator admin (see PLATFORM_BLUEPRINT.md §1/§2) ----
  listFaculties: () => authedFetch("/institution-admin/faculties"),
  createFaculty: (name, shortCode) => authedJson("/institution-admin/faculties", "POST", { name, shortCode }),
  updateFaculty: (id, fields) => authedJson(`/institution-admin/faculties/${id}`, "PATCH", fields),
  listDepartments: () => authedFetch("/institution-admin/departments"),
  createDepartment: (facultyId, name, shortCode) =>
    authedJson("/institution-admin/departments", "POST", { facultyId, name, shortCode }),
  updateDepartment: (id, fields) => authedJson(`/institution-admin/departments/${id}`, "PATCH", fields),
  listAcademicSessions: () => authedFetch("/institution-admin/academic-sessions"),
  listPeriods: () => authedFetch("/institution-admin/periods"),
  setPeriodClosed: (academicSessionId, term, closed) =>
    authedJson("/institution-admin/periods/closed", "POST", { academicSessionId, term, closed }),
  openPeriodInSession: (fromSessionId, fromTerm, toSessionId) =>
    authedJson("/institution-admin/periods/open-next", "POST", { fromSessionId, fromTerm, toSessionId }),
  createAcademicSession: (name, currentTerm) =>
    authedJson("/institution-admin/academic-sessions", "POST", { name, currentTerm }),
  setCurrentSession: (id, currentTerm) =>
    authedJson(`/institution-admin/academic-sessions/${id}/set-current`, "PATCH", { currentTerm }),
  getInstitutionSettings: () => authedFetch("/institution-admin/settings"),
  updateInstitutionSettings: (fields) => authedJson("/institution-admin/settings", "PATCH", fields),

  // Graduation requirements (Phase 6, see PLATFORM_BLUEPRINT.md §6/§9).
  getGraduationRequirements: () => authedFetch("/institution-admin/graduation-requirements"),
  updateGraduationRequirementsDefault: (fields) =>
    authedJson("/institution-admin/graduation-requirements", "PATCH", fields),
  saveGraduationRequirementOverrides: (overrides) =>
    authedJson("/institution-admin/graduation-requirements/programmes", "PUT", { overrides }),

  // ---- Grading scale + degree classification (Phase 6, see
  // DECISIONS.md "Phase 6 — grading scale") — institution-configurable,
  // one-shot replace-the-whole-list save. ----
  getGradeBands: () => authedFetch("/institution-admin/grading/bands"),
  saveGradeBands: (bands) => authedJson("/institution-admin/grading/bands", "PUT", { bands }),
  getClassifications: () => authedFetch("/institution-admin/grading/classifications"),
  saveClassifications: (classifications) =>
    authedJson("/institution-admin/grading/classifications", "PUT", { classifications }),
  getSchoolFees: () => authedFetch("/institution-admin/school-fees"),
  saveSchoolFees: (fees) => authedJson("/institution-admin/school-fees", "PUT", { fees }),
  listInstitutionStaff: () => authedFetch("/institution-admin/staff"),
  setStaffDepartment: (staffId, departmentId) =>
    authedJson(`/institution-admin/staff/${staffId}/department`, "PATCH", { departmentId }),
  setStaffRoles: (staffId, fields) =>
    authedJson(`/institution-admin/staff/${staffId}/roles`, "PATCH", fields),
  deleteCourse: (courseId) => authedFetch(`/staff/courses/${courseId}`, { method: "DELETE" }),

  // ---- Exams and Records office admin (see DECISIONS.md "Exams and
  // Records office") — head + members, distinct from the plain VC/
  // Registrar/Accounts role flags above. ----
  getExamsRecordsOffice: () => authedFetch("/institution-admin/exams-records/office"),
  setExamsRecordsHead: (headStaffId) =>
    authedJson("/institution-admin/exams-records/head", "PATCH", { headStaffId }),
  setExamsRecordsMembership: (staffId, member) =>
    authedJson(`/institution-admin/staff/${staffId}/exams-records-membership`, "PATCH", { member }),
  listExamsRecordsAppealsOverview: () => authedFetch("/institution-admin/exams-records/appeals"),

  // Head of Accounts (see DECISIONS.md "Head of Accounts") — a
  // distinguishing title within the plain is_accounts flag, used by the
  // Messages page's Accounts head <-> member DMs.
  getAccountsOffice: () => authedFetch("/institution-admin/accounts/office"),
  setAccountsHead: (headStaffId) => authedJson("/institution-admin/accounts/head", "PATCH", { headStaffId }),

  // Student registration-fee exemption (see DECISIONS.md "Semester
  // registration: separate from course registration, gated by payment
  // or exemption") — search-first, same reasoning as examsRecordsCourses
  // below (no raw-UUID text box).
  // Blank q lists students newest first; filters: { departmentId, level, limit, offset }.
  searchStudents: (q, filters = {}) => authedFetch(`/institution-admin/students?${toQuery({ q, ...filters })}`),
  missingStudentStanding: () => authedFetch(`/institution-admin/students/missing-standing`),
  fillMissingStudentStanding: () => authedJson(`/institution-admin/students/fill-missing`, "POST", {}),
  setStudentRegistrationExemption: (studentId, exempt) =>
    authedJson(`/institution-admin/students/${studentId}/registration-exemption`, "PATCH", { exempt }),
  setStudentEmail: (studentId, email) =>
    authedJson(`/institution-admin/students/${studentId}/email`, "PATCH", { email }),

  // Student status override (see DECISIONS.md "Student status guard:
  // locking non-active records") — the reactivate escape hatch: with
  // the guard now blocking roster-mutating routes for a graduated/
  // suspended/withdrawn record, this is the in-app way back to
  // 'active' (or any other status) rather than a database-only fix.
  updateStudentStatus: (studentId, status) =>
    authedJson(`/institution-admin/students/${studentId}/status`, "PATCH", { status }),

  // Department/level (see schema.sql's students.department_id/
  // current_level comment) — feeds the returning-student Fees tab's
  // school-fee-schedule lookup.
  setStudentAcademicStanding: (studentId, fields) =>
    authedJson(`/institution-admin/students/${studentId}/academic-standing`, "PATCH", fields),

  // Audit log (Phase 7, see DECISIONS.md "Phase 7: audit log") —
  // filters are all optional; pass only what the UI has actually set.
  getAuditLog: (filters = {}) => {
    const params = new URLSearchParams();
    for (const [key, value] of Object.entries(filters)) {
      if (value !== undefined && value !== null && value !== "") params.set(key, value);
    }
    const qs = params.toString();
    return authedFetch(`/institution-admin/audit-log${qs ? `?${qs}` : ""}`);
  },

  // ---- Per-course roster (see DECISIONS.md "Continuous assessment") ----
  getCourseRoster: (courseId) => authedFetch(`/staff/courses/${courseId}/roster`),
  importCourseRoster: (courseId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/courses/${courseId}/roster/import`, { method: "POST", body: form });
  },
  removeCourseRosterEntry: (courseId, rosterId) =>
    authedFetch(`/staff/courses/${courseId}/roster/${rosterId}`, { method: "DELETE" }),
  updateCourseRosterContact: (courseId, rosterId, fields) => authedJson(`/staff/courses/${courseId}/roster/${rosterId}/contact`, "PATCH", fields),
  setCourseRosterArchived: (courseId, rosterId, archived) =>
    authedJson(`/staff/courses/${courseId}/roster/${rosterId}`, "PATCH", { archived }),
  // Bulk roster actions (see DECISIONS.md "Course roster: bulk actions +
  // search + hide archived by default") — rosterIds is whatever the
  // client currently has selected/filtered, e.g. everyone matching a
  // "2024" search.
  bulkSetCourseRosterArchived: (courseId, rosterIds, archived) =>
    authedJson(`/staff/courses/${courseId}/roster/bulk`, "PATCH", { rosterIds, archived }),
  bulkRemoveCourseRosterEntries: (courseId, rosterIds) =>
    authedJson(`/staff/courses/${courseId}/roster/bulk-delete`, "POST", { rosterIds }),
  // Resolve a student's pending drop request (see DECISIONS.md "Course
  // drop: requires coordinator approval") — approve actually drops
  // them, reject leaves them registered.
  resolveDropRequest: (courseId, rosterId, approve) =>
    authedJson(`/staff/courses/${courseId}/roster/${rosterId}/drop-request`, "PATCH", { approve }),

  // ---- Results: compact list + detail modal, raw-score entry, bulk
  // upload (see varsitor-pending-corrections.md "C. Results entry, bulk
  // upload & role-based results UI", decided 2026-09-29) ----

  // Coordinator — narrow, single-course scope.
  getResultsList: (courseId) => authedFetch(`/staff/courses/${courseId}/results-list`),
  getResultDetail: (courseId, matric) => authedFetch(`/staff/courses/${courseId}/results-list/${encodeURIComponent(matric)}`),
  saveRawScore: (courseId, matric, caScore, mainScore) =>
    authedJson(`/staff/courses/${courseId}/results-list/${encodeURIComponent(matric)}/raw-score`, "PUT", { caScore, mainScore }),
  async downloadResultsTemplate(courseId, filename) {
    const res = await fetch(`${BASE}/staff/courses/${courseId}/results-list/template.csv`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error("Download failed.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "results-template.csv";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  bulkUploadResults: (courseId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/courses/${courseId}/results-list/bulk-upload`, { method: "POST", body: form });
  },

  // HOD/Dean/Registrar — broad, CGPA-style scope (progressive disclosure:
  // compact list + a detail modal showing every course institution-wide
  // for that one student, grouped by semester/year).
  hodResultsStudents: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/results-students`),
  hodResultsStudentDetail: (departmentId, matric) =>
    authedFetch(`/staff/hod/departments/${departmentId}/results-students/${encodeURIComponent(matric)}`),
  hodBulkUploadResults: (departmentId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/hod/departments/${departmentId}/results-bulk-upload`, { method: "POST", body: form });
  },
  deanResultsStudents: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/results-students`),
  deanResultsStudentDetail: (facultyId, matric) =>
    authedFetch(`/staff/dean/faculties/${facultyId}/results-students/${encodeURIComponent(matric)}`),
  registrarResultsStudents: (name) =>
    authedFetch(`/registrar/results-students${name ? `?name=${encodeURIComponent(name)}` : ""}`),
  registrarResultsStudentDetail: (matric) => authedFetch(`/registrar/results-students/${encodeURIComponent(matric)}`),

  // Dean's "Declare" batch action (see DECISIONS.md "Dean declares +
  // stamps seal — Option 2"): a separate step from per-course approve,
  // batching a Department+Session group of already-approved courses in
  // one action. Changed 2026-09-29 to pool every level together
  // ("progressive" year-by-year declaration) instead of one level at a
  // time.
  deanDeclareQueue: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/declare-queue`),
  deanDeclare: (departmentId, academicSessionId) =>
    authedJson("/staff/dean/declare", "POST", { departmentId, academicSessionId }),

  // Departmental Seal (HOD) / Faculty Seal (Dean) — see schema.sql
  // "Departmental Seal (HOD) / Faculty Seal (Dean)". Same shape as
  // getInstitutionAssets/uploadInstitutionAsset above, one tier down and
  // scoped to a single department/faculty instead of "slot".
  getDepartmentSeal: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/seal`),
  uploadDepartmentSeal: (departmentId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/hod/departments/${departmentId}/seal`, { method: "POST", body: form });
  },
  removeDepartmentSeal: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/seal`, { method: "DELETE" }),

  getFacultySeal: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/seal`),
  uploadFacultySeal: (facultyId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/dean/faculties/${facultyId}/seal`, { method: "POST", body: form });
  },
  removeFacultySeal: (facultyId) => authedFetch(`/staff/dean/faculties/${facultyId}/seal`, { method: "DELETE" }),

  // Result Sheet PDF (see lib/resultSheet.js) — the visible stamp. One
  // method per role since each hits its own scoped route.
  hodDownloadResultSheet: (courseId) => openResultSheet(`/staff/hod/courses/${courseId}/result-sheet.pdf`),
  deanDownloadResultSheet: (courseId) => openResultSheet(`/staff/dean/courses/${courseId}/result-sheet.pdf`),
  registrarDownloadResultSheet: (courseId) => openResultSheet(`/registrar/courses/${courseId}/result-sheet.pdf`),

  // Bulk Result Sheet download (2026-09-29) — one combined PDF for a
  // whole Department/Faculty/Institution, narrowable by session and/or
  // level; `filters` values are omitted from the query string when
  // falsy, which widens the bundle (see each server route's comment).
  hodDownloadBulkResultSheets: (departmentId, filters = {}) =>
    openResultSheet(`/staff/hod/departments/${departmentId}/result-sheets/bulk.pdf?${new URLSearchParams(
      Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
    )}`),
  deanDownloadBulkResultSheets: (facultyId, filters = {}) =>
    openResultSheet(`/staff/dean/faculties/${facultyId}/result-sheets/bulk.pdf?${new URLSearchParams(
      Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
    )}`),
  registrarDownloadBulkResultSheets: (filters = {}) =>
    openResultSheet(`/registrar/result-sheets/bulk.pdf?${new URLSearchParams(
      Object.fromEntries(Object.entries(filters).filter(([, v]) => v))
    )}`),

  // ---- Combined course grades (CA + main pooling) ----
  getCourseGrades: (courseId) => authedFetch(`/staff/courses/${courseId}/grades`),
  async downloadCourseGradesCsv(courseId, filename) {
    const res = await fetch(`${BASE}/staff/courses/${courseId}/grades/export.csv`, {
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

  listModules: (courseId) => authedFetch(`/staff/courses/${courseId}/modules`),
  createModule: (courseId, title) => authedJson(`/staff/courses/${courseId}/modules`, "POST", { title }),
  updateModule: (courseId, moduleId, title) => authedJson(`/staff/courses/${courseId}/modules/${moduleId}`, "PATCH", { title }),
  deleteModule: (courseId, moduleId) => authedFetch(`/staff/courses/${courseId}/modules/${moduleId}`, { method: "DELETE" }),
  listInvigilators: (courseId) => authedFetch(`/staff/courses/${courseId}/invigilators`),
  // role: 'invigilator' (default, monitor + chat only) or 'co_lecturer'
  // (full create/manage rights over their own content — see
  // DECISIONS.md "Co-teaching").
  addInvigilator: (courseId, email, role) => authedJson(`/staff/courses/${courseId}/invigilators`, "POST", { email, role }),
  updateInvigilatorRole: (courseId, staffId, role) =>
    authedJson(`/staff/courses/${courseId}/invigilators/${staffId}`, "PATCH", { role }),
  removeInvigilator: (courseId, staffId) =>
    authedFetch(`/staff/courses/${courseId}/invigilators/${staffId}`, { method: "DELETE" }),

  // ---- Per-exam co-invigilator chat ----
  getChatMessages: (examId) => authedFetch(`/staff/exam/${examId}/chat`),
  postChatMessage: (examId, body) => authedJson(`/staff/exam/${examId}/chat`, "POST", { body }),
  // Course-level chat between co-teaching staff (see DECISIONS.md
  // "Staff chat channels: course chat") — distinct from the per-exam
  // chat above.
  getCourseChat: (courseId) => authedFetch(`/staff/courses/${courseId}/chat`),
  postCourseChat: (courseId, body) => authedJson(`/staff/courses/${courseId}/chat`, "POST", { body }),

  // ---- Per-session student chat ----
  getBreaks: (examId) => authedFetch(`/staff/exam/${examId}/breaks`),
  approveBreak: (breakId) => authedJson(`/staff/breaks/${breakId}/approve`, "POST", {}),
  denyBreak: (breakId) => authedJson(`/staff/breaks/${breakId}/deny`, "POST", {}),
  getSessionChat: (sessionId) => authedFetch(`/staff/session/${sessionId}/chat`),
  postSessionChat: (sessionId, body) => authedJson(`/staff/session/${sessionId}/chat`, "POST", { body }),

  // ---- Question builder ----
  createExam: (fields) => authedJson("/staff/exams", "POST", fields),
  updateExam: (examId, fields) => authedJson(`/staff/exams/${examId}`, "PATCH", fields),
  deleteExam: (examId) => authedFetch(`/staff/exams/${examId}`, { method: "DELETE" }),
  publishExam: (examId) => authedFetch(`/staff/exams/${examId}/publish`, { method: "POST" }),
  unpublishExam: (examId) => authedFetch(`/staff/exams/${examId}/unpublish`, { method: "POST" }),
  getQuestions: (examId) => authedFetch(`/staff/exams/${examId}/questions`),
  addQuestion: (examId, question) => authedJson(`/staff/exams/${examId}/questions`, "POST", question),
  updateQuestion: (examId, questionId, question) =>
    authedJson(`/staff/exams/${examId}/questions/${questionId}`, "PUT", question),
  deleteQuestion: (examId, questionId) =>
    authedFetch(`/staff/exams/${examId}/questions/${questionId}`, { method: "DELETE" }),
  importQuestionsJson: (examId, questions) =>
    authedJson(`/staff/exams/${examId}/questions/import-json`, "POST", { questions }),
  importQuestionsCsv: (examId, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/exams/${examId}/questions/import-csv`, { method: "POST", body: form });
  },
  getBloomDefault: (examId) => authedFetch(`/staff/exams/${examId}/bloom-default`),
  generateQuestions: (examId, { notesText, mcqCount, essayCount, notesFile, bloomMix }) => {
    const form = new FormData();
    form.append("notesText", notesText || "");
    form.append("mcqCount", mcqCount);
    form.append("essayCount", essayCount);
    if (bloomMix) form.append("bloomMix", JSON.stringify(bloomMix));
    if (notesFile) form.append("notesFile", notesFile);
    return authedFetch(`/staff/exams/${examId}/questions/generate`, { method: "POST", body: form });
  },

  // ---- Grading ----
  // scope (optional): { sessionIds } limits it to those students; omitted = every student.
  gradeMcq: (examId, scope) => authedJson(`/staff/exam/${examId}/grade-mcq`, "POST", scope || {}),
  // scope (optional): { sessionIds } and/or { answerIds } limit the AI run; omitted = every ungraded essay.
  gradeEssays: (examId, scope) => authedJson(`/staff/exam/${examId}/grade-essays`, "POST", scope || {}),
  getEssayGrades: (examId) => authedFetch(`/staff/exam/${examId}/grades/essays`),
  getMcqGrades: (examId) => authedFetch(`/staff/exam/${examId}/grades/mcq`),
  acceptAiGrade: (answerId) => authedFetch(`/staff/answer/${answerId}/accept-ai`, { method: "POST" }),
  // expectedMatric (optional): the server refuses the save if this answer belongs to a different student.
  overrideGrade: (answerId, score, note, expectedMatric) => authedJson(`/staff/answer/${answerId}/override`, "POST", { score, note, expectedMatric }),
  getGrades: (examId) => authedFetch(`/staff/exam/${examId}/grades`),
  finalizeGrades: (examId) => authedFetch(`/staff/exam/${examId}/finalize-grades`, { method: "POST" }),
  reopenGrades: (examId, reason) => authedJson(`/staff/exam/${examId}/reopen-grades`, "POST", { reason }),
  correctQuestion: (examId, questionId, body) => authedJson(`/staff/exams/${examId}/questions/${questionId}/correct`, "PUT", body),

  // ---- Platform admin (institution billing — see DECISIONS.md) ----
  listInstitutions: () => authedFetch("/platform-admin/institutions"),
  updateInstitutionBilling: (institutionId, billingStatus, billingNote) =>
    authedJson(`/platform-admin/institutions/${institutionId}/billing`, "PATCH", { billingStatus, billingNote }),
  updateInstitutionRetention: (institutionId, snapshotRetentionDays, flaggedHoldBufferDays) =>
    authedJson(`/platform-admin/institutions/${institutionId}/retention`, "PATCH", {
      snapshotRetentionDays,
      flaggedHoldBufferDays,
    }),
  setInstitutionPdfStudio: (institutionId, enabled) =>
    authedJson(`/platform-admin/institutions/${institutionId}/pdf-studio`, "PATCH", { enabled }),
  createInstitution: (fields) => authedJson("/platform-admin/institutions", "POST", fields),
  listPlatformAdmins: () => authedFetch("/platform-admin/admins"),
  promotePlatformAdmin: (fields) => authedJson("/platform-admin/admins", "POST", fields),
  revokePlatformAdmin: (staffId) => authedFetch(`/platform-admin/admins/${staffId}`, { method: "DELETE" }),

  // Institution Coordinator assignment (see PLATFORM_BLUEPRINT.md §1) —
  // server routes existed since Phase 1 but had no client UI until now
  // (see DECISIONS.md "Institution Coordinator assignment UI").
  listInstitutionCoordinators: (institutionId) =>
    authedFetch(`/platform-admin/institution-coordinators${institutionId ? `?institutionId=${institutionId}` : ""}`),
  assignInstitutionCoordinator: (fields) => authedJson("/platform-admin/institution-coordinators", "POST", fields),
  revokeInstitutionCoordinator: (staffId) =>
    authedFetch(`/platform-admin/institution-coordinators/${staffId}`, { method: "DELETE" }),

  // ---- Classroom: lectures (live or pre-recorded) ----
  getReminderPrefs: (courseId) => authedFetch(`/staff/courses/${courseId}/reminder-prefs`),
  setReminderPrefs: (courseId, body) => authedJson(`/staff/courses/${courseId}/reminder-prefs`, "PUT", body),
  // ---- Assignments (course level) ----
  listAssignments: (courseId) => authedFetch(`/staff/courses/${courseId}/assignments`),
  createAssignment: (courseId, fields, file) => {
    const f = new FormData();
    Object.entries(fields).forEach(([k, v]) => v !== undefined && v !== null && f.append(k, v));
    if (file) f.append("file", file);
    return authedFetch(`/staff/courses/${courseId}/assignments`, { method: "POST", body: f });
  },
  updateAssignment: (id, fields) => authedJson(`/staff/assignments/${id}`, "PATCH", fields),
  deleteAssignment: (id) => authedFetch(`/staff/assignments/${id}`, { method: "DELETE" }),
  getAssignmentSubmissions: (id) => authedFetch(`/staff/assignments/${id}/submissions`),
  aiSuggestSubmission: (id) => authedJson(`/staff/submissions/${id}/ai-suggest`, "POST", {}),
  gradeSubmission: (id, score, feedback) => authedJson(`/staff/submissions/${id}`, "PATCH", { score, feedback }),
  getReminders: (courseId) => authedFetch(`/staff/courses/${courseId}/reminders`),
  emailExamRoster: (examId, timeZone) => authedJson(`/staff/exams/${examId}/email-roster`, "POST", { timeZone }),
  addReminder: (courseId, body) => authedJson(`/staff/courses/${courseId}/reminders`, "POST", body),
  deleteReminder: (courseId, id) => authedJson(`/staff/courses/${courseId}/reminders/${id}`, "DELETE", {}),
  getCourseAttendance: (courseId) => authedFetch(`/staff/courses/${courseId}/attendance`),
  listLectures: (courseId) => authedFetch(`/staff/courses/${courseId}/lectures`),
  createLecture: (courseId, fields) => authedJson(`/staff/courses/${courseId}/lectures`, "POST", fields),
  getLecture: (lectureId) => authedFetch(`/staff/lectures/${lectureId}`),
  updateLecture: (lectureId, fields) => authedJson(`/staff/lectures/${lectureId}`, "PATCH", fields),
  deleteLecture: (lectureId) => authedFetch(`/staff/lectures/${lectureId}`, { method: "DELETE" }),
  saveLectureNotes: (lectureId, notesText, notesFile) => {
    const form = new FormData();
    form.append("notesText", notesText || "");
    if (notesFile) form.append("notesFile", notesFile);
    return authedFetch(`/staff/lectures/${lectureId}/notes`, { method: "POST", body: form });
  },
  // Notes files kept as uploaded (2026-11-17): PDFs open in a new tab, others download.
  async openNoteFile(lectureId, file) {
    const pdf = /\.pdf$/i.test(file.name);
    const win = pdf ? window.open("", "_blank") : null;
    const res = await fetch(`${BASE}/staff/lectures/${lectureId}/note-files/${file.id}${pdf ? "?open=1" : ""}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) {
      if (win) win.close();
      throw new Error("The file could not be opened. Try again.");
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
  deleteLectureNotes: (lectureId) => authedJson(`/staff/lectures/${lectureId}/notes`, "DELETE"),
  deleteNoteFile: (lectureId, fileId) => authedJson(`/staff/lectures/${lectureId}/note-files/${fileId}`, "DELETE"),
  // makeQuiz: true/false = make (or not) a CA quiz from the notes after the upload; leave out = the lecture's setting.
  uploadLectureVideo: (lectureId, file, makeQuiz) => {
    const form = new FormData();
    if (makeQuiz !== undefined) form.append("makeQuiz", String(!!makeQuiz));
    form.append("video", file);
    return authedFetch(`/staff/lectures/${lectureId}/video`, { method: "POST", body: form });
  },
  // The browser-recorded broadcast of a 'live' lecture (see
  // DECISIONS.md "Live lecture recording + whiteboard") — same shape as
  // uploadLectureVideo above, posted once the lecture has ended.
  uploadLiveRecording: (lectureId, blob) => {
    const form = new FormData();
    form.append("video", blob, "recording.webm");
    return authedFetch(`/staff/lectures/${lectureId}/live-recording`, { method: "POST", body: form });
  },
  uploadBoardSnapshot: (lectureId, blob, capturedAtSeconds) => {
    const form = new FormData();
    form.append("image", blob, "board.png");
    form.append("capturedAtSeconds", String(Math.round(capturedAtSeconds || 0)));
    return authedFetch(`/staff/lectures/${lectureId}/board-snapshot`, { method: "POST", body: form });
  },
  // Deletes whichever video is on a lecture — a manually-uploaded
  // 'recorded' video or a 'live' lecture's own browser-recorded
  // broadcast, both live in the same column server-side (see
  // DECISIONS.md "Live lecture recording + whiteboard: recording made
  // optional, delete + download for snapshots").
  deleteLectureVideo: (lectureId) => authedFetch(`/staff/lectures/${lectureId}/video`, { method: "DELETE" }),
  deleteBoardSnapshot: (lectureId, snapshotId) =>
    authedFetch(`/staff/lectures/${lectureId}/board-snapshot/${snapshotId}`, { method: "DELETE" }),
  // Both force an actual download (Content-Disposition from the server)
  // rather than just opening the signed URL in a new tab — same
  // blob + throwaway-object-URL trick as downloadGradesCsv below, since
  // a plain <a href> can't carry the Bearer token either.
  async downloadBoardSnapshot(lectureId, snapshotId, filename) {
    const res = await fetch(`${BASE}/staff/lectures/${lectureId}/board-snapshot/${snapshotId}/download`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error("Download failed.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "whiteboard-snapshot.png";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  async downloadBoardSnapshotsZip(lectureId, filename) {
    const res = await fetch(`${BASE}/staff/lectures/${lectureId}/board-snapshots.zip`, {
      headers: { Authorization: `Bearer ${getToken()}` },
    });
    if (!res.ok) throw new Error("Download failed.");
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename || "whiteboard-snapshots.zip";
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
  startLecture: (lectureId) => authedFetch(`/staff/lectures/${lectureId}/start`, { method: "POST" }),
  // makeQuiz: the lecturer's answer to "Make a CA quiz from this lecture?" when ending it.
  // The lecturer's live page says "still here" every minute; 15 minutes without staff ends the lecture.
  lectureHeartbeat: (lectureId) => authedFetch(`/staff/lectures/${lectureId}/heartbeat`, { method: "POST" }),
  endLecture: (lectureId, makeQuiz) => authedJson(`/staff/lectures/${lectureId}/end`, "POST", makeQuiz === undefined ? {} : { makeQuiz: !!makeQuiz }),
  generateLectureCa: (lectureId) => authedFetch(`/staff/lectures/${lectureId}/generate-ca`, { method: "POST" }),
  getLectureChat: (lectureId) => authedFetch(`/staff/lectures/${lectureId}/chat`),
  // Co-teaching's one-live-lecture-per-course lock (see DECISIONS.md) —
  // polled while a co-lecturer is blocked from going live because
  // someone else on the course already is, so the "go live" button can
  // re-enable itself the moment the course frees up.
  getLiveLecture: (courseId) => authedFetch(`/staff/courses/${courseId}/live-lecture`),

  deleteScripts: (examId, confirm) => authedJson(`/staff/exam/${examId}/scripts/delete`, "POST", { confirm }),
  async downloadScripts(examId, filename) {
    let res;
    try {
      res = await fetch(`${BASE}/staff/exam/${examId}/scripts.zip`, { headers: { Authorization: `Bearer ${getToken()}` } });
    } catch {
      throw new Error("Couldn't reach the server. It may have run out of time or memory while building the zip. Try again, or download students one at a time with the PDF button in the table.");
    }
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (server said ${res.status}).`);
    const failed = Number(res.headers.get("X-Scripts-Failed") || 0);
    saveBlob(await res.blob(), filename || "scripts.zip");
    return { failed };
  },
  async downloadScript(examId, sessionId, filename) {
    const res = await fetch(`${BASE}/staff/exam/${examId}/scripts/${sessionId}/script.pdf`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Download failed.");
    saveBlob(await res.blob(), filename || "script.pdf");
  },

  // A plain <a href> can't carry the Bearer token, so the CSV is fetched
  // as a blob and "downloaded" via a throwaway object URL instead.
  async downloadGradesCsv(examId, filename) {
    const res = await fetch(`${BASE}/staff/exam/${examId}/grades/export.csv`, {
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

  // ---- Admission pipeline (see PLATFORM_BLUEPRINT.md §3, Phase 5) ----

  // Registrar
  uploadAdmissionBatch: (departmentId, academicSessionId, file) => {
    const form = new FormData();
    form.append("departmentId", departmentId);
    form.append("academicSessionId", academicSessionId);
    form.append("file", file);
    return authedFetch(`/registrar/admission/batches`, { method: "POST", body: form });
  },
  listAdmissionBatches: (departmentId) =>
    authedFetch(`/registrar/admission/batches${departmentId ? `?departmentId=${departmentId}` : ""}`),
  getAdmissionBatch: (batchId) => authedFetch(`/registrar/admission/batches/${batchId}`),
  approveAdmissionBatch: (batchId) => authedFetch(`/registrar/admission/batches/${batchId}/approve`, { method: "PATCH" }),
  rejectAdmissionBatch: (batchId, reason) => authedJson(`/registrar/admission/batches/${batchId}/reject`, "PATCH", { reason }),
  listAdmissionCandidatesForRegistrar: (departmentId, status) => {
    const params = new URLSearchParams();
    if (departmentId) params.set("departmentId", departmentId);
    if (status) params.set("status", status);
    const qs = params.toString();
    return authedFetch(`/registrar/admission/candidates${qs ? `?${qs}` : ""}`);
  },
  // "Complete admission": issues the matric number (or sends to the HOD when the institution asked for HOD approval).
  forwardAdmissionCandidate: (candidateId) => authedFetch(`/registrar/admission/candidates/${candidateId}/forward`, { method: "PATCH" }),
  withdrawAdmissionCandidate: (candidateId, reason) => authedJson(`/registrar/admission/candidates/${candidateId}/withdraw`, "PATCH", { reason }),

  // Accounts
  listAdmissionCandidatesForAccounts: (departmentId) =>
    authedFetch(`/accounts/admission/candidates${departmentId ? `?departmentId=${departmentId}` : ""}`),
  confirmAdmissionPayment: (candidateId, paid, reference) =>
    authedJson(`/accounts/admission/candidates/${candidateId}/payment`, "PATCH", { paid, reference }),
  confirmAdmissionSchoolFees: (candidateId, paid, reference, amount) =>
    authedJson(`/accounts/admission/candidates/${candidateId}/school-fees`, "PATCH", { paid, reference, amount }),
  // A receipt that can't be matched: the candidate sees the reason and uploads a new one. kind: acceptance | school
  rejectAdmissionReceipt: (candidateId, kind, reason) =>
    authedJson(`/accounts/admission/candidates/${candidateId}/receipt/${kind}/reject`, "PATCH", { reason }),

  // Transcript (see DECISIONS.md "Transcript: eligibility-gated request
  // + sign-off") — Accounts confirms payment, Registrar/VC signs or
  // rejects. Same shape as the admission payment/forward routes above.
  listTranscriptRequestsForAccounts: () => authedFetch("/accounts/transcript-requests"),
  confirmTranscriptPayment: (requestId, paymentReference) =>
    authedJson(`/accounts/transcript-requests/${requestId}/confirm-payment`, "PATCH", { paymentReference }),
  listTranscriptRequestsForRegistrar: () => authedFetch("/registrar/transcript-requests"),
  signTranscript: (requestId) => authedJson(`/registrar/transcript-requests/${requestId}/sign`, "PATCH", {}),
  rejectTranscript: (requestId, reason) => authedJson(`/registrar/transcript-requests/${requestId}/reject`, "PATCH", { reason }),

  // Transcript reference verification (2026-09-29) — confirms a printed
  // "TR-XXXXXXXX" code was genuinely issued and shows who/when, plus
  // opens the actual PDF (regenerated fresh, same as the student's own
  // download — see routes/transcript.js's view.pdf route comment).
  verifyTranscriptReference: (ref) => authedFetch(`/registrar/transcript-requests/verify/${encodeURIComponent(ref)}`),
  viewTranscript: (requestId) => openResultSheet(`/registrar/transcript-requests/${requestId}/view.pdf`),

  // Official transcript (see varsitor-pending-corrections.md Section B)
  // — institution-to-institution copy, same Accounts-confirms/
  // Registrar-or-Exams&Records-sends shape as Transcript above, but its
  // own table/routes since a student can have several of these open at
  // once (one per destination organization).
  listOfficialTranscriptRequestsForAccounts: () => authedFetch("/accounts/official-transcript-requests"),
  confirmOfficialTranscriptPayment: (requestId, paymentReference) =>
    authedJson(`/accounts/official-transcript-requests/${requestId}/confirm-payment`, "PATCH", { paymentReference }),
  listOfficialTranscriptRequestsForReview: () => authedFetch("/registrar/official-transcript-requests"),
  sendOfficialTranscript: (requestId) => authedJson(`/registrar/official-transcript-requests/${requestId}/send`, "PATCH", {}),
  rejectOfficialTranscript: (requestId, reason) =>
    authedJson(`/registrar/official-transcript-requests/${requestId}/reject`, "PATCH", { reason }),

  // Verification of Academic Records (see varsitor-pending-corrections.md
  // Section H) — an external body's authenticity check, same
  // Accounts-confirms/Registrar-sends shape, Registrar/VC only (no
  // Exams & Records reviewer here, unlike Official transcript).
  listAcademicVerificationRequestsForAccounts: () => authedFetch("/accounts/academic-verification-requests"),
  confirmAcademicVerificationPayment: (requestId, paymentReference) =>
    authedJson(`/accounts/academic-verification-requests/${requestId}/confirm-payment`, "PATCH", { paymentReference }),
  listAcademicVerificationRequestsForReview: () => authedFetch("/registrar/academic-verification-requests"),
  sendAcademicVerification: (requestId) => authedJson(`/registrar/academic-verification-requests/${requestId}/send`, "PATCH", {}),
  rejectAcademicVerification: (requestId, reason) =>
    authedJson(`/registrar/academic-verification-requests/${requestId}/reject`, "PATCH", { reason }),

  // Semester registration (see DECISIONS.md "Semester registration:
  // separate from course registration, gated by payment or exemption")
  // — Accounts payment-confirmation queue, same shape as admission's/
  // transcript's. Institution Admin's exemption toggle lives further
  // down alongside the other institution-admin routes.
  listSemesterRegistrationsForAccounts: () => authedFetch("/accounts/semester-registrations"),
  confirmSemesterRegistrationPayment: (id, paymentReference, amountPaid) =>
    authedJson(`/accounts/semester-registrations/${id}/confirm-payment`, "PATCH", { paymentReference, amountPaid }),

  // HOD (admission-approval desk — lives on the department overview page)
  getAdmissionQueue: (departmentId) => authedFetch(`/staff/hod/departments/${departmentId}/admission-queue`),
  approveAdmissionCandidate: (candidateId) => authedFetch(`/staff/hod/admission-queue/${candidateId}/approve`, { method: "PATCH" }),

  // Institution coordinator — matric-number pattern
  getMatricPattern: () => authedFetch(`/institution-admin/matric-pattern`),
  learnMatricPattern: (sample, departmentShortCode) =>
    authedJson(`/institution-admin/matric-pattern/learn`, "POST", { sample, departmentShortCode }),

  // Institution coordinator — branding (letterhead + VC/Registrar/
  // Accounts signature images, see DECISIONS.md "Phase 5b"). slot is
  // one of "letterhead" | "vc" | "registrar" | "accounts".
  getInstitutionAssets: () => authedFetch(`/institution-admin/assets`),
  uploadInstitutionAsset: (slot, file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/institution-admin/assets/${slot}`, { method: "POST", body: form });
  },
  removeInstitutionAsset: (slot) => authedFetch(`/institution-admin/assets/${slot}`, { method: "DELETE" }),

  // University logo — read side, any staff role, any page (see
  // routes/staff.js's /staff/institution-logo, added alongside the
  // ASSET_SLOTS.logo upload side above). Returns { url: null } when no
  // logo has been uploaded yet.
  getInstitutionLogo: () => authedFetch(`/staff/institution-logo`),

  // Payments tracker (2026-09-29) — every fee payment across school fees,
  // admission, transcripts and verification, newest activity first. Visible
  // to Accounts, Institution Coordinator and Registrar/VC (see
  // routes/payments.js). filters: { type, group, status, search, limit, offset }
  getPaymentsSummary: () => authedFetch(`/staff/payments/summary`),
  listPayments: (filters = {}) => {
    const params = new URLSearchParams();
    for (const [k, v] of Object.entries(filters)) if (v !== undefined && v !== null && v !== "") params.set(k, v);
    return authedFetch(`/staff/payments${params.toString() ? `?${params}` : ""}`);
  },

  // School fees account book (2026-09-29) — see routes/accountBook.js.
  // filters: { sessionId, departmentId, level, programmeId, search, missingAmount }
  getAccountBookOverview: (filters = {}) => authedFetch(`/staff/account-book/overview?${toQuery(filters)}`),
  getAccountBookBreakdown: (filters = {}) => authedFetch(`/staff/account-book/breakdown?${toQuery(filters)}`),
  getAccountBookEntries: (filters = {}) => authedFetch(`/staff/account-book/entries?${toQuery(filters)}`),
  setAccountBookAmount: (kind, id, amount) =>
    authedJson(`/staff/account-book/entries/${kind}/${id}/amount`, "PATCH", { amount }),

  // Admission applications — University admin setup (2026-09-29, see
  // routes/admissionSetup.js).
  // Owned by the Admissions HOD (see routes/admissionSetup.js).
  getAdmissionsMe: () => authedFetch(`/staff/admissions/me`),
  getAdmissionSetup: () => authedFetch(`/staff/admissions/setup`),
  saveAdmissionSetup: (fields) => authedJson(`/staff/admissions/setup`, "PATCH", fields),
  emailAdmissionLink: (emails, note) => authedJson(`/staff/admissions/setup/share-email`, "POST", { emails, note }),
  // "Ready to admit?" checklist: everything admission needs, who sets each one, and a summary of the three fees.
  getAdmissionReadiness: () => authedFetch(`/staff/admissions/setup/readiness`),
  saveProgrammeAdmission: (programmeId, fields) => authedJson(`/staff/admissions/programmes/${programmeId}`, "PUT", fields),
  // Programme creation sits with the Admissions HOD (2026-10-04).
  createAdmissionProgramme: (fields) => authedJson(`/staff/admissions/programmes`, "POST", fields),
  // Programme adverts on the application portal (Admissions HOD, 2026-10-04).
  listAdverts: () => authedFetch(`/staff/admissions/adverts`),
  createAdvert: (fields) => authedJson(`/staff/admissions/adverts`, "POST", fields),
  updateAdvert: (id, fields) => authedJson(`/staff/admissions/adverts/${id}`, "PUT", fields),
  moveAdvert: (id, direction) => authedJson(`/staff/admissions/adverts/${id}/move`, "POST", { direction }),
  deleteAdvert: (id) => authedFetch(`/staff/admissions/adverts/${id}`, { method: "DELETE" }),
  uploadAdvertImage: (id, file) => {
    const form = new FormData();
    form.append("image", file);
    return authedFetch(`/staff/admissions/adverts/${id}/image`, { method: "POST", body: form });
  },
  removeAdvertImage: (id) => authedFetch(`/staff/admissions/adverts/${id}/image`, { method: "DELETE" }),
  deleteAdmissionProgramme: (programmeId) => authedFetch(`/staff/admissions/programmes/${programmeId}`, { method: "DELETE" }),
  getEntranceTest: () => authedFetch(`/staff/admissions/entrance`),
  saveEntranceTest: (fields) => authedJson(`/staff/admissions/entrance`, "PATCH", fields),
  syncEntranceRoster: (courseId, programmeId) => authedJson(`/staff/admissions/courses/${courseId}/roster-sync`, "POST", { programmeId }),
  // Applications for Admission — Registrar/VC + Admissions HOD (routes/admissionReview.js).
  listAdmissionApplications: (filters = {}) => authedFetch(`/staff/admission-applications?${toQuery(filters)}`),
  getAdmissionApplication: (id) => authedFetch(`/staff/admission-applications/${id}`),
  setEntranceScore: (id, score) => authedJson(`/staff/admission-applications/${id}/entrance-score`, "PATCH", { score }),
  uploadEntranceScores: (file) => {
    const form = new FormData();
    form.append("file", file);
    return authedFetch(`/staff/admission-applications/entrance-scores`, { method: "POST", body: form });
  },
  // Accounts — application fees.
  listApplicationFees: () => authedFetch(`/accounts/application-fees`),
  confirmApplicationFee: (id, paymentReference) => authedJson(`/accounts/application-fees/${id}/confirm`, "PATCH", { paymentReference }),
  rejectApplicationFee: (id, reason) => authedJson(`/accounts/application-fees/${id}/reject`, "PATCH", { reason }),
  // Offer admission + Email applicants (Registrar/VC or Admissions HOD).
  offerApplications: (applicationIds, sessionId) => authedJson(`/staff/admission-applications/offer`, "POST", { applicationIds, sessionId }),
  notOfferApplications: (applicationIds) => authedJson(`/staff/admission-applications/not-offered`, "POST", { applicationIds }),
  reopenApplications: (applicationIds) => authedJson(`/staff/admission-applications/reopen`, "POST", { applicationIds }),
  sendApplicantMessage: (payload) => authedJson(`/staff/admission-applications/messages`, "POST", payload),
  listApplicantMessages: () => authedFetch(`/staff/admission-applications/messages`),
  // Entrance test per programme + admission staff (Admissions HOD).
  setProgrammeTestPaper: (programmeId, examId) => authedJson(`/staff/admissions/programmes/${programmeId}/test-paper`, "PATCH", { examId }),
  syncProgrammeRoster: (programmeId) => authedJson(`/staff/admissions/programmes/${programmeId}/roster-sync`, "POST", {}),
  listAdmissionStaff: () => authedFetch(`/staff/admissions/staff`),
  addAdmissionStaff: (payload) => authedJson(`/staff/admissions/staff`, "POST", payload),
  removeAdmissionStaff: (staffId, courseId) => authedFetch(`/staff/admissions/staff/${staffId}${courseId ? `?courseId=${encodeURIComponent(courseId)}` : ""}`, { method: "DELETE" }),

  // Department shared documents (2026-09-29) — a department's own
  // general paperwork, login-gated to that department's staff; any
  // department staff can list/upload, only the HOD can delete (see
  // routes/departmentDocuments.js). `department: null` in the GET
  // response means the caller isn't assigned to a department yet.
  getDepartmentDocuments: (folderId) =>
    authedFetch(`/staff/department-documents${folderId ? `?folder=${encodeURIComponent(folderId)}` : ""}`),
  uploadDepartmentDocument: (file, folderId) => {
    const form = new FormData();
    if (folderId) form.append("folderId", folderId); // must come BEFORE the file
    form.append("file", file);
    return authedFetch(`/staff/department-documents`, { method: "POST", body: form });
  },
  moveDepartmentDocument: (id, folderId) =>
    authedJson(`/staff/department-documents/${id}/move`, "PATCH", { folderId: folderId || null }),
  createDepartmentFolder: (name, parentId) =>
    authedJson(`/staff/department-documents/folders`, "POST", { name, parentId: parentId || null }),
  deleteDepartmentFolder: (id) =>
    authedFetch(`/staff/department-documents/folders/${id}`, { method: "DELETE" }),
  deleteDepartmentDocument: (id) => authedFetch(`/staff/department-documents/${id}`, { method: "DELETE" }),
  // Restricted folders + activity (2026-11-15). Files open through /open so every
  // view and download is checked and recorded; the link it returns lasts a minute.
  openDepartmentDocument: (id, mode = "view") =>
    authedFetch(`/staff/department-documents/${id}/open?mode=${mode === "download" ? "download" : "view"}`),
  shareDepartmentDocument: (id) => authedJson(`/staff/department-documents/${id}/share`, "POST", {}),
  setDepartmentFolderRestricted: (id, restricted) =>
    authedJson(`/staff/department-documents/folders/${id}/restrict`, "PATCH", { restricted: !!restricted }),
  getDepartmentFolderAccess: (id) => authedFetch(`/staff/department-documents/folders/${id}/access`),
  setDepartmentFolderAccess: (id, staffIds) =>
    authedJson(`/staff/department-documents/folders/${id}/access`, "PUT", { staffIds }),
  setDepartmentExamOfficer: (staffId) =>
    authedJson(`/staff/department-documents/exam-officer`, "PUT", { staffId: staffId || null }),
  getDepartmentDocumentActivity: ({ folder, staff, action } = {}) => {
    const q = new URLSearchParams();
    if (folder) q.set("folder", folder);
    if (staff) q.set("staff", staff);
    if (action) q.set("action", action);
    const qs = q.toString();
    return authedFetch(`/staff/department-documents/activity${qs ? `?${qs}` : ""}`);
  },

  // Institution-level staff direct messages (see DECISIONS.md "Staff
  // chat channels: institution role DMs") — Registrar/VC <-> Dean/HOD/
  // Accounts, Dean <-> HOD-in-faculty, Accounts <-> Accounts, one-on-one.
  staffDmContacts: () => authedFetch("/staff/staff-dm/contacts"),
  searchStaffDm: (q) => authedFetch(`/staff/staff-dm/search?q=${encodeURIComponent(q || "")}`),
  getStaffDmMessages: (otherId) => authedFetch(`/staff/staff-dm/${otherId}/messages`),
  postStaffDmMessage: (otherId, body) => authedJson(`/staff/staff-dm/${otherId}/messages`, "POST", { body }),

  // Platform admin <-> institution admin messages, and platform announcements.
  platformMsgSummary: () => authedFetch("/staff/platform-messages/summary"),
  platformMsgThread: () => authedFetch("/staff/platform-messages/thread"),
  platformMsgSend: (body) => authedJson("/staff/platform-messages/thread", "POST", { body }),
  platformAdminThreads: () => authedFetch("/platform-admin/messages/threads"),
  platformAdminThread: (adminId) => authedFetch(`/platform-admin/messages/${adminId}`),
  platformAdminSend: (adminId, body) => authedJson(`/platform-admin/messages/${adminId}`, "POST", { body }),
  platformAnnouncements: () => authedFetch("/platform-admin/announcements"),
  platformAnnounce: (fields) => authedJson("/platform-admin/announcements", "POST", fields),
  platformAnnouncementDelete: (id) => authedFetch(`/platform-admin/announcements/${id}`, { method: "DELETE" }),

  // Staff activity (HOD: own department; Dean: any department in the faculty). params: from, to (YYYY-MM-DD),
  // staffId, type (lecture | exam | grading | results | announcement).
  staffActivityDepartments: () => authedFetch(`/staff/activity/departments`),
  staffActivity: (departmentId, params = {}) => {
    const qs = new URLSearchParams({ ...Object.fromEntries(Object.entries(params).filter(([, v]) => v)), tzOffset: String(new Date().getTimezoneOffset()) });
    return authedFetch(`/staff/activity/departments/${departmentId}?${qs}`);
  },

  // Public — candidate's own accept-offer flow, no login
  getAdmissionOffer: (token) => publicFetch(`/admission/offer/${token}`),
  acceptAdmissionOffer: (token, file) => {
    const form = new FormData();
    form.append("file", file);
    return publicFetch(`/admission/offer/${token}/accept`, { method: "POST", body: form });
  },
  // kind: "acceptance" (acceptance fee) or "school" (school fees)
  uploadOfferReceipt: (token, kind, file, reference) => {
    const form = new FormData();
    form.append("file", file);
    form.append("reference", reference || "");
    return publicFetch(`/admission/offer/${token}/receipt/${kind}`, { method: "POST", body: form });
  },
};
