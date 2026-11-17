import { Router } from "express";
import { orderWelcomeVideos } from "../lib/videoscript.js";
import bcrypt from "bcryptjs";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { PLANS, PLAN_ORDER, isPlanKey } from "../lib/plans.js";
import { planState, addPeriod } from "../lib/planExpiry.js";
import { ensureUpgradeTable } from "../lib/planUsage.js";
import { departmentDocuments } from "../lib/storage.js";
import { forgetBillingCache } from "../lib/auth.js";
import { ensureUsageTables } from "../lib/usage.js";
import { ensureEntitlementTables } from "../lib/entitlements.js";
import { SUITE_BY_PLAN } from "../lib/pricing.js";
import { monthCosts } from "../lib/costs.js";
import { ensureMedvrSwitch, medvrDefaults, setMedvrDefaults } from "../lib/medvrSwitch.js";
import { recordActivity } from "../lib/auditLog.js";
import { listApplications, approve as researchApprove, setSettings as researchSetSettings, sendApprovalEmail as researchEmail, setTeam as researchSetTeam, extend as researchExtend, close as researchClose, ensureResearchTables } from "../lib/research.js";
import { listTeam, addMember, removeMember } from "../lib/researchTeam.js";
import { buildResearchWorkbook } from "../lib/researchExport.js";
import { setAccess as researchSetAccess, setRatingItems, getRatingItems, ensureFormTables } from "../lib/researchForms.js";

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
// Nigeria only for now (2026-11-17): every institution has a country (existing ones become Nigeria) and only Nigerian
// institutions can be added. To open another country later, add its code to ALLOWED_COUNTRIES.
const ALLOWED_COUNTRIES = ["NG"];
let countryReady = null;
export function ensureInstitutionCountry() {
  if (!countryReady) {
    countryReady = pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS country TEXT NOT NULL DEFAULT 'NG'").catch((e) => {
      countryReady = null;
      throw e;
    });
  }
  return countryReady;
}

