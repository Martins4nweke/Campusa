// Admission pipeline (see PLATFORM_BLUEPRINT.md §3, DECISIONS.md
// "Phase 5"). Full chain, in order:
//   Registrar batch-uploads candidates for one Department + Academic
//   Session -> Registrar approves the batch (offer-letter PDF emailed
//   to each candidate, with a no-login accept link) -> candidate
//   accepts (uploads a signed scan) -> Accounts confirms payment ->
//   Registrar forwards accepted+paid candidates to that department's
//   HOD desk (cumulative queue — see schema.sql's admission_candidates
//   comment) -> HOD approves (assigns the matric number, creates the
//   students row — this is the only step that turns a candidate into a
//   student; HOD has no reject power anywhere in this chain, only the
//   Registrar can reject/withdraw, per the brief).
//
// Three permission tiers share this one file since the pipeline itself
// is one linear story: requireRegistrar for batch/candidate management,
// requireAccounts for payment confirmation, and a public (no auth)
// router for the candidate's own accept-offer step. The HOD's own two
// endpoints (queue + approve) live in routes/hod.js instead, next to
// its other department-scoped desk routes and loadDepartment helper.

import { Router } from "express";
import crypto from "crypto";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireRegistrar, requireAccounts } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { parseTableFile } from "../lib/parseTable.js";
import { admissionDocuments, institutionAssets } from "../lib/storage.js";
import { sendMail } from "../lib/mailer.js";
import { generateOfferLetterPdf } from "../lib/offerLetter.js";
import { assignListNumbers } from "../lib/admissionList.js";
import { recordActivity } from "../lib/auditLog.js";

export const admissionRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

// Was a hardcoded constant (21 days); now each institution sets its own
// via Institution admin -> Settings -> admissionOfferValidityDays
// (institutions.admission_offer_validity_days, default 21 — see
// schema.sql and DECISIONS.md). Read per-batch below, not module-level,
// since it can differ institution to institution and can change at any
// time.

function acceptUrlFor(token) {
  const configured = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";
  const base = (configured.split(",")[0] || "").trim().replace(/\/$/, "");
  return `${base || "https://your-institution-portal"}/admission/accept/${token}`;
}

