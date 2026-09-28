// Official transcript (see DECISIONS.md "Transcript: eligibility-gated
// request + sign-off"). Confirmed with the user: a student can only
// request one once they're "eligible" (see lib/grading.js's
// transcriptEligibility — every course ever registered is
// final_approved and passed), then it goes through the same
// Accounts-confirms-payment -> Registrar/VC-signs shape already used
// for admission (admission_candidates.payment_confirmed). The PDF is
// generated fresh at download time, never stored — always built from
// the student's current grades/CGPA, same "computed live" reasoning as
// courseGradesSummary/CGPA itself.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requireAccounts, requireSignatory } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { transcriptEligibility, computeSemesterGpas, getClassifications, cgpaToClassification } from "../lib/grading.js";
import { generateTranscriptPdf } from "../lib/transcript.js";
import { institutionAssets } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";

export const transcriptRouter = Router();

function toRequest(row) {
  return {
    id: row.id,
    matricNumber: row.matric_number,
    status: row.status,
    paymentReference: row.payment_reference,
    paymentConfirmedAt: row.payment_confirmed_at,
    signedAt: row.signed_at,
    rejectReason: row.reject_reason,
    requestedAt: row.requested_at,
  };
}

// =====================================================================
// Student — check eligibility, request, check status, download once signed.
// =====================================================================
transcriptRouter.use("/student/transcript", requireStudent);

transcriptRouter.get(
  "/student/transcript/eligibility",
  ah(async (req, res) => {
    const result = await transcriptEligibility(req.student.institutionId, req.student.matricNumber);
    res.json(result);
  })
);

transcriptRouter.get(
  "/student/transcript/status",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT * FROM transcript_requests WHERE student_id = $1 ORDER BY requested_at DESC LIMIT 1`,
      [req.student.studentId]
    );
    res.json({ request: result.rows[0] ? toRequest(result.rows[0]) : null });
  })
);

// One live (non-rejected) request at a time — a rejected one can be
// re-requested (e.g. after fixing whatever the Registrar/VC rejected
// for), but a pending/confirmed/signed one blocks a duplicate.
transcriptRouter.post(
  "/student/transcript/request",
  ah(async (req, res) => {
    const eligibility = await transcriptEligibility(req.student.institutionId, req.student.matricNumber);
    if (!eligibility.eligible) {
      return res.status(400).json({ error: eligibility.reason || "Not eligible for a transcript yet." });
    }
    const existing = await pool.query(
      `SELECT * FROM transcript_requests WHERE student_id = $1 AND status != 'rejected' ORDER BY requested_at DESC LIMIT 1`,
      [req.student.studentId]
    );
    if (existing.rowCount > 0) {
      return res.json({ request: toRequest(existing.rows[0]) });
    }
    const result = await pool.query(
      `INSERT INTO transcript_requests (institution_id, student_id, matric_number)
       VALUES ($1,$2,$3) RETURNING *`,
      [req.student.institutionId, req.student.studentId, req.student.matricNumber]
    );
    await recordActivity({
      institutionId: req.student.institutionId,
      actorStaffId: null,
      actorName: req.student.fullName,
      actorRole: "student",
      action: "transcript.request",
      entityType: "transcript_request",
      entityId: result.rows[0].id,
      matricNumber: req.student.matricNumber,
      before: null,
      after: { status: "pending_payment" },
    });
    res.status(201).json({ request: toRequest(result.rows[0]) });
  })
);

transcriptRouter.get(
  "/student/transcript/download",
  ah(async (req, res) => {
    const reqRes = await pool.query(
      `SELECT * FROM transcript_requests WHERE student_id = $1 AND status = 'signed' ORDER BY signed_at DESC LIMIT 1`,
      [req.student.studentId]
    );
    const transcriptRequest = reqRes.rows[0];
    if (!transcriptRequest) return res.status(404).json({ error: "No signed transcript available yet." });

    const pdfBuffer = await buildTranscriptPdf(transcriptRequest);
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="transcript-${transcriptRequest.matric_number}.pdf"`);
    res.send(pdfBuffer);
  })
);

