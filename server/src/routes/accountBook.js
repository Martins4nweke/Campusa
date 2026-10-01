// School fees account book (2026-09-29) — see schema.sql's "School fees
// account book" comment for the decisions. One ledger of every confirmed
// school fee payment, from two sources:
//   * semester_registrations — a returning student's fees for one
//     semester (confirmed, not exempted, not the auto-row created at
//     admission, which would double-count the candidate's fees below);
//   * admission_candidates   — a new-intake candidate's school fees.
//
// "A year" is an academic session. Filters (all optional, AND together):
// sessionId, departmentId, level, programmeId, search (matric, name or
// programme — partial, case-insensitive), missingAmount=true.
//
// Read: Accounts, Institution Coordinator, Registrar/VC (same as the
// Payments tracker). Write (filling in an old payment's amount): Accounts
// only.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireAccounts } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";

export const accountBookRouter = Router();

function requireBookViewer(req, res, next) {
  const s = req.staff;
  if (!s || !(s.isAccounts || s.isInstitutionCoordinator || s.isRegistrar || s.isVc)) {
    return res.status(403).json({ error: "Only Accounts, the Institution Coordinator, or the Registrar/VC can view the account book." });
  }
  next();
}

accountBookRouter.use("/staff/account-book", requireStaff, requireBookViewer);

const LEDGER_SQL = `
  SELECT 'semester' AS kind, sr.id, sr.student_id, s.full_name AS person_name, sr.matric_number,
         sr.academic_session_id, ases.name AS session_name, ases.created_at AS session_created_at, sr.term,
         COALESCE(sr.level_at_payment, s.current_level) AS level,
         COALESCE(sr.department_id_at_payment, s.department_id) AS department_id,
         COALESCE(sr.programme_id_at_payment, s.programme_id) AS programme_id,
         sr.amount_paid AS amount, sr.payment_reference, sr.receipt_key, sr.confirmed_at,
         COALESCE(sr.student_id::text, sr.matric_number) AS payer_key
  FROM semester_registrations sr
  JOIN students s ON s.id = sr.student_id
  JOIN academic_sessions ases ON ases.id = sr.academic_session_id
  WHERE sr.institution_id = $1 AND sr.status = 'confirmed' AND NOT sr.exempted AND NOT sr.from_admission

  UNION ALL
  SELECT 'new_intake', ac.id, ac.student_id, ac.full_name, ac.matric_number,
         ac.academic_session_id, ases.name, ases.created_at, NULL,
         ac.level, ac.department_id, NULL::uuid,
         ac.school_fees_amount, ac.school_fees_reference, NULL, ac.school_fees_confirmed_at,
         COALESCE(ac.student_id::text, 'candidate:' || ac.id::text)
  FROM admission_candidates ac
  JOIN academic_sessions ases ON ases.id = ac.academic_session_id
  WHERE ac.institution_id = $1 AND ac.school_fees_confirmed
`;

