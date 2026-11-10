import { useEffect } from "react";
import { registerSW } from "virtual:pwa-register";

// Stage 84: Ossevia Study keeps its pages and, once downloaded, the 3D lab and models in the browser's own storage, so
// it opens and works without internet (the "Use without internet" page). That needs the service worker, which until
// now only Varsitor registered. A new version waits and is switched on when the person leaves the tab or is on a page
// other than the lab and a live lecture, so nobody is reloaded in the middle of the 3D lab.
export default function StudyServiceWorker() {
  useEffect(() => {
    let apply = null;
    let waiting = false;
    let timer = null;
    const busy = () => location.pathname === "/study/lab" || location.pathname.startsWith("/live/");
    const tryApply = (hidden) => {
      if (waiting && apply && (hidden || !busy()) && !(location.pathname.startsWith("/live/"))) apply(true);
    };
    try {
      apply = registerSW({
        immediate: true,
        onNeedRefresh() {
          waiting = true;
          tryApply(document.visibilityState === "hidden");
        },
        onRegisteredSW(_url, reg) {
          if (reg) timer = setInterval(() => reg.update().catch(() => {}), 10 * 60 * 1000);
        },
        onRegisterError() {
          /* unsupported or blocked: Study works online as before */
        },
      });
    } catch {
      /* service workers unavailable */
    }
    const onVis = () => tryApply(document.visibilityState === "hidden");
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (timer) clearInterval(timer);
    };
  }, []);
  return null;
}
