// Exam session token (server: lib/sessionAccess.js). The server hands one out when a
// student joins / starts an exam; every later exam call sends it back in the
// "X-Session-Token" header. Kept in localStorage (per session id) so a refresh,
// a closed tab or a restarted browser does not lose it. Old entries are dropped.
const KEY = "varsitor_session_tokens";
const KEEP_MS = 7 * 24 * 60 * 60 * 1000;
const MAX_ENTRIES = 30;

let memory = {}; // used when localStorage is unavailable

function read() {
  try {
    const raw = localStorage.getItem(KEY);
    return raw ? JSON.parse(raw) : {};
  } catch {
    return memory;
  }
}
function write(map) {
  memory = map;
  try {
    localStorage.setItem(KEY, JSON.stringify(map));
  } catch {
    /* best effort: the in-memory copy still works for this tab */
  }
}

export function rememberSessionToken(sessionId, token) {
  if (!sessionId || !token) return;
  const now = Date.now();
  const map = read();
  map[sessionId] = { t: token, at: now };
  const entries = Object.entries(map)
    .filter(([, v]) => v && now - v.at < KEEP_MS)
    .sort((a, b) => b[1].at - a[1].at)
    .slice(0, MAX_ENTRIES);
  write(Object.fromEntries(entries));
}

export function getSessionToken(sessionId) {
  const v = read()[sessionId];
  return v && v.t ? v.t : null;
}

// A random id for THIS browser, kept in localStorage, sent when joining so the server
// can tell "the same browser coming back" from "a second device".
const DEVICE_KEY = "varsitor_device_id";
let deviceMemory = null;
export function getDeviceId() {
  try {
    let v = localStorage.getItem(DEVICE_KEY);
    if (v && /^[A-Za-z0-9_-]{8,80}$/.test(v)) return v;
    v = newId();
    localStorage.setItem(DEVICE_KEY, v);
    return v;
  } catch {
    if (!deviceMemory) deviceMemory = newId();
    return deviceMemory;
  }
}
function newId() {
  try {
    const a = new Uint8Array(16);
    crypto.getRandomValues(a);
    return Array.from(a, (b) => b.toString(16).padStart(2, "0")).join("");
  } catch {
    return Math.random().toString(36).slice(2) + Date.now().toString(36) + Math.random().toString(36).slice(2);
  }
}

const SESSION_URL = /\/(?:session|answer|proctor)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:[/?#]|$)/i;

// The session id inside an exam API url, or null.
export function sessionIdFromUrl(url) {
  const m = SESSION_URL.exec(String(url || ""));
  return m ? m[1].toLowerCase() : null;
}

// For responses of join / start calls: remembers `accessToken` for `session.id`, returns the data untouched.
export function rememberFromResponse(data) {
  try {
    if (data && data.accessToken && data.session && data.session.id) rememberSessionToken(String(data.session.id).toLowerCase(), data.accessToken);
  } catch {
    /* never break a join over this */
  }
  return data;
}
