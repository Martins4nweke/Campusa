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

// The device's location for the location check (17 Nov 2026). Phones answer quickly with an accurate fix; laptops
// without GPS are slow at that, so if the accurate try fails or takes 15 s, a rough (Wi-Fi) fix is tried for up to
// 30 s. Returns { pos } or { why }: "denied" (blocked for this site), "off" (the device cannot find its location),
// "slow" (took too long), "none" (this browser cannot share location).
function tryOnce(opts) {
  return new Promise((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ pos: { lat: p.coords.latitude, lng: p.coords.longitude, accuracy: p.coords.accuracy } }),
      (e) => resolve({ why: e.code === 1 ? "denied" : e.code === 3 ? "slow" : "off" }),
      opts
    );
  });
}
export async function locate() {
  if (!navigator.geolocation || !window.isSecureContext) return { why: "none" };
  try {
    const st = await navigator.permissions?.query({ name: "geolocation" });
    if (st?.state === "denied") return { why: "denied" };
  } catch {
    /* not every browser can say */
  }
  const first = await tryOnce({ enableHighAccuracy: true, timeout: 15000, maximumAge: 30000 });
  if (first.pos || first.why === "denied") return first;
  const second = await tryOnce({ enableHighAccuracy: false, timeout: 30000, maximumAge: 300000 });
  return second.pos || second.why === "denied" ? second : { why: first.why === "off" || second.why === "off" ? "off" : "slow" };
}
// What to tell the person, by what went wrong. who: "lecturer" or "student".
export function locationHelp(why, who) {
  const isPhone = /Android|iPhone|iPad/i.test(navigator.userAgent || "");
  const text = {
    denied: "Location is blocked for Varsitor in this browser. Click the icon to the left of the web address, set Location to Allow, then try again.",
    off: isPhone
      ? "This phone could not find its location. Turn Location on (pull down from the top of the screen), then try again."
      : "This computer could not find its location. In Windows, open Settings > Privacy & security > Location and turn on Location services and \"Let desktop apps access your location\", then try again. A phone usually works better.",
    slow: "Finding this device's location took too long. Try again near a window or with Wi-Fi on, or use your phone.",
    none: "This browser cannot share its location. Try Chrome, Edge or Safari.",
  }[why] || "This device's location could not be found.";
  return `${text} ${who === "lecturer" ? 'Or untick "Check students are in the room" for this lecture.' : "Or ask your lecturer to tick you present."}`;
}
