// Verification of Academic Records (2026-09-29) — distinct from both
// Student transcript and Official transcript: an external body (an
// employer, another institution, an agency) asks the University to
// confirm a named student's records are authentic. The student is the
// one who kicks it off here (they were asked by the external body to
// arrange it), pays a single university-wide fee (no region tiers —
// this isn't a shipping/courier cost like Official transcript's, it's
// a flat verification-processing fee), uploads a receipt, Accounts
// confirms payment, and then the Registrar/VC sends the verification
// details to the requesting body. Same conditional-UPDATE status-
// machine convention as transcript.js/officialTranscript.js (0 rows
// updated = 404, not a separate existence check).
//
// Reviewer is Registrar/VC only (requireSignatory) — unlike Official
// transcript, the user's explicit instruction for this feature named
// only "the registrar", not Exams & Records, so this deliberately
// does not reuse officialTranscript.js's combined-reviewer gate.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requireAccounts, requireSignatory } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";
import { markThreadRead, academicVerificationThreadKey } from "../lib/chatReads.js";

export const academicVerificationRouter = Router();

// Same bucket every other student-uploaded proof-of-payment file uses
// (see routes/semesterRegistration.js's admissionDocuments comment).
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

function toRequest(row) {
  return {
    id: row.id,
    matricNumber: row.matric_number,
    destinationOrgName: row.destination_org_name,
    destinationEmail: row.destination_email,
    requestDetail: row.request_detail,
    status: row.status,
    paymentReference: row.payment_reference,
    hasReceipt: !!row.receipt_key,
    paymentConfirmedAt: row.payment_confirmed_at,
    sentAt: row.sent_at,
    rejectReason: row.reject_reason,
    requestedAt: row.requested_at,
  };
}

// =====================================================================
// Student — fee lookup, request, receipt upload, history.
// =====================================================================
academicVerificationRouter.use("/student/academic-verification", requireStudent);

// One flat, university-wide fee (per the explicit "university-wide
// setting" decision) — no region tiers, unlike Official transcript.
academicVerificationRouter.get(
  "/student/academic-verification/fees",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT academic_verification_fee_amount, admission_fee_currency,
              admission_bank_name, admission_bank_account_name, admission_bank_account_number
       FROM institutions WHERE id = $1`,
      [req.student.institutionId]
    );
    const row = result.rows[0];
    res.json({
      feeAmount: row.academic_verification_fee_amount != null ? Number(row.academic_verification_fee_amount) : null,
      currency: row.admission_fee_currency || "NGN",
      bankName: row.admission_bank_name,
      bankAccountName: row.admission_bank_account_name,
      bankAccountNumber: row.admission_bank_account_number,
    });
  })
);

// A student can submit multiple requests, to different bodies — same
// "no one-at-a-time gate" reasoning as Official transcript, since each
// one is addressed to a different requesting organization.
academicVerificationRouter.post(
  "/student/academic-verification/request",
  ah(async (req, res) => {
    const { destinationOrgName, destinationEmail, requestDetail } = req.body || {};
    if (!destinationOrgName || !String(destinationOrgName).trim()) {
      return res.status(400).json({ error: "The requesting organization's name is required." });
    }
    if (!destinationEmail || !String(destinationEmail).trim()) {
      return res.status(400).json({ error: "The requesting organization's email is required." });
    }
    const result = await pool.query(
      `INSERT INTO academic_verification_requests
         (institution_id, student_id, matric_number, destination_org_name, destination_email, request_detail)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [
        req.student.institutionId,
        req.student.studentId,
        req.student.matricNumber,
        String(destinationOrgName).trim(),
        String(destinationEmail).trim(),
        (requestDetail || "").trim() || null,
      ]
    );
    await recordActivity({
      institutionId: req.student.institutionId,
      actorStaffId: null,
      actorName: req.student.fullName,
      actorRole: "student",
      action: "academic_verification.request",
      entityType: "academic_verification_request",
      entityId: result.rows[0].id,
      matricNumber: req.student.matricNumber,
      before: null,
      after: { status: "pending_payment", destinationOrgName: result.rows[0].destination_org_name },
    });
    res.status(201).json({ request: toRequest(result.rows[0]) });
  })
);

// Receipt upload — same "proof of payment, only meaningful before
// Accounts confirms" shape as the other two transcript-family routes.
academicVerificationRouter.post(
  "/student/academic-verification/:id/receipt",
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "A receipt file is required." });
    const existing = await pool.query(
      `SELECT * FROM academic_verification_requests WHERE id = $1 AND student_id = $2`,
      [req.params.id, req.student.studentId]
    );
    if (existing.rowCount === 0) return res.status(404).json({ error: "Request not found." });
    if (existing.rows[0].status !== "pending_payment") {
      return res.status(400).json({ error: "This request is already past payment — no receipt needed." });
    }
    const ext = (req.file.originalname.split(".").pop() || "pdf").toLowerCase();
    const key = `${req.student.institutionId}/academic-verification-requests/${existing.rows[0].id}-receipt.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    const result = await pool.query(
      `UPDATE academic_verification_requests SET receipt_key = $2 WHERE id = $1 RETURNING *`,
      [existing.rows[0].id, key]
    );
    res.json({ request: toRequest(result.rows[0]) });
  })
);

// History list — every request this student has ever made, newest first.
academicVerificationRouter.get(
  "/student/academic-verification/history",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT * FROM academic_verification_requests WHERE student_id = $1 ORDER BY requested_at DESC`,
      [req.student.studentId]
    );
    res.json({ requests: result.rows.map(toRequest) });
  })
);

