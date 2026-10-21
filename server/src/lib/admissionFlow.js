// The admission flow after selection, in one place (2026-10-21, "simpler admission").
//
//   1. Offer      sendOffersForBatch(): offer letters + emails. Done by the Registrar, or straight away when the
//                 institution lets the Admissions office send offers (institutions.admission_offers_need_registrar).
//   2. Accept     acceptOffer(): the candidate accepts and uploads the signed acceptance letter — in the applicant
//                 portal (portal applicants) or on their personal offer page (candidates uploaded by the Registrar).
//   3. Pay        saveReceipt(): the candidate uploads the acceptance-fee receipt, then (after it is confirmed) the
//                 school-fees receipt. Accounts confirms each one, or rejects it with a reason (rejectReceipt()).
//   4. Complete   completeIfPaid(): once BOTH fees are confirmed the admission completes by itself — the matric
//                 number is issued (admitCandidate()) — unless the institution keeps department HOD approval
//                 (institutions.admission_needs_hod_approval), in which case it goes to the HOD's queue instead.
//
// Every caller (Registrar, Accounts, HOD, the portal, the offer page) uses these functions, so the rules are the
// same everywhere. Nothing here deletes data; new columns are added with ADD COLUMN IF NOT EXISTS.
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { admissionDocuments, institutionAssets } from "./storage.js";
import { sendMail } from "./mailer.js";
import { generateOfferLetterPdf } from "./offerLetter.js";
import { assignListNumbers } from "./admissionList.js";
import { recordActivity } from "./auditLog.js";
import { nextMatricSeq, formatMatricNumber } from "./matric.js";

export function httpError(status, message, code) {
  return Object.assign(new Error(message), { status, code });
}

let schemaReady = null;
export function ensureAdmissionFlowSchema() {
  if (!schemaReady) {
    schemaReady = pool
      .query(
        `ALTER TABLE admission_candidates
           ADD COLUMN IF NOT EXISTS acceptance_receipt_key TEXT,
           ADD COLUMN IF NOT EXISTS acceptance_receipt_reference TEXT,
           ADD COLUMN IF NOT EXISTS acceptance_receipt_at TIMESTAMPTZ,
           ADD COLUMN IF NOT EXISTS acceptance_receipt_rejected TEXT,
           ADD COLUMN IF NOT EXISTS school_fees_receipt_key TEXT,
           ADD COLUMN IF NOT EXISTS school_fees_receipt_reference TEXT,
           ADD COLUMN IF NOT EXISTS school_fees_receipt_at TIMESTAMPTZ,
           ADD COLUMN IF NOT EXISTS school_fees_receipt_rejected TEXT,
           ADD COLUMN IF NOT EXISTS completion_note TEXT;
         ALTER TABLE institutions
           ADD COLUMN IF NOT EXISTS admission_offers_need_registrar BOOLEAN NOT NULL DEFAULT true,
           ADD COLUMN IF NOT EXISTS admission_needs_hod_approval BOOLEAN NOT NULL DEFAULT false;
         ALTER TABLE programmes
           ADD COLUMN IF NOT EXISTS no_entrance_test BOOLEAN NOT NULL DEFAULT false;`
      )
      .catch((err) => {
        schemaReady = null;
        throw err;
      });
  }
  return schemaReady;
}

// The per-candidate payment reference printed on the letter and quoted for both payments.
export function paymentCode(candidateId) {
  return `ADM-${String(candidateId).replace(/-/g, "").slice(0, 8).toUpperCase()}`;
}

function clientBase() {
  const configured = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";
  return (configured.split(",")[0] || "").trim().replace(/\/$/, "") || "https://your-institution-portal";
}
export const acceptUrlFor = (token) => `${clientBase()}/admission/accept/${token}`;
export const portalUrlFor = (shortName) => `${clientBase()}/apply/${encodeURIComponent(shortName || "")}`;

