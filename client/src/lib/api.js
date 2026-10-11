// In production the client and server are on different hosts/domains
// (Vercel + Render), so there's no dev proxy to lean on — VITE_API_URL
// (baked in at build time, see client/.env.example) points straight at
// the deployed server. Falling back to "/api" preserves local dev
// exactly as before, via vite.config.js's proxy.
import { getSessionToken, sessionIdFromUrl, rememberFromResponse, getDeviceId } from "./sessionToken.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

// Every call in this file gets a time limit, so a stalled connection fails
// (and the exam's offline queue takes over) instead of hanging for minutes.
// Generous on purpose: a sleeping server can take ~40 s to wake up.
function fetch(url, opts = {}) {
  // Exam calls carry the secret handed out at join (server: lib/sessionAccess.js).
  const sid = sessionIdFromUrl(url);
  const sessionToken = sid ? getSessionToken(sid) : null;
  if (sessionToken) opts = { ...opts, headers: { ...(opts.headers || {}), "X-Session-Token": sessionToken } };
  const ms = opts.body instanceof FormData ? 90_000 : 45_000;
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), ms);
  return window.fetch(url, { ...opts, signal: opts.signal || ctl.signal }).finally(() => clearTimeout(timer));
}

async function handle(res) {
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

export const api = {
  join: (code, matricNumber) =>
    fetch(`${BASE}/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, matricNumber, deviceId: getDeviceId() }),
    }).then(handle).then(rememberFromResponse),

  heartbeat: (sessionId) =>
    fetch(`${BASE}/session/${sessionId}/heartbeat`, { method: "POST" }).then(handle),

  deviceCheck: (sessionId, details) =>
    fetch(`${BASE}/session/${sessionId}/device-check`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(details),
    }).then(handle),

  consent: (sessionId) =>
    fetch(`${BASE}/session/${sessionId}/consent`, { method: "POST" }).then(handle),

  start: (sessionId) =>
    fetch(`${BASE}/session/${sessionId}/start`, { method: "POST" }).then(handle),

  getExam: (sessionId) => fetch(`${BASE}/session/${sessionId}/exam`).then(handle),

  getContext: (sessionId) => fetch(`${BASE}/session/${sessionId}/context`).then(handle),

  saveTyped: (sessionId, questionId, text) =>
    fetch(`${BASE}/answer/${sessionId}/${questionId}/typed`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    }).then(handle),

  saveMcq: (sessionId, questionId, optionId) =>
    fetch(`${BASE}/answer/${sessionId}/${questionId}/mcq`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ optionId }),
    }).then(handle),

  uploadPage: (sessionId, questionId, blob, watermarkText, qualityFlag, qualityOverridden) => {
    const form = new FormData();
    form.append("page", blob, "page.jpg");
    form.append("watermarkText", watermarkText);
    if (qualityFlag) form.append("qualityFlag", qualityFlag);
    form.append("qualityOverridden", qualityOverridden ? "true" : "false");
    return fetch(`${BASE}/answer/${sessionId}/${questionId}/photo`, {
      method: "POST",
      body: form,
    }).then(handle);
  },

  deletePage: (sessionId, questionId, pageId) =>
    fetch(`${BASE}/answer/${sessionId}/${questionId}/photo/${pageId}`, {
      method: "DELETE",
    }).then(handle),

  // networkContext (see DECISIONS.md "Network-drop context on
  // violations") — optional, one of 'recent_drop' | 'delivered_late' |
  // undefined. Purely informational on the server side; every existing
  // caller that omits it keeps working exactly as before.
  proctorEvent: (sessionId, eventType, severity, detail, snapshotId, networkContext) =>
    fetch(`${BASE}/proctor/${sessionId}/event`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventType, severity, detail, snapshotId, networkContext }),
    }).then(handle),

  proctorSnapshot: (sessionId, kind, blob) => {
    const form = new FormData();
    form.append("image", blob, `${kind}.jpg`);
    return fetch(`${BASE}/proctor/${sessionId}/snapshot?kind=${kind}`, {
      method: "POST",
      body: form,
    }).then(handle);
  },

  contestEvent: (sessionId, eventId, note) =>
    fetch(`${BASE}/proctor/${sessionId}/event/${eventId}/contest`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ note }),
    }).then(handle),

  myEvents: (sessionId) => fetch(`${BASE}/proctor/${sessionId}/events`).then(handle),

  getSessionChat: (sessionId) => fetch(`${BASE}/session/${sessionId}/chat`).then(handle),

  postSessionChat: (sessionId, body) =>
    fetch(`${BASE}/session/${sessionId}/chat`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ body }),
    }).then(handle),

  submit: (sessionId, auto) =>
    fetch(`${BASE}/session/${sessionId}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ auto }),
    }).then(handle),

  // Scratch/Standard and breaks (server/src/routes/breaks.js)
  setWorkMode: (sessionId, mode) =>
    fetch(`${BASE}/session/${sessionId}/mode`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ mode }),
    }).then(handle),
  setScratchSide: (sessionId, side) =>
    fetch(`${BASE}/session/${sessionId}/scratch-side`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ side }),
    }).then(handle),
  getBreaks: (sessionId) => fetch(`${BASE}/session/${sessionId}/breaks`).then(handle),
  requestBreak: (sessionId, minutes) =>
    fetch(`${BASE}/session/${sessionId}/breaks`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ minutes }),
    }).then(handle),
  cancelBreak: (sessionId, breakId) =>
    fetch(`${BASE}/session/${sessionId}/breaks/${breakId}/cancel`, { method: "POST" }).then(handle),
  breakBack: (sessionId, breakId) =>
    fetch(`${BASE}/session/${sessionId}/breaks/${breakId}/back`, { method: "POST" }).then(handle),

  getScan: (sessionId) => fetch(`${BASE}/session/${sessionId}/scan`).then(handle),
  summary: (sessionId) => fetch(`${BASE}/session/${sessionId}/summary`).then(handle),

  // Homepage "Request a demo" form — public, no auth. `website` is a
  // honeypot field the form keeps hidden from real visitors via CSS;
  // see server/src/routes/demoRequest.js.
  demoRequest: (payload) =>
    fetch(`${BASE}/demo-request`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    }).then(handle),
};
