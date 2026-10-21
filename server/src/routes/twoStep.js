// Two-step sign-in for staff (authenticator-app codes + recovery codes).
//
//   POST /auth/login/mfa        public: finishes a sign-in after the password step
//   GET  /staff/2fa/status      signed in: is it on, how many recovery codes left
//   POST /staff/2fa/setup       signed in: start (secret + app link), not on yet
//   POST /staff/2fa/enable      signed in: confirm with a code, returns recovery codes ONCE
//   POST /staff/2fa/disable     signed in: needs password + a code
//   POST /staff/2fa/admin-reset signed in: platform admin / coordinator clears a colleague's
import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireStaff, signStaffToken } from "../lib/auth.js";
import { noteSignIn, revokeAllSessions } from "../lib/sessions.js";
import { passwordProblem } from "../lib/passwordRules.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";
import { ah } from "../lib/asyncRoute.js";
import { newSecret, otpauthUri, verifyCode } from "../lib/totp.js";
import {
  ensureTwoStepColumns,
  encryptSecret,
  decryptSecret,
  verifyMfaToken,
  checkSecondFactor,
  secondStepLocked,
  newRecoveryCodes,
  hashRecoveryCodes,
} from "../lib/twoStep.js";

export const twoStepRouter = Router();

// Staff: change your own password (2026-10-21; students already had this). Needs the current password; the new
// one follows the usual password rules (at least 10 characters, not common, not your email or name). Every other
// device is signed out, so anyone who knew the old password is locked out at once; this device stays signed in.
twoStepRouter.post("/staff/security/change-password", requireStaff, ah(async (req, res) => {
  const { currentPassword, newPassword } = req.body || {};
  if (!currentPassword || !newPassword) return res.status(400).json({ error: "Enter your current password and a new one." });
  if (newPassword === currentPassword) return res.status(400).json({ error: "Your new password must be different from the current one." });
  const staff = (await pool.query("SELECT * FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
  if (!staff || !staff.password_hash) return res.status(404).json({ error: "Account not found." });
  // 400, not 401: a wrong current password must not sign the person out.
  if (!(await bcrypt.compare(String(currentPassword), staff.password_hash))) return res.status(400).json({ error: "Your current password is not right." });
  const why = passwordProblem(String(newPassword), { email: staff.email, name: staff.full_name, minLength: 10 });
  if (why) return res.status(400).json({ error: why });
  await pool.query("UPDATE staff SET password_hash = $1 WHERE id = $2", [await bcrypt.hash(String(newPassword), 10), staff.id]);
  await revokeAllSessions(staff.id);
  res.json({ ok: true, token: signStaffToken(staff) });
}));

// small per-address limit on the public step (the per-person pause is in lib/twoStep.js)
const hits = new Map();
function limitPublic(req, res, next) {
  const key = req.ip || "unknown";
  const now = Date.now();
  let b = hits.get(key);
  if (!b || b.reset < now) b = { n: 0, reset: now + 15 * 60_000 };
  b.n += 1;
  hits.set(key, b);
  if (b.n > 60) return res.status(429).json({ error: "Too many attempts. Please wait 15 minutes and try again." });
  next();
}
setInterval(() => {
  const now = Date.now();
  for (const [k, b] of hits) if (b.reset < now) hits.delete(k);
}, 60_000).unref();

async function audit(req, action, targetId, reason) {
  try {
    const me = await pool.query("SELECT full_name FROM staff WHERE id = $1", [req.staff.staffId]);
    await pool.query(
      `INSERT INTO audit_log (institution_id, actor_staff_id, actor_name, actor_role, action, entity_type, entity_id, reason)
       VALUES ($1, $2, $3, $4, $5, 'staff', $6, $7)`,
      [
        req.staff.institutionId,
        req.staff.staffId,
        me.rows[0] ? me.rows[0].full_name : null,
        req.staff.isPlatformAdmin ? "platform_admin" : req.staff.isInstitutionCoordinator ? "coordinator" : "staff",
        action,
        targetId,
        reason || null,
      ]
    );
  } catch (err) {
    console.error("2fa audit failed:", err.message);
  }
}

// Same reply shape as the normal sign-in.
twoStepRouter.post(
  "/auth/login/mfa",
  limitPublic,
  ah(async (req, res) => {
    const { mfaToken, code } = req.body || {};
    let staffId;
    try {
      staffId = verifyMfaToken(mfaToken);
    } catch {
      return res.status(401).json({ error: "That sign-in step expired. Please enter your password again." });
    }
    await ensureTwoStepColumns();
    if (secondStepLocked(staffId)) {
      return res.status(429).json({ error: "Too many wrong codes. Please wait 15 minutes and try again." });
    }
    const ok = await checkSecondFactor(staffId, code);
    if (!ok) return res.status(401).json({ error: "That code is not right. Check your authenticator app and try again." });

    const r = await pool.query(
      `SELECT e.*, i.name AS institution_name, i.short_name AS institution_short,
              i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status
       FROM staff e JOIN institutions i ON i.id = e.institution_id WHERE e.id = $1`,
      [staffId]
    );
    const staff = r.rows[0];
    if (!staff) return res.status(401).json({ error: "Account not found." });
    if (isInstitutionLocked({ is_exempt: staff.institution_is_exempt, billing_status: staff.institution_billing_status })) {
      return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
    }
    noteSignIn(staff, req); // emails them if this is a new device
    res.json({
      token: signStaffToken(staff),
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
  })
);

twoStepRouter.get(
  "/staff/2fa/status",
  requireStaff,
  ah(async (req, res) => {
    await ensureTwoStepColumns();
    const r = await pool.query("SELECT totp_enabled, totp_recovery, totp_enabled_at FROM staff WHERE id = $1", [req.staff.staffId]);
    const row = r.rows[0] || {};
    const privileged = !!(req.staff.isPlatformAdmin || req.staff.isInstitutionCoordinator || req.staff.isVc || req.staff.isRegistrar || req.staff.isAccounts);
    res.json({
      enabled: !!row.totp_enabled,
      enabledAt: row.totp_enabled_at || null,
      recoveryCodesLeft: Array.isArray(row.totp_recovery) ? row.totp_recovery.length : 0,
      recommended: privileged,
      canResetOthers: !!(req.staff.isPlatformAdmin || req.staff.isInstitutionCoordinator),
    });
  })
);

twoStepRouter.post(
  "/staff/2fa/setup",
  requireStaff,
  ah(async (req, res) => {
    await ensureTwoStepColumns();
    const r = await pool.query("SELECT email, totp_enabled FROM staff WHERE id = $1", [req.staff.staffId]);
    const row = r.rows[0];
    if (!row) return res.status(404).json({ error: "Account not found." });
    if (row.totp_enabled) return res.status(400).json({ error: "Two-step sign-in is already on. Turn it off first to set up a new phone." });
    const secret = newSecret();
    await pool.query("UPDATE staff SET totp_secret = $2, totp_enabled = false WHERE id = $1", [req.staff.staffId, encryptSecret(secret)]);
    res.json({ secret, uri: otpauthUri({ secret, account: row.email }) });
  })
);

twoStepRouter.post(
  "/staff/2fa/enable",
  requireStaff,
  ah(async (req, res) => {
    await ensureTwoStepColumns();
    const r = await pool.query("SELECT totp_secret, totp_enabled FROM staff WHERE id = $1", [req.staff.staffId]);
    const row = r.rows[0];
    if (!row || !row.totp_secret) return res.status(400).json({ error: "Start the setup first." });
    if (row.totp_enabled) return res.status(400).json({ error: "Two-step sign-in is already on." });
    if (secondStepLocked(req.staff.staffId)) return res.status(429).json({ error: "Too many wrong codes. Please wait 15 minutes." });
    const step = verifyCode(decryptSecret(row.totp_secret), (req.body || {}).code);
    if (!step) return res.status(400).json({ error: "That code is not right. Check the app and try the new code." });
    const codes = newRecoveryCodes(8);
    await pool.query(
      "UPDATE staff SET totp_enabled = true, totp_enabled_at = now(), totp_recovery = $2::jsonb, totp_last_step = $3 WHERE id = $1",
      [req.staff.staffId, JSON.stringify(hashRecoveryCodes(codes)), step]
    );
    await audit(req, "staff.2fa_enabled", req.staff.staffId);
    res.json({ recoveryCodes: codes });
  })
);

twoStepRouter.post(
  "/staff/2fa/disable",
  requireStaff,
  ah(async (req, res) => {
    await ensureTwoStepColumns();
    const { password, code } = req.body || {};
    const r = await pool.query("SELECT password_hash, totp_enabled FROM staff WHERE id = $1", [req.staff.staffId]);
    const row = r.rows[0];
    if (!row) return res.status(404).json({ error: "Account not found." });
    if (!row.totp_enabled) return res.status(400).json({ error: "Two-step sign-in is not on." });
    if (!password || !(await bcrypt.compare(String(password), row.password_hash))) {
      return res.status(401).json({ error: "Your password is not right." });
    }
    if (secondStepLocked(req.staff.staffId)) return res.status(429).json({ error: "Too many wrong codes. Please wait 15 minutes." });
    if (!(await checkSecondFactor(req.staff.staffId, code))) {
      return res.status(401).json({ error: "That code is not right." });
    }
    await pool.query(
      "UPDATE staff SET totp_enabled = false, totp_secret = NULL, totp_recovery = NULL, totp_last_step = 0, totp_enabled_at = NULL WHERE id = $1",
      [req.staff.staffId]
    );
    await audit(req, "staff.2fa_disabled", req.staff.staffId);
    res.json({ ok: true });
  })
);

// A colleague lost their phone and their recovery codes.
twoStepRouter.post(
  "/staff/2fa/admin-reset",
  requireStaff,
  ah(async (req, res) => {
    await ensureTwoStepColumns();
    const email = String((req.body || {}).email || "").trim();
    if (!req.staff.isPlatformAdmin && !req.staff.isInstitutionCoordinator) {
      return res.status(403).json({ error: "Only an institution coordinator or the platform admin can do this." });
    }
    const r = await pool.query("SELECT id, institution_id, is_platform_admin, full_name FROM staff WHERE lower(email) = lower($1)", [email]);
    const target = r.rows[0];
    if (!target) return res.status(404).json({ error: "No staff account with that email." });
    if (!req.staff.isPlatformAdmin) {
      if (target.institution_id !== req.staff.institutionId || target.is_platform_admin) {
        return res.status(403).json({ error: "You can only reset staff at your own institution." });
      }
    }
    await pool.query(
      "UPDATE staff SET totp_enabled = false, totp_secret = NULL, totp_recovery = NULL, totp_last_step = 0, totp_enabled_at = NULL WHERE id = $1",
      [target.id]
    );
    await audit(req, "staff.2fa_reset_by_admin", target.id, `Two-step sign-in cleared for ${target.full_name}`);
    res.json({ ok: true, name: target.full_name });
  })
);
