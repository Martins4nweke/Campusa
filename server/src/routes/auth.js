import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { signStaffToken } from "../lib/auth.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";
import { sendMail } from "../lib/mailer.js";
import { ah } from "../lib/asyncRoute.js";
import { passwordProblem } from "../lib/passwordRules.js";
import { storedResetToken, resetTokenLookup } from "../lib/tokenHash.js";
import { noteSignIn, revokeAllSessions } from "../lib/sessions.js";
import { needsSecondStep, signMfaToken } from "../lib/twoStep.js";

export const authRouter = Router();

const MIN_PASSWORD_LENGTH = 8;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

// Forgot password (see DECISIONS.md "Forgot password: staff + student
// portal"). Same crypto.randomBytes(24).toString("hex") + expiry-column
// shape as admission.js's accept_token, and the same CLIENT_URL env var
// it already reads to build a frontend link from a server route. Kept
// short (1 hour) — unlike the admission offer link (days, because it's
// a one-time onboarding step someone might not see right away), this is
// a live "I'm locked out right now" flow, so a stale, still-valid reset
// link sitting in an old email is a bigger risk than someone needing to
// re-request it once.
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const CLIENT_URL = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";

function resetUrlFor(role, token) {
  const base = (CLIENT_URL.split(",")[0] || "").trim().replace(/\/$/, "");
  return `${base || "https://your-institution-portal"}/${role}/reset-password/${token}`;
}

// Deliberately the same response whether or not the email matched an
// account (see DECISIONS.md) — a "no account with that email" response
// would let anyone probe which addresses are registered staff. The
// actual email only goes out when there IS a match; a non-match just
// silently does nothing and returns the same generic message.
authRouter.post("/auth/forgot-password", ah(async (req, res) => {
  const email = ((req.body || {}).email || "").trim().toLowerCase();
  const generic = { message: "If that email has a Varsitor staff account, we've sent a password reset link." };
  if (!email) return res.status(400).json({ error: "Email is required." });

  const result = await pool.query("SELECT id, full_name FROM staff WHERE lower(email) = $1", [email]);
  const staff = result.rows[0];
  if (!staff) return res.json(generic);

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await pool.query("UPDATE staff SET reset_token = $1, reset_token_expires_at = $2 WHERE id = $3", [
    storedResetToken(token),
    expiresAt,
    staff.id,
  ]);

  const resetUrl = resetUrlFor("staff", token);
  await sendMail({
    to: email,
    subject: "Reset your Varsitor password",
    text:
      `Hi ${staff.full_name},\n\nSomeone (hopefully you) asked to reset your Varsitor password.\n\n` +
      `Reset it here: ${resetUrl}\n\nThis link expires in 1 hour. If you didn't request this, you can ignore this email.`,
    html:
      `<p>Hi ${staff.full_name},</p>` +
      `<p>Someone (hopefully you) asked to reset your Varsitor password.</p>` +
      `<p><a href="${resetUrl}">Reset your password</a> — this link expires in 1 hour.</p>` +
      `<p>If you didn't request this, you can ignore this email.</p>`,
  });

  res.json(generic);
}));

authRouter.post("/auth/reset-password", ah(async (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password) {
    return res.status(400).json({ error: "Reset token and new password are required." });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const result = await pool.query(
    `SELECT s.*, i.name AS institution_name, i.short_name AS institution_short,
            i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status
     FROM staff s JOIN institutions i ON i.id = s.institution_id
     WHERE s.reset_token = ANY($1::text[])`,
    [resetTokenLookup(token)]
  );
  const staff = result.rows[0];
  if (!staff || !staff.reset_token_expires_at || new Date(staff.reset_token_expires_at) < new Date()) {
    return res.status(400).json({ error: "That reset link is invalid or has expired — request a new one." });
  }

  const why = passwordProblem(password, { email: staff.email, name: staff.full_name });
  if (why) return res.status(400).json({ error: why });
  const passwordHash = await bcrypt.hash(password, 10);
  await pool.query(
    "UPDATE staff SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL WHERE id = $2",
    [passwordHash, staff.id]
  );

  // Signs them straight in, same as register/login — no reason to make
  // someone who just proved account ownership via the emailed link go
  // type the password they just set a second time.
  const freshStaff = { ...staff, password_hash: passwordHash };
  await revokeAllSessions(staff.id); // a new password signs out every old sign-in
  // Two-step sign-in is on: do NOT hand out a session just because the link was opened.
  if (await needsSecondStep(staff.id)) return res.json({ needsSignIn: true });
  const jwtToken = signStaffToken(freshStaff);
  res.json({
    token: jwtToken,
    staff: {
      id: staff.id,
      fullName: staff.full_name,
      email: staff.email,
      institutionId: staff.institution_id,
      institutionName: staff.institution_name,
      institutionShort: staff.institution_short,
      isPlatformAdmin: !!staff.is_platform_admin,
      isInstitutionCoordinator: !!staff.is_institution_coordinator,
      isVc: !!staff.is_vc,
      isRegistrar: !!staff.is_registrar,
      isAccounts: !!staff.is_accounts,
    },
  });
}));

