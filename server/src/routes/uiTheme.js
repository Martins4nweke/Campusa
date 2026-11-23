// Look and feel (2026-11-23). Three looks: "a" Academic editorial (forest green, serif headlines; the default),
// "b" Modern SaaS (cool blue, compact), "c" Immersive learning (dark sidebar and top bar, light content pages).
// The platform admin sets the default for everyone; an institution admin can choose its own look, which then
// stays whatever the default becomes. Every page asks GET /ui-theme once (with its sign-in if it has one).
import { Router } from "express";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin, requireInstitutionCoordinator } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";

export const uiThemeRouter = Router();
const THEMES = ["a", "b", "c"];
const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";

let ready = null;
function ensure() {
  if (!ready) {
    ready = (async () => {
      await pool.query("CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS ui_theme TEXT CHECK (ui_theme IN ('a', 'b', 'c'))");
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

async function platformDefault() {
  await ensure();
  const v = (await pool.query("SELECT value FROM platform_settings WHERE key = 'ui_theme'")).rows[0]?.value;
  return THEMES.includes(v) ? v : "a";
}

// The look for whoever is asking: their institution's own choice, else the platform default.
uiThemeRouter.get(
  "/ui-theme",
  ah(async (req, res) => {
    const def = await platformDefault();
    let institutionId = null;
    const h = req.headers.authorization || "";
    if (h.startsWith("Bearer ")) {
      try {
        institutionId = jwt.verify(h.slice(7), SECRET).institutionId || null;
      } catch {
        /* signed out or expired: the default */
      }
    }
    let own = null;
    if (institutionId) own = (await pool.query("SELECT ui_theme FROM institutions WHERE id = $1", [institutionId])).rows[0]?.ui_theme || null;
    res.set("Cache-Control", "no-store");
    res.json({ theme: own || def, platformDefault: def, institutionTheme: own });
  })
);

uiThemeRouter.get(
  "/platform-admin/ui-theme",
  requireStaff,
  requirePlatformAdmin,
  ah(async (req, res) => {
    const def = await platformDefault();
    const own = await pool.query("SELECT ui_theme, count(*)::int AS n FROM institutions WHERE ui_theme IS NOT NULL GROUP BY ui_theme");
    res.json({ theme: def, overrides: own.rows.reduce((a, r) => ((a[r.ui_theme] = r.n), a), {}) });
  })
);
uiThemeRouter.put(
  "/platform-admin/ui-theme",
  requireStaff,
  requirePlatformAdmin,
  ah(async (req, res) => {
    const t = req.body?.theme;
    if (!THEMES.includes(t)) return res.status(400).json({ error: "Choose A, B or C." });
    await ensure();
    await pool.query(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES ('ui_theme', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`,
      [JSON.stringify(t)]
    );
    res.json({ theme: t });
  })
);

uiThemeRouter.get(
  "/institution-admin/ui-theme",
  requireStaff,
  requireInstitutionCoordinator,
  ah(async (req, res) => {
    const def = await platformDefault();
    const own = (await pool.query("SELECT ui_theme FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0]?.ui_theme || null;
    res.json({ theme: own, platformDefault: def });
  })
);
uiThemeRouter.put(
  "/institution-admin/ui-theme",
  requireStaff,
  requireInstitutionCoordinator,
  ah(async (req, res) => {
    const t = req.body?.theme || null; // null = follow the Varsitor default
    if (t !== null && !THEMES.includes(t)) return res.status(400).json({ error: "Choose A, B, C or the Varsitor default." });
    await ensure();
    await pool.query("UPDATE institutions SET ui_theme = $1 WHERE id = $2", [t, req.staff.institutionId]);
    res.json({ theme: t });
  })
);
