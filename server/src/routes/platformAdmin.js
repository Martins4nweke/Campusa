import { Router } from "express";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const MIN_PASSWORD_LENGTH = 8; // matches /staff/register's convention in auth.js

// Institution that domain-less platform-admin-only accounts get tied
// to purely to satisfy staff.institution_id's NOT NULL constraint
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
// platform-admin account (`is_platform_admin` on staff), which is
// a global super-admin tier separate from course coordinator/
// co-invigilator.
export const platformAdminRouter = Router();
// Scoped to "/platform-admin" specifically (not left path-less like the
// requireStaff-only routers elsewhere) — this router needs an EXTRA
// permission on top of requireStaff, and mounting it among the other
// requireStaff-gated routers means a path-less .use() here would run
// for every /api/* request that falls through to it, wrongly 403'ing a
// plain (non-platform-admin) staff's request meant for a router
// mounted later (e.g. lecturesRouter) before it ever got there. Scoping
// the path means this middleware only runs for platform-admin's own
// routes, so mount order among the requireStaff-gated group stops
// mattering for this router.
platformAdminRouter.use("/platform-admin", requireStaff, requirePlatformAdmin);

// List every institution with its billing state, for context (not
// institution-scoped — a platform admin sees all of them).
platformAdminRouter.get(
  "/platform-admin/institutions",
  ah(async (_req, res) => {
    const result = await pool.query(
      `SELECT i.*,
              (SELECT count(*) FROM staff e WHERE e.institution_id = i.id) AS staff_count,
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

// Retention settings — how long proctoring media (face/screen snapshots,
// voice-evidence clips) is kept before the purge job deletes it (see
// jobs/purgeRetention.js and DECISIONS.md "Proctoring media retention:
// platform-admin settings UI"). Previously only settable by hand-editing
// the database; this is the one place in the app that can change them.
// Deliberately its own route rather than folded into /billing — a
// billing-status toggle and a retention-window change are different
// kinds of admin action with different blast radii, and keeping them
// separate means a bug in one PATCH can't accidentally touch the other.
platformAdminRouter.patch(
  "/platform-admin/institutions/:id/retention",
  ah(async (req, res) => {
    const { snapshotRetentionDays, flaggedHoldBufferDays } = req.body || {};
    const retention = Number(snapshotRetentionDays);
    const buffer = Number(flaggedHoldBufferDays);
    if (!Number.isInteger(retention) || retention < 1 || retention > 3650) {
      return res.status(400).json({ error: "snapshotRetentionDays must be a whole number of days, 1-3650." });
    }
    if (!Number.isInteger(buffer) || buffer < 0 || buffer > 3650) {
      return res.status(400).json({ error: "flaggedHoldBufferDays must be a whole number of days, 0-3650." });
    }
    const result = await pool.query(
      `UPDATE institutions
       SET snapshot_retention_days = $1, flagged_hold_buffer_days = $2
       WHERE id = $3
       RETURNING *`,
      [retention, buffer, req.params.id]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Institution not found." });
    }
    res.json({ institution: result.rows[0] });
  })
);

// Onboard a brand-new institution. This didn't exist anywhere before —
// self-registration (`POST /staff/register`) only ever MATCHES an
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
       FROM staff
       WHERE is_platform_admin = true
       ORDER BY created_at`
    );
    res.json({ admins: result.rows });
  })
);