const money = (currency, amount) =>
  `${currency || "NGN"} ${Number(amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// ---------------------------------------------------------------------------------------------- 1. offers
async function batchContext(batchId, institutionId) {
  const r = await pool.query(
    `SELECT b.*, d.name AS department_name, d.short_code AS department_short_code, f.name AS faculty_name,
            s.name AS session_name, i.name AS institution_name, i.short_name AS institution_short,
            i.letterhead_key, i.registrar_signature_key, i.stamp_key,
            i.admission_offer_validity_days, i.admission_fee_amount, i.admission_fee_currency,
            i.admission_bank_name, i.admission_bank_account_name, i.admission_bank_account_number,
            i.admission_needs_hod_approval
     FROM admission_batches b
     JOIN departments d ON d.id = b.department_id
     JOIN faculties f ON f.id = d.faculty_id
     JOIN academic_sessions s ON s.id = b.academic_session_id
     JOIN institutions i ON i.id = b.institution_id
     WHERE b.id = $1 AND b.institution_id = $2`,
    [batchId, institutionId]
  );
  return r.rows[0] || null;
}

async function brandingFor(ctx) {
  const get = (key) => (key ? institutionAssets.downloadObject(key).catch(() => null) : null);
  const [letterheadBuffer, signatureBuffer, stampBuffer] = await Promise.all([get(ctx.letterhead_key), get(ctx.registrar_signature_key), get(ctx.stamp_key)]);
  return { letterheadBuffer, signatureBuffer, stampBuffer };
}

async function schoolFeesFor(departmentId) {
  const r = await pool.query("SELECT level, amount FROM school_fee_schedule WHERE department_id = $1", [departmentId]);
  return new Map(r.rows.map((x) => [x.level, Number(x.amount)]));
}

async function letterPdf(ctx, candidate, branding, schoolFeeByLevel, link) {
  return generateOfferLetterPdf({
    institutionName: ctx.institution_name,
    departmentName: ctx.department_name,
    facultyName: ctx.faculty_name,
    candidateName: candidate.full_name,
    level: candidate.level,
    academicSessionName: ctx.session_name,
    acceptUrl: link,
    viaPortal: !!candidate.application_id,
    hodApproval: !!ctx.admission_needs_hod_approval,
    ...branding,
    feeAmount: ctx.admission_fee_amount != null ? Number(ctx.admission_fee_amount) : null,
    feeCurrency: ctx.admission_fee_currency || "NGN",
    bankName: ctx.admission_bank_name,
    bankAccountName: ctx.admission_bank_account_name,
    bankAccountNumber: ctx.admission_bank_account_number,
    paymentCode: paymentCode(candidate.id),
    schoolFeeAmount: schoolFeeByLevel.has(candidate.level) ? schoolFeeByLevel.get(candidate.level) : null,
  });
}

/** Sends every candidate in an uploaded batch their offer (letter + email) and approves the batch. */
export async function sendOffersForBatch(batchId, { institutionId, actorStaffId, actorRole }) {
  await ensureAdmissionFlowSchema();
  const ctx = await batchContext(batchId, institutionId);
  if (!ctx) throw httpError(404, "Batch not found.");
  if (ctx.status !== "uploaded") throw httpError(400, `This batch is already ${ctx.status} — nothing to approve.`);
  const candidates = (await pool.query("SELECT * FROM admission_candidates WHERE batch_id = $1 AND status = 'uploaded'", [batchId])).rows;
  const branding = await brandingFor(ctx);
  const schoolFeeByLevel = await schoolFeesFor(ctx.department_id);
  const validityDays = ctx.admission_offer_validity_days || 21;
  const currency = ctx.admission_fee_currency || "NGN";
  let sent = 0;
  let skipped = 0;

  for (const candidate of candidates) {
    const token = crypto.randomBytes(24).toString("hex");
    const expiresAt = new Date(Date.now() + validityDays * 24 * 60 * 60 * 1000);
    const acceptUrl = acceptUrlFor(token);
    const viaPortal = !!candidate.application_id;
    const portalUrl = portalUrlFor(ctx.institution_short);
    const link = viaPortal ? portalUrl : acceptUrl;
    const code = paymentCode(candidate.id);
    const fee = ctx.admission_fee_amount != null ? money(currency, ctx.admission_fee_amount) : null;
    const school = schoolFeeByLevel.has(candidate.level) ? money(currency, schoolFeeByLevel.get(candidate.level)) : null;

    let pdf = null;
    try {
      pdf = await letterPdf(ctx, candidate, branding, schoolFeeByLevel, link);
    } catch (err) {
      console.error(`Offer-letter PDF generation failed for ${candidate.email}:`, err.message);
    }

    const bank =
      (ctx.admission_bank_name ? `\nBank: ${ctx.admission_bank_name}` : "") +
      (ctx.admission_bank_account_name ? `\nAccount name: ${ctx.admission_bank_account_name}` : "") +
      (ctx.admission_bank_account_number ? `\nAccount number: ${ctx.admission_bank_account_number}` : "");
    const steps =
      `\n\nWhat to do next:` +
      (viaPortal
        ? `\n1. Sign in to your applicant portal: ${portalUrl}\n   Open "Admission status", accept your offer and upload your signed acceptance letter.`
        : `\n1. Open your offer page: ${acceptUrl}\n   Accept your offer and upload your signed acceptance letter.`) +
      `\n2. Pay the acceptance fee${fee ? ` (${fee})` : ""} and upload the receipt on the same page.` +
      `\n3. When the acceptance fee is confirmed, pay your school fees${school ? ` (${school})` : ""} and upload that receipt.` +
      `\nOnce both payments are confirmed, your admission is completed and your matric number is emailed to you.` +
      (fee || school ? `\n\nPayment details${bank}\nPayment reference (quote it for both payments): ${code}` : "") +
      `\n\nThis offer must be accepted within ${validityDays} days.` +
      (viaPortal ? `\n\nYour personal offer page also works without signing in: ${acceptUrl}` : "");
    const html =
      `<p>Dear ${candidate.full_name},</p>` +
      `<p>Congratulations! You have been offered admission into the <strong>${ctx.department_name}</strong> department for the <strong>${ctx.session_name}</strong> session.</p>` +
      `<p><strong>What to do next:</strong></p><ol>` +
      (viaPortal
        ? `<li><a href="${portalUrl}">Sign in to your applicant portal</a>, open <em>Admission status</em>, accept your offer and upload your signed acceptance letter.</li>`
        : `<li><a href="${acceptUrl}">Open your offer page</a>, accept your offer and upload your signed acceptance letter.</li>`) +
      `<li>Pay the acceptance fee${fee ? ` (<strong>${fee}</strong>)` : ""} and upload the receipt on the same page.</li>` +
      `<li>When the acceptance fee is confirmed, pay your school fees${school ? ` (<strong>${school}</strong>)` : ""} and upload that receipt.</li></ol>` +
      `<p>Once both payments are confirmed, your admission is completed and your matric number is emailed to you.</p>` +
      (fee || school
        ? `<p><strong>Payment details</strong><br>${bank.slice(1).replace(/\n/g, "<br>")}${bank ? "<br>" : ""}Payment reference (quote it for both payments): <strong>${code}</strong></p>`
        : "") +
      `<p>This offer must be accepted within ${validityDays} days.</p>` +
      (viaPortal ? `<p style="color:#666;font-size:13px">Your <a href="${acceptUrl}">personal offer page</a> also works without signing in.</p>` : "");

    const ok = await sendMail({
      to: candidate.email,
      subject: `Congratulations — your offer of admission to ${ctx.institution_name}`,
      text:
        `Dear ${candidate.full_name},\n\nCongratulations! You have been offered admission into the ${ctx.department_name} department for the ${ctx.session_name} session.` +
        steps,
      html,
      attachments: pdf ? [{ filename: "offer-letter.pdf", content: pdf }] : undefined,
    }).catch(() => false);
    if (ok) sent++;
    else skipped++;

    await pool.query(
      `UPDATE admission_candidates SET status = 'offer_sent', accept_token = $2, accept_token_expires_at = $3, offer_sent_at = now() WHERE id = $1`,
      [candidate.id, token, expiresAt]
    );
  }

  await pool.query("UPDATE admission_batches SET status = 'approved', decided_by = $2, decided_at = now() WHERE id = $1", [batchId, actorStaffId]);
  await assignListNumbers(batchId).catch((err) => console.error("Admission list numbering failed:", err.message));
  await recordActivity({
    institutionId,
    actorStaffId,
    actorRole,
    action: "admission.batch_approve",
    entityType: "admission_batch",
    entityId: batchId,
    before: { status: "uploaded" },
    after: { status: "approved", candidateCount: candidates.length },
  });
  return { candidateCount: candidates.length, emailsSent: sent, emailsSkipped: skipped };
}

/** The offer letter again (portal "Download offer letter"), built from the same details as the emailed one. */
export async function offerLetterForCandidate(candidate) {
  const ctx = await batchContext(candidate.batch_id, candidate.institution_id);
  if (!ctx) throw httpError(404, "Offer not found.");
  const link = candidate.application_id ? portalUrlFor(ctx.institution_short) : acceptUrlFor(candidate.accept_token || "");
  return letterPdf(ctx, candidate, await brandingFor(ctx), await schoolFeesFor(ctx.department_id), link);
}

// ---------------------------------------------------------------------------------------------- 2. accept
/** Accepts an offer with the signed acceptance letter (portal or offer page). */
export async function acceptOffer(candidate, file) {
  await ensureAdmissionFlowSchema();
  if (!file) throw httpError(400, "Upload your signed acceptance letter.");
  if (candidate.status !== "offer_sent") throw httpError(400, candidate.status === "accepted" ? "You've already accepted this offer." : "This offer is no longer active.");
  if (candidate.accept_token_expires_at && new Date(candidate.accept_token_expires_at) < new Date()) {
    throw httpError(400, "The time to accept this offer has passed — contact the admissions office.");
  }
  const ext = (file.originalname.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
  const key = `${candidate.institution_id}/${candidate.id}-acceptance.${ext}`;
  await admissionDocuments.uploadBuffer(key, file.buffer, file.mimetype);
  const r = await pool.query(
    `UPDATE admission_candidates SET status = 'accepted', accepted_at = now(), acceptance_scan_key = $2 WHERE id = $1 AND status = 'offer_sent' RETURNING *`,
    [candidate.id, key]
  );
  if (!r.rowCount) throw httpError(409, "This offer changed just now — refresh the page.");
  return r.rows[0];
}

// ---------------------------------------------------------------------------------------------- 3. pay
const RECEIPTS = {
  acceptance: { key: "acceptance_receipt_key", ref: "acceptance_receipt_reference", at: "acceptance_receipt_at", rejected: "acceptance_receipt_rejected", confirmed: "payment_confirmed", label: "acceptance fee" },
  school: { key: "school_fees_receipt_key", ref: "school_fees_receipt_reference", at: "school_fees_receipt_at", rejected: "school_fees_receipt_rejected", confirmed: "school_fees_confirmed", label: "school fees" },
};
export const RECEIPT_KINDS = Object.keys(RECEIPTS);

/** The candidate's payment receipt (acceptance fee, then school fees) for Accounts to check. */
export async function saveReceipt(candidate, kind, file, reference) {
  await ensureAdmissionFlowSchema();
  const k = RECEIPTS[kind];
  if (!k) throw httpError(400, "Unknown payment.");
  if (!file) throw httpError(400, "Choose the receipt file (PDF or photo).");
  if (candidate.status === "offer_sent") throw httpError(400, "Accept your offer first.");
  if (candidate.status !== "accepted") throw httpError(400, "Payments are closed for this offer.");
  if (candidate[k.confirmed]) throw httpError(400, `Your ${k.label} is already confirmed.`);
  if (kind === "school" && !candidate.payment_confirmed) throw httpError(400, "Pay your school fees after your acceptance fee is confirmed.");
  const ext = (file.originalname.split(".").pop() || "pdf").toLowerCase().replace(/[^a-z0-9]/g, "") || "pdf";
  const key = `${candidate.institution_id}/${candidate.id}-${kind}-receipt-${Date.now()}.${ext}`;
  await admissionDocuments.uploadBuffer(key, file.buffer, file.mimetype);
  const ref = String(reference || "").trim().slice(0, 120) || null;
  const r = await pool.query(
    `UPDATE admission_candidates SET ${k.key} = $2, ${k.ref} = $3, ${k.at} = now(), ${k.rejected} = NULL WHERE id = $1 RETURNING *`,
    [candidate.id, key, ref]
  );
  return r.rows[0];
}

/** Accounts could not match a receipt: the candidate sees the reason and uploads a new one. */
export async function rejectReceipt(candidateId, kind, reason, { institutionId, actorStaffId }) {
  await ensureAdmissionFlowSchema();
  const k = RECEIPTS[kind];
  if (!k) throw httpError(400, "Unknown payment.");
  const why = String(reason || "").trim().slice(0, 300);
  if (!why) throw httpError(400, "Say why the receipt can't be accepted, so the candidate can fix it.");
  const r = await pool.query(
    `UPDATE admission_candidates c SET ${k.rejected} = $2 WHERE c.id = $1 AND c.institution_id = $3 AND c.status = 'accepted' AND NOT c.${k.confirmed}
     RETURNING c.*, (SELECT short_name FROM institutions WHERE id = c.institution_id) AS institution_short`,
    [candidateId, why, institutionId]
  );
  if (!r.rowCount) throw httpError(404, "Candidate not found, or this payment is already confirmed.");
  const c = r.rows[0];
  const where = c.application_id ? `your applicant portal (${portalUrlFor(c.institution_short)}), Admission status` : `your offer page (${acceptUrlFor(c.accept_token || "")})`;
  await sendMail({
    to: c.email,
    subject: `Your ${k.label} receipt could not be accepted`,
    text: `Dear ${c.full_name},\n\nThe Accounts office could not confirm your ${k.label} receipt: ${why}\n\nPlease upload a correct receipt on ${where}.`,
    html: `<p>Dear ${c.full_name},</p><p>The Accounts office could not confirm your ${k.label} receipt: <strong>${why}</strong></p><p>Please upload a correct receipt on ${where}.</p>`,
  }).catch(() => false);
  await recordActivity({
    institutionId,
    actorStaffId,
    actorRole: "accounts",
    action: `admission.${kind}_receipt_reject`,
    entityType: "admission_candidate",
    entityId: c.id,
    after: { rejected: why },
  });
  return c;
}

// ---------------------------------------------------------------------------------------------- 4. complete
/**
 * Issues the matric number and creates the student record (the moment a candidate becomes a student).
 * From the HOD queue (forwarded_to_hod) or automatically (accepted, both fees confirmed).
 */
export async function admitCandidate(candidateId, { institutionId, actorStaffId, actorRole }) {
  await ensureAdmissionFlowSchema();
  const c = (
    await pool.query(
      `SELECT c.*, d.short_code AS department_short_code
       FROM admission_candidates c JOIN departments d ON d.id = c.department_id
       WHERE c.id = $1 AND c.institution_id = $2`,
      [candidateId, institutionId]
    )
  ).rows[0];
  if (!c) throw httpError(404, "Candidate not found.");
  const ready = c.status === "forwarded_to_hod" || (c.status === "accepted" && c.payment_confirmed && c.school_fees_confirmed);
  if (!ready) throw httpError(400, "This candidate has not accepted and paid both fees yet.");
  const institution = (await pool.query("SELECT * FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!institution.matric_prefix) {
    throw httpError(
      400,
      "No matric number pattern is set yet — Institution admin must set it (Institution admin → Matric number pattern). The admission completes as soon as it is set.",
      "no_matric_pattern"
    );
  }
  const admissionYear = new Date().getFullYear();
  const client = await pool.connect();
  let matricNumber;
  let student;
  let updated;
  try {
    await client.query("BEGIN");
    const lock = await client.query("SELECT status FROM admission_candidates WHERE id = $1 FOR UPDATE", [c.id]);
    if (lock.rows[0].status === "admitted") throw httpError(409, "Already admitted.");
    const seq = await nextMatricSeq(client, { institutionId, departmentId: c.department_id, admissionYear });
    matricNumber = formatMatricNumber(institution, c.department_short_code, admissionYear, seq);
    student = (
      await client.query(
        `INSERT INTO students (institution_id, matric_number, full_name, email, department_id, current_level, programme_id)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
        [institutionId, matricNumber, c.full_name, c.email, c.department_id, c.level, c.programme_id || null]
      )
    ).rows[0];
    updated = (
      await client.query(
        `UPDATE admission_candidates SET status = 'admitted', admitted_at = now(), admitted_by = $2, matric_number = $3, student_id = $4, completion_note = NULL
         WHERE id = $1 RETURNING *`,
        [c.id, actorStaffId || null, matricNumber, student.id]
      )
    ).rows[0];
    // First semester registration is confirmed by itself: the school fees were just paid to get here.
    const current = await client.query("SELECT id, current_term FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1", [institutionId]);
    if (current.rowCount && current.rows[0].current_term) {
      await client.query(
        `INSERT INTO semester_registrations (institution_id, student_id, matric_number, academic_session_id, term, status, exempted, payment_reference, confirmed_by, confirmed_at, from_admission)
         VALUES ($1,$2,$3,$4,$5,'confirmed',false,$6,$7,now(),true)
         ON CONFLICT (student_id, academic_session_id, term) DO NOTHING`,
        [institutionId, student.id, matricNumber, current.rows[0].id, current.rows[0].current_term, c.school_fees_reference || c.payment_reference, actorStaffId || null]
      );
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  const byHod = actorRole === "hod";
  await sendMail({
    to: c.email,
    subject: `Welcome to ${institution.name} — you're admitted!`,
    text:
      `Dear ${c.full_name},\n\nWelcome! ${byHod ? "Your department has approved your admission." : "Your fees are confirmed and your admission is complete."}\n\n` +
      `Your matric number is: ${matricNumber}\n\nSign in to the student portal with this matric number to register your courses.`,
    html:
      `<p>Dear ${c.full_name},</p><p>Welcome! ${byHod ? "Your department has approved your admission." : "Your fees are confirmed and your admission is complete."}</p>` +
      `<p>Your matric number is: <strong>${matricNumber}</strong></p><p>Sign in to the student portal with this matric number to register your courses.</p>`,
  }).catch(() => false);
  await recordActivity({
    institutionId,
    actorStaffId: actorStaffId || null,
    actorRole: actorRole || "system",
    action: byHod ? "admission.approve" : "admission.complete",
    entityType: "admission_candidate",
    entityId: c.id,
    matricNumber,
    before: { status: c.status },
    after: { status: "admitted", matric_number: matricNumber },
  });
  return { candidate: updated, student, matricNumber };
}

