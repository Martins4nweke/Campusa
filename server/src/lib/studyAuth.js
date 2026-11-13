// Ossevia Study accounts (2026-11-01, Study step 1). Separate people from Varsitor staff and students:
// someone outside any institution signs up with an email and password and picks "student" or "lecturer".
// The table lives in the shared database; the Study server (src/study.js) is the only one that uses it.
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";

const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";
const EXPIRY = "30d"; // a student can study for hours; the sign-in should not drop them mid-session

let ready = null;
export function ensureStudyTables() {
  if (!ready) {
    ready = pool
      .query(`CREATE TABLE IF NOT EXISTS study_users (
        id            UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        email         TEXT NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        full_name     TEXT NOT NULL,
        role          TEXT NOT NULL CHECK (role IN ('student','lecturer')),
        created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
        last_login_at TIMESTAMPTZ
      )`)
      // Accounts made before email confirmation existed stay confirmed; new sign-ups set it to false until the code is entered.
      .then(() => pool.query("ALTER TABLE study_users ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT true"))
      .then(() => pool.query("ALTER TABLE study_users ADD COLUMN IF NOT EXISTS institution TEXT"))
      .then(() => pool.query("ALTER TABLE study_users ADD COLUMN IF NOT EXISTS country TEXT"))
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

export function signStudyToken(u) {
  return jwt.sign({ studyUserId: u.id, role: u.role, email: u.email }, SECRET, { expiresIn: EXPIRY });
}

// Sets req.study = { studyUserId, role, email } (no database call: the token is signed and short of secrets).
export function requireStudyUser(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Please sign in." });
  try {
    const p = jwt.verify(token, SECRET);
    if (!p.studyUserId) return res.status(401).json({ error: "Please sign in." });
    req.study = { studyUserId: p.studyUserId, role: p.role === "lecturer" ? "lecturer" : "student", email: p.email };
    next();
  } catch {
    res.status(401).json({ error: "Your sign-in has expired. Please sign in again." });
  }
}
