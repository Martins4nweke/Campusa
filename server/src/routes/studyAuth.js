// MedVR Study sign-up and sign-in. Email + password; the person chooses "student" or "lecturer".
// (Email confirmation and password reset are not built yet.)
import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { ensureStudyTables, signStudyToken, requireStudyUser } from "../lib/studyAuth.js";

export const studyAuthRouter = Router();

const bodyEmail = (r) => (r.body && r.body.email) || "";
const publicUser = (u) => ({ id: u.id, email: u.email, fullName: u.full_name, role: u.role });
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

studyAuthRouter.post("/study/signup", rateLimit({ name: "study-signup", max: 20, minutes: 60, who: bodyEmail }), rateLimit({ name: "study-signup-ip", max: 300, minutes: 60 }));
studyAuthRouter.post(
  "/study/signup",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const fullName = String(req.body?.fullName || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const password = String(req.body?.password || "");
    const role = req.body?.role === "lecturer" ? "lecturer" : req.body?.role === "student" ? "student" : null;
    if (!fullName) return res.status(400).json({ error: "Please enter your name." });
    if (!EMAIL.test(email) || email.length > 200) return res.status(400).json({ error: "Please enter a valid email address." });
    if (password.length < 8 || password.length > 200) return res.status(400).json({ error: "Choose a password of at least 8 characters." });
    if (!role) return res.status(400).json({ error: "Please choose student or lecturer." });
    const hash = await bcrypt.hash(password, 10);
    const r = await pool.query(
      "INSERT INTO study_users (email, password_hash, full_name, role) VALUES ($1,$2,$3,$4) ON CONFLICT (email) DO NOTHING RETURNING *",
      [email, hash, fullName, role]
    );
    if (!r.rowCount) return res.status(409).json({ error: "That email already has an account. Please sign in." });
    const u = r.rows[0];
    res.json({ token: signStudyToken(u), user: publicUser(u) });
  })
);

studyAuthRouter.post("/study/login", rateLimit({ name: "study-login", max: 8, minutes: 15, who: bodyEmail, message: "Too many sign-in attempts. Please wait 15 minutes and try again." }), rateLimit({ name: "study-login-ip", max: 2000, minutes: 15 }));
studyAuthRouter.post(
  "/study/login",
  ah(async (req, res) => {
    await ensureStudyTables();
    const email = String(req.body?.email || "").trim().toLowerCase();
    const password = String(req.body?.password || "");
    const u = (await pool.query("SELECT * FROM study_users WHERE email = $1", [email])).rows[0];
    const ok = u ? await bcrypt.compare(password, u.password_hash) : false;
    if (!ok) return res.status(401).json({ error: "Email or password is not right." });
    pool.query("UPDATE study_users SET last_login_at = now() WHERE id = $1", [u.id]).catch(() => {});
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
