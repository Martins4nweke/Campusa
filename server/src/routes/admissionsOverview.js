// Admissions & fees overview (2026-10-05): one read-only page of numbers and
// lists for the Registrar/VC, Accounts, the Institution Coordinator and the
// Admissions HOD/staff - who applied, who is waiting for the test, who was
// admitted, who accepted, who has paid, and how much the university has
// generated from fees. Only CONFIRMED payments count towards money.
//
//   GET /api/staff/admissions-overview?sessionId=<application session>
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadAdmissionsDepartment } from "../lib/admissionsAccess.js";

export const admissionsOverviewRouter = Router();

async function requireViewer(req, res, next) {
  try {
    const s = req.staff;
    if (s && (s.isAccounts || s.isInstitutionCoordinator || s.isRegistrar || s.isVc)) return next();
    const dept = s && (await loadAdmissionsDepartment(s.institutionId));
    if (dept) {
      const me = (await pool.query("SELECT department_id FROM staff WHERE id = $1", [s.staffId])).rows[0];
      if (me && me.department_id === dept.id) return next();
    }
    return res.status(403).json({ error: "Only the Registrar/VC, Accounts, the Institution Coordinator or the Admissions Office can view this." });
  } catch (err) {
    next(err);
  }
}
admissionsOverviewRouter.use("/staff/admissions-overview", requireStaff, requireViewer);

const LIST_LIMIT = 200;