// Wraps the ledger with department/programme names and applies filters.
// Returns { sql, params } for a FROM-able subquery aliased "b".
function filteredLedger(institutionId, q) {
  const params = [institutionId];
  const conds = [];
  const add = (sqlFrag, value) => {
    params.push(value);
    conds.push(sqlFrag.replace("?", `$${params.length}`));
  };
  if (q.sessionId) add("l.academic_session_id = ?", q.sessionId);
  if (q.departmentId) add("l.department_id = ?", q.departmentId);
  if (q.level) {
    const lvl = Number.parseInt(q.level, 10);
    if (Number.isInteger(lvl)) add("l.level = ?", lvl);
  }
  if (q.programmeId) add("l.programme_id = ?", q.programmeId);
  if (q.missingAmount === "true") conds.push("l.amount IS NULL");
  const text = String(q.search || "").trim();
  if (text) {
    params.push(`%${text.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
    const p = `$${params.length}`;
    conds.push(`(l.matric_number ILIKE ${p} OR l.person_name ILIKE ${p} OR p.name ILIKE ${p})`);
  }
  const sql = `
    SELECT l.*, d.name AS department_name, p.name AS programme_name
    FROM (${LEDGER_SQL}) l
    LEFT JOIN departments d ON d.id = l.department_id
    LEFT JOIN programmes p ON p.id = l.programme_id
    ${conds.length ? `WHERE ${conds.join(" AND ")}` : ""}`;
  return { sql, params };
}

const TOTALS = `
  count(*)::int AS payments,
  count(DISTINCT payer_key)::int AS students_paid,
  COALESCE(sum(amount), 0)::numeric AS total_amount,
  count(*) FILTER (WHERE amount IS NULL)::int AS missing_amount`;

function totalsOut(r) {
  return {
    payments: r.payments,
    studentsPaid: r.students_paid,
    totalAmount: Number(r.total_amount),
    missingAmount: r.missing_amount,
  };
}

// GET /staff/account-book/overview — all-time totals + one row per
// academic session (newest first), with the current filters applied.
accountBookRouter.get(
  "/staff/account-book/overview",
  ah(async (req, res) => {
    const { sql, params } = filteredLedger(req.staff.institutionId, { ...req.query, sessionId: undefined });
    const [allTime, sessions, inst] = await Promise.all([
      pool.query(`SELECT ${TOTALS} FROM (${sql}) b`, params),
      pool.query(
        `SELECT academic_session_id, session_name, max(session_created_at) AS session_created_at, ${TOTALS}
         FROM (${sql}) b
         GROUP BY academic_session_id, session_name
         ORDER BY max(session_created_at) DESC`,
        params
      ),
      pool.query("SELECT admission_fee_currency FROM institutions WHERE id = $1", [req.staff.institutionId]),
    ]);
    res.json({
      currency: inst.rows[0]?.admission_fee_currency || "NGN",
      allTime: totalsOut(allTime.rows[0]),
      sessions: sessions.rows.map((r) => ({
        sessionId: r.academic_session_id,
        sessionName: r.session_name,
        ...totalsOut(r),
      })),
    });
  })
);

// GET /staff/account-book/breakdown — totals by department and by level
// (for one session if sessionId is given, otherwise since inception).
accountBookRouter.get(
  "/staff/account-book/breakdown",
  ah(async (req, res) => {
    const { sql, params } = filteredLedger(req.staff.institutionId, req.query);
    const [byDept, byLevel] = await Promise.all([
      pool.query(
        `SELECT department_id, COALESCE(department_name, 'No department on record') AS department_name, ${TOTALS}
         FROM (${sql}) b GROUP BY department_id, department_name ORDER BY total_amount DESC, department_name`,
        params
      ),
      pool.query(
        `SELECT level, ${TOTALS} FROM (${sql}) b GROUP BY level ORDER BY level NULLS LAST`,
        params
      ),
    ]);
    res.json({
      byDepartment: byDept.rows.map((r) => ({ departmentId: r.department_id, departmentName: r.department_name, ...totalsOut(r) })),
      byLevel: byLevel.rows.map((r) => ({ level: r.level, ...totalsOut(r) })),
    });
  })
);

// GET /staff/account-book/entries — the individual payments, newest first.
accountBookRouter.get(
  "/staff/account-book/entries",
  ah(async (req, res) => {
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    const { sql, params } = filteredLedger(req.staff.institutionId, req.query);
    const [rows, count] = await Promise.all([
      pool.query(
        `SELECT * FROM (${sql}) b ORDER BY confirmed_at DESC NULLS LAST LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query(`SELECT count(*)::int AS n FROM (${sql}) b`, params),
    ]);
    let receiptUrls = {};
    try {
      receiptUrls = await admissionDocuments.signedUrls(rows.rows.map((r) => r.receipt_key));
    } catch (err) {
      console.error("Account book: could not sign receipt links:", err.message);
    }
    res.json({
      entries: rows.rows.map((r) => ({
        kind: r.kind,
        id: r.id,
        personName: r.person_name,
        matricNumber: r.matric_number,
        sessionName: r.session_name,
        term: r.term,
        level: r.level,
        departmentName: r.department_name,
        programmeName: r.programme_name,
        amount: r.amount != null ? Number(r.amount) : null,
        paymentReference: r.payment_reference,
        hasReceipt: !!r.receipt_key,
        receiptUrl: r.receipt_key ? receiptUrls[r.receipt_key] || null : null,
        confirmedAt: r.confirmed_at,
      })),
      total: count.rows[0].n,
      limit,
      offset,
    });
  })
);

// PATCH /staff/account-book/entries/:kind/:id/amount — Accounts records
// (or corrects) the amount on an already-confirmed payment. Logged.
accountBookRouter.patch(
  "/staff/account-book/entries/:kind/:id/amount",
  requireAccounts,
  ah(async (req, res) => {
    const amount = Number(req.body?.amount);
    if (req.body?.amount === "" || req.body?.amount == null || !Number.isFinite(amount) || amount < 0) {
      return res.status(400).json({ error: "Enter the amount paid (a non-negative number)." });
    }
    let result;
    if (req.params.kind === "semester") {
      result = await pool.query(
        `UPDATE semester_registrations sr SET amount_paid = $3
         FROM (SELECT id, amount_paid AS old_amount FROM semester_registrations WHERE id = $1) old
         WHERE sr.id = $1 AND sr.id = old.id AND sr.institution_id = $2 AND sr.status = 'confirmed' AND NOT sr.exempted
         RETURNING sr.id, sr.matric_number, old.old_amount, sr.amount_paid AS new_amount`,
        [req.params.id, req.staff.institutionId, amount]
      );
    } else if (req.params.kind === "new_intake") {
      result = await pool.query(
        `UPDATE admission_candidates ac SET school_fees_amount = $3
         FROM (SELECT id, school_fees_amount AS old_amount FROM admission_candidates WHERE id = $1) old
         WHERE ac.id = $1 AND ac.id = old.id AND ac.institution_id = $2 AND ac.school_fees_confirmed
         RETURNING ac.id, ac.matric_number, old.old_amount, ac.school_fees_amount AS new_amount`,
        [req.params.id, req.staff.institutionId, amount]
      );
    } else {
      return res.status(400).json({ error: "Unknown payment kind." });
    }
    if (result.rowCount === 0) return res.status(404).json({ error: "No confirmed school fee payment with that id." });
    const row = result.rows[0];
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "school_fees.amount_recorded",
      entityType: req.params.kind === "semester" ? "semester_registration" : "admission_candidate",
      entityId: row.id,
      matricNumber: row.matric_number,
      before: { amount: row.old_amount != null ? Number(row.old_amount) : null },
      after: { amount: Number(row.new_amount) },
    });
    res.json({ amount: Number(row.new_amount) });
  })
);
