// Shared WebRTC/signaling config for the student (answering side), the
// examiner (watching side), and Classroom's live lecture broadcast.
//
// STUN-only by default: fine for two browsers on the same open network
// (what local testing looks like), but a peer-to-peer connection can
// silently fail to establish behind a restrictive or symmetric NAT — not
// uncommon on campus wifi. That's what a TURN relay is for: a real
// server both browsers can reach that relays the media when a direct
// path can't be found.
export const RTC_CONFIG = {
  iceServers: [
    { urls: "stun:stun.l.google.com:19302" },
    { urls: "stun:stun1.l.google.com:19302" },
  ],
};

// TURN credentials are fetched from OUR OWN server (server/src/routes/
// turn.js) rather than baked into this client bundle. This matters:
// providers like Metered issue a long-lived secret key that's meant to
// stay server-side (their own dashboard says so directly) and used to
// mint short-lived TURN credentials on request — putting that secret in
// a Vite env var would ship it straight into the public JS bundle for
// anyone to read. So the server holds the secret and this just asks it
// for a fresh (safe-to-expose) credential pair each session — see
// DEPLOYMENT.md "TURN relay" for how to configure the server side.
let turnServersPromise = null;

async function fetchTurnServers() {
  try {
    const apiUrl = import.meta.env.VITE_API_URL || "/api";
    const origin = apiUrl.replace(/\/+$/, "");
    const res = await fetch(`${origin}/turn-credentials`);
    if (!res.ok) return [];
    const data = await res.json();
    return Array.isArray(data.iceServers) ? data.iceServers : [];
  } catch {
    return []; // network hiccup, server not configured, etc. — fail open to STUN-only rather than breaking the call
  }
}

// Returns the full iceServers list to hand an RTCPeerConnection: STUN
// (always available, no network round-trip) plus TURN (if the server
// has a provider configured — an empty list otherwise, same as if this
// didn't exist). Cached for the page's lifetime, so this is one fetch
// per tab, not one per peer connection, even across many calls.
export async function getIceServers() {
  if (!turnServersPromise) turnServersPromise = fetchTurnServers();
  const turnServers = await turnServersPromise;
  return [...RTC_CONFIG.iceServers, ...turnServers];
}

export function openSignalingSocket() {
  const apiUrl = import.meta.env.VITE_API_URL;
  if (apiUrl) {
    // Production: derive the signaling origin from the same VITE_API_URL
    // api.js/examinerApi.js use for REST calls. VITE_API_URL includes the
    // "/api" path (e.g. "https://invigil-server.onrender.com/api"), but
    // the signaling relay is mounted at plain "/ws" on the server root
    // (see server/src/ws/signaling.js), not under "/api" — so a trailing
    // "/api" is stripped before converting http(s):// to ws(s)://.
    const origin = apiUrl.replace(/\/api\/?$/, "").replace(/\/+$/, "");
    const wsOrigin = origin.replace(/^http/i, "ws");
    return new WebSocket(`${wsOrigin}/ws`);
  }
  // Local dev fallback: same-origin through the Vite proxy.
  const proto = window.location.protocol === "https:" ? "wss" : "ws";
  return new WebSocket(`${proto}://${window.location.host}/ws`);
}
