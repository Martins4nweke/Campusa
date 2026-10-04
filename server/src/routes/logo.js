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

// Login-page branding (2026-10-04): a university's name and logo by its
// short name, for the staff/student login pages once they know which
// university it is (a ?u= link, a remembered sign-in, or the student's
// typed institution). Public information, like the logo itself.
logoRouter.get("/login-brand/:short", async (req, res) => {
  try {
    const short = String(req.params.short || "").trim().slice(0, 40);
    if (!/^[A-Za-z0-9_-]{2,40}$/.test(short)) return res.json({ found: false });
    const r = await pool.query("SELECT id, name, short_name, logo_key FROM institutions WHERE lower(short_name) = lower($1) LIMIT 1", [short]);
    const inst = r.rows[0];
    res.set("Cache-Control", "public, max-age=300");
    if (!inst) return res.json({ found: false });
    res.json({ found: true, name: inst.name, shortName: inst.short_name, logoPath: logoPath(inst.id, inst.logo_key) });
  } catch (err) {
    console.error("Login brand: could not load:", err.message);
    res.json({ found: false });
  }
});

// Same, by staff email domain (2026-10-04): the university whose official
// email domain (institutions.email_domain - the one staff sign-up already
// matches on) is this one. Only when exactly one university uses it, and
// never for public mail providers. Says nothing about whether any
// particular email address has an account.
const PUBLIC_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com", "rocketmail.com", "outlook.com",
  "hotmail.com", "live.com", "msn.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com",
  "mail.com", "gmx.com", "zoho.com", "yandex.com",
]);
logoRouter.get("/login-brand-domain/:domain", async (req, res) => {
  try {
    const domain = String(req.params.domain || "").trim().toLowerCase().slice(0, 120);
    res.set("Cache-Control", "public, max-age=300");
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(domain) || PUBLIC_MAIL.has(domain)) return res.json({ found: false });
    const r = await pool.query(
      "SELECT id, name, short_name, logo_key FROM institutions WHERE email_domain IS NOT NULL AND lower(email_domain) = $1 LIMIT 2",
      [domain]
    );
    if (r.rowCount !== 1) return res.json({ found: false });
    const inst = r.rows[0];
    res.json({ found: true, name: inst.name, shortName: inst.short_name, logoPath: logoPath(inst.id, inst.logo_key) });
  } catch (err) {
    console.error("Login brand by domain: could not load:", err.message);
    res.json({ found: false });
  }
});