platformAdminRouter.post(
  "/platform-admin/institutions",
  ah(async (req, res) => {
    const { name, shortName, emailDomain, country, confirmDomain } = req.body || {};
    const trimmedName = (name || "").trim();
    if (!trimmedName) {
      return res.status(400).json({ error: "Institution name is required." });
    }
    const where = String(country || "NG").trim().toUpperCase();
    if (!ALLOWED_COUNTRIES.includes(where)) {
      return res.status(400).json({ error: "Varsitor is currently available only to institutions in Nigeria." });
    }
    const domain = emailDomain ? emailDomain.trim().toLowerCase() : null;
    // A Nigerian university's email address normally ends in .ng (most in .edu.ng); anything else needs a second yes.
    if (domain && !/\.ng$/.test(domain) && confirmDomain !== true) {
      return res.status(409).json({ error: `"${domain}" is not a Nigerian (.ng) address. Check it, or confirm that this Nigerian institution uses it.`, needsConfirm: true });
    }
    await ensureInstitutionCountry();
    try {
      const result = await pool.query(
        `INSERT INTO institutions (name, short_name, email_domain, country)
         VALUES ($1, $2, $3, $4)
         RETURNING *`,
        [trimmedName, shortName ? shortName.trim() : null, domain, where]
      );
      res.status(201).json({ institution: result.rows[0] });
      // Optional: VideoScript makes the welcome videos for the new institution (VIDEOSCRIPT_AUTO=on). Never blocks the answer above.
      if (process.env.VIDEOSCRIPT_AUTO === "on") {
        orderWelcomeVideos(result.rows[0].id, { languages: ["en"] }).catch((e) => console.error("Welcome videos not ordered:", e.message));
      }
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

// ---- Usage and plans (2026-10-12) -----------------------------------------
// One screen for the platform owner: per institution, how many lecturers and students,
// how much of the plan allowance has been used this calendar month (UTC), AI (Gemini)
// usage, an estimate of LiveKit usage, and files stored in Supabase.
// LiveKit and Supabase do not report usage per institution, so these are worked out from
// Varsitor's own records (attendance, lecture times, stored-file sizes). Their own
// dashboards remain the source for the actual invoice.

const num = (v) => Number(v) || 0;
const byInst = (rows, key = "institution_id") => new Map(rows.map((r) => [r[key], r]));

platformAdminRouter.get(
  "/platform-admin/usage",
  ah(async (_req, res) => {
    await ensureUsageTables();
    await ensureUpgradeTable();
    await ensureEntitlementTables();
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1));

    // Online/in-room split exists once the hybrid classroom column has been created.
    const hasMode = (await pool.query(
      "SELECT 1 FROM information_schema.columns WHERE table_name = 'lecture_attendance' AND column_name = 'attendance_mode'"
    )).rowCount > 0;
    const notInRoom = hasMode ? "a.attendance_mode <> 'in_room'" : "true";

    const [insts, staff, rosterQ, accounts, attendance, hosting, ai] = await Promise.all([
      pool.query("SELECT id, name, short_name, plan, plan_billing, plan_ends_at, plan_grace_from, billing_status, is_exempt, suite_addon FROM institutions ORDER BY name"),
      pool.query(
        `SELECT s.institution_id,
                count(*) AS staff,
                count(*) FILTER (WHERE EXISTS (SELECT 1 FROM courses c WHERE c.coordinator_id = s.id)
                                    OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.staff_id = s.id)) AS lecturers
           FROM staff s WHERE s.is_platform_admin = false GROUP BY 1`
      ),
      pool.query(
        `SELECT c.institution_id, count(DISTINCT r.matric_number) AS students
           FROM course_roster r JOIN courses c ON c.id = r.course_id
          WHERE r.archived_at IS NULL GROUP BY 1`
      ),
      pool.query("SELECT institution_id, count(*) AS accounts FROM students GROUP BY 1"),
      pool.query(
        `SELECT l.institution_id,
                COALESCE(SUM(a.attended_seconds) FILTER (WHERE ${notInRoom}), 0) AS online_s,
                COALESCE(SUM(a.attended_seconds), 0) AS all_s
           FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id
          WHERE a.joined_at >= $1 GROUP BY 1`,
        [monthStart]
      ),
      pool.query(
        `SELECT institution_id,
                COALESCE(SUM(LEAST(EXTRACT(EPOCH FROM (COALESCE(ended_at, now()) - started_at)), 21600)), 0) AS host_s,
                count(*) AS lectures
           FROM lectures WHERE kind = 'live' AND started_at >= $1 GROUP BY 1`,
        [monthStart]
      ),
      pool.query(
        `SELECT institution_id,
                count(*) AS calls,
                COALESCE(SUM(input_tokens), 0) AS input_tokens,
                COALESCE(SUM(output_tokens), 0) AS output_tokens,
                count(DISTINCT ref_id) FILTER (WHERE kind = 'essay_grade') AS ai_exams,
                count(*) FILTER (WHERE kind = 'question_generation') AS generations,
                count(*) FILTER (WHERE kind = 'assignment_grade') AS assignments
           FROM ai_usage WHERE created_at >= $1 GROUP BY 1`,
        [monthStart]
      ),
    ]);

    // Supabase: stored files by institution (file names start with the institution id, or with
    // an exam sitting's id, which is traced back to its institution). Needs read access to
    // Supabase's storage tables; if that is not allowed, files are simply not shown.
    let storage = new Map();
    let storageTotal = null;
    let storageUnattributed = null;
    try {
      const st = await pool.query(
        `WITH o AS (SELECT split_part(name, '/', 1) AS top, COALESCE((metadata->>'size')::bigint, 0) AS size FROM storage.objects)
         SELECT COALESCE(i.id, e.institution_id) AS institution_id, SUM(o.size) AS bytes, count(*) AS files
           FROM o
           LEFT JOIN institutions i ON i.id::text = o.top
           LEFT JOIN exam_sessions es ON es.id::text = o.top
           LEFT JOIN exams e ON e.id = es.exam_id
          GROUP BY 1`
      );
      storage = byInst(st.rows);
      storageTotal = st.rows.reduce((a, r) => a + num(r.bytes), 0);
      storageUnattributed = num(storage.get(null)?.bytes);
    } catch (err) {
      console.error("Storage usage not available:", err.message);
    }
    let dbBytes = null;
    try {
      dbBytes = num((await pool.query("SELECT pg_database_size(current_database()) AS b")).rows[0].b);
    } catch {
      /* not shown */
    }

    const m = {
      staff: byInst(staff.rows),
      roster: byInst(rosterQ.rows),
      accounts: byInst(accounts.rows),
      attendance: byInst(attendance.rows),
      hosting: byInst(hosting.rows),
      ai: byInst(ai.rows),
    };

    const reqRows = await pool.query(
      `SELECT r.id, r.institution_id, r.requested_plan, r.note, r.created_at, s.full_name
         FROM plan_upgrade_requests r LEFT JOIN staff s ON s.id = r.requested_by
        WHERE r.status = 'pending' ORDER BY r.created_at`
    );
    const rcAll = await pool.query(
      `SELECT id, institution_id, request_id, file_name, note, created_at FROM plan_receipts ORDER BY created_at DESC`
    );
    const reqReceipts = new Map();
    const rcCount = new Map();
    for (const r of rcAll.rows) {
      rcCount.set(r.institution_id, (rcCount.get(r.institution_id) || 0) + 1);
      if (r.request_id) reqReceipts.set(r.request_id, [...(reqReceipts.get(r.request_id) || []), { id: r.id, fileName: r.file_name, note: r.note }]);
    }
    const reqs = new Map(
      reqRows.rows.map((r) => [
        r.institution_id,
        { id: r.id, plan: r.requested_plan, label: PLANS[r.requested_plan]?.label || r.requested_plan, note: r.note, by: r.full_name, at: r.created_at, receipts: (reqReceipts.get(r.id) || []) },
      ])
    );

    const institutions = insts.rows.map((i) => {
      const plan = i.plan && isPlanKey(i.plan) ? i.plan : null;
      const limits = plan ? PLANS[plan] : null;
      const att = m.attendance.get(i.id);
      const host = m.hosting.get(i.id);
      const a = m.ai.get(i.id);
      return {
        id: i.id,
        name: i.name,
        shortName: i.short_name,
        plan,
        planBilling: i.plan_billing || "monthly",
        planEndsAt: i.plan_ends_at ? new Date(i.plan_ends_at).toISOString().slice(0, 10) : null,
        planStatus: planState(i),
        upgradeRequest: reqs.get(i.id) || null,
        receiptCount: rcCount.get(i.id) || 0,
        exempt: !!i.is_exempt,
        suiteAddon: !!i.suite_addon,
        suiteIncluded: !!(plan && SUITE_BY_PLAN[plan]?.suiteIncluded),
        billingStatus: i.billing_status,
        staff: num(m.staff.get(i.id)?.staff),
        lecturers: num(m.staff.get(i.id)?.lecturers),
        students: num(m.roster.get(i.id)?.students),
        studentAccounts: num(m.accounts.get(i.id)?.accounts),
        attendeeHours: Math.round((num(att?.online_s) / 3600) * 10) / 10,
        liveLectures: num(host?.lectures),
        livekitMinutes: Math.round((num(att?.all_s) + num(host?.host_s)) / 60),
        aiExams: num(a?.ai_exams),
        aiCalls: num(a?.calls),
        aiTokensIn: num(a?.input_tokens),
        aiTokensOut: num(a?.output_tokens),
        aiGenerations: num(a?.generations),
        aiAssignments: num(a?.assignments),
        storageBytes: storageTotal === null ? null : num(storage.get(i.id)?.bytes),
        storageFiles: storageTotal === null ? null : num(storage.get(i.id)?.files),
        limits: limits ? { students: limits.students, attendeeHours: limits.attendeeHours, aiExams: limits.aiExams } : null,
      };
    });

    const aiAll = ai.rows.reduce(
      (t, r) => ({
        calls: t.calls + num(r.calls),
        tokensIn: t.tokensIn + num(r.input_tokens),
        tokensOut: t.tokensOut + num(r.output_tokens),
        unattributed: t.unattributed + (r.institution_id ? 0 : num(r.calls)),
      }),
      { calls: 0, tokensIn: 0, tokensOut: 0, unattributed: 0 }
    );

    res.json({
      monthStart: monthStart.toISOString(),
      plans: PLAN_ORDER.map((k) => ({ key: k, ...PLANS[k] })),
      institutions,
      platform: { ai: aiAll, storageBytes: storageTotal, storageUnattributedBytes: storageUnattributed, dbBytes },
    });
  })
);

// Cost tracing: per institution cost this month against what it pays (lib/costs.js has the rates and the method).
platformAdminRouter.get(
  "/platform-admin/costs",
  ah(async (req, res) => {
    await ensureUsageTables();
    const now = new Date();
    const monthStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), 1)); // this month so far
    res.json({ monthStart: monthStart.toISOString(), ...(await monthCosts(monthStart)) });
  })
);

