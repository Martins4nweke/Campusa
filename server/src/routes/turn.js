import { Router } from "express";
import { ah } from "../lib/asyncRoute.js";

// Public (no auth) endpoint that hands the browser a short-lived TURN
// credential pair for WebRTC — without ever exposing the long-lived
// provider secret key that generates them. That key (e.g. Metered's
// "SECRET KEY", explicitly marked "never expose... in the front-end" on
// their own dashboard) stays here, server-side, in METERED_SECRET_KEY;
// this route calls the provider's REST API with it and forwards back
// only the resulting short-lived credentials, which are safe for any
// browser to see (see DEPLOYMENT.md "TURN relay").
//
// If no provider is configured (the common case for local dev / a
// deployment that hasn't set one up), this returns an empty list and
// every caller on the client falls back to STUN-only — exactly the
// same behavior as before TURN support existed at all.
export const turnRouter = Router();

const METERED_DOMAIN = process.env.METERED_DOMAIN; // e.g. "varsitor.metered.live" — no https://, no trailing slash
const METERED_SECRET_KEY = process.env.METERED_SECRET_KEY;

const CACHE_MS = 10 * 60 * 1000; // refetch at most every 10 minutes — Metered's credentials are valid far longer than that, this just keeps every browser's request from hitting their API directly
let cached = null; // { iceServers, expiresAt }

turnRouter.get("/turn-credentials", ah(async (_req, res) => {
  if (!METERED_DOMAIN || !METERED_SECRET_KEY) {
    res.json({ iceServers: [] });
    return;
  }
  if (cached && cached.expiresAt > Date.now()) {
    res.json({ iceServers: cached.iceServers });
    return;
  }
  try {
    const url = `https://${METERED_DOMAIN}/api/v1/turn/credentials?apiKey=${encodeURIComponent(METERED_SECRET_KEY)}`;
    const upstream = await fetch(url);
    if (!upstream.ok) throw new Error(`Metered returned ${upstream.status}`);
    // Metered's response is already a plain array of RTCIceServer
    // objects ({urls, username, credential}), the exact shape
    // RTCPeerConnection wants — passed straight through.
    const iceServers = await upstream.json();
    cached = { iceServers, expiresAt: Date.now() + CACHE_MS };
    res.json({ iceServers });
  } catch (err) {
    console.error("TURN credential fetch failed (falling back to STUN-only):", err.message);
    res.json({ iceServers: [] });
  }
}));
