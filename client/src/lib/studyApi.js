// Ossevia Study sign-in and calls (2026-11-01). Its own token key, so Study and Varsitor never mix.
const BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "medvr_study_token";
const USER_KEY = "medvr_study_user";

export const getStudyToken = () => {
  try { return localStorage.getItem(TOKEN_KEY); } catch { return null; }
};
export function getStudyUser() {
  try {
    const raw = localStorage.getItem(USER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}
export function setStudySession(token, user) {
  try {
    localStorage.setItem(TOKEN_KEY, token);
    localStorage.setItem(USER_KEY, JSON.stringify(user));
  } catch { /* storage blocked: the page still works until it is closed */ }
}
export function clearStudySession() {
  try {
    localStorage.removeItem(TOKEN_KEY);
    localStorage.removeItem(USER_KEY);
  } catch { /* ignore */ }
}

async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { needsCode: !!data.needsCode });
  return data;
}

async function pub(path) {
  const res = await fetch(`${BASE}${path}`);
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

async function authed(path, method, body) {
  const res = await fetch(`${BASE}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${getStudyToken()}` }, body: body ? JSON.stringify(body) : undefined });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const studyApi = {
  me: () => authed("/study/me", "GET"), // -> { user }
  startLive: (title) => authed("/study/live", "POST", { title }), // -> { code, title, live }
  liveInfo: (code) => pub(`/study/live/${encodeURIComponent(code)}`), // -> { code, title, live }
  liveHost: (code) => authed(`/study/live/${encodeURIComponent(code)}/host`, "POST"), // -> { url, token }
  liveJoin: (code, name) => post(`/study/live/${encodeURIComponent(code)}/join`, { name }), // -> { url, token }
  liveShareNote: async (code, noteId, { name, kind, body }) => {
    const res = await fetch(`${BASE}/study/live/${encodeURIComponent(code)}/note/${encodeURIComponent(noteId)}?kind=${kind}&name=${encodeURIComponent(name || "Notes")}`, { method: "PUT", headers: { Authorization: `Bearer ${getStudyToken()}` }, body });
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Could not share the note (${res.status})`);
    return data;
  },
  liveNote: (code, noteId) => pub(`/study/live/${encodeURIComponent(code)}/note/${encodeURIComponent(noteId)}`), // -> { id, name, kind, html? }
  liveUsage: () => authed("/study/live-usage"), // -> { paid, hoursCap, hoursUsed, hoursLeft }
  liveEnd: (code) => authed(`/study/live/${encodeURIComponent(code)}/end`, "POST"),
  make3d: (text, concepts) => authed("/study/make-3d-ready", "POST", { text, concepts }), // -> { views, left }
  saveProfile: (fullName, institution) => authed("/study/profile", "PATCH", { fullName, institution }), // -> { user }
  signup: (b) => post("/study/signup", b), // -> { needsCode: true, email }
  verify: (email, code) => post("/study/verify", { email, code }), // -> { token, user }
  resend: (email) => post("/study/resend", { email }),
  login: (email, password) => post("/study/login", { email, password }), // may fail with needsCode
  forgot: (email) => post("/study/forgot", { email }),
  reset: (email, code, password) => post("/study/reset", { email, code, password }), // -> { token, user }
  // Ossevia validation study (stage 93)
  researchInfo: () => pub("/research/info"), // -> { infoSheet, consent, groups }
  researchScreen: (answers) => post("/research/screen", answers), // -> { eligible, reasons, group }
  researchMe: () => authed("/study/research/me", "GET"), // -> { role, application }
  researchApply: (body) => authed("/study/research/apply", "POST", body), // -> { ok, researchCode }
  researchWithdraw: () => authed("/study/research/withdraw", "POST"),
  // Stage 94: questionnaires that save as people go
  researchForms: () => authed("/study/research/forms", "GET"), // -> { researchCode, phase, forms: [...] }
  researchSaveForm: (key, body) => authed(`/study/research/forms/${encodeURIComponent(key)}`, "PUT", body), // body: { answers, submit, entry? }
  // Stage 96: research team forms
  teamMe: () => authed("/study/research/team/me", "GET"),
  teamSetup: () => authed("/study/research/team/setup", "GET"),
  teamParticipant: (id) => authed(`/study/research/team/participant/${encodeURIComponent(id)}`, "GET"),
  teamSaveTask: (id, n, body) => authed(`/study/research/team/task/${encodeURIComponent(id)}/${n}`, "PUT", body),
  teamSaveObservation: (id, body) => authed(`/study/research/team/observation/${encodeURIComponent(id)}`, "PUT", body),
  teamSaveTech: (key, body) => authed(`/study/research/team/tech/${encodeURIComponent(key)}`, "PUT", body),
  teamDeleteTech: (key) => authed(`/study/research/team/tech/${encodeURIComponent(key)}`, "DELETE"),
  researchStudentInfo: (code) => pub(`/research/student/${encodeURIComponent(code)}`),
  researchStudentSend: (code, answers) => post(`/research/student/${encodeURIComponent(code)}`, answers),
};
