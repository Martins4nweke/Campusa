// Session controls (2026-10-06 security pass):
//  - "Sign out everywhere": every staff sign-in made BEFORE the moment you press
//    the button stops working. Also done automatically when a password is reset.
//  - New-device sign-in alert: an email when a staff account signs in from a
//    browser/device it has not been seen on before.
// Works with the existing tokens (they carry an issue time, `iat`), so nothing
// else about signing in changes.

import crypto from "crypto";
import { pool } from "../db/pool.js";
import { sendMail } from "./mailer.js";

let ready = null;
export function ensureSessionTables() {
  if (!ready) {
    ready = (async () => {
      await pool.query("ALTER TABLE staff ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ");
      await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS sessions_valid_after TIMESTAMPTZ");
      await pool.query(`CREATE TABLE IF NOT EXISTS staff_devices (
        staff_id    UUID NOT NULL REFERENCES staff(id) ON DELETE CASCADE,
        device_hash TEXT NOT NULL,
        label       TEXT,
        first_seen  TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_seen   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (staff_id, device_hash)
      )`);
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

// ---- sign out everywhere ----------------------------------------------
const cache = new Map(); // staffId -> { validAfterSec, until }
const CACHE_MS = 15_000;

async function validAfterSec(staffId) {
  const c = cache.get(staffId);
  if (c && c.until > Date.now()) return c.validAfterSec;
  await ensureSessionTables();
  const r = await pool.query("SELECT sessions_valid_after FROM staff WHERE id = $1", [staffId]);
  const v = r.rows[0]?.sessions_valid_after ? Math.floor(new Date(r.rows[0].sessions_valid_after).getTime() / 1000) : 0;
  cache.set(staffId, { validAfterSec: v, until: Date.now() + CACHE_MS });
  return v;
}

// true when this token was issued before the person pressed "sign out everywhere"
export async function sessionRevoked(payload) {
  if (!payload?.staffId) return false;
  const v = await validAfterSec(payload.staffId);
  return v > 0 && (payload.iat || 0) < v;
}

export async function revokeAllSessions(staffId) {
  await ensureSessionTables();
  const nowSec = Math.floor(Date.now() / 1000);
  await pool.query("UPDATE staff SET sessions_valid_after = to_timestamp($2) WHERE id = $1", [staffId, nowSec]);
  cache.set(staffId, { validAfterSec: nowSec, until: Date.now() + CACHE_MS });
}

// ---- sign out everywhere: students ----------------------------------------
const studentCache = new Map(); // studentId -> { validAfterSec, until }

async function studentValidAfterSec(studentId) {
  const c = studentCache.get(studentId);
  if (c && c.until > Date.now()) return c.validAfterSec;
  await ensureSessionTables();
  const r = await pool.query("SELECT sessions_valid_after FROM students WHERE id = $1", [studentId]);
  const v = r.rows[0]?.sessions_valid_after ? Math.floor(new Date(r.rows[0].sessions_valid_after).getTime() / 1000) : 0;
  studentCache.set(studentId, { validAfterSec: v, until: Date.now() + CACHE_MS });
  return v;
}

export async function studentSessionRevoked(payload) {
  if (!payload?.studentId) return false;
  const v = await studentValidAfterSec(payload.studentId);
  return v > 0 && (payload.iat || 0) < v;
}

export async function revokeAllStudentSessions(studentId) {
  await ensureSessionTables();
  const nowSec = Math.floor(Date.now() / 1000);
  await pool.query("UPDATE students SET sessions_valid_after = to_timestamp($2) WHERE id = $1", [studentId, nowSec]);
  studentCache.set(studentId, { validAfterSec: nowSec, until: Date.now() + CACHE_MS });
}

// ---- new-device alert ----------------------------------------------------
export function describeDevice(ua = "") {
  const s = String(ua);
  const browser =
    /Edg\//.test(s) ? "Edge" : /OPR\/|Opera/.test(s) ? "Opera" : /SamsungBrowser/.test(s) ? "Samsung Internet" :
    /Firefox\//.test(s) ? "Firefox" : /Chrome\//.test(s) ? "Chrome" : /Safari\//.test(s) ? "Safari" : "a browser";
  const os =
    /Android/.test(s) ? "Android" : /iPhone|iPad|iPod/.test(s) ? "iPhone/iPad" : /Windows/.test(s) ? "Windows" :
    /Mac OS X|Macintosh/.test(s) ? "Mac" : /Linux/.test(s) ? "Linux" : "an unknown device";
  return `${browser} on ${os}`;
}

// Call after a FULL successful sign-in. Never throws, never delays the sign-in.
export function noteSignIn(staff, req) {
  (async () => {
    try {
      await ensureSessionTables();
      const label = describeDevice(req.headers["user-agent"]);
      const hash = crypto.createHash("sha256").update(`${staff.id}|${label}`).digest("hex");
      const known = await pool.query("SELECT device_hash FROM staff_devices WHERE staff_id = $1", [staff.id]);
      const seen = known.rows.some((r) => r.device_hash === hash);
      await pool.query(
        `INSERT INTO staff_devices (staff_id, device_hash, label) VALUES ($1,$2,$3)
         ON CONFLICT (staff_id, device_hash) DO UPDATE SET last_seen = now()`,
        [staff.id, hash, label]
      );
      // The very first device is recorded silently (nothing to compare with yet).
      if (seen || known.rows.length === 0) return;
      const when = new Date().toUTCString();
      const ip = req.ip || "unknown";
      await sendMail({
        to: staff.email,
        subject: "New sign-in to your Varsitor account",
        text:
          `Hi ${staff.full_name},\n\nYour Varsitor account was just signed in to from a new device.\n\n` +
          `Device: ${label}\nTime: ${when}\nNetwork address: ${ip}\n\n` +
          `If this was you, you can ignore this email.\n` +
          `If it was not you: reset your password straight away, then open Security in Varsitor and press "Sign out everywhere".`,
        html:
          `<p>Hi ${String(staff.full_name).replace(/[<>&]/g, "")},</p>` +
          `<p>Your Varsitor account was just signed in to from a <strong>new device</strong>.</p>` +
          `<p>Device: ${label}<br>Time: ${when}<br>Network address: ${ip}</p>` +
          `<p>If this was you, you can ignore this email.</p>` +
          `<p>If it was <strong>not</strong> you: reset your password straight away, then open Security in Varsitor and press "Sign out everywhere".</p>`,
      });
    } catch (e) {
      console.error("[sessions] new-device alert failed:", e.message);
    }
  })();
}
