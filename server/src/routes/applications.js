// Applications for admission — applicant side (2026-09-29). See
// schema.sql's "Applications for admission" comment for the decisions.
//
//   Public (no login), per institution short name:
//     GET  /apply/:short/info            programmes open for applications + fees + lists
//     POST /apply/:short/register        create applicant account
//     POST /apply/:short/login
//     POST /apply/:short/forgot-password
//     POST /apply/reset-password
//     POST /apply/verify-email
//   Applicant (signed in):
//     GET  /applicant/me                 account + application + document links
//     POST /applicant/resend-verification
//     PUT  /applicant/application        save draft
//     POST /applicant/application/documents/:slot   upload a document / receipt
//     POST /applicant/application/submit
//
// This router is mounted with the PUBLIC routers in index.js (before any
// router that gates every request with requireStaff), and its applicant
// half is path-scoped to /applicant.

import { Router } from "express";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import multer from "multer";
import { pool } from "../db/pool.js";
import { signApplicantToken, requireApplicant } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments, institutionAssets } from "../lib/storage.js";
import { loadOnlineScores, examIdFor, effectiveEntranceScore } from "../lib/entranceScores.js";
import { logoPath } from "./logo.js";
import { loadLiveAdverts } from "./programmeAdverts.js";
import { DEGREE_CLASSES, DEGREE_CLASS_KEYS, cleanReferees, missingForPostgrad } from "../lib/postgradAdmission.js";
import { feeForLevel } from "../lib/applicationFee.js";
import { autoRoster } from "../lib/entranceRoster.js";
import { storedResetToken, resetTokenLookup } from "../lib/tokenHash.js";
import { issueSessionToken, secondDeviceBlock } from "../lib/sessionAccess.js";
import { sendMail, isMailerConfigured } from "../lib/mailer.js";
import { ensureAdmissionFlowSchema, acceptOffer, saveReceipt, offerView, offerLetterForCandidate, CANDIDATE_FULL_SQL, RECEIPT_KINDS } from "../lib/admissionFlow.js";
import {

  admissionLists,
  WAEC_SUBJECTS,
  JAMB_SUBJECTS,
  JAMB_ENGLISH,
  WAEC_GRADES,
  NIGERIAN_STATES,
  GENDERS,
} from "../lib/admissionLists.js";


// A DATE column comes back from pg as local midnight; format it from its
// local parts (toISOString() would shift it to UTC and can show the day
// before).
function dateOnly(d) {
  if (!d) return null;
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export const applicationsRouter = Router();

const MIN_PASSWORD_LENGTH = 8;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

function clientBase() {
  const configured = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";
  return ((configured.split(",")[0] || "").trim().replace(/\/$/, "")) || "https://your-institution-portal";
}

async function loadInstitutionByShortName(shortName) {
  const r = await pool.query("SELECT * FROM institutions WHERE lower(short_name) = lower($1)", [String(shortName || "").trim()]);
  return r.rows[0] || null;
}

// Applications are open only when switched on, a session is chosen, and
// the closing date (if any) hasn't passed.
export function applicationsAreOpen(inst) {
  if (!inst || !inst.applications_open || !inst.application_session_id) return false;
  if (inst.application_close_date) {
    const close = new Date(inst.application_close_date);
    close.setHours(23, 59, 59, 999);
    if (Date.now() > close.getTime()) return false;
  }
  return true;
}

async function loadProgrammesForApplicants(institutionId) {
  const r = await pool.query(
    `SELECT p.id, p.name, p.degree_awarded, p.duration_years, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff,
            d.id AS department_id, d.name AS department_name, f.name AS faculty_name,
            sfs.amount AS school_fee,
            COALESCE(array_agg(rs.subject ORDER BY rs.subject) FILTER (WHERE rs.exam = 'waec'), '{}') AS waec_subjects,
            COALESCE(array_agg(rs.subject ORDER BY rs.subject) FILTER (WHERE rs.exam = 'jamb'), '{}') AS jamb_subjects
     FROM programmes p
     JOIN departments d ON d.id = p.department_id
     LEFT JOIN faculties f ON f.id = d.faculty_id
     LEFT JOIN school_fee_schedule sfs ON sfs.department_id = d.id AND sfs.level = 100
     LEFT JOIN programme_required_subjects rs ON rs.programme_id = p.id
     WHERE p.institution_id = $1 AND p.accepting_applications
     GROUP BY p.id, d.id, f.name, sfs.amount
     ORDER BY f.name NULLS LAST, d.name, p.name`,
    [institutionId]
  );
  return r.rows.map((p) => ({
    id: p.id,
    name: p.name,
    degreeAwarded: p.degree_awarded || p.name,
    durationYears: p.duration_years,
    level: p.level,
    minDegreeClass: p.min_degree_class,
    minCgpa: p.min_cgpa != null ? Number(p.min_cgpa) : null,
    minCgpaScale: p.min_cgpa_scale || 5,
    departmentName: p.department_name,
    facultyName: p.faculty_name,
    schoolFee: p.school_fee != null ? Number(p.school_fee) : null,
    requiredWaecSubjects: p.waec_subjects,
    requiredJambSubjects: sortJamb(p.jamb_subjects),
  }));
}

function sortJamb(list) {
  // Use of English first, as JAMB lists it.
  return [...(list || [])].sort((a, b) => (a === JAMB_ENGLISH ? -1 : b === JAMB_ENGLISH ? 1 : a.localeCompare(b)));
}

// ---------------------------------------------------------------------
// Public
// ---------------------------------------------------------------------
applicationsRouter.get(
  "/apply/:short/info",
  ah(async (req, res) => {
    const inst = await loadInstitutionByShortName(req.params.short);
    if (!inst) return res.status(404).json({ error: "We couldn't find that university." });
    // Everything in parallel; the logo link (a call out to file storage)
    // is cached and capped so a slow storage response can't hold the page.
    const [session, programmes, adverts] = await Promise.all([
      inst.application_session_id
        ? pool.query("SELECT name FROM academic_sessions WHERE id = $1", [inst.application_session_id]).then((r) => r.rows[0] || null)
        : null,
      loadProgrammesForApplicants(inst.id),
      loadLiveAdverts(inst.id).catch(() => []),
    ]);
    res.json({
      institution: { name: inst.name, shortName: inst.short_name, logoUrl: null, logoPath: logoPath(inst.id, inst.logo_key) },
      theme: inst.portal_theme || "crimson",
      contact: {
        phone: inst.admission_contact_phone || null,
        email: inst.admission_contact_email || null,
        address: inst.admission_contact_address || null,
      },
      applicationsOpen: applicationsAreOpen(inst),
      sessionName: session?.name || null,
      closeDate: inst.application_close_date,
      applicationFee: inst.application_fee_amount != null ? Number(inst.application_fee_amount) : null,
      applicationFeePostgraduate: inst.application_fee_pg_amount != null ? Number(inst.application_fee_pg_amount) : null,
      currency: inst.admission_fee_currency || "NGN",
      bank: {
        name: inst.admission_bank_name || null,
        accountName: inst.admission_bank_account_name || null,
        accountNumber: inst.admission_bank_account_number || null,
      },
      programmes,
      adverts,
      lists: { ...admissionLists(), degreeClasses: DEGREE_CLASSES },
    });
  })
);

function normaliseEmail(email) {
  return String(email || "").trim().toLowerCase();
}

function looksLikeEmail(email) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}

