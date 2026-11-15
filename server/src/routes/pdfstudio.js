// Kraist PDF Editor (the browser extension for commenting on, signing and saving peer-review papers and galley proofs).
// Who can use it:
//   1. Staff and students of an institution a platform admin has approved (and whose billing is not locked).
//   2. Anyone else with a Kraist PDF Editor account whose e-mail address (or e-mail domain) a platform admin has granted,
//      for a set period or without an end date. This is how people and institutions who pay outside Varsitor are covered.
//
// Routes (all under /api):
//   POST /pdfstudio/exchange        signed-in staff (normal /auth/login first)         -> Kraist PDF Editor token + access answer
//   POST /pdfstudio/student-login   institutionShortName + matricNumber + password     -> token + answer
//   POST /pdfstudio/signup          name + email + password (outside people)           -> e-mails a 6-digit code
//   POST /pdfstudio/verify          email + code                                       -> token + answer
//   POST /pdfstudio/login           email + password (outside people)                  -> token + answer
//   POST /pdfstudio/forgot, /reset  password reset by e-mailed code (outside people)
//   GET  /pdfstudio/status          token -> the same answer (the extension re-checks every ~12 hours)
//   PATCH /platform-admin/institutions/:id/pdf-studio   approve / remove an institution
//   GET/POST/DELETE /platform-admin/pdf-studio...       list people, grant an e-mail or a domain, remove a grant
// The Kraist PDF Editor token is separate from, and narrower than, a Varsitor login (signed with a key derived from JWT_SECRET):
// it opens ONLY the status endpoint, and it stops working when the person changes their password.
// PDFs never reach this server.
import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { isInstitutionLocked } from "../lib/billing.js";
import { accessFor } from "../lib/entitlements.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { passwordProblem } from "../lib/passwordRules.js";
import { sendMail } from "../lib/mailer.js";

export const pdfStudioRouter = Router();

const TOKEN_DAYS = 30;
const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";
const KEY = crypto.createHmac("sha256", SECRET).update("pdfstudio-token-v1").digest();
const b64 = (b) => Buffer.from(b).toString("base64url");
const mac = (body) => crypto.createHmac("sha256", KEY).update(body).digest("base64url");
// A short fingerprint of the current password: changing the password cancels every Kraist PDF Editor token.
const passwordPrint = (hash) => crypto.createHash("sha256").update(String(hash || "")).digest("hex").slice(0, 16);
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const FREE_MAIL = new Set(["gmail.com", "googlemail.com", "yahoo.com", "ymail.com", "outlook.com", "hotmail.com", "live.com", "icloud.com", "me.com", "aol.com", "proton.me", "protonmail.com", "mail.com", "gmx.com", "zoho.com"]);

// kind: s = Varsitor staff, t = Varsitor student, o = outside Kraist PDF Editor account
function signToken(kind, row) {
  const body = b64(JSON.stringify({ k: kind, id: row.id, pw: passwordPrint(row.password_hash), exp: Math.floor(Date.now() / 1000) + TOKEN_DAYS * 86400 }));
  return `${body}.${mac(body)}`;
}
function readToken(token) {
  const [body, sig] = String(token || "").split(".");
  if (!body || !sig) return null;
  const want = mac(body);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  try {
    const p = JSON.parse(Buffer.from(body, "base64url").toString());
    if (!(p.exp > Date.now() / 1000)) return null;
    if (p.sid && !p.id) return { ...p, k: "s", id: p.sid }; // tokens made by the first version (staff only)
    return p;
  } catch {
    return null;
  }
}

export async function ensurePdfStudioSchema() {
  await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS pdf_studio_enabled BOOLEAN NOT NULL DEFAULT FALSE");
  await pool.query(`CREATE TABLE IF NOT EXISTS pdf_studio_accounts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    full_name TEXT NOT NULL,
    password_hash TEXT NOT NULL,
    email_verified BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE UNIQUE INDEX IF NOT EXISTS idx_pdf_studio_accounts_email ON pdf_studio_accounts (lower(email))");
  await pool.query(`CREATE TABLE IF NOT EXISTS pdf_studio_grants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    kind TEXT NOT NULL CHECK (kind IN ('email','domain')),
    value TEXT NOT NULL,
    label TEXT,
    note TEXT,
    expires_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (kind, value)
  )`);
  await pool.query(`CREATE TABLE IF NOT EXISTS pdf_studio_codes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT NOT NULL,
    purpose TEXT NOT NULL,
    code_hash TEXT NOT NULL,
    attempts INTEGER NOT NULL DEFAULT 0,
    expires_at TIMESTAMPTZ NOT NULL,
    consumed_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await pool.query("CREATE INDEX IF NOT EXISTS idx_pdf_studio_codes_email ON pdf_studio_codes (lower(email), created_at)");
}

