// Admission applications — setup by the Admissions HOD (2026-09-29). The
// HOD of the admissions department turns applications on, picks the session and
// closing date, sets the application fee and the eligibility criteria,
// and, per programme: the degree awarded, whether it accepts
// applications, an optional JAMB cut-off, and its 5 required WAEC and 4
// required JAMB subjects.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { requireAdmissionsHod, loadAdmissionsDepartment } from "../lib/admissionsAccess.js";
import { evaluateApplication } from "../lib/admissionEligibility.js";
import { autoRoster } from "../lib/entranceRoster.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionLists, WAEC_SUBJECTS, JAMB_SUBJECTS, JAMB_ENGLISH, WAEC_GRADES } from "../lib/admissionLists.js";
import { recordActivity } from "../lib/auditLog.js";
import { DEGREE_CLASSES, DEGREE_CLASS_KEYS } from "../lib/postgradAdmission.js";
import { isNonAcademicOfficer, NON_ACADEMIC_OFFICER_BLOCK_MESSAGE } from "../lib/staffGuard.js";
import { ensureAdmissionFlowSchema } from "../lib/admissionFlow.js";
import { sendMail, isMailerConfigured } from "../lib/mailer.js";



// A DATE column comes back from pg as local midnight; format it from its
// local parts (toISOString() would shift it to UTC and can show the day
// before).
function dateOnly(d) {
  if (!d) return null;
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export const admissionSetupRouter = Router();

// Admissions HOD only (2026-09-29, Uchay: "all settings regarding
// admission should be set by HOD admission").
admissionSetupRouter.use("/staff/admissions/setup", requireStaff, requireAdmissionsHod);
admissionSetupRouter.use("/staff/admissions/programmes", requireStaff, requireAdmissionsHod);
admissionSetupRouter.use("/staff/admissions/entrance", requireStaff, requireAdmissionsHod);
admissionSetupRouter.use("/staff/admissions/courses", requireStaff, requireAdmissionsHod);
admissionSetupRouter.use("/staff/admissions/staff", requireStaff, requireAdmissionsHod);
admissionSetupRouter.use("/staff/admissions/me", requireStaff);

// Application portal colours the Admissions HOD can choose from (the
// colours themselves live in the client's Apply.css).
const PORTAL_THEMES = ["crimson", "navy", "green", "purple", "teal", "orange"];

// Contact details shown on the application portal (all optional).
function contactText(value, max, label) {
  const text = String(value ?? "").replace(/\r\n/g, "\n").trim();
  if (text.length > max) throw badRequest(`${label} must be ${max} characters or fewer.`);
  return text || null;
}

function badRequest(message) {
  return Object.assign(new Error(message), { status: 400 });
}

async function loadSetup(institutionId) {
  await ensureAdmissionFlowSchema();
  const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [institutionId])).rows[0];
  const programmes = await pool.query(
    `SELECT p.id, p.name, p.degree_awarded, p.duration_years, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.accepting_applications, p.jamb_cutoff, p.entrance_exam_cutoff, p.no_entrance_test,
            p.department_id, d.name AS department_name,
            COALESCE(array_agg(rs.subject ORDER BY rs.subject) FILTER (WHERE rs.exam = 'waec'), '{}') AS waec_subjects,
            COALESCE(array_agg(rs.subject ORDER BY rs.subject) FILTER (WHERE rs.exam = 'jamb'), '{}') AS jamb_subjects,
            (SELECT count(*)::int FROM applications a WHERE a.programme_id = p.id AND a.status = 'submitted') AS submitted_count
     FROM programmes p
     JOIN departments d ON d.id = p.department_id
     LEFT JOIN programme_required_subjects rs ON rs.programme_id = p.id
     WHERE p.institution_id = $1
     GROUP BY p.id, d.name
     ORDER BY d.name, p.name`,
    [institutionId]
  );
  // Academic departments a programme can belong to (not the admissions
  // office itself).
  const departments = await pool.query(
    `SELECT d.id, d.name, d.short_code, f.name AS faculty_name
     FROM departments d LEFT JOIN faculties f ON f.id = d.faculty_id
     WHERE d.institution_id = $1 AND NOT COALESCE(d.is_admissions, false)
     ORDER BY f.name NULLS LAST, d.name`,
    [institutionId]
  );
  return {
    institutionName: inst.name,
    departments: departments.rows.map((d) => ({ id: d.id, name: d.name, shortCode: d.short_code, facultyName: d.faculty_name })),
    settings: {
      applicationsOpen: inst.applications_open,
      applicationSessionId: inst.application_session_id,
      applicationCloseDate: dateOnly(inst.application_close_date),
      applicationFee: inst.application_fee_amount != null ? Number(inst.application_fee_amount) : null,
      applicationFeePostgraduate: inst.application_fee_pg_amount != null ? Number(inst.application_fee_pg_amount) : null,
      minWaecGrade: inst.admission_min_waec_grade,
      jambCutoff: inst.admission_jamb_cutoff,
      minAge: inst.admission_min_age,
      maxWaecSittings: inst.admission_max_waec_sittings,
      entranceExamMaxScore: inst.entrance_exam_max_score,
      shortName: inst.short_name,
      portalTheme: inst.portal_theme || "crimson",
      contactPhone: inst.admission_contact_phone || "",
      contactEmail: inst.admission_contact_email || "",
      contactAddress: inst.admission_contact_address || "",
    },
    programmes: programmes.rows.map((p) => ({
      id: p.id,
      name: p.name,
      departmentId: p.department_id,
      departmentName: p.department_name,
      degreeAwarded: p.degree_awarded,
      durationYears: p.duration_years,
      level: p.level,
      minDegreeClass: p.min_degree_class,
      minCgpa: p.min_cgpa != null ? Number(p.min_cgpa) : null,
      minCgpaScale: p.min_cgpa_scale || 5,
      acceptingApplications: p.accepting_applications,
      jambCutoff: p.jamb_cutoff,
      entranceExamCutoff: p.entrance_exam_cutoff != null ? Number(p.entrance_exam_cutoff) : null,
      noEntranceTest: !!p.no_entrance_test,
      waecSubjects: p.waec_subjects,
      jambSubjects: p.jamb_subjects,
      submittedCount: p.submitted_count,
    })),
    lists: { ...admissionLists(), degreeClasses: DEGREE_CLASSES },
  };
}

