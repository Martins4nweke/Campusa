// MedVR Study sign-in and calls (2026-11-01). Its own token key, so Study and Varsitor never mix.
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

export const studyApi = {
  signup: (b) => post("/study/signup", b), // -> { needsCode: true, email }
  verify: (email, code) => post("/study/verify", { email, code }), // -> { token, user }
  resend: (email) => post("/study/resend", { email }),
  login: (email, password) => post("/study/login", { email, password }), // may fail with needsCode
  forgot: (email) => post("/study/forgot", { email }),
  reset: (email, code, password) => post("/study/reset", { email, code, password }), // -> { token, user }
};