// Auto-generated per-candidate payment reference (confirmed with Uchay
// — no extra column needed: derived deterministically from the
// candidate's own id, so it's stable across re-renders of the letter
// and needs no separate generation/storage step). Printed on the offer
// letter/email for the candidate to quote, and shown back to Accounts
// on the same candidate row so they can match an incoming transfer to
// the right person.
function admissionPaymentCode(candidateId) {
  return `ADM-${candidateId.replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

async function loadDepartmentAndSession(institutionId, departmentId, academicSessionId) {
  const dept = await pool.query(
    "SELECT * FROM departments WHERE id = $1 AND institution_id = $2",
    [departmentId, institutionId]
  );
  const session = await pool.query(
    "SELECT * FROM academic_sessions WHERE id = $1 AND institution_id = $2",
    [academicSessionId, institutionId]
  );
  return { department: dept.rows[0] || null, session: session.rows[0] || null };
}

function toCandidate(row) {
  return {
    id: row.id,
    batchId: row.batch_id,
    fullName: row.full_name,
    email: row.email,
    phone: row.phone,
    level: row.level,
    status: row.status,
    offerSentAt: row.offer_sent_at,
    acceptedAt: row.accepted_at,
    paymentConfirmed: row.payment_confirmed,
    paymentReference: row.payment_reference,
    paymentCode: admissionPaymentCode(row.id),
    schoolFeesConfirmed: row.school_fees_confirmed,
    schoolFeesReference: row.school_fees_reference,
    schoolFeesConfirmedAt: row.school_fees_confirmed_at,
    schoolFeesAmount: row.school_fees_amount != null ? Number(row.school_fees_amount) : null,
    expectedSchoolFeeAmount: row.expected_school_fee_amount != null ? Number(row.expected_school_fee_amount) : null,
    forwardedAt: row.forwarded_at,
    admittedAt: row.admitted_at,
    matricNumber: row.matric_number,
    withdrawnAt: row.withdrawn_at,
    withdrawReason: row.withdraw_reason,
  };
}

// =====================================================================
// Registrar — batch upload / approve / reject
// =====================================================================
// Scoped to "/registrar/admission" (2026-09-29) — was "/registrar", which
// made EVERY /registrar/* route Registrar-only, silently locking a VC
// (who isn't also Registrar) out of transcripts, graduation and results
// sign-off that are meant for Registrar OR VC.
admissionRouter.use("/registrar/admission", requireStaff, requireRegistrar);

// Upload columns (header row required): full_name,email,phone,level —
// phone and level optional (level defaults to 100), same
// parseTableFile/csv-or-xlsx convention as the course roster import.
admissionRouter.post(
  "/registrar/admission/batches",
  upload.single("file"),
  ah(async (req, res) => {
    const { departmentId, academicSessionId } = req.body || {};
    if (!departmentId || !academicSessionId) {
      return res.status(400).json({ error: "departmentId and academicSessionId are required." });
    }
    if (!req.file) return res.status(400).json({ error: "A .csv or .xlsx file is required." });

    const { department, session } = await loadDepartmentAndSession(req.staff.institutionId, departmentId, academicSessionId);
    if (!department) return res.status(404).json({ error: "Department not found." });
    if (!session) return res.status(404).json({ error: "Academic session not found." });

    const rows = parseTableFile(req.file.buffer, req.file.originalname);
    const candidates = [];
    let skipped = 0;
    for (const row of rows) {
      const fullName = (row.full_name || "").trim();
      const email = (row.email || "").trim().toLowerCase();
      if (!fullName || !email) {
        skipped++;
        continue;
      }
      candidates.push({
        fullName,
        email,
        phone: (row.phone || "").trim() || null,
        level: Number.parseInt(row.level, 10) || 100,
      });
    }
    if (candidates.length === 0) {
      return res.status(400).json({ error: "No usable rows found — need at least full_name and email per row." });
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const batchRes = await client.query(
        `INSERT INTO admission_batches (institution_id, department_id, academic_session_id, uploaded_by)
         VALUES ($1,$2,$3,$4) RETURNING *`,
        [req.staff.institutionId, departmentId, academicSessionId, req.staff.staffId]
      );
      const batch = batchRes.rows[0];
      for (const c of candidates) {
        await client.query(
          `INSERT INTO admission_candidates
             (batch_id, institution_id, department_id, academic_session_id, full_name, email, phone, level)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8)`,
          [batch.id, req.staff.institutionId, departmentId, academicSessionId, c.fullName, c.email, c.phone, c.level]
        );
      }
      await client.query("COMMIT");
      res.status(201).json({ batch, candidateCount: candidates.length, skipped });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);

admissionRouter.get(
  "/registrar/admission/batches",
  ah(async (req, res) => {
    const { departmentId } = req.query;
    const result = await pool.query(
      `SELECT b.*, d.name AS department_name, d.short_code AS department_short_code, s.name AS session_name,
              (SELECT count(*) FROM admission_candidates WHERE batch_id = b.id) AS candidate_count,
              -- Batches made from Applications for Admission (approved by the
              -- admissions office) carry an application on every candidate.
              EXISTS (SELECT 1 FROM admission_candidates WHERE batch_id = b.id AND application_id IS NOT NULL) AS from_applications,
              st.full_name AS uploaded_by_name
       FROM admission_batches b
       JOIN departments d ON d.id = b.department_id
       JOIN academic_sessions s ON s.id = b.academic_session_id
       LEFT JOIN staff st ON st.id = b.uploaded_by
       WHERE b.institution_id = $1 AND ($2::uuid IS NULL OR b.department_id = $2)
       ORDER BY b.created_at DESC`,
      [req.staff.institutionId, departmentId || null]
    );
    res.json({ batches: result.rows });
  })
);

admissionRouter.get(
  "/registrar/admission/batches/:id",
  ah(async (req, res) => {
    const batch = await pool.query(
      "SELECT * FROM admission_batches WHERE id = $1 AND institution_id = $2",
      [req.params.id, req.staff.institutionId]
    );
    if (batch.rowCount === 0) return res.status(404).json({ error: "Batch not found." });
    const candidates = await pool.query(
      `SELECT c.*, p.degree_awarded, p.name AS programme_name, a.application_number, a.entrance_exam_score AS typed_score
       FROM admission_candidates c
       LEFT JOIN programmes p ON p.id = c.programme_id
       LEFT JOIN applications a ON a.id = c.application_id
       WHERE c.batch_id = $1 ORDER BY c.full_name`,
      [req.params.id]
    );
    res.json({
      batch: batch.rows[0],
      candidates: candidates.rows.map((row) => ({
        ...toCandidate(row),
        programmeName: row.degree_awarded || row.programme_name || null,
        applicationNumber: row.application_number || null,
      })),
    });
  })
);

// Approving a batch sends every candidate their offer letter (PDF,
// generated fresh per recipient — see lib/offerLetter.js's honest
// letterhead/signature caveat) + a no-login accept link, and marks the
// batch approved. Deliberately whole-batch, not per-candidate — the
// brief's "approved by registrar before it can come to HOD desk" step
// is about the upload itself being real, not a per-row decision.
admissionRouter.patch(
  "/registrar/admission/batches/:id/approve",
  ah(async (req, res) => {
    const batchRes = await pool.query(
      `SELECT b.*, d.name AS department_name, d.short_code AS department_short_code, f.name AS faculty_name,
              s.name AS session_name, i.name AS institution_name, i.letterhead_key, i.registrar_signature_key, i.stamp_key,
              i.admission_offer_validity_days, i.admission_fee_amount, i.admission_fee_currency,
              i.admission_bank_name, i.admission_bank_account_name, i.admission_bank_account_number
       FROM admission_batches b
       JOIN departments d ON d.id = b.department_id
       JOIN faculties f ON f.id = d.faculty_id
       JOIN academic_sessions s ON s.id = b.academic_session_id
       JOIN institutions i ON i.id = b.institution_id
       WHERE b.id = $1 AND b.institution_id = $2`,
      [req.params.id, req.staff.institutionId]
    );
    if (batchRes.rowCount === 0) return res.status(404).json({ error: "Batch not found." });
    const batch = batchRes.rows[0];
    if (batch.status !== "uploaded") {
      return res.status(400).json({ error: `This batch is already ${batch.status} — nothing to approve.` });
    }

    const candidatesRes = await pool.query(
      "SELECT * FROM admission_candidates WHERE batch_id = $1 AND status = 'uploaded'",
      [batch.id]
    );

    // Fetched once per batch, not once per candidate (see DECISIONS.md
    // "Phase 5b") — the same two images stamp every letter in this
    // batch. Either or both may be null if the institution hasn't
    // uploaded branding yet (Institution admin → branding); offerLetter.js
    // falls back to its plain typed-name placeholder in that case.
    const [letterheadBuffer, signatureBuffer, stampBuffer] = await Promise.all([
      batch.letterhead_key ? institutionAssets.downloadObject(batch.letterhead_key).catch(() => null) : null,
      batch.registrar_signature_key ? institutionAssets.downloadObject(batch.registrar_signature_key).catch(() => null) : null,
      batch.stamp_key ? institutionAssets.downloadObject(batch.stamp_key).catch(() => null) : null,
    ]);

    // School fees vary by department + level (confirmed with Uchay), so
    // fetched once for this batch's department and looked up per
    // candidate by their own level — cheaper than one query per
    // candidate, same "fetch once per batch" reasoning as the two
    // branding images above.
    const feeScheduleRes = await pool.query(
      "SELECT level, amount FROM school_fee_schedule WHERE department_id = $1",
      [batch.department_id]
    );
    const schoolFeeByLevel = new Map(feeScheduleRes.rows.map((r) => [r.level, Number(r.amount)]));

    let sent = 0;
    let mailerSkipped = 0;
    for (const candidate of candidatesRes.rows) {
      const validityDays = batch.admission_offer_validity_days || 21;
      const token = crypto.randomBytes(24).toString("hex");
      const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);
      const acceptUrl = acceptUrlFor(token);
      const paymentCode = admissionPaymentCode(candidate.id);
      const feeAmount = batch.admission_fee_amount != null ? Number(batch.admission_fee_amount) : null;
      const feeCurrency = batch.admission_fee_currency || "NGN";
      const feeText =
        feeAmount != null
          ? `${feeCurrency} ${feeAmount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : null;
      const schoolFeeAmount = schoolFeeByLevel.has(candidate.level) ? schoolFeeByLevel.get(candidate.level) : null;
      const schoolFeeText =
        schoolFeeAmount != null
          ? `${feeCurrency} ${schoolFeeAmount.toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
          : null;

      let pdfBuffer;
      try {
        pdfBuffer = await generateOfferLetterPdf({
          institutionName: batch.institution_name,
          departmentName: batch.department_name,
          facultyName: batch.faculty_name,
          candidateName: candidate.full_name,
          level: candidate.level,
          academicSessionName: batch.session_name,
          acceptUrl,
          letterheadBuffer,
          signatureBuffer,
          stampBuffer,
          feeAmount,
          feeCurrency,
          bankName: batch.admission_bank_name,
          bankAccountName: batch.admission_bank_account_name,
          bankAccountNumber: batch.admission_bank_account_number,
          paymentCode,
          schoolFeeAmount,
        });
      } catch (err) {
        console.error(`Offer-letter PDF generation failed for ${candidate.email}:`, err.message);
      }

      // Payment-details block only appears in the email when the
      // institution has actually set a fee amount (Institution admin ->
      // Settings) — otherwise the email keeps the original generic
      // "confirmed by the Accounts office" wording, same fallback as
      // the PDF above. School fees pay AFTER the acceptance fee — the
      // wording says so explicitly, since this is exactly the ordering
      // Uchay flagged was missing before.
      const paymentDetailsText =
        (feeText
          ? `\n\nAdmission acceptance fee: ${feeText}` +
            (batch.admission_bank_name ? `\nBank: ${batch.admission_bank_name}` : "") +
            (batch.admission_bank_account_name ? `\nAccount name: ${batch.admission_bank_account_name}` : "") +
            (batch.admission_bank_account_number ? `\nAccount number: ${batch.admission_bank_account_number}` : "") +
            `\nPayment reference (quote this exactly): ${paymentCode}`
          : "\n\nPlease pay the prescribed admission acceptance fee, confirmed by the Accounts office.") +
        (schoolFeeText
          ? `\n\nSchool fees (pay only AFTER your acceptance fee clears): ${schoolFeeText}` +
            `\nQuote the same payment reference: ${paymentCode}`
          : "\n\nAfter your acceptance fee clears, you'll also need to pay your school fees in full, confirmed by the Accounts office, before your admission proceeds.");
      const paymentDetailsHtml =
        (feeText
          ? `<p><strong>Admission acceptance fee: ${feeText}</strong><br>` +
            (batch.admission_bank_name ? `Bank: ${batch.admission_bank_name}<br>` : "") +
            (batch.admission_bank_account_name ? `Account name: ${batch.admission_bank_account_name}<br>` : "") +
            (batch.admission_bank_account_number ? `Account number: ${batch.admission_bank_account_number}<br>` : "") +
            `Payment reference (quote this exactly): <strong>${paymentCode}</strong></p>`
          : `<p>Please pay the prescribed admission acceptance fee, confirmed by the Accounts office.</p>`) +
        (schoolFeeText
          ? `<p><strong>School fees (pay only AFTER your acceptance fee clears): ${schoolFeeText}</strong><br>Quote the same payment reference: <strong>${paymentCode}</strong></p>`
          : `<p>After your acceptance fee clears, you'll also need to pay your school fees in full, confirmed by the Accounts office, before your admission proceeds.</p>`);

      const sentOk = await sendMail({
        to: candidate.email,
        subject: `Congratulations — your offer of admission to ${batch.institution_name}`,
        text:
          `Dear ${candidate.full_name},\n\nCongratulations! You have been offered admission into the ` +
          `${batch.department_name} department for the ${batch.session_name} session.\n\n` +
          `Please accept your offer and upload your signed acceptance letter here:\n${acceptUrl}\n\n` +
          `This link expires in ${validityDays} days.` +
          paymentDetailsText,
        html:
          `<p>Dear ${candidate.full_name},</p>` +
          `<p>Congratulations! You have been offered admission into the <strong>${batch.department_name}</strong> ` +
          `department for the <strong>${batch.session_name}</strong> session.</p>` +
          `<p><a href="${acceptUrl}">Accept your offer</a> and upload your signed acceptance letter — this link ` +
          `expires in ${validityDays} days.</p>` +
          paymentDetailsHtml,
        attachments: pdfBuffer ? [{ filename: "offer-letter.pdf", content: pdfBuffer }] : undefined,
      }).catch(() => false);

      if (!sentOk) mailerSkipped++;
      else sent++;

      await pool.query(
        `UPDATE admission_candidates
         SET status = 'offer_sent', accept_token = $2, accept_token_expires_at = $3, offer_sent_at = now()
         WHERE id = $1`,
        [candidate.id, token, expiresAt]
      );
    }

    await pool.query(
      "UPDATE admission_batches SET status = 'approved', decided_by = $2, decided_at = now() WHERE id = $1",
      [batch.id, req.staff.staffId]
    );
    // Onto the session's admission list: batch letter + serial numbers
    // (lib/admissionList.js). A numbering problem never undoes the offers.
    await assignListNumbers(batch.id).catch((err) => console.error("Admission list numbering failed:", err.message));
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "registrar",
      action: "admission.batch_approve",
      entityType: "admission_batch",
      entityId: batch.id,
      before: { status: "uploaded" },
      after: { status: "approved", candidateCount: candidatesRes.rowCount },
    });

    res.json({
      approved: true,
      candidateCount: candidatesRes.rowCount,
      emailsSent: sent,
      emailsSkipped: mailerSkipped, // SMTP not configured, or a per-recipient send failure — see lib/mailer.js's soft-fail behavior
    });
  })
);