// "Ready to admit?" (2026-10-21): everything admission needs, in one list, with who sets it — so a gap shows up
// before applicants pay, not at the very end. Also a summary of every admission fee in one place.
admissionSetupRouter.get(
  "/staff/admissions/setup/readiness",
  ah(async (req, res) => {
    await ensureAdmissionFlowSchema();
    const id = req.staff.institutionId;
    const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [id])).rows[0];
    const programmes = (
      await pool.query(
        `SELECT p.id, p.name, p.level, p.department_id, d.name AS department_name
         FROM programmes p JOIN departments d ON d.id = p.department_id
         WHERE p.institution_id = $1 AND p.accepting_applications`,
        [id]
      )
    ).rows;
    const fees = (
      await pool.query(
        `SELECT s.department_id, d.name AS department_name, s.level, s.amount
         FROM school_fee_schedule s JOIN departments d ON d.id = s.department_id
         WHERE s.institution_id = $1 ORDER BY d.name, s.level`,
        [id]
      )
    ).rows;
    const current = (await pool.query("SELECT name, current_term FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1", [id])).rows[0];
    const session = inst.application_session_id ? (await pool.query("SELECT name FROM academic_sessions WHERE id = $1", [inst.application_session_id])).rows[0] : null;

    // New students start at 100 level, so each department with an open programme needs its 100-level school fee.
    const depts = [...new Map(programmes.map((p) => [p.department_id, p.department_name])).entries()];
    const missingFees = depts.filter(([d]) => !fees.some((f) => f.department_id === d && f.level === 100)).map(([, name]) => name);
    const money = (v) => (v != null ? `${inst.admission_fee_currency || "NGN"} ${Number(v).toLocaleString("en-NG")}` : null);

    const items = [
      { key: "session", ok: !!session, label: "Admission session", detail: session ? session.name : "Choose the session applicants apply for.", who: "Admissions office (Admission setup)" },
      { key: "programmes", ok: programmes.length > 0, label: "Programmes open for applications", detail: programmes.length ? `${programmes.length} open` : "Open at least one programme.", who: "Admissions office (Programmes & pass marks)" },
      { key: "application_fee", ok: inst.application_fee_amount != null, label: "Application fee", detail: money(inst.application_fee_amount) || "Not set (applications are free).", who: "Admissions office (Admission setup)", optional: true },
      { key: "acceptance_fee", ok: inst.admission_fee_amount != null, label: "Acceptance fee", detail: money(inst.admission_fee_amount) || "Not set — offer letters will not state an amount.", who: "Institution admin (Settings)" },
      { key: "bank", ok: !!(inst.admission_bank_name && inst.admission_bank_account_number), label: "Bank account for fees", detail: inst.admission_bank_account_number ? `${inst.admission_bank_name || ""} ${inst.admission_bank_account_number}`.trim() : "Not set — candidates won't know where to pay.", who: "Institution admin (Settings)" },
      { key: "school_fees", ok: depts.length > 0 && missingFees.length === 0, label: "School fees (100 level)", detail: missingFees.length ? `Missing for: ${missingFees.join(", ")}` : depts.length ? "Set for every department with an open programme." : "Open a programme first.", who: "Institution admin (School-fee schedule)" },
      { key: "matric", ok: !!inst.matric_prefix, label: "Matric number pattern", detail: inst.matric_prefix ? "Set" : "Not set — admissions can't be completed until it is.", who: "Institution admin (Matric number pattern)" },
      { key: "letterhead", ok: !!inst.letterhead_key, label: "Letterhead on offer letters", detail: inst.letterhead_key ? "Uploaded" : "Not uploaded — letters use a plain heading.", who: "Institution admin (Branding)", optional: true },
      { key: "signature", ok: !!(inst.registrar_signature_key && inst.stamp_key), label: "Registrar signature and stamp", detail: inst.registrar_signature_key && inst.stamp_key ? "Uploaded" : "Missing — letters say a signature is applied separately.", who: "Institution admin (Branding)", optional: true },
      { key: "current_session", ok: !!(current && current.current_term), label: "Current session and semester", detail: current && current.current_term ? `${current.name}, term ${current.current_term}` : "Not set — new students' first semester can't be registered automatically.", who: "Institution admin (Sessions)", optional: true },
    ];
    res.json({
      ready: items.filter((i) => !i.optional).every((i) => i.ok),
      items,
      steps: {
        offersNeedRegistrar: inst.admission_offers_need_registrar !== false,
        hodApproval: !!inst.admission_needs_hod_approval,
      },
      fees: {
        currency: inst.admission_fee_currency || "NGN",
        applicationFee: inst.application_fee_amount != null ? Number(inst.application_fee_amount) : null,
        applicationFeePostgraduate: inst.application_fee_pg_amount != null ? Number(inst.application_fee_pg_amount) : null,
        acceptanceFee: inst.admission_fee_amount != null ? Number(inst.admission_fee_amount) : null,
        schoolFees: fees.map((f) => ({ departmentName: f.department_name, level: f.level, amount: Number(f.amount) })),
      },
    });
  })
);

admissionSetupRouter.get(
  "/staff/admissions/setup",
  ah(async (req, res) => res.json(await loadSetup(req.staff.institutionId)))
);

// ---------------------------------------------------------------------------
// Email the application link (2026-10-23). The Admissions HOD types up to 10
// addresses and an optional short note; the SERVER builds the email itself
// (branded layout, Varsitor + university logos) from the institution's own
// settings. Nobody can supply their own HTML or link, so this cannot be used
// to send arbitrary mail from the platform's address. Replies go to the sender.
// ---------------------------------------------------------------------------
const SHARE_EMAIL_MAX_PER_SEND = 10;
const SHARE_EMAIL_MAX_PER_DAY = 30; // per staff member, rolling 24 hours
const SHARE_NOTE_MAX = 500;
const EMAIL_SHAPE = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]+$/;

function shareEscape(s) {
  return String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
}

