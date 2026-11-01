// PDF Studio (the browser extension for commenting on, signing and saving peer-review papers and galley proofs).
// It is a free extra for institutions a platform admin has approved. This file adds:
//   POST  /api/pdfstudio/exchange                       signed-in staff -> a 30-day PDF Studio token + whether their institution is approved
//   GET   /api/pdfstudio/status                         PDF Studio token -> the same answer (the extension re-checks every ~12 hours)
//   PATCH /api/platform-admin/institutions/:id/pdf-studio   platform admin approves / removes an institution
// The extension signs in through the normal /api/auth/login (and /api/auth/login/mfa), so passwords, two-step codes,
// billing locks and rate limits all behave exactly as on the website. The PDF Studio token is a separate, narrower
// token (signed with a key derived from JWT_SECRET) that opens ONLY the status endpoint above - it can never be used
// as a staff login on any other route. It stops working if the person changes their password.
// PDFs never reach this server.
import { Router } from "express";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { isInstitutionLocked } from "../lib/billing.js";
import { ah } from "../lib/asyncRoute.js";

export const pdfStudioRouter = Router();

const TOKEN_DAYS = 30;
const KEY = crypto.createHmac("sha256", process.env.JWT_SECRET || "varsitor-dev-secret-change-me").update("pdfstudio-token-v1").digest();
const b64 = (b) => Buffer.from(b).toString("base64url");
const mac = (body) => crypto.createHmac("sha256", KEY).update(body).digest("base64url");
// A short fingerprint of the current password: changing the password cancels every PDF Studio token.
const passwordPrint = (hash) => crypto.createHash("sha256").update(String(hash || "")).digest("hex").slice(0, 16);

function signToken(row) {
  const body = b64(JSON.stringify({ sid: row.id, pw: passwordPrint(row.password_hash), exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400 }));
  return `${body}.${mac(body)}`;
}
function readToken(token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const want = mac(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    return p.exp > Date.now() / 1000 ? p : null;
  } catch {
    return null;
  }
}

export async function ensurePdfStudioSchema() {
  await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS pdf_studio_enabled BOOLEAN NOT NULL DEFAULT FALSE");
}

async function loadStaff(staffId) {
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.email, s.password_hash, s.institution_id,
            i.name AS institution_name, i.short_name AS institution_short,
            i.pdf_studio_enabled, i.is_exempt, i.billing_status
     FROM staff s JOIN institutions i ON i.id = s.institution_id
     WHERE s.id = $1`,
    [staffId]
  );
  return r.rows[0] || null;
}
function describe(row) {
  const locked = isInstitutionLocked({ is_exempt: row.is_exempt, billing_status: row.billing_status });
  const approved = !!row.pdf_studio_enabled;
  return {
    name: row.full_name,
    email: row.email,
    institution: { id: row.institution_id, name: row.institution_name, short: row.institution_short },
    allowed: approved && !locked,
    reason: locked ? "billing" : approved ? null : "not_approved",
  };
}

// Trade the staff sign-in the extension just made (password + two-step code, if on) for a long-lived PDF Studio token.
pdfStudioRouter.post(
  "/pdfstudio/exchange",
  requireStaff,
  ah(async (req, res) => {
    const row = await loadStaff(req.staff.staffId);
    if (!row) return res.status(401).json({ error: "Sign in again." });
    res.json({ token: signToken(row), account: describe(row) });
  })
);

pdfStudioRouter.get(
  "/pdfstudio/status",
  ah(async (req, res) => {
    const header = req.headers.authorization || "";
    const p = readToken(header.startsWith("Bearer ") ? header.slice(7) : "");
    if (!p) return res.status(401).json({ error: "Sign in again." });
    const row = await loadStaff(p.sid);
    if (!row || passwordPrint(row.password_hash) !== p.pw) return res.status(401).json({ error: "Sign in again." });
    res.json({ account: describe(row) });
  })
);

// Platform admin: approve or remove PDF Studio for one institution.
pdfStudioRouter.patch(
  "/platform-admin/institutions/:id/pdf-studio",
  requireStaff,
  requirePlatformAdmin,
  ah(async (req, res) => {
    const enabled = req.body && req.body.enabled;
    if (typeof enabled !== "boolean") return res.status(400).json({ error: "enabled must be true or false." });
    const r = await pool.query(
      "UPDATE institutions SET pdf_studio_enabled = $1 WHERE id = $2 RETURNING id, name, pdf_studio_enabled",
      [enabled, req.params.id]
    );
    if (r.rowCount === 0) return res.status(404).json({ error: "Institution not found." });
    res.json({ institution: r.rows[0] });
  })
);