admissionsOverviewRouter.get(
  "/staff/admissions-overview",
  ah(async (req, res) => {
    const inst = req.staff.institutionId;
    const sessions = (await pool.query("SELECT id, name, is_current FROM academic_sessions WHERE institution_id = $1 ORDER BY name DESC", [inst])).rows;
    let sessionId = req.query.sessionId && sessions.find((x) => x.id === req.query.sessionId)?.id;
    if (!sessionId) {
      const cfg = (await pool.query("SELECT application_session_id FROM institutions WHERE id = $1", [inst])).rows[0];
      sessionId = cfg?.application_session_id || sessions.find((x) => x.is_current)?.id || sessions[0]?.id;
    }
    if (!sessionId) return res.json({ sessions: [], sessionId: null });

    // Applications by stage (this application session).
    const stages = (
      await pool.query(
        `SELECT
           count(*) FILTER (WHERE status = 'draft')::int AS draft,
           count(*) FILTER (WHERE status = 'submitted')::int AS submitted,
           count(*) FILTER (WHERE status = 'submitted' AND NOT payment_confirmed)::int AS fee_pending,
           count(*) FILTER (WHERE status = 'submitted' AND payment_confirmed AND entrance_exam_score IS NULL)::int AS awaiting_test,
           count(*) FILTER (WHERE status = 'submitted' AND payment_confirmed AND entrance_exam_score IS NOT NULL AND registrar_decision IS NULL)::int AS awaiting_decision,
           count(*) FILTER (WHERE registrar_decision = 'offered')::int AS offered,
           count(*) FILTER (WHERE registrar_decision = 'not_offered')::int AS not_offered,
           COALESCE(sum(application_fee_amount) FILTER (WHERE status = 'submitted' AND payment_confirmed), 0)::numeric AS application_fees
         FROM applications WHERE institution_id = $1 AND academic_session_id = $2`,
        [inst, sessionId]
      )
    ).rows[0];

    // Admission list stages (all sessions) + acceptance fees.
    const feeCfg = (await pool.query("SELECT admission_fee_amount, admission_fee_currency FROM institutions WHERE id = $1", [inst])).rows[0];
    const acceptanceFee = Number(feeCfg?.admission_fee_amount || 0);
    const cand = (
      await pool.query(
        `SELECT
           count(*)::int AS on_list,
           count(*) FILTER (WHERE status = 'offer_sent')::int AS offered_only,
           count(*) FILTER (WHERE status IN ('accepted','forwarded_to_hod','admitted'))::int AS accepted,
           count(*) FILTER (WHERE payment_confirmed)::int AS acceptance_paid,
           count(*) FILTER (WHERE school_fees_confirmed)::int AS school_fees_paid,
           count(*) FILTER (WHERE status = 'forwarded_to_hod')::int AS with_hod,
           count(*) FILTER (WHERE status = 'admitted')::int AS admitted,
           COALESCE(sum(school_fees_amount) FILTER (WHERE school_fees_confirmed), 0)::numeric AS new_intake_school_fees
         FROM admission_candidates WHERE institution_id = $1`,
        [inst]
      )
    ).rows[0];

    // Whole-university money (all sessions): application + acceptance + school fees.
    const money = (
      await pool.query(
        `SELECT
           (SELECT COALESCE(sum(application_fee_amount), 0) FROM applications WHERE institution_id = $1 AND status = 'submitted' AND payment_confirmed) AS application,
           (SELECT count(*) FROM admission_candidates WHERE institution_id = $1 AND payment_confirmed) AS acceptance_count,
           (SELECT COALESCE(sum(school_fees_amount), 0) FROM admission_candidates WHERE institution_id = $1 AND school_fees_confirmed) AS new_intake,
           (SELECT COALESCE(sum(amount_paid), 0) FROM semester_registrations WHERE institution_id = $1 AND status = 'confirmed' AND NOT exempted AND NOT from_admission) AS semester`,
        [inst]
      )
    ).rows[0];
    const m = {
      application: Number(money.application),
      acceptance: Number(money.acceptance_count) * acceptanceFee,
      newIntakeSchoolFees: Number(money.new_intake),
      semesterSchoolFees: Number(money.semester),
    };
    m.total = m.application + m.acceptance + m.newIntakeSchoolFees + m.semesterSchoolFees;

    const byProgramme = (
      await pool.query(
        `SELECT p.name AS programme, d.short_code AS dept,
                count(a.id)::int AS applications,
                count(a.id) FILTER (WHERE a.status = 'submitted' AND a.payment_confirmed AND a.entrance_exam_score IS NULL)::int AS awaiting_test,
                count(a.id) FILTER (WHERE a.registrar_decision = 'offered')::int AS offered
         FROM programmes p
         JOIN departments d ON d.id = p.department_id
         LEFT JOIN applications a ON a.programme_id = p.id AND a.academic_session_id = $2
         WHERE p.institution_id = $1 AND p.accepting_applications
         GROUP BY p.id, p.name, d.short_code ORDER BY d.short_code, p.name`,
        [inst, sessionId]
      )
    ).rows;

    const candList = async (where) =>
      (
        await pool.query(
          `SELECT c.full_name AS name, c.email, COALESCE(p.name, d.name) AS programme, c.status, c.matric_number AS matric,
                  c.payment_confirmed AS acceptance_paid, c.school_fees_confirmed AS school_fees_paid, c.list_position AS sn, s.name AS session
           FROM admission_candidates c
           JOIN departments d ON d.id = c.department_id
           JOIN academic_sessions s ON s.id = c.academic_session_id
           LEFT JOIN programmes p ON p.id = c.programme_id
           WHERE c.institution_id = $1 AND ${where}
           ORDER BY s.name DESC, c.list_position NULLS LAST, c.full_name LIMIT ${LIST_LIMIT}`,
          [inst]
        )
      ).rows;

    const awaitingTest = (
      await pool.query(
        `SELECT concat_ws(' ', a.first_name, a.surname) AS name, a.application_number AS number, p.name AS programme, a.submitted_at
         FROM applications a JOIN programmes p ON p.id = a.programme_id
         WHERE a.institution_id = $1 AND a.academic_session_id = $2 AND a.status = 'submitted' AND a.payment_confirmed AND a.entrance_exam_score IS NULL
         ORDER BY a.submitted_at LIMIT ${LIST_LIMIT}`,
        [inst, sessionId]
      )
    ).rows;

    res.json({
      sessions: sessions.map((x) => ({ id: x.id, name: x.name, isCurrent: x.is_current })),
      sessionId,
      currency: feeCfg?.admission_fee_currency || "NGN",
      acceptanceFee,
      stages,
      candidates: cand,
      money: m,
      byProgramme,
      lists: {
        awaitingTest,
        admitted: await candList("c.status = 'admitted'"),
        accepted: await candList("c.status IN ('accepted','forwarded_to_hod','admitted')"),
        feesPaid: await candList("c.school_fees_confirmed"),
      },
      listLimit: LIST_LIMIT,
    });
  })
);
