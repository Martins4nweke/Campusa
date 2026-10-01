// University logo image (2026-09-29 speed fix). The logo used to be a
// short-lived signed Supabase link fetched on every page — a new URL each
// time, so the browser could never reuse the image, and a slow or expired
// link showed as a broken picture. Now the platform serves the logo
// itself: bytes are kept in memory after the first request, and the URL
// carries a version (?v=) that only changes when the logo is replaced, so
// browsers cache it for a year. A logo is public information (it is on
// the public application page), so no sign-in is needed.
import { Router } from "express";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { institutionAssets } from "../lib/storage.js";

export const logoRouter = Router();

const bytesCache = new Map(); // logo_key -> { buf, type }

export function logoVersion(key) {
  return crypto.createHash("sha1").update(String(key)).digest("hex").slice(0, 12);
}

// Path (relative to the API base) the client puts in <img src>.
export function logoPath(institutionId, key) {
  return key ? `/logo/${institutionId}?v=${logoVersion(key)}` : null;
}

function typeFor(key) {
  const k = String(key).toLowerCase();
  if (k.endsWith(".png")) return "image/png";
  if (k.endsWith(".jpg") || k.endsWith(".jpeg")) return "image/jpeg";
  if (k.endsWith(".svg")) return "image/svg+xml";
  if (k.endsWith(".webp")) return "image/webp";
  return "application/octet-stream";
}

logoRouter.get("/logo/:institutionId", async (req, res) => {
  try {
    if (!/^[0-9a-f-]{36}$/i.test(req.params.institutionId)) return res.status(404).end();
    const r = await pool.query("SELECT logo_key FROM institutions WHERE id = $1", [req.params.institutionId]);
    const key = r.rows[0]?.logo_key;
    if (!key) return res.status(404).end();
    let hit = bytesCache.get(key);
    if (!hit) {
      const buf = await institutionAssets.downloadObject(key);
      hit = { buf, type: typeFor(key) };
      if (bytesCache.size > 200) bytesCache.clear();
      bytesCache.set(key, hit);
    }
    const versioned = req.query.v === logoVersion(key);
    res.set("Content-Type", hit.type);
    res.set("Cache-Control", versioned ? "public, max-age=31536000, immutable" : "public, max-age=300");
    res.set("Cross-Origin-Resource-Policy", "cross-origin");
    res.send(hit.buf);
  } catch (err) {
    console.error("Logo: could not load:", err.message);
    res.status(404).end();
  }
});