// ---------- who is this, and may they use it? ----------
async function loadStaff(id) {
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.email, s.password_hash, s.institution_id, s.department_id,
            i.name AS institution_name, i.short_name AS institution_short, i.pdf_studio_enabled, i.is_exempt, i.billing_status
     FROM staff s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1`, [id]);
  return r.rows[0] || null;
}
async function loadStudent(id) {
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.email, s.password_hash, s.institution_id,
            i.name AS institution_name, i.short_name AS institution_short, i.pdf_studio_enabled, i.is_exempt, i.billing_status
     FROM students s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1`, [id]);
  return r.rows[0] || null;
}
async function loadOutside(id) {
  const r = await pool.query("SELECT * FROM pdf_studio_accounts WHERE id = $1", [id]);
  return r.rows[0] || null;
}
const domainOf = (email) => String(email || "").split("@")[1]?.toLowerCase() || "";

// The best (latest-ending) active grant that covers this e-mail address, or null.
async function grantFor(email) {
  const r = await pool.query(
    `SELECT id, kind, value, label, expires_at FROM pdf_studio_grants
     WHERE (expires_at IS NULL OR expires_at > now())
       AND ((kind = 'email' AND value = lower($1)) OR (kind = 'domain' AND value = $2))
     ORDER BY expires_at DESC NULLS FIRST LIMIT 1`,
    [email, domainOf(email)]
  );
  return r.rows[0] || null;
}
async function hadGrant(email) {
  const r = await pool.query(
    "SELECT 1 FROM pdf_studio_grants WHERE (kind = 'email' AND value = lower($1)) OR (kind = 'domain' AND value = $2) LIMIT 1",
    [email, domainOf(email)]
  );
  return r.rowCount > 0;
}

async function describe(kind, row) {
  if (kind === "o") {
    const g = row.email_verified ? await grantFor(row.email) : null;
    let reason = null;
    if (!row.email_verified) reason = "unverified";
    else if (!g) reason = (await hadGrant(row.email)) ? "expired" : "not_granted";
    return {
      kind: "outside", name: row.full_name, email: row.email, institution: null,
      allowed: !!g, reason, until: g ? g.expires_at : null, via: g ? (g.label || g.value) : null,
    };
  }
  const locked = isInstitutionLocked({ is_exempt: row.is_exempt, billing_status: row.billing_status });
  let approved = !!row.pdf_studio_enabled;
  let via = approved ? "institution approval" : null;
  // Also covered by a plan: the institution's plan (Academy and above include the Suite, or the Suite add-on), the
  // department's plan, or the person's own plan. A fault here never takes away access the platform admin gave.
  if (!approved && !locked) {
    try {
      const a = await accessFor({ kind: kind === "t" ? "student" : "staff", id: row.id, institutionId: row.institution_id, departmentId: row.department_id || null }, "pdf");
      if (a.allowed) {
        approved = true;
        via = a.via || "plan";
      }
    } catch (e) {
      console.error("[pdfstudio] plan check failed:", e.message);
    }
  }
  return {
    kind: kind === "t" ? "student" : "staff", name: row.full_name, email: row.email,
    institution: { id: row.institution_id, name: row.institution_name, short: row.institution_short },
    allowed: approved && !locked, via,
    reason: locked ? "billing" : approved ? null : "not_approved",
  };
}
const LOADERS = { s: loadStaff, t: loadStudent, o: loadOutside };
async function answer(kind, row) {
  return { token: signToken(kind, row), account: await describe(kind, row) };
}

// ---------- Varsitor staff and students ----------
// Trade the staff sign-in the extension just made (password + two-step code, if on) for a long-lived Kraist PDF Editor token.
pdfStudioRouter.post("/pdfstudio/exchange", requireStaff, ah(async (req, res) => {
  const row = await loadStaff(req.staff.staffId);
  if (!row) return res.status(401).json({ error: "Sign in again." });
  res.json(await answer("s", row));
}));