async function sendVerificationEmail(applicant, institutionName) {
  if (!isMailerConfigured()) return false;
  const url = `${clientBase()}/apply/verify/${applicant.verify_token}`;
  return sendMail({
    to: applicant.email,
    subject: `Confirm your email — ${institutionName} admission portal`,
    text: `Welcome to the ${institutionName} admission portal.\n\nConfirm your email address here: ${url}\n\nIf you didn't create this account, you can ignore this email.`,
    html: `<p>Welcome to the ${institutionName} admission portal.</p><p><a href="${url}">Confirm your email address</a></p><p>If you didn't create this account, you can ignore this email.</p>`,
  });
}

function applicantPayload(a) {
  return { id: a.id, email: a.email, emailVerified: !!a.email_verified_at };
}

applicationsRouter.post(
  "/apply/:short/register",
  ah(async (req, res) => {
    const inst = await loadInstitutionByShortName(req.params.short);
    if (!inst) return res.status(404).json({ error: "We couldn't find that university." });
    if (!applicationsAreOpen(inst)) return res.status(400).json({ error: "Applications are not open at the moment." });
    const email = normaliseEmail(req.body?.email);
    const password = String(req.body?.password || "");
    if (!looksLikeEmail(email)) return res.status(400).json({ error: "Enter a valid email address." });
    if (password.length < MIN_PASSWORD_LENGTH) return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });

    const existing = await pool.query("SELECT id FROM applicants WHERE institution_id = $1 AND email = $2", [inst.id, email]);
    if (existing.rowCount) return res.status(409).json({ error: "An account with that email already exists — sign in instead." });

    const passwordHash = await bcrypt.hash(password, 10);
    const verifyToken = crypto.randomBytes(24).toString("hex");
    // No email service configured (e.g. local testing) -> nothing could
    // ever verify the address, so treat it as verified rather than lock
    // every applicant out of submitting.
    const autoVerified = !isMailerConfigured();
    const r = await pool.query(
      `INSERT INTO applicants (institution_id, email, password_hash, verify_token, email_verified_at)
       VALUES ($1, $2, $3, $4, $5) RETURNING *`,
      [inst.id, email, passwordHash, autoVerified ? null : verifyToken, autoVerified ? new Date() : null]
    );
    const applicant = r.rows[0];
    let verificationSent = false;
    if (!autoVerified) {
      try {
        verificationSent = await sendVerificationEmail(applicant, inst.name);
      } catch (err) {
        console.error("Applicant verification email failed:", err.message);
      }
    }
    res.status(201).json({ token: signApplicantToken(applicant), applicant: applicantPayload(applicant), verificationSent });
  })
);

applicationsRouter.post(
  "/apply/:short/login",
  ah(async (req, res) => {
    const inst = await loadInstitutionByShortName(req.params.short);
    if (!inst) return res.status(404).json({ error: "We couldn't find that university." });
    const email = normaliseEmail(req.body?.email);
    const r = await pool.query("SELECT * FROM applicants WHERE institution_id = $1 AND email = $2", [inst.id, email]);
    const applicant = r.rows[0];
    const ok = applicant && (await bcrypt.compare(String(req.body?.password || ""), applicant.password_hash));
    if (!ok) return res.status(401).json({ error: "Wrong email or password." });
    res.json({ token: signApplicantToken(applicant), applicant: applicantPayload(applicant) });
  })
);

applicationsRouter.post(
  "/apply/verify-email",
  ah(async (req, res) => {
    const token = String(req.body?.token || "");
    if (!token) return res.status(400).json({ error: "Missing verification link." });
    const r = await pool.query(
      "UPDATE applicants SET email_verified_at = now(), verify_token = NULL WHERE verify_token = $1 RETURNING *",
      [token]
    );
    if (!r.rowCount) return res.status(400).json({ error: "That link is invalid or has already been used." });
    const inst = (await pool.query("SELECT short_name FROM institutions WHERE id = $1", [r.rows[0].institution_id])).rows[0];
    res.json({ ok: true, institutionShort: inst?.short_name || null });
  })
);

applicationsRouter.post(
  "/apply/:short/forgot-password",
  ah(async (req, res) => {
    const generic = { message: "If an account exists for that email, we've sent a password reset link." };
    const inst = await loadInstitutionByShortName(req.params.short);
    if (!inst) return res.json(generic);
    const email = normaliseEmail(req.body?.email);
    const r = await pool.query("SELECT * FROM applicants WHERE institution_id = $1 AND email = $2", [inst.id, email]);
    const applicant = r.rows[0];
    if (!applicant) return res.json(generic);
    const token = crypto.randomBytes(24).toString("hex");
    await pool.query("UPDATE applicants SET reset_token = $1, reset_token_expires_at = $2 WHERE id = $3", [
      storedResetToken(token),
      new Date(Date.now() + RESET_TOKEN_TTL_MS),
      applicant.id,
    ]);
    const url = `${clientBase()}/apply/reset/${token}`;
    await sendMail({
      to: applicant.email,
      subject: `Reset your ${inst.name} admission portal password`,
      text: `Reset your password here: ${url}\n\nThis link expires in 1 hour. If you didn't ask for this, ignore this email.`,
      html: `<p><a href="${url}">Reset your password</a> — this link expires in 1 hour.</p><p>If you didn't ask for this, ignore this email.</p>`,
    });
    res.json(generic);
  })
);