// "a@x.com, b@y.com\nc@z.com" or an array -> { valid: [...], invalid: [...] } (lower-cased, de-duplicated)
export function parseShareEmails(raw) {
  const parts = (Array.isArray(raw) ? raw : String(raw ?? "").split(/[\s,;]+/)).map((s) => String(s).trim()).filter(Boolean);
  const seen = new Set();
  const valid = [];
  const invalid = [];
  for (const p of parts) {
    const e = p.toLowerCase();
    if (seen.has(e)) continue;
    seen.add(e);
    if (e.length <= 254 && EMAIL_SHAPE.test(e)) valid.push(e);
    else invalid.push(p.slice(0, 80));
  }
  return { valid, invalid };
}

function longDate(iso) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(iso || ""));
  if (!m) return null;
  const d = new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  return d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric" });
}

export function buildShareEmail({ institutionName, link, closeDate, senderName, note }) {
  const closes = longDate(closeDate);
  const noteHtml = note
    ? `<p style="border-left:3px solid #b4842a;padding-left:12px;">${shareEscape(note).replace(/\n/g, "<br>")}<br><span style="color:#5b6470;font-size:13px;">${shareEscape(senderName || institutionName)}</span></p>`
    : "";
  const html =
    `<p>Hello,</p>` +
    noteHtml +
    `<p>You are invited to apply to <strong>${shareEscape(institutionName)}</strong>. Create an account with your email address, choose your programme, upload your documents and follow your application's progress online. No matric number is needed.</p>` +
    (closes ? `<p>Applications close on <strong>${shareEscape(closes)}</strong>.</p>` : "") +
    // A paragraph that starts with a link becomes the button in the branded layout.
    `<p><a href="${shareEscape(link)}">Start your application</a> \u2014 the link opens the application portal, where every programme the university is admitting is listed.</p>`;
  const text =
    `You are invited to apply to ${institutionName}.` +
    (note ? `\n\n${note}` : "") +
    `\n\nCreate an account with your email address, choose your programme, upload your documents and follow your application online. No matric number is needed.` +
    (closes ? `\n\nApplications close on ${closes}.` : "") +
    `\n\n${link}`;
  return { subject: `Apply to ${institutionName} online`, html, text };
}

admissionSetupRouter.post(
  "/staff/admissions/setup/share-email",
  ah(async (req, res) => {
    const body = req.body || {};
    const { valid, invalid } = parseShareEmails(body.emails);
    if (valid.length === 0) throw badRequest(invalid.length ? "None of those look like valid email addresses." : "Enter at least one email address.");
    if (valid.length > SHARE_EMAIL_MAX_PER_SEND) throw badRequest(`You can send to at most ${SHARE_EMAIL_MAX_PER_SEND} addresses at a time.`);
    const note = String(body.note ?? "").replace(/\r\n/g, "\n").trim();
    if (note.length > SHARE_NOTE_MAX) throw badRequest(`Your note must be ${SHARE_NOTE_MAX} characters or fewer.`);
    if (!isMailerConfigured()) {
      throw Object.assign(new Error("Email is not set up on the server yet, so nothing was sent."), { status: 503 });
    }

    const base = (process.env.CLIENT_URL || process.env.CORS_ORIGIN || "").split(",")[0].trim().replace(/\/$/, "");
    if (!base) throw Object.assign(new Error("The server doesn't know the website address yet (CLIENT_URL), so it can't build the link."), { status: 503 });

    const inst = (await pool.query("SELECT name, short_name, application_close_date FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    if (!inst || !inst.short_name) throw badRequest("Set the university's short name first; the application link is built from it.");
    const link = `${base}/apply/${encodeURIComponent(inst.short_name)}`;

    const used = (
      await pool.query(
        `SELECT COALESCE(SUM((after_value->>'sent')::int), 0)::int AS n FROM audit_log
         WHERE institution_id = $1 AND actor_staff_id = $2 AND action = 'admission_link.email' AND created_at > now() - interval '24 hours'`,
        [req.staff.institutionId, req.staff.staffId]
      )
    ).rows[0].n;
    if (used + valid.length > SHARE_EMAIL_MAX_PER_DAY) {
      const left = Math.max(0, SHARE_EMAIL_MAX_PER_DAY - used);
      throw Object.assign(new Error(`Daily limit reached: you can send ${SHARE_EMAIL_MAX_PER_DAY} invitation emails in 24 hours and have ${left} left.`), { status: 429 });
    }

    const sender = (await pool.query("SELECT full_name, email FROM staff WHERE id = $1", [req.staff.staffId])).rows[0] || {};
    const mail = buildShareEmail({
      institutionName: inst.name || inst.short_name,
      link,
      closeDate: dateOnly(inst.application_close_date),
      senderName: sender.full_name,
      note,
    });

    const results = [];
    for (const to of valid) {
      const ok = await sendMail({
        to,
        subject: mail.subject,
        text: mail.text,
        html: mail.html,
        replyTo: sender.email || undefined,
        institutionId: req.staff.institutionId,
      });
      results.push({ email: to, status: ok ? "sent" : "failed" });
    }
    const sent = results.filter((r) => r.status === "sent").length;

    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "admission_link.email",
      entityType: "institution",
      entityId: req.staff.institutionId,
      matricNumber: null,
      before: null,
      after: { requested: valid.length, sent, failed: valid.length - sent, skippedInvalid: invalid.length, noteIncluded: !!note },
    });

    res.json({ results, skipped: invalid.map((e) => ({ email: e, reason: "Not a valid email address" })), sent, failed: valid.length - sent });
  })
);

function optionalInt(value, min, max, label) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isInteger(n) || n < min || n > max) throw badRequest(`${label} must be a whole number from ${min} to ${max}.`);
  return n;
}

