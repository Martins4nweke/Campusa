import { useEffect, useState } from "react";
import { getToken as getStaffToken, staffApi } from "./staffApi.js";
import { getStudentToken, studentApi } from "./studentApi.js";

// University logo for page headers (Brand.jsx). Since the 2026-09-29 speed
// fix the platform serves the logo itself at a versioned address
// (server routes/logo.js) that the browser caches for a long time. The
// address is also remembered in this browser, so after the first visit
// the logo appears instantly — no wait for the server — and is refreshed
// quietly in the background.
const BASE = import.meta.env.VITE_API_URL || "/api";
const STORE_KEY = "varsitor_logo_path";
let memo = { staff: undefined, student: undefined };

function toUrl(path) {
  return path ? `${BASE}${path}` : null;
}

function remembered(kind) {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    return all[kind];
  } catch {
    return undefined;
  }
}

function remember(kind, path) {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    all[kind] = path;
    if (path) all.last = path; // most recent logo seen on this device
    localStorage.setItem(STORE_KEY, JSON.stringify(all));
  } catch {
    /* storage unavailable — fine */
  }
}

// Signed-out pages (sign-in, forgot/reset password) have no token to ask
// the server with, so they reuse the logo this browser saw most recently.
// No network request is made for it, and the browser caches the image.
function lastRemembered() {
  try {
    const all = JSON.parse(localStorage.getItem(STORE_KEY) || "{}");
    return all.last ?? all.staff ?? all.student ?? null;
  } catch {
    return null;
  }
}
function currentKind() {
  if (getStaffToken()) return "staff";
  if (getStudentToken()) return "student";
  return null;
}

export function useInstitutionLogo({ allowRemembered = false } = {}) {
  const kind = currentKind();
  const [path, setPath] = useState(() => {
    if (!kind) return allowRemembered ? lastRemembered() : null;
    if (memo[kind] !== undefined) return memo[kind];
    return remembered(kind) ?? null;
  });

  useEffect(() => {
    if (!kind || memo[kind] !== undefined) return undefined;
    let cancelled = false;
    const api = kind === "staff" ? staffApi : studentApi;
    api
      .getInstitutionLogo()
      .then(({ path: p }) => {
        memo[kind] = p || null;
        remember(kind, p || null);
        if (!cancelled) setPath(p || null);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [kind]);

  return toUrl(path);
}

// Build a full image address from a server-given logo path.
export function logoSrc(path) {
  return toUrl(path);
}