applicationsRouter.post(
  "/apply/reset-password",
  ah(async (req, res) => {
    const { token, password } = req.body || {};
    if (!token || !password) return res.status(400).json({ error: "Reset link and new password are required." });
    if (String(password).length < MIN_PASSWORD_LENGTH) return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
    const r = await pool.query("SELECT * FROM applicants WHERE reset_token = ANY($1::text[])", [resetTokenLookup(token)]);
    const applicant = r.rows[0];
    if (!applicant || !applicant.reset_token_expires_at || new Date(applicant.reset_token_expires_at) < new Date()) {
      return res.status(400).json({ error: "That reset link is invalid or has expired — request a new one." });
    }
    const hash = await bcrypt.hash(String(password), 10);
    await pool.query("UPDATE applicants SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL WHERE id = $2", [hash, applicant.id]);
    const inst = (await pool.query("SELECT short_name FROM institutions WHERE id = $1", [applicant.institution_id])).rows[0];
    res.json({ token: signApplicantToken(applicant), applicant: applicantPayload(applicant), institutionShort: inst?.short_name });
  })
);

// ---------------------------------------------------------------------
// Applicant (signed in)
// ---------------------------------------------------------------------
applicationsRouter.use("/applicant", requireApplicant);

async function loadApplicantContext(req) {
  const a = (await pool.query("SELECT * FROM applicants WHERE id = $1", [req.applicant.applicantId])).rows[0];
  if (!a) return null;
  await ensureAdmissionFlowSchema();
  const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [a.institution_id])).rows[0];
  const app = inst.application_session_id
    ? (
        await pool.query(
          `SELECT ap.*, ac.status AS candidate_status, COALESCE(pr.no_entrance_test, false) AS programme_no_entrance_test
           FROM applications ap
           LEFT JOIN admission_candidates ac ON ac.id = ap.admission_candidate_id
           LEFT JOIN programmes pr ON pr.id = ap.programme_id
           WHERE ap.applicant_id = $1 AND ap.academic_session_id = $2`,
          [a.id, inst.application_session_id]
        )
      ).rows[0] || null
    : null;
  return { applicant: a, inst, app };
}

const DOC_SLOTS = {
  passport: { column: "passport_key", label: "Passport photograph", imageOnly: true },
  waec: { column: "waec_doc_key", label: "WAEC result" },
  jamb: { column: "jamb_doc_key", label: "JAMB result slip" },
  birth_certificate: { column: "birth_cert_key", label: "Birth certificate" },
  receipt: { column: "receipt_key", label: "Application fee receipt" },
  // Postgraduate only:
  transcript: { column: "transcript_key", label: "Academic transcript", postgradOnly: true },
  research_proposal: { column: "research_proposal_key", label: "Research proposal", postgradOnly: true, allowWord: true },
};

async function applicationOut(app) {
  if (!app) return null;
  const keys = Object.values(DOC_SLOTS).map((d) => app[d.column]).filter(Boolean);
  let urls = {};
  try {
    urls = await admissionDocuments.signedUrls(keys);
  } catch (err) {
    console.error("Applicant documents: could not sign links:", err.message);
  }
  const documents = {};
  for (const [slot, d] of Object.entries(DOC_SLOTS)) {
    documents[slot] = app[d.column] ? { uploaded: true, url: urls[app[d.column]] || null } : { uploaded: false, url: null };
  }
  return {
    id: app.id,
    status: app.status,
    applicationNumber: app.application_number,
    // Fee fixed at submission (null while a draft: the portal uses the
    // current fee for the chosen programme's class).
    applicationFee: app.status !== "draft" && app.application_fee_amount != null ? Number(app.application_fee_amount) : null,
    programmeId: app.programme_id,
    firstName: app.first_name,
    middleName: app.middle_name,
    surname: app.surname,
    certificateName: app.certificate_name,
    country: app.country,
    stateOfOrigin: app.state_of_origin,
    stateOfResidence: app.state_of_residence,
    gender: app.gender,
    dateOfBirth: dateOnly(app.date_of_birth),
    contactAddress: app.contact_address,
    guardianName: app.guardian_name,
    guardianPhone: app.guardian_phone,
    email: app.email,
    phone: app.phone,
    jambRegNumber: app.jamb_reg_number,
    jambSubjects: app.jamb_subjects || [],
    waecExamNumber: app.waec_exam_number,
    waecSittings: app.waec_sittings,
    waecResults: app.waec_results || [],
    firstDegreeTitle: app.first_degree_title,
    firstDegreeInstitution: app.first_degree_institution,
    firstDegreeYear: app.first_degree_year,
    firstDegreeClass: app.first_degree_class,
    firstDegreeCgpa: app.first_degree_cgpa != null ? Number(app.first_degree_cgpa) : null,
    firstDegreeCgpaScale: app.first_degree_cgpa_scale || 5,
    referees: app.referees || [],
    paymentReference: app.payment_reference,
    paymentConfirmed: app.payment_confirmed,
    feeRejectedReason: app.fee_rejected_reason || null,
    registrarDecision: app.registrar_decision,
    entranceExamScore: app.entrance_exam_score != null ? Number(app.entrance_exam_score) : null,
    trackingStatus: trackingStatus(app),
    submittedAt: app.submitted_at,
    updatedAt: app.updated_at,
    documents,
  };
}

