import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { signExaminerToken } from "../lib/auth.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";

export const authRouter = Router();

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Lecturer self-registration (see DECISIONS.md "Lecturer self-
// registration"). Any DUFUHS (or other onboarded institution) lecturer
// can create their own examiner account — no admin-approval step, same
// immediate access a seeded account already has. The institution is
// assigned by matching the signup email's domain against
// institutions.email_domain; if nothing matches, there's no
// institution to assign the account to, so signup is rejected with a
// clear message rather than silently creating an orphaned account or
// guessing.
authRouter.post("/examiner/register", async (req, res) => {
  const { fullName, email, password } = req.body || {};
  const trimmedName = (fullName || "").trim();
  const trimmedEmail = (email || "").trim().toLowerCase();

  if (!trimmedName || !trimmedEmail || !password) {
    return res.status(400).json({ error: "Full name, email, and password are required." });
  }
  if (!EMAIL_RE.test(trimmedEmail)) {
    return res.status(400).json({ error: "Enter a valid email address." });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const domain = trimmedEmail.split("@")[1];
  const instResult = await pool.query(
    "SELECT * FROM institutions WHERE email_domain IS NOT NULL AND lower(email_domain) = lower($1)",
    [domain]
  );
  const institution = instResult.rows[0];
  if (!institution) {
    return res.status(400).json({
      error: "We couldn't match your email to a registered institution. Contact your institution to get it added to Invigil, or check with your IT/exams office.",
    });
  }
  // Institution billing / paywall (see DECISIONS.md "Institution
  // billing") — a locked institution can't onboard new accounts either,
  // same block as login.
  if (isInstitutionLocked(institution)) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  const existing = await pool.query("SELECT id FROM examiners WHERE lower(email) = $1", [trimmedEmail]);
  if (existing.rowCount > 0) {
    return res.status(409).json({ error: "An account with that email already exists — sign in instead." });
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const result = await pool.query(
    `INSERT INTO examiners (institution_id, email, password_hash, full_name)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [institution.id, trimmedEmail, passwordHash, trimmedName]
  );
  const examiner = result.rows[0];
  const token = signExaminerToken(examiner);
  res.status(201).json({
    token,
    examiner: {
      id: examiner.id,
      fullName: examiner.full_name,
      email: examiner.email,
      institutionId: institution.id,
      institutionName: institution.name,
      institutionShort: institution.short_name,
      isPlatformAdmin: !!examiner.is_platform_admin,
    },
  });
});

authRouter.post("/auth/login", async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const result = await pool.query(
    `SELECT e.*, i.name AS institution_name, i.short_name AS institution_short,
            i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status
     FROM examiners e JOIN institutions i ON i.id = e.institution_id
     WHERE lower(e.email) = lower($1)`,
    [email.trim()]
  );
  const examiner = result.rows[0];
  if (!examiner) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  const ok = await bcrypt.compare(password, examiner.password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  // Institution billing / paywall (see DECISIONS.md "Institution
  // billing") — checked here (not just on the next authenticated
  // request) so a locked-out examiner is told clearly at login rather
  // than being handed a token that fails on first use.
  if (
    isInstitutionLocked({
      is_exempt: examiner.institution_is_exempt,
      billing_status: examiner.institution_billing_status,
    })
  ) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }
  const token = signExaminerToken(examiner);
  res.json({
    token,
    examiner: {
      id: examiner.id,
      fullName: examiner.full_name,
      email: examiner.email,
      institutionId: examiner.institution_id,
      institutionName: examiner.institution_name,
      institutionShort: examiner.institution_short,
      isPlatformAdmin: !!examiner.is_platform_admin,
    },
  });
});
