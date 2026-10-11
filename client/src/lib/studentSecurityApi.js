// Student account security calls (server: routes/studentSecurity.js).
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

// A wrong current password comes back as 400 (never 401), so it does not sign the student out.
async function post(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getStudentToken()}` },
    body: JSON.stringify(body || {}),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong. Please try again.");
  return data;
}

export const studentSecurityApi = {
  changePassword: (currentPassword, newPassword) => post("/student/security/change-password", { currentPassword, newPassword }),
  signOutEverywhere: () => post("/student/security/sign-out-everywhere", {}),
};
