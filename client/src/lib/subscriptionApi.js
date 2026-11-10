// Personal subscription calls (stage 2). Uses the staff or the student sign-in, whichever page is open.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";
import { getStudyToken } from "./studyApi.js";
import { getDeviceId } from "./sessionToken.js";
import { markOnline } from "./offlinePass.js";

// "Chrome on Android", "Safari on iPhone"...: how a device is named in the list of the account's devices (stage 81).
export function deviceLabel() {
  const ua = typeof navigator === "undefined" ? "" : navigator.userAgent || "";
  const browser = /Edg\//.test(ua) ? "Edge" : /OPR\/|Opera/.test(ua) ? "Opera" : /SamsungBrowser/.test(ua) ? "Samsung Internet" : /Firefox\//.test(ua) ? "Firefox" : /Chrome\//.test(ua) ? "Chrome" : /Safari\//.test(ua) ? "Safari" : "A browser";
  const os = /Android/.test(ua) ? "Android" : /iPhone/.test(ua) ? "iPhone" : /iPad/.test(ua) ? "iPad" : /CrOS/.test(ua) ? "Chromebook" : /Windows/.test(ua) ? "Windows" : /Mac OS X|Macintosh/.test(ua) ? "Mac" : /Linux/.test(ua) ? "Linux" : "a device";
  return `${browser} on ${os}`;
}

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(mode, path, method = "GET", body) {
  const token = mode === "study" ? getStudyToken() : mode === "student" ? getStudentToken() : getToken();
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    });
  } catch {
    // stage 84: no internet at all (the server did not answer): the offline pass decides what happens next
    throw Object.assign(new Error("You are offline."), { offline: true });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const subscriptionApi = {
  me: (mode) => call(mode, "/subscription/me"),
  checkout: (mode, billing, planKey) => call(mode, "/subscription/checkout", "POST", { billing, planKey }),
  testPay: (mode, reference) => call(mode, "/subscription/test-pay", "POST", { reference }),
  // Stage 81: open = this browser is opening the lab (it is checked against the account's 2 devices and becomes the one in use).
  // Stage 84: an allowed answer renews this device's 7-day offline pass.
  medvrAccess: (mode, open) =>
    call(mode, open ? `/subscription/access/medvr?open=1&device=${encodeURIComponent(getDeviceId())}&label=${encodeURIComponent(deviceLabel())}` : "/subscription/access/medvr").then((r) => {
      if (r && r.allowed !== false && !r.fault) markOnline(mode);
      return r;
    }),
  osseviaHere: (mode, take) => call(mode, "/subscription/ossevia/here", "POST", { device: getDeviceId(), take: !!take }),
  removeDevice: (mode, key) => call(mode, "/subscription/ossevia/devices/remove", "POST", { key }),
  resetDevices: (email) => call("staff", "/subscription/ossevia/devices/reset", "POST", { email }),
  // Is the 3D lab switched on for this person's institution (platform admin switch)? Never starts a trial.
  medvrOpen: (mode) => call(mode, "/subscription/medvr-open"),
  ai: (mode) => call(mode, "/subscription/ai"),
  aiTopUp: (mode) => call(mode, "/subscription/ai/top-up", "POST"),
  verify: (mode, reference) => call(mode, `/subscription/verify/${encodeURIComponent(reference)}`),
};