admissionSetupRouter.patch(
  "/staff/admissions/setup",
  ah(async (req, res) => {
    const b = req.body || {};
    const sets = [];
    const params = [req.staff.institutionId];
    const set = (col, value) => {
      params.push(value);
      sets.push(`${col} = $${params.length}`);
    };
    if (b.applicationSessionId !== undefined) {
      if (b.applicationSessionId) {
        const s = await pool.query("SELECT id FROM academic_sessions WHERE id = $1 AND institution_id = $2", [b.applicationSessionId, req.staff.institutionId]);
        if (!s.rowCount) throw badRequest("That session doesn't belong to your institution.");
      }
      set("application_session_id", b.applicationSessionId || null);
    }
    if (b.applicationCloseDate !== undefined) {
      if (b.applicationCloseDate && Number.isNaN(Date.parse(b.applicationCloseDate))) throw badRequest("Enter a valid closing date.");
      set("application_close_date", b.applicationCloseDate || null);
    }
    if (b.applicationFee !== undefined) {
      let fee = null;
      if (b.applicationFee !== "" && b.applicationFee !== null) {
        fee = Number(b.applicationFee);
        if (!Number.isFinite(fee) || fee < 0) throw badRequest("Undergraduate application fee must be a non-negative number.");
      }
      set("application_fee_amount", fee);
    }
    if (b.applicationFeePostgraduate !== undefined) {
      let fee = null;
      if (b.applicationFeePostgraduate !== "" && b.applicationFeePostgraduate !== null) {
        fee = Number(b.applicationFeePostgraduate);
        if (!Number.isFinite(fee) || fee < 0) throw badRequest("Postgraduate application fee must be a non-negative number.");
      }
      set("application_fee_pg_amount", fee);
    }
    if (b.minWaecGrade !== undefined) {
      if (!WAEC_GRADES.includes(b.minWaecGrade)) throw badRequest("Choose a WAEC grade from the list.");
      set("admission_min_waec_grade", b.minWaecGrade);
    }
    if (b.jambCutoff !== undefined) set("admission_jamb_cutoff", optionalInt(b.jambCutoff, 0, 400, "JAMB cut-off"));
    if (b.minAge !== undefined) set("admission_min_age", optionalInt(b.minAge, 10, 60, "Minimum age"));
    if (b.maxWaecSittings !== undefined) set("admission_max_waec_sittings", Number(b.maxWaecSittings) === 1 ? 1 : 2);
    if (b.entranceExamMaxScore !== undefined) {
      const max = optionalInt(b.entranceExamMaxScore, 1, 1000, "Entrance exam maximum score");
      set("entrance_exam_max_score", max ?? 100);
    }
    if (b.applicationsOpen !== undefined) set("applications_open", !!b.applicationsOpen);
    if (b.portalTheme !== undefined) {
      if (!PORTAL_THEMES.includes(b.portalTheme)) throw badRequest("Choose one of the portal colours.");
      set("portal_theme", b.portalTheme);
    }
    if (b.contactPhone !== undefined) {
      const phone = contactText(b.contactPhone, 120, "Phone number(s)");
      if (phone && !/^[0-9+()\-\s,\/]+$/.test(phone)) throw badRequest("Phone numbers can only contain digits, spaces, +, - and brackets. Separate two numbers with a comma.");
      set("admission_contact_phone", phone);
    }
    if (b.contactEmail !== undefined) {
      const email = contactText(b.contactEmail, 160, "Email address");
      if (email && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw badRequest("Enter a valid contact email address.");
      set("admission_contact_email", email ? email.toLowerCase() : null);
    }
    if (b.contactAddress !== undefined) set("admission_contact_address", contactText(b.contactAddress, 300, "Address"));

    if (sets.length) {
      await pool.query(`UPDATE institutions SET ${sets.join(", ")} WHERE id = $1`, params);
    }
    const setup = await loadSetup(req.staff.institutionId);
    if (setup.settings.applicationsOpen && !setup.settings.applicationSessionId) {
      await pool.query("UPDATE institutions SET applications_open = false WHERE id = $1", [req.staff.institutionId]);
      throw badRequest("Choose the admission session before opening applications.");
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "admission_setup.update",
      entityType: "institution",
      entityId: req.staff.institutionId,
      matricNumber: null,
      before: null,
      after: setup.settings,
    });
    res.json(setup);
  })
);

// ---------------------------------------------------------------------
// Programme creation (2026-10-04, Uchay: "programme creation to sit with
// Admission"). The Admissions HOD creates every programme, assigns it to
// an academic department, states its duration and whether it is
// undergraduate or postgraduate. Department HODs no longer create or edit
// programmes; they see their department's list read-only.
// ---------------------------------------------------------------------
async function checkAcademicDepartment(institutionId, departmentId) {
  if (!departmentId) throw badRequest("Choose the department this programme belongs to.");
  const d = await pool.query("SELECT id, is_admissions FROM departments WHERE id = $1 AND institution_id = $2", [departmentId, institutionId]);
  if (!d.rowCount) throw badRequest("That department doesn't belong to your institution.");
  if (d.rows[0].is_admissions) throw badRequest("A programme belongs to an academic department, not the admissions office.");
}

function parseDuration(value) {
  const n = Number(value);
  if (!Number.isInteger(n) || n < 1 || n > 10) throw badRequest("Duration must be a whole number of years from 1 to 10.");
  return n;
}

