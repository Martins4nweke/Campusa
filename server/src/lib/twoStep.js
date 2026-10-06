// Two-step sign-in for staff: storage and helpers (see routes/twoStep.js).
// The secret is stored encrypted, and recovery codes only as one-way hashes.
import crypto from "crypto";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { verifyCode } from "./totp.js";

const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";

// Adds the columns the first time they are needed. Safe to run again.
let columnsReady = null;
export function ensureTwoStepColumns() {
  if (!columnsReady) {
    columnsReady = pool
      .query(
        `ALTER TABLE staff
           ADD COLUMN IF NOT EXISTS totp_secret TEXT,
           ADD COLUMN IF NOT EXISTS totp_enabled BOOLEAN NOT NULL DEFAULT false,
           ADD COLUMN IF NOT EXISTS totp_recovery JSONB,
           ADD COLUMN IF NOT EXISTS totp_last_step BIGINT NOT NULL DEFAULT 0,
           ADD COLUMN IF NOT EXISTS totp_enabled_at TIMESTAMPTZ`
      )
      .catch((err) => {
        columnsReady = null; // try again next time
        throw err;
      });
  }
  return columnsReady;
}

// ---- secret at rest: AES-256-GCM ----
function dataKey() {
  return crypto.createHash("sha256").update("varsitor-2fa:" + (process.env.TOTP_ENCRYPTION_KEY || SECRET)).digest();
}
export function encryptSecret(plain) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv("aes-256-gcm", dataKey(), iv);
  const ct = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return ["v1", iv.toString("base64"), c.getAuthTag().toString("base64"), ct.toString("base64")].join(":");
}
export function decryptSecret(stored) {
  const [v, iv, tag, ct] = String(stored || "").split(":");
  if (v !== "v1") throw new Error("Unreadable two-step secret.");
  const d = crypto.createDecipheriv("aes-256-gcm", dataKey(), Buffer.from(iv, "base64"));
  d.setAuthTag(Buffer.from(tag, "base64"));
  return Buffer.concat([d.update(Buffer.from(ct, "base64")), d.final()]).toString("utf8");
}

// ---- the short-lived "password was right, now the code" pass ----
// Signed with a DIFFERENT key from sign-in tokens, so it can never be used
// as a signed-in session on its own.
function mfaKey() {
  return crypto.createHmac("sha256", SECRET).update("varsitor-mfa-pass").digest();
}
export function signMfaToken(staffId) {
  return jwt.sign({ purpose: "mfa", staffId }, mfaKey(), { expiresIn: "5m" });
}
export function verifyMfaToken(token) {
  const p = jwt.verify(token, mfaKey());
  if (p.purpose !== "mfa" || !p.staffId) throw new Error("bad pass");
  return p.staffId;
}

export async function needsSecondStep(staffId) {
  await ensureTwoStepColumns();
  const r = await pool.query("SELECT totp_enabled FROM staff WHERE id = $1", [staffId]);
  return !!(r.rows[0] && r.rows[0].totp_enabled);
}

// ---- recovery codes (shown once; kept only as hashes) ----
const hashCode = (c) => crypto.createHash("sha256").update(String(c).toLowerCase().replace(/[^a-z0-9]/g, "")).digest("hex");
export function newRecoveryCodes(n = 8) {
  const alphabet = "abcdefghjkmnpqrstuvwxyz23456789";
  return Array.from({ length: n }, () => {
    const pick = () => Array.from(crypto.randomBytes(5), (b) => alphabet[b % alphabet.length]).join("");
    return `${pick()}-${pick()}`;
  });
}
export const hashRecoveryCodes = (codes) => codes.map(hashCode);

// ---- too many wrong codes: pause that person for 15 minutes ----
const fails = new Map(); // staffId -> { n, until }
export function secondStepLocked(staffId) {
  const f = fails.get(staffId);
  return !!(f && f.until > Date.now());
}
function noteFail(staffId) {
  const now = Date.now();
  let f = fails.get(staffId);
  if (!f || (f.reset && f.reset < now)) f = { n: 0, until: 0, reset: now + 15 * 60_000 };
  f.n += 1;
  if (f.n >= 5) f.until = now + 15 * 60_000;
  fails.set(staffId, f);
}

// Checks a 6-digit code or a recovery code for this person.
// Returns true/false and updates the replay / used-code records.
export async function checkSecondFactor(staffId, input) {
  if (secondStepLocked(staffId)) return false;
  const r = await pool.query("SELECT totp_secret, totp_enabled, totp_recovery, totp_last_step FROM staff WHERE id = $1", [staffId]);
  const row = r.rows[0];
  if (!row || !row.totp_enabled || !row.totp_secret) return false;
  const text = String(input || "").trim();

  if (/^[\d\s]{6,7}$/.test(text)) {
    const step = verifyCode(decryptSecret(row.totp_secret), text, { lastStep: Number(row.totp_last_step) || 0 });
    if (step) {
      // only moves forward, so the same code cannot be replayed
      const u = await pool.query("UPDATE staff SET totp_last_step = $2 WHERE id = $1 AND totp_last_step < $2", [staffId, step]);
      if (u.rowCount === 1) {
        fails.delete(staffId);
        return true;
      }
    }
    noteFail(staffId);
    return false;
  }

  const hashes = Array.isArray(row.totp_recovery) ? row.totp_recovery : [];
  const h = hashCode(text);
  if (text.length >= 8 && hashes.includes(h)) {
    const left = hashes.filter((x) => x !== h);
    const u = await pool.query("UPDATE staff SET totp_recovery = $2::jsonb WHERE id = $1 AND totp_recovery @> $3::jsonb", [staffId, JSON.stringify(left), JSON.stringify([h])]);
    if (u.rowCount === 1) {
      fails.delete(staffId);
      return true;
    }
  }
  noteFail(staffId);
  return false;
}
