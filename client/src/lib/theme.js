// Look and feel (2026-11-23). Puts data-theme="a" | "b" | "c" on <html>; themes.css does the rest.
// The look comes from the server (the institution's own choice, else the platform default) and is remembered in
// this browser so pages don't flash the old look while loading. A platform admin's "Preview" is kept in this
// browser only and wins over everything until it is cleared.
import { getToken } from "./staffApi.js";
import { getStudentToken } from "./studentApi.js";

export const THEMES = [
  { key: "a", name: "A · Academic editorial", blurb: "Forest green, serif headlines, warm paper" },
  { key: "b", name: "B · Modern SaaS", blurb: "Cool blue, compact, sans headlines" },
  { key: "c", name: "C · Immersive learning", blurb: "Dark sidebar and top bar, light content pages" },
];
const BASE = import.meta.env.VITE_API_URL || "/api";
const SAVED = "varsitor_theme";
const PREVIEW = "varsitor_theme_preview";
const ok = (t) => (THEMES.some((x) => x.key === t) ? t : null);
const read = (k) => {
  try {
    return localStorage.getItem(k);
  } catch {
    return null;
  }
};
const write = (k, v) => {
  try {
    if (v) localStorage.setItem(k, v);
    else localStorage.removeItem(k);
  } catch {
    /* private mode */
  }
};

export function applyTheme(t) {
  document.documentElement.dataset.theme = ok(t) || "a";
}
export const currentTheme = () => document.documentElement.dataset.theme || "a";
export const previewTheme = () => ok(read(PREVIEW));

// Called once when the app starts: the remembered look straight away, then the server's answer.
export function initTheme() {
  applyTheme(previewTheme() || ok(read(SAVED)) || "a");
  refreshTheme();
}

let inFlight = null;
export function refreshTheme() {
  if (inFlight) return inFlight;
  const token = getToken() || getStudentToken();
  inFlight = fetch(`${BASE}/ui-theme`, { headers: token ? { Authorization: `Bearer ${token}` } : {} })
    .then((r) => (r.ok ? r.json() : null))
    .then((d) => {
      if (d && ok(d.theme)) {
        write(SAVED, d.theme);
        if (!previewTheme()) applyTheme(d.theme);
      }
      return d;
    })
    .catch(() => null)
    .finally(() => setTimeout(() => (inFlight = null), 2000));
  return inFlight;
}

// Platform admin: try a look in this browser only (null = stop previewing).
export function setPreview(t) {
  write(PREVIEW, ok(t));
  applyTheme(ok(t) || ok(read(SAVED)) || "a");
}

// "Dr Chidinma Okafor" -> "CO", for the round avatar in the top bar.
export const initialsOf = (name) =>
  String(name || "")
    .replace(/^(dr|prof|mr|mrs|ms|miss|engr|rev)\.?\s+/i, "")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0].toUpperCase())
    .join("");
