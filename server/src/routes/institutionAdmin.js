import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { fillStudentStanding, countMissingStanding, ensureStandingColumns, validStage } from "../lib/studentStanding.js";
import { requireStaff, requireInstitutionCoordinator } from "../lib/auth.js";
import { autoRosterSoon } from "../lib/autoRoster.js";
import { ah } from "../lib/asyncRoute.js";
import { learnMatricPattern } from "../lib/matric.js";
import { institutionAssets } from "../lib/storage.js";
import { hasAcademicInvolvement, isNonAcademicOfficer, ACADEMIC_INVOLVEMENT_BLOCK_MESSAGE, NON_ACADEMIC_OFFICER_BLOCK_MESSAGE } from "../lib/staffGuard.js";
import { recordActivity } from "../lib/auditLog.js";
import { ensurePeriodLockSchema } from "../lib/periodLock.js";
import { cloneCourseToSession } from "../lib/openForSession.js";
import { rollSubjectsForward } from "../lib/profProgrammes.js";
import { termRank } from "../lib/backTermCourse.js";
import { ensureAdmissionFlowSchema } from "../lib/admissionFlow.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 3 * 1024 * 1024 } }); // 3MB — plenty for a logo/signature image

// Institution Coordinator routes (see PLATFORM_BLUEPRINT.md §1/§2) —
// Faculties, Departments, Academic Sessions/Terms, and institution-wide
// settings (term system, credit-load caps). Everything here is scoped
// to req.staff.institutionId, same convention as every other
// requireStaff-gated router (see routes/staff.js) — an
// institution coordinator only ever manages their own institution, even
// though the flag itself carries full write access within it.
//
// Scoped to "/institution-admin" specifically, same reasoning as
// platformAdminRouter's own path-scoping comment: this needs an EXTRA
// permission on top of requireStaff, so a path-less .use() here
// would wrongly 403 a plain staff's request meant for a router
// mounted later.
export const institutionAdminRouter = Router();
institutionAdminRouter.use("/institution-admin", requireStaff, requireInstitutionCoordinator);

// Read-only lookup for any staff (course coordinators picking a
// department/session/level when creating a course, the drill-down UI
// resolving the current session/term) — deliberately NOT under
// "/institution-admin", so it's requireStaff-only, no coordinator
// flag needed just to read this.
institutionAdminRouter.get(
  "/staff/academic-structure",
  requireStaff,
  ah(async (req, res) => {
    await ensureStandingColumns();
    const [faculties, departments, sessions, programmes] = await Promise.all([
      pool.query("SELECT * FROM faculties WHERE institution_id = $1 ORDER BY name", [req.staff.institutionId]),
      pool.query("SELECT * FROM departments WHERE institution_id = $1 ORDER BY name", [req.staff.institutionId]),
      pool.query("SELECT * FROM academic_sessions WHERE institution_id = $1 ORDER BY created_at DESC", [req.staff.institutionId]),
      // Programmes (see DECISIONS.md "Course creation: HOD create+assign,
      // lecturer self-serve + HOD approval, and Programmes") — read-only
      // here too, same "any staff can see the picklist, only an HOD
      // can actually manage their own department's" split as
      // faculties/departments/sessions above; used to populate the
      // optional Programme dropdown when creating a course.
      pool.query("SELECT * FROM programmes WHERE institution_id = $1 ORDER BY name", [req.staff.institutionId]),
    ]);
    res.json({
      faculties: faculties.rows.map(toFaculty),
      departments: departments.rows.map(toDepartment),
      sessions: sessions.rows.map(toSession),
      currentSession: sessions.rows.find((s) => s.is_current) ? toSession(sessions.rows.find((s) => s.is_current)) : null,
      programmes: programmes.rows.map(toProgramme),
    });
  })
);

function toProgramme(row) {
  return {
    id: row.id,
    departmentId: row.department_id,
    name: row.name,
    durationYears: row.duration_years,
    examName: row.exam_name || null,
    examFirst: row.exam_first ?? null,
    examLast: row.exam_last ?? null,
    level: row.level || "undergraduate",
    degreeAwarded: row.degree_awarded || null,
    createdAt: row.created_at,
  };
}

function toFaculty(row) {
  return {
    id: row.id,
    name: row.name,
    shortCode: row.short_code,
    deanStaffId: row.dean_staff_id,
    deanName: row.dean_name || null,
    createdAt: row.created_at,
  };
}

function toDepartment(row) {
  return {
    id: row.id,
    facultyId: row.faculty_id,
    name: row.name,
    shortCode: row.short_code,
    headStaffId: row.head_staff_id,
    headName: row.head_name || null,
    isAdmissions: !!row.is_admissions,
    createdAt: row.created_at,
  };
}

function toSession(row) {
  return {
    id: row.id,
    name: row.name,
    isCurrent: row.is_current,
    currentTerm: row.current_term,
    createdAt: row.created_at,
  };
}

// ---- Faculties ----

