import { getToken } from "./staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

export async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Receipt upload (multipart), used by the institution coordinator.
export async function uploadReceipt(file, note, requestId) {
  const form = new FormData();
  form.append("file", file);
  if (note) form.append("note", note);
  if (requestId) form.append("requestId", requestId);
  const res = await fetch(`${BASE}/staff/plan/receipts`, {
    method: "POST",
    headers: { Authorization: `Bearer ${getToken()}` },
    body: form,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
  return data;
}

// Asks the server for a short-lived private link, then opens it (download / view).
export async function openReceipt(path) {
  const { url } = await call(path);
  window.open(url, "_blank", "noopener");
}

const money = (n) => `$${Number(n).toLocaleString()}`;

// One line describing a plan, for the upgrade drop-down.
export function describePlan(p, billing) {
  if (p.key === "enterprise") return `${p.label} - custom, we will quote you`;
  const students = p.students === null || p.students === undefined ? "unlimited students" : `${p.students} students`;
  const price = billing === "annual" ? `${money(p.annualUsd)}/year` : `${money(p.monthlyUsd)}/month`;
  return `${p.label} - ${students}, ${p.attendeeHours} live hours, ${p.aiExams} AI exams - ${price}`;
}

export const MAX_RECEIPT_MB = 10;