// Set an institution's plan (or clear it with plan: null) and billing style.
platformAdminRouter.patch(
  "/platform-admin/institutions/:id/plan",
  ah(async (req, res) => {
    await ensureUsageTables();
    const { plan, billing, endsAt, renew } = req.body || {};
    if (plan !== null && plan !== undefined && !isPlanKey(plan)) return res.status(400).json({ error: "Unknown plan." });
    if (billing !== undefined && billing !== "monthly" && billing !== "annual") return res.status(400).json({ error: "Billing must be monthly or annual." });
    if (endsAt !== undefined && endsAt !== null && !/^\d{4}-\d{2}-\d{2}$/.test(String(endsAt))) return res.status(400).json({ error: "The end date must look like 2026-12-31." });
    const cur = await pool.query("SELECT plan, plan_billing, plan_ends_at, plan_started_at, billing_status, billing_note FROM institutions WHERE id = $1", [req.params.id]);
    if (cur.rowCount === 0) return res.status(404).json({ error: "Institution not found." });
    const c = cur.rows[0];
    const newPlan = plan === undefined ? c.plan : plan;
    const newBilling = billing || c.plan_billing || "monthly";
    let ends = null;
    let started = null;
    if (newPlan) {
      const now = new Date();
      const curEnds = c.plan_ends_at ? new Date(c.plan_ends_at) : null;
      const curStart = c.plan_started_at ? new Date(c.plan_started_at) : null;
      started = curStart;
      if (endsAt) {
        ends = new Date(`${endsAt}T23:59:59Z`);
      } else if (renew) {
        // The new period starts where the old one ends (or today, if it already ended).
        started = curEnds && curEnds > now ? curEnds : now;
        ends = addPeriod(started, newBilling);
      } else if (!curEnds) {
        started = now; // first time a plan is given
        ends = addPeriod(started, newBilling);
      } else if (billing && billing !== c.plan_billing) {
        // Switching monthly <-> annual: recalculate from the start of the current period.
        started = curStart || now;
        ends = addPeriod(started, newBilling);
      } else {
        ends = curEnds;
      }
    }
    const r = await pool.query(
      `UPDATE institutions
          SET plan = $2, plan_billing = $3, plan_ends_at = $4, plan_started_at = $5,
              plan_grace_from = CASE WHEN $2::text IS NULL AND plan IS NOT NULL THEN now() ELSE plan_grace_from END
        WHERE id = $1 RETURNING id, plan, plan_billing, plan_ends_at`,
      [req.params.id, newPlan || null, newBilling, ends, started]
    );
    // A plan that is current again lifts an automatic lock (a lock set by hand is left alone).
    if (newPlan && ends && ends.getTime() + 7 * 86_400_000 > Date.now() && c.billing_status === "locked" && String(c.billing_note || "").startsWith("Auto-locked")) {
      await pool.query("UPDATE institutions SET billing_status = 'active', billing_note = NULL, billing_updated_at = now() WHERE id = $1", [req.params.id]);
      forgetBillingCache(req.params.id);
    }
    res.json({ institution: r.rows[0] });
  })
);