institutionAdminRouter.get(
  "/institution-admin/faculties",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT f.*, e.full_name AS dean_name
       FROM faculties f LEFT JOIN staff e ON e.id = f.dean_staff_id
       WHERE f.institution_id = $1
       ORDER BY f.name`,
      [req.staff.institutionId]
    );
    res.json({ faculties: result.rows.map(toFaculty) });
  })
);

institutionAdminRouter.post(
  "/institution-admin/faculties",
  ah(async (req, res) => {
    const { name, shortCode } = req.body || {};
    const trimmedName = (name || "").trim();
    const trimmedCode = (shortCode || "").trim().toUpperCase();
    if (!trimmedName || !trimmedCode) {
      return res.status(400).json({ error: "Name and short code are required." });
    }
    try {
      const result = await pool.query(
        `INSERT INTO faculties (institution_id, name, short_code)
         VALUES ($1, $2, $3) RETURNING *`,
        [req.staff.institutionId, trimmedName, trimmedCode]
      );
      res.status(201).json({ faculty: toFaculty(result.rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "A faculty with that short code already exists at your institution." });
      }
      throw err;
    }
  })
);

institutionAdminRouter.patch(
  "/institution-admin/faculties/:id",
  ah(async (req, res) => {
    const { name, shortCode, deanStaffId } = req.body || {};
    const existing = await pool.query(
      "SELECT * FROM faculties WHERE id = $1 AND institution_id = $2",
      [req.params.id, req.staff.institutionId]
    );
    if (existing.rowCount === 0) return res.status(404).json({ error: "Faculty not found." });

    if (deanStaffId) {
      const dean = await pool.query(
        "SELECT id FROM staff WHERE id = $1 AND institution_id = $2",
        [deanStaffId, req.staff.institutionId]
      );
      if (dean.rowCount === 0) {
        return res.status(400).json({ error: "That staff isn't part of your institution." });
      }
      // Academic-staff exclusivity (see DECISIONS.md "Academic staff
      // exclusivity") — Dean is academic involvement, so an Accounts or
      // Exams & Records officer can't be made one.
      if (await isNonAcademicOfficer(req.staff.institutionId, deanStaffId)) {
        return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
      }
    }

    try {
      const result = await pool.query(
        `UPDATE faculties
         SET name = COALESCE($3, name),
             short_code = COALESCE($4, short_code),
             dean_staff_id = CASE WHEN $5::boolean THEN $6::uuid ELSE dean_staff_id END
         WHERE id = $1 AND institution_id = $2
         RETURNING *`,
        [
          req.params.id,
          req.staff.institutionId,
          name ? name.trim() : null,
          shortCode ? shortCode.trim().toUpperCase() : null,
          Object.prototype.hasOwnProperty.call(req.body || {}, "deanStaffId"),
          deanStaffId || null,
        ]
      );
      res.json({ faculty: toFaculty(result.rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "A faculty with that short code already exists at your institution." });
      }
      throw err;
    }
  })
);

// ---- Departments ----

institutionAdminRouter.get(
  "/institution-admin/departments",
  ah(async (req, res) => {
    const { facultyId } = req.query;
    const params = [req.staff.institutionId];
    let where = "d.institution_id = $1";
    if (facultyId) {
      params.push(facultyId);
      where += ` AND d.faculty_id = $${params.length}`;
    }
    const result = await pool.query(
      `SELECT d.*, e.full_name AS head_name
       FROM departments d LEFT JOIN staff e ON e.id = d.head_staff_id
       WHERE ${where}
       ORDER BY d.name`,
      params
    );
    res.json({ departments: result.rows.map(toDepartment) });
  })
);

institutionAdminRouter.post(
  "/institution-admin/departments",
  ah(async (req, res) => {
    const { facultyId, name, shortCode } = req.body || {};
    const trimmedName = (name || "").trim();
    const trimmedCode = (shortCode || "").trim().toUpperCase();
    if (!facultyId || !trimmedName || !trimmedCode) {
      return res.status(400).json({ error: "Faculty, name, and short code are required." });
    }
    const faculty = await pool.query(
      "SELECT id FROM faculties WHERE id = $1 AND institution_id = $2",
      [facultyId, req.staff.institutionId]
    );
    if (faculty.rowCount === 0) {
      return res.status(400).json({ error: "That faculty doesn't belong to your institution." });
    }
    try {
      const result = await pool.query(
        `INSERT INTO departments (institution_id, faculty_id, name, short_code)
         VALUES ($1, $2, $3, $4) RETURNING *`,
        [req.staff.institutionId, facultyId, trimmedName, trimmedCode]
      );
      res.status(201).json({ department: toDepartment(result.rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "A department with that short code already exists at your institution." });
      }
      throw err;
    }
  })
);

institutionAdminRouter.patch(
  "/institution-admin/departments/:id",
  ah(async (req, res) => {
    const { name, shortCode, facultyId, headStaffId, isAdmissions } = req.body || {};
    // Mark / unmark the admissions department (2026-09-29) — one per
    // institution, so marking this one clears any other first.
    if (typeof isAdmissions === "boolean") {
      if (isAdmissions) {
        await pool.query("UPDATE departments SET is_admissions = false WHERE institution_id = $1 AND id <> $2", [req.staff.institutionId, req.params.id]);
      }
      await pool.query("UPDATE departments SET is_admissions = $3 WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId, isAdmissions]);
    }
    const existing = await pool.query(
      "SELECT * FROM departments WHERE id = $1 AND institution_id = $2",
      [req.params.id, req.staff.institutionId]
    );
    if (existing.rowCount === 0) return res.status(404).json({ error: "Department not found." });

    if (facultyId) {
      const faculty = await pool.query(
        "SELECT id FROM faculties WHERE id = $1 AND institution_id = $2",
        [facultyId, req.staff.institutionId]
      );
      if (faculty.rowCount === 0) {
        return res.status(400).json({ error: "That faculty doesn't belong to your institution." });
      }
    }
    if (headStaffId) {
      const head = await pool.query(
        "SELECT id FROM staff WHERE id = $1 AND institution_id = $2",
        [headStaffId, req.staff.institutionId]
      );
      if (head.rowCount === 0) {
        return res.status(400).json({ error: "That staff isn't part of your institution." });
      }
      // Academic-staff exclusivity (see DECISIONS.md "Academic staff
      // exclusivity") — HOD is academic involvement.
      if (await isNonAcademicOfficer(req.staff.institutionId, headStaffId)) {
        return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
      }
    }

    try {
      const result = await pool.query(
        `UPDATE departments
         SET name = COALESCE($3, name),
             short_code = COALESCE($4, short_code),
             faculty_id = COALESCE($5, faculty_id),
             head_staff_id = CASE WHEN $6::boolean THEN $7::uuid ELSE head_staff_id END
         WHERE id = $1 AND institution_id = $2
         RETURNING *`,
        [
          req.params.id,
          req.staff.institutionId,
          name ? name.trim() : null,
          shortCode ? shortCode.trim().toUpperCase() : null,
          facultyId || null,
          Object.prototype.hasOwnProperty.call(req.body || {}, "headStaffId"),
          headStaffId || null,
        ]
      );
      res.json({ department: toDepartment(result.rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "A department with that short code already exists at your institution." });
      }
      throw err;
    }
  })
);

// ---- Academic Sessions ----

institutionAdminRouter.get(
  "/institution-admin/academic-sessions",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT * FROM academic_sessions WHERE institution_id = $1 ORDER BY created_at DESC",
      [req.staff.institutionId]
    );
    res.json({ sessions: result.rows.map(toSession) });
  })
);

institutionAdminRouter.post(
  "/institution-admin/academic-sessions",
  ah(async (req, res) => {
    const { name, currentTerm } = req.body || {};
    const trimmedName = (name || "").trim();
    if (!trimmedName) {
      return res.status(400).json({ error: "Session name is required, e.g. \"2025/2026\"." });
    }
    try {
      const result = await pool.query(
        `INSERT INTO academic_sessions (institution_id, name, current_term)
         VALUES ($1, $2, $3) RETURNING *`,
        [req.staff.institutionId, trimmedName, currentTerm ? currentTerm.trim() : null]
      );
      res.status(201).json({ session: toSession(result.rows[0]) });
    } catch (err) {
      if (err.code === "23505") {
        return res.status(409).json({ error: "A session with that name already exists at your institution." });
      }
      throw err;
    }
  })
);

// ---- Academic periods (session + term): close / reopen, copy to a new session ----
async function currentPeriodOf(instId) {
  const r = await pool.query(
    `SELECT s.id, s.current_term, i.term_system FROM institutions i
     LEFT JOIN academic_sessions s ON s.institution_id = i.id AND s.is_current WHERE i.id = $1`,
    [instId]
  );
  return r.rows[0] || {};
}
const sameTerm = (a, b) => String(a || "").trim().toLowerCase() === String(b || "").trim().toLowerCase();

institutionAdminRouter.get(
  "/institution-admin/periods",
  ah(async (req, res) => {
    await ensurePeriodLockSchema();
    const cur = await currentPeriodOf(req.staff.institutionId);
    const word = cur.term_system || "semester";
    const rows = await pool.query(
      `SELECT c.academic_session_id, s.name AS session_name, s.created_at AS session_created_at,
              min(c.term) AS term, count(*)::int AS courses, count(c.period_closed_at)::int AS closed
       FROM courses c JOIN academic_sessions s ON s.id = c.academic_session_id
       WHERE c.institution_id = $1 AND c.term IS NOT NULL AND c.archived_at IS NULL
       GROUP BY c.academic_session_id, s.name, s.created_at, lower(trim(c.term))`,
      [req.staff.institutionId]
    );
    const periods = rows.rows
      .map((r) => ({
        academicSessionId: r.academic_session_id,
        sessionName: r.session_name,
        sessionCreatedAt: r.session_created_at,
        term: r.term,
        label: `${r.term} ${word} · ${r.session_name}`,
        courses: r.courses,
        closed: r.closed,
        isCurrent: r.academic_session_id === cur.id && sameTerm(r.term, cur.current_term),
      }))
      .sort((a, b) =>
        Number(b.isCurrent) - Number(a.isCurrent) ||
        new Date(b.sessionCreatedAt) - new Date(a.sessionCreatedAt) ||
        (termRank(b.term) ?? 0) - (termRank(a.term) ?? 0)
      );
    res.json({ periods });
  })
);

institutionAdminRouter.post(
  "/institution-admin/periods/closed",
  ah(async (req, res) => {
    const { academicSessionId, term, closed } = req.body || {};
    if (!academicSessionId || !term || typeof closed !== "boolean") {
      return res.status(400).json({ error: "academicSessionId, term and closed (true/false) are required." });
    }
    await ensurePeriodLockSchema();
    const cur = await currentPeriodOf(req.staff.institutionId);
    if (closed && cur.id === academicSessionId && sameTerm(cur.current_term, term)) {
      return res.status(409).json({ error: "The current period cannot be closed. Move the institution to the next period first." });
    }
    const r = await pool.query(
      `UPDATE courses SET period_closed_at = CASE WHEN $4 THEN COALESCE(period_closed_at, now()) ELSE NULL END
       WHERE institution_id = $1 AND academic_session_id = $2 AND lower(trim(term)) = lower(trim($3))
       RETURNING id`,
      [req.staff.institutionId, academicSessionId, term, closed]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "institution_coordinator",
      action: closed ? "period.close" : "period.reopen",
      entityType: "academic_session",
      entityId: academicSessionId,
      after: { term, courses: r.rowCount },
    });
    res.json({ courses: r.rowCount });
  })
);

institutionAdminRouter.post(
  "/institution-admin/periods/open-next",
  ah(async (req, res) => {
    const { fromSessionId, fromTerm, toSessionId } = req.body || {};
    if (!fromSessionId || !fromTerm || !toSessionId) {
      return res.status(400).json({ error: "fromSessionId, fromTerm and toSessionId are required." });
    }
    if (fromSessionId === toSessionId) return res.status(400).json({ error: "Pick a different session to copy into." });
    const target = await pool.query("SELECT id, name FROM academic_sessions WHERE id = $1 AND institution_id = $2", [toSessionId, req.staff.institutionId]);
    if (target.rowCount === 0) return res.status(404).json({ error: "Session not found." });
    const source = await pool.query(
      `SELECT id FROM courses WHERE institution_id = $1 AND academic_session_id = $2
         AND lower(trim(term)) = lower(trim($3)) AND archived_at IS NULL ORDER BY code`,
      [req.staff.institutionId, fromSessionId, fromTerm]
    );
    const client = await pool.connect();
    let created = 0;
    let alreadyOpen = 0;
    try {
      await client.query("BEGIN");
      for (const row of source.rows) {
        const r = await cloneCourseToSession(client, row.id, toSessionId);
        if (r.status === "created") created += 1;
        else if (r.status === "exists") alreadyOpen += 1;
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "institution_coordinator",
      action: "period.open_next",
      entityType: "academic_session",
      entityId: toSessionId,
      after: { fromSessionId, fromTerm, created, alreadyOpen },
    });
    // Subjects of professional programmes follow the courses (best effort: never blocks the period opening).
    let subjects = { subjectOfferings: 0, subjectCoursesLinked: 0, subjectCoursesMissing: 0 };
    try {
      subjects = await rollSubjectsForward(pool, req.staff.institutionId, fromSessionId, toSessionId, req.staff.staffId);
    } catch (err) {
      console.error("subject roll-forward failed:", err.message);
    }
    res.json({ created, alreadyOpen, ...subjects });
  })
);

// Sets this session as THE current one (institution-wide default for
// every drill-down), clearing is_current on whatever was current before
// — see the partial-unique-index comment in schema.sql for why this
// has to happen as one transaction rather than two separate UPDATEs.
institutionAdminRouter.patch(
  "/institution-admin/academic-sessions/:id/set-current",
  ah(async (req, res) => {
    const { currentTerm } = req.body || {};
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const target = await client.query(
        "SELECT id FROM academic_sessions WHERE id = $1 AND institution_id = $2",
        [req.params.id, req.staff.institutionId]
      );
      if (target.rowCount === 0) {
        await client.query("ROLLBACK");
        return res.status(404).json({ error: "Academic session not found." });
      }
      await client.query(
        "UPDATE academic_sessions SET is_current = false WHERE institution_id = $1 AND is_current = true",
        [req.staff.institutionId]
      );
      const result = await client.query(
        `UPDATE academic_sessions
         SET is_current = true, current_term = COALESCE($3, current_term)
         WHERE id = $1 AND institution_id = $2
         RETURNING *`,
        [req.params.id, req.staff.institutionId, currentTerm ? currentTerm.trim() : null]
      );
      await client.query("COMMIT");
      res.json({ session: toSession(result.rows[0]) });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);

// List every staff at this institution, with their current role
// flags/department — used by the Institution Coordinator UI to assign
// departments/roles without needing raw SQL.
institutionAdminRouter.get(
  "/institution-admin/staff",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT id, full_name, email, department_id, is_institution_coordinator, is_vc, is_registrar, is_accounts, exams_records_office_id
       FROM staff WHERE institution_id = $1 ORDER BY full_name`,
      [req.staff.institutionId]
    );
    res.json({
      staff: result.rows.map((r) => ({
        id: r.id,
        fullName: r.full_name,
        email: r.email,
        departmentId: r.department_id,
        isInstitutionCoordinator: r.is_institution_coordinator,
        isVc: r.is_vc,
        isRegistrar: r.is_registrar,
        isAccounts: r.is_accounts,
        isExamsRecordsMember: !!r.exams_records_office_id,
      })),
    });
  })
);

