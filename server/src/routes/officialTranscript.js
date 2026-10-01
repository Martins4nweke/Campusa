// Official transcript (see varsitor-pending-corrections.md "B.
// Transcript model — split into two distinct things", decided
// 2026-09-28/29, built 2026-09-29) — the institution-to-institution
// copy, distinct from transcript.js's existing "Student transcript"
// (self-download, informal copy). Never downloadable by the student;
// instead Accounts confirms payment, then Registrar/VC or Exams &
// Records reviews and marks it "sent" (no real email is sent — this
// build just records/approves the send, per the explicit decision that
// SMTP integration can be wired up later without changing student-
// facing behavior).
//
// Same conditional-UPDATE status-machine convention as transcript.js's
// own routes (0 rows updated = 404, not a separate existence check).

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requireAccounts, requireTranscriptReviewer } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";
import { markThreadRead, officialTranscriptThreadKey } from "../lib/chatReads.js";

export const officialTranscriptRouter = Router();

// Same bucket every other student-uploaded proof-of-payment file uses
// (see routes/semesterRegistration.js's admissionDocuments comment).
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

const REGIONS = ["national", "africa", "america", "europe", "asia"];

function toRequest(row) {
  return {
    id: row.id,
    matricNumber: row.matric_number,
    destinationOrgName: row.destination_org_name,
    destinationEmail: row.destination_email,
    region: row.region,
    status: row.status,
    paymentReference: row.payment_reference,
    hasReceipt: !!row.receipt_key,
    paymentConfirmedAt: row.payment_confirmed_at,
    reviewedAt: row.reviewed_at,
    rejectReason: row.reject_reason,
    requestedAt: row.requested_at,
  };
}

// requireTranscriptReviewer (Registrar/VC or Exams & Records) now lives
// in lib/auth.js — promoted there once routes/transcript.js's own
// verification-lookup route needed the identical either/or check (see
// that file's comment).

// =====================================================================
// Student — fee lookup, request, receipt upload, history.
// =====================================================================
officialTranscriptRouter.use("/student/official-transcript", requireStudent);

// Institution's 5-tier fee schedule + shared bank details (reused from
// admission_bank_*, per the explicit decision not to duplicate them) —
// the request form reads this once to show "this region costs X, pay
// into this account" before the student submits.
officialTranscriptRouter.get(
  "/student/official-transcript/fees",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT official_transcript_fee_national, official_transcript_fee_africa,
              official_transcript_fee_america, official_transcript_fee_europe, official_transcript_fee_asia,
              admission_fee_currency, admission_bank_name, admission_bank_account_name, admission_bank_account_number
       FROM institutions WHERE id = $1`,
      [req.student.institutionId]
    );
    const row = result.rows[0];
    res.json({
      fees: {
        national: row.official_transcript_fee_national != null ? Number(row.official_transcript_fee_national) : null,
        africa: row.official_transcript_fee_africa != null ? Number(row.official_transcript_fee_africa) : null,
        america: row.official_transcript_fee_america != null ? Number(row.official_transcript_fee_america) : null,
        europe: row.official_transcript_fee_europe != null ? Number(row.official_transcript_fee_europe) : null,
        asia: row.official_transcript_fee_asia != null ? Number(row.official_transcript_fee_asia) : null,
      },
      currency: row.admission_fee_currency || "NGN",
      bankName: row.admission_bank_name,
      bankAccountName: row.admission_bank_account_name,
      bankAccountNumber: row.admission_bank_account_number,
    });
  })
);

// A student can submit multiple requests, to different organizations —
// no "one at a time" gate like transcript_requests has, since each one
// is addressed to a different destination (per the explicit decision).
officialTranscriptRouter.post(
  "/student/official-transcript/request",
  ah(async (req, res) => {
    const { destinationOrgName, destinationEmail, region } = req.body || {};
    if (!destinationOrgName || !String(destinationOrgName).trim()) {
      return res.status(400).json({ error: "Destination organization name is required." });
    }
    if (!destinationEmail || !String(destinationEmail).trim()) {
      return res.status(400).json({ error: "Destination email is required." });
    }
    if (!REGIONS.includes(region)) {
      return res.status(400).json({ error: `region must be one of: ${REGIONS.join(", ")}.` });
    }
    const result = await pool.query(
      `INSERT INTO official_transcript_requests
         (institution_id, student_id, matric_number, destination_org_name, destination_email, region)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        req.student.institutionId,
        req.student.studentId,
        req.student.matricNumber,
        String(destinationOrgName).trim(),
        String(destinationEmail).trim(),
        region,
      ]
    );
    await recordActivity({
      institutionId: req.student.institutionId,
      actorStaffId: null,
      actorName: req.student.fullName,
      actorRole: "student",
      action: "official_transcript.request",
      entityType: "official_transcript_request",
      entityId: result.rows[0].id,
      matricNumber: req.student.matricNumber,
      before: null,
      after: { status: "pending_payment", destinationOrgName: result.rows[0].destination_org_name, region },
    });
    res.status(201).json({ request: toRequest(result.rows[0]) });
  })
);