// What the applicant sees when they come back to track their application.
function trackingStatus(app) {
  if (app.status === "draft") return { stage: "draft", label: "Not submitted yet", detail: "Complete the form and submit it before the closing date." };
  if (app.registrar_decision === "offered") {
    // Ticked for an offer: the letter goes out once the Registrar approves
    // the admission batch (candidate status moves from uploaded to offer_sent).
    const c = app.candidate_status;
    if (!c || c === "uploaded") return { stage: "scored", label: "Selected for admission — offer letter being prepared", detail: "You have been selected. Your offer letter will be emailed to you shortly." };
    if (c === "withdrawn") return { stage: "not_offered", label: "Offer withdrawn", detail: "Your admission offer has been withdrawn. Contact the admissions office if you have questions." };
    if (c === "accepted") return { stage: "offered", label: "Offer accepted — pay your fees", detail: "Pay your acceptance fee and school fees and upload each receipt below. Your matric number is issued once both are confirmed." };
    if (c === "forwarded_to_hod") return { stage: "offered", label: "Fees confirmed — completing your admission", detail: "Your fees are confirmed and your department is completing your admission." };
    if (c === "admitted") return { stage: "offered", label: "Admitted", detail: "Welcome! Your matric number is below. Use it to sign in to the student portal." };
    return { stage: "offered", label: "Offered admission", detail: "Congratulations! Accept your offer below, then pay your fees." };
  }
  if (app.registrar_decision === "not_offered") return { stage: "not_offered", label: "Not offered admission", detail: "Your application was not successful this time." };
  if (!app.payment_confirmed && app.fee_rejected_reason) return { stage: "not_offered", label: "Payment receipt not accepted", detail: `The Accounts office could not confirm your application fee: ${app.fee_rejected_reason} Upload a correct receipt below.` };
  const noTest = !!app.programme_no_entrance_test; // the programme admits without an entrance test
  if (!app.payment_confirmed && app.receipt_key) return { stage: "awaiting_fee", label: "Submitted — application fee being confirmed", detail: noTest ? "The Accounts office is checking your payment receipt. Your application goes to the admissions office once it is confirmed." : "The Accounts office is checking your payment receipt. You become eligible for the entrance test once it is confirmed." };
  if (noTest) return { stage: "under_review", label: "Submitted — under review", detail: "This programme has no entrance test. Your application is with the admissions office for a decision; watch your email and this page." };
  if (app.entrance_exam_score != null) return { stage: "scored", label: "Entrance exam score recorded", detail: "Your application is with the Registrar for a decision." };
  return { stage: "under_review", label: "Submitted — under review", detail: "Watch your email and this page for the entrance exam date, venue and time." };
}

// Entrance exam result for the applicant — only once the Admissions HOD
// has released results.
async function entranceResult(app, inst) {
  if (!app || app.status !== "submitted") return { released: false };
  if (app.programme_no_entrance_test) return { released: false, noTest: true };
  if (!inst.entrance_results_released) return { released: false };
  const programme = app.programme_id
    ? (await pool.query("SELECT entrance_exam_cutoff, entrance_exam_id FROM programmes WHERE id = $1", [app.programme_id])).rows[0]
    : null;
  const online = await loadOnlineScores(examIdFor(programme, inst), inst.entrance_exam_max_score || 100);
  const eff = effectiveEntranceScore(app, online);
  const cutoff = programme?.entrance_exam_cutoff;
  const cut = cutoff != null ? Number(cutoff) : null;
  return {
    released: true,
    score: eff.score,
    max: inst.entrance_exam_max_score || 100,
    cutoff: cut,
    outcome: eff.score == null ? "no_score" : cut == null ? "scored" : eff.score >= cut ? "passed" : "below_cutoff",
  };
}

applicationsRouter.get(
  "/applicant/me",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    const out = await applicationOut(ctx.app);
    const result = await entranceResult(ctx.app, ctx.inst);
    if (out && result.released && !ctx.app.registrar_decision) {
      if (result.outcome === "passed") out.trackingStatus = { stage: "scored", label: "Passed the entrance exam", detail: "You met the cut-off for your programme. Your application is with the admissions office for a decision." };
      else if (result.outcome === "below_cutoff") out.trackingStatus = { stage: "not_offered", label: "Below the entrance exam cut-off", detail: "Your score did not reach the cut-off for your programme." };
    }
    res.json({
      applicant: applicantPayload(ctx.applicant),
      institutionShort: ctx.inst.short_name,
      applicationsOpen: applicationsAreOpen(ctx.inst),
      application: out,
      entranceResult: result,
      // The chosen programme admits without an entrance test: the portal hides Take test and Results.
      noEntranceTest: !!ctx.app?.programme_no_entrance_test,
    });
  })
);

// ---------------------------------------------------------------------
// After an offer (2026-10-21, lib/admissionFlow.js): the applicant accepts and pays here, in the portal —
// the offer email only points here. Same rules as the offer page and Accounts.
// ---------------------------------------------------------------------
async function myCandidate(req) {
  await ensureAdmissionFlowSchema();
  const ctx = await loadApplicantContext(req);
  if (!ctx) return { error: [401, "Sign in required."] };
  const id = ctx.app?.admission_candidate_id;
  if (!id) return { none: true };
  const row = (await pool.query(`${CANDIDATE_FULL_SQL} WHERE c.id = $1`, [id])).rows[0];
  if (!row) return { none: true };
  return { row };
}

applicationsRouter.get(
  "/applicant/admission",
  ah(async (req, res) => {
    const m = await myCandidate(req);
    if (m.error) return res.status(m.error[0]).json({ error: m.error[1] });
    if (m.none) return res.json({ offer: null });
    if (m.row.status === "uploaded") return res.json({ offer: null, selected: true });
    if (m.row.status === "withdrawn") return res.json({ offer: { status: "withdrawn" } });
    res.json({ offer: await offerView(m.row, { withReceiptLinks: true }) });
  })
);

applicationsRouter.get(
  "/applicant/admission/offer-letter",
  ah(async (req, res) => {
    const m = await myCandidate(req);
    if (m.error) return res.status(m.error[0]).json({ error: m.error[1] });
    if (m.none || ["uploaded", "withdrawn"].includes(m.row.status)) return res.status(404).json({ error: "No offer letter yet." });
    const pdf = await offerLetterForCandidate(m.row);
    res.set("Content-Type", "application/pdf");
    res.set("Content-Disposition", 'attachment; filename="offer-letter.pdf"');
    res.send(pdf);
  })
);