/**
 * After a payment is confirmed: when both fees are confirmed, complete the admission (matric number) — or send
 * it to the department HOD when the institution keeps HOD approval. Never throws for "not ready yet"; returns
 * what happened so the caller can tell the person.
 */
export async function completeIfPaid(candidateId, { institutionId, actorStaffId, actorRole }) {
  await ensureAdmissionFlowSchema();
  const c = (
    await pool.query(
      `SELECT c.*, i.admission_needs_hod_approval FROM admission_candidates c JOIN institutions i ON i.id = c.institution_id
       WHERE c.id = $1 AND c.institution_id = $2`,
      [candidateId, institutionId]
    )
  ).rows[0];
  if (!c || c.status !== "accepted" || !c.payment_confirmed || !c.school_fees_confirmed) return { done: false };
  if (c.admission_needs_hod_approval) {
    await pool.query(
      `UPDATE admission_candidates SET status = 'forwarded_to_hod', forwarded_at = now(), forwarded_by = $2 WHERE id = $1 AND status = 'accepted'`,
      [c.id, actorStaffId || null]
    );
    return { done: true, forwarded: true, message: "Both fees confirmed — sent to the department HOD for approval." };
  }
  try {
    const { matricNumber } = await admitCandidate(c.id, { institutionId, actorStaffId, actorRole });
    return { done: true, admitted: true, matricNumber, message: `Both fees confirmed — admitted, matric number ${matricNumber}.` };
  } catch (err) {
    if (err.code === "no_matric_pattern" || err.status === 409) {
      await pool.query("UPDATE admission_candidates SET completion_note = $2 WHERE id = $1", [c.id, err.message]);
      return { done: false, pending: err.message };
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------------------------- views
/** Everything the candidate (portal or offer page) or Accounts needs about one candidate's offer and fees. */
export const CANDIDATE_FULL_SQL = `
  SELECT c.*, d.name AS department_name, f.name AS faculty_name, s.name AS session_name, p.name AS programme_name,
         i.name AS institution_name, i.short_name AS institution_short,
         i.admission_fee_amount, i.admission_fee_currency, i.admission_bank_name,
         i.admission_bank_account_name, i.admission_bank_account_number, i.admission_needs_hod_approval,
         sfs.amount AS expected_school_fee_amount
  FROM admission_candidates c
  JOIN departments d ON d.id = c.department_id
  JOIN faculties f ON f.id = d.faculty_id
  JOIN academic_sessions s ON s.id = c.academic_session_id
  JOIN institutions i ON i.id = c.institution_id
  LEFT JOIN programmes p ON p.id = c.programme_id
  LEFT JOIN school_fee_schedule sfs ON sfs.department_id = c.department_id AND sfs.level = c.level`;

function receiptView(row, kind, urls) {
  const k = RECEIPTS[kind];
  return {
    confirmed: !!row[k.confirmed],
    confirmedAt: kind === "acceptance" ? row.payment_confirmed_at : row.school_fees_confirmed_at,
    receiptUploaded: !!row[k.key],
    receiptAt: row[k.at] || null,
    receiptReference: row[k.ref] || null,
    receiptUrl: urls && row[k.key] ? urls[row[k.key]] || null : null,
    rejectedReason: row[k.rejected] || null,
  };
}

/** The offer and fees, as the candidate sees them (and Accounts, with receipt links). */
export async function offerView(row, { withReceiptLinks = false } = {}) {
  let urls = null;
  if (withReceiptLinks) {
    const keys = [row.acceptance_receipt_key, row.school_fees_receipt_key, row.acceptance_scan_key].filter(Boolean);
    try {
      urls = keys.length ? await admissionDocuments.signedUrls(keys) : {};
    } catch {
      urls = {};
    }
  }
  const currency = row.admission_fee_currency || "NGN";
  return {
    id: row.id,
    status: row.status,
    fullName: row.full_name,
    email: row.email,
    level: row.level,
    departmentName: row.department_name,
    facultyName: row.faculty_name,
    programmeName: row.programme_name || null,
    sessionName: row.session_name,
    institutionName: row.institution_name,
    acceptBy: row.accept_token_expires_at,
    acceptedAt: row.accepted_at,
    acceptanceLetterUrl: urls && row.acceptance_scan_key ? urls[row.acceptance_scan_key] || null : null,
    matricNumber: row.matric_number || null,
    admittedAt: row.admitted_at || null,
    hodApproval: !!row.admission_needs_hod_approval,
    completionNote: row.completion_note || null,
    fees: {
      currency,
      paymentCode: paymentCode(row.id),
      bank: { bankName: row.admission_bank_name, accountName: row.admission_bank_account_name, accountNumber: row.admission_bank_account_number },
      acceptanceFee: { amount: row.admission_fee_amount != null ? Number(row.admission_fee_amount) : null, ...receiptView(row, "acceptance", urls) },
      schoolFees: { amount: row.expected_school_fee_amount != null ? Number(row.expected_school_fee_amount) : null, ...receiptView(row, "school", urls) },
    },
  };
}
