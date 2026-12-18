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
    const r = await pool.query("SELECT id, name, short_name, logo_key, brand_tagline, brand_primary, brand_accent, brand_content FROM institutions WHERE lower(short_name) = lower($1) LIMIT 1", [short]);
    const inst = r.rows[0];
    res.set("Cache-Control", "public, max-age=300");
    if (!inst) return res.json({ found: false });
    res.json(brandJson(inst));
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
      "SELECT id, name, short_name, logo_key, brand_tagline, brand_primary, brand_accent, brand_content FROM institutions WHERE email_domain IS NOT NULL AND lower(email_domain) = $1 LIMIT 2",
      [domain]
    );
    if (r.rowCount !== 1) return res.json({ found: false });
    const inst = r.rows[0];
    res.json(brandJson(inst));
  } catch (err) {
    console.error("Login brand by domain: could not load:", err.message);
    res.json({ found: false });
  }
});

// College address (2026-12-18): the college is recognised from the web address typed.
// gateway.campusa.co.za -> the college whose short name is "gateway"; portal.college.edu.za -> the college
// that has that address saved as custom_domain. TENANT_ROOT_DOMAINS (comma-separated) lists our own root
// addresses; it defaults to campusa.co.za.
const HEX6 = /^#[0-9a-fA-F]{6}$/;
const BRAND_COLS = "id, name, short_name, logo_key, brand_tagline, brand_primary, brand_accent, brand_content";
// Colours are only passed on when they are a plain #rrggbb, because the browser puts them into a style.
function brandJson(inst) {
  return {
    found: true,
    name: inst.name,
    shortName: inst.short_name,
    logoPath: logoPath(inst.id, inst.logo_key),
    tagline: inst.brand_tagline || "",
    primary: HEX6.test(inst.brand_primary || "") ? inst.brand_primary : "",
    accent: HEX6.test(inst.brand_accent || "") ? inst.brand_accent : "",
    content: cleanContent(inst.brand_content),
  };
}
function tenantRoots() {
  return (process.env.TENANT_ROOT_DOMAINS || "campusa.co.za").split(",").map((s) => s.trim().toLowerCase()).filter(Boolean);
}
logoRouter.get("/login-brand-host/:host", async (req, res) => {
  try {
    const host = String(req.params.host || "").trim().toLowerCase().replace(/:\d+$/, "").slice(0, 200);
    res.set("Cache-Control", "public, max-age=300");
    if (!/^[a-z0-9.-]+\.[a-z]{2,}$/.test(host)) return res.json({ found: false });
    let r = await pool.query(
      `SELECT ${BRAND_COLS} FROM institutions WHERE custom_domain IS NOT NULL AND lower(custom_domain) = $1 LIMIT 1`, [host]);
    if (!r.rows[0]) {
      for (const root of tenantRoots()) {
        if (!host.endsWith("." + root)) continue;
        const label = host.slice(0, -(root.length + 1));
        if (/^[a-z0-9-]{2,40}$/.test(label)) {
          r = await pool.query(`SELECT ${BRAND_COLS} FROM institutions WHERE lower(short_name) = $1 LIMIT 1`, [label]);
        }
        break;
      }
    }
    res.json(r.rows[0] ? brandJson(r.rows[0]) : { found: false });
  } catch (err) {
    console.error("Login brand by host: could not load:", err.message);
    res.json({ found: false });
  }
});

// College front page content (2026-12-18): plain text only, trimmed and length-limited, so a bad entry cannot break the page.
function cleanText(v, n = 300) {
  return typeof v === "string" ? v.trim().slice(0, n) : "";
}
function cleanContent(c) {
  if (!c || typeof c !== "object") return {};
  const out = {};
  for (const [k, n] of [["location", 80], ["headline", 120], ["intro", 300], ["programmesBlurb", 160], ["applyBlurb", 160], ["feesBlurb", 160], ["feesText", 600], ["requirementsText", 300]]) {
    const v = cleanText(c[k], n);
    if (v) out[k] = v;
  }
  const site = cleanText(c.website, 200);
  if (/^https?:\/\/[^\s<>"]+$/i.test(site)) out.website = site;
  out.programmes = (Array.isArray(c.programmes) ? c.programmes : []).slice(0, 12).map((p) => ({
    name: cleanText(p && p.name, 80),
    detail: cleanText(p && p.detail, 120),
    items: (Array.isArray(p && p.items) ? p.items : []).slice(0, 40).map((i) => cleanText(i, 100)).filter(Boolean),
  })).filter((p) => p.name);
  const k = c.contact && typeof c.contact === "object" ? c.contact : {};
  const email = cleanText(k.email, 120);
  out.contact = {
    address: cleanText(k.address, 200),
    phones: (Array.isArray(k.phones) ? k.phones : []).slice(0, 4).map((p) => cleanText(p, 30)).filter((p) => /^[+0-9 ()-]{6,30}$/.test(p)),
    whatsapp: /^[+0-9 ()-]{6,30}$/.test(cleanText(k.whatsapp, 30)) ? cleanText(k.whatsapp, 30) : "",
    email: /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(email) ? email : "",
  };
  return out;
}

// College directory (2026-12-18): the colleges listed on campusa.co.za, searchable by name, city, province or
// programme. Only colleges with is_listed = true appear, and only public front-page information is returned.
logoRouter.get("/directory", async (req, res) => {
  res.set("Cache-Control", "public, max-age=60");
  try {
    const q = String(req.query.q || "").trim().toLowerCase().slice(0, 60);
    const province = String(req.query.province || "").trim().toLowerCase().slice(0, 40);
    const r = await pool.query(
      "SELECT " + BRAND_COLS + ", city, province FROM institutions WHERE is_listed = true AND short_name IS NOT NULL ORDER BY name LIMIT 500"
    );
    const root = tenantRoots()[0] || "campusa.co.za";
    let list = r.rows.map((inst) => {
      const b = brandJson(inst);
      return {
        name: b.name,
        shortName: b.shortName,
        logoPath: b.logoPath,
        tagline: b.tagline,
        primary: b.primary,
        accent: b.accent,
        city: cleanText(inst.city, 60),
        province: cleanText(inst.province, 40),
        programmes: (b.content.programmes || []).map((p) => p.name).slice(0, 4),
        allProgrammes: (b.content.programmes || []).map((p) => p.name),
        url: "https://" + String(b.shortName).toLowerCase() + "." + root,
      };
    });
    if (province) list = list.filter((c) => c.province.toLowerCase() === province);
    if (q) {
      list = list.filter((c) =>
        [c.name, c.shortName, c.city, c.province, c.tagline, ...c.allProgrammes].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }
    res.json({ colleges: list.slice(0, 60).map(({ allProgrammes, ...rest }) => rest) });
  } catch (err) {
    console.error("Directory: could not load:", err.message);
    res.json({ colleges: [] });
  }
});
