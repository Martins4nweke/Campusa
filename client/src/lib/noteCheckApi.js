// Lecturer note tools (2026-11-12): "Check this note" (Claude flags underlines that look wrong) and "Not useful" (report a wrong tap).
import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify(body),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data.error || `Request failed (${res.status})`) + (data.detail ? ` (${data.detail})` : ""));
  return data;
}
export const checkNote = (items) => post("/staff/medvr/note-check", { items });
export const reportTap = (r) => post("/staff/medvr/tap-report", r);