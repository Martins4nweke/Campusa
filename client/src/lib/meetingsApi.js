import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

// The key of the room the person is in. Guests who were made co-host prove who they are with it.
let roomToken = "";

async function call(path, { method = "GET", body, staff = true, student = false } = {}) {
  // student: send the student's sign-in instead of a staff one (stage A1).
  const auth = student ? getStudentToken() : staff ? getToken() : "";
  // A slow server used to leave the page waiting for ever: after 30 seconds it says so, instead of showing "Loading..." for ever.
  const ctl = typeof AbortController !== "undefined" ? new AbortController() : null;
  const timer = ctl ? setTimeout(() => ctl.abort(), 30000) : null;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { "Content-Type": "application/json", ...(auth ? { Authorization: `Bearer ${auth}` } : {}), ...(roomToken ? { "x-room-token": roomToken } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      signal: ctl ? ctl.signal : undefined,
    });
  } catch (e) {
    if (e && e.name === "AbortError") {
      const err = new Error("This is taking longer than usual. Check your connection and try again.");
      err.status = 0;
      throw err;
    }
    throw e;
  } finally {
    if (timer) clearTimeout(timer);
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status; // 401: the saved sign-in has expired (the meeting page then offers to join as a guest)
    throw err;
  }
  return data;
}

export const meetingsApi = {
  setRoomToken: (t) => {
    roomToken = t || "";
  },
  spotlight: (code, identity, on) => call(`/staff/meetings/${encodeURIComponent(code)}/spotlight`, { method: "POST", body: { identity, on } }),
  cohost: (code, identity, on) => call(`/staff/meetings/${encodeURIComponent(code)}/cohost`, { method: "POST", body: { identity, on } }),
  list: () => call("/staff/meetings"),
  start: (title, opts = {}) => call("/staff/meetings", { method: "POST", body: { title, guests: opts.guests !== false, instOnly: !!opts.instOnly, approval: !!opts.approval, music: !!opts.music, openFloor: !!opts.openFloor, testLog: !!opts.testLog, scheduledAt: opts.scheduledAt || undefined, departmentId: opts.departmentId || undefined } }),
  waiting: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/waiting`),
  admit: (code, body) => call(`/staff/meetings/${encodeURIComponent(code)}/admit`, { method: "POST", body }),
  request: (code, id, key) => call(`/meetings/${encodeURIComponent(code)}/request/${encodeURIComponent(id)}?key=${encodeURIComponent(key)}`, { staff: false }),
  info: (code) => call(`/meetings/${encodeURIComponent(code)}`, { staff: false }),
  join: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/join`, { method: "POST" }),
  joinGuest: (code, name, email, rejoin) => call(`/meetings/${encodeURIComponent(code)}/join-guest`, { method: "POST", body: { name, email, rejoin: rejoin || undefined }, staff: false }),
  muteAll: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/mute-all`, { method: "POST" }),
  mute: (code, identity) => call(`/staff/meetings/${encodeURIComponent(code)}/mute`, { method: "POST", body: { identity } }),
  remove: (code, identity) => call(`/staff/meetings/${encodeURIComponent(code)}/remove`, { method: "POST", body: { identity } }),
  setMusic: (code, state) => call(`/staff/meetings/${encodeURIComponent(code)}/music`, { method: "POST", body: state || {} }),
  room: () => call("/staff/room"),
  saveRoom: (body) => call("/staff/room", { method: "POST", body: body || {} }),
  startRoom: () => call("/staff/room/start", { method: "POST", body: {} }),
  musicDefault: () => call("/staff/music-default"),
  setMusicDefault: (state) => call("/staff/music-default", { method: "PUT", body: state || {} }),
  floor: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/floor`),
  setFloor: (code, on) => call(`/staff/meetings/${encodeURIComponent(code)}/floor`, { method: "POST", body: { on } }),
  allow: (code, identity, allow) => call(`/staff/meetings/${encodeURIComponent(code)}/floor/allow`, { method: "POST", body: { identity, allow } }),
  edit: (code, body) => call(`/staff/meetings/${encodeURIComponent(code)}`, { method: "PATCH", body }),
  end: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/end`, { method: "POST" }),

  // ---- Stage A1 (2026-11-15): student meetings, invites, call settings, blocks. who = "staff" | "student" ----
  studentList: () => call("/student/meetings", { student: true }),
  studentStart: (title, opts = {}) => call("/student/meetings", { method: "POST", student: true, body: { title, openFloor: !!opts.openFloor, testLog: !!opts.testLog, scheduledAt: opts.scheduledAt || undefined } }),
  studentJoin: (code) => call(`/student/meetings/${encodeURIComponent(code)}/join`, { method: "POST", student: true }),
  studentCancel: (code) => call(`/student/meetings/${encodeURIComponent(code)}/cancel`, { method: "POST", student: true }),
  invites: (who, code) => call(`/${who}/meetings/${encodeURIComponent(code)}/invites`, { student: who === "student" }),
  invite: (who, code, body) => call(`/${who}/meetings/${encodeURIComponent(code)}/invites`, { method: "POST", body, student: who === "student" }),
  uninvite: (who, code, kind, id) => call(`/${who}/meetings/${encodeURIComponent(code)}/invites/${kind}/${id}`, { method: "DELETE", student: who === "student" }),
  directory: (who, q, kind) => call(`/${who}/meetings-directory?q=${encodeURIComponent(q)}${kind ? `&kind=${kind}` : ""}`, { student: who === "student" }),
  blocks: (who) => call(`/${who}/meeting-blocks`, { student: who === "student" }),
  setBlock: (who, kind, id, block) => call(`/${who}/meeting-blocks`, { method: "POST", body: { kind, id, block }, student: who === "student" }),
  prefs: () => call("/staff/meeting-prefs"),
  setPrefs: (fromStudents) => call("/staff/meeting-prefs", { method: "PUT", body: { fromStudents } }),
  departmentBlocks: () => call("/staff/meeting-blocks/department"),
  adminSettings: () => call("/platform-admin/meetings-settings"),
  setAdminSettings: (body) => call("/platform-admin/meetings-settings", { method: "PUT", body }),
  setInstitutionSettings: (iid, features) => call(`/platform-admin/meetings-settings/${iid}`, { method: "PUT", body: { features } }),

  // ---- Stage A2 (2026-11-15): ringing, missed calls, ring again, field-test log ----
  rings: (who, busy) => call(`/${who}/meeting-rings?busy=${busy ? 1 : 0}`, { student: who === "student" }),
  answer: (who, code, answer) => call(`/${who}/meeting-rings/${encodeURIComponent(code)}/answer`, { method: "POST", body: { answer }, student: who === "student" }),
  ring: (who, code, person) => call(`/${who}/meetings/${encodeURIComponent(code)}/ring`, { method: "POST", body: person || {}, student: who === "student" }),
  setTestLog: (who, code, on) => call(`/${who}/meetings/${encodeURIComponent(code)}/test-log`, { method: "POST", body: { on }, student: who === "student" }),
  adminTestLog: () => call("/platform-admin/meetings-test-log"),
  adminTestLogMeeting: (code) => call(`/platform-admin/meetings-test-log/${encodeURIComponent(code)}`),
  testLogUrl: (code) => `${BASE}/meetings/${encodeURIComponent(code)}/test-log`,

  // ---- Stage B (2026-11-15): messages and voice notes, sent with the room key (see components/MeetingNotes.jsx) ----
  notesUrl: (code, rest = "") => `${BASE}/meetings/${encodeURIComponent(code)}/notes${rest}`,
};
