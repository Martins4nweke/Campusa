// Admission pipeline (see PLATFORM_BLUEPRINT.md §3, DECISIONS.md
// "Phase 5"; simplified 2026-10-21 — see lib/admissionFlow.js, which now holds
// the shared steps: offers, accepting, receipts and completing the admission).
// Today's chain: offers (Registrar, or the Admissions office if allowed) ->
// candidate accepts and uploads receipts (portal or offer page) -> Accounts
// confirms both fees -> the matric number is issued automatically (or the
// department HOD approves, if the institution keeps that step).
// Original description, kept for history:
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
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireRegistrar, requireAccounts } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { parseTableFile } from "../lib/parseTable.js";
import { recordActivity } from "../lib/auditLog.js";
import {
  ensureAdmissionFlowSchema,
  paymentCode as admissionPaymentCode,
  sendOffersForBatch,
  acceptOffer,
  saveReceipt,
  rejectReceipt,
  completeIfPaid,
  offerView,
  CANDIDATE_FULL_SQL,
  RECEIPT_KINDS,
} from "../lib/admissionFlow.js";

export const admissionRouter = Router();

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

// Was a hardcoded constant (21 days); now each institution sets its own
// via Institution admin -> Settings -> admissionOfferValidityDays
// (institutions.admission_offer_validity_days, default 21 — see
// schema.sql and DECISIONS.md). Read per-batch below, not module-level,
// since it can differ institution to institution and can change at any
// time.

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
    // Receipts the candidate uploaded (2026-10-21) and why an admission is still waiting, if it is.
    acceptanceReceiptUploaded: !!row.acceptance_receipt_key,
    acceptanceReceiptRejected: row.acceptance_receipt_rejected || null,
    schoolFeesReceiptUploaded: !!row.school_fees_receipt_key,
    schoolFeesReceiptRejected: row.school_fees_receipt_rejected || null,
    completionNote: row.completion_note || null,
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
    try {
      const r = await sendOffersForBatch(req.params.id, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "registrar" });
      res.json({ approved: true, ...r });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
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