pdfStudioRouter.post(
  "/pdfstudio/student-login",
  rateLimit({ name: "ps-student", max: 8, minutes: 15, who: (r) => r.body?.matricNumber, message: "Too many sign-in attempts. Please wait 15 minutes and try again." }),
  ah(async (req, res) => {
    const { institutionShortName, matricNumber, password } = req.body || {};
    const matric = String(matricNumber || "").trim().toUpperCase();
    if (!institutionShortName || !matric || !password) return res.status(400).json({ error: "Institution short name, matric number and password are required." });
    const inst = await pool.query("SELECT id FROM institutions WHERE lower(short_name) = lower($1)", [String(institutionShortName).trim()]);
    if (!inst.rows[0]) return res.status(404).json({ error: "No institution found with that short name." });
    const s = await pool.query("SELECT id, password_hash FROM students WHERE institution_id = $1 AND matric_number = $2", [inst.rows[0].id, matric]);
    const st = s.rows[0];
    if (!st || !st.password_hash || !(await bcrypt.compare(String(password), st.password_hash))) {
      return res.status(401).json({ error: "Incorrect matric number or password." });
    }
    res.json(await answer("t", await loadStudent(st.id)));
  })
);

// ---------- Outside people: own Kraist PDF Editor account ----------
const hashCode = (email, purpose, code) => crypto.createHmac("sha256", KEY).update(`${email.toLowerCase()}|${purpose}|${code}`).digest("hex");

async function sendCode(email, purpose, name) {
  const recent = await pool.query("SELECT count(*)::int AS n FROM pdf_studio_codes WHERE lower(email) = lower($1) AND created_at > now() - interval '1 hour'", [email]);
  if (recent.rows[0].n >= 5) return { status: 429, error: "Too many codes requested. Try again in an hour." };
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await pool.query("UPDATE pdf_studio_codes SET consumed_at = now() WHERE lower(email) = lower($1) AND consumed_at IS NULL", [email]);
  await pool.query(
    "INSERT INTO pdf_studio_codes (email, purpose, code_hash, expires_at) VALUES ($1,$2,$3, now() + interval '15 minutes')",
    [email, purpose, hashCode(email, purpose, code)]
  );
  const what = purpose === "reset" ? "reset your Kraist PDF Editor password" : "confirm your Kraist PDF Editor account";
  const sent = await sendMail({
    to: email,
    subject: `Your Kraist PDF Editor code: ${code}`,
    text: `Hello ${name || ""},\n\nYour one-time code to ${what} is ${code}.\n\nIt expires in 15 minutes. If you did not ask for this, ignore this email.`,
    html: `<p>Your one-time code to ${what} is:</p><p style="font-size:28px;letter-spacing:4px"><strong>${code}</strong></p><p>It expires in 15 minutes. If you did not ask for this, ignore this email.</p>`,
  });
  if (!sent) {
    await pool.query("UPDATE pdf_studio_codes SET consumed_at = now() WHERE lower(email) = lower($1) AND consumed_at IS NULL", [email]);
    return { status: 503, error: "We couldn't send the code email right now. Please try again shortly." };
  }
  return null;
}
// true when the code is right (and uses it up); false otherwise. Five wrong tries cancel the code.
async function checkCode(email, purpose, code) {
  const r = await pool.query(
    "SELECT * FROM pdf_studio_codes WHERE lower(email) = lower($1) AND purpose = $2 AND consumed_at IS NULL AND expires_at > now() ORDER BY created_at DESC LIMIT 1",
    [email, purpose]
  );
  const row = r.rows[0];
  if (!row) return false;
  const want = hashCode(email, purpose, String(code || "").trim());
  const ok = want.length === row.code_hash.length && crypto.timingSafeEqual(Buffer.from(want), Buffer.from(row.code_hash));
  if (ok) { await pool.query("UPDATE pdf_studio_codes SET consumed_at = now() WHERE id = $1", [row.id]); return true; }
  const attempts = row.attempts + 1;
  await pool.query("UPDATE pdf_studio_codes SET attempts = $2, consumed_at = CASE WHEN $2 >= 5 THEN now() ELSE NULL END WHERE id = $1", [row.id, attempts]);
  return false;
}
const cleanEmail = (e) => String(e || "").trim().toLowerCase();

