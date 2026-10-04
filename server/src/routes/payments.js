// Payments tracker (2026-09-29) — one place to see every payment a student
// or candidate has made or owes, across every fee type, newest activity
// first, with a per-category summary. Before this, each payment type only
// showed up in its own "awaiting confirmation" queue on the Accounts page,
// and disappeared from view the moment it was confirmed — there was no
// way to look back over "all transcript payments" or "all school fees".
//
// Read-only. Pulls straight from the existing request tables (nothing new
// is stored), so it's always in step with what Accounts actually did.
//
// Note on amounts: the platform records each payment's reference and
// receipt, not the amount actually paid (fees live on the institution's
// settings and can change over time), so this view reports counts and
// statuses, not money totals.
//
// Visible to Accounts, the Institution Coordinator, and Registrar/VC.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments } from "../lib/storage.js";
import { applicationFeeSql } from "../lib/applicationFee.js";

export const paymentsRouter = Router();

function requirePaymentsViewer(req, res, next) {
  const s = req.staff;
  if (!s || !(s.isAccounts || s.isInstitutionCoordinator || s.isRegistrar || s.isVc)) {
    return res.status(403).json({ error: "Only Accounts, the Institution Coordinator, or the Registrar/VC can view payments." });
  }
  next();
}

paymentsRouter.use("/staff/payments", requireStaff, requirePaymentsViewer);

// Payment types, grouped the way the summary is shown.
export const PAYMENT_TYPES = {
  school_fees: { label: "School fees (semester registration)", group: "School fees" },
  new_intake_school_fees: { label: "School fees (new intake)", group: "School fees" },
  admission_acceptance: { label: "Admission acceptance fee", group: "Admission" },
  application_fee: { label: "Admission application fee", group: "Admission" },
  student_transcript: { label: "Student transcript", group: "Transcripts & verification" },
  official_transcript: { label: "Official transcript", group: "Transcripts & verification" },
  academic_verification: { label: "Verification of academic records", group: "Transcripts & verification" },
};