// "Complete admission" (was "forward to HOD"): normally the admission completes by itself when Accounts
// confirms the second fee. This button is for anyone who was waiting (for example, the matric number
// pattern was not set yet): it completes the admission now — matric number, or the HOD's queue when the
// institution keeps HOD approval. Same path as automatic completion (lib/admissionFlow.js completeIfPaid).
admissionRouter.patch(
  "/registrar/admission/candidates/:id/forward",
  ah(async (req, res) => {
    const r = await completeIfPaid(req.params.id, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "registrar" });
    if (!r.done) return res.status(400).json({ error: r.pending || "This candidate has not accepted and paid both fees yet." });
    const row = (await pool.query("SELECT * FROM admission_candidates WHERE id = $1", [req.params.id])).rows[0];
    res.json({ candidate: toCandidate(row), completion: r });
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
admissionRouter.use("/accounts/admission", (_req, _res, next) => ensureAdmissionFlowSchema().then(() => next(), next));

admissionRouter.get(
  "/accounts/admission/candidates",
  ah(async (req, res) => {
    const { departmentId } = req.query;
    const result = await pool.query(
      `${CANDIDATE_FULL_SQL}
       WHERE c.institution_id = $1 AND c.status = 'accepted'
         AND ($2::uuid IS NULL OR c.department_id = $2)
       ORDER BY c.accepted_at`,
      [req.staff.institutionId, departmentId || null]
    );
    const candidates = await Promise.all(
      result.rows.map(async (r) => ({ ...toCandidate(r), departmentName: r.department_name, sessionName: r.session_name, offer: await offerView(r, { withReceiptLinks: true }) }))
    );
    res.json({ candidates });
  })
);

// A receipt that can't be matched: the candidate sees the reason (portal or offer page, and by email) and uploads
// a new one. kind: acceptance | school.
admissionRouter.patch(
  "/accounts/admission/candidates/:id/receipt/:kind/reject",
  ah(async (req, res) => {
    if (!RECEIPT_KINDS.includes(req.params.kind)) return res.status(400).json({ error: "Unknown payment." });
    try {
      const row = await rejectReceipt(req.params.id, req.params.kind, req.body?.reason, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId });
      res.json({ candidate: toCandidate(row) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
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
    if (paid) await pool.query("UPDATE admission_candidates SET acceptance_receipt_rejected = NULL WHERE id = $1", [result.rows[0].id]);
    const completion = paid ? await completeIfPaid(result.rows[0].id, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "accounts" }) : { done: false };
    const row = (await pool.query("SELECT * FROM admission_candidates WHERE id = $1", [result.rows[0].id])).rows[0];
    res.json({ candidate: toCandidate(row), completion });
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
        return res.status(400).json({ error: "Confirm the acceptance fee before confirming school fees." });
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
    // Both fees confirmed: the admission completes now (matric number), or goes to the HOD if the institution keeps that.
    if (paid) await pool.query("UPDATE admission_candidates SET school_fees_receipt_rejected = NULL WHERE id = $1", [result.rows[0].id]);
    const completion = paid ? await completeIfPaid(result.rows[0].id, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "accounts" }) : { done: false };
    const row = (await pool.query("SELECT * FROM admission_candidates WHERE id = $1", [result.rows[0].id])).rows[0];
    res.json({ candidate: toCandidate(row), completion });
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
// The candidate's personal offer page (no sign-in: the link is the key). Candidates who applied through the
// applicant portal do the same there; this page is for everyone, including candidates the Registrar uploaded.
// After accepting, the page stays open for the fees, even past the acceptance deadline.
async function candidateByToken(token) {
  await ensureAdmissionFlowSchema();
  const r = await pool.query(`${CANDIDATE_FULL_SQL} WHERE c.accept_token = $1`, [token]);
  return r.rows[0] || null;
}
function tokenProblem(row) {
  if (!row) return [404, "Offer not found — check your link."];
  if (row.status === "uploaded" || row.status === "withdrawn") return [400, "This offer is no longer active."];
  if (row.status === "offer_sent" && row.accept_token_expires_at && new Date(row.accept_token_expires_at) < new Date()) {
    return [400, "The time to accept this offer has passed — contact the admissions office."];
  }
  return null;
}

admissionRouter.get(
  "/admission/offer/:token",
  ah(async (req, res) => {
    const row = await candidateByToken(req.params.token);
    const problem = tokenProblem(row);
    if (problem) return res.status(problem[0]).json({ error: problem[1] });
    const view = await offerView(row);
    // Older page versions read the currency on each fee.
    view.fees.acceptanceFee.currency = view.fees.currency;
    view.fees.schoolFees.currency = view.fees.currency;
    res.json({ candidate: view });
  })
);

admissionRouter.post(
  "/admission/offer/:token/accept",
  upload.single("file"),
  ah(async (req, res) => {
    const row = await candidateByToken(req.params.token);
    const problem = tokenProblem(row);
    if (problem) return res.status(problem[0]).json({ error: problem[1] });
    try {
      const updated = await acceptOffer(row, req.file);
      res.json({ candidate: toCandidate(updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);

// Payment receipts from the offer page: kind = acceptance (first) | school (after the acceptance fee is confirmed).
admissionRouter.post(
  "/admission/offer/:token/receipt/:kind",
  upload.single("file"),
  ah(async (req, res) => {
    if (!RECEIPT_KINDS.includes(req.params.kind)) return res.status(400).json({ error: "Unknown payment." });
    const row = await candidateByToken(req.params.token);
    const problem = tokenProblem(row);
    if (problem) return res.status(problem[0]).json({ error: problem[1] });
    try {
      const updated = await saveReceipt(row, req.params.kind, req.file, req.body?.reference);
      res.json({ candidate: toCandidate(updated) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);