pdfStudioRouter.post(
  "/pdfstudio/signup",
  rateLimit({ name: "ps-signup", max: 10, minutes: 60, who: (r) => r.body?.email, message: "Too many sign-up attempts. Please try again later." }),
  ah(async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const name = String(req.body?.name || "").trim();
    const password = String(req.body?.password || "");
    if (!name) return res.status(400).json({ error: "Enter your full name." });
    if (!EMAIL_RE.test(email)) return res.status(400).json({ error: "Enter a valid email address." });
    const problem = passwordProblem(password, { email, name });
    if (problem) return res.status(400).json({ error: problem });
    const onVarsitor = await pool.query("SELECT 1 FROM staff WHERE lower(email) = $1 LIMIT 1", [email]);
    if (onVarsitor.rowCount) return res.status(409).json({ error: "This email already has a Varsitor staff account. Choose \"Varsitor staff\" on the sign-in screen." });
    const hash = await bcrypt.hash(password, 10);
    const ex = await pool.query("SELECT id, email_verified FROM pdf_studio_accounts WHERE lower(email) = $1", [email]);
    if (ex.rows[0]?.email_verified) return res.status(409).json({ error: "This email already has a Kraist PDF Editor account. Sign in instead, or use Forgot password." });
    if (ex.rows[0]) await pool.query("UPDATE pdf_studio_accounts SET full_name = $2, password_hash = $3 WHERE id = $1", [ex.rows[0].id, name, hash]);
    else await pool.query("INSERT INTO pdf_studio_accounts (email, full_name, password_hash) VALUES ($1,$2,$3)", [email, name, hash]);
    const fail = await sendCode(email, "verify", name);
    if (fail) return res.status(fail.status).json({ error: fail.error });
    res.json({ needsCode: true });
  })
);

pdfStudioRouter.post(
  "/pdfstudio/verify",
  rateLimit({ name: "ps-verify", max: 20, minutes: 15, who: (r) => r.body?.email, message: "Too many attempts. Please wait and try again." }),
  ah(async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const acc = (await pool.query("SELECT * FROM pdf_studio_accounts WHERE lower(email) = $1", [email])).rows[0];
    if (!acc || !(await checkCode(email, "verify", req.body?.code))) return res.status(400).json({ error: "That code is wrong or has expired. Request a new one." });
    await pool.query("UPDATE pdf_studio_accounts SET email_verified = TRUE WHERE id = $1", [acc.id]);
    res.json(await answer("o", { ...acc, email_verified: true }));
  })
);

pdfStudioRouter.post(
  "/pdfstudio/login",
  rateLimit({ name: "ps-login", max: 8, minutes: 15, who: (r) => r.body?.email, message: "Too many sign-in attempts. Please wait 15 minutes and try again, or use Forgot password." }),
  ah(async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const acc = (await pool.query("SELECT * FROM pdf_studio_accounts WHERE lower(email) = $1", [email])).rows[0];
    if (!acc || !(await bcrypt.compare(String(req.body?.password || ""), acc.password_hash))) return res.status(401).json({ error: "Incorrect email or password." });
    if (!acc.email_verified) {
      const fail = await sendCode(email, "verify", acc.full_name);
      if (fail) return res.status(fail.status).json({ error: fail.error });
      return res.status(403).json({ needsCode: true, error: "Confirm your email first - we sent a new code." });
    }
    res.json(await answer("o", acc));
  })
);

pdfStudioRouter.post(
  "/pdfstudio/forgot",
  rateLimit({ name: "ps-forgot", max: 5, minutes: 60, who: (r) => r.body?.email, message: "Too many reset requests. Please wait an hour and try again." }),
  ah(async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const acc = (await pool.query("SELECT * FROM pdf_studio_accounts WHERE lower(email) = $1", [email])).rows[0];
    if (acc) await sendCode(email, "reset", acc.full_name);
    res.json({ ok: true }); // same answer whether or not the account exists
  })
);

pdfStudioRouter.post(
  "/pdfstudio/reset",
  rateLimit({ name: "ps-reset", max: 20, minutes: 15, who: (r) => r.body?.email, message: "Too many attempts. Please wait and try again." }),
  ah(async (req, res) => {
    const email = cleanEmail(req.body?.email);
    const password = String(req.body?.password || "");
    const acc = (await pool.query("SELECT * FROM pdf_studio_accounts WHERE lower(email) = $1", [email])).rows[0];
    const problem = passwordProblem(password, { email, name: acc?.full_name });
    if (problem) return res.status(400).json({ error: problem });
    if (!acc || !(await checkCode(email, "reset", req.body?.code))) return res.status(400).json({ error: "That code is wrong or has expired. Request a new one." });
    const hash = await bcrypt.hash(password, 10);
    await pool.query("UPDATE pdf_studio_accounts SET password_hash = $2, email_verified = TRUE WHERE id = $1", [acc.id, hash]);
    res.json(await answer("o", { ...acc, password_hash: hash, email_verified: true }));
  })
);