admissionRouter.patch(
  "/registrar/admission/batches/:id/reject",
  ah(async (req, res) => {
    const { reason } = req.body || {};
    const result = await pool.query(
      `UPDATE admission_batches SET status = 'rejected', reject_reason = $2, decided_by = $3, decided_at = now()
       WHERE id = $1 AND institution_id = $4 AND status = 'uploaded'
       RETURNING *`,
      [req.params.id, (reason || "").trim() || null, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) {
      return res.status(400).json({ error: "Batch not found, or already decided." });
    }
    // Applicants offered from the Applications for Admission card go back
    // to "undecided" when their batch is rejected, so they can be offered
    // again (or marked not offered).
    await pool.query(
      `UPDATE applications SET registrar_decision = NULL, decided_by = NULL, decided_at = NULL, admission_candidate_id = NULL, updated_at = now()
       WHERE admission_candidate_id IN (SELECT id FROM admission_candidates WHERE batch_id = $1)`,
      [result.rows[0].id]
    );
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "registrar",
      action: "admission.batch_reject",
      entityType: "admission_batch",
      entityId: result.rows[0].id,
      before: { status: "uploaded" },
      after: { status: "rejected" },
      reason: result.rows[0].reject_reason,
    });
    res.json({ batch: result.rows[0] });
  })
);

