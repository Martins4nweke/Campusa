// Personal subscription calls (stage 2). Uses the staff or the student sign-in, whichever page is open.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";
import { getStudyToken } from "./studyApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(mode, path, method = "GET", body) {
  const token = mode === "study" ? getStudyToken() : mode === "student" ? getStudentToken() : getToken();
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const subscriptionApi = {
  me: (mode) => call(mode, "/subscription/me"),
  checkout: (mode, billing) => call(mode, "/subscription/checkout", "POST", { billing }),
  testPay: (mode, reference) => call(mode, "/subscription/test-pay", "POST", { reference }),
  medvrAccess: (mode) => call(mode, "/subscription/access/medvr"),
  // Is the 3D lab switched on for this person's institution (platform admin switch)? Never starts a trial.
  medvrOpen: (mode) => call(mode, "/subscription/medvr-open"),
  ai: (mode) => call(mode, "/subscription/ai"),
  aiTopUp: (mode) => call(mode, "/subscription/ai/top-up", "POST"),
  verify: (mode, reference) => call(mode, `/subscription/verify/${encodeURIComponent(reference)}`),
};