async function buildTranscriptPdf(transcriptRequest) {
  const [studentRes, institutionRes, registrarRes] = await Promise.all([
    pool.query("SELECT * FROM students WHERE id = $1", [transcriptRequest.student_id]),
    pool.query("SELECT * FROM institutions WHERE id = $1", [transcriptRequest.institution_id]),
    transcriptRequest.signed_by
      ? pool.query("SELECT full_name FROM staff WHERE id = $1", [transcriptRequest.signed_by])
      : Promise.resolve({ rows: [] }),
  ]);
  const student = studentRes.rows[0];
  const institution = institutionRes.rows[0];

  const classifications = await getClassifications(transcriptRequest.institution_id);
  const semesterGpas = await computeSemesterGpas(transcriptRequest.institution_id, transcriptRequest.matric_number);

  const [letterheadBuffer, signatureBuffer, stampBuffer] = await Promise.all([
    institution.letterhead_key ? institutionAssets.downloadObject(institution.letterhead_key).catch(() => null) : null,
    institution.registrar_signature_key ? institutionAssets.downloadObject(institution.registrar_signature_key).catch(() => null) : null,
    institution.stamp_key ? institutionAssets.downloadObject(institution.stamp_key).catch(() => null) : null,
  ]);

  return generateTranscriptPdf({
    institutionName: institution.name,
    studentName: student.full_name,
    matricNumber: student.matric_number,
    semesterGpas,
    cgpa: student.cgpa == null ? null : Number(student.cgpa),
    totalCreditUnits: student.total_credit_units,
    classification: cgpaToClassification(classifications, student.cgpa == null ? null : Number(student.cgpa)),
    registrarName: registrarRes.rows[0]?.full_name,
    signedAt: transcriptRequest.signed_at,
    letterheadBuffer,
    signatureBuffer,
    stampBuffer,
  });
}

// =====================================================================
// Accounts — confirm payment on a pending request (same shape as
// admission's payment-confirmation route).
// =====================================================================
transcriptRouter.use("/accounts/transcript-requests", requireStaff, requireAccounts);

transcriptRouter.get(
  "/accounts/transcript-requests",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT tr.*, s.full_name AS student_name
       FROM transcript_requests tr JOIN students s ON s.id = tr.student_id
       WHERE tr.institution_id = $1 AND tr.status = 'pending_payment'
       ORDER BY tr.requested_at`,
      [req.staff.institutionId]
    );
    res.json({ requests: result.rows.map((r) => ({ ...toRequest(r), studentName: r.student_name })) });
  })
);

transcriptRouter.patch(
  "/accounts/transcript-requests/:id/confirm-payment",
  ah(async (req, res) => {
    const { paymentReference } = req.body || {};
    const result = await pool.query(
      `UPDATE transcript_requests
       SET status = 'payment_confirmed', payment_reference = $2, payment_confirmed_by = $3, payment_confirmed_at = now()
       WHERE id = $1 AND institution_id = $4 AND status = 'pending_payment'
       RETURNING *`,
      [req.params.id, (paymentReference || "").trim() || null, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No pending-payment transcript request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "transcript.confirm_payment",
      entityType: "transcript_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "pending_payment" },
      after: { status: "payment_confirmed", payment_reference: result.rows[0].payment_reference },
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);

// =====================================================================
// Registrar / VC — sign off (generates nothing yet, just flips status;
// the PDF itself is only ever built at download time) or reject.
// =====================================================================
transcriptRouter.use("/registrar/transcript-requests", requireStaff, requireSignatory);

transcriptRouter.get(
  "/registrar/transcript-requests",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT tr.*, s.full_name AS student_name
       FROM transcript_requests tr JOIN students s ON s.id = tr.student_id
       WHERE tr.institution_id = $1 AND tr.status = 'payment_confirmed'
       ORDER BY tr.payment_confirmed_at`,
      [req.staff.institutionId]
    );
    res.json({ requests: result.rows.map((r) => ({ ...toRequest(r), studentName: r.student_name })) });
  })
);

transcriptRouter.patch(
  "/registrar/transcript-requests/:id/sign",
  ah(async (req, res) => {
    const result = await pool.query(
      `UPDATE transcript_requests
       SET status = 'signed', signed_by = $2, signed_at = now()
       WHERE id = $1 AND institution_id = $3 AND status = 'payment_confirmed'
       RETURNING *`,
      [req.params.id, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No payment-confirmed transcript request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : "registrar",
      action: "transcript.sign",
      entityType: "transcript_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "payment_confirmed" },
      after: { status: "signed" },
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);

transcriptRouter.patch(
  "/registrar/transcript-requests/:id/reject",
  ah(async (req, res) => {
    const { reason } = req.body || {};
    const result = await pool.query(
      `UPDATE transcript_requests
       SET status = 'rejected', reject_reason = $2
       WHERE id = $1 AND institution_id = $3 AND status = 'payment_confirmed'
       RETURNING *`,
      [req.params.id, (reason || "").trim() || null, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No payment-confirmed transcript request with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : "registrar",
      action: "transcript.reject",
      entityType: "transcript_request",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "payment_confirmed" },
      after: { status: "rejected" },
      reason: result.rows[0].reject_reason,
    });
    res.json({ request: toRequest(result.rows[0]) });
  })
);