// Candidates ready to forward to HOD: accepted + payment confirmed +
// not yet forwarded. Cumulative across every approved batch for that
// department, matching "the list on HOD desk should be added up as new
// students get added."
admissionRouter.get(
  "/registrar/admission/candidates",
  ah(async (req, res) => {
    const { departmentId, status } = req.query;
    const result = await pool.query(
      `SELECT c.*, d.name AS department_name, s.name AS session_name
       FROM admission_candidates c
       JOIN departments d ON d.id = c.department_id
       JOIN academic_sessions s ON s.id = c.academic_session_id
       WHERE c.institution_id = $1
         AND ($2::uuid IS NULL OR c.department_id = $2)
         AND ($3::text IS NULL OR c.status = $3)
       ORDER BY c.accepted_at NULLS LAST, c.created_at`,
      [req.staff.institutionId, departmentId || null, status || null]
    );
    res.json({ candidates: result.rows.map((r) => ({ ...toCandidate(r), departmentName: r.department_name, sessionName: r.session_name })) });
  })
);

admissionRouter.patch(
  "/registrar/admission/candidates/:id/forward",
  ah(async (req, res) => {
    // Both fees are required (confirmed with Uchay: acceptance fee, then
    // school fees, both before the HOD desk — see schema.sql's
    // admission_candidates comment) — not just the acceptance fee alone.
    const result = await pool.query(
      `UPDATE admission_candidates
       SET status = 'forwarded_to_hod', forwarded_at = now(), forwarded_by = $2
       WHERE id = $1 AND institution_id = $3 AND status = 'accepted'
         AND payment_confirmed = true AND school_fees_confirmed = true
       RETURNING *`,
      [req.params.id, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) {
      return res.status(400).json({ error: "Candidate not found, or not yet accepted + acceptance fee paid + school fees paid." });
    }
    res.json({ candidate: toCandidate(result.rows[0]) });
  })
);

// Registrar-only withdraw (see PLATFORM_BLUEPRINT.md §3 — "HOD has no
// right to reject a student admitted and approved by registrar only the
// registrar may do so"). Reachable at any pre-admitted stage, and also
// after admission (a withdrawn *student*, not just a withdrawn
// candidate) — in that case the matric number only rejoins the reuse
// pool "before any course records exist" for that student, per the
// brief; otherwise the withdrawal is recorded but the number stays
// retired (it's already attached to real academic records).
admissionRouter.patch(
  "/registrar/admission/candidates/:id/withdraw",
  ah(async (req, res) => {
    const { reason } = req.body || {};
    const candidateRes = await pool.query(
      "SELECT * FROM admission_candidates WHERE id = $1 AND institution_id = $2",
      [req.params.id, req.staff.institutionId]
    );
    if (candidateRes.rowCount === 0) return res.status(404).json({ error: "Candidate not found." });
    const candidate = candidateRes.rows[0];
    if (candidate.status === "withdrawn") return res.status(400).json({ error: "Already withdrawn." });

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      let freedNumber = false;
      if (candidate.status === "admitted" && candidate.student_id) {
        const hasRecords = await client.query(
          "SELECT 1 FROM course_roster WHERE matric_number = $1 LIMIT 1",
          [candidate.matric_number]
        );
        if (hasRecords.rowCount === 0) {
          // Free the number — parse it back into (year, seq) using the
          // institution's own learned pattern rather than re-deriving
          // components independently, so this always matches whatever
          // format generated it.
          const inst = await client.query(
            "SELECT matric_delimiter FROM institutions WHERE id = $1",
            [req.staff.institutionId]
          );
          const parts = (candidate.matric_number || "").split(inst.rows[0].matric_delimiter);
          const seq = Number.parseInt(parts[parts.length - 1], 10);
          const admissionYear = Number.parseInt(`20${parts[parts.length - 2]}`, 10) || null;
          if (Number.isFinite(seq) && admissionYear) {
            await client.query(
              `INSERT INTO matric_number_freed_pool (institution_id, department_id, admission_year, seq)
               VALUES ($1,$2,$3,$4)`,
              [req.staff.institutionId, candidate.department_id, admissionYear, seq]
            );
            freedNumber = true;
          }
          await client.query("DELETE FROM students WHERE id = $1", [candidate.student_id]);
        }
      }
      const updated = await client.query(
        `UPDATE admission_candidates
         SET status = 'withdrawn', withdrawn_at = now(), withdrawn_by = $2, withdraw_reason = $3
         WHERE id = $1 RETURNING *`,
        [candidate.id, req.staff.staffId, (reason || "").trim() || null]
      );
      await client.query("COMMIT");
      await recordActivity({
        institutionId: req.staff.institutionId,
        actorStaffId: req.staff.staffId,
        actorRole: "registrar",
        action: "admission.withdraw",
        entityType: "admission_candidate",
        entityId: candidate.id,
        matricNumber: candidate.matric_number,
        before: { status: candidate.status },
        after: { status: "withdrawn" },
        reason: (reason || "").trim() || null,
      });
      res.json({ candidate: toCandidate(updated.rows[0]), matricNumberFreed: freedNumber });
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  })
);

// =====================================================================
// Accounts — payment confirmation
// =====================================================================
admissionRouter.use("/accounts", requireStaff, requireAccounts);

admissionRouter.get(
  "/accounts/admission/candidates",
  ah(async (req, res) => {
    const { departmentId } = req.query;
    const result = await pool.query(
      `SELECT c.*, d.name AS department_name, s.name AS session_name, sfs.amount AS expected_school_fee_amount
       FROM admission_candidates c
       JOIN departments d ON d.id = c.department_id
       JOIN academic_sessions s ON s.id = c.academic_session_id
       LEFT JOIN school_fee_schedule sfs ON sfs.department_id = c.department_id AND sfs.level = c.level
       WHERE c.institution_id = $1 AND c.status = 'accepted'
         AND ($2::uuid IS NULL OR c.department_id = $2)
       ORDER BY c.accepted_at`,
      [req.staff.institutionId, departmentId || null]
    );
    res.json({ candidates: result.rows.map((r) => ({ ...toCandidate(r), departmentName: r.department_name, sessionName: r.session_name })) });
  })
);

admissionRouter.patch(
  "/accounts/admission/candidates/:id/payment",
  ah(async (req, res) => {
    const { paid, reference } = req.body || {};
    if (typeof paid !== "boolean") return res.status(400).json({ error: "paid (boolean) is required." });
    const result = await pool.query(
      `UPDATE admission_candidates
       SET payment_confirmed = $2,
           payment_reference = $3,
           payment_confirmed_by = CASE WHEN $2 THEN $4::uuid ELSE NULL END,
           payment_confirmed_at = CASE WHEN $2 THEN now() ELSE NULL END
       WHERE id = $1 AND institution_id = $5
       RETURNING *`,
      [req.params.id, paid, (reference || "").trim() || null, req.staff.staffId, req.staff.institutionId]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Candidate not found." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "admission.payment_confirm",
      entityType: "admission_candidate",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { payment_confirmed: !paid },
      after: { payment_confirmed: paid, payment_reference: result.rows[0].payment_reference },
    });
    res.json({ candidate: toCandidate(result.rows[0]) });
  })
);