// ---- Role-flag assignment (VC / Registrar / Accounts / Institution
// Coordinator) ----
// (see PLATFORM_BLUEPRINT.md §1/Phase 4 — "Institution Coordinator
// assigns everyone... including the VC," though the VC's own real-world
// appointment happens offline; this route is what actually executes
// that assignment in the platform.) Accepts any subset of the four
// flags so the UI can toggle one at a time.
//
// isInstitutionCoordinator was added later (see DECISIONS.md "Institution
// Coordinator self-serve transfer") — it's what makes the role
// transferable colleague-to-colleague rather than needing the Platform
// Admin every time: an existing coordinator can promote another staff
// in their own institution the same way they'd toggle VC/Registrar/
// Accounts, and can optionally un-check their own flag in the same call
// to complete a clean handoff. Same last-remaining-coordinator guard as
// Platform Admin's own revoke route (see routes/platformAdmin.js) —
// self-serve shouldn't be able to leave an institution locked out of its
// own admin entirely; the Platform Admin route has no such guard,
// deliberately, since that's the designated recovery path if this one
// ever needs overriding (e.g. the sole coordinator has died or left
// without handing off first).
institutionAdminRouter.patch(
  "/institution-admin/staff/:id/roles",
  ah(async (req, res) => {
    const { isVc, isRegistrar, isAccounts, isInstitutionCoordinator } = req.body || {};
    if ([isVc, isRegistrar, isAccounts, isInstitutionCoordinator].every((v) => v === undefined)) {
      return res.status(400).json({ error: "At least one of isVc/isRegistrar/isAccounts/isInstitutionCoordinator is required." });
    }

    if (isInstitutionCoordinator === false) {
      const target = await pool.query(
        "SELECT is_institution_coordinator FROM staff WHERE id = $1 AND institution_id = $2",
        [req.params.id, req.staff.institutionId]
      );
      if (target.rowCount === 0) return res.status(404).json({ error: "Staff not found." });
      if (target.rows[0].is_institution_coordinator) {
        const countResult = await pool.query(
          "SELECT count(*) FROM staff WHERE institution_id = $1 AND is_institution_coordinator = true",
          [req.staff.institutionId]
        );
        if (Number(countResult.rows[0].count) <= 1) {
          return res.status(400).json({ error: "Can't remove the last remaining institution coordinator — assign a replacement first, or ask your platform admin to intervene." });
        }
      }
    }

    // Academic-staff exclusivity (see DECISIONS.md "Academic staff
    // exclusivity") — Accounts is a non-academic office, same rule as
    // Exams & Records below.
    if (isAccounts === true && (await hasAcademicInvolvement(req.staff.institutionId, req.params.id))) {
      return res.status(400).json({ error: ACADEMIC_INVOLVEMENT_BLOCK_MESSAGE });
    }

    const before = await pool.query(
      "SELECT is_vc, is_registrar, is_accounts, is_institution_coordinator FROM staff WHERE id = $1 AND institution_id = $2",
      [req.params.id, req.staff.institutionId]
    );

    const result = await pool.query(
      `UPDATE staff
       SET is_vc = COALESCE($3, is_vc),
           is_registrar = COALESCE($4, is_registrar),
           is_accounts = COALESCE($5, is_accounts),
           is_institution_coordinator = COALESCE($6, is_institution_coordinator)
       WHERE id = $1 AND institution_id = $2
       RETURNING id, full_name, email, is_vc, is_registrar, is_accounts, is_institution_coordinator`,
      [
        req.params.id,
        req.staff.institutionId,
        isVc ?? null,
        isRegistrar ?? null,
        isAccounts ?? null,
        isInstitutionCoordinator ?? null,
      ]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Staff not found." });
    const row = result.rows[0];
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "institution_coordinator",
      action: "staff.role_assignment",
      entityType: "staff",
      entityId: row.id,
      before: before.rows[0] || null,
      after: { is_vc: row.is_vc, is_registrar: row.is_registrar, is_accounts: row.is_accounts, is_institution_coordinator: row.is_institution_coordinator },
    });
    res.json({
      staff: {
        id: row.id,
        fullName: row.full_name,
        email: row.email,
        isVc: row.is_vc,
        isRegistrar: row.is_registrar,
        isAccounts: row.is_accounts,
        isInstitutionCoordinator: row.is_institution_coordinator,
      },
    });
  })
);