admissionSetupRouter.post(
  "/staff/admissions/programmes",
  ah(async (req, res) => {
    const b = req.body || {};
    const name = String(b.name || "").trim();
    if (!name) throw badRequest("Enter the programme name (e.g. Biochemistry).");
    if (b.level !== "undergraduate" && b.level !== "postgraduate") throw badRequest("Choose Undergraduate or Postgraduate.");
    await checkAcademicDepartment(req.staff.institutionId, b.departmentId);
    const years = parseDuration(b.durationYears);
    let created;
    try {
      created = (
        await pool.query(
          `INSERT INTO programmes (institution_id, department_id, name, duration_years, level, degree_awarded, created_by)
           VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
          [req.staff.institutionId, b.departmentId, name, years, b.level, String(b.degreeAwarded || "").trim() || null, req.staff.staffId]
        )
      ).rows[0];
    } catch (err) {
      if (err.code === "23505") throw badRequest(`A programme named "${name}" already exists in that department.`);
      throw err;
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "programme.create",
      entityType: "programme",
      entityId: created.id,
      matricNumber: null,
      before: null,
      after: { name, departmentId: b.departmentId, durationYears: years, level: b.level },
    });
    res.status(201).json({ ...(await loadSetup(req.staff.institutionId)), createdId: created.id });
  })
);

// DELETE /staff/admissions/programmes/:id — only a programme nothing uses
// yet (no applications, students, courses or admission candidates). One
// in use is closed to applications instead.
admissionSetupRouter.delete(
  "/staff/admissions/programmes/:id",
  ah(async (req, res) => {
    const p = (await pool.query("SELECT id, name FROM programmes WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
    if (!p) return res.status(404).json({ error: "Programme not found." });
    const used = (
      await pool.query(
        `SELECT (SELECT count(*) FROM applications WHERE programme_id = $1)
              + (SELECT count(*) FROM students WHERE programme_id = $1)
              + (SELECT count(*) FROM courses WHERE programme_id = $1)
              + (SELECT count(*) FROM admission_candidates WHERE programme_id = $1) AS n`,
        [p.id]
      )
    ).rows[0].n;
    if (Number(used) > 0) {
      throw badRequest(`"${p.name}" is already used by applications, students or courses, so it can't be deleted. Untick "Accepting applications" to close it instead.`);
    }
    try {
      await pool.query("DELETE FROM programmes WHERE id = $1", [p.id]);
    } catch (err) {
      if (err.code === "23503") throw badRequest(`"${p.name}" is in use elsewhere, so it can't be deleted. Close it to applications instead.`);
      throw err;
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "programme.delete",
      entityType: "programme",
      entityId: p.id,
      matricNumber: null,
      before: { name: p.name },
      after: null,
    });
    res.json(await loadSetup(req.staff.institutionId));
  })
);

admissionSetupRouter.put(
  "/staff/admissions/programmes/:id",
  ah(async (req, res) => {
    const b = req.body || {};
    const prog = await pool.query("SELECT id, level FROM programmes WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId]);
    if (!prog.rowCount) return res.status(404).json({ error: "Programme not found." });
    // Name and department (Admissions HOD owns programme creation).
    let newName = null;
    if (b.name !== undefined) {
      newName = String(b.name || "").trim();
      if (!newName) throw badRequest("The programme name can't be blank.");
    }
    let newDept = null;
    if (b.departmentId !== undefined && b.departmentId) {
      await checkAcademicDepartment(req.staff.institutionId, b.departmentId);
      newDept = b.departmentId;
    }

    const waec = [...new Set((b.waecSubjects || []).filter(Boolean).map(String))];
    const jamb = [...new Set((b.jambSubjects || []).filter(Boolean).map(String))];
    for (const s of waec) if (!WAEC_SUBJECTS.includes(s)) throw badRequest(`"${s}" isn't a WAEC subject on the list.`);
    for (const s of jamb) if (!JAMB_SUBJECTS.includes(s)) throw badRequest(`"${s}" isn't a JAMB subject on the list.`);
    if (waec.length > 5) throw badRequest("Choose exactly 5 WAEC subjects.");
    if (jamb.length > 4) throw badRequest("Choose exactly 4 JAMB subjects.");
    const accepting = !!b.acceptingApplications;
    const level = b.level === "postgraduate" || b.level === "undergraduate" ? b.level : null;
    const isPg = (level || prog.rows[0].level) === "postgraduate";
    const minDegreeClass = DEGREE_CLASS_KEYS.includes(b.minDegreeClass) ? b.minDegreeClass : null;
    const minCgpaScale = Number(b.minCgpaScale) === 4 ? 4 : 5;
    let durationYears = null;
    if (b.durationYears !== "" && b.durationYears !== null && b.durationYears !== undefined) {
      durationYears = Number(b.durationYears);
      if (!Number.isInteger(durationYears) || durationYears < 1 || durationYears > 10) throw badRequest("Duration must be a whole number of years from 1 to 10.");
    }
    let minCgpa = null;
    if (b.minCgpa !== "" && b.minCgpa !== null && b.minCgpa !== undefined) {
      minCgpa = Number(b.minCgpa);
      if (!Number.isFinite(minCgpa) || minCgpa < 0 || minCgpa > minCgpaScale) throw badRequest("Minimum CGPA must be between 0 and " + minCgpaScale + ".");
    }
    if (accepting && isPg) {
      if (!minDegreeClass) throw badRequest("Choose the minimum first-degree class before opening this postgraduate programme.");
      if (minCgpa == null) throw badRequest("Enter the minimum CGPA before opening this postgraduate programme.");
    }
    if (accepting) {
      if (!isPg && waec.length !== 5) throw badRequest("Choose all 5 required WAEC subjects before opening this programme for applications.");
      if (!isPg && jamb.length !== 4) throw badRequest("Choose all 4 required JAMB subjects before opening this programme for applications.");
      if (!isPg && !jamb.includes(JAMB_ENGLISH)) throw badRequest(`The JAMB subjects must include ${JAMB_ENGLISH}.`);
      if (!String(b.degreeAwarded || "").trim()) throw badRequest("Enter the degree awarded (e.g. B.Sc. Computer Science).");
    }
    const jambCutoff = optionalInt(b.jambCutoff, 0, 400, "JAMB cut-off");
    let entranceCutoff = null;
    if (b.entranceExamCutoff !== "" && b.entranceExamCutoff !== null && b.entranceExamCutoff !== undefined) {
      entranceCutoff = Number(b.entranceExamCutoff);
      if (!Number.isFinite(entranceCutoff) || entranceCutoff < 0) throw badRequest("Entrance exam cut-off must be a non-negative number.");
    }

    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      if (newName || newDept) {
        try {
          await client.query("UPDATE programmes SET name = COALESCE($2, name), department_id = COALESCE($3, department_id) WHERE id = $1", [req.params.id, newName, newDept]);
        } catch (err) {
          if (err.code === "23505") throw badRequest("A programme with that name already exists in that department.");
          throw err;
        }
      }
      await client.query(
        "UPDATE programmes SET degree_awarded = $2, accepting_applications = $3, jamb_cutoff = $4, entrance_exam_cutoff = $5, level = COALESCE($6, level), min_degree_class = $7, min_cgpa = $8, min_cgpa_scale = $9, duration_years = COALESCE($10, duration_years) WHERE id = $1",
        [req.params.id, String(b.degreeAwarded || "").trim() || null, accepting, jambCutoff, entranceCutoff, level, minDegreeClass, minCgpa, minCgpaScale, durationYears]
      );
      // "No entrance test": applicants who meet the other rules qualify without a test score. Left out = unchanged.
      if (typeof b.noEntranceTest === "boolean") {
        await ensureAdmissionFlowSchema();
        await client.query("UPDATE programmes SET no_entrance_test = $2 WHERE id = $1", [req.params.id, b.noEntranceTest]);
      }
      await client.query("DELETE FROM programme_required_subjects WHERE programme_id = $1", [req.params.id]);
      for (const s of waec) {
        await client.query("INSERT INTO programme_required_subjects (programme_id, exam, subject) VALUES ($1, 'waec', $2)", [req.params.id, s]);
      }
      for (const s of jamb) {
        await client.query("INSERT INTO programme_required_subjects (programme_id, exam, subject) VALUES ($1, 'jamb', $2)", [req.params.id, s]);
      }
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "programme.admission_update",
      entityType: "programme",
      entityId: req.params.id,
      matricNumber: null,
      before: null,
      after: { degreeAwarded: b.degreeAwarded, acceptingApplications: accepting, jambCutoff, entranceExamCutoff: entranceCutoff, noEntranceTest: b.noEntranceTest, waec, jamb },
    });
    res.json(await loadSetup(req.staff.institutionId));
  })
);

