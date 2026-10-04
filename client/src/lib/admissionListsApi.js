// Admission lists (2026-10-04): routes/admissionLists.js.
import { getToken, clearSession } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, options = {}) {
  const res = await fetch(`${BASE}${path}`, {
    ...options,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}`, ...(options.headers || {}) },
  });
  if (res.status === 401) {
    clearSession();
    window.location.href = "/staff/login";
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

export const admissionListsApi = {
  sessions: () => call("/staff/admission-lists/sessions"),
  rows: ({ sessionId, q }) => {
    const p = new URLSearchParams();
    if (sessionId) p.set("sessionId", sessionId);
    if (q) p.set("q", q);
    return call(`/staff/admission-lists?${p}`);
  },
  message: (payload) => call("/staff/admission-lists/message", { method: "POST", body: JSON.stringify(payload) }),
};