// Mark an institution as having bought the Suite (Ossevia, staff meetings, Kraist PDF Editor) as an add-on. Plans from
// Academy upward include it already, so this matters for Department, Department Plus and Department Max.
platformAdminRouter.patch(
  "/platform-admin/institutions/:id/suite",
  ah(async (req, res) => {
    await ensureEntitlementTables();
    const on = req.body?.on === true;
    const r = await pool.query("UPDATE institutions SET suite_addon = $2 WHERE id = $1 RETURNING id, suite_addon", [req.params.id, on]);
    if (r.rowCount === 0) return res.status(404).json({ error: "Institution not found." });
    res.json({ ok: true, suiteAddon: r.rows[0].suite_addon });
  })
);

// An institution's payment receipts, newest first, and a short-lived private link to download one.
platformAdminRouter.get(
  "/platform-admin/institutions/:id/receipts",
  ah(async (req, res) => {
    await ensureUpgradeTable();
    const r = await pool.query(
      `SELECT r.id, r.file_name, r.note, r.created_at, r.request_id, r.file_size, s.full_name AS uploaded_by
         FROM plan_receipts r LEFT JOIN staff s ON s.id = r.uploaded_by
        WHERE r.institution_id = $1 ORDER BY r.created_at DESC`,
      [req.params.id]
    );
    res.json({ receipts: r.rows });
  })
);

