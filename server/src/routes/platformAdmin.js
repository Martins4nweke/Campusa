import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireExaminer, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8; // matches /examiner/register's convention in auth.js

// Institution that domain-less platform-admin-only accounts get tied
// to purely to satisfy examiners.institution_id's NOT NULL constraint
// (see DECISIONS.md "Institution billing" / seed.js's own
// PLATFORM_ADMIN_EMAIL account, which established this pattern first).
// is_platform_admin is what actually grants access — this FK is not a
// real institutional relationship, it's short_name lookup so it works
// on any deployment reseeded from schema.sql, not a hardcoded id.
async function findFallbackInstitutionId() {
  const result = await pool.query("SELECT id FROM institutions WHERE short_name = 'DUFUHS'");
  if (result.rows[0]) return result.rows[0].id;
  // No DUFUHS row (e.g. a deployment that never ran the seed) — fall
  // back to whatever institution exists first rather than hard-failing
  // the whole promote feature.
  const anyInst = await pool.query("SELECT id FROM institutions ORDER BY created_at LIMIT 1");
  return anyInst.rows[0] ? anyInst.rows[0].id : null;
}

// Platform-admin routes for institution billing (see DECISIONS.md
// "Institution billing") — manual/offline billing: the platform owner
// collects payment outside the app (bank transfer, invoice) and marks
// an institution as paid/locked here. Only reachable by a seeded
// platform-admin account (`is_platform_admin` on examiners), which is
// a global super-admin tier separate from course coordinator/
// co-invigilator.
export const platformAdminRouter = Router();
// Scoped to "/platform-admin" specifically (not left path-less like the
// requireExaminer-only routers elsewhere) — this router needs an EXTRA
// permission on top of requireExaminer, and mounting it among the other
// requireExaminer-gated routers means a path-less .use() here would run
// for every /api/* request that falls through to it, wrongly 403'ing a
// plain (non-platform-admin) examiner's request meant for a router
// mounted later (e.g. lecturesRouter) before it ever got there. Scoping
// the path means this middleware only runs for platform-admin's own
// routes, so mount order among the requireExaminer-gated group stops
// mattering for this router.
platformAdminRouter.use("/platform-admin", requireExaminer, requirePlatformAdmin);

// List every institution with its billing state, for context (not
// institution-scoped — a platform admin sees all of them).
platformAdminRouter.get(
  "/platform-admin/institutions",
  ah(async (_req, res) => {
    const result = await pool.query(
      `SELECT i.*,
              (SELECT count(*) FROM examiners e WHERE e.institution_id = i.id) AS examiner_count,
              (SELECT count(*) FROM courses c WHERE c.institution_id = i.id) AS course_count
       FROM institutions i
       ORDER BY i.name`
    );
    res.json({ institutions: result.rows });
  })
);

// Routine billing admin: flip active/locked and jot a free-text note.
// Deliberately does NOT touch `is_exempt` — that's a one-time,
// deliberate flag for DUFUHS, not part of routine billing admin (see
// DECISIONS.md).
platformAdminRouter.patch(
  "/platform-admin/institutions/:id/billing",
  ah(async (req, res) => {
    const { billingStatus, billingNote } = req.body || {};
    if (billingStatus !== "active" && billingStatus !== "locked") {
      return res.status(400).json({ error: "billingStatus must be 'active' or 'locked'." });
    }
    const result = await pool.query(
      `UPDATE institutions
       SET billing_status = $1, billing_note = $2, billing_updated_at = now()
       WHERE id = $3
       RETURNING *`,
      [billingStatus, typeof billingNote === "string" ? billingNote : null, req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Institution not found." });
    }
    res.json({ institution: result.rows[0] });
  })
);

// Onboard a brand-new institution. This didn't exist anywhere before —
// self-registration (`POST /examiner/register`) only ever MATCHES an
// existing institution by email domain, it never creates one — so
// without this route there would be no way to have a second, paying
// institution on the platform at all (see DECISIONS.md).
platformAdminRouter.post(
  "/platform-admin/institutions",
  ah(async (req, res) => {
    const { name, shortName, emailDomain } = req.body || {};
    const trimmedName = (name || "").trim();
    if (!trimmedName) {
      return res.status(400).json({ error: "Institution name is required." });
    }
    const domain = emailDomain ? emailDomain.trim().toLowerCase() : null;
    try {
      const result = await pool.query(
        `INSERT INTO institutions (name, short_name, email_domain)
         VALUES ($1, $2, $3)
         RETURNING *`,
        [trimmedName, shortName ? shortName.trim() : null, domain]
      );
      res.status(201).json({ institution: result.rows[0] });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "An institution with that name already exists." });
      }
      throw err;
    }
  })
);