// One normalised row per payment, whatever table it came from.
// status is one of:
//   awaiting_receipt   — owed, nothing submitted yet
//   awaiting_accounts  — reference/receipt submitted, Accounts hasn't confirmed
//   confirmed          — Accounts confirmed it
//   exempted           — waived (semester registration only)
//   rejected           — request rejected before payment was confirmed
const PAYMENTS_SQL = `
  SELECT 'school_fees' AS type, sr.id, s.full_name AS person_name, sr.matric_number,
         (ases.name || ' — ' || sr.term) AS detail,
         sr.payment_reference, sr.receipt_key,
         CASE WHEN sr.exempted THEN 'exempted'
              WHEN sr.status = 'confirmed' THEN 'confirmed'
              WHEN sr.payment_reference IS NOT NULL OR sr.receipt_key IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END AS status,
         sr.requested_at AS submitted_at, sr.confirmed_at, cs.full_name AS confirmed_by_name
  FROM semester_registrations sr
  JOIN students s ON s.id = sr.student_id
  JOIN academic_sessions ases ON ases.id = sr.academic_session_id
  LEFT JOIN staff cs ON cs.id = sr.confirmed_by
  WHERE sr.institution_id = $1

  UNION ALL
  SELECT 'student_transcript', tr.id, s.full_name, tr.matric_number,
         NULL,
         tr.payment_reference, tr.receipt_key,
         CASE WHEN tr.payment_confirmed_at IS NOT NULL THEN 'confirmed'
              WHEN tr.status = 'rejected' THEN 'rejected'
              WHEN tr.payment_reference IS NOT NULL OR tr.receipt_key IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END,
         tr.requested_at, tr.payment_confirmed_at, cs.full_name
  FROM transcript_requests tr
  JOIN students s ON s.id = tr.student_id
  LEFT JOIN staff cs ON cs.id = tr.payment_confirmed_by
  WHERE tr.institution_id = $1

  UNION ALL
  SELECT 'official_transcript', ot.id, s.full_name, ot.matric_number,
         ('To ' || ot.destination_org_name || ' (' || ot.region || ')'),
         ot.payment_reference, ot.receipt_key,
         CASE WHEN ot.payment_confirmed_at IS NOT NULL THEN 'confirmed'
              WHEN ot.status = 'rejected' THEN 'rejected'
              WHEN ot.payment_reference IS NOT NULL OR ot.receipt_key IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END,
         ot.requested_at, ot.payment_confirmed_at, cs.full_name
  FROM official_transcript_requests ot
  JOIN students s ON s.id = ot.student_id
  LEFT JOIN staff cs ON cs.id = ot.payment_confirmed_by
  WHERE ot.institution_id = $1

  UNION ALL
  SELECT 'academic_verification', av.id, s.full_name, av.matric_number,
         ('For ' || av.destination_org_name),
         av.payment_reference, av.receipt_key,
         CASE WHEN av.payment_confirmed_at IS NOT NULL THEN 'confirmed'
              WHEN av.status = 'rejected' THEN 'rejected'
              WHEN av.payment_reference IS NOT NULL OR av.receipt_key IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END,
         av.requested_at, av.payment_confirmed_at, cs.full_name
  FROM academic_verification_requests av
  JOIN students s ON s.id = av.student_id
  LEFT JOIN staff cs ON cs.id = av.payment_confirmed_by
  WHERE av.institution_id = $1

  UNION ALL
  -- Admission application fee (applicant portal, 2026-09-29): once the
  -- application is submitted.
  SELECT 'application_fee', ap.id, concat_ws(' ', ap.first_name, ap.middle_name, ap.surname), ap.application_number,
         NULL,
         ap.payment_reference, ap.receipt_key,
         CASE WHEN ap.payment_confirmed THEN 'confirmed'
              WHEN ap.payment_reference IS NOT NULL OR ap.receipt_key IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END,
         ap.submitted_at, ap.payment_confirmed_at, cs.full_name
  FROM applications ap
  JOIN institutions i ON i.id = ap.institution_id
  LEFT JOIN programmes app_p ON app_p.id = ap.programme_id
  LEFT JOIN staff cs ON cs.id = ap.payment_confirmed_by
  WHERE ap.institution_id = $1 AND ap.status = 'submitted'
    AND ${applicationFeeSql("ap", "i", "app_p")} > 0

  UNION ALL
  -- Admission acceptance fee: only once the candidate has accepted the
  -- offer (before that, nothing is owed yet).
  SELECT 'admission_acceptance', ac.id, ac.full_name, ac.matric_number,
         NULL,
         ac.payment_reference, NULL,
         CASE WHEN ac.payment_confirmed THEN 'confirmed'
              WHEN ac.status = 'withdrawn' THEN 'rejected'
              WHEN ac.payment_reference IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END,
         ac.accepted_at, ac.payment_confirmed_at, cs.full_name
  FROM admission_candidates ac
  LEFT JOIN staff cs ON cs.id = ac.payment_confirmed_by
  WHERE ac.institution_id = $1 AND ac.accepted_at IS NOT NULL

  UNION ALL
  -- New-intake school fees: only once the acceptance fee has been
  -- confirmed (that's when school fees become due).
  SELECT 'new_intake_school_fees', ac.id, ac.full_name, ac.matric_number,
         NULL,
         ac.school_fees_reference, NULL,
         CASE WHEN ac.school_fees_confirmed THEN 'confirmed'
              WHEN ac.status = 'withdrawn' THEN 'rejected'
              WHEN ac.school_fees_reference IS NOT NULL THEN 'awaiting_accounts'
              ELSE 'awaiting_receipt' END,
         ac.payment_confirmed_at, ac.school_fees_confirmed_at, cs.full_name
  FROM admission_candidates ac
  LEFT JOIN staff cs ON cs.id = ac.school_fees_confirmed_by
  WHERE ac.institution_id = $1 AND ac.payment_confirmed
`;

const STATUSES = ["awaiting_receipt", "awaiting_accounts", "confirmed", "exempted", "rejected"];

