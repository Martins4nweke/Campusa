// Calls for two-step sign-in (server: routes/twoStep.js).
import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function send(path, method, body, signedIn) {
  const headers = { "Content-Type": "application/json" };
  if (signedIn) headers.Authorization = `Bearer ${getToken()}`;
  const res = await fetch(`${BASE}${path}`, { method, headers, body: method === "GET" ? undefined : JSON.stringify(body || {}) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

export const twoStepApi = {
  // second half of signing in
  loginMfa: (mfaToken, code) => send("/auth/login/mfa", "POST", { mfaToken, code }, false),
  status: () => send("/staff/2fa/status", "GET", null, true),
  setup: () => send("/staff/2fa/setup", "POST", {}, true),
  enable: (code) => send("/staff/2fa/enable", "POST", { code }, true),
  disable: (password, code) => send("/staff/2fa/disable", "POST", { password, code }, true),
  adminReset: (email) => send("/staff/2fa/admin-reset", "POST", { email }, true),
};