// ---------- the extension's periodic re-check ----------
pdfStudioRouter.get("/pdfstudio/status", ah(async (req, res) => {
  const header = req.headers.authorization || "";
  const p = readToken(header.startsWith("Bearer ") ? header.slice(7) : "");
  const load = p && LOADERS[p.k];
  if (!load) return res.status(401).json({ error: "Sign in again." });
  const row = await load(p.id);
  if (!row || passwordPrint(row.password_hash) !== p.pw) return res.status(401).json({ error: "Sign in again." });
  res.json({ account: await describe(p.k, row) });
}));

// ---------- platform admin ----------
const admin = [requireStaff, requirePlatformAdmin];

// Approve or remove Kraist PDF Editor for one institution (covers its staff and students).
pdfStudioRouter.patch("/platform-admin/institutions/:id/pdf-studio", ...admin, ah(async (req, res) => {
  const enabled = req.body && req.body.enabled;
  if (typeof enabled !== "boolean") return res.status(400).json({ error: "enabled must be true or false." });
  const r = await pool.query("UPDATE institutions SET pdf_studio_enabled = $1 WHERE id = $2 RETURNING id, name, pdf_studio_enabled", [enabled, req.params.id]);
  if (r.rowCount === 0) return res.status(404).json({ error: "Institution not found." });
  res.json({ institution: r.rows[0] });
}));

// Outside people and the e-mails / domains granted access.
pdfStudioRouter.get("/platform-admin/pdf-studio", ...admin, ah(async (_req, res) => {
  const grants = (await pool.query("SELECT id, kind, value, label, note, expires_at, created_at FROM pdf_studio_grants ORDER BY created_at DESC")).rows;
  const accounts = (await pool.query("SELECT id, email, full_name, email_verified, created_at FROM pdf_studio_accounts ORDER BY created_at DESC LIMIT 500")).rows;
  const now = Date.now();
  const active = (g) => !g.expires_at || new Date(g.expires_at).getTime() > now;
  const list = grants.map((g) => ({ ...g, active: active(g) }));
  const people = accounts.map((a) => {
    const g = a.email_verified ? list.find((x) => x.active && ((x.kind === "email" && x.value === a.email.toLowerCase()) || (x.kind === "domain" && x.value === domainOf(a.email)))) : null;
    return { ...a, has_access: !!g, via: g ? (g.label || g.value) : null, until: g ? g.expires_at : null };
  });
  res.json({ grants: list, accounts: people });
}));

// Grant (or renew) access for an e-mail address or a whole domain. `months` = 0 / empty means no end date.
pdfStudioRouter.post("/platform-admin/pdf-studio/grants", ...admin, ah(async (req, res) => {
  const kind = req.body?.kind === "domain" ? "domain" : "email";
  let value = String(req.body?.value || "").trim().toLowerCase();
  if (kind === "domain") value = value.replace(/^@/, "");
  if (kind === "email" && !EMAIL_RE.test(value)) return res.status(400).json({ error: "Enter a valid email address." });
  if (kind === "domain" && !/^[a-z0-9-]+(\.[a-z0-9-]+)+$/.test(value)) return res.status(400).json({ error: "Enter a domain such as ux.ac.za." });
  if (kind === "domain" && FREE_MAIL.has(value)) return res.status(400).json({ error: `${value} is a public mail service - granting it would open Kraist PDF Editor to everyone. Grant individual email addresses instead.` });
  const months = Math.max(0, Math.min(120, Number(req.body?.months) || 0));
  const label = String(req.body?.label || "").trim().slice(0, 120) || null;
  const note = String(req.body?.note || "").trim().slice(0, 300) || null;
  const r = await pool.query(
    `INSERT INTO pdf_studio_grants (kind, value, label, note, expires_at)
     VALUES ($1,$2,$3,$4, CASE WHEN $5::int > 0 THEN now() + ($5::int * interval '1 month') ELSE NULL END)
     ON CONFLICT (kind, value) DO UPDATE SET label = EXCLUDED.label, note = EXCLUDED.note, expires_at = EXCLUDED.expires_at
     RETURNING id, kind, value, label, note, expires_at`,
    [kind, value, label, note, months]
  );
  res.json({ grant: r.rows[0] });
}));

pdfStudioRouter.delete("/platform-admin/pdf-studio/grants/:id", ...admin, ah(async (req, res) => {
  const r = await pool.query("DELETE FROM pdf_studio_grants WHERE id = $1", [req.params.id]);
  if (r.rowCount === 0) return res.status(404).json({ error: "Grant not found." });
  res.json({ ok: true });
}));