// GET /staff/payments/summary — counts per payment type × status, plus
// when each type last had any activity.
paymentsRouter.get(
  "/staff/payments/summary",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT type, status, count(*)::int AS count,
              max(GREATEST(submitted_at, confirmed_at)) AS last_activity_at
       FROM (${PAYMENTS_SQL}) p
       GROUP BY type, status`,
      [req.staff.institutionId]
    );
    const byType = {};
    for (const key of Object.keys(PAYMENT_TYPES)) {
      byType[key] = {
        type: key,
        label: PAYMENT_TYPES[key].label,
        group: PAYMENT_TYPES[key].group,
        total: 0,
        counts: Object.fromEntries(STATUSES.map((s) => [s, 0])),
        lastActivityAt: null,
      };
    }
    for (const r of result.rows) {
      const t = byType[r.type];
      if (!t) continue;
      t.counts[r.status] = r.count;
      t.total += r.count;
      if (r.last_activity_at && (!t.lastActivityAt || r.last_activity_at > t.lastActivityAt)) {
        t.lastActivityAt = r.last_activity_at;
      }
    }
    // Most recently active payment types first — "in order of recency".
    const types = Object.values(byType).sort(
      (a, b) => (b.lastActivityAt ? new Date(b.lastActivityAt) : 0) - (a.lastActivityAt ? new Date(a.lastActivityAt) : 0)
    );
    res.json({ types });
  })
);

// GET /staff/payments — the full list, newest activity first. Filters
// (all optional): type, group ("school_fees" | "transcripts" |
// "admission"), status, search (name, matric, or payment reference —
// partial, case-insensitive).
paymentsRouter.get(
  "/staff/payments",
  ah(async (req, res) => {
    const { type, group, status, search } = req.query;
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);

    const params = [req.staff.institutionId];
    const conditions = [];
    if (type && PAYMENT_TYPES[type]) {
      params.push(type);
      conditions.push(`type = $${params.length}`);
    }
    const GROUPS = {
      school_fees: ["school_fees", "new_intake_school_fees"],
      transcripts: ["student_transcript", "official_transcript", "academic_verification"],
      admission: ["admission_acceptance", "application_fee"],
    };
    if (group && GROUPS[group]) {
      params.push(GROUPS[group]);
      conditions.push(`type = ANY($${params.length})`);
    }
    if (status && STATUSES.includes(status)) {
      params.push(status);
      conditions.push(`status = $${params.length}`);
    }
    const text = String(search || "").trim();
    if (text) {
      params.push(`%${text.replace(/[\\%_]/g, (c) => "\\" + c)}%`);
      const p = `$${params.length}`;
      conditions.push(`(person_name ILIKE ${p} OR matric_number ILIKE ${p} OR payment_reference ILIKE ${p})`);
    }
    const where = conditions.length ? `WHERE ${conditions.join(" AND ")}` : "";

    const [rowsRes, countRes] = await Promise.all([
      pool.query(
        `SELECT *, GREATEST(submitted_at, confirmed_at) AS activity_at
         FROM (${PAYMENTS_SQL}) p ${where}
         ORDER BY activity_at DESC NULLS LAST
         LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
        [...params, limit, offset]
      ),
      pool.query(`SELECT count(*)::int AS n FROM (${PAYMENTS_SQL}) p ${where}`, params),
    ]);

    // A storage hiccup (or storage not configured) shouldn't hide the whole
    // payments list — rows still show, just without a "view receipt" link.
    let receiptUrls = {};
    try {
      receiptUrls = await admissionDocuments.signedUrls(rowsRes.rows.map((r) => r.receipt_key));
    } catch (err) {
      console.error("Payments: could not sign receipt links:", err.message);
    }
    res.json({
      payments: rowsRes.rows.map((r) => ({
        id: r.id,
        type: r.type,
        typeLabel: PAYMENT_TYPES[r.type]?.label || r.type,
        personName: r.person_name,
        matricNumber: r.matric_number,
        detail: r.detail,
        paymentReference: r.payment_reference,
        hasReceipt: !!r.receipt_key,
        receiptUrl: r.receipt_key ? receiptUrls[r.receipt_key] || null : null,
        status: r.status,
        submittedAt: r.submitted_at,
        confirmedAt: r.confirmed_at,
        confirmedByName: r.confirmed_by_name,
        activityAt: r.activity_at,
      })),
      total: countRes.rows[0].n,
      limit,
      offset,
    });
  })
);