platformAdminRouter.get(
  "/platform-admin/receipts/:id/download",
  ah(async (req, res) => {
    await ensureUpgradeTable();
    const r = await pool.query("SELECT file_key FROM plan_receipts WHERE id = $1", [req.params.id]);
    if (r.rowCount === 0) return res.status(404).json({ error: "Receipt not found." });
    const url = await departmentDocuments.signedUrl(r.rows[0].file_key);
    if (!url) return res.status(502).json({ error: "The file could not be opened just now. Try again." });
    res.json({ url });
  })
);

// Turn "Exempt" off (or back on) for an institution. Turning it off starts the usual 14-day window to
// choose a plan, so nothing is locked straight away.
platformAdminRouter.patch(
  "/platform-admin/institutions/:id/exempt",
  ah(async (req, res) => {
    await ensureUsageTables();
    const { exempt } = req.body || {};
    if (typeof exempt !== "boolean") return res.status(400).json({ error: "exempt must be true or false." });
    const r = await pool.query(
      `UPDATE institutions SET is_exempt = $2,
              plan_grace_from = CASE WHEN $2 = false THEN now() ELSE plan_grace_from END
        WHERE id = $1 RETURNING id, is_exempt`,
      [req.params.id, exempt]
    );
    if (r.rowCount === 0) return res.status(404).json({ error: "Institution not found." });
    forgetBillingCache(req.params.id);
    res.json({ institution: r.rows[0] });
  })
);