// Lecturer self-registration (see DECISIONS.md "Lecturer self-
// registration"). Any DUFUHS (or other onboarded institution) lecturer
// can create their own staff account — no admin-approval step, same
// immediate access a seeded account already has. The institution is
// assigned by matching the signup email's domain against
// institutions.email_domain; if nothing matches, there's no
// institution to assign the account to, so signup is rejected with a
// clear message rather than silently creating an orphaned account or
// guessing.
authRouter.post("/staff/register", ah(async (req, res) => {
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
      error: "We couldn't match your email to a registered institution. Contact your institution to get it added to Varsitor, or check with your IT/exams office.",
    });
  }
  // Institution billing / paywall (see DECISIONS.md "Institution
  // billing") — a locked institution can't onboard new accounts either,
  // same block as login.
  if (isInstitutionLocked(institution)) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  const existing = await pool.query("SELECT id FROM staff WHERE lower(email) = $1", [trimmedEmail]);
  if (existing.rowCount > 0) {
    return res.status(409).json({ error: "An account with that email already exists — sign in instead." });
  }

  const why = passwordProblem(password, { email: trimmedEmail, name: trimmedName });
  if (why) return res.status(400).json({ error: why });
  const passwordHash = await bcrypt.hash(password, 10);
  const result = await pool.query(
    `INSERT INTO staff (institution_id, email, password_hash, full_name)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [institution.id, trimmedEmail, passwordHash, trimmedName]
  );
  let staff = result.rows[0];
  // The Church (department branding): a sign-up through a department link joins that department.
  const wantCode = String(req.body?.department || "").trim().slice(0, 40);
  if (wantCode && institution.brand_by_department) {
    try {
      const dep = await pool.query("SELECT id FROM departments WHERE institution_id = $1 AND lower(short_code) = lower($2)", [institution.id, wantCode]);
      if (dep.rows[0]) {
        await pool.query("UPDATE staff SET department_id = $2 WHERE id = $1", [staff.id, dep.rows[0].id]);
        await pool.query("INSERT INTO staff_department_members (staff_id, department_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [staff.id, dep.rows[0].id]).catch(() => {});
        staff = { ...staff, department_id: dep.rows[0].id };
        await sendMail({
          to: trimmedEmail,
          subject: "Welcome to Varsitor",
          text: `Hello ${trimmedName},\n\nYour Varsitor account is ready. You can sign in with this email address and the password you chose.`,
        });
      }
    } catch (err) {
      console.warn("[register] department step skipped:", err.message);
    }
  }
  const token = signStaffToken(staff);
  res.status(201).json({
    token,
    staff: {
      id: staff.id,
      fullName: staff.full_name,
      email: staff.email,
      institutionId: institution.id,
      institutionName: institution.name,
      institutionShort: institution.short_name,
      isPlatformAdmin: !!staff.is_platform_admin,
      isInstitutionCoordinator: !!staff.is_institution_coordinator,
      isVc: !!staff.is_vc,
      isRegistrar: !!staff.is_registrar,
      isAccounts: !!staff.is_accounts,
    },
  });
}));

authRouter.post("/auth/login", ah(async (req, res) => {
  const { email, password } = req.body;
  if (!email || !password) {
    return res.status(400).json({ error: "Email and password are required." });
  }
  const result = await pool.query(
    `SELECT e.*, i.name AS institution_name, i.short_name AS institution_short,
            i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status
     FROM staff e JOIN institutions i ON i.id = e.institution_id
     WHERE lower(e.email) = lower($1)`,
    [email.trim()]
  );
  const staff = result.rows[0];
  if (!staff) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  const ok = await bcrypt.compare(password, staff.password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Incorrect email or password." });
  }
  // Institution billing / paywall (see DECISIONS.md "Institution
  // billing") — checked here (not just on the next authenticated
  // request) so a locked-out staff is told clearly at login rather
  // than being handed a token that fails on first use.
  if (
    isInstitutionLocked({
      is_exempt: staff.institution_is_exempt,
      billing_status: staff.institution_billing_status,
    })
  ) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }
  // Two-step sign-in: password was right, now ask for the 6-digit code.
  if (await needsSecondStep(staff.id)) {
    return res.json({ mfaRequired: true, mfaToken: signMfaToken(staff.id) });
  }
  noteSignIn(staff, req); // emails them if this is a new device
  const token = signStaffToken(staff);
  res.json({
    token,
    staff: {
      id: staff.id,
      fullName: staff.full_name,
      email: staff.email,
      institutionId: staff.institution_id,
      institutionName: staff.institution_name,
      institutionShort: staff.institution_short,
      isPlatformAdmin: !!staff.is_platform_admin,
      isInstitutionCoordinator: !!staff.is_institution_coordinator,
      isVc: !!staff.is_vc,
      isRegistrar: !!staff.is_registrar,
      isAccounts: !!staff.is_accounts,
    },
  });
}));