applicationsRouter.post(
  "/applicant/admission/accept",
  upload.single("file"),
  ah(async (req, res) => {
    const m = await myCandidate(req);
    if (m.error) return res.status(m.error[0]).json({ error: m.error[1] });
    if (m.none) return res.status(404).json({ error: "You have no offer to accept." });
    try {
      await acceptOffer(m.row, req.file);
      const row = (await pool.query(`${CANDIDATE_FULL_SQL} WHERE c.id = $1`, [m.row.id])).rows[0];
      res.json({ offer: await offerView(row, { withReceiptLinks: true }) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);

// kind = acceptance (first) | school (after the acceptance fee is confirmed)
applicationsRouter.post(
  "/applicant/admission/receipt/:kind",
  upload.single("file"),
  ah(async (req, res) => {
    if (!RECEIPT_KINDS.includes(req.params.kind)) return res.status(400).json({ error: "Unknown payment." });
    const m = await myCandidate(req);
    if (m.error) return res.status(m.error[0]).json({ error: m.error[1] });
    if (m.none) return res.status(404).json({ error: "You have no offer." });
    try {
      await saveReceipt(m.row, req.params.kind, req.file, req.body?.reference);
      const row = (await pool.query(`${CANDIDATE_FULL_SQL} WHERE c.id = $1`, [m.row.id])).rows[0];
      res.json({ offer: await offerView(row, { withReceiptLinks: true }) });
    } catch (err) {
      if (err.status) return res.status(err.status).json({ error: err.message });
      throw err;
    }
  })
);

// Messages from the admissions office (Email applicants) — every message
// sent to this application, newest first, whether or not the email itself
// was delivered.
applicationsRouter.get(
  "/applicant/messages",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    if (!ctx.app) return res.json({ messages: [] });
    const r = await pool.query(
      `SELECT m.id, m.subject, m.body, m.created_at
       FROM application_message_recipients mr
       JOIN application_messages m ON m.id = mr.message_id
       WHERE mr.application_id = $1
       ORDER BY m.created_at DESC
       LIMIT 100`,
      [ctx.app.id]
    );
    res.json({ messages: r.rows.map((m) => ({ id: m.id, subject: m.subject, body: m.body, sentAt: m.created_at })) });
  })
);

// ---------------------------------------------------------------------
// Take test — entrance exams the applicant is on the roster for (the
// admissions department's courses). Starting one hands off into the
// normal exam room (device check -> consent -> exam), same as students.
// ---------------------------------------------------------------------
async function loadApplicantTests(ctx) {
  if (!ctx.app || !ctx.app.application_number) return [];
  const r = await pool.query(
    `SELECT e.*, c.title AS course_title,
            s.id AS session_id, s.status AS session_status, s.started_at AS session_started_at
     FROM course_roster cr
     JOIN courses c ON c.id = cr.course_id
     JOIN departments d ON d.id = c.department_id AND d.is_admissions
     JOIN exams e ON e.course_id = c.id AND e.is_published
     LEFT JOIN exam_sessions s ON s.exam_id = e.id AND s.student_id = $3
     WHERE c.institution_id = $1 AND cr.matric_number = $2 AND cr.archived_at IS NULL
     ORDER BY e.starts_at`,
    [ctx.inst.id, ctx.app.application_number, ctx.app.student_id]
  );
  return r.rows;
}

applicationsRouter.get(
  "/applicant/tests",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    const tests = await loadApplicantTests(ctx);
    res.json({
      applicationNumber: ctx.app?.application_number || null,
      tests: tests.map((e) => ({
        id: e.id,
        title: e.title,
        courseTitle: e.course_title,
        startsAt: e.starts_at,
        endsAt: e.ends_at,
        durationMinutes: e.duration_minutes,
        sessionStatus: e.session_status || null,
        sessionStarted: !!e.session_started_at,
      })),
    });
  })
);

applicationsRouter.post(
  "/applicant/tests/:examId/start",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    const exam = (await loadApplicantTests(ctx)).find((e) => e.id === req.params.examId);
    if (!exam) return res.status(404).json({ error: "You haven't been scheduled for that test." });

    let studentId = ctx.app.student_id;
    if (!studentId) {
      const name = [ctx.app.first_name, ctx.app.middle_name, ctx.app.surname].filter(Boolean).join(" ");
      const st = await pool.query(
        `INSERT INTO students (institution_id, matric_number, full_name, email, status)
         VALUES ($1, $2, $3, $4, 'applicant') ON CONFLICT DO NOTHING RETURNING id`,
        [ctx.inst.id, ctx.app.application_number, name, ctx.app.email]
      );
      studentId = st.rows[0]?.id
        || (await pool.query("SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2", [ctx.inst.id, ctx.app.application_number])).rows[0].id;
      await pool.query("UPDATE applications SET student_id = $2 WHERE id = $1", [ctx.app.id, studentId]);
    }

    let session = (await pool.query("SELECT * FROM exam_sessions WHERE exam_id = $1 AND student_id = $2", [exam.id, studentId])).rows[0];
    if (!session) {
      const now = new Date();
      if (now < new Date(exam.starts_at)) return res.status(403).json({ error: `This test opens at ${new Date(exam.starts_at).toLocaleString()}.` });
      if (now > new Date(exam.ends_at)) return res.status(403).json({ error: "This test's window has closed." });
      if (exam.available_until && now > new Date(exam.available_until)) return res.status(403).json({ error: "This test is no longer available to start." });
      const count = await pool.query("SELECT count(*)::int AS n FROM exam_sessions WHERE exam_id = $1", [exam.id]);
      if (count.rows[0].n >= exam.max_students) {
        return res.status(403).json({ error: "This test is full. Please contact the admissions office." });
      }
      const roster = (await pool.query("SELECT extra_minutes FROM course_roster WHERE course_id = $1 AND matric_number = $2", [exam.course_id, ctx.app.application_number])).rows[0];
      session = (
        await pool.query("INSERT INTO exam_sessions (exam_id, student_id, extra_minutes) VALUES ($1, $2, $3) RETURNING *", [exam.id, studentId, roster?.extra_minutes || 0])
      ).rows[0];
    }
    const blocked = await secondDeviceBlock(session, req.body?.deviceId);
    if (blocked) return res.status(409).json({ error: blocked.message, code: blocked.code });
    const accessToken = await issueSessionToken(session.id, req.body?.deviceId); // see lib/sessionAccess.js
    res.json({ session: { id: session.id, status: session.status, started_at: session.started_at }, accessToken });
  })
);

