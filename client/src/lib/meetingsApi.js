import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

// The key of the room the person is in. Guests who were made co-host prove who they are with it.
let roomToken = "";

async function call(path, { method = "GET", body, staff = true } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(staff ? { Authorization: `Bearer ${getToken()}` } : {}), ...(roomToken ? { "x-room-token": roomToken } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const meetingsApi = {
  setRoomToken: (t) => {
    roomToken = t || "";
  },
  spotlight: (code, identity, on) => call(`/staff/meetings/${encodeURIComponent(code)}/spotlight`, { method: "POST", body: { identity, on } }),
  cohost: (code, identity, on) => call(`/staff/meetings/${encodeURIComponent(code)}/cohost`, { method: "POST", body: { identity, on } }),
  list: () => call("/staff/meetings"),
  start: (title, opts = {}) => call("/staff/meetings", { method: "POST", body: { title, guests: opts.guests !== false, instOnly: !!opts.instOnly, approval: !!opts.approval, music: !!opts.music, scheduledAt: opts.scheduledAt || undefined, departmentId: opts.departmentId || undefined } }),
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
};
