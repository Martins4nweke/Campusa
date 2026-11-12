import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { registerSW } from "virtual:pwa-register";
import { isOutdated, reloadToNewest } from "../lib/appVersion";

// Keeps the app up to date without anyone opening DevTools (2026-10-04).
//
// A new version is downloaded in the background and waits. It is switched
// on only when it is safe:
//  - never on an exam, a live lecture or a lecture recording page (the
//    page is left alone, no banner either, until the person leaves it);
//  - when the person moves to another page (the page loads anyway);
//  - when they switch to another tab or minimise the browser;
//  - or when they press "Update now" on the small bar at the bottom.
// It never reloads while someone is typing on a normal page.

const PROTECTED = [
  /^\/session\//, // exam: device check, consent, exam room
  /^\/lecture/, // student lecture pages
  /^\/l\//, // lecture join link
  /^\/staff\/classroom\/(live|classic|meet)\//, // staff teaching
];
const isProtected = (path) => PROTECTED.some((rx) => rx.test(path));
// A student opening a lecture link (often straight from the home-screen app) would otherwise keep an old
// version for the whole lecture. Right after the page opens, before the lecture has really started for
// them, switching is harmless, so a new version found in the first 20 seconds is switched on at once.
const JOIN_PAGES = [/^\/lecture/, /^\/l\//];
const LOADED_AT = Date.now();
const justOpenedLecture = (path) => JOIN_PAGES.some((rx) => rx.test(path)) && Date.now() - LOADED_AT < 20000;
// Stage 84b: the same "just opened" moment also counts when the app opens or comes back to the screen (a phone
// unlocked, a home-screen app reopened). In the first 20 seconds, on a page that is not an exam or a lecture and with
// nobody typing, a waiting version is switched on at once, so a phone cannot stay on an old version for days.
let RESUMED_AT = Date.now();
const typing = () => {
  const a = document.activeElement;
  return !!a && (a.tagName === "INPUT" || a.tagName === "TEXTAREA" || a.tagName === "SELECT" || a.isContentEditable);
};
const justOpened = (path) => !isProtected(path) && Date.now() - Math.max(LOADED_AT, RESUMED_AT) < 20000 && !typing();

const CHECK_EVERY_MS = 10 * 60 * 1000;

// Stage 98: the page also compares its own build with the server's (/version.json) when it opens and whenever it
// comes back on the screen. A phone freezes a hidden page, so the reload asked for while the app was hidden could be
// lost: the new version was installed but the old page stayed in front, and the app believed it was up to date, so a
// phone could show old screens for days. Now, back on the screen with a newer version on the server: on a page that is
// not an exam or a lecture and with nobody typing, the newest version loads at once; otherwise the bar offers it (and
// it loads as soon as the person moves to another page).

export default function UpdateWatcher() {
  const { pathname } = useLocation();
  const [waiting, setWaiting] = useState(false);
  // This page's version is no longer on the server (updated during a lecture): parts that load on demand fail.
  const [stale, setStale] = useState(false);
  useEffect(() => {
    // Outside a lecture or exam, reload at once (once a minute at most, so a real outage cannot loop);
    // in a lecture or exam, offer the reload on the bar instead.
    const on = () => {
      if (!isProtected(pathRef.current)) {
        try {
          const last = Number(sessionStorage.getItem("varsitor_stale_reload") || 0);
          if (Date.now() - last > 60000) {
            sessionStorage.setItem("varsitor_stale_reload", String(Date.now()));
            updateNow();
            return;
          }
        } catch {
          /* no storage: show the bar */
        }
      }
      setStale(true);
    };
    window.addEventListener("varsitor:stale", on);
    window.addEventListener("vite:preloadError", on);
    return () => {
      window.removeEventListener("varsitor:stale", on);
      window.removeEventListener("vite:preloadError", on);
    };
  }, []);
  const apply = useRef(null);
  const regRef = useRef(null);
  const pathRef = useRef(pathname);
  const waitingRef = useRef(false);

  useEffect(() => {
    let timer = null;
    try {
      apply.current = registerSW({
        immediate: true,
        onNeedRefresh() {
          waitingRef.current = true;
          setWaiting(true);
          if ((justOpenedLecture(pathRef.current) || justOpened(pathRef.current)) && apply.current) apply.current(true);
        },
        onRegisteredSW(_url, reg) {
          regRef.current = reg || null;
          if (reg) timer = setInterval(() => reg.update().catch(() => {}), CHECK_EVERY_MS);
        },
        onRegisterError() {
          /* offline or unsupported - nothing to do */
        },
      });
    } catch {
      /* service workers unavailable */
    }

    const checkNow = () => {
      if (document.visibilityState === "visible" && regRef.current) regRef.current.update().catch(() => {});
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") {
        // Tab left: a good moment to switch, unless it is an exam/lecture.
        if (waitingRef.current && !isProtected(pathRef.current) && apply.current) apply.current(true);
      } else {
        RESUMED_AT = Date.now();
        // back on the screen: a version already waiting is switched on now (safe pages only), else look for a new one
        if (waitingRef.current && justOpened(pathRef.current) && apply.current) apply.current(true);
        else checkNow();
      }
    };
    document.addEventListener("visibilitychange", onVisibility);

    // stage 98: the version check (see above)
    const checkVersion = async (mayReload) => {
      if (document.visibilityState !== "visible") return;
      if (!(await isOutdated())) return;
      waitingRef.current = true;
      setWaiting(true);
      if (mayReload && !isProtected(pathRef.current) && !typing()) reloadToNewest("varsitor_version_reload");
    };
    const onShow = () => {
      if (document.visibilityState === "visible") checkVersion(true);
    };
    document.addEventListener("visibilitychange", onShow);
    window.addEventListener("pageshow", onShow); // a page brought back from the browser's back-forward memory
    const first = setTimeout(() => checkVersion(true), 3000);
    const every = setInterval(() => checkVersion(false), CHECK_EVERY_MS); // while in use: the bar only, never a reload
    return () => {
      if (timer) clearInterval(timer);
      clearTimeout(first);
      clearInterval(every);
      document.removeEventListener("visibilitychange", onVisibility);
      document.removeEventListener("visibilitychange", onShow);
      window.removeEventListener("pageshow", onShow);
    };
  }, []);

  // Moving to another page while an update is waiting: switch now.
  useEffect(() => {
    const changed = pathRef.current !== pathname;
    pathRef.current = pathname;
    // stage 98: updateNow, not only the service worker's hand-over, which does nothing when the new version is already
    // installed and only this page is old (found by the version check)
    if (changed && waitingRef.current && !isProtected(pathname)) updateNow();
  }, [pathname]);

  // "Update now": ask the waiting version to take over (it reloads the page
  // itself). If nothing has happened after 1.5 seconds - for example another
  // open window already switched, or the waiting version is stuck - clear
  // the saved copy of the site and reload so the newest version loads. This
  // does not touch saved exam answers or sign-ins.
  function updateNow() {
    try {
      if (apply.current) apply.current(true);
    } catch {
      /* fall through to the reload below */
    }
    setTimeout(async () => {
      try {
        if ("serviceWorker" in navigator) {
          const regs = await navigator.serviceWorker.getRegistrations();
          await Promise.all(regs.map((r) => r.unregister()));
        }
        if (window.caches) {
          // stage 84b: the 3D models saved for use without internet (medvr-*) are kept
          const keys = await caches.keys();
          await Promise.all(keys.filter((k) => !k.startsWith("medvr-")).map((k) => caches.delete(k)));
        }
      } catch {
        /* reload anyway */
      }
      window.location.reload();
    }, 1500);
  }

  if (stale) {
    // Shown on every page, lectures included: the page cannot open the 3D lab or a PDF until it reloads.
    return (
      <div className="update-bar" role="alert">
        <span>Varsitor was updated while this page was open. Reload to open the 3D lab and documents{isProtected(pathname) ? " (you will rejoin the lecture)" : ""}.</span>
        <button type="button" onClick={updateNow}>
          Reload now
        </button>
      </div>
    );
  }
  if (!waiting || isProtected(pathname)) return null;
  return (
    <div className="update-bar" role="status">
      <span>A new version of Varsitor is ready.</span>
      <button type="button" onClick={updateNow}>
        Update now
      </button>
    </div>
  );
}
