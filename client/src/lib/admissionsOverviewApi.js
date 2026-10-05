// Admissions & fees overview (2026-10-05): routes/admissionsOverview.js.
import { getToken, clearSession } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

export async function loadAdmissionsOverview(sessionId) {
  const q = sessionId ? `?sessionId=${encodeURIComponent(sessionId)}` : "";
  const res = await fetch(`${BASE}/staff/admissions-overview${q}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (res.status === 401) {
    clearSession();
    window.location.href = "/staff/login";
    throw new Error("Session expired");
  }
  if (!res.ok) {
    let detail;
    try { detail = (await res.json()).error; } catch { /* no JSON body */ }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json();
}