// ---- Staff home-department assignment ----
// (see PLATFORM_BLUEPRINT.md §1/§3 — this is what "which department is
// this HOD/lecturer actually in" resolves against; a Phase 3 HOD
// promotion checks the candidate's department_id against the
// department being promoted into.)
institutionAdminRouter.patch(
  "/institution-admin/staff/:id/department",
  ah(async (req, res) => {
    const { departmentId } = req.body || {};
    if (departmentId) {
      const dept = await pool.query(
        "SELECT id FROM departments WHERE id = $1 AND institution_id = $2",
        [departmentId, req.staff.institutionId]
      );
      if (dept.rowCount === 0) {
        return res.status(400).json({ error: "That department doesn't belong to your institution." });
      }
    }
    const result = await pool.query(
      `UPDATE staff SET department_id = $3
       WHERE id = $1 AND institution_id = $2
       RETURNING id, full_name, email, department_id`,
      [req.params.id, req.staff.institutionId, departmentId || null]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Staff not found." });
    const row = result.rows[0];
    res.json({ staff: { id: row.id, fullName: row.full_name, email: row.email, departmentId: row.department_id } });
  })
);

// ---- Institution settings (term system, credit-load caps) ----

// GET was missing entirely until now (see DECISIONS.md "Institution
// settings not loading on refresh") — the PATCH below always saved
// correctly, there was just no way to read the saved values back, so
// the form reset to its hardcoded blank defaults on every page load
// and looked like the setting had been lost.
institutionAdminRouter.get(
  "/institution-admin/settings",
  ah(async (req, res) => {
    await ensureAdmissionFlowSchema();
    const result = await pool.query(
      `SELECT admission_offers_need_registrar, admission_needs_hod_approval, term_system, max_credit_load_per_term, max_credit_load_per_session, carryover_cgpa_policy,
              admission_offer_validity_days, admission_fee_amount, admission_fee_currency,
              admission_bank_name, admission_bank_account_name, admission_bank_account_number,
              student_transcript_fee_amount, official_transcript_fee_national, official_transcript_fee_africa,
              official_transcript_fee_america, official_transcript_fee_europe, official_transcript_fee_asia,
              academic_verification_fee_amount
       FROM institutions WHERE id = $1`,
      [req.staff.institutionId]
    );
    const row = result.rows[0];
    res.json({
      settings: {
        termSystem: row.term_system || "semester",
        maxCreditLoadPerTerm: row.max_credit_load_per_term,
        maxCreditLoadPerSession: row.max_credit_load_per_session,
        carryoverCgpaPolicy: row.carryover_cgpa_policy || "average_all",
        admissionOfferValidityDays: row.admission_offer_validity_days ?? 21,
        admissionFeeAmount: row.admission_fee_amount,
        admissionFeeCurrency: row.admission_fee_currency || "NGN",
        admissionBankName: row.admission_bank_name,
        admissionBankAccountName: row.admission_bank_account_name,
        admissionBankAccountNumber: row.admission_bank_account_number,
        // Transcript-family fees (Student transcript, Official transcript's
        // 5-tier schedule, Academic verification's flat fee) — see
        // varsitor-pending-corrections.md Sections B/G/H.
        studentTranscriptFeeAmount: row.student_transcript_fee_amount,
        officialTranscriptFeeNational: row.official_transcript_fee_national,
        officialTranscriptFeeAfrica: row.official_transcript_fee_africa,
        officialTranscriptFeeAmerica: row.official_transcript_fee_america,
        officialTranscriptFeeEurope: row.official_transcript_fee_europe,
        officialTranscriptFeeAsia: row.official_transcript_fee_asia,
        academicVerificationFeeAmount: row.academic_verification_fee_amount,
        // Admission steps (2026-10-21, lib/admissionFlow.js).
        admissionOffersNeedRegistrar: row.admission_offers_need_registrar !== false,
        admissionNeedsHodApproval: !!row.admission_needs_hod_approval,
      },
    });
  })
);

institutionAdminRouter.patch(
  "/institution-admin/settings",
  ah(async (req, res) => {
    const {
      termSystem,
      maxCreditLoadPerTerm,
      maxCreditLoadPerSession,
      carryoverCgpaPolicy,
      admissionOfferValidityDays,
      admissionFeeAmount,
      admissionFeeCurrency,
      admissionBankName,
      admissionBankAccountName,
      admissionBankAccountNumber,
      studentTranscriptFeeAmount,
      officialTranscriptFeeNational,
      officialTranscriptFeeAfrica,
      officialTranscriptFeeAmerica,
      officialTranscriptFeeEurope,
      officialTranscriptFeeAsia,
      academicVerificationFeeAmount,
      admissionOffersNeedRegistrar,
      admissionNeedsHodApproval,
    } = req.body || {};
    if (termSystem && !["semester", "trimester", "quarter"].includes(termSystem)) {
      return res.status(400).json({ error: "termSystem must be one of: semester, trimester, quarter." });
    }
    if (carryoverCgpaPolicy && !["average_all", "best_replaces"].includes(carryoverCgpaPolicy)) {
      return res.status(400).json({ error: "carryoverCgpaPolicy must be one of: average_all, best_replaces." });
    }
    if (
      admissionOfferValidityDays != null &&
      (!Number.isInteger(admissionOfferValidityDays) || admissionOfferValidityDays < 1 || admissionOfferValidityDays > 180)
    ) {
      return res.status(400).json({ error: "admissionOfferValidityDays must be a whole number of days between 1 and 180." });
    }
    if (admissionFeeAmount != null && (typeof admissionFeeAmount !== "number" || admissionFeeAmount < 0)) {
      return res.status(400).json({ error: "admissionFeeAmount must be a non-negative number." });
    }
    // Transcript-family fee fields — all optional, all the same
    // "non-negative number" shape as admissionFeeAmount above.
    for (const [label, value] of [
      ["studentTranscriptFeeAmount", studentTranscriptFeeAmount],
      ["officialTranscriptFeeNational", officialTranscriptFeeNational],
      ["officialTranscriptFeeAfrica", officialTranscriptFeeAfrica],
      ["officialTranscriptFeeAmerica", officialTranscriptFeeAmerica],
      ["officialTranscriptFeeEurope", officialTranscriptFeeEurope],
      ["officialTranscriptFeeAsia", officialTranscriptFeeAsia],
      ["academicVerificationFeeAmount", academicVerificationFeeAmount],
    ]) {
      if (value != null && (typeof value !== "number" || value < 0)) {
        return res.status(400).json({ error: `${label} must be a non-negative number.` });
      }
    }
    const result = await pool.query(
      `UPDATE institutions
       SET term_system = COALESCE($2, term_system),
           max_credit_load_per_term = COALESCE($3, max_credit_load_per_term),
           max_credit_load_per_session = COALESCE($4, max_credit_load_per_session),
           carryover_cgpa_policy = COALESCE($5, carryover_cgpa_policy),
           admission_offer_validity_days = COALESCE($6, admission_offer_validity_days),
           admission_fee_amount = COALESCE($7, admission_fee_amount),
           admission_fee_currency = COALESCE($8, admission_fee_currency),
           admission_bank_name = COALESCE($9, admission_bank_name),
           admission_bank_account_name = COALESCE($10, admission_bank_account_name),
           admission_bank_account_number = COALESCE($11, admission_bank_account_number),
           student_transcript_fee_amount = COALESCE($12, student_transcript_fee_amount),
           official_transcript_fee_national = COALESCE($13, official_transcript_fee_national),
           official_transcript_fee_africa = COALESCE($14, official_transcript_fee_africa),
           official_transcript_fee_america = COALESCE($15, official_transcript_fee_america),
           official_transcript_fee_europe = COALESCE($16, official_transcript_fee_europe),
           official_transcript_fee_asia = COALESCE($17, official_transcript_fee_asia),
           academic_verification_fee_amount = COALESCE($18, academic_verification_fee_amount)
       WHERE id = $1
       RETURNING id, term_system, max_credit_load_per_term, max_credit_load_per_session, carryover_cgpa_policy,
                 admission_offer_validity_days, admission_fee_amount, admission_fee_currency,
                 admission_bank_name, admission_bank_account_name, admission_bank_account_number,
                 student_transcript_fee_amount, official_transcript_fee_national, official_transcript_fee_africa,
                 official_transcript_fee_america, official_transcript_fee_europe, official_transcript_fee_asia,
                 academic_verification_fee_amount`,
      [
        req.staff.institutionId,
        termSystem || null,
        maxCreditLoadPerTerm ?? null,
        maxCreditLoadPerSession ?? null,
        carryoverCgpaPolicy || null,
        admissionOfferValidityDays ?? null,
        admissionFeeAmount ?? null,
        admissionFeeCurrency || null,
        admissionBankName || null,
        admissionBankAccountName || null,
        admissionBankAccountNumber || null,
        studentTranscriptFeeAmount ?? null,
        officialTranscriptFeeNational ?? null,
        officialTranscriptFeeAfrica ?? null,
        officialTranscriptFeeAmerica ?? null,
        officialTranscriptFeeEurope ?? null,
        officialTranscriptFeeAsia ?? null,
        academicVerificationFeeAmount ?? null,
      ]
    );
    const row = result.rows[0];
    // Admission steps: two on/off settings (2026-10-21).
    if (typeof admissionOffersNeedRegistrar === "boolean" || typeof admissionNeedsHodApproval === "boolean") {
      await ensureAdmissionFlowSchema();
      await pool.query(
        `UPDATE institutions SET admission_offers_need_registrar = COALESCE($2, admission_offers_need_registrar),
                                 admission_needs_hod_approval = COALESCE($3, admission_needs_hod_approval) WHERE id = $1`,
        [req.staff.institutionId, typeof admissionOffersNeedRegistrar === "boolean" ? admissionOffersNeedRegistrar : null, typeof admissionNeedsHodApproval === "boolean" ? admissionNeedsHodApproval : null]
      );
    }
    const steps = (await pool.query("SELECT admission_offers_need_registrar, admission_needs_hod_approval FROM institutions WHERE id = $1", [req.staff.institutionId]).catch(() => ({ rows: [{}] }))).rows[0] || {};
    res.json({
      settings: {
        admissionOffersNeedRegistrar: steps.admission_offers_need_registrar !== false,
        admissionNeedsHodApproval: !!steps.admission_needs_hod_approval,
        termSystem: row.term_system,
        maxCreditLoadPerTerm: row.max_credit_load_per_term,
        maxCreditLoadPerSession: row.max_credit_load_per_session,
        carryoverCgpaPolicy: row.carryover_cgpa_policy,
        admissionOfferValidityDays: row.admission_offer_validity_days,
        admissionFeeAmount: row.admission_fee_amount,
        admissionFeeCurrency: row.admission_fee_currency,
        admissionBankName: row.admission_bank_name,
        admissionBankAccountName: row.admission_bank_account_name,
        admissionBankAccountNumber: row.admission_bank_account_number,
        studentTranscriptFeeAmount: row.student_transcript_fee_amount,
        officialTranscriptFeeNational: row.official_transcript_fee_national,
        officialTranscriptFeeAfrica: row.official_transcript_fee_africa,
        officialTranscriptFeeAmerica: row.official_transcript_fee_america,
        officialTranscriptFeeEurope: row.official_transcript_fee_europe,
        officialTranscriptFeeAsia: row.official_transcript_fee_asia,
        academicVerificationFeeAmount: row.academic_verification_fee_amount,
      },
    });
  })
);

// ---- Matric-number pattern (see PLATFORM_BLUEPRINT.md §3, Phase 5) ----
// Learned once from a sample the institution already knows (e.g.
// "DUFUHS/MED/21/001") plus one existing department's short_code, which
// anchors where in the sample the institution code/year/sequence sit —
// see lib/matric.js's learnMatricPattern for exactly how. Every matric
// number generated afterwards (routes/admission.js, at HOD-approval
// time) reuses this same learned shape.
institutionAdminRouter.get(
  "/institution-admin/matric-pattern",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT matric_prefix, matric_delimiter, matric_year_digits, matric_seq_digits FROM institutions WHERE id = $1",
      [req.staff.institutionId]
    );
    const row = result.rows[0];
    res.json({
      pattern: row.matric_prefix
        ? {
            prefix: row.matric_prefix,
            delimiter: row.matric_delimiter,
            yearDigits: row.matric_year_digits,
            seqDigits: row.matric_seq_digits,
          }
        : null,
    });
  })
);