// Receipt upload — same "proof of payment, optional, only meaningful
// before Accounts confirms" shape as transcript.js's own receipt route.
officialTranscriptRouter.post(
  "/student/official-transcript/:id/receipt",
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "A receipt file is required." });
    const existing = await pool.query(
      `SELECT * FROM official_transcript_requests WHERE id = $1 AND student_id = $2`,
      [req.params.id, req.student.studentId]
    );
    if (existing.rowCount === 0) return res.status(404).json({ error: "Request not found." });
    if (existing.rows[0].status !== "pending_payment") {
      return res.status(400).json({ error: "This request is already past payment — no receipt needed." });
    }
    const ext = (req.file.originalname.split(".").pop() || "pdf").toLowerCase();
    const key = `${req.student.institutionId}/official-transcript-requests/${existing.rows[0].id}-receipt.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    const result = await pool.query(
      `UPDATE official_transcript_requests SET receipt_key = $2 WHERE id = $1 RETURNING *`,
      [existing.rows[0].id, key]
    );
    res.json({ request: toRequest(result.rows[0]) });
  })
);

// History list — every request this student has ever made, newest
// first (per the explicit "history list of past sends" decision).
officialTranscriptRouter.get(
  "/student/official-transcript/history",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT * FROM official_transcript_requests WHERE student_id = $1 ORDER BY requested_at DESC`,
      [req.student.studentId]
    );
    res.json({ requests: result.rows.map(toRequest) });
  })
);

// =====================================================================
// Accounts — confirm payment on a pending request.
// =====================================================================
officialTranscriptRouter.use("/accounts/official-transcript-requests", requireStaff, requireAccounts);

officialTranscriptRouter.get(
  "/accounts/official-transcript-requests",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT otr.*, s.full_name AS student_name
       FROM official_transcript_requests otr JOIN students s ON s.id = otr.student_id
       WHERE otr.institution_id = $1 AND otr.status = 'pending_payment'
       ORDER BY otr.requested_at`,
      [req.staff.institutionId]
    );
    const receiptUrls = await admissionDocuments.signedUrls(result.rows.map((r) => r.receipt_key));
    // Viewing this list IS reading these requests — same "no separate
    // mark-read round trip" convention as every chat thread (see
    // chatReads.js's markThreadRead comment).
    await Promise.all(
      result.rows.map((r) => markThreadRead({ kind: "staff", id: req.staff.staffId }, officialTranscriptThreadKey(r.id)))
    );
    res.json({
      requests: result.rows.map((r) => ({
        ...toRequest(r),
        studentName: r.student_name,
        receiptUrl: r.receipt_key ? receiptUrls[r.receipt_key] || null : null,
      })),
    });
  })
);

officialTranscriptRouter.patch(
  "/accounts/official-transcript-requests/:id/confirm-payment",
  ah(async (req, res) => {
    const { paymentReference } = req.body || {};
    const result = await pool.query(
      `UPDATE official_transcript_requests
       SET status = 'payment_confirmed', payment_reference = $2, payment_confirmed_by = $3, payment_confirmed_at = now()
       WHERE id = $1 AND institution_id = $4 AND status = 'pending_payment'
       RETURNING *`,
      [req.params.id, (paymentReference || "").trim() || null, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No pending-payment official transcript request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "official_transcript.confirm_payment",
      entityType: "official_transcript_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "pending_payment" },
      after: { status: "payment_confirmed", destinationOrgName: result.rows[0].destination_org_name, destinationEmail: result.rows[0].destination_email },
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);

// =====================================================================
// Reviewer (Registrar/VC or Exams & Records) — review + mark sent, or
// reject. Mounted under "/registrar" for URL consistency with the
// Student transcript's own sign-off routes, but requireTranscriptReviewer
// (not requireSignatory alone) is what actually gates it.
// =====================================================================
officialTranscriptRouter.use("/registrar/official-transcript-requests", requireStaff, requireTranscriptReviewer);

officialTranscriptRouter.get(
  "/registrar/official-transcript-requests",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT otr.*, s.full_name AS student_name
       FROM official_transcript_requests otr JOIN students s ON s.id = otr.student_id
       WHERE otr.institution_id = $1 AND otr.status = 'payment_confirmed'
       ORDER BY otr.payment_confirmed_at`,
      [req.staff.institutionId]
    );
    await Promise.all(
      result.rows.map((r) => markThreadRead({ kind: "staff", id: req.staff.staffId }, officialTranscriptThreadKey(r.id)))
    );
    res.json({ requests: result.rows.map((r) => ({ ...toRequest(r), studentName: r.student_name })) });
  })
);

officialTranscriptRouter.patch(
  "/registrar/official-transcript-requests/:id/send",
  ah(async (req, res) => {
    const result = await pool.query(
      `UPDATE official_transcript_requests
       SET status = 'sent', reviewed_by = $2, reviewed_at = now()
       WHERE id = $1 AND institution_id = $3 AND status = 'payment_confirmed'
       RETURNING *`,
      [req.params.id, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No payment-confirmed official transcript request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : req.staff.isRegistrar ? "registrar" : "exams_records",
      action: "official_transcript.send",
      entityType: "official_transcript_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      // destinationOrgName/destinationEmail included here (not just on
      // the .request event) so this specific audit entry — the actual
      // "sent" moment — is self-contained: "who it was issued to" reads
      // straight off this one row rather than requiring a second lookup
      // of the .request event for the same entityId.
      before: { status: "payment_confirmed" },
      after: { status: "sent", destinationOrgName: result.rows[0].destination_org_name, destinationEmail: result.rows[0].destination_email },
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);

officialTranscriptRouter.patch(
  "/registrar/official-transcript-requests/:id/reject",
  ah(async (req, res) => {
    const { reason } = req.body || {};
    const result = await pool.query(
      `UPDATE official_transcript_requests
       SET status = 'rejected', reject_reason = $2
       WHERE id = $1 AND institution_id = $3 AND status = 'payment_confirmed'
       RETURNING *`,
      [req.params.id, (reason || "").trim() || null, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No payment-confirmed official transcript request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : req.staff.isRegistrar ? "registrar" : "exams_records",
      action: "official_transcript.reject",
      entityType: "official_transcript_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "payment_confirmed" },
      after: { status: "rejected", destinationOrgName: result.rows[0].destination_org_name, destinationEmail: result.rows[0].destination_email },
      reason: result.rows[0].reject_reason,
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);
