// Msiri (2026-11-23): calls for staff or students, whichever page is open; the tool switches for the Tools page.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const tok = (mode) => (mode === "student" ? getStudentToken() : getToken());
const root = (mode) => (mode === "student" ? "/student" : "/staff");
async function call(mode, path, method = "GET", body) {
  const res = await fetch(`${BASE}${root(mode)}${path}`, { method, headers: { Authorization: `Bearer ${tok(mode)}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
async function download(mode, path, fallback) {
  const res = await fetch(`${BASE}${root(mode)}${path}`, { headers: { Authorization: `Bearer ${tok(mode)}` } }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file couldn't be made.");
  const blob = await res.blob();
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = m ? m[1] : fallback;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
export const msiriApi = {
  trials: (mode) => call(mode, "/msiri/trials"),
  create: (mode, body) => call(mode, "/msiri/trials", "POST", body),
  trial: (mode, id) => call(mode, `/msiri/trials/${id}`),
  save: (mode, id, body) => call(mode, `/msiri/trials/${id}`, "PUT", body),
  generate: (mode, id) => call(mode, `/msiri/trials/${id}/generate`, "POST"),
  unlock: (mode, id, reason) => call(mode, `/msiri/trials/${id}/unlock`, "POST", { reason }),
  verify: (mode, id) => call(mode, `/msiri/trials/${id}/verify`),
  audit: (mode, id) => call(mode, `/msiri/trials/${id}/audit`),
  sequence: (mode, id) => download(mode, `/msiri/trials/${id}/sequence.csv`, "allocation sequence.csv"),
  join: (mode, code) => call(mode, "/msiri/join", "POST", { code }),
  team: (mode, id) => call(mode, `/msiri/trials/${id}/team`),
  invite: (mode, id, role, sites, note) => call(mode, `/msiri/trials/${id}/team`, "POST", { role, sites, note }),
  revoke: (mode, id, mid) => call(mode, `/msiri/trials/${id}/team/${mid}/revoke`, "POST"),
  randomise: (mode, id, body) => call(mode, `/msiri/trials/${id}/randomise`, "POST", body),
  participants: (mode, id) => call(mode, `/msiri/trials/${id}/participants`),
  unblind: (mode, id, pid, reason) => call(mode, `/msiri/trials/${id}/participants/${encodeURIComponent(pid)}/unblind`, "POST", { reason }),
  kits: (mode, id) => download(mode, `/msiri/trials/${id}/kits.csv`, "kit list.csv"),
  envelopes: (mode, id, part) => download(mode, `/msiri/trials/${id}/envelopes?part=${part}`, `envelope ${part}.pdf`),
};
export const toolLocksApi = {
  mine: (mode) => call(mode, "/tool-locks").then((d) => d.locks || {}),
  mineFull: (mode) => call(mode, "/tool-locks"), // locks, closed, pilot, noPlan
  admin: () => fetch(`${BASE}/platform-admin/tool-locks`, { headers: { Authorization: `Bearer ${getToken()}` } }).then((r) => r.json()),
  set: (key, off) => fetch(`${BASE}/platform-admin/tool-locks/${key}`, { method: "PUT", headers: { Authorization: `Bearer ${getToken()}`, "Content-Type": "application/json" }, body: JSON.stringify({ off }) }).then((r) => r.json()),
};
