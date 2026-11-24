// Review workspace (2026-11-24): calls for staff or students, whichever page is open (same pattern as msiriApi.js).
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const tok = (mode) => (mode === "student" ? getStudentToken() : getToken());
const root = (mode) => (mode === "student" ? "/student" : "/staff");
async function call(mode, path, method = "GET", body) {
  const res = await fetch(`${BASE}${root(mode)}/review${path}`, { method, headers: { Authorization: `Bearer ${tok(mode)}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
async function download(mode, path, fallback) {
  const res = await fetch(`${BASE}${root(mode)}/review${path}`, { headers: { Authorization: `Bearer ${tok(mode)}` } }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file couldn't be made.");
  const blob = await res.blob();
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  saveBlob(blob, m ? m[1] : fallback);
}
async function downloadPost(mode, path, body, fallback) {
  const res = await fetch(`${BASE}${root(mode)}/review${path}`, { method: "POST", headers: { Authorization: `Bearer ${tok(mode)}`, "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file couldn't be made.");
  const blob = await res.blob();
  const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
  saveBlob(blob, m ? m[1] : fallback);
}
export function saveBlob(blob, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
const P = (id) => `/projects/${id}`;
export const reviewApi = {
  list: (mode) => call(mode, "/projects"),
  create: (mode, body) => call(mode, "/projects", "POST", body),
  get: (mode, id) => call(mode, P(id)),
  save: (mode, id, body) => call(mode, P(id), "PUT", body),
  remove: (mode, id, confirm) => call(mode, P(id), "DELETE", { confirm }),
  join: (mode, code) => call(mode, "/join", "POST", { code }),
  team: (mode, id) => call(mode, `${P(id)}/team`),
  invite: (mode, id, role, note) => call(mode, `${P(id)}/team`, "POST", { role, note }),
  revoke: (mode, id, mid) => call(mode, `${P(id)}/team/${mid}/revoke`, "POST"),
  importPart: (mode, id, body) => call(mode, `${P(id)}/import`, "POST", body),
  sources: (mode, id) => call(mode, `${P(id)}/sources`),
  removeSource: (mode, id, sid) => call(mode, `${P(id)}/sources/${sid}`, "DELETE"),
  next: (mode, id, stage, first) => call(mode, `${P(id)}/next?stage=${stage}${first ? `&first=${first}` : ""}`),
  vote: (mode, id, rid, body) => call(mode, `${P(id)}/records/${rid}/vote`, "POST", body),
  undo: (mode, id, stage) => call(mode, `${P(id)}/undo`, "POST", { stage }),
  conflicts: (mode, id, stage) => call(mode, `${P(id)}/conflicts?stage=${stage}`),
  resolve: (mode, id, rid, body) => call(mode, `${P(id)}/records/${rid}/resolve`, "POST", body),
  records: (mode, id, filter, q, page) => call(mode, `${P(id)}/records?filter=${filter}&q=${encodeURIComponent(q || "")}&page=${page || 0}`),
  duplicate: (mode, id, rid, of) => call(mode, `${P(id)}/records/${rid}/duplicate`, "POST", { of }),
  dupSummary: (mode, id) => call(mode, `${P(id)}/duplicates/summary`),
  dupPossible: (mode, id) => call(mode, `${P(id)}/duplicates/possible`),
  dupMerge: (mode, id, keep, drop) => call(mode, `${P(id)}/duplicates/merge`, "POST", { keep, drop }),
  dupSeparate: (mode, id, a, b) => call(mode, `${P(id)}/duplicates/separate`, "POST", { a, b }),
  stats: (mode, id) => call(mode, `${P(id)}/stats`),
  exportFile: (mode, id, set, format) => download(mode, `${P(id)}/export?set=${set}&format=${format}`, `review.${format}`),
  // package 2
  files: (mode, id, rid) => call(mode, `${P(id)}/records/${rid}/files`),
  uploadFile: async (mode, id, rid, file) => {
    const fd = new FormData();
    fd.append("file", file, file.name);
    const res = await fetch(`${BASE}${root(mode)}/review${P(id)}/records/${rid}/files`, { method: "POST", headers: { Authorization: `Bearer ${tok(mode)}` }, body: fd }).catch(() => null);
    if (!res) throw new Error("You're offline. Connect to the internet and try again.");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
    return data;
  },
  removeFile: (mode, id, rid, fid) => call(mode, `${P(id)}/records/${rid}/files/${fid}`, "DELETE"),
  findText: (mode, id, rid) => call(mode, `${P(id)}/records/${rid}/find-text`, "POST"),
  saveOpenPdf: (mode, id, rid, url) => call(mode, `${P(id)}/records/${rid}/save-open-pdf`, "POST", { url }),
  included: (mode, id) => call(mode, `${P(id)}/included`),
  extraction: (mode, id, rid) => call(mode, `${P(id)}/records/${rid}/extraction`),
  saveExtraction: (mode, id, rid, body) => call(mode, `${P(id)}/records/${rid}/extraction`, "PUT", body),
  saveFinal: (mode, id, rid, body) => call(mode, `${P(id)}/records/${rid}/extraction/final`, "PUT", body),
  rob: (mode, id) => call(mode, `${P(id)}/rob`),
  exportExtraction: (mode, id, part) => download(mode, `${P(id)}/extraction-export?part=${part}`, `${part}.csv`),
  // package 3
  links: (mode, id) => call(mode, `${P(id)}/links`),
  link: (mode, id, rid, studyOf) => call(mode, `${P(id)}/records/${rid}/link`, "POST", { studyOf }),
  harmonise: (mode, id) => call(mode, `${P(id)}/harmonise`),
  exportHarmonised: (mode, id, part) => download(mode, `${P(id)}/harmonise-export?part=${part}`, `${part}.csv`),
  // package 4
  analyse: (mode, id, body) => call(mode, `${P(id)}/analyse`, "POST", body),
  analyses: (mode, id) => call(mode, `${P(id)}/analyses`),
  saveAnalysis: (mode, id, body) => call(mode, `${P(id)}/analyses`, "POST", body),
  deleteAnalysis: (mode, id, aid) => call(mode, `${P(id)}/analyses/${aid}`, "DELETE"),
  // asking authors for full texts
  contact: (mode, id, rid) => call(mode, `${P(id)}/records/${rid}/contact`),
  request: (mode, id, rid, body) => call(mode, `${P(id)}/records/${rid}/request`, "POST", body),
  requestStatus: (mode, id, qid, status) => call(mode, `${P(id)}/requests/${qid}/status`, "POST", { status }),
  requests: (mode, id) => call(mode, `${P(id)}/requests`),
  // package 5: certainty (GRADE), reporting checklists, integrity check
  certainty: (mode, id) => call(mode, `${P(id)}/certainty`),
  grade: (mode, id, aid) => call(mode, `${P(id)}/certainty/${aid}`),
  saveGrade: (mode, id, aid, body) => call(mode, `${P(id)}/certainty/${aid}`, "PUT", body),
  deleteGrade: (mode, id, aid) => call(mode, `${P(id)}/certainty/${aid}`, "DELETE"),
  report: (mode, id) => call(mode, `${P(id)}/report`),
  reportItem: (mode, id, body) => call(mode, `${P(id)}/report/item`, "POST", body),
  exportChecklist: (mode, id, key) => download(mode, `${P(id)}/report/export?checklist=${key}`, `${key} checklist.csv`),
  integrity: (mode, id) => call(mode, `${P(id)}/integrity`),
  // Excel upload of extracted data, readiness report
  bulkTemplate: (mode, id, type, prefill) => download(mode, `${P(id)}/bulk/template?type=${type}${prefill ? "&prefill=1" : ""}`, `Jesse data template (${type}).xlsx`),
  bulk: async (mode, id, action, file, opts) => {
    const fd = new FormData();
    fd.append("file", file, file.name);
    for (const [k, v] of Object.entries(opts || {})) fd.append(k, String(v));
    const res = await fetch(`${BASE}${root(mode)}/review${P(id)}/bulk/${action}`, { method: "POST", headers: { Authorization: `Bearer ${tok(mode)}` }, body: fd }).catch(() => null);
    if (!res) throw new Error("You're offline. Connect to the internet and try again.");
    const data = await res.json().catch(() => ({}));
    if (!res.ok) throw new Error(data.error || `Upload failed (${res.status})`);
    return data;
  },
  readiness: (mode, id) => call(mode, `${P(id)}/readiness`),
  robTemplate: (mode, id) => download(mode, `${P(id)}/bulk/rob-template`, "risk of bias template.xlsx"),
  // R script (metafor) reproducing an analysis: a saved version, or the current settings
  analysisR: (mode, id, aid) => download(mode, `${P(id)}/analyses/${aid}/r`, "analysis - metafor.R"),
  currentR: (mode, id, body) => downloadPost(mode, `${P(id)}/analyse/r`, body, "analysis - metafor.R"),
};