// Decide an institution's upgrade request. Approving moves the institution to the requested plan, keeping its
// dates (a first-ever plan gets a start and end date) and lifting an automatic lock.
platformAdminRouter.post(
  "/platform-admin/upgrade-requests/:id/:decision",
  ah(async (req, res) => {
    await ensureUsageTables();
    await ensureUpgradeTable();
    const { id, decision } = req.params;
    if (decision !== "approve" && decision !== "decline") return res.status(400).json({ error: "Use approve or decline." });
    const r = (await pool.query("SELECT * FROM plan_upgrade_requests WHERE id = $1 AND status = 'pending'", [id])).rows[0];
    if (!r) return res.status(404).json({ error: "That request is no longer open." });
    const { paymentReceived, paymentNote } = req.body || {};
    const note = typeof paymentNote === "string" ? paymentNote.trim().slice(0, 300) : "";
    if (decision === "approve" && (paymentReceived !== true || note.length < 2)) {
      return res.status(400).json({ error: "Confirm that payment was received and add a payment note (for example the reference or date)." });
    }
    if (decision === "approve") {
      const c = (await pool.query("SELECT plan_billing, plan_ends_at, plan_started_at, billing_status, billing_note FROM institutions WHERE id = $1", [r.institution_id])).rows[0];
      const now = new Date();
      const billing = (c && c.plan_billing) || "monthly";
      const hasEnd = c && c.plan_ends_at;
      await pool.query(
        `UPDATE institutions SET plan = $2, plan_started_at = $3, plan_ends_at = $4 WHERE id = $1`,
        [r.institution_id, r.requested_plan, hasEnd ? c.plan_started_at : now, hasEnd ? c.plan_ends_at : addPeriod(now, billing)]
      );
      if (c && c.billing_status === "locked" && String(c.billing_note || "").startsWith("Auto-locked")) {
        await pool.query("UPDATE institutions SET billing_status = 'active', billing_note = NULL, billing_updated_at = now() WHERE id = $1", [r.institution_id]);
        forgetBillingCache(r.institution_id);
      }
    }
    await pool.query("UPDATE plan_upgrade_requests SET status = $2, decided_at = now(), payment_note = $3 WHERE id = $1", [id, decision === "approve" ? "approved" : "declined", decision === "approve" ? note : null]);
    res.json({ ok: true });
  })
);

// ---------- 3D lab on/off per institution (2026-11-05) ----------
// One switch for students and one for staff at each institution; closed overrides every plan. Platform admins
// are never blocked. Every change is written to that institution's activity log.
async function medvrList() {
  await ensureMedvrSwitch();
  const d = await medvrDefaults();
  const rows = (await pool.query("SELECT id, name, short_name, medvr_students_open, medvr_staff_open, medvr_switch_changed_at FROM institutions ORDER BY name")).rows;
  return {
    defaults: d,
    institutions: rows.map((r) => ({
      id: r.id, name: r.name, shortName: r.short_name || "",
      students: r.medvr_students_open ?? d.students, staff: r.medvr_staff_open ?? d.staff,
      followsDefault: r.medvr_students_open === null || r.medvr_staff_open === null,
      changedAt: r.medvr_switch_changed_at || null,
    })),
  };
}
const logSwitch = (req, institutionId, before, after) => recordActivity({
  institutionId, actorStaffId: req.staff.staffId, actorRole: "platform_admin", action: "medvr.access_switch",
  entityType: "institution", entityId: institutionId, before, after,
}).catch(() => {});

platformAdminRouter.get("/platform-admin/medvr-access", ah(async (_req, res) => res.json(await medvrList())));