// ---------------------------------------------------------------------
// Admissions HOD — which department is admissions, and am I its HOD?
// (any staff can ask; drives whether the HOD page shows the admissions
// sections).
// ---------------------------------------------------------------------
admissionSetupRouter.get(
  "/staff/admissions/me",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    res.json({
      department: dept ? { id: dept.id, name: dept.name } : null,
      isAdmissionsHod: !!dept && dept.head_staff_id === req.staff.staffId,
    });
  })
);

// ---------------------------------------------------------------------
// Entrance tests (2026-09-29) — one test paper per programme. A test
// paper is a course in the admissions department, built and run with
// the normal staff tabs (Question builder -> Monitoring -> Grading). Here
// the Admissions HOD links each programme to its test, adds that
// programme's qualifying applicants to the paper's roster, and releases
// results. Scores flow into the applications list automatically once
// graded. A programme with no test of its own uses the default test.
// ---------------------------------------------------------------------
async function loadPapers(institutionId, deptId) {
  const courses = await pool.query(
    `SELECT c.id, c.code, c.title, c.coordinator_id, s.full_name AS coordinator_name, s.email AS coordinator_email,
            (SELECT count(*)::int FROM course_roster r WHERE r.course_id = c.id AND r.archived_at IS NULL) AS roster_count
     FROM courses c LEFT JOIN staff s ON s.id = c.coordinator_id
     WHERE c.institution_id = $1 AND c.department_id = $2 AND c.archived_at IS NULL
     ORDER BY c.created_at DESC`,
    [institutionId, deptId]
  );
  const exams = await pool.query(
    `SELECT e.id, e.title, e.code, e.course_id, e.starts_at, e.ends_at, e.duration_minutes, e.max_students, e.is_published,
            (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.status IN ('submitted','auto_submitted')) AS submitted_count
     FROM exams e WHERE e.course_id = ANY($1::uuid[]) ORDER BY e.starts_at DESC`,
    [courses.rows.map((c) => c.id)]
  );
  return courses.rows.map((c) => ({
    id: c.id,
    code: c.code,
    title: c.title,
    coordinator: c.coordinator_id ? { id: c.coordinator_id, name: c.coordinator_name, email: c.coordinator_email } : null,
    rosterCount: c.roster_count,
    exams: exams.rows.filter((e) => e.course_id === c.id).map((e) => ({
      id: e.id,
      title: e.title,
      code: e.code,
      startsAt: e.starts_at,
      endsAt: e.ends_at,
      durationMinutes: e.duration_minutes,
      maxStudents: e.max_students,
      isPublished: e.is_published,
      submittedCount: e.submitted_count,
    })),
  }));
}

admissionSetupRouter.get(
  "/staff/admissions/entrance",
  ah(async (req, res) => {
    await ensureAdmissionFlowSchema();
    const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const papers = await loadPapers(req.staff.institutionId, dept.id);
    const examToCourse = new Map();
    for (const c of papers) for (const e of c.exams) examToCourse.set(e.id, c.id);
    const sid = inst.application_session_id;
    const programmes = await pool.query(
      `SELECT p.id, p.name, p.degree_awarded, p.accepting_applications, p.entrance_exam_cutoff, p.entrance_exam_id, p.no_entrance_test, d.name AS department_name,
              (SELECT count(*)::int FROM applications a WHERE a.programme_id = p.id AND a.status = 'submitted' AND a.academic_session_id = $2) AS submitted_count
       FROM programmes p JOIN departments d ON d.id = p.department_id
       WHERE p.institution_id = $1
       ORDER BY p.accepting_applications DESC, d.name, p.name`,
      [req.staff.institutionId, sid]
    );
    // How many of each programme's applicants are on the roster of the
    // paper that programme uses.
    const onRoster = await pool.query(
      `SELECT a.programme_id, r.course_id, count(*)::int AS n
       FROM applications a
       JOIN course_roster r ON r.matric_number = a.application_number AND r.archived_at IS NULL
       JOIN courses c ON c.id = r.course_id AND c.department_id = $2
       WHERE a.institution_id = $1 AND a.academic_session_id = $3 AND a.status = 'submitted'
       GROUP BY a.programme_id, r.course_id`,
      [req.staff.institutionId, dept.id, sid]
    );
    res.json({
      department: { id: dept.id, name: dept.name },
      defaultExamId: inst.entrance_exam_id,
      resultsReleased: inst.entrance_results_released,
      maxScore: inst.entrance_exam_max_score || 100,
      papers,
      programmes: programmes.rows.map((p) => {
        const examId = p.entrance_exam_id || inst.entrance_exam_id || null;
        const courseId = examId ? examToCourse.get(examId) || null : null;
        return {
          id: p.id,
          name: p.degree_awarded || p.name,
          departmentName: p.department_name,
          acceptingApplications: p.accepting_applications,
          cutoff: p.entrance_exam_cutoff != null ? Number(p.entrance_exam_cutoff) : null,
          noEntranceTest: !!p.no_entrance_test,
          examId: p.entrance_exam_id,
          usesDefault: !p.entrance_exam_id && !!inst.entrance_exam_id,
          submittedCount: p.submitted_count,
          onRoster: courseId ? onRoster.rows.find((r) => r.programme_id === p.id && r.course_id === courseId)?.n || 0 : 0,
        };
      }),
    });
  })
);