applicationsRouter.post(
  "/applicant/resend-verification",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    if (ctx.applicant.email_verified_at) return res.json({ ok: true, alreadyVerified: true });
    const token = crypto.randomBytes(24).toString("hex");
    await pool.query("UPDATE applicants SET verify_token = $1 WHERE id = $2", [token, ctx.applicant.id]);
    const sent = await sendVerificationEmail({ ...ctx.applicant, verify_token: token }, ctx.inst.name);
    res.json({ ok: true, sent });
  })
);

// --- validation helpers -------------------------------------------------
const TEXT_FIELDS = {
  firstName: "first_name",
  middleName: "middle_name",
  surname: "surname",
  certificateName: "certificate_name",
  country: "country",
  stateOfOrigin: "state_of_origin",
  stateOfResidence: "state_of_residence",
  contactAddress: "contact_address",
  guardianName: "guardian_name",
  guardianPhone: "guardian_phone",
  email: "email",
  phone: "phone",
  jambRegNumber: "jamb_reg_number",
  waecExamNumber: "waec_exam_number",
  paymentReference: "payment_reference",
  firstDegreeTitle: "first_degree_title",
  firstDegreeInstitution: "first_degree_institution",
};

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

function cleanJamb(list) {
  if (!Array.isArray(list)) throw badRequest("JAMB subjects must be a list.");
  if (list.length > 4) throw badRequest("JAMB has exactly 4 subjects.");
  return list.map((row) => {
    const subject = row?.subject ? String(row.subject) : "";
    if (subject && !JAMB_SUBJECTS.includes(subject)) throw badRequest(`"${subject}" isn't a JAMB subject on the list.`);
    let score = row?.score;
    if (score === "" || score === undefined || score === null) score = null;
    else {
      score = Number(score);
      if (!Number.isInteger(score) || score < 0 || score > 100) throw badRequest("Each JAMB subject score must be a whole number from 0 to 100.");
    }
    return { subject, score };
  });
}

function cleanWaec(list) {
  if (!Array.isArray(list)) throw badRequest("WAEC results must be a list.");
  const compulsory = list.filter((r) => !r?.optional);
  const optional = list.filter((r) => r?.optional);
  if (compulsory.length > 5) throw badRequest("List exactly 5 compulsory WAEC subjects.");
  if (optional.length > 2) throw badRequest("You can add at most 2 optional WAEC subjects.");
  return list.map((row) => {
    const subject = row?.subject ? String(row.subject) : "";
    if (subject && !WAEC_SUBJECTS.includes(subject)) throw badRequest(`"${subject}" isn't a WAEC subject on the list.`);
    const grade = row?.grade ? String(row.grade) : "";
    if (grade && !WAEC_GRADES.includes(grade)) throw badRequest(`"${grade}" isn't a WAEC grade.`);
    const sitting = Number(row?.sitting) === 2 ? 2 : 1;
    return { subject, grade, sitting, optional: !!row?.optional };
  });
}

applicationsRouter.put(
  "/applicant/application",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    if (!applicationsAreOpen(ctx.inst)) return res.status(400).json({ error: "Applications are closed." });
    if (ctx.app && ctx.app.status !== "draft") return res.status(400).json({ error: "Your application has been submitted and can no longer be changed." });

    const b = req.body || {};
    const sets = {};
    for (const [key, col] of Object.entries(TEXT_FIELDS)) {
      if (b[key] !== undefined) sets[col] = b[key] === null ? null : String(b[key]).trim().slice(0, 500) || null;
    }
    if (sets.email && !looksLikeEmail(sets.email)) throw badRequest("Enter a valid email address.");
    if (b.gender !== undefined) {
      if (b.gender && !GENDERS.includes(b.gender)) throw badRequest("Choose Male or Female.");
      sets.gender = b.gender || null;
    }
    if (b.dateOfBirth !== undefined) {
      if (b.dateOfBirth && Number.isNaN(Date.parse(b.dateOfBirth))) throw badRequest("Enter a valid date of birth.");
      sets.date_of_birth = b.dateOfBirth || null;
    }
    if (b.waecSittings !== undefined) sets.waec_sittings = Number(b.waecSittings) === 2 ? 2 : 1;
    if (b.jambSubjects !== undefined) sets.jamb_subjects = JSON.stringify(cleanJamb(b.jambSubjects));
    if (b.waecResults !== undefined) sets.waec_results = JSON.stringify(cleanWaec(b.waecResults));
    if (b.firstDegreeYear !== undefined) {
      if (b.firstDegreeYear === null || b.firstDegreeYear === "") sets.first_degree_year = null;
      else {
        const y = Number(b.firstDegreeYear);
        if (!Number.isInteger(y) || y < 1950 || y > new Date().getFullYear()) throw badRequest("Enter a valid year of graduation.");
        sets.first_degree_year = y;
      }
    }
    if (b.firstDegreeClass !== undefined) {
      if (b.firstDegreeClass && !DEGREE_CLASS_KEYS.includes(b.firstDegreeClass)) throw badRequest("Choose your class of degree from the list.");
      sets.first_degree_class = b.firstDegreeClass || null;
    }
    if (b.firstDegreeCgpaScale !== undefined) sets.first_degree_cgpa_scale = Number(b.firstDegreeCgpaScale) === 4 ? 4 : 5;
    if (b.firstDegreeCgpa !== undefined) {
      if (b.firstDegreeCgpa === null || b.firstDegreeCgpa === "") sets.first_degree_cgpa = null;
      else {
        const c = Number(b.firstDegreeCgpa);
        const scale = sets.first_degree_cgpa_scale || (ctx.app && ctx.app.first_degree_cgpa_scale) || 5;
        if (!Number.isFinite(c) || c < 0 || c > scale) throw badRequest("Your CGPA must be between 0 and " + scale + ".");
        sets.first_degree_cgpa = c;
      }
    }
    if (b.referees !== undefined) sets.referees = JSON.stringify(cleanReferees(b.referees));
    if (b.programmeId !== undefined) {
      if (b.programmeId) {
        const p = await pool.query("SELECT id FROM programmes WHERE id = $1 AND institution_id = $2 AND accepting_applications", [b.programmeId, ctx.inst.id]);
        if (!p.rowCount) throw badRequest("That programme isn't open for applications.");
      }
      sets.programme_id = b.programmeId || null;
    }

    let app = ctx.app;
    if (!app) {
      app = (
        await pool.query(
          `INSERT INTO applications (institution_id, applicant_id, academic_session_id, email)
           VALUES ($1, $2, $3, $4) RETURNING *`,
          [ctx.inst.id, ctx.applicant.id, ctx.inst.application_session_id, ctx.applicant.email]
        )
      ).rows[0];
    }
    const cols = Object.keys(sets);
    if (cols.length) {
      const assignments = cols.map((c, i) => `${c} = $${i + 2}${c === "jamb_subjects" || c === "waec_results" || c === "referees" ? "::jsonb" : ""}`);
      app = (
        await pool.query(
          `UPDATE applications SET ${assignments.join(", ")}, updated_at = now() WHERE id = $1 RETURNING *`,
          [app.id, ...cols.map((c) => sets[c])]
        )
      ).rows[0];
    }
    res.json({ application: await applicationOut(app) });
  })
);