institutionAdminRouter.post(
  "/institution-admin/matric-pattern/learn",
  ah(async (req, res) => {
    const { sample, departmentShortCode } = req.body || {};
    const learned = learnMatricPattern(sample, departmentShortCode); // throws UnrecognizedMatricSampleError (400) on a bad sample
    const result = await pool.query(
      `UPDATE institutions
       SET matric_prefix = $2, matric_delimiter = $3, matric_year_digits = $4, matric_seq_digits = $5
       WHERE id = $1
       RETURNING matric_prefix, matric_delimiter, matric_year_digits, matric_seq_digits`,
      [req.staff.institutionId, learned.prefix, learned.delimiter, learned.yearDigits, learned.seqDigits]
    );
    const row = result.rows[0];
    res.json({
      pattern: {
        prefix: row.matric_prefix,
        delimiter: row.matric_delimiter,
        yearDigits: row.matric_year_digits,
        seqDigits: row.matric_seq_digits,
      },
    });
  })
);

// ---- Institution branding: letterhead + VC/Registrar/Accounts
// signature images (see DECISIONS.md "Phase 5b") ----
// One image per slot, institution-wide — uploading again just replaces
// it (storage.js's uploadBuffer uses upsert: true, and the DB key
// itself doesn't change since it's always the same fixed path per
// slot). Whatever document-generation code wants to stamp something
// (currently just lib/offerLetter.js) reads these keys straight off
// the institutions row and mints a fresh signed URL / downloads the
// bytes at generation time — nothing else needs to know this route
// exists.
// "stamp" added for the transcript (see DECISIONS.md "Transcript:
// eligibility-gated request + sign-off") — a watermark image repeated
// semi-transparently on every page, distinct from the signature images
// above (those sit once, next to a name).
const ASSET_SLOTS = {
  letterhead: "letterhead_key",
  vc: "vc_signature_key",
  registrar: "registrar_signature_key",
  accounts: "accounts_signature_key",
  stamp: "stamp_key",
  // University logo (2026-09-29): shown small, platform-wide, on every
  // staff and student page header — see the new lightweight
  // GET /staff/institution-logo and GET /student/institution-logo routes
  // (staff.js / studentPortal.js), which read logo_key directly rather
  // than going through this Institution-Coordinator-only router, since
  // every staff/student session needs to read it, not just coordinators.
  // Upload/replace/remove of the logo itself stays here, alongside the
  // other institution assets.
  logo: "logo_key",
};

institutionAdminRouter.get(
  "/institution-admin/assets",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT letterhead_key, vc_signature_key, registrar_signature_key, accounts_signature_key, stamp_key, logo_key FROM institutions WHERE id = $1",
      [req.staff.institutionId]
    );
    const row = result.rows[0];
    const keysBySlot = {
      letterhead: row.letterhead_key,
      vc: row.vc_signature_key,
      registrar: row.registrar_signature_key,
      accounts: row.accounts_signature_key,
      stamp: row.stamp_key,
      logo: row.logo_key,
    };
    const urlsBySlot = await institutionAssets.signedUrls(Object.values(keysBySlot).filter(Boolean));
    const assets = {};
    for (const [slot, key] of Object.entries(keysBySlot)) {
      assets[slot] = key ? { key, url: urlsBySlot[key] || null } : null;
    }
    res.json({ assets });
  })
);

institutionAdminRouter.post(
  "/institution-admin/assets/:slot",
  upload.single("file"),
  ah(async (req, res) => {
    const column = ASSET_SLOTS[req.params.slot];
    if (!column) {
      return res.status(400).json({ error: `slot must be one of: ${Object.keys(ASSET_SLOTS).join(", ")}` });
    }
    if (!req.file) return res.status(400).json({ error: "An image file is required." });
    if (!/^image\/(png|jpeg)$/.test(req.file.mimetype)) {
      return res.status(400).json({ error: "Only PNG or JPEG images are accepted (pdf-lib can only embed those two formats)." });
    }

    const ext = req.file.mimetype === "image/png" ? "png" : "jpg";
    const key = `${req.staff.institutionId}/${req.params.slot}.${ext}`;
    await institutionAssets.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `UPDATE institutions SET ${column} = $2 WHERE id = $1 RETURNING ${column}`,
      [req.staff.institutionId, key]
    );
    const url = await institutionAssets.signedUrl(key);
    res.json({ slot: req.params.slot, key: result.rows[0][column], url });
  })
);

institutionAdminRouter.delete(
  "/institution-admin/assets/:slot",
  ah(async (req, res) => {
    const column = ASSET_SLOTS[req.params.slot];
    if (!column) {
      return res.status(400).json({ error: `slot must be one of: ${Object.keys(ASSET_SLOTS).join(", ")}` });
    }
    const existing = await pool.query(`SELECT ${column} AS key FROM institutions WHERE id = $1`, [req.staff.institutionId]);
    const key = existing.rows[0]?.key;
    if (key) await institutionAssets.removeObject(key);
    await pool.query(`UPDATE institutions SET ${column} = NULL WHERE id = $1`, [req.staff.institutionId]);
    res.json({ slot: req.params.slot, removed: true });
  })
);

// ---- Grading scale + degree-classification thresholds (Phase 6 — see
// DECISIONS.md "Phase 6 — grading scale") ----
// Confirmed with the user: these vary institution to institution, so
// rather than a fixed platform-wide scale, each institution defines its
// own score bands (score range -> letter grade -> grade point) and
// classification cutoffs (CGPA range -> "First Class" etc). Both use a
// delete-and-reinsert-the-whole-set save (same one-shot-save shape as
// the matric-pattern learn flow above) rather than per-row edit
// endpoints — the admin edits the whole small list at once and hits
// Save, there's no need to track individual row ids across edits.

institutionAdminRouter.get(
  "/institution-admin/grading/bands",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT letter_grade, min_score, max_score, grade_point FROM institution_grade_bands WHERE institution_id = $1 ORDER BY min_score DESC",
      [req.staff.institutionId]
    );
    res.json({
      bands: result.rows.map((r) => ({
        letterGrade: r.letter_grade,
        minScore: Number(r.min_score),
        maxScore: Number(r.max_score),
        gradePoint: Number(r.grade_point),
      })),
    });
  })
);