// Ossevia validation study (2026-11-10, stage 93): applicants, approval and the access period. Participants apply on the
// Study server (routes/studyResearch.js); both servers share the database.
const daysFrom = (v) => {
  const d = Math.round(Number(v));
  return Number.isFinite(d) && d >= 1 && d <= 365 ? d : null;
};
platformAdminRouter.get("/platform-admin/research", ah(async (_req, res) => res.json(await listApplications())));
platformAdminRouter.post("/platform-admin/research/:id/approve", ah(async (req, res) => {
  const days = daysFrom(req.body?.days);
  if (!days) return res.status(400).json({ error: "Choose a period between 1 and 365 days." });
  try { await researchApprove(req.params.id, days); await researchEmail(req.params.id, req.headers.origin).catch(() => {}); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json(await listApplications());
}));
platformAdminRouter.post("/platform-admin/research/approve-all", ah(async (req, res) => {
  const days = daysFrom(req.body?.days);
  if (!days) return res.status(400).json({ error: "Choose a period between 1 and 365 days." });
  await ensureResearchTables();
  const where = ["status = 'pending'"];
  const params = [];
  if (["expert", "lecturer"].includes(req.body?.track)) { params.push(req.body.track); where.push(`track = $${params.length}`); }
  if (["anatomy", "kinesiology", "clinical"].includes(req.body?.group)) { params.push(req.body.group); where.push(`group_key = $${params.length}`); }
  const ids = (await pool.query(`SELECT id FROM research_applications WHERE ${where.join(" AND ")}`, params)).rows.map((r) => r.id);
  for (const id of ids) { await researchApprove(id, days); await researchEmail(id, req.headers.origin).catch(() => {}); }
  res.json({ ...(await listApplications()), approved: ids.length });
}));
platformAdminRouter.post("/platform-admin/research/:id/access", ah(async (req, res) => {
  const b = req.body || {};
  try { await researchSetAccess(req.params.id, { phase: b.phase, live: b.live, forms: b.forms }); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json(await listApplications());
}));
platformAdminRouter.get("/platform-admin/research-items", ah(async (_req, res) => { await ensureFormTables(); res.json({ items: await getRatingItems() }); }));
platformAdminRouter.post("/platform-admin/research-items", ah(async (req, res) => {
  const items = await setRatingItems(req.body?.text);
  res.json({ items });
}));
platformAdminRouter.get("/platform-admin/research-export.xlsx", ah(async (req, res) => {
  const deid = req.query.deidentified === "1";
  const buf = await buildResearchWorkbook({ deidentified: deid });
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="ossevia-study-${deid ? "deidentified" : "full"}-${new Date().toISOString().slice(0, 10)}.xlsx"`);
  res.send(buf);
}));
platformAdminRouter.get("/platform-admin/research-team-members", ah(async (_req, res) => res.json({ members: await listTeam() })));
platformAdminRouter.post("/platform-admin/research-team-members", ah(async (req, res) => {
  try { await addMember(req.body || {}); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json({ members: await listTeam() });
}));
platformAdminRouter.post("/platform-admin/research-team-members/remove", ah(async (req, res) => {
  await removeMember(req.body?.email);
  res.json({ members: await listTeam() });
}));
platformAdminRouter.post("/platform-admin/research/team", ah(async (req, res) => {
  await researchSetTeam(req.body || {});
  res.json(await listApplications());
}));
platformAdminRouter.post("/platform-admin/research/settings", ah(async (req, res) => {
  const b = req.body || {};
  const days = b.defaultDays === undefined ? undefined : daysFrom(b.defaultDays);
  if (b.defaultDays !== undefined && !days) return res.status(400).json({ error: "Choose a period between 1 and 365 days." });
  await researchSetSettings({ autoOpen: b.autoOpen, defaultDays: days });
  res.json(await listApplications());
}));
platformAdminRouter.post("/platform-admin/research/:id/extend", ah(async (req, res) => {
  const days = daysFrom(req.body?.days);
  if (!days) return res.status(400).json({ error: "Choose a period between 1 and 365 days." });
  try { await researchExtend(req.params.id, days); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json(await listApplications());
}));
platformAdminRouter.post("/platform-admin/research/:id/revoke", ah(async (req, res) => {
  try { await researchClose(req.params.id, "revoked"); } catch (e) { if (e.status) return res.status(e.status).json({ error: e.message }); throw e; }
  res.json(await listApplications());
}));

// Free trials of Ossevia (2026-11-10, stage 92). Read only. A trial is a person entitlement marked 'trial'. Its clock
// can be paused while an institution or department covers the person, so "running" and "paused" are counted apart.
platformAdminRouter.get("/platform-admin/trials", ah(async (_req, res) => {
  await ensureEntitlementTables();
  const { rows } = await pool.query(
    `SELECT e.holder_kind, e.remaining_sec, e.clock_started_at, e.created_at,
            EXISTS (SELECT 1 FROM entitlements p WHERE p.scope = 'person' AND p.source <> 'trial'
                      AND p.holder_kind = e.holder_kind AND p.holder_id = e.holder_id) AS paid_later
       FROM entitlements e WHERE e.scope = 'person' AND e.source = 'trial'`);
  const now = Date.now();
  const out = { running: { students: 0, lecturers: 0 }, paused: 0, endingSoon: 0, ended: 0, endedAndPaid: 0, total: rows.length, startedLast7Days: 0 };
  for (const r of rows) {
    const who = r.holder_kind === "student" ? "students" : "lecturers";
    let left = Math.max(0, Number(r.remaining_sec) || 0);
    const clock = r.clock_started_at ? new Date(r.clock_started_at).getTime() : null;
    if (clock !== null) left = Math.max(0, left - Math.floor((now - clock) / 1000));
    if (now - new Date(r.created_at).getTime() < 7 * 86_400_000) out.startedLast7Days++;
    if (left <= 0) { out.ended++; if (r.paid_later) out.endedAndPaid++; continue; }
    if (clock === null) { out.paused++; continue; }
    out.running[who]++;
    if (left <= 3 * 86_400) out.endingSoon++;
  }
  res.json(out);
}));

// One institution: { students?: bool, staff?: bool }
platformAdminRouter.patch("/platform-admin/medvr-access/:id", ah(async (req, res) => {
  await ensureMedvrSwitch();
  const { students, staff } = req.body || {};
  if (typeof students !== "boolean" && typeof staff !== "boolean") return res.status(400).json({ error: "Say whether students and/or staff are open." });
  const before = (await medvrList()).institutions.find((i) => i.id === req.params.id);
  if (!before) return res.status(404).json({ error: "Institution not found." });
  await pool.query(
    `UPDATE institutions SET medvr_students_open = COALESCE($2, medvr_students_open, $4), medvr_staff_open = COALESCE($3, medvr_staff_open, $5), medvr_switch_changed_at = now() WHERE id = $1`,
    [req.params.id, typeof students === "boolean" ? students : null, typeof staff === "boolean" ? staff : null, before.students, before.staff]);
  await logSwitch(req, req.params.id, { students: before.students, staff: before.staff }, { students: typeof students === "boolean" ? students : before.students, staff: typeof staff === "boolean" ? staff : before.staff });
  res.json(await medvrList());
}));

// Every institution at once: { who: "students" | "staff", open: bool }
platformAdminRouter.post("/platform-admin/medvr-access/all", ah(async (req, res) => {
  await ensureMedvrSwitch();
  const { who, open } = req.body || {};
  if (!["students", "staff"].includes(who) || typeof open !== "boolean") return res.status(400).json({ error: "Choose students or staff, and open or closed." });
  const col = who === "staff" ? "medvr_staff_open" : "medvr_students_open";
  const before = (await medvrList()).institutions;
  await pool.query(`UPDATE institutions SET ${col} = $1, medvr_switch_changed_at = now()`, [open]);
  for (const i of before) if (i[who] !== open) await logSwitch(req, i.id, { [who]: i[who] }, { [who]: open });
  res.json(await medvrList());
}));

// Defaults for institutions created later: { students: bool, staff: bool }
platformAdminRouter.put("/platform-admin/medvr-access/defaults", ah(async (req, res) => {
  const { students, staff } = req.body || {};
  if (typeof students !== "boolean" || typeof staff !== "boolean") return res.status(400).json({ error: "Say whether new institutions start open for students and for staff." });
  await setMedvrDefaults({ students, staff });
  res.json(await medvrList());
}));