// Second, separate confirmation — school fees, gated on the acceptance
// fee already being confirmed (candidates pay in that order: accept
// offer -> acceptance fee -> school fees -> HOD desk). Same shape as the
// payment route above, just its own flag/reference/by/at columns so
// both stay independently reportable in the audit log.
admissionRouter.patch(
  "/accounts/admission/candidates/:id/school-fees",
  ah(async (req, res) => {
    const { paid, reference, amount } = req.body || {};
    if (typeof paid !== "boolean") return res.status(400).json({ error: "paid (boolean) is required." });
    // Amount paid (account book, 2026-09-29) — Accounts' figure, else the
    // school fee schedule amount for the candidate's department + level.
    let amountValue = null;
    if (amount !== undefined && amount !== null && amount !== "") {
      amountValue = Number(amount);
      if (!Number.isFinite(amountValue) || amountValue < 0) return res.status(400).json({ error: "Amount must be a non-negative number." });
    }
    if (paid) {
      const gate = await pool.query(
        "SELECT payment_confirmed FROM admission_candidates WHERE id = $1 AND institution_id = $2",
        [req.params.id, req.staff.institutionId]
      );
      if (gate.rowCount === 0) return res.status(404).json({ error: "Candidate not found." });
      if (!gate.rows[0].payment_confirmed) {
        return res.status(400).json({ error: "Confirm the admission acceptance fee before confirming school fees." });
      }
    }
    const result = await pool.query(
      `UPDATE admission_candidates c
       SET school_fees_confirmed = $2,
           school_fees_reference = $3,
           school_fees_confirmed_by = CASE WHEN $2 THEN $4::uuid ELSE NULL END,
           school_fees_confirmed_at = CASE WHEN $2 THEN now() ELSE NULL END,
           school_fees_amount = CASE WHEN $2 THEN COALESCE($6::numeric,
             (SELECT sfs.amount FROM school_fee_schedule sfs WHERE sfs.department_id = c.department_id AND sfs.level = c.level))
             ELSE NULL END
       WHERE c.id = $1 AND c.institution_id = $5
       RETURNING *`,
      [req.params.id, paid, (reference || "").trim() || null, req.staff.staffId, req.staff.institutionId, amountValue]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Candidate not found." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "admission.school_fees_confirm",
      entityType: "admission_candidate",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { school_fees_confirmed: !paid },
      after: { school_fees_confirmed: paid, school_fees_reference: result.rows[0].school_fees_reference, school_fees_amount: result.rows[0].school_fees_amount },
    });
    res.json({ candidate: toCandidate(result.rows[0]) });
  })
);

