// Semester registration (see DECISIONS.md "Semester registration:
// separate from course registration, gated by payment or exemption") —
// a per-student, per-(academic session, term) administrative act,
// distinct from per-course registration (course_roster.registered_at).
// A student must have a 'confirmed' semester_registrations row for a
// course's own (academic_session_id, term) before they can register for
// that course at all (see routes/studentPortal.js's /register route) —
// on top of, not instead of, the existing roster + course-approval
// gates. A course with no session/term set is unaffected (same
// "optional until adopted" convention as everything else scoped to
// Department/Session/Level/Term).
//
// Same Accounts-confirms-payment shape as admission/transcript, with
// one addition: a per-student exemption (students.registration_fee_exempt
// — scholarship/waiver, set by the Institution Coordinator) skips
// Accounts entirely and confirms instantly. A brand-new student's very
// first semester is auto-confirmed by routes/hod.js's admission-approval
// route the moment they're admitted (they already paid their admission
// fee to get a matric number in the first place) — this file's /request
// route is for every semester after that.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requireAccounts } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments } from "../lib/storage.js";
import { assertStudentIdActive } from "../lib/studentStatus.js";
import { recordActivity } from "../lib/auditLog.js";

export const semesterRegistrationRouter = Router();

// Same bucket admission.js uses for candidates' signed acceptance-letter
// scans (see storage.js's admissionDocuments comment) — a payment
// receipt is the same shape of artifact (student-uploaded, viewed once
// by an office, never public), so it's not worth standing up a second
// bucket just for this. Same size cap as admission's upload too.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

function toRegistration(row) {
  return {
    id: row.id,
    matricNumber: row.matric_number,
    academicSessionId: row.academic_session_id,
    term: row.term,
    status: row.status,
    exempted: row.exempted,
    paymentReference: row.payment_reference,
    hasReceipt: !!row.receipt_key,
    amountPaid: row.amount_paid != null ? Number(row.amount_paid) : null,
    confirmedAt: row.confirmed_at,
    requestedAt: row.requested_at,
  };
}

async function loadCurrentSession(institutionId) {
  const res = await pool.query(
    "SELECT * FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1",
    [institutionId]
  );
  return res.rows[0] || null;
}

// Deterministic per-(student, session, term) payment reference — same
// "derived from the row's own id, not a stored/random token" reasoning
// as admission.js's admissionPaymentCode, just keyed on three ids
// instead of one since a returning student pays this every term.
function semesterFeeCode(studentId, academicSessionId, term) {
  const raw = `${studentId}:${academicSessionId}:${term}`;
  let hash = 0;
  for (let i = 0; i < raw.length; i++) hash = (hash * 31 + raw.charCodeAt(i)) >>> 0;
  return `FEE-${hash.toString(16).toUpperCase().padStart(8, "0")}`;
}

// A returning student's own department + level (see schema.sql's
// students.department_id/current_level comment) plus the institution's
// fee-collection details — same account used for the acceptance and school fees (see
// institutions.admission_bank_* — one shared account institution-wide,
// not a separate one for continuing students). Returns nulls throughout
// when nothing's configured yet, same graceful-degradation convention as
// the admission letter.
async function loadStudentFees(studentId, institutionId, academicSessionId, term) {
  const result = await pool.query(
    `SELECT s.department_id, s.current_level, d.name AS department_name,
            i.admission_fee_currency, i.admission_bank_name, i.admission_bank_account_name,
            i.admission_bank_account_number, sfs.amount AS expected_amount
     FROM students s
     JOIN institutions i ON i.id = s.institution_id
     LEFT JOIN departments d ON d.id = s.department_id
     LEFT JOIN school_fee_schedule sfs ON sfs.department_id = s.department_id AND sfs.level = s.current_level
     WHERE s.id = $1 AND s.institution_id = $2`,
    [studentId, institutionId]
  );
  const row = result.rows[0];
  if (!row) return null;
  return {
    departmentName: row.department_name,
    level: row.current_level,
    amount: row.expected_amount != null ? Number(row.expected_amount) : null,
    // What is actually missing, so the student (and the admin they contact)
    // is told the real cause instead of one blanket "not set" message:
    // "department" (the STUDENT record has none), "level" (the student
    // record has no level), "fee" (the admin has set no fee row for this
    // exact department + level), or null (all fine).
    missing: !row.department_id ? "department" : !row.current_level ? "level" : row.expected_amount == null ? "fee" : null,
    currency: row.admission_fee_currency || "NGN",
    bankName: row.admission_bank_name,
    bankAccountName: row.admission_bank_account_name,
    bankAccountNumber: row.admission_bank_account_number,
    paymentCode: academicSessionId && term ? semesterFeeCode(studentId, academicSessionId, term) : null,
  };
}

