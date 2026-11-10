// Varsitor "Prepare lectures" (2026-11-01): the solo 3D lab with notes, opened by staff inside Varsitor. While it is
// open, the notes tools that normally need an Ossevia Study account (Make 3D-ready) use the staff sign-in instead.
import { getToken } from "./staffApi.js";

// 10 Nov 2026: "Make 3D-ready" (AI) is switched off for now. The lab links any note to 3D by itself, so it is not needed.
// Everything behind it is kept; set this to true to bring the button, the plan lines and the top-up back.
export const MAKE_3D_READY = false;

let on = false;
export const setPrepareMode = (v) => { on = !!v; };
export const isPrepareMode = () => on;

const BASE = import.meta.env.VITE_API_URL || "/api";
// Same answer as the Study route: { views, left }
export async function staffMake3d(text, concepts) {
  const res = await fetch(`${BASE}/staff/make-3d-ready`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify({ text, concepts }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}