applicationsRouter.post(
  "/applicant/application/documents/:slot",
  upload.single("file"),
  ah(async (req, res) => {
    const slot = DOC_SLOTS[req.params.slot];
    if (!slot) return res.status(400).json({ error: "Unknown document type." });
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    if (!ctx.app) return res.status(400).json({ error: "Save your application form first." });
    if (ctx.app.status !== "draft") return res.status(400).json({ error: "Your application has been submitted and can no longer be changed." });
    if (!req.file) return res.status(400).json({ error: "Choose a file to upload." });
    const WORD_TYPES = ["application/msword", "application/vnd.openxmlformats-officedocument.wordprocessingml.document"];
    const okTypes = slot.imageOnly ? ["image/jpeg", "image/png"] : ["image/jpeg", "image/png", "application/pdf", ...(slot.allowWord ? WORD_TYPES : [])];
    if (!okTypes.includes(req.file.mimetype)) {
      return res.status(400).json({ error: slot.imageOnly ? "Upload a JPEG or PNG photo." : "Upload a PDF, JPEG or PNG file." });
    }
    const ext = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx" }[req.file.mimetype];
    const key = `${ctx.inst.id}/applications/${ctx.app.id}/${req.params.slot}-${Date.now()}.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    const old = ctx.app[slot.column];
    const app = (await pool.query(`UPDATE applications SET ${slot.column} = $2, updated_at = now() WHERE id = $1 RETURNING *`, [ctx.app.id, key])).rows[0];
    if (old && old !== key) await admissionDocuments.removeObject(old);
    res.json({ application: await applicationOut(app) });
  })
);

// POST /applicant/application/fee-receipt — after submitting, while the fee
// is not yet confirmed: upload a new receipt (and reference). Clears an
// Accounts rejection so the fee goes back into their queue.
applicationsRouter.post(
  "/applicant/application/fee-receipt",
  upload.single("file"),
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    if (!ctx.app || ctx.app.status !== "submitted") return res.status(400).json({ error: "Submit your application first." });
    if (ctx.app.payment_confirmed) return res.status(400).json({ error: "Your application fee is already confirmed." });
    if (!req.file) return res.status(400).json({ error: "Choose the receipt file to upload." });
    if (!["image/jpeg", "image/png", "application/pdf"].includes(req.file.mimetype)) {
      return res.status(400).json({ error: "Upload a PDF, JPEG or PNG file." });
    }
    const reference = String(req.body?.paymentReference || "").trim();
    const ext = { "image/jpeg": "jpg", "image/png": "png", "application/pdf": "pdf" }[req.file.mimetype];
    const key = `${ctx.inst.id}/applications/${ctx.app.id}/receipt-${Date.now()}.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    const old = ctx.app.receipt_key;
    const app = (
      await pool.query(
        `UPDATE applications SET receipt_key = $2, payment_reference = COALESCE(NULLIF($3, ''), payment_reference),
                fee_rejected_reason = NULL, fee_rejected_at = NULL, fee_rejected_by = NULL, updated_at = now()
         WHERE id = $1 RETURNING *`,
        [ctx.app.id, key, reference]
      )
    ).rows[0];
    if (old && old !== key) await admissionDocuments.removeObject(old).catch(() => {});
    res.json({ application: await applicationOut(app) });
  })
);

// Everything that must be in place before submitting. Returns a list of
// plain-English problems (empty = ready).
function missingForSubmitUndergraduate(app, applicant, inst) {
  const missing = [];
  if (!applicant.email_verified_at) missing.push("Confirm your email address (check your inbox for the link).");
  if (!app.programme_id) missing.push("Choose a programme.");
  const need = [
    ["first_name", "First name"], ["surname", "Surname"], ["certificate_name", "Name as it should appear on your degree certificate"],
    ["country", "Country"], ["state_of_origin", "State of origin"], ["state_of_residence", "State of residence"],
    ["gender", "Gender"], ["date_of_birth", "Date of birth"], ["contact_address", "Contact address"],
    ["guardian_name", "Name of parent/guardian"], ["email", "Email address"], ["phone", "Phone number"],
    ["jamb_reg_number", "JAMB registration number"], ["waec_exam_number", "WAEC examination number"],
  ];
  for (const [col, label] of need) if (!app[col]) missing.push(`${label}.`);
  if (app.country === "Nigeria") {
    if (app.state_of_origin && !NIGERIAN_STATES.includes(app.state_of_origin)) missing.push("Choose your state of origin from the list.");
    if (app.state_of_residence && !NIGERIAN_STATES.includes(app.state_of_residence)) missing.push("Choose your state of residence from the list.");
  }
  const jamb = app.jamb_subjects || [];
  const jambFilled = jamb.filter((r) => r.subject && r.score !== null && r.score !== undefined);
  if (jambFilled.length !== 4) missing.push("All 4 JAMB subjects with their scores.");
  else {
    if (new Set(jambFilled.map((r) => r.subject)).size !== 4) missing.push("Each JAMB subject can only be listed once.");
    if (!jambFilled.some((r) => r.subject === JAMB_ENGLISH)) missing.push(`JAMB subjects must include ${JAMB_ENGLISH}.`);
  }
  const waec = app.waec_results || [];
  const compulsory = waec.filter((r) => !r.optional && r.subject && r.grade);
  if (compulsory.length !== 5) missing.push("All 5 compulsory WAEC subjects with their grades.");
  const waecSubjects = waec.filter((r) => r.subject).map((r) => r.subject);
  if (new Set(waecSubjects).size !== waecSubjects.length) missing.push("Each WAEC subject can only be listed once.");
  if (waec.some((r) => r.optional && r.subject && !r.grade)) missing.push("A grade for each optional WAEC subject you added.");
  if (waec.some((r) => Number(r.sitting) === 2) && app.waec_sittings !== 2) missing.push("Set WAEC sittings to 2 if any result is from a second sitting.");
  for (const [slot, d] of Object.entries(DOC_SLOTS)) {
    if (slot === "receipt" || d.postgradOnly) continue;
    if (!app[d.column]) missing.push(`Upload your ${d.label.replace(/^(Passport|Birth)/, (w) => w.toLowerCase())}.`);
  }
  if (feeForLevel(inst, "undergraduate") > 0) {
    if (!app.receipt_key) missing.push("Upload your application fee receipt.");
    if (!app.payment_reference) missing.push("Enter the payment reference on your receipt.");
  }
  return missing;
}

