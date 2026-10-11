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

export function installFriendlyNetworkErrors() {
  if (typeof window === "undefined" || typeof window.fetch !== "function" || window.fetch.__friendly) return;
  const original = window.fetch.bind(window);
  const wrapped = (...args) => original(...args).catch((err) => {
    throw friendlyMessage(err);
  });
  wrapped.__friendly = true;
  window.fetch = wrapped;
}

installFriendlyNetworkErrors();
