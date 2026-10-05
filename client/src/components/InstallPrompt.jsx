import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";

// "Install Varsitor" bar (2026-10-05). Chrome, Edge and Android offer to
// install the app through the browser's own prompt, which we hold back
// and show on a small bar; iPhone/iPad Safari has no such prompt, so we
// show the two-step "Share, then Add to Home Screen" hint instead.
// Never shown inside the installed app, on exam / lecture pages, or again
// for 30 days after "Not now".

const HIDE_ON = [/^\/session\//, /^\/lecture/, /^\/l\//, /^\/staff\/classroom\/(live|classic|meet)\//];
const KEY = "varsitor-install-dismissed";
const DAYS = 30;

function recentlyDismissed() {
  try {
    const t = Number(localStorage.getItem(KEY));
    return t && Date.now() - t < DAYS * 86400000;
  } catch {
    return false;
  }
}

function installed() {
  try {
    return window.matchMedia("(display-mode: standalone)").matches || window.navigator.standalone === true;
  } catch {
    return false;
  }
}

function isIos() {
  const ua = navigator.userAgent || "";
  const iPadOs = navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1;
  return (/iPhone|iPad|iPod/.test(ua) || iPadOs) && !/CriOS|FxiOS|EdgiOS/.test(ua);
}

export default function InstallPrompt() {
  const { pathname } = useLocation();
  const [deferred, setDeferred] = useState(null);
  const [ios, setIos] = useState(false);
  const [gone, setGone] = useState(true);

  useEffect(() => {
    if (installed() || recentlyDismissed()) return;
    setGone(false);
    setIos(isIos());
    const onPrompt = (e) => {
      e.preventDefault();
      setDeferred(e);
    };
    const onInstalled = () => {
      setDeferred(null);
      setGone(true);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);

  function dismiss() {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setGone(true);
  }

  async function install() {
    if (!deferred) return;
    deferred.prompt();
    try {
      await deferred.userChoice;
    } catch {
      /* ignore */
    }
    setDeferred(null);
    setGone(true);
  }

  if (gone || HIDE_ON.some((rx) => rx.test(pathname))) return null;
  if (!deferred && !ios) return null;

  return (
    <div className="install-bar" role="region" aria-label="Install Varsitor">
      <img src="/icons/icon-192.png" alt="" width="40" height="40" />
      <div className="install-text">
        <strong>Install Varsitor</strong>
        {deferred ? (
          <span>Open it like an app from your home screen or desktop.</span>
        ) : (
          <span>
            Tap <b>Share</b>, then <b>Add to Home Screen</b>.
          </span>
        )}
      </div>
      {deferred && (
        <button type="button" className="install-go" onClick={install}>
          Install
        </button>
      )}
      <button type="button" className="install-no" onClick={dismiss}>
        Not now
      </button>
    </div>
  );
}