// =====================================================================
// Student — check/request semester registration for whatever session +
// term the institution currently has marked as "current" (same
// "default to now" convention as every other drill-down in this app —
// there's no picking an arbitrary session here, only ever the current
// one, since that's the only one a student would ever need to register
// for going forward).
// =====================================================================
semesterRegistrationRouter.use("/student/semester-registration", requireStudent);

semesterRegistrationRouter.get(
  "/student/semester-registration/current",
  ah(async (req, res) => {
    const session = await loadCurrentSession(req.student.institutionId);
    const fees = await loadStudentFees(req.student.studentId, req.student.institutionId, session?.id || null, session?.current_term || null);
    if (!session) {
      return res.json({ session: null, term: null, registration: null, fees });
    }
    const term = session.current_term || null;
    const existing = term
      ? await pool.query(
          `SELECT * FROM semester_registrations WHERE student_id = $1 AND academic_session_id = $2 AND term = $3`,
          [req.student.studentId, session.id, term]
        )
      : { rows: [] };
    res.json({
      session: { id: session.id, name: session.name },
      term,
      registration: existing.rows[0] ? toRegistration(existing.rows[0]) : null,
      fees,
    });
  })
);

semesterRegistrationRouter.post(
  "/student/semester-registration/request",
  ah(async (req, res) => {
    await assertStudentIdActive(req.student.studentId);
    const session = await loadCurrentSession(req.student.institutionId);
    if (!session) return res.status(400).json({ error: "Your institution hasn't set a current academic session yet." });
    if (!session.current_term) return res.status(400).json({ error: "Your institution hasn't set a current term yet." });

    const existing = await pool.query(
      `SELECT * FROM semester_registrations WHERE student_id = $1 AND academic_session_id = $2 AND term = $3`,
      [req.student.studentId, session.id, session.current_term]
    );
    if (existing.rowCount > 0) return res.json({ registration: toRegistration(existing.rows[0]) });

    const studentRes = await pool.query("SELECT registration_fee_exempt FROM students WHERE id = $1", [req.student.studentId]);
    const exempt = studentRes.rows[0]?.registration_fee_exempt || false;

    const result = await pool.query(
      `INSERT INTO semester_registrations (institution_id, student_id, matric_number, academic_session_id, term, status, exempted, confirmed_at)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [
        req.student.institutionId,
        req.student.studentId,
        req.student.matricNumber,
        session.id,
        session.current_term,
        exempt ? "confirmed" : "pending_payment",
        exempt,
        exempt ? new Date() : null,
      ]
    );
    res.status(201).json({ registration: toRegistration(result.rows[0]) });
  })
);

// Receipt upload (see DECISIONS.md "Semester registration: receipt
// upload") — proof of payment for a registration the student has
// already requested. Only meaningful before Accounts confirms it (a
// confirmed row has already been signed off; nothing left to verify),
// so this is scoped to the still-pending row same as /request finds it.
semesterRegistrationRouter.post(
  "/student/semester-registration/receipt",
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "A receipt file is required." });

    const session = await loadCurrentSession(req.student.institutionId);
    if (!session || !session.current_term) {
      return res.status(400).json({ error: "Your institution hasn't set a current academic session/term yet." });
    }
    const existing = await pool.query(
      `SELECT * FROM semester_registrations
       WHERE student_id = $1 AND academic_session_id = $2 AND term = $3`,
      [req.student.studentId, session.id, session.current_term]
    );
    if (existing.rowCount === 0) {
      return res.status(400).json({ error: "Register for this semester before uploading a receipt." });
    }
    const registration = existing.rows[0];
    if (registration.status !== "pending_payment") {
      return res.status(400).json({ error: "This registration is already confirmed — no receipt needed." });
    }

    const ext = (req.file.originalname.split(".").pop() || "pdf").toLowerCase();
    const key = `${req.student.institutionId}/semester-registrations/${registration.id}-receipt.${ext}`;
    await admissionDocuments.uploadBuffer(key, req.file.buffer, req.file.mimetype);

    const result = await pool.query(
      `UPDATE semester_registrations SET receipt_key = $2 WHERE id = $1 RETURNING *`,
      [registration.id, key]
    );
    res.json({ registration: toRegistration(result.rows[0]) });
  })
);

// =====================================================================
// Accounts — confirm payment on a pending semester registration (same
// shape as admission's/transcript's payment-confirmation routes).
// =====================================================================
semesterRegistrationRouter.use("/accounts/semester-registrations", requireStaff, requireAccounts);

semesterRegistrationRouter.get(
  "/accounts/semester-registrations",
  ah(async (req, res) => {
    const result = await pool.query(
      `SELECT sr.*, s.full_name AS student_name, ases.name AS session_name, sfs.amount AS expected_amount
       FROM semester_registrations sr
       JOIN students s ON s.id = sr.student_id
       JOIN academic_sessions ases ON ases.id = sr.academic_session_id
       LEFT JOIN school_fee_schedule sfs ON sfs.department_id = s.department_id AND sfs.level = s.current_level
       WHERE sr.institution_id = $1 AND sr.status = 'pending_payment'
       ORDER BY sr.requested_at`,
      [req.staff.institutionId]
    );
    // One batch signing call rather than one per row (see storage.js's
    // signedUrls comment) — most rows won't even have a receipt yet.
    const receiptUrls = await admissionDocuments.signedUrls(result.rows.map((r) => r.receipt_key));
    res.json({
      registrations: result.rows.map((r) => ({
        ...toRegistration(r),
        studentName: r.student_name,
        sessionName: r.session_name,
        // School fee schedule amount for this student's department + level
        // — pre-fills the "amount paid" box Accounts confirms with.
        expectedAmount: r.expected_amount != null ? Number(r.expected_amount) : null,
        receiptUrl: r.receipt_key ? receiptUrls[r.receipt_key] || null : null,
      })),
    });
  })
);

semesterRegistrationRouter.patch(
  "/accounts/semester-registrations/:id/confirm-payment",
  ah(async (req, res) => {
    const { paymentReference, amountPaid } = req.body || {};
    // Amount paid (account book, 2026-09-29): Accounts' own figure wins;
    // otherwise the school fee schedule amount for the student's
    // department + level. Department/programme/level are snapshotted so
    // the book keeps this payment where it was made.
    let amount = null;
    if (amountPaid !== undefined && amountPaid !== null && amountPaid !== "") {
      amount = Number(amountPaid);
      if (!Number.isFinite(amount) || amount < 0) return res.status(400).json({ error: "Amount paid must be a non-negative number." });
    }
    const result = await pool.query(
      `UPDATE semester_registrations sr
       SET status = 'confirmed', payment_reference = $2, confirmed_by = $3, confirmed_at = now(),
           amount_paid = COALESCE($5::numeric, sfs.amount),
           level_at_payment = s.current_level,
           department_id_at_payment = s.department_id,
           programme_id_at_payment = s.programme_id
       FROM students s
       LEFT JOIN school_fee_schedule sfs ON sfs.department_id = s.department_id AND sfs.level = s.current_level
       WHERE sr.id = $1 AND sr.institution_id = $4 AND sr.status = 'pending_payment' AND s.id = sr.student_id
       RETURNING sr.*`,
      [req.params.id, (paymentReference || "").trim() || null, req.staff.staffId, req.staff.institutionId, amount]
    );
    if (result.rowCount === 0) return res.status(404).json({ error: "No pending-payment semester registration with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "semester_registration.confirm_payment",
      entityType: "semester_registration",
      entityId: result.rows[0].id,
      matricNumber: result.rows[0].matric_number,
      before: { status: "pending_payment" },
      after: { status: "confirmed", payment_reference: result.rows[0].payment_reference, amount_paid: result.rows[0].amount_paid },
    });
    res.json({ registration: toRegistration(result.rows[0]) });
  })
);