// =====================================================================
// Accounts — confirm payment on a pending request.
// =====================================================================
academicVerificationRouter.use("/accounts/academic-verification-requests", requireStaff, requireAccounts);

academicVerificationRouter.get(
  "/accounts/academic-verification-requests",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT avr.*, s.full_name AS student_name
       FROM academic_verification_requests avr JOIN students s ON s.id = avr.student_id
       WHERE avr.institution_id = $1 AND avr.status = 'pending_payment'
       ORDER BY avr.requested_at`,
      [req.staff.institutionId]
    );
    const receiptUrls = await admissionDocuments.signedUrls(result.rows.map((r) => r.receipt_key));
    await Promise.all(
      result.rows.map((r) => markThreadRead({ kind: "staff", id: req.staff.staffId }, academicVerificationThreadKey(r.id)))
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

academicVerificationRouter.patch(
  "/accounts/academic-verification-requests/:id/confirm-payment",
  ah(async (req, res) => {
    const { paymentReference } = req.body || {};
    const result = await pool.query(
      `UPDATE academic_verification_requests
       SET status = 'payment_confirmed', payment_reference = $2, payment_confirmed_by = $3, payment_confirmed_at = now()
       WHERE id = $1 AND institution_id = $4 AND status = 'pending_payment'
       RETURNING *`,
      [req.params.id, (paymentReference || "").trim() || null, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No pending-payment verification request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "academic_verification.confirm_payment",
      entityType: "academic_verification_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "pending_payment" },
      after: { status: "payment_confirmed", destinationOrgName: result.rows[0].destination_org_name, destinationEmail: result.rows[0].destination_email },
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);

// =====================================================================
// Registrar / VC — send the verification details to the requesting
// body (records/approves the send — no real SMTP integration yet, same
// "recorded, not actually emailed" reasoning as Official transcript's
// own "sent" status), or reject.
// =====================================================================
academicVerificationRouter.use("/registrar/academic-verification-requests", requireStaff, requireSignatory);

academicVerificationRouter.get(
  "/registrar/academic-verification-requests",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT avr.*, s.full_name AS student_name
       FROM academic_verification_requests avr JOIN students s ON s.id = avr.student_id
       WHERE avr.institution_id = $1 AND avr.status = 'payment_confirmed'
       ORDER BY avr.payment_confirmed_at`,
      [req.staff.institutionId]
    );
    await Promise.all(
      result.rows.map((r) => markThreadRead({ kind: "staff", id: req.staff.staffId }, academicVerificationThreadKey(r.id)))
    );
    res.json({ requests: result.rows.map((r) => ({ ...toRequest(r), studentName: r.student_name })) });
  })
);

academicVerificationRouter.patch(
  "/registrar/academic-verification-requests/:id/send",
  ah(async (req, res) => {
    const result = await pool.query(
      `UPDATE academic_verification_requests
       SET status = 'sent', sent_by = $2, sent_at = now()
       WHERE id = $1 AND institution_id = $3 AND status = 'payment_confirmed'
       RETURNING *`,
      [req.params.id, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No payment-confirmed verification request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : "registrar",
      action: "academic_verification.send",
      entityType: "academic_verification_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      // destinationOrgName/destinationEmail included on this event
      // itself (2026-09-29, per Uchay's "record verified and for whom"
      // question) so the actual verification-sent moment is a
      // self-contained audit record, not just the earlier .request event.
      before: { status: "payment_confirmed" },
      after: { status: "sent", destinationOrgName: result.rows[0].destination_org_name, destinationEmail: result.rows[0].destination_email },
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);

academicVerificationRouter.patch(
  "/registrar/academic-verification-requests/:id/reject",
  ah(async (req, res) => {
    const { reason } = req.body || {};
    const result = await pool.query(
      `UPDATE academic_verification_requests
       SET status = 'rejected', reject_reason = $2
       WHERE id = $1 AND institution_id = $3 AND status = 'payment_confirmed'
       RETURNING *`,
      [req.params.id, (reason || "").trim() || null, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No payment-confirmed verification request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : "registrar",
      action: "academic_verification.reject",
      entityType: "academic_verification_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "payment_confirmed" },
      after: { status: "rejected", destinationOrgName: result.rows[0].destination_org_name, destinationEmail: result.rows[0].destination_email },
      reason: result.rows[0].reject_reason,
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);
