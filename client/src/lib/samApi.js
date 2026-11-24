// Sam (2026-11-24): reference checker calls, for staff or students (whichever page is open).
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const tok = (mode) => (mode === "student" ? getStudentToken() : getToken());
const root = (mode) => (mode === "student" ? "/student" : "/staff");
async function send(mode, path, body, isForm) {
  const res = await fetch(`${BASE}${root(mode)}/sam${path}`, { method: "POST", headers: { Authorization: `Bearer ${tok(mode)}`, ...(isForm ? {} : { "Content-Type": "application/json" }) }, body: isForm ? body : JSON.stringify(body) }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (res.headers.get("Content-Type")?.includes("officedocument")) return res;
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
export const samApi = {
  split: (mode, text) => send(mode, "/split", { text }),
  splitFile: (mode, file, style) => {
    const fd = new FormData();
    fd.append("file", file);
    fd.append("style", style);
    return send(mode, "/split-file", fd, true);
  },
  verify: (mode, refs, style) => send(mode, "/verify", { refs, style }),
  word: async (mode, items, style) => {
    const res = await send(mode, "/word", { items, style, title: "References" });
    if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file couldn't be made.");
    const blob = await res.blob();
    const m = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") || "");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = m ? m[1] : "References - checked by Sam.docx";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  },
};