// Postgraduate programmes have their own checklist (no JAMB / WAEC).
export function missingForSubmit(app, applicant, inst, programme) {
  if (programme && programme.level === "postgraduate") return missingForPostgrad(app, applicant, inst);
  return missingForSubmitUndergraduate(app, applicant, inst);
}

// e.g. KFU/APP/25/0001 — atomic per institution + session counter.
async function nextApplicationNumber(inst, sessionId) {
  const counter = await pool.query(
    `INSERT INTO application_number_counters (institution_id, academic_session_id, last_value)
     VALUES ($1, $2, 1)
     ON CONFLICT (institution_id, academic_session_id) DO UPDATE SET last_value = application_number_counters.last_value + 1
     RETURNING last_value`,
    [inst.id, sessionId]
  );
  const session = (await pool.query("SELECT name FROM academic_sessions WHERE id = $1", [sessionId])).rows[0];
  const yearMatch = String(session?.name || "").match(/(\d{4})/);
  const yy = (yearMatch ? yearMatch[1] : String(new Date().getFullYear())).slice(-2);
  return `${String(inst.short_name || "APP").toUpperCase()}/APP/${yy}/${String(counter.rows[0].last_value).padStart(4, "0")}`;
}

applicationsRouter.post(
  "/applicant/application/submit",
  ah(async (req, res) => {
    const ctx = await loadApplicantContext(req);
    if (!ctx) return res.status(401).json({ error: "Sign in required." });
    if (!applicationsAreOpen(ctx.inst)) return res.status(400).json({ error: "Applications are closed." });
    if (!ctx.app) return res.status(400).json({ error: "Fill in the application form first." });
    if (ctx.app.status !== "draft") return res.status(400).json({ error: "Your application has already been submitted." });
    const subProgramme = ctx.app.programme_id ? (await pool.query("SELECT id, level FROM programmes WHERE id = $1", [ctx.app.programme_id])).rows[0] : null;
    const missing = missingForSubmit(ctx.app, ctx.applicant, ctx.inst, subProgramme);
    if (missing.length) return res.status(400).json({ error: "Your application isn't complete yet.", missing });
    const applicationNumber = await nextApplicationNumber(ctx.inst, ctx.app.academic_session_id);
    const app = (
      await pool.query(
        "UPDATE applications SET status = 'submitted', submitted_at = now(), updated_at = now(), application_number = $2, application_fee_amount = $3 WHERE id = $1 RETURNING *",
        [ctx.app.id, applicationNumber, feeForLevel(ctx.inst, subProgramme?.level)]
      )
    ).rows[0];

    // Put the applicant on their entrance test roster right away when already eligible (never blocks the submission).
    try { await autoRoster(ctx.inst.id, { applicationId: app.id }); } catch (err) { console.error("auto roster skipped:", err.message); }

    // Confirm submission immediately. The application is already committed
    // above, so an email outage must never undo a valid submission. The
    // response tells the client whether the confirmation was delivered.
    let confirmationEmailSent = false;
    if (app.email && isMailerConfigured()) {
      try {
        const client = clientBase();
        const trackingUrl = `${client}/apply/${encodeURIComponent(ctx.inst.short_name)}`;
        confirmationEmailSent = await sendMail({
          to: app.email,
          subject: `Application received — ${ctx.inst.name}`,
          text:
            `Dear ${[app.first_name, app.surname].filter(Boolean).join(" ") || "Applicant"},\n\n` +
            `Your application to ${ctx.inst.name} has been successfully submitted.\n\n` +
            `Application number: ${app.application_number}\n` +
            `Programme: ${app.programme_id ? (await pool.query("SELECT COALESCE(degree_awarded, name) AS name FROM programmes WHERE id = $1", [app.programme_id])).rows[0]?.name || "Selected programme" : "Selected programme"}\n\n` +
            `You can sign in to your application portal to track its progress: ${trackingUrl}\n\n` +
            `Please keep your application number for future enquiries.\n\n` +
            `— ${ctx.inst.name} Admissions Office`,
          html:
            `<p>Dear ${String([app.first_name, app.surname].filter(Boolean).join(" ") || "Applicant").replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c])},</p>` +
            `<p>Your application to <strong>${String(ctx.inst.name).replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c])}</strong> has been successfully submitted.</p>` +
            `<p><strong>Application number:</strong> ${app.application_number}</p>` +
            `<p><a href="${trackingUrl}">Open your application portal</a> to track its progress.</p>` +
            `<p>Please keep your application number for future enquiries.</p>` +
            `<p>— ${String(ctx.inst.name).replace(/[&<>"']/g, (c) => ({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"})[c])} Admissions Office</p>`,
        });
      } catch (err) {
        console.error("Application submission email failed:", err.message);
      }
    }

    res.json({ application: await applicationOut(app), confirmationEmailSent });
  })
);
