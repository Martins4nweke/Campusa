import { useEffect } from "react";
import { registerSW } from "virtual:pwa-register";

// Stage 84: Ossevia Study keeps its pages and, once downloaded, the 3D lab and models in the browser's own storage, so
// it opens and works without internet (the "Use without internet" page). That needs the service worker, which until
// now only Varsitor registered. A new version waits and is switched on when the person leaves the tab or is on a page
// other than the lab and a live lecture (and, from 84b, whenever the app comes back to the screen), so nobody is reloaded in the middle of the 3D lab.
export default function StudyServiceWorker() {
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
    // stage 84b: back on the screen (a phone unlocked, the app reopened): look for a new version at once, and switch
    // on one that is waiting unless this is the 3D lab, a live lecture or someone typing
    const onVis = () => {
      const hidden = document.visibilityState === "hidden";
      if (!hidden && reg) reg.update().catch(() => {});
      tryApply(hidden);
    };
    document.addEventListener("visibilitychange", onVis);
    return () => {
      document.removeEventListener("visibilitychange", onVis);
      if (timer) clearInterval(timer);
    };
  }, []);
  return null;
}