// =====================================================================
// Public — candidate accepts their own offer (no login: possessing the
// token IS the authentication, same reasoning as an exam room's
// linked-code join). No gating .use() call needed here — these routes
// don't share the "/registrar" or "/accounts" path prefixes above, so
// they never hit either gate.
// =====================================================================

// Fee info returned here is the same token-scoped, no-login "Fees" view
// the candidate reaches from their offer email (see AcceptOffer.jsx) —
// deliberately the ONLY thing this public route exposes. It is not a
// student login: there's no matric number yet, so nothing here can lead
// to course registration, lectures, exams, or grades — those all live
// behind the real student login in routes/studentPortal.js, which this
// candidate has no account for until HOD approval creates one.
admissionRouter.get(
  "/admission/offer/:token",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT c.id, c.full_name, c.email, c.level, c.status, c.accept_token_expires_at,
              c.payment_confirmed, c.payment_confirmed_at, c.school_fees_confirmed, c.school_fees_confirmed_at,
              d.name AS department_name, f.name AS faculty_name, s.name AS session_name, i.name AS institution_name,
              i.admission_fee_amount, i.admission_fee_currency, i.admission_bank_name,
              i.admission_bank_account_name, i.admission_bank_account_number,
              sfs.amount AS expected_school_fee_amount
       FROM admission_candidates c
       JOIN departments d ON d.id = c.department_id
       JOIN faculties f ON f.id = d.faculty_id
       JOIN academic_sessions s ON s.id = c.academic_session_id
       JOIN institutions i ON i.id = c.institution_id
       LEFT JOIN school_fee_schedule sfs ON sfs.department_id = c.department_id AND sfs.level = c.level
       WHERE c.accept_token = $1`,
      [req.params.token]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "Offer not found — check your link." });
    const row = result.rows[0];
    if (row.status !== "offer_sent" && row.status !== "accepted") {
      return res.status(400).json({ error: "This offer is no longer active." });
    }
    if (row.accept_token_expires_at && new Date(row.accept_token_expires_at) < new Date()) {
      return res.status(400).json({ error: "This offer link has expired — contact the registrar's office." });
    }
    res.json({
      candidate: {
        fullName: row.full_name,
        email: row.email,
        level: row.level,
        status: row.status,
        departmentName: row.department_name,
        facultyName: row.faculty_name,
        sessionName: row.session_name,
        institutionName: row.institution_name,
        fees: {
          paymentCode: admissionPaymentCode(row.id),
          acceptanceFee: {
            amount: row.admission_fee_amount != null ? Number(row.admission_fee_amount) : null,
            currency: row.admission_fee_currency || "NGN",
            confirmed: row.payment_confirmed,
            confirmedAt: row.payment_confirmed_at,
          },
          schoolFees: {
            amount: row.expected_school_fee_amount != null ? Number(row.expected_school_fee_amount) : null,
            currency: row.admission_fee_currency || "NGN",
            confirmed: row.school_fees_confirmed,
            confirmedAt: row.school_fees_confirmed_at,
          },
          bank: {
            bankName: row.admission_bank_name,
            accountName: row.admission_bank_account_name,
            accountNumber: row.admission_bank_account_number,
          },
        },
      },
    });
  })
);

admissionRouter.post(
  "/admission/offer/:token/accept",
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "A signed acceptance-letter scan is required." });
    const candidateRes = await pool.query(
      "SELECT * FROM admission_candidates WHERE accept_token = $1",
      [req.params.token]
    );
    if (candidateRes.rowCount === 0) return res.status(404).json({ error: "Offer not found — check your link." });
    const candidate = candidateRes.rows[0];
    if (candidate.status !== "offer_sent") {
      return res.status(400).json({ error: candidate.status === "accepted" ? "You've already accepted this offer." : "This offer is no longer active." });
    }
    if (candidate.accept_token_expires_at && new Date(candidate.accept_token_expires_at) < new Date()) {
      return res.status(400).json({ error: "This offer link has expired — contact the registrar's office." });
    }

    const ext = (req.file.originalname.split(".").pop() || "pdf").toLowerCase();
    const key = `${candidate.institution_id}/${candidate.id}-acceptance.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `UPDATE admission_candidates
       SET status = 'accepted', accepted_at = now(), acceptance_scan_key = $2
       WHERE id = $1 RETURNING *`,
      [candidate.id, key]
    );
    res.json({ candidate: toCandidate(result.rows[0]) });
  })
);
