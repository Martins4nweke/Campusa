import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, { method = "GET", body, form } = {}) {
  const headers = { Authorization: `Bearer ${getToken()}` };
  if (body) headers["Content-Type"] = "application/json";
  const res = await fetch(`${BASE}${path}`, { method, headers, body: form || (body ? JSON.stringify(body) : undefined) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

export const brandApi = {
  mine: () => call("/staff/my-brand"),
  manage: () => call("/staff/brand/manage"),
  rename: (id, displayName) => call(`/staff/brand/departments/${encodeURIComponent(id)}`, { method: "PATCH", body: { displayName } }),
  uploadLogo: (id, file) => {
    const form = new FormData();
    form.append("file", file);
    return call(`/staff/brand/departments/${encodeURIComponent(id)}/logo`, { method: "POST", form });
  },
  removeLogo: (id) => call(`/staff/brand/departments/${encodeURIComponent(id)}/logo`, { method: "DELETE" }),
  leave: (departmentId) => call("/staff/brand/leave", { method: "POST", body: { departmentId } }),
  member: (id, email, on, name) => call(`/staff/brand/departments/${encodeURIComponent(id)}/members`, { method: "POST", body: { email, on, name } }),
};

// The department a person is working as right now (one person can belong to several). Remembered per person on this device.
const key = (staffId) => `varsitor_active_dept_${staffId || "x"}`;
export function getActiveDept(staffId) {
  try {
    return localStorage.getItem(key(staffId)) || "";
  } catch {
    return "";
  }
}
export function setActiveDept(staffId, id) {
  try {
    if (id) localStorage.setItem(key(staffId), id);
    else localStorage.removeItem(key(staffId));
  } catch {
    /* the choice just will not be remembered */
  }
}

// Remembered for the page, so the header does not ask again on every page. Cleared when a department's branding is edited.
let mineCache = null;
export const getMineCache = (staffId) => (mineCache && mineCache.staffId === staffId ? mineCache.data : null);
export const setMineCache = (staffId, data) => {
  mineCache = data ? { staffId, data } : null;
};
export const BRAND_CHANGED = "varsitor-brand-changed";