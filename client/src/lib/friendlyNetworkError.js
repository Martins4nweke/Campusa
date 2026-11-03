// Plain-language message for "no connection" (2026-10-11).
//
// When a request cannot reach the server at all (no internet, Wi-Fi dropped,
// server restarting) the browser throws a TypeError whose message is its own
// jargon: "Failed to fetch" (Chrome / Edge), "Load failed" (Safari),
// "NetworkError when attempting to fetch resource." (Firefox). People saw that
// text on screen. This wraps window.fetch once, so every call in the app is
// covered, and swaps only the MESSAGE. The error is still the same TypeError,
// so the code that checks `err instanceof TypeError` (offline queue, role
// cache, etc.) behaves exactly as before. Real server answers (4xx / 5xx) and
// timeouts are untouched.
export const NETWORK_MESSAGE = "Can't reach Varsitor. Check your internet connection and try again.";

const JARGON = /^(failed to fetch|load failed|networkerror when attempting to fetch resource\.?|network request failed|fetch failed)$/i;

export function friendlyMessage(err) {
  if (err instanceof TypeError && JARGON.test(String(err.message || "").trim())) {
    try {
      err.message = NETWORK_MESSAGE;
    } catch {
      /* message not writable: leave the original */
    }
  }
  return err;
}

// A sleeping server (Render's free plan) can take up to a minute to wake. When the very first try cannot connect,
// show a friendly "waking up" card with a countdown and try again by itself, instead of an error.
const API_BASE = import.meta.env.VITE_API_URL || "/api";
const NO_WAKE = /\/(session|answer|violation|proctor)\//i; // exam calls have their own offline queue
const WAKE_SECONDS = 90;
const URL_OF = (input) => (typeof input === "string" ? input : (input && input.url) || "");
let waking = null;

function showWakeCard(text) {
  let el = document.getElementById("varsitor-wake");
  if (!el) {
    el = document.createElement("div");
    el.id = "varsitor-wake";
    el.setAttribute("role", "status");
    el.setAttribute("aria-live", "polite");
    el.style.cssText = "position:fixed;left:50%;bottom:20px;transform:translateX(-50%);z-index:99999;max-width:min(92vw,420px);background:#1f3a30;color:#fff;border-radius:14px;padding:14px 18px;box-shadow:0 8px 30px rgba(0,0,0,.25);font:15px/1.4 system-ui,sans-serif;text-align:center";
    document.body.appendChild(el);
  }
  el.innerHTML = text;
}
function hideWakeCard() {
  const el = document.getElementById("varsitor-wake");
  if (el) el.remove();
}
// Resolves { ok, wasDown }: ok when the server answers its health check within 90 seconds.
function wakeServer(original) {
  if (waking) return waking;
  waking = (async () => {
    const started = Date.now();
    let wasDown = false;
    let tries = 0;
    for (;;) {
      tries += 1;
      try {
        const ctl = new AbortController();
        const t = setTimeout(() => ctl.abort(), 8000);
        const r = await original(`${API_BASE}/health`, { signal: ctl.signal, cache: "no-store" });
        clearTimeout(t);
        if (r && r.status < 500) {
          hideWakeCard();
          return { ok: true, wasDown };
        }
      } catch {
        /* still waking */
      }
      if (tries === 1) wasDown = true;
      const spent = Math.round((Date.now() - started) / 1000);
      if (spent >= WAKE_SECONDS) {
        hideWakeCard();
        return { ok: false, wasDown };
      }
      let left = 3;
      while (left > 0) {
        showWakeCard(`<strong>Waking up Varsitor...</strong><br>The server was asleep. This can take up to a minute.<br>Trying again in ${left} s (${spent} s so far)`);
        await new Promise((ok) => setTimeout(ok, 1000));
        left -= 1;
      }
    }
  })().finally(() => {
    waking = null;
  });
  return waking;
}

export function installFriendlyNetworkErrors() {
  if (typeof window === "undefined" || typeof window.fetch !== "function" || window.fetch.__friendly) return;
  const original = window.fetch.bind(window);
  const wrapped = async (input, init) => {
    try {
      return await original(input, init);
    } catch (err) {
      const url = URL_OF(input);
      const method = String((init && init.method) || (input && input.method) || "GET").toUpperCase();
      const worth = err instanceof TypeError && url.startsWith(API_BASE) && !url.startsWith(`${API_BASE}/health`) && !NO_WAKE.test(url) && !/^\/?api\/join(\?|$)/.test(url.replace(API_BASE, "api")) && navigator.onLine !== false && !(init && init.signal && init.signal.aborted);
      if (!worth) throw friendlyMessage(err);
      const woke = await wakeServer(original);
      // Retry a read always. Retry a write only when the server was truly down, so nothing is saved twice.
      if (woke.ok && (method === "GET" || method === "HEAD" || woke.wasDown)) return original(input, init);
      throw friendlyMessage(err);
    }
  };
  wrapped.__friendly = true;
  window.fetch = wrapped;
}

installFriendlyNetworkErrors();
