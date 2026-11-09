// One-time 6-digit codes for Ossevia Study: confirming an email at sign-up, and resetting a forgotten password.
// Only a hash of the code is stored. A code lasts 15 minutes, allows 5 wrong tries, and can be re-sent once a minute.
import crypto from "node:crypto";
import { pool } from "../db/pool.js";
import { sendMail } from "./mailer.js";
import { MEDVR_MARK_PNG } from "./studyEmailAssets.js";

const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";
const LIFETIME_MS = 15 * 60 * 1000;
const RESEND_MS = 60 * 1000;
const MAX_TRIES = 5;

let ready = null;
export function ensureStudyCodeTable() {
  if (!ready) {
    ready = pool
      .query(`CREATE TABLE IF NOT EXISTS study_codes (
        email      TEXT NOT NULL,
        kind       TEXT NOT NULL CHECK (kind IN ('verify','reset')),
        code_hash  TEXT NOT NULL,
        expires_at TIMESTAMPTZ NOT NULL,
        attempts   INT NOT NULL DEFAULT 0,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (email, kind)
      )`)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

const hash = (email, kind, code) => crypto.createHash("sha256").update(`${SECRET}|${email}|${kind}|${code}`).digest("hex");

// Makes and stores a code. Returns { code } or { tooSoon: true } when one was sent less than a minute ago.
export async function issueCode(email, kind) {
  await ensureStudyCodeTable();
  const old = (await pool.query("SELECT created_at FROM study_codes WHERE email = $1 AND kind = $2", [email, kind])).rows[0];
  if (old && Date.now() - new Date(old.created_at).getTime() < RESEND_MS) return { tooSoon: true };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await pool.query(
    `INSERT INTO study_codes (email, kind, code_hash, expires_at, attempts, created_at) VALUES ($1,$2,$3,$4,0,now())
     ON CONFLICT (email, kind) DO UPDATE SET code_hash = $3, expires_at = $4, attempts = 0, created_at = now()`,
    [email, kind, hash(email, kind, code), new Date(Date.now() + LIFETIME_MS)]
  );
  return { code };
}

// true when the code is right (and uses it up). Wrong tries are counted; too many burns the code.
export async function checkCode(email, kind, code) {
  await ensureStudyCodeTable();
  const row = (await pool.query("SELECT * FROM study_codes WHERE email = $1 AND kind = $2", [email, kind])).rows[0];
  if (!row || new Date(row.expires_at).getTime() < Date.now() || row.attempts >= MAX_TRIES) return false;
  const ok = hash(email, kind, String(code || "").trim()) === row.code_hash;
  if (ok) await pool.query("DELETE FROM study_codes WHERE email = $1 AND kind = $2", [email, kind]);
  else await pool.query("UPDATE study_codes SET attempts = attempts + 1 WHERE email = $1 AND kind = $2", [email, kind]);
  return ok;
}

export async function sendStudyCode(email, kind, code) {
  const what = kind === "verify" ? "confirm your email" : "reset your password";
  const subject = kind === "verify" ? "Your Ossevia Study confirmation code" : "Your Ossevia Study password reset code";
  const text = `Use this code to ${what} on Ossevia Study:\n\n${code}\n\nIt works for 15 minutes. If you did not ask for it, you can ignore this email.`;
  const html =
    `<div style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:20px;color:#101720">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 14px"><tr>` +
    `<td style="padding-right:12px"><img src="cid:medvr-mark" width="56" height="56" alt="Ossevia" style="display:block;border-radius:12px"></td>` +
    `<td style="font-family:Georgia,serif;font-size:24px;font-weight:bold;color:#101720">Ossevia Study</td></tr></table>` +
    `<p>Use this code to ${what}:</p>` +
    `<p style="font-size:32px;letter-spacing:6px;font-weight:bold;margin:16px 0">${code}</p>` +
    `<p style="color:#5b6470;font-size:13px">It works for 15 minutes. If you did not ask for it, you can ignore this email.</p></div>`;
  const attachments = [{ filename: "medvr-mark.png", content: MEDVR_MARK_PNG, cid: "medvr-mark", contentType: "image/png", contentDisposition: "inline" }];
  return sendMail({ to: email, subject, text, html, plain: true, attachments });
}
