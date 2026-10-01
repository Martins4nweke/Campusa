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
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requireAccounts, requireSignatory } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { transcriptEligibility, computeSemesterGpas, getClassifications, cgpaToClassification } from "../lib/grading.js";
import { generateTranscriptPdf } from "../lib/transcript.js";
import { institutionAssets, admissionDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";

export const transcriptRouter = Router();

// Same bucket semester registration's own receipt upload uses (see
// routes/semesterRegistration.js's admissionDocuments comment) — a
// payment receipt is the same shape of artifact regardless of which fee
// it's proof for, so it's not worth a bucket of its own.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

function toRequest(row) {
  return {
    id: row.id,
    matricNumber: row.matric_number,
    status: row.status,
    paymentReference: row.payment_reference,
    hasReceipt: !!row.receipt_key,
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

// Receipt upload (2026-09-29, same "student uploads proof, Accounts
// sees a link before confirming" shape as semester registration's own
// receipt route) — proof of payment for the student's own still-pending
// request. Scoped to 'pending_payment' same as that route: once
// Accounts has confirmed, there's nothing left to verify.
transcriptRouter.post(
  "/student/transcript/receipt",
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "A receipt file is required." });

    const existing = await pool.query(
      `SELECT * FROM transcript_requests WHERE student_id = $1 AND status != 'rejected' ORDER BY requested_at DESC LIMIT 1`,
      [req.student.studentId]
    );
    if (existing.rowCount === 0) {
      return res.status(400).json({ error: "Request your transcript before uploading a receipt." });
    }
    const transcriptRequest = existing.rows[0];
    if (transcriptRequest.status !== "pending_payment") {
      return res.status(400).json({ error: "This request is already past payment — no receipt needed." });
    }

    const ext = (req.file.originalname.split(".").pop() || "pdf").toLowerCase();
    const key = `${req.student.institutionId}/transcript-requests/${transcriptRequest.id}-receipt.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `UPDATE transcript_requests SET receipt_key = $2 WHERE id = $1 RETURNING *`,
      [transcriptRequest.id, key]
    );
    res.json({ request: toRequest(result.rows[0]) });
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
    // Audit record of the actual issuance (2026-09-29, per Uchay's "how
    // will the University keep records of transcript issued and to
    // whom" question) — every earlier event here (request/payment/sign)
    // was already logged, but nothing recorded the moment a transcript
    // was actually handed over. A student transcript has only one
    // possible recipient (the student themself, self-download), so
    // "to whom" is just their own matric number — unlike Official
    // transcript/Academic verification below, which record a named
    // destination org/email since the recipient there is a third party.
    await recordActivity({
      institutionId: req.student.institutionId,
      actorStaffId: null,
      actorName: req.student.fullName,
      actorRole: "student",
      action: "transcript.download",
      entityType: "transcript_request",
      entityId: transcriptRequest.id,
      matricNumber: transcriptRequest.matric_number,
      before: null,
      after: { downloadedAt: new Date().toISOString() },
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `attachment; filename="transcript-${transcriptRequest.matric_number}.pdf"`);
    res.send(pdfBuffer);
  })
);

async function buildTranscriptPdf(transcriptRequest) {
  const [studentRes, institutionRes, registrarRes] = await Promise.all([
    // Department + Faculty joined in from day one (2026-09-29 fix — a
    // live sample was missing both entirely; students.department_id is
    // nullable, hence the LEFT JOINs and the PDF's own "Not on record"
    // fallback for a student never assigned one).
    pool.query(
      `SELECT s.*, d.name AS department_name, f.name AS faculty_name, p.name AS programme_name
       FROM students s
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN faculties f ON f.id = d.faculty_id
       LEFT JOIN programmes p ON p.id = s.programme_id
       WHERE s.id = $1`,
      [transcriptRequest.student_id]
    ),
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
    departmentName: student.department_name,
    facultyName: student.faculty_name,
    programmeName: student.programme_name,
    // Short, stable, printed on every download of the same request —
    // not regenerated per download — so Accounts/Registrar/an external
    // verifier can match a printed copy back to the actual request row.
    referenceCode: `TR-${transcriptRequest.id.slice(0, 8).toUpperCase()}`,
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
    // One batch signing call rather than one per row (see storage.js's
    // signedUrls comment) — most rows won't even have a receipt yet.
    const receiptUrls = await admissionDocuments.signedUrls(result.rows.map((r) => r.receipt_key));
    res.json({
      requests: result.rows.map((r) => ({
        ...toRequest(r),
        studentName: r.student_name,
        receiptUrl: r.receipt_key ? receiptUrls[r.receipt_key] || null : null,
      })),
    });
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

// Reference lookup (2026-09-29, per Uchay: "how will the University
// confirm that it issued a transcript with reference number X" +
// "Registrar should be able to search using the reference number and
// the details pop up, and even the transcript itself viewable") — the
// printed "TR-XXXXXXXX" code (see lib/transcript.js's referenceCode) is
// just the transcript_request row's own id, uppercased and truncated to
// its first 8 hex characters (the part before a UUID's first hyphen),
// so looking it up is a simple prefix match scoped to this institution
// and to 'signed' requests only — an in-progress or rejected request was
// never actually issued, so it isn't a valid reference to confirm.
transcriptRouter.get(
  "/registrar/transcript-requests/verify/:ref",
  ah(async (req, res) => {
    const prefix = String(req.params.ref || "").replace(/^TR-/i, "").trim().toLowerCase();
    if (!/^[0-9a-f]{6,8}$/.test(prefix)) {
      return res.status(400).json({ error: "That doesn't look like a transcript reference (expected e.g. TR-A1B2C3D4)." });
    }
    const result = await pool.query(
      `SELECT tr.*, s.full_name AS student_name, d.name AS department_name, f.name AS faculty_name,
              p.name AS programme_name, rg.full_name AS registrar_name
       FROM transcript_requests tr
       JOIN students s ON s.id = tr.student_id
       LEFT JOIN departments d ON d.id = s.department_id
       LEFT JOIN faculties f ON f.id = d.faculty_id
       LEFT JOIN programmes p ON p.id = s.programme_id
       LEFT JOIN staff rg ON rg.id = tr.signed_by
       WHERE tr.institution_id = $1 AND tr.status = 'signed' AND tr.id::text LIKE $2 || '%'`,
      [req.staff.institutionId, prefix]
    );
    if (result.rowCount === 0) {
      return res.status(404).json({ error: "No issued transcript matches that reference in this institution." });
    }
    const r = result.rows[0];
    res.json({
      request: {
        id: r.id,
        referenceCode: `TR-${r.id.slice(0, 8).toUpperCase()}`,
        studentName: r.student_name,
        matricNumber: r.matric_number,
        departmentName: r.department_name,
        facultyName: r.faculty_name,
        programmeName: r.programme_name,
        status: r.status,
        signedAt: r.signed_at,
        registrarName: r.registrar_name,
        requestedAt: r.requested_at,
      },
    });
  })
);

// Staff-side view of the same signed PDF the student can download (same
// "generated fresh, never stored" reasoning as buildTranscriptPdf —
// re-running it here is the only way to actually SHOW the document, not
// just confirm the reference exists). Logged as its own audit action
// (distinct from the student's own transcript.download) so "who looked
// at this" is on record too.
transcriptRouter.get(
  "/registrar/transcript-requests/:id/view.pdf",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT * FROM transcript_requests WHERE id = $1 AND institution_id = $2 AND status = 'signed'`,
      [req.params.id, req.staff.institutionId]
    );
    const transcriptRequest = result.rows[0];
    if (!transcriptRequest) return res.status(404).json({ error: "No issued transcript with that id in this institution." });

    const pdfBuffer = await buildTranscriptPdf(transcriptRequest);
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isVc ? "vc" : "registrar",
      action: "transcript.staff_view",
      entityType: "transcript_request",
      entityId: transcriptRequest.id,
      matricNumber: transcriptRequest.matric_number,
      before: null,
      after: { viewedAt: new Date().toISOString() },
    });
    res.setHeader("Content-Type", "application/pdf");
    res.setHeader("Content-Disposition", `inline; filename="transcript-${transcriptRequest.matric_number}.pdf"`);
    res.send(pdfBuffer);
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
