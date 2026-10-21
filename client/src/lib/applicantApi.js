// Applicant (admission) portal API — separate session from staff and
// students, under its own localStorage keys (2026-09-29).
import { rememberFromResponse, getDeviceId } from "./sessionToken.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const TOKEN_KEY = "varsitor_applicant_token";
const SHORT_KEY = "varsitor_applicant_institution";

export function getApplicantToken() {
  return localStorage.getItem(TOKEN_KEY);
}
export function getApplicantInstitution() {
  return localStorage.getItem(SHORT_KEY);
}
export function setApplicantSession(token, institutionShort) {
  localStorage.setItem(TOKEN_KEY, token);
  if (institutionShort) localStorage.setItem(SHORT_KEY, institutionShort);
}
export function clearApplicantSession() {
  localStorage.removeItem(TOKEN_KEY);
  localStorage.removeItem(SHORT_KEY);
}

async function handle(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {
    body = null;
  }
  if (res.status === 401 && getApplicantToken()) clearApplicantSession();
  if (!res.ok) {
    const err = new Error(body?.error || res.statusText || `Request failed (${res.status})`);
    err.missing = body?.missing || null;
    err.status = res.status;
    throw err;
  }
  return body;
}

function publicJson(path, method = "GET", body) {
  return fetch(`${BASE}${path}`, {
    method,
    headers: body ? { "Content-Type": "application/json" } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  }).then(handle);
}

function authed(path, options = {}) {
  return fetch(`${BASE}${path}`, {
    ...options,
    headers: { ...(options.headers || {}), Authorization: `Bearer ${getApplicantToken()}` },
  }).then(handle);
}

function authedJson(path, method, body) {
  return authed(path, { method, headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
}

export const applicantApi = {
  info: (short) => publicJson(`/apply/${encodeURIComponent(short)}/info`),
  register: (short, email, password) => publicJson(`/apply/${encodeURIComponent(short)}/register`, "POST", { email, password }),
  login: (short, email, password) => publicJson(`/apply/${encodeURIComponent(short)}/login`, "POST", { email, password }),
  forgotPassword: (short, email) => publicJson(`/apply/${encodeURIComponent(short)}/forgot-password`, "POST", { email }),
  resetPassword: (token, password) => publicJson(`/apply/reset-password`, "POST", { token, password }),
  verifyEmail: (token) => publicJson(`/apply/verify-email`, "POST", { token }),

  me: () => authed(`/applicant/me`),
  messages: () => authed(`/applicant/messages`),
  resendVerification: () => authedJson(`/applicant/resend-verification`, "POST"),
  saveApplication: (fields) => authedJson(`/applicant/application`, "PUT", fields),
  uploadDocument: (slot, file) => {
    const form = new FormData();
    form.append("file", file);
    return authed(`/applicant/application/documents/${slot}`, { method: "POST", body: form });
  },
  submit: () => authedJson(`/applicant/application/submit`, "POST"),
  // After submitting: a new fee receipt (e.g. after Accounts rejected one).
  uploadFeeReceipt: (file, paymentReference) => {
    const form = new FormData();
    form.append("file", file);
    form.append("paymentReference", paymentReference || "");
    return authed(`/applicant/application/fee-receipt`, { method: "POST", body: form });
  },
  // After an offer: accept it and pay the two fees, all in the portal.
  admission: () => authed(`/applicant/admission`),
  offerLetter: async () => {
    const res = await fetch(`${BASE}/applicant/admission/offer-letter`, { headers: { Authorization: `Bearer ${getApplicantToken()}` } });
    if (!res.ok) await handle(res);
    return res.blob();
  },
  acceptOffer: (file) => {
    const form = new FormData();
    form.append("file", file);
    return authed(`/applicant/admission/accept`, { method: "POST", body: form });
  },
  // kind: "acceptance" (acceptance fee) or "school" (school fees)
  uploadAdmissionReceipt: (kind, file, reference) => {
    const form = new FormData();
    form.append("file", file);
    form.append("reference", reference || "");
    return authed(`/applicant/admission/receipt/${kind}`, { method: "POST", body: form });
  },
  tests: () => authed(`/applicant/tests`),
  startTest: (examId) => authedJson(`/applicant/tests/${examId}/start`, "POST", { deviceId: getDeviceId() }).then(rememberFromResponse),
};
