// Study planner (2026-11-23): the only server call is the PDF; everything else runs in the browser.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
export const planPdf = (mode, body) => fetchFile(mode, "pdf", body, "Study plan.pdf");
export const planDocx = (mode, body) => fetchFile(mode, "docx", body, "Study plan.docx");
async function fetchFile(mode, kind, body, name) {
  const res = await fetch(`${BASE}/${mode === "student" ? "student" : "staff"}/planner/${kind}`, {
    method: "POST",
    headers: { Authorization: `Bearer ${mode === "student" ? getStudentToken() : getToken()}`, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  }).catch(() => null);
  if (!res) throw new Error("You're offline. Connect to the internet and try again.");
  if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "The file couldn't be made.");
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}