async function checkPaperExam(examId, deptId) {
  if (!examId) return;
  const e = await pool.query(
    "SELECT e.id FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1 AND c.department_id = $2",
    [examId, deptId]
  );
  if (!e.rowCount) throw badRequest("Choose a test from one of the admissions office's own test papers.");
}

// PATCH /staff/admissions/entrance — default test paper + results release.
admissionSetupRouter.patch(
  "/staff/admissions/entrance",
  ah(async (req, res) => {
    const b = req.body || {};
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const examId = b.defaultExamId !== undefined ? b.defaultExamId : b.entranceExamId;
    if (examId !== undefined) {
      await checkPaperExam(examId, dept.id);
      await pool.query("UPDATE institutions SET entrance_exam_id = $2 WHERE id = $1", [req.staff.institutionId, examId || null]);
      if (examId) try { await autoRoster(req.staff.institutionId); } catch (err) { console.error("auto roster skipped:", err.message); }
    }
    if (b.resultsReleased !== undefined) {
      await pool.query("UPDATE institutions SET entrance_results_released = $2 WHERE id = $1", [req.staff.institutionId, !!b.resultsReleased]);
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "admission_entrance.update",
      entityType: "institution",
      entityId: req.staff.institutionId,
      matricNumber: null,
      before: null,
      after: { defaultExamId: examId, resultsReleased: b.resultsReleased },
    });
    res.json({ ok: true });
  })
);

// PATCH /staff/admissions/programmes/:id/test-paper — which test a
// programme's applicants take (blank = use the default test).
admissionSetupRouter.patch(
  "/staff/admissions/programmes/:id/test-paper",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const examId = req.body?.examId || null;
    await checkPaperExam(examId, dept.id);
    const r = await pool.query(
      "UPDATE programmes SET entrance_exam_id = $3 WHERE id = $1 AND institution_id = $2 RETURNING id, name",
      [req.params.id, req.staff.institutionId, examId]
    );
    if (!r.rowCount) return res.status(404).json({ error: "Programme not found." });
    if (examId) try { await autoRoster(req.staff.institutionId, { programmeId: r.rows[0].id }); } catch (err) { console.error("auto roster skipped:", err.message); }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "admission_entrance.programme_test",
      entityType: "programme",
      entityId: r.rows[0].id,
      matricNumber: null,
      before: null,
      after: { examId },
    });
    res.json({ ok: true });
  })
);

// Add every qualifying applicant (submitted, eligible, application fee
// confirmed or not required) — optionally for one programme only — to a
// test paper's roster, under their application number. Safe to run
// again: only adds new ones.
async function syncRoster(req, course, programmeId) {
  await ensureAdmissionFlowSchema();
  const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
  if (!inst.application_session_id) throw badRequest("Choose the admission session in Admissions setup first.");
  const programmes = await pool.query(
    `SELECT p.id, p.name, p.degree_awarded, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff, p.entrance_exam_cutoff, p.no_entrance_test,
            COALESCE(array_agg(rs.subject) FILTER (WHERE rs.exam = 'waec'), '{}') AS waec_subjects,
            COALESCE(array_agg(rs.subject) FILTER (WHERE rs.exam = 'jamb'), '{}') AS jamb_subjects
     FROM programmes p LEFT JOIN programme_required_subjects rs ON rs.programme_id = p.id
     WHERE p.institution_id = $1 GROUP BY p.id`,
    [req.staff.institutionId]
  );
  const progMap = new Map(programmes.rows.map((p) => [p.id, p]));
  const apps = await pool.query(
    "SELECT * FROM applications WHERE institution_id = $1 AND academic_session_id = $2 AND status = 'submitted' AND application_number IS NOT NULL",
    [req.staff.institutionId, inst.application_session_id]
  );
  let added = 0;
  let alreadyOn = 0;
  let notQualified = 0;
  for (const a of apps.rows) {
    if (programmeId && a.programme_id !== programmeId) continue;
    if (progMap.get(a.programme_id)?.no_entrance_test) continue; // admits without a test: never on a roster
    const ev = evaluateApplication(a, progMap.get(a.programme_id), inst);
    if (!ev.eligible) {
      notQualified += 1;
      continue;
    }
    const name = [a.first_name, a.middle_name, a.surname].filter(Boolean).join(" ");
    // The applicant's test-taker record (status 'applicant' keeps it
    // out of every ordinary student list).
    let studentId = a.student_id;
    if (!studentId) {
      const st = await pool.query(
        `INSERT INTO students (institution_id, matric_number, full_name, email, status)
         VALUES ($1, $2, $3, $4, 'applicant')
         ON CONFLICT DO NOTHING RETURNING id`,
        [req.staff.institutionId, a.application_number, name, a.email]
      );
      studentId = st.rows[0]?.id
        || (await pool.query("SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2", [req.staff.institutionId, a.application_number])).rows[0]?.id;
      await pool.query("UPDATE applications SET student_id = $2 WHERE id = $1", [a.id, studentId]);
    }
    const r = await pool.query(
      `INSERT INTO course_roster (course_id, matric_number, full_name, email, registered_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (course_id, matric_number) DO UPDATE SET archived_at = NULL
       RETURNING (xmax = 0) AS inserted`,
      [course.id, a.application_number, name, a.email]
    );
    if (r.rows[0]?.inserted) added += 1;
    else alreadyOn += 1;
  }
  await recordActivity({
    institutionId: req.staff.institutionId,
    actorStaffId: req.staff.staffId,
    actorRole: "admissions_hod",
    action: "admission_entrance.roster_sync",
    entityType: "course",
    entityId: course.id,
    matricNumber: null,
    before: null,
    after: { programmeId: programmeId || null, added, alreadyOn, notQualified },
  });
  return { added, alreadyOn, notQualified };
}

// POST /staff/admissions/programmes/:id/roster-sync — this programme's
// qualifying applicants onto the roster of the test paper it uses.
admissionSetupRouter.post(
  "/staff/admissions/programmes/:id/roster-sync",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const inst = (await pool.query("SELECT entrance_exam_id FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const p = (await pool.query("SELECT id, entrance_exam_id FROM programmes WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
    if (!p) return res.status(404).json({ error: "Programme not found." });
    const examId = p.entrance_exam_id || inst.entrance_exam_id;
    if (!examId) throw badRequest("Choose this programme's test first.");
    const course = (
      await pool.query("SELECT c.* FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1 AND c.department_id = $2", [examId, dept.id])
    ).rows[0];
    if (!course) throw badRequest("That test is no longer in the admissions office — choose another.");
    res.json(await syncRoster(req, course, p.id));
  })
);

