// Ossevia Study sign-up, email confirmation, sign-in and password reset.
// Email + password; the person chooses "student" or "lecturer". A new account must confirm its email with a
// 6-digit code before it gets a sign-in (so nobody can make trial accounts with other people's email addresses).
import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { ensureStudyTables, signStudyToken, requireStudyUser } from "../lib/studyAuth.js";
import { issueCode, checkCode, sendStudyCode } from "../lib/studyCodes.js";

export const studyAuthRouter = Router();

const bodyEmail = (r) => (r.body && r.body.email) || "";
// The countries where Ossevia can be used for now. To open another, add it here and in pages/StudyAuth.jsx.
const OSS_COUNTRIES = { NG: "Nigeria", NIGERIA: "Nigeria", ZA: "South Africa", "SOUTH AFRICA": "South Africa" };
const ossCountry = (c) => OSS_COUNTRIES[String(c || "").replace(/\s+/g, " ").trim().toUpperCase()] || null;
const publicUser = (u) => ({ id: u.id, email: u.email, fullName: u.full_name, role: u.role, institution: u.institution || "" });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const cleanEmail = (v) => String(v || "").trim().toLowerCase();
const MAIL_FAIL = "We could not send the email just now. Please try again in a few minutes.";

// Makes a code and emails it. Returns false only when the email could not be sent.
async function sendCode(email, kind) {
  const r = await issueCode(email, kind);
  if (r.tooSoon) return true; // a code was sent a moment ago; the earlier one still works
  return sendStudyCode(email, kind, r.code);
}

studyAuthRouter.post("/study/signup", rateLimit({ name: "study-signup", max: 20, minutes: 60, who: bodyEmail }), rateLimit({ name: "study-signup-ip", max: 300, minutes: 60 }));
studyAuthRouter.post(
  "/study/signup",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = cleanEmail(req.body?.email);
    const fullName = String(req.body?.fullName || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const password = String(req.body?.password || "");
    const role = req.body?.role === "lecturer" ? "lecturer" : req.body?.role === "student" ? "student" : null;
    // Ossevia is offered in Nigeria and South Africa only for now (2026-11-17): the country is required and must be one of them.
    const country = ossCountry(req.body?.country);
    if (!fullName) return res.status(400).json({ error: "Please enter your name." });
    if (!EMAIL.test(email) || email.length > 200) return res.status(400).json({ error: "Please enter a valid email address." });
    if (password.length < 8 || password.length > 200) return res.status(400).json({ error: "Choose a password of at least 8 characters." });
    if (!role) return res.status(400).json({ error: "Please choose student or lecturer." });
    if (!country) return res.status(400).json({ error: "Ossevia is available in Nigeria and South Africa for now. Please choose your country." });
    const hashed = await bcrypt.hash(password, 10);
    // A new email makes an unconfirmed account. An unconfirmed one can be started again (a typo, a lost email).
    const r = await pool.query(
      `INSERT INTO study_users (email, password_hash, full_name, role, email_verified, country) VALUES ($1,$2,$3,$4,false,$5)
       ON CONFLICT (email) DO UPDATE SET password_hash = $2, full_name = $3, role = $4, country = $5
       WHERE study_users.email_verified = false RETURNING id`,
      [email, hashed, fullName, role, country]
    );
    if (!r.rowCount) return res.status(409).json({ error: "That email already has an account. Please sign in." });
    if (!(await sendCode(email, "verify"))) return res.status(503).json({ error: MAIL_FAIL });
    res.json({ needsCode: true, email });
  })
);

studyAuthRouter.post("/study/verify", rateLimit({ name: "study-verify", max: 12, minutes: 15, who: bodyEmail, message: "Too many tries. Please wait 15 minutes." }));
studyAuthRouter.post(
  "/study/verify",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = cleanEmail(req.body?.email);
    if (!(await checkCode(email, "verify", req.body?.code))) return res.status(400).json({ error: "That code is not right, or it has expired. Ask for a new one." });
    const u = (await pool.query("UPDATE study_users SET email_verified = true, last_login_at = now() WHERE email = $1 RETURNING *", [email])).rows[0];
    if (!u) return res.status(400).json({ error: "That code is not right, or it has expired. Ask for a new one." });
    res.json({ token: signStudyToken(u), user: publicUser(u) });
  })
);

