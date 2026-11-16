// Lecture delivery (2026-11-16, part 2): HOD / Dean / coordinator summary, semester dates, hours, late entries.
import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, { method = "GET", body } = {}) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined });
  let data = {};
  try {
    data = await res.json();
  } catch {
    /* empty answer */
  }
  if (!res.ok) {
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    err.data = data;
    throw err;
  }
  return data;
}
const qs = (o) => {
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(o || {})) if (v !== undefined && v !== null && v !== "") p.set(k, v);
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const deliveryApi = {
  departments: () => call("/staff/activity/departments"),
  department: (id, period) => call(`/staff/delivery/departments/${id}${qs(period)}`),
  course: (id) => call(`/staff/delivery/courses/${id}`),
  setHours: (courseId, hoursPerWeek) => call(`/staff/delivery/courses/${courseId}/hours`, { method: "PUT", body: { hoursPerWeek } }),
  calendar: (params) => call(`/staff/delivery/calendar${qs(params)}`),
  saveCalendar: (body) => call("/staff/delivery/calendar", { method: "PUT", body }),
  setLocationCheck: (departmentId, on) => call(`/staff/delivery/departments/${departmentId}/location-check`, { method: "PUT", body: { on } }),
  decide: (requestId, decision, note) => call(`/staff/delivery/requests/${requestId}`, { method: "POST", body: { decision, note } }),
  unlock: (lectureId) => call(`/staff/delivery/lectures/${lectureId}/unlock`, { method: "POST" }),
  async exportXlsx(departmentId, period) {
    const res = await fetch(`${BASE}/staff/delivery/departments/${departmentId}/export.xlsx${qs(period)}`, { headers: { Authorization: `Bearer ${getToken()}` } });
    if (!res.ok) throw new Error("The file could not be downloaded. Try again.");
    const name = (res.headers.get("Content-Disposition") || "").match(/filename="([^"]+)"/)?.[1] || "lecture-delivery.xlsx";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(await res.blob());
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  },
};

export const hrs = (mins) => {
  const h = Math.round((mins / 60) * 10) / 10;
  return `${h % 1 ? h.toFixed(1) : h} h`;
};
export const STATUS = {
  green: { label: "On track", cls: "dl-green" },
  amber: { label: "Behind", cls: "dl-amber" },
  red: { label: "Far behind", cls: "dl-red" },
  early: { label: "Too early", cls: "dl-grey" },
};
export const shortDate = (iso) => (iso ? new Date(iso).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" }) : "");

// The browser's location, or null if refused / unavailable (location check, part 2).
export function getPosition(timeout = 12000) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout, maximumAge: 30000 }
    );
  });
}
