/* global __APP_BUILD__, __APP_BUILT_AT__ */
// Stage 98: which version of the app this page is, and whether the server has a newer one.
//
// Each build stamps its own id into the code (vite.config.js `define`) and writes the same id to /version.json.
// A page compares the two when it comes back on the screen. This does not depend on the service worker's hand-over:
// a phone freezes a hidden page, so the reload the service worker asks for while the app is hidden can be lost, and
// the old page then kept running for days with the new version already installed underneath it.

export const BUILD = typeof __APP_BUILD__ === "string" ? __APP_BUILD__ : "dev";
export const BUILT_AT = typeof __APP_BUILT_AT__ === "string" ? __APP_BUILT_AT__ : "";

/** When this version was built, in the viewer's own time ("12 Nov, 07:52"), for the stamp in the 3D lab. */
export function builtLabel() {
  if (!BUILT_AT) return "development";
  try {
    return new Date(BUILT_AT).toLocaleString(undefined, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
  } catch {
    return BUILT_AT.slice(0, 16).replace("T", " ");
  }
}

/** The id of the version the server has now, or null (offline, development, or the file is missing). */
export async function serverBuild() {
  if (BUILD === "dev") return null;
  try {
    const r = await fetch(`/version.json?t=${Date.now()}`, { cache: "no-store" });
    if (!r.ok) return null;
    const j = await r.json();
    return typeof j?.id === "string" ? j.id : null;
  } catch {
    return null;
  }
}

/** True when the server has a different (newer) version than this page. */
export async function isOutdated() {
  const s = await serverBuild();
  return !!s && s !== BUILD;
}

/**
 * Load the newest version: the waiting service worker is removed and the saved copy of the site cleared, then the
 * page reloads. The 3D models and lab saved for use without internet (medvr-* caches), sign-ins and saved answers are
 * kept. At most once every two minutes per tab (`key`), so a server that is half-way through publishing cannot make
 * a page reload over and over; returns false when it held back for that reason.
 */
export async function reloadToNewest(key = "app_version_reload") {
  try {
    const last = Number(sessionStorage.getItem(key) || 0);
    if (Date.now() - last < 120000) return false;
    sessionStorage.setItem(key, String(Date.now()));
  } catch {
    /* no storage: reload anyway */
  }
  try {
    if ("serviceWorker" in navigator) {
      const regs = await navigator.serviceWorker.getRegistrations();
      await Promise.all(regs.map((r) => r.unregister()));
    }
    if (window.caches) {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => !k.startsWith("medvr-")).map((k) => caches.delete(k)));
    }
  } catch {
    /* reload anyway */
  }
  window.location.reload();
  return true;
}
