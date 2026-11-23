// Thesis format checker calls (2026-11-23). Uses the staff or the student sign-in, whichever page is open.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const tokenFor = (mode) => (mode === "student" ? getStudentToken() : getToken());
const root = (mode) => (mode === "student" ? "/student/thesis" : "/staff/thesis");

async function call(mode, path, method = "GET", body) {
  const isForm = typeof FormData !== "undefined" && body instanceof FormData;
  let res;
  try {
    res = await fetch(`${BASE}${path}`, {
      method,
      headers: { Authorization: `Bearer ${tokenFor(mode)}`, ...(body && !isForm ? { "Content-Type": "application/json" } : {}) },
      body: body ? (isForm ? body : JSON.stringify(body)) : undefined,
    });
  } catch {
    throw new Error("You're offline. Connect to the internet and try again.");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Downloads a PDF the server makes (rules or a report) and saves it with its own name.
async function download(mode, path, fallbackName) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${tokenFor(mode)}` } }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The PDF couldn't be made.");
  const blob = await res.blob();
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = m ? m[1] : fallbackName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const withFile = (file, fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields || {})) if (v != null) f.append(k, v);
  f.append("file", file);
  return f;
};

export const thesisApi = {
  overview: (mode) => call(mode, `${root(mode)}/overview`),
  check: (mode, ruleSetId, file) => call(mode, `${root(mode)}/check`, "POST", withFile(file, { ruleSetId })),
  getCheck: (mode, id) => call(mode, `${root(mode)}/checks/${id}`),
  reportPdf: (mode, id) => download(mode, `${root(mode)}/checks/${id}/pdf`, "Format check.pdf"),
  rulesPdf: (mode, setId, draft) => download(mode, `${root(mode)}/rule-sets/${setId}/pdf${draft ? "?draft=1" : ""}`, "Thesis rules.pdf"),
  // department (HOD or thesis coordinator)
  getSet: (id) => call("staff", `/staff/thesis/rule-sets/${id}`),
  createSet: (body) => call("staff", "/staff/thesis/rule-sets", "POST", body),
  saveSet: (id, body) => call("staff", `/staff/thesis/rule-sets/${id}`, "PUT", body),
  learn: (id, file, rules) => call("staff", `/staff/thesis/rule-sets/${id}/learn`, "POST", withFile(file, { rules: JSON.stringify(rules) })),
  publish: (id) => call("staff", `/staff/thesis/rule-sets/${id}/publish`, "POST"),
  removeSet: (id) => call("staff", `/staff/thesis/rule-sets/${id}`, "DELETE"),
  submitFinal: (id) => call("student", `/student/thesis/checks/${id}/final`, "POST"),
  submissions: () => call("staff", "/staff/thesis/submissions"),
  submission: (id) => call("staff", `/staff/thesis/submissions/${id}`),
  submissionPdf: (id) => download("staff", `/staff/thesis/submissions/${id}/pdf`, "Format check.pdf"),
  verifySubmission: (id, file) => call("staff", `/staff/thesis/submissions/${id}/verify`, "POST", withFile(file)),
  reviewSubmission: (id, status, note) => call("staff", `/staff/thesis/submissions/${id}/review`, "POST", { status, note }),
  setCoordinator: (staffId) => call("staff", "/staff/thesis/coordinator", "PUT", { staffId }),
};
