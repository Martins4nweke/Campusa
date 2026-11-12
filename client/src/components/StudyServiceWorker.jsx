import { useEffect, useState } from "react";
import { registerSW } from "virtual:pwa-register";
import { isOutdated, reloadToNewest } from "../lib/appVersion";

// Stage 84: Ossevia Study keeps its pages and, once downloaded, the 3D lab and models in the browser's own storage, so
// it opens and works without internet (the "Use without internet" page). That needs the service worker, which until
// now only Varsitor registered. A new version waits and is switched on when the person leaves the tab or is on a page
// other than the lab and a live lecture (and, from 84b, whenever the app comes back to the screen), so nobody is reloaded in the middle of the 3D lab.
//
// Stage 98: the page also compares its own build with the server's (/version.json) when it opens and whenever it comes
// back on the screen (see src/lib/appVersion.js): a phone freezes a hidden page, so the reload asked for while it was
// hidden could be lost and the phone kept showing the old version. Newer version on the server: on a page other than
// the 3D lab and a live lecture, with nobody typing, it loads at once; in the lab, a small bar offers it.
export default function StudyServiceWorker() {
  const [newer, setNewer] = useState(false);
  useEffect(() => {
    let apply = null;
    let waiting = false;
    let timer = null;
    let reg = null;
    const busy = () => location.pathname === "/study/lab" || location.pathname.startsWith("/live/");
    const typing = () => {
      const a = document.activeElement;
      return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
    };
    const tryApply = (hidden) => {
      if (waiting && apply && (hidden || (!busy() && !typing())) && !(location.pathname.startsWith("/live/"))) apply(true);
    };
    try {
      apply = registerSW({
        immediate: true,
        onNeedRefresh() {
          waiting = true;
          tryApply(document.visibilityState === "hidden");
        },
        onRegisteredSW(_url, r) {
          reg = r || null;
          if (reg) timer = setInterval(() => reg.update().catch(() => {}), 10 * 60 * 1000);
        },
        onRegisterError() {
          /* unsupported or blocked: Study works online as before */
        },
      });
    } catch {
      /* service workers unavailable */
    }
    // stage 98: the version check
    const checkVersion = async (mayReload) => {
      if (document.visibilityState !== "visible") return;
      if (!(await isOutdated())) return;
      if (mayReload && !busy() && !typing() && (await reloadToNewest("ossevia_version_reload"))) return;
      if (!location.pathname.startsWith("/live/")) setNewer(true);
    };
    // stage 84b: back on the screen (a phone unlocked, the app reopened): look for a new version at once, and switch
    // on one that is waiting unless this is the 3D lab, a live lecture or someone typing
    const onVis = () => {
      const hidden = document.visibilityState === "hidden";
      if (!hidden && reg) reg.update().catch(() => {});
      tryApply(hidden);
      if (!hidden) checkVersion(true);
    };
    const onShow = () => checkVersion(true);
    // stage 98b: a part of the app could not be loaded (the page is older than the server): load the newest version,
    // except in a live lecture
    const onPreload = () => {
      if (!location.pathname.startsWith("/live/")) reloadToNewest("ossevia_lab_reload");
    };
    window.addEventListener("vite:preloadError", onPreload);
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("pageshow", onShow);
    const first = setTimeout(() => checkVersion(true), 3000);
    const every = setInterval(() => checkVersion(false), 10 * 60 * 1000);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("pageshow", onShow);
      window.removeEventListener("vite:preloadError", onPreload);
      clearTimeout(first);
      clearInterval(every);
      if (timer) clearInterval(timer);
    };
  }, []);
  if (!newer) return null;
  return (
    <div
      role="status"
      style={{
        position: "fixed",
        left: 12,
        right: 12,
        bottom: 12,
        zIndex: 2000,
        display: "flex",
        alignItems: "center",
        gap: 10,
        flexWrap: "wrap",
        justifyContent: "center",
        padding: "10px 14px",
        borderRadius: 12,
        background: "#0f172a",
        color: "#fff",
        fontSize: 14,
        boxShadow: "0 6px 24px rgba(0,0,0,.25)",
      }}
    >
      <span>A new version of Ossevia is ready.</span>
      <button
        type="button"
        onClick={() => {
          try {
            sessionStorage.removeItem("ossevia_version_reload");
          } catch {
            /* reload anyway */
          }
          reloadToNewest("ossevia_version_reload");
        }}
        style={{ border: "none", borderRadius: 8, padding: "6px 12px", background: "#fff", color: "#0f172a", fontWeight: 600, cursor: "pointer" }}
      >
        Update now
      </button>
      <button
        type="button"
        onClick={() => setNewer(false)}
        aria-label="Later"
        style={{ border: "1px solid rgba(255,255,255,.4)", borderRadius: 8, padding: "6px 10px", background: "transparent", color: "#fff", cursor: "pointer" }}
      >
        Later
      </button>
    </div>
  );
}
