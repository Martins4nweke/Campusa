import { useEffect, useState } from "react";
import { useLocation } from "react-router-dom";
import { getToken } from "../lib/staffApi.js";
import { getStudentToken } from "../lib/studentApi.js";
import "./PushPrompt.css";

// Push notifications (2026-10-06). When someone is signed in and the browser
// supports it, a small bar at the top offers "Turn on". After they allow it
// once, this browser is registered quietly every time they sign in. Never
// shown on exam / lecture pages, and not again for 14 days after "Not now".
// Works on computers, Android, and iPhone/iPad once Varsitor is installed to
// the Home Screen (iOS 16.4+).

const BASE = import.meta.env.VITE_API_URL || "/api";
const HIDE_ON = [/^\/session\//, /^\/lecture/, /^\/l\//, /^\/staff\/classroom\/(live|classic|meet)\//];
const KEY = "varsitor-push-dismissed";
const DAYS = 14;

const supported = () =>
  typeof window !== "undefined" && "serviceWorker" in navigator && "PushManager" in window && "Notification" in window;

function recentlyDismissed() {
  try {
    const t = Number(localStorage.getItem(KEY));
    return !!t && Date.now() - t < DAYS * 86400000;
  } catch {
    return false;
  }
}

function toKey(b64) {
  const pad = "=".repeat((4 - (b64.length % 4)) % 4);
  const raw = atob((b64 + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

async function api(path, token, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) throw new Error(`push ${res.status}`);
  return res.json();
}

async function subscribe(token) {
  const { publicKey } = await fetch(`${BASE}/push/public-key`).then((r) => r.json());
  if (!publicKey) return false;
  const reg = await navigator.serviceWorker.ready;
  let sub = await reg.pushManager.getSubscription();
  if (!sub) sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: toKey(publicKey) });
  await api("/push/subscribe", token, { subscription: sub.toJSON() });
  return true;
}

export default function PushPrompt() {
  const { pathname } = useLocation();
  const [offer, setOffer] = useState(false);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState("");
  const token = getStudentToken() || getToken();
  const blocked = HIDE_ON.some((rx) => rx.test(pathname));

  useEffect(() => {
    let cancelled = false;
    if (!token || !supported() || blocked) {
      setOffer(false);
      return undefined;
    }
    (async () => {
      try {
        const { publicKey } = await fetch(`${BASE}/push/public-key`).then((r) => r.json());
        if (!publicKey || cancelled) return;
        if (Notification.permission === "granted") {
          const done = sessionStorage.getItem("varsitor-push-ok");
          if (done !== token.slice(-12)) {
            if (await subscribe(token)) sessionStorage.setItem("varsitor-push-ok", token.slice(-12));
          }
        } else if (Notification.permission === "default" && !recentlyDismissed()) {
          if (!cancelled) setOffer(true);
        }
      } catch {
        /* offline or not set up on the server: stay quiet */
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [token, blocked, pathname]);

  if (!offer || blocked) return null;

  async function turnOn() {
    setBusy(true);
    try {
      const result = await Notification.requestPermission();
      if (result === "granted") {
        await subscribe(token);
        sessionStorage.setItem("varsitor-push-ok", token.slice(-12));
        api("/push/test", token, {}).catch(() => {}); // a first notification, so they can see it works
        setNote("Notifications are on.");
        setTimeout(() => setOffer(false), 1800);
      } else {
        setOffer(false);
      }
    } catch {
      setNote("Could not turn notifications on. Try again later.");
    } finally {
      setBusy(false);
    }
  }

  function notNow() {
    try {
      localStorage.setItem(KEY, String(Date.now()));
    } catch {
      /* ignore */
    }
    setOffer(false);
  }

  return (
    <div className="push-bar" role="dialog" aria-label="Notifications">
      <div className="push-text">
        <strong>{note || "Turn on notifications?"}</strong>
        {!note && <span>Get alerts for live lectures, announcements, messages, exams and results.</span>}
      </div>
      {!note && (
        <>
          <button className="push-go" onClick={turnOn} disabled={busy}>
            {busy ? "…" : "Turn on"}
          </button>
          <button className="push-no" onClick={notNow}>
            Not now
          </button>
        </>
      )}
    </div>
  );
}