// ---- Platform admin management (promote/revoke by email) ----
// See DECISIONS.md "Institution billing" for why this exists: before
// this, the ONLY way to create a second platform admin was a raw SQL
// UPDATE/seed edit against production. This lets the platform owner
// grant the role to any email — including one that doesn't belong to
// any institution's domain at all (e.g. a personal @gmail.com address)
// — from the UI.

// List everyone currently holding the flag, so the UI can show who has
// this power (and who to revoke it from).
platformAdminRouter.get(
  "/platform-admin/admins",
  ah(async (_req, res) => {
    const result = await pool.query(
      `SELECT id, email, full_name, created_at
       FROM examiners
       WHERE is_platform_admin = true
       ORDER BY created_at`
    );
    res.json({ admins: result.rows });
  })
);

// Promote by email — creating the examiner account first if none
// exists yet. Deliberately does NOT check institution email-domain
// matching (unlike /examiner/register): a platform admin isn't scoped
// to an institution, so a domain match would be the wrong gate here,
// not just an unnecessary one.
platformAdminRouter.post(
  "/platform-admin/admins",
  ah(async (req, res) => {
    const { email, fullName, password } = req.body || {};
    const trimmedEmail = (email || "").trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }

    const existing = await pool.query("SELECT * FROM examiners WHERE lower(email) = $1", [trimmedEmail]);

    if (existing.rowCount > 0) {
      // Already an examiner account — just flip the flag. fullName/
      // password are ignored here (existing credentials shouldn't be
      // silently overwritten by a promote action) except that a
      // provided fullName is used to update full_name, since that's a
      // harmless, useful bit of tidying and not a security-relevant
      // change the way a password swap would be.
      const trimmedName = typeof fullName === "string" ? fullName.trim() : "";
      const result = await pool.query(
        `UPDATE examiners
         SET is_platform_admin = true,
             full_name = CASE WHEN $2 <> '' THEN $2 ELSE full_name END
         WHERE id = $1
         RETURNING id, email, full_name, is_platform_admin`,
        [existing.rows[0].id, trimmedName]
      );
      const row = result.rows[0];
      return res.json({
        examiner: { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin },
        created: false,
      });
    }

    // No existing account — create one. Requires fullName + password
    // since there's no prior account to fall back on.
    const trimmedName = (fullName || "").trim();
    if (!trimmedName || !password) {
      return res.status(400).json({ error: "Full name and password are required to create a new account." });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    }

    const institutionId = await findFallbackInstitutionId();
    if (!institutionId) {
      return res.status(500).json({ error: "No institution exists to associate a new platform-admin account with." });
    }

    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO examiners (institution_id, email, password_hash, full_name, is_platform_admin)
       VALUES ($1, $2, $3, $4, true)
       RETURNING id, email, full_name, is_platform_admin`,
      [institutionId, trimmedEmail, passwordHash, trimmedName]
    );
    const row = result.rows[0];
    res.status(201).json({
      examiner: { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin },
      created: true,
    });
  })
);

// Revoke platform-admin status. Guarded against removing the LAST
// remaining platform admin — granting a permanent, unrevokable
// superpower with no undo is one gap; accidentally locking every
// platform admin out of the console that grants/revokes the role is a
// worse one (nobody left who could self-recover without going back to
// raw SQL, the exact thing this feature exists to avoid). Detecting it
// is a cheap COUNT(*) before the UPDATE.
platformAdminRouter.delete(
  "/platform-admin/admins/:examinerId",
  ah(async (req, res) => {
    const { examinerId } = req.params;
    const target = await pool.query("SELECT id, is_platform_admin FROM examiners WHERE id = $1", [examinerId]);
    if (target.rowCount === 0) {
      return res.status(404).json({ error: "Examiner not found." });
    }
    if (!target.rows[0].is_platform_admin) {
      return res.json({ examiner: { id: target.rows[0].id, isPlatformAdmin: false } });
    }

    const countResult = await pool.query("SELECT count(*) FROM examiners WHERE is_platform_admin = true");
    if (Number(countResult.rows[0].count) <= 1) {
      return res.status(400).json({ error: "Can't remove the last remaining platform admin." });
    }

    const result = await pool.query(
      `UPDATE examiners SET is_platform_admin = false WHERE id = $1
       RETURNING id, email, full_name, is_platform_admin`,
      [examinerId]
    );
    const row = result.rows[0];
    res.json({ examiner: { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin } });
  })
);