studyAuthRouter.post("/study/resend", rateLimit({ name: "study-resend", max: 6, minutes: 60, who: bodyEmail, message: "Too many requests. Please try again later." }));
studyAuthRouter.post(
  "/study/resend",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = cleanEmail(req.body?.email);
    const u = (await pool.query("SELECT email_verified FROM study_users WHERE email = $1", [email])).rows[0];
    if (u && !u.email_verified) await sendCode(email, "verify");
    res.json({ ok: true }); // the same answer whether or not the account exists
  })
);

studyAuthRouter.post("/study/login", rateLimit({ name: "study-login", max: 8, minutes: 15, who: bodyEmail, message: "Too many sign-in attempts. Please wait 15 minutes and try again." }), rateLimit({ name: "study-login-ip", max: 2000, minutes: 15 }));
studyAuthRouter.post(
  "/study/login",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = cleanEmail(req.body?.email);
    const password = String(req.body?.password || "");
    const u = (await pool.query("SELECT * FROM study_users WHERE email = $1", [email])).rows[0];
    const ok = u ? await bcrypt.compare(password, u.password_hash) : false;
    if (!ok) return res.status(401).json({ error: "Email or password is not right." });
    if (!u.email_verified) {
      await sendCode(email, "verify");
      return res.status(403).json({ error: "Please confirm your email first. We sent you a new code.", needsCode: true, email });
    }
    pool.query("UPDATE study_users SET last_login_at = now() WHERE id = $1", [u.id]).catch(() => {});
    res.json({ token: signStudyToken(u), user: publicUser(u) });
  })
);

studyAuthRouter.post("/study/forgot", rateLimit({ name: "study-forgot", max: 5, minutes: 60, who: bodyEmail, message: "Too many reset requests. Please wait an hour and try again." }), rateLimit({ name: "study-forgot-ip", max: 300, minutes: 60 }));
studyAuthRouter.post(
  "/study/forgot",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = cleanEmail(req.body?.email);
    const u = (await pool.query("SELECT 1 FROM study_users WHERE email = $1", [email])).rows[0];
    if (u) await sendCode(email, "reset");
    res.json({ ok: true }); // the same answer whether or not the account exists
  })
);

studyAuthRouter.post("/study/reset", rateLimit({ name: "study-reset", max: 12, minutes: 15, who: bodyEmail, message: "Too many tries. Please wait 15 minutes." }));
studyAuthRouter.post(
  "/study/reset",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = cleanEmail(req.body?.email);
    const password = String(req.body?.password || "");
    if (password.length < 8 || password.length > 200) return res.status(400).json({ error: "Choose a password of at least 8 characters." });
    if (!(await checkCode(email, "reset", req.body?.code))) return res.status(400).json({ error: "That code is not right, or it has expired. Ask for a new one." });
    const hashed = await bcrypt.hash(password, 10);
    // Having the emailed code also proves the address, so the account counts as confirmed.
    const u = (await pool.query("UPDATE study_users SET password_hash = $2, email_verified = true, last_login_at = now() WHERE email = $1 RETURNING *", [email, hashed])).rows[0];
    if (!u) return res.status(400).json({ error: "That code is not right, or it has expired. Ask for a new one." });
    res.json({ token: signStudyToken(u), user: publicUser(u) });
  })
);

studyAuthRouter.get(
  "/study/me",
  requireStudyUser,
  ah(async (req, res) => {
    await ensureStudyTables();
    const u = (await pool.query("SELECT * FROM study_users WHERE id = $1", [req.study.studyUserId])).rows[0];
    if (!u) return res.status(401).json({ error: "Please sign in again." });
    res.json({ user: publicUser(u) });
  })
);

// The account panel: change the name and the (optional) university or school. The email and role stay as they are.
studyAuthRouter.patch(
  "/study/profile",
  requireStudyUser,
  ah(async (req, res) => {
    await ensureStudyTables();
    const name = String(req.body?.fullName || "").trim().slice(0, 120);
    const inst = String(req.body?.institution || "").trim().slice(0, 160);
    if (!name) return res.status(400).json({ error: "Please enter your name." });
    const u = (await pool.query("UPDATE study_users SET full_name = $1, institution = $2 WHERE id = $3 RETURNING *", [name, inst || null, req.study.studyUserId])).rows[0];
    if (!u) return res.status(401).json({ error: "Please sign in again." });
    res.json({ user: publicUser(u) });
  })
);
