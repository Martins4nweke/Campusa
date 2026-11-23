// Manuscript checker calls (2026-11-23). Uses the staff or the student sign-in, whichever page is open.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const tok = (mode) => (mode === "student" ? getStudentToken() : getToken());
const root = (mode) => (mode === "student" ? "/student/manuscripts" : "/staff/manuscripts");

async function call(mode, path, method = "GET", body) {
  const form = typeof FormData !== "undefined" && body instanceof FormData;
  const res = await fetch(`${BASE}${root(mode)}${path}`, {
    method,
    headers: { Authorization: `Bearer ${tok(mode)}`, ...(body && !form ? { "Content-Type": "application/json" } : {}) },
    body: body ? (form ? body : JSON.stringify(body)) : undefined,
  }).catch(() => null);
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
  return res;
}
const withFile = (file, fields) => {
  const f = new FormData();
  for (const [k, v] of Object.entries(fields || {})) if (v != null) f.append(k, v);
  f.append("file", file);
  return f;
};

export const manuscriptApi = {
  search: (mode, q) => call(mode, `/journals?q=${encodeURIComponent(q)}`),
  prepare: (mode, j) => call(mode, "/journals/prepare", "POST", j),
  journal: (mode, id) => call(mode, `/journals/${id}`),
  paste: (mode, id, text) => call(mode, `/journals/${id}/paste`, "POST", { text }),
  suggest: (mode, id, requirements, note) => call(mode, `/journals/${id}/suggest`, "POST", { requirements, note }),
  guide: (mode, id) => download(mode, `/journals/${id}/guide`, "Author guide summary.pdf"),
  check: (mode, journalId, articleType, requirements, file) => call(mode, "/check", "POST", withFile(file, { journalId, articleType, requirements: requirements ? JSON.stringify(requirements) : null })),
  checks: (mode) => call(mode, "/checks"),
  find: (mode, topic) => call(mode, `/finder?topic=${encodeURIComponent(topic)}`), // journal finder
  checkIndexing: (mode, j) => call(mode, "/finder/check", "POST", j),
  getCheck: (mode, id) => call(mode, `/checks/${id}`),
  reportPdf: (mode, id) => download(mode, `/checks/${id}/pdf`, "Manuscript check.pdf"),
  certificate: (mode, id) => download(mode, `/checks/${id}/certificate?origin=${encodeURIComponent(window.location.origin)}`, "Pre-submission certificate.pdf"),
  async fix(mode, id, file, groups, tracked) {
    const res = await fetch(`${BASE}${root(mode)}/checks/${id}/fix`, { method: "POST", headers: { Authorization: `Bearer ${tok(mode)}` }, body: withFile(file, { groups: JSON.stringify(groups), tracked: tracked ? "1" : "0" }) }).catch(() => null);
    if (!res) throw new Error("You're offline. Connect to the internet and try again.");
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The corrected copy couldn't be made.");
    const blob = await res.blob();
    const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
    const name = m ? m[1] : file.name.replace(/\.docx$/i, "") + "_formatted.docx";
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = name;
    document.body.appendChild(a);
    a.click();
    a.remove();
    let info = { done: {} };
    try {
      info = JSON.parse(decodeURIComponent(res.headers.get("X-Manuscript-Fixed") || ""));
    } catch {
      /* unknown */
    }
    return { checkId: res.headers.get("X-Manuscript-Check"), name, ...info };
  },
  // platform admin
  admin: () => fetch(`${BASE}/platform-admin/journals`, { headers: { Authorization: `Bearer ${getToken()}` } }).then((r) => r.json()),
  setCap: (usd) => fetch(`${BASE}/platform-admin/journals/cap`, { method: "PUT", headers: { Authorization: `Bearer ${getToken()}`, "Content-Type": "application/json" }, body: JSON.stringify({ usd }) }).then((r) => r.json()),
  async uploadList(list, file) {
    const f = new FormData();
    f.append("file", file);
    const r = await fetch(`${BASE}/platform-admin/journals/lists/${list}`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}` }, body: f }).catch(() => null);
    if (!r) throw new Error("You're offline.");
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw new Error(d.error || "The list couldn't be uploaded.");
    return d;
  },
  decide: (id, decision) => fetch(`${BASE}/platform-admin/journals/suggestions/${id}`, { method: "POST", headers: { Authorization: `Bearer ${getToken()}`, "Content-Type": "application/json" }, body: JSON.stringify({ decision }) }).then((r) => r.json()),
};