// Promote by email — creating the staff account first if none
// exists yet. Deliberately does NOT check institution email-domain
// matching (unlike /staff/register): a platform admin isn't scoped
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

    const existing = await pool.query("SELECT * FROM staff WHERE lower(email) = $1", [trimmedEmail]);

    if (existing.rowCount > 0) {
      // Already a staff account — just flip the flag. fullName/
      // password are ignored here (existing credentials shouldn't be
      // silently overwritten by a promote action) except that a
      // provided fullName is used to update full_name, since that's a
      // harmless, useful bit of tidying and not a security-relevant
      // change the way a password swap would be.
      const trimmedName = typeof fullName === "string" ? fullName.trim() : "";
      const result = await pool.query(
        `UPDATE staff
         SET is_platform_admin = true,
             full_name = CASE WHEN $2 <> '' THEN $2 ELSE full_name END
         WHERE id = $1
         RETURNING id, email, full_name, is_platform_admin`,
        [existing.rows[0].id, trimmedName]
      );
      const row = result.rows[0];
      return res.json({
        staff: { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin },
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
      `INSERT INTO staff (institution_id, email, password_hash, full_name, is_platform_admin)
       VALUES ($1, $2, $3, $4, true)
       RETURNING id, email, full_name, is_platform_admin`,
      [institutionId, trimmedEmail, passwordHash, trimmedName]
    );
    const row = result.rows[0];
    res.status(201).json({
      staff: { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin },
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
  "/platform-admin/admins/:staffId",
  ah(async (req, res) => {
    const { staffId } = req.params;
    const target = await pool.query("SELECT id, is_platform_admin FROM staff WHERE id = $1", [staffId]);
    if (target.rowCount === 0) {
      return res.status(404).json({ error: "Staff not found." });
    }
    if (!target.rows[0].is_platform_admin) {
      return res.json({ staff: { id: target.rows[0].id, isPlatformAdmin: false } });
    }

    const countResult = await pool.query("SELECT count(*) FROM staff WHERE is_platform_admin = true");
    if (Number(countResult.rows[0].count) <= 1) {
      return res.status(400).json({ error: "Can't remove the last remaining platform admin." });
    }

    const result = await pool.query(
      `UPDATE staff SET is_platform_admin = false WHERE id = $1
       RETURNING id, email, full_name, is_platform_admin`,
      [staffId]
    );
    const row = result.rows[0];
    res.json({ staff: { id: row.id, email: row.email, fullName: row.full_name, isPlatformAdmin: row.is_platform_admin } });
  })
);

// ---- Institution Coordinator assignment (see PLATFORM_BLUEPRINT.md
// §1) ---- A platform admin creates exactly one Institution Coordinator
// account per institution, per the VC's own offline choice communicated
// to the platform admin — this route does the same promote-by-email,
// create-if-missing pattern as the platform-admin routes above, just
// scoped to a specific institutionId rather than institution-less.
platformAdminRouter.get(
  "/platform-admin/institution-coordinators",
  ah(async (req, res) => {
    const { institutionId } = req.query;
    const result = await pool.query(
      institutionId
        ? `SELECT id, institution_id, email, full_name, created_at FROM staff
           WHERE is_institution_coordinator = true AND institution_id = $1 ORDER BY created_at`
        : `SELECT id, institution_id, email, full_name, created_at FROM staff
           WHERE is_institution_coordinator = true ORDER BY created_at`,
      institutionId ? [institutionId] : []
    );
    res.json({ coordinators: result.rows });
  })
);

platformAdminRouter.post(
  "/platform-admin/institution-coordinators",
  ah(async (req, res) => {
    const { email, fullName, password, institutionId } = req.body || {};
    const trimmedEmail = (email || "").trim().toLowerCase();
    if (!trimmedEmail || !EMAIL_RE.test(trimmedEmail)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    if (!institutionId) {
      return res.status(400).json({ error: "institutionId is required — an institution coordinator belongs to exactly one institution." });
    }
    const inst = await pool.query("SELECT id FROM institutions WHERE id = $1", [institutionId]);
    if (inst.rowCount === 0) {
      return res.status(404).json({ error: "Institution not found." });
    }

    const existing = await pool.query("SELECT * FROM staff WHERE lower(email) = $1", [trimmedEmail]);
    if (existing.rowCount > 0) {
      const trimmedName = typeof fullName === "string" ? fullName.trim() : "";
      const result = await pool.query(
        `UPDATE staff
         SET is_institution_coordinator = true,
             institution_id = $2,
             full_name = CASE WHEN $3 <> '' THEN $3 ELSE full_name END
         WHERE id = $1
         RETURNING id, institution_id, email, full_name, is_institution_coordinator`,
        [existing.rows[0].id, institutionId, trimmedName]
      );
      const row = result.rows[0];
      return res.json({
        staff: {
          id: row.id,
          institutionId: row.institution_id,
          email: row.email,
          fullName: row.full_name,
          isInstitutionCoordinator: row.is_institution_coordinator,
        },
        created: false,
      });
    }

    const trimmedName = (fullName || "").trim();
    if (!trimmedName || !password) {
      return res.status(400).json({ error: "Full name and password are required to create a new account." });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    }
    const passwordHash = await bcrypt.hash(password, 10);
    const result = await pool.query(
      `INSERT INTO staff (institution_id, email, password_hash, full_name, is_institution_coordinator)
       VALUES ($1, $2, $3, $4, true)
       RETURNING id, institution_id, email, full_name, is_institution_coordinator`,
      [institutionId, trimmedEmail, passwordHash, trimmedName]
    );
    const row = result.rows[0];
    res.status(201).json({
      staff: {
        id: row.id,
        institutionId: row.institution_id,
        email: row.email,
        fullName: row.full_name,
        isInstitutionCoordinator: row.is_institution_coordinator,
      },
      created: true,
    });
  })
);

// Revoke — no "last remaining" guard here (unlike platform admin):
// losing the last institution coordinator for one institution doesn't
// lock anyone out of the platform as a whole, since a platform admin
// can always assign a replacement.
platformAdminRouter.delete(
  "/platform-admin/institution-coordinators/:staffId",
  ah(async (req, res) => {
    const result = await pool.query(
      `UPDATE staff SET is_institution_coordinator = false WHERE id = $1
       RETURNING id, email, full_name, is_institution_coordinator`,
      [req.params.staffId]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "Staff not found." });
    }
    const row = result.rows[0];
    res.json({ staff: { id: row.id, email: row.email, fullName: row.full_name, isInstitutionCoordinator: row.is_institution_coordinator } });
  })
);