institutionAdminRouter.put(
  "/institution-admin/grading/bands",
  ah(async (req, res) => {
    const { bands } = req.body || {};
    if (!Array.isArray(bands) || bands.length === 0) {
      return res.status(400).json({ error: "bands must be a non-empty array." });
    }
    for (const b of bands) {
      const min = Number(b.minScore);
      const max = Number(b.maxScore);
      const point = Number(b.gradePoint);
      if (!b.letterGrade || !Number.isFinite(min) || !Number.isFinite(max) || !Number.isFinite(point)) {
        return res.status(400).json({ error: "Each band needs letterGrade, minScore, maxScore, and gradePoint." });
      }
      if (min > max) {
        return res.status(400).json({ error: `${b.letterGrade}: minScore can't be greater than maxScore.` });
      }
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM institution_grade_bands WHERE institution_id = $1", [req.staff.institutionId]);
      for (const b of bands) {
        await client.query(
          `INSERT INTO institution_grade_bands (institution_id, letter_grade, min_score, max_score, grade_point)
           VALUES ($1, $2, $3, $4, $5)`,
          [req.staff.institutionId, String(b.letterGrade).trim().toUpperCase(), Number(b.minScore), Number(b.maxScore), Number(b.gradePoint)]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    res.json({ ok: true });
  })
);

institutionAdminRouter.get(
  "/institution-admin/grading/classifications",
  ah(async (req, res) => {
    const result = await pool.query(
      "SELECT label, min_cgpa, max_cgpa FROM institution_degree_classifications WHERE institution_id = $1 ORDER BY min_cgpa DESC",
      [req.staff.institutionId]
    );
    res.json({
      classifications: result.rows.map((r) => ({
        label: r.label,
        minCgpa: Number(r.min_cgpa),
        maxCgpa: r.max_cgpa == null ? null : Number(r.max_cgpa),
      })),
    });
  })
);

institutionAdminRouter.put(
  "/institution-admin/grading/classifications",
  ah(async (req, res) => {
    const { classifications } = req.body || {};
    if (!Array.isArray(classifications) || classifications.length === 0) {
      return res.status(400).json({ error: "classifications must be a non-empty array." });
    }
    for (const c of classifications) {
      const min = Number(c.minCgpa);
      const max = c.maxCgpa === null || c.maxCgpa === undefined || c.maxCgpa === "" ? null : Number(c.maxCgpa);
      if (!c.label || !Number.isFinite(min) || (max !== null && !Number.isFinite(max))) {
        return res.status(400).json({ error: "Each classification needs a label and a numeric minCgpa (maxCgpa may be blank for the top band)." });
      }
      if (max !== null && min > max) {
        return res.status(400).json({ error: `${c.label}: minCgpa can't be greater than maxCgpa.` });
      }
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("DELETE FROM institution_degree_classifications WHERE institution_id = $1", [req.staff.institutionId]);
      for (const c of classifications) {
        const max = c.maxCgpa === null || c.maxCgpa === undefined || c.maxCgpa === "" ? null : Number(c.maxCgpa);
        await client.query(
          `INSERT INTO institution_degree_classifications (institution_id, label, min_cgpa, max_cgpa)
           VALUES ($1, $2, $3, $4)`,
          [req.staff.institutionId, String(c.label).trim(), Number(c.minCgpa), max]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    res.json({ ok: true });
  })
);

// ---- School-fee schedule (confirmed with Uchay: a second, separate
// payment from the flat admission acceptance fee, varying by department
// + level — see schema.sql's school_fee_schedule and
// admission_candidates.school_fees_confirmed). Same delete-and-reinsert-
// the-whole-set shape as grading bands/classifications above — the admin
// edits the whole small list at once and saves.

institutionAdminRouter.get(
  "/institution-admin/school-fees",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT sfs.department_id, d.name AS department_name, sfs.level, sfs.amount
       FROM school_fee_schedule sfs
       JOIN departments d ON d.id = sfs.department_id
       WHERE sfs.institution_id = $1
       ORDER BY d.name, sfs.level`,
      [req.staff.institutionId]
    );
    res.json({
      fees: result.rows.map((r) => ({
        departmentId: r.department_id,
        departmentName: r.department_name,
        level: r.level,
        amount: Number(r.amount),
      })),
    });
  })
);

institutionAdminRouter.put(
  "/institution-admin/school-fees",
  ah(async (req, res) => {
    const { fees } = req.body || {};
    if (!Array.isArray(fees)) {
      return res.status(400).json({ error: "fees must be an array (empty is fine — clears the schedule)." });
    }
    for (const f of fees) {
      const level = Number(f.level);
      const amount = Number(f.amount);
      if (!f.departmentId || !Number.isInteger(level) || level <= 0 || !Number.isFinite(amount) || amount < 0) {
        return res.status(400).json({ error: "Each row needs departmentId, a whole-number level, and a non-negative amount." });
      }
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        `DELETE FROM school_fee_schedule
         WHERE institution_id = $1`,
        [req.staff.institutionId]
      );
      for (const f of fees) {
        const dept = await client.query(
          "SELECT id FROM departments WHERE id = $1 AND institution_id = $2",
          [f.departmentId, req.staff.institutionId]
        );
        if (dept.rowCount === 0) {
          throw Object.assign(new Error(`Department ${f.departmentId} not found in this institution.`), { statusCode: 400 });
        }
        await client.query(
          `INSERT INTO school_fee_schedule (institution_id, department_id, level, amount)
           VALUES ($1, $2, $3, $4)`,
          [req.staff.institutionId, f.departmentId, Number(f.level), Number(f.amount)]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      if (err.statusCode === 400) return res.status(400).json({ error: err.message });
      throw err;
    } finally {
      client.release();
    }
    res.json({ ok: true });
  })
);

// ---- Graduation requirements (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6,
// DECISIONS.md "Graduation declaration + ratification") ----
// Institution-wide default (min CGPA / min credit units to graduate),
// same single-holder-column + COALESCE-partial-update shape as
// /institution-admin/settings above, plus optional per-programme
// overrides using the grading-scale section's delete-and-reinsert-the-
// whole-set pattern (a programme either has a row here or falls back to
// the institution default — see lib/grading.js's
// resolveGraduationRequirements).

institutionAdminRouter.get(
  "/institution-admin/graduation-requirements",
  ah(async (req, res) => {
    const instRes = await pool.query(
      "SELECT grad_min_cgpa, grad_min_credit_units FROM institutions WHERE id = $1",
      [req.staff.institutionId]
    );
    const overridesRes = await pool.query(
      `SELECT r.programme_id, r.min_cgpa, r.min_credit_units, p.name AS programme_name
       FROM programme_graduation_requirements r
       JOIN programmes p ON p.id = r.programme_id
       WHERE r.institution_id = $1
       ORDER BY p.name`,
      [req.staff.institutionId]
    );
    const inst = instRes.rows[0];
    res.json({
      default: {
        minCgpa: inst.grad_min_cgpa == null ? null : Number(inst.grad_min_cgpa),
        minCreditUnits: inst.grad_min_credit_units,
      },
      programmeOverrides: overridesRes.rows.map((r) => ({
        programmeId: r.programme_id,
        programmeName: r.programme_name,
        minCgpa: r.min_cgpa == null ? null : Number(r.min_cgpa),
        minCreditUnits: r.min_credit_units,
      })),
    });
  })
);

institutionAdminRouter.patch(
  "/institution-admin/graduation-requirements",
  ah(async (req, res) => {
    const { minCgpa, minCreditUnits } = req.body || {};
    const result = await pool.query(
      `UPDATE institutions
       SET grad_min_cgpa = COALESCE($2, grad_min_cgpa),
           grad_min_credit_units = COALESCE($3, grad_min_credit_units)
       WHERE id = $1
       RETURNING grad_min_cgpa, grad_min_credit_units`,
      [req.staff.institutionId, minCgpa ?? null, minCreditUnits ?? null]
    );
    const row = result.rows[0];
    res.json({
      default: {
        minCgpa: row.grad_min_cgpa == null ? null : Number(row.grad_min_cgpa),
        minCreditUnits: row.grad_min_credit_units,
      },
    });
  })
);

institutionAdminRouter.put(
  "/institution-admin/graduation-requirements/programmes",
  ah(async (req, res) => {
    const { overrides } = req.body || {};
    if (!Array.isArray(overrides)) {
      return res.status(400).json({ error: "overrides must be an array." });
    }
    for (const o of overrides) {
      if (!o.programmeId) return res.status(400).json({ error: "Each override needs a programmeId." });
      if (o.minCgpa != null && !Number.isFinite(Number(o.minCgpa))) {
        return res.status(400).json({ error: "minCgpa must be numeric or blank." });
      }
      if (o.minCreditUnits != null && !Number.isInteger(Number(o.minCreditUnits))) {
        return res.status(400).json({ error: "minCreditUnits must be a whole number or blank." });
      }
    }
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "DELETE FROM programme_graduation_requirements WHERE institution_id = $1",
        [req.staff.institutionId]
      );
      for (const o of overrides) {
        const programmeCheck = await client.query(
          "SELECT id FROM programmes WHERE id = $1 AND institution_id = $2",
          [o.programmeId, req.staff.institutionId]
        );
        if (programmeCheck.rowCount === 0) {
          throw Object.assign(new Error("Programme not found at your institution."), { status: 400 });
        }
        await client.query(
          `INSERT INTO programme_graduation_requirements (programme_id, institution_id, min_cgpa, min_credit_units)
           VALUES ($1, $2, $3, $4)`,
          [
            o.programmeId,
            req.staff.institutionId,
            o.minCgpa == null || o.minCgpa === "" ? null : Number(o.minCgpa),
            o.minCreditUnits == null || o.minCreditUnits === "" ? null : Number(o.minCreditUnits),
          ]
        );
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      if (err.status === 400) return res.status(400).json({ error: err.message });
      throw err;
    } finally {
      client.release();
    }
    res.json({ ok: true });
  })
);

// ---- Exams and Records office (see DECISIONS.md "Exams and Records
// office") ----
// Confirmed with the user as its own unit/office (head + members),
// unlike VC/Registrar/Accounts, which are plain role flags. One office
// per institution — auto-created the first time a head or member is
// assigned, same "no empty row until it's actually used" reasoning as
// everywhere else in this file that defers creation to first use.

async function ensureExamsRecordsOffice(institutionId) {
  const existing = await pool.query("SELECT * FROM exams_records_offices WHERE institution_id = $1", [institutionId]);
  if (existing.rowCount > 0) return existing.rows[0];
  const created = await pool.query(
    "INSERT INTO exams_records_offices (institution_id) VALUES ($1) RETURNING *",
    [institutionId]
  );
  return created.rows[0];
}

institutionAdminRouter.get(
  "/institution-admin/exams-records/office",
  ah(async (req, res) => {
    const office = await pool.query("SELECT * FROM exams_records_offices WHERE institution_id = $1", [req.staff.institutionId]);
    const members = await pool.query(
      "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND exams_records_office_id = $2 ORDER BY full_name",
      [req.staff.institutionId, office.rows[0]?.id || null]
    );
    res.json({
      office: office.rows[0]
        ? { id: office.rows[0].id, headStaffId: office.rows[0].head_staff_id }
        : null,
      members: members.rows.map((r) => ({ id: r.id, fullName: r.full_name, email: r.email })),
    });
  })
);

// Sets (or clears, with headStaffId: null) the office's head — a
// distinguishing title, not a stronger permission (see routes/
// examsRecords.js's comment: any member can act on the results queue and
// appeals). Also adds the new head as a member if they aren't one yet,
// same "the head is expected to also be a member" convention noted in
// schema.sql.
institutionAdminRouter.patch(
  "/institution-admin/exams-records/head",
  ah(async (req, res) => {
    const { headStaffId } = req.body || {};
    const office = await ensureExamsRecordsOffice(req.staff.institutionId);
    if (headStaffId) {
      const target = await pool.query(
        "SELECT id FROM staff WHERE id = $1 AND institution_id = $2",
        [headStaffId, req.staff.institutionId]
      );
      if (target.rowCount === 0) return res.status(400).json({ error: "That staff doesn't belong to your institution." });
      // Academic-staff exclusivity (see DECISIONS.md "Academic staff
      // exclusivity").
      if (await hasAcademicInvolvement(req.staff.institutionId, headStaffId)) {
        return res.status(400).json({ error: ACADEMIC_INVOLVEMENT_BLOCK_MESSAGE });
      }
    }
    await pool.query("UPDATE exams_records_offices SET head_staff_id = $2 WHERE id = $1", [office.id, headStaffId || null]);
    if (headStaffId) {
      await pool.query("UPDATE staff SET exams_records_office_id = $2 WHERE id = $1 AND exams_records_office_id IS NULL", [headStaffId, office.id]);
    }
    res.json({ office: { id: office.id, headStaffId: headStaffId || null } });
  })
);

// Toggles membership for one staff. member: true joins them to the
// (auto-created if needed) office; member: false clears it — but never
// while they're the current head, same "step down before removing"
// guard used for Institution Coordinator above, just simpler since a
// head with no members left isn't a lockout the way a coordinator-less
// institution would be.
institutionAdminRouter.patch(
  "/institution-admin/staff/:id/exams-records-membership",
  ah(async (req, res) => {
    const { member } = req.body || {};
    if (typeof member !== "boolean") return res.status(400).json({ error: "member (boolean) is required." });

    if (member) {
      // Academic-staff exclusivity (see DECISIONS.md "Academic staff
      // exclusivity").
      if (await hasAcademicInvolvement(req.staff.institutionId, req.params.id)) {
        return res.status(400).json({ error: ACADEMIC_INVOLVEMENT_BLOCK_MESSAGE });
      }
      const office = await ensureExamsRecordsOffice(req.staff.institutionId);
      const result = await pool.query(
        "UPDATE staff SET exams_records_office_id = $2 WHERE id = $1 AND institution_id = $3 RETURNING id, full_name, email",
        [req.params.id, office.id, req.staff.institutionId]
      );
      if (result.rowCount === 0) return res.status(404).json({ error: "Staff not found." });
      return res.json({ staff: { id: result.rows[0].id, fullName: result.rows[0].full_name, email: result.rows[0].email, member: true } });
    }

    const office = await pool.query("SELECT * FROM exams_records_offices WHERE institution_id = $1", [req.staff.institutionId]);
    if (office.rows[0]?.head_staff_id === req.params.id) {
      return res.status(400).json({ error: "Can't remove the current head as a member — assign a new head first, or clear the head." });
    }
    const result = await pool.query(
      "UPDATE staff SET exams_records_office_id = NULL WHERE id = $1 AND institution_id = $2 RETURNING id, full_name, email",
      [req.params.id, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Staff not found." });
    res.json({ staff: { id: result.rows[0].id, fullName: result.rows[0].full_name, email: result.rows[0].email, member: false } });
  })
);

// ---- Head of Accounts (see DECISIONS.md "Head of Accounts") — a
// distinguishing title within the plain is_accounts flag, not a
// separate office/table (see schema.sql's comment on
// institutions.accounts_head_staff_id). Used by lib/staffDm.js to
// tell "Accounts head <-> member" DMs apart from a flat any-to-any list.
institutionAdminRouter.get(
  "/institution-admin/accounts/office",
  ah(async (req, res) => {
    const institution = await pool.query(
      "SELECT accounts_head_staff_id FROM institutions WHERE id = $1",
      [req.staff.institutionId]
    );
    const members = await pool.query(
      "SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND is_accounts ORDER BY full_name",
      [req.staff.institutionId]
    );
    res.json({
      headStaffId: institution.rows[0]?.accounts_head_staff_id || null,
      members: members.rows.map((r) => ({ id: r.id, fullName: r.full_name, email: r.email })),
    });
  })
);

// Sets (or clears, with headStaffId: null) who holds the title. The
// target must already be an Accounts officer (is_accounts) — unlike
// Exams & Records' office, this doesn't auto-grant the flag, so
// assigning a head is always a deliberate second step after checking
// their Accounts box above, never a side effect of picking a name here.
institutionAdminRouter.patch(
  "/institution-admin/accounts/head",
  ah(async (req, res) => {
    const { headStaffId } = req.body || {};
    if (headStaffId) {
      const target = await pool.query(
        "SELECT id, is_accounts FROM staff WHERE id = $1 AND institution_id = $2",
        [headStaffId, req.staff.institutionId]
      );
      if (target.rowCount === 0) return res.status(400).json({ error: "That staff doesn't belong to your institution." });
      if (!target.rows[0].is_accounts) {
        return res.status(400).json({ error: "That staff isn't an Accounts officer yet — check their Accounts box above first." });
      }
    }
    await pool.query("UPDATE institutions SET accounts_head_staff_id = $2 WHERE id = $1", [req.staff.institutionId, headStaffId || null]);
    res.json({ headStaffId: headStaffId || null });
  })
);

// ---- Appeals overview (institution-wide read, see routes/
// examsRecords.js for the office-member-scoped create/resolve routes) ----
// Lets the Institution Coordinator see the appeals log even if they
// aren't themselves an Exams & Records member — same "coordinator can
// see everything" reasoning as the rest of this file.
institutionAdminRouter.get(
  "/institution-admin/exams-records/appeals",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT a.*, c.code AS course_code, c.title AS course_title,
              raiser.full_name AS raised_by_name, resolver.full_name AS resolved_by_name
       FROM result_appeals a
       JOIN courses c ON c.id = a.course_id
       LEFT JOIN staff raiser ON raiser.id = a.raised_by_staff_id
       LEFT JOIN staff resolver ON resolver.id = a.resolved_by_staff_id
       WHERE a.institution_id = $1
       ORDER BY a.created_at DESC`,
      [req.staff.institutionId]
    );
    res.json({ appeals: result.rows });
  })
);

// ---- Student registration-fee exemption (see DECISIONS.md "Semester
// registration: separate from course registration, gated by payment or
// exemption") — scholarship/waiver students skip Accounts confirmation
// on every semester registration from here on. Search-by-matric/name
// first (no institution-wide student *list* route exists yet, and a
// raw-UUID text box would be the wrong shape here, same reasoning as
// examsRecords.js's course picker).
institutionAdminRouter.get(
  "/institution-admin/students",
  ah(async (req, res) => {
    // "Find a student" (2026-09-29): a blank search now lists students
    // (newest first) instead of returning nothing, so the coordinator can
    // browse; optional department/level filters; paged with a total.
    const q = String(req.query.q || "").trim();
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 25, 1), 100);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    const params = [req.staff.institutionId];
    // Admission applicants' test-taker records are not students.
    const conds = ["s.institution_id = $1", "s.status <> 'applicant'"];
    if (q) {
      params.push(`%${q.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
      conds.push(`(s.full_name ILIKE $${params.length} OR s.matric_number ILIKE $${params.length})`);
    }
    if (req.query.departmentId) {
      params.push(req.query.departmentId);
      conds.push(`s.department_id = $${params.length}`);
    }
    const level = Number.parseInt(req.query.level, 10);
    if (Number.isInteger(level)) {
      params.push(level);
      conds.push(`s.current_level = $${params.length}`);
    }
    const where = conds.join(" AND ");
    const [result, count] = await Promise.all([
      pool.query(
        `SELECT s.id, s.matric_number, s.full_name, s.email, s.registration_fee_exempt, s.status,
                s.department_id, d.name AS department_name, s.current_level,
                s.programme_id, p.name AS programme_name
         FROM students s
         LEFT JOIN departments d ON d.id = s.department_id
         LEFT JOIN programmes p ON p.id = s.programme_id
         WHERE ${where}
         ORDER BY ${q ? "s.full_name" : "s.created_at DESC, s.full_name"}
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query(`SELECT count(*)::int AS n FROM students s WHERE ${where}`, params),
    ]);
    res.json({ students: result.rows, total: count.rows[0].n, limit, offset });
  })
);

// Manual department/level/programme edit (see schema.sql's students.
// department_id/current_level/programme_id comments) — HOD-approval sets
// department+level initially; programme has no equivalent source (an
// admission candidate carries no programme, only department — see
// programme_id's schema comment), so it's manual-only from day one, same
// screen. Institution-Coordinator-only, same tier as the exemption/status
// routes above.
institutionAdminRouter.patch(
  "/institution-admin/students/:id/academic-standing",
  ah(async (req, res) => {
    const { departmentId, currentLevel, programmeId, professionalStage } = req.body || {};
    await ensureStandingColumns();
    if (professionalStage !== undefined && professionalStage !== null && professionalStage !== "" && !validStage(professionalStage)) {
      return res.status(400).json({ error: "The professional exam stage must be a whole number from 1 to 8." });
    }
    if (departmentId) {
      const dept = await pool.query("SELECT id FROM departments WHERE id = $1 AND institution_id = $2", [departmentId, req.staff.institutionId]);
      if (dept.rowCount === 0) return res.status(400).json({ error: "Department not found in this institution." });
    }
    if (currentLevel != null && (!Number.isInteger(currentLevel) || currentLevel <= 0)) {
      return res.status(400).json({ error: "currentLevel must be a positive whole number." });
    }
    if (programmeId) {
      // A programme belongs to exactly one department (schema.sql), so
      // it has to match the student's department — the one being set in
      // this same call if provided, otherwise whatever's already on
      // their record — not just "exists somewhere in this institution."
      const existing = await pool.query("SELECT department_id FROM students WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId]);
      if (existing.rowCount === 0) return res.status(404).json({ error: "Student not found." });
      const effectiveDepartmentId = departmentId || existing.rows[0].department_id;
      const prog = await pool.query(
        "SELECT id FROM programmes WHERE id = $1 AND institution_id = $2 AND department_id = $3",
        [programmeId, req.staff.institutionId, effectiveDepartmentId]
      );
      if (prog.rowCount === 0) {
        return res.status(400).json({ error: "Programme not found in this institution, or it belongs to a different department than the one being set." });
      }
    }
    const result = await pool.query(
      `UPDATE students
       SET department_id = COALESCE($2, department_id),
           current_level = COALESCE($3, current_level),
           programme_id = COALESCE($4, programme_id),
           professional_stage = COALESCE($6, professional_stage),
           level_source = CASE WHEN $3::int IS NOT NULL OR $6::int IS NOT NULL THEN 'staff' ELSE level_source END
       WHERE id = $1 AND institution_id = $5
       RETURNING id, matric_number, full_name, department_id, current_level, programme_id, professional_stage`,
      [req.params.id, departmentId || null, currentLevel ?? null, programmeId || null, req.staff.institutionId, professionalStage === undefined || professionalStage === null || professionalStage === "" ? null : Number(professionalStage)]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Student not found." });
    autoRosterSoon({ institutionId: req.staff.institutionId, studentIds: [result.rows[0].id] });
    res.json({ student: result.rows[0] });
  })
);

// Students with no department or level can't have their fees looked up.
// GET tells the admin how many; POST fills what can be worked out from the
// matric number and the current session (see lib/studentStanding.js).
institutionAdminRouter.get(
  "/institution-admin/students/missing-standing",
  ah(async (req, res) => {
    res.json({ count: await countMissingStanding(req.staff.institutionId) });
  })
);
institutionAdminRouter.post(
  "/institution-admin/students/fill-missing",
  ah(async (req, res) => {
    const result = await fillStudentStanding({ institutionId: req.staff.institutionId });
    res.json({ ...result, count: await countMissingStanding(req.staff.institutionId) });
  })
);

institutionAdminRouter.patch(
  "/institution-admin/students/:id/registration-exemption",
  ah(async (req, res) => {
    const { exempt } = req.body || {};
    if (typeof exempt !== "boolean") return res.status(400).json({ error: "exempt (boolean) is required." });
    const result = await pool.query(
      `UPDATE students SET registration_fee_exempt = $1 WHERE id = $2 AND institution_id = $3
       RETURNING id, matric_number, full_name, registration_fee_exempt`,
      [exempt, req.params.id, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Student not found." });

    // Keep the Accounts records in step with the flag. Before this, a
    // granted exemption only took effect when the student pressed
    // "Register for this semester", so an exempted student was missing from
    // the Accounts sheet, and a registration row created BEFORE the
    // exemption stayed pending and still asked for a receipt.
    // Granting: create (or upgrade) the current session/term row as
    // confirmed + exempted. Revoking: put an exempted row for the current
    // term back to pending payment (a row that was really paid is untouched).
    const sess = await pool.query(
      "SELECT id, current_term FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1",
      [req.staff.institutionId]
    );
    const current = sess.rows[0];
    if (current && current.current_term) {
      const st = result.rows[0];
      if (exempt) {
        await pool.query(
          `INSERT INTO semester_registrations
             (institution_id, student_id, matric_number, academic_session_id, term, status, exempted, confirmed_by, confirmed_at)
           VALUES ($1,$2,$3,$4,$5,'confirmed',true,$6,now())
           ON CONFLICT (student_id, academic_session_id, term)
           DO UPDATE SET status = 'confirmed', exempted = true,
                         confirmed_by = EXCLUDED.confirmed_by, confirmed_at = now()
           WHERE semester_registrations.status <> 'confirmed' OR semester_registrations.exempted`,
          [req.staff.institutionId, st.id, st.matric_number, current.id, current.current_term, req.staff.staffId]
        );
      } else {
        await pool.query(
          `UPDATE semester_registrations
           SET status = 'pending_payment', exempted = false, confirmed_by = NULL, confirmed_at = NULL
           WHERE student_id = $1 AND academic_session_id = $2 AND term = $3 AND exempted`,
          [st.id, current.id, current.current_term]
        );
      }
    }
    res.json({ student: result.rows[0] });
  })
);

// Change a student's email everywhere it is stored for them: the student
// record plus every course and exam roster row. Institution-Coordinator
// only (router-wide guard above). Matric number and sign-in are untouched.
institutionAdminRouter.patch(
  "/institution-admin/students/:id/email",
  ah(async (req, res) => {
    const email = String((req.body || {}).email || "").trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return res.status(400).json({ error: "Enter a valid email address." });
    }
    const instId = req.staff.institutionId;
    const before = await pool.query(
      "SELECT id, matric_number, full_name, email FROM students WHERE id = $1 AND institution_id = $2",
      [req.params.id, instId]
    );
    if (before.rowCount === 0) return res.status(404).json({ error: "Student not found." });
    const st = before.rows[0];
    const clash = await pool.query(
      "SELECT 1 FROM students WHERE institution_id = $1 AND lower(email) = lower($2) AND id <> $3 LIMIT 1",
      [instId, email, st.id]
    );
    if (clash.rowCount > 0) {
      return res.status(409).json({ error: "That email already belongs to another student." });
    }
    const client = await pool.connect();
    let rosterRows = 0;
    try {
      await client.query("BEGIN");
      await client.query("UPDATE students SET email = $2 WHERE id = $1", [st.id, email]);
      const cr = await client.query(
        `UPDATE course_roster r SET email = $3 FROM courses c
         WHERE c.id = r.course_id AND c.institution_id = $1 AND r.matric_number = $2`,
        [instId, st.matric_number, email]
      );
      await client.query(
        `UPDATE exam_roster r SET email = $3 FROM exams e
         WHERE e.id = r.exam_id AND e.institution_id = $1 AND r.matric_number = $2`,
        [instId, st.matric_number, email]
      );
      await client.query("COMMIT");
      rosterRows = cr.rowCount;
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await recordActivity({
      institutionId: instId,
      actorStaffId: req.staff.staffId,
      actorRole: "institution_coordinator",
      action: "student.email_change",
      entityType: "student",
      entityId: st.id,
      matricNumber: st.matric_number,
      before: { email: st.email },
      after: { email },
    });
    res.json({ student: { id: st.id, matric_number: st.matric_number, full_name: st.full_name, email }, courseRosterRows: rosterRows });
  })
);

// Manual status override (see DECISIONS.md "Student status guard:
// locking non-active records") — the escape hatch for a mistaken
// graduate/suspend/withdraw: with the guard now actually blocking
// roster-mutating routes for those statuses, there needs to be an
// in-app way back to 'active' rather than a direct database fix.
// Institution-Coordinator-only, same tier as the exemption toggle above.
institutionAdminRouter.patch(
  "/institution-admin/students/:id/status",
  ah(async (req, res) => {
    const { status } = req.body || {};
    const VALID_STATUSES = ["active", "suspended", "withdrawn", "on_probation", "graduated"];
    if (!VALID_STATUSES.includes(status)) {
      return res.status(400).json({ error: `status must be one of: ${VALID_STATUSES.join(", ")}.` });
    }
    const before = await pool.query("SELECT status FROM students WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId]);
    const result = await pool.query(
      `UPDATE students SET status = $1 WHERE id = $2 AND institution_id = $3
       RETURNING id, matric_number, full_name, status`,
      [status, req.params.id, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Student not found." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "institution_coordinator",
      action: "student.status_change",
      entityType: "student",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: before.rows[0] || null,
      after: { status: result.rows[0].status },
    });
    res.json({ student: result.rows[0] });
  })
);

// =====================================================================
// Audit log (Phase 7, see DECISIONS.md "Phase 7: audit log") —
// read-only, Institution Coordinator only for now (confirmed with the
// user). Every mutating route this covers writes through
// lib/auditLog.js's recordActivity() at the moment it acts; this is
// just a filtered, paginated read over that same table. Filters are
// all optional and AND together — a blank query returns everything,
// newest first, which is deliberately how an open-ended "show me
// everything that happened" request works, with matricNumber as the
// one filter an actual appeal investigation would reach for first.
// =====================================================================
institutionAdminRouter.get(
  "/institution-admin/audit-log",
  ah(async (req, res) => {
    const { matricNumber, actorRole, action, entityType, from, to } = req.query;
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);

    const conditions = ["institution_id = $1"];
    const params = [req.staff.institutionId];
    // Partial, case-insensitive matching (2026-09-29): typing "transcript",
    // "payment" or "account" should find transcript.download,
    // official_transcript.confirm_payment, actor role "accounts", etc. —
    // exact matching made the search box useless unless you already knew
    // the precise internal action name. % and _ in the user's text are
    // escaped so they're matched literally, not as SQL wildcards.
    function addFilter(column, value) {
      if (value === undefined || value === null) return;
      const text = String(value).trim();
      if (!text) return;
      params.push(`%${text.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
      conditions.push(`${column}::text ILIKE $${params.length}`);
    }
    addFilter("matric_number", matricNumber);
    addFilter("actor_role", actorRole);
    addFilter("action", action);
    addFilter("entity_type", entityType);
    if (from) {
      params.push(from);
      conditions.push(`created_at >= $${params.length}`);
    }
    if (to) {
      params.push(to);
      conditions.push(`created_at <= $${params.length}`);
    }

    const whereClause = conditions.join(" AND ");
    const [rowsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT * FROM audit_log WHERE ${whereClause} ORDER BY created_at DESC LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query(`SELECT count(*) FROM audit_log WHERE ${whereClause}`, params),
    ]);

    res.json({
      entries: rowsRes.rows.map((r) => ({
        id: r.id,
        actorName: r.actor_name,
        actorRole: r.actor_role,
        action: r.action,
        entityType: r.entity_type,
        entityId: r.entity_id,
        matricNumber: r.matric_number,
        before: r.before_value,
        after: r.after_value,
        reason: r.reason,
        createdAt: r.created_at,
      })),
      total: Number(countRes.rows[0].count),
      limit,
      offset,
    });
  })
);
