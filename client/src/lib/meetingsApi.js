import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, { method = "GET", body, staff = true } = {}) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", ...(staff ? { Authorization: `Bearer ${getToken()}` } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const meetingsApi = {
  list: () => call("/staff/meetings"),
  start: (title, guests = true) => call("/staff/meetings", { method: "POST", body: { title, guests } }),
  info: (code) => call(`/meetings/${encodeURIComponent(code)}`, { staff: false }),
  join: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/join`, { method: "POST" }),
  joinGuest: (code, name, email) => call(`/meetings/${encodeURIComponent(code)}/join-guest`, { method: "POST", body: { name, email }, staff: false }),
  muteAll: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/mute-all`, { method: "POST" }),
  mute: (code, identity) => call(`/staff/meetings/${encodeURIComponent(code)}/mute`, { method: "POST", body: { identity } }),
  remove: (code, identity) => call(`/staff/meetings/${encodeURIComponent(code)}/remove`, { method: "POST", body: { identity } }),
  end: (code) => call(`/staff/meetings/${encodeURIComponent(code)}/end`, { method: "POST" }),
};