// POST /staff/admissions/courses/:courseId/roster-sync — every programme's
// qualifying applicants (or one, with body.programmeId) onto a paper.
admissionSetupRouter.post(
  "/staff/admissions/courses/:courseId/roster-sync",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const course = (await pool.query("SELECT * FROM courses WHERE id = $1 AND department_id = $2", [req.params.courseId, dept.id])).rows[0];
    if (!course) return res.status(404).json({ error: "That test paper isn't in the admissions office." });
    res.json(await syncRoster(req, course, req.body?.programmeId || null));
  })
);

// ---------------------------------------------------------------------
// Admission staff (2026-09-29) — the people who set, invigilate and grade
// the entrance tests. The Admissions HOD adds them by email (they must
// already have a staff account — staff sign up with their institution
// email) onto one test paper or all of them: "invigilator" (monitoring)
// or "co_lecturer" (question setting and grading too). Someone with no
// home department gets the admissions office as theirs.
// ---------------------------------------------------------------------
admissionSetupRouter.get(
  "/staff/admissions/staff",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const r = await pool.query(
      `WITH papers AS (SELECT id, code, title, coordinator_id FROM courses WHERE department_id = $1 AND archived_at IS NULL),
            links AS (
              SELECT coordinator_id AS staff_id, id AS course_id, 'coordinator' AS role FROM papers WHERE coordinator_id IS NOT NULL
              UNION ALL
              SELECT ci.staff_id, ci.course_id, ci.role FROM course_invigilators ci JOIN papers p ON p.id = ci.course_id
            ),
            people AS (
              SELECT staff_id FROM links
              UNION SELECT id FROM staff WHERE department_id = $1
            )
       SELECT s.id, s.full_name, s.email, COALESCE(s.department_id = $1, false) AS home_here,
              COALESCE(json_agg(json_build_object('courseId', l.course_id, 'code', p.code, 'title', p.title, 'role', l.role))
                       FILTER (WHERE l.course_id IS NOT NULL), '[]') AS papers
       FROM people pe
       JOIN staff s ON s.id = pe.staff_id
       LEFT JOIN links l ON l.staff_id = s.id
       LEFT JOIN papers p ON p.id = l.course_id
       GROUP BY s.id
       ORDER BY s.full_name`,
      [dept.id]
    );
    res.json({
      department: { id: dept.id, name: dept.name, headStaffId: dept.head_staff_id },
      staff: r.rows.map((s) => ({ id: s.id, name: s.full_name, email: s.email, homeHere: s.home_here, papers: s.papers })),
    });
  })
);

admissionSetupRouter.post(
  "/staff/admissions/staff",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (!email) throw badRequest("Enter the staff member's email.");
    const role = req.body?.role === "co_lecturer" ? "co_lecturer" : "invigilator";
    const target = (
      await pool.query("SELECT id, full_name, email, department_id FROM staff WHERE institution_id = $1 AND lower(email) = $2", [req.staff.institutionId, email])
    ).rows[0];
    if (!target) {
      return res.status(404).json({ error: "No staff account with that email yet. Ask them to sign up on the staff sign-in page with their institution email, then add them here." });
    }
    if (await isNonAcademicOfficer(req.staff.institutionId, target.id)) {
      return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
    }
    const papers = await pool.query(
      "SELECT id, coordinator_id FROM courses WHERE department_id = $1 AND archived_at IS NULL" + (req.body?.courseId ? " AND id = $2" : ""),
      req.body?.courseId ? [dept.id, req.body.courseId] : [dept.id]
    );
    if (req.body?.courseId && !papers.rowCount) return res.status(404).json({ error: "That test paper isn't in the admissions office." });
    let added = 0;
    for (const p of papers.rows) {
      if (p.coordinator_id === target.id) continue;
      const r = await pool.query(
        `INSERT INTO course_invigilators (course_id, staff_id, added_by, role) VALUES ($1,$2,$3,$4)
         ON CONFLICT (course_id, staff_id) DO UPDATE SET role = EXCLUDED.role RETURNING id`,
        [p.id, target.id, req.staff.staffId, role]
      );
      added += r.rowCount;
    }
    let homeSet = false;
    if (!target.department_id) {
      await pool.query("UPDATE staff SET department_id = $2 WHERE id = $1", [target.id, dept.id]);
      homeSet = true;
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "admission_staff.add",
      entityType: "staff",
      entityId: target.id,
      matricNumber: null,
      before: null,
      after: { role, papers: added, homeDepartmentSet: homeSet },
    });
    res.status(201).json({ staff: { id: target.id, name: target.full_name, email: target.email }, papers: added, homeSet });
  })
);

// DELETE /staff/admissions/staff/:staffId?courseId= — take someone off one
// test paper (or every paper). Coordinators are changed on the paper itself.
admissionSetupRouter.delete(
  "/staff/admissions/staff/:staffId",
  ah(async (req, res) => {
    const dept = await loadAdmissionsDepartment(req.staff.institutionId);
    const params = [dept.id, req.params.staffId];
    let sql = `DELETE FROM course_invigilators ci USING courses c
               WHERE c.id = ci.course_id AND c.department_id = $1 AND ci.staff_id = $2`;
    if (req.query.courseId) {
      sql += " AND c.id = $3";
      params.push(req.query.courseId);
    }
    const r = await pool.query(sql, params);
    // Also let go of a home department that only pointed here, when asked.
    if (req.query.release === "1") {
      await pool.query("UPDATE staff SET department_id = NULL WHERE id = $1 AND department_id = $2 AND id <> $3", [req.params.staffId, dept.id, dept.head_staff_id]);
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "admissions_hod",
      action: "admission_staff.remove",
      entityType: "staff",
      entityId: req.params.staffId,
      matricNumber: null,
      before: null,
      after: { removedFrom: r.rowCount, courseId: req.query.courseId || "all" },
    });
    res.json({ removed: r.rowCount });
  })
);
