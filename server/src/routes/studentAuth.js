// Student portal login (see DECISIONS.md "Student portal"). Students
// were never a login-based concept before this — they're created
// lazily by matric number the moment they join a specific exam or
// lecture, with no password anywhere. This adds an actual account on
// top of that same identity, gated the same way everything else
// roster-based is gated: a matric number has to actually appear on the
// institution's course rosters before a password can be set for it —
// registering isn't "create any account you like," it's "claim the
// student record that already describes you."
//
// Institution context is a short_name (e.g. "DUFUHS") rather than an
// institution_id, since that's the only institution-identifying thing a
// student could plausibly know or be told — matric numbers are only
// unique within an institution (see schema.sql), so this is required on
// both register and login, not optional.

import { Router } from "express";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { pool } from "../db/pool.js";
import { syncAutoRoster } from "../lib/autoRoster.js";
import { fillStudentStanding, ensureStandingColumns, examLabel, validLevel, validStage, stageAllowed, programmeChoices, choiceOut } from "../lib/studentStanding.js";
import { signStudentToken } from "../lib/auth.js";
import { passwordProblem } from "../lib/passwordRules.js";
import { storedResetToken, resetTokenLookup } from "../lib/tokenHash.js";
import { revokeAllStudentSessions } from "../lib/sessions.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";
import { sendMail } from "../lib/mailer.js";
import { properName } from "../lib/nameCase.js";

export const studentAuthRouter = Router();

const MIN_PASSWORD_LENGTH = 8;
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // same 1-hour window as routes/auth.js's staff flow, see its comment

function resetUrlFor(token) {
  const configured = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";
  const base = (configured.split(",")[0] || "").trim().replace(/\/$/, "");
  return `${base || "https://your-institution-portal"}/student/reset-password/${token}`;
}

async function loadInstitutionByShortName(shortName) {
  const res = await pool.query(
    "SELECT * FROM institutions WHERE lower(short_name) = lower($1)",
    [(shortName || "").trim()]
  );
  return res.rows[0] || null;
}

// currentLevel/department (see DECISIONS.md "Student-visible level and
// department") come straight off the students row (+ a departments
// join for the name) — set manually by staff (Institution Admin ->
// student search, or HOD promotion) or by the onboarding script, never
// by the student themselves. Both are nullable: a student nobody has
// set these for yet just doesn't show that line.
function studentPayload(student, institution) {
  return {
    id: student.id,
    fullName: student.full_name,
    matricNumber: student.matric_number,
    email: student.email,
    currentLevel: student.current_level ?? null,
    // 2026-11-02: the professional exam block ("2nd DPT") and who set the level (a student may correct their own unless staff set it).
    professionalStage: student.professional_stage ?? null,
    examLabel: examLabel(student.professional_stage, student.programme_exam_name),
    levelSource: student.level_source ?? null,
    departmentName: student.department_name ?? null,
    departmentShortCode: student.department_short_code ?? null,
    // Programme (2026-09-29) — same "nullable, staff-set" shape as
    // currentLevel/department above; a student with no programme set
    // yet just doesn't show this line (see schema.sql's programme_id
    // comment on students).
    programmeName: student.programme_name ?? null,
    institutionId: institution.id,
    institutionName: institution.name,
    institutionShort: institution.short_name,
  };
}

async function loadStudentWithDepartment(institutionId, matric) {
  await ensureStandingColumns();
  const res = await pool.query(
    `SELECT s.*, d.name AS department_name, d.short_code AS department_short_code, p.name AS programme_name, p.exam_name AS programme_exam_name
     FROM students s
     LEFT JOIN departments d ON d.id = s.department_id
     LEFT JOIN programmes p ON p.id = s.programme_id
     WHERE s.institution_id = $1 AND s.matric_number = $2`,
    [institutionId, matric]
  );
  return res.rows[0] || null;
}

// ---- Sign-up by one-time email code -----------------------------------
let signupTableReady = false;
async function ensureSignupTable() {
  if (signupTableReady) return;
  await pool.query(`
    CREATE TABLE IF NOT EXISTS student_signup_codes (
      id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      matric_number  TEXT NOT NULL,
      code_hash      TEXT NOT NULL,
      expires_at     TIMESTAMPTZ NOT NULL,
      attempts       INTEGER NOT NULL DEFAULT 0,
      consumed_at    TIMESTAMPTZ,
      created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS idx_student_signup_codes_lookup ON student_signup_codes(institution_id, matric_number, created_at DESC);
  `);
  signupTableReady = true;
}

function hashSignupCode(matric, code) {
  return crypto.createHash("sha256").update(`${matric}:${String(code).trim()}:${process.env.JWT_SECRET || ""}`).digest("hex");
}

function maskEmail(email) {
  const [user, domain] = String(email).split("@");
  if (!domain) return "your email";
  return `${user.slice(0, 1)}${"*".repeat(Math.max(2, Math.min(6, user.length - 1)))}@${domain}`;
}

// Decides whether this matric number may sign up, and where its email is.
async function signupEligibility(institution, matric) {
  const rosterRes = await pool.query(
    `SELECT r.full_name, r.email FROM course_roster r
     JOIN courses c ON c.id = r.course_id
     WHERE c.institution_id = $1 AND r.matric_number = $2
       AND r.archived_at IS NULL AND c.archived_at IS NULL
     LIMIT 1`,
    [institution.id, matric]
  );
  const rosterEntry = rosterRes.rows[0] || null;
  const st = await pool.query("SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2", [institution.id, matric]);
  const student = st.rows[0] || null;
  if (student && student.password_hash) {
    return { status: 409, error: "This matric number already has a portal account — sign in instead." };
  }
  if (student && student.status === "applicant") {
    return { status: 400, error: "That's an application number, not a matric number — sign in to the admission portal instead." };
  }
  if (!student && !rosterEntry) {
    return { status: 403, error: "We can't find that matric number at this institution. Contact your Institution admin to be added." };
  }
  const email = ((student && student.email) || (rosterEntry && rosterEntry.email) || "").trim() || null;
  // Every sign-up needs an email on file: the one-time code is sent there (2026-11-05; the old no-email roster rule is gone).
  if (!email) {
    return { status: 403, error: "Your institution has no email address for you. Ask your department to add it, then sign up." };
  }
  return { student, rosterEntry, email };
}

async function verifySignupCode(institutionId, matric, code) {
  await ensureSignupTable();
  if (!code || !/^\d{6}$/.test(String(code).trim())) return { ok: false, error: "Enter the 6-digit code we emailed you." };
  const r = await pool.query(
    `SELECT * FROM student_signup_codes
     WHERE institution_id = $1 AND matric_number = $2 AND consumed_at IS NULL AND expires_at > now()
     ORDER BY created_at DESC LIMIT 1`,
    [institutionId, matric]
  );
  const row = r.rows[0];
  if (!row) return { ok: false, error: "That code has expired or was never sent. Request a new one." };
  if (row.attempts >= 5) return { ok: false, error: "Too many wrong attempts. Request a new code." };
  const given = Buffer.from(hashSignupCode(matric, code));
  const stored = Buffer.from(row.code_hash);
  if (given.length !== stored.length || !crypto.timingSafeEqual(given, stored)) {
    await pool.query("UPDATE student_signup_codes SET attempts = attempts + 1 WHERE id = $1", [row.id]);
    return { ok: false, error: "That code is not correct." };
  }
  await pool.query("UPDATE student_signup_codes SET consumed_at = now() WHERE id = $1", [row.id]);
  return { ok: true };
}

// What the sign-up form needs to know about a matric number before the student types anything: has staff already
// set their level (then the form does not ask), and which professional exam numbers their programme has (if it is known).
async function standingHint(institutionId, student, matric) {
  await ensureStandingColumns();
  const staffSet = !!(student && student.level_source === "staff" && student.current_level);
  let programme = null;
  if (student && student.programme_id) {
    programme = (await pool.query("SELECT exam_name, exam_first, exam_last FROM programmes WHERE id = $1", [student.programme_id])).rows[0] || null;
  }
  // Students whose programme is not known yet pick it from their department's list.
  const programmes = student && student.programme_id
    ? []
    : (await programmeChoices(institutionId, { departmentId: student?.department_id ?? null, matric })).map(choiceOut);
  return {
    programmes,
    staffSet,
    examName: programme?.exam_name ?? null,
    examFirst: programme?.exam_first ?? null,
    examLast: programme?.exam_last ?? null,
  };
}

studentAuthRouter.post("/student/register/send-code", async (req, res) => {
  const { institutionShortName, matricNumber } = req.body || {};
  const matric = (matricNumber || "").trim().toUpperCase();
  if (!institutionShortName || !matric) {
    return res.status(400).json({ error: "institutionShortName and matricNumber are required." });
  }
  const institution = await loadInstitutionByShortName(institutionShortName);
  if (!institution) return res.status(404).json({ error: "No institution found with that short name — check with your lecturer." });
  if (isInstitutionLocked(institution)) return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });

  const elig = await signupEligibility(institution, matric);
  if (elig.error) return res.status(elig.status).json({ error: elig.error });
  const standing = await standingHint(institution.id, elig.student, matric);

  await ensureSignupTable();
  const recent = await pool.query(
    "SELECT count(*)::int AS n FROM student_signup_codes WHERE institution_id = $1 AND matric_number = $2 AND created_at > now() - interval '1 hour'",
    [institution.id, matric]
  );
  if (recent.rows[0].n >= 5) {
    return res.status(429).json({ error: "Too many codes requested. Try again in an hour." });
  }
  const code = String(crypto.randomInt(0, 1000000)).padStart(6, "0");
  await pool.query(
    "INSERT INTO student_signup_codes (institution_id, matric_number, code_hash, expires_at) VALUES ($1,$2,$3, now() + interval '15 minutes')",
    [institution.id, matric, hashSignupCode(matric, code)]
  );
  const sent = await sendMail({
    to: elig.email,
    subject: `Your Varsitor sign-up code: ${code}`,
    text: `Your one-time code to create your Varsitor account is ${code}.\n\nIt expires in 15 minutes. If you did not ask for this, ignore this email.`,
    html: `<p>Your one-time code to create your Varsitor account is:</p><p style="font-size:28px;letter-spacing:4px"><strong>${code}</strong></p><p>It expires in 15 minutes. If you did not ask for this, ignore this email.</p>`,
  });
  if (!sent) {
    // Do not pretend a code went out. Void it and say so.
    await pool.query("UPDATE student_signup_codes SET consumed_at = now() WHERE institution_id = $1 AND matric_number = $2 AND consumed_at IS NULL", [institution.id, matric]);
    return res.status(503).json({ error: "We couldn't send the code email right now. Try again shortly, or contact your Institution admin." });
  }
  res.json({ needsCode: true, emailHint: maskEmail(elig.email), standing });
});

studentAuthRouter.post("/student/register", async (req, res) => {
  const { institutionShortName, matricNumber, password } = req.body || {};
  const matric = (matricNumber || "").trim().toUpperCase();
  if (!institutionShortName || !matric || !password) {
    return res.status(400).json({ error: "institutionShortName, matricNumber, and password are required." });
  }
  // The student says which level they are in (and, for professional programmes, which professional exam they are preparing for).
  const level = (req.body || {}).level;
  const stage = (req.body || {}).stage;
  const levelGiven = validLevel(level);
  if (stage !== undefined && stage !== null && stage !== "" && !validStage(stage)) return res.status(400).json({ error: "Choose a valid professional exam stage, or leave it blank." });
  // Surname first, then other names (2026-11-02).
  const surname = String((req.body || {}).surname || "").replace(/\s+/g, " ").trim().slice(0, 60);
  const otherNames = String((req.body || {}).otherNames || "").replace(/\s+/g, " ").trim().slice(0, 100);
  if (surname.length < 2) return res.status(400).json({ error: "Type your surname." });
  if (otherNames.length < 2) return res.status(400).json({ error: "Type your other names." });
  await ensureStandingColumns();
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS surname TEXT");
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS other_names TEXT");
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const institution = await loadInstitutionByShortName(institutionShortName);
  if (!institution) {
    return res.status(404).json({ error: "No institution found with that short name — check with your lecturer." });
  }
  if (isInstitutionLocked(institution)) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  // Who may create an account (changed: a one-time email code replaces
  // "must already be on a roster"). Anyone whose matric number is known
  // here, either as a student record or on a course roster, can sign up
  // by entering the 6-digit code emailed to the address on file. A
  // matric with no email on file can still sign up if it is on a course
  // roster (the old rule); otherwise the Institution admin must add them.
  // Course access is unchanged: the portal only shows courses the student
  // is actually rostered on.
  const elig = await signupEligibility(institution, matric);
  if (elig.error) return res.status(elig.status).json({ error: elig.error });
  const rosterEntry = elig.rosterEntry;
  // The emailed code is always required (signupEligibility refuses anyone with no email on file).
  const check = await verifySignupCode(institution.id, matric, (req.body || {}).code);
  if (!check.ok) return res.status(400).json({ error: check.error });
  let student = elig.student;
  // The level is always asked for at sign-up (it tells students apart); a level staff already set still wins when saving.
  if (!levelGiven) return res.status(400).json({ error: "Choose your level of study." });
  // The programme: kept when it is already set, otherwise the one the student picked (it must be in their department's list).
  let chosenProgramme = null;
  const wantedProgramme = (req.body || {}).programmeId;
  // Compulsory (2026-11-05): a student whose programme is not set yet must pick one, unless the institution has none set up.
  if (!(student && student.programme_id)) {
    const choices = await programmeChoices(institution.id, { departmentId: student?.department_id ?? null, matric });
    if (wantedProgramme) {
      chosenProgramme = choices.find((c) => c.id === wantedProgramme) || null;
      if (!chosenProgramme) return res.status(400).json({ error: "Choose your programme from the list." });
    } else if (choices.length > 0) {
      return res.status(400).json({ error: "Choose your programme." });
    }
  }
  const stageProgrammeId = (student && student.programme_id) || (chosenProgramme && chosenProgramme.id) || null;
  if (stageProgrammeId && stage !== undefined && stage !== null && stage !== "") {
    const pr = (await pool.query("SELECT exam_first, exam_last FROM programmes WHERE id = $1", [stageProgrammeId])).rows[0];
    if (!stageAllowed(stage, pr)) return res.status(400).json({ error: "That professional exam is not part of your programme." });
  }

  if (student && student.password_hash) {
    return res.status(409).json({ error: "This matric number already has a portal account — sign in instead." });
  }
  // An admission applicant's test-taker record (application number, not
  // a matric number) never becomes a student portal account.
  if (student && student.status === "applicant") {
    return res.status(400).json({ error: "That's an application number, not a matric number — sign in to the admission portal instead." });
  }

  const why = passwordProblem(password, { email: elig.email, matric, minLength: MIN_PASSWORD_LENGTH });
  if (why) return res.status(400).json({ error: why });
  const passwordHash = await bcrypt.hash(password, 10);
  if (student) {
    const updated = await pool.query(
      "UPDATE students SET password_hash = $1 WHERE id = $2 RETURNING *",
      [passwordHash, student.id]
    );
    student = updated.rows[0];
  } else {
    const inserted = await pool.query(
      `INSERT INTO students (institution_id, matric_number, full_name, email, password_hash)
       VALUES ($1,$2,$3,$4,$5) RETURNING *`,
      [institution.id, matric, rosterEntry.full_name, rosterEntry.email, passwordHash]
    );
    student = inserted.rows[0];
    // Work out the department (and programme, when there is only one) from the matric number so the student's fees can be found.
    await fillStudentStanding({ studentId: student.id }).catch(() => {});
  }
  // Their name, surname first: kept as typed and used as the display name everywhere.
  await pool.query("UPDATE students SET surname = $2, other_names = $3, full_name = $4 WHERE id = $1", [student.id, properName(surname), properName(otherNames), properName(`${surname} ${otherNames}`)]);
  // The level they chose. A level staff already set is kept.
  await pool.query(
    `UPDATE students SET current_level = $2, level_source = 'student', professional_stage = COALESCE($3, professional_stage)
      WHERE id = $1 AND level_source IS DISTINCT FROM 'staff'`,
    [student.id, Number(level), stage === undefined || stage === null || stage === "" ? null : Number(stage)]
  );

  if (chosenProgramme) {
    await pool.query("UPDATE students SET programme_id = $2, department_id = COALESCE(department_id, $3) WHERE id = $1 AND programme_id IS NULL", [student.id, chosenProgramme.id, chosenProgramme.department_id]);
  }
  // Automatic rosters (2026-11-05): their programme's courses for their level, before the portal first opens.
  await syncAutoRoster({ institutionId: institution.id, studentIds: [student.id] }).catch((e) => console.error("[auto-roster] skipped:", e.message));

  const token = signStudentToken(student);
  const studentWithDept = await loadStudentWithDepartment(institution.id, matric);
  res.status(201).json({ token, student: studentPayload(studentWithDept || student, institution) });
});

studentAuthRouter.post("/student/login", async (req, res) => {
  const { institutionShortName, matricNumber, password } = req.body || {};
  const matric = (matricNumber || "").trim().toUpperCase();
  if (!institutionShortName || !matric || !password) {
    return res.status(400).json({ error: "institutionShortName, matricNumber, and password are required." });
  }

  const institution = await loadInstitutionByShortName(institutionShortName);
  if (!institution) {
    return res.status(404).json({ error: "No institution found with that short name." });
  }

  const student = await loadStudentWithDepartment(institution.id, matric);
  if (!student || !student.password_hash) {
    return res.status(401).json({ error: "Incorrect matric number or password." });
  }
  const ok = await bcrypt.compare(password, student.password_hash);
  if (!ok) {
    return res.status(401).json({ error: "Incorrect matric number or password." });
  }
  if (isInstitutionLocked(institution)) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  const token = signStudentToken(student);
  res.json({ token, student: studentPayload(student, institution) });
});

// Forgot password (see DECISIONS.md "Forgot password: staff + student
// portal"). Identified by institutionShortName + matricNumber, same as
// login — there's no email-only lookup for students the way staff has
// one, since matric numbers (not email) are the student portal's actual
// identity. Same "always respond generically" reasoning as the staff
// version in routes/auth.js, extended to cover two more silent no-ops
// here: a matric number that was never registered for a portal account
// (no password_hash yet — "forgot password" doesn't apply, they'd
// register instead) and one with no email on file (nothing to send to).
// All three cases — no such student, no portal account yet, no email —
// return the exact same message so none of them are distinguishable
// from outside.
studentAuthRouter.post("/student/forgot-password", async (req, res) => {
  const { institutionShortName, matricNumber } = req.body || {};
  const matric = (matricNumber || "").trim().toUpperCase();
  const generic = {
    message: "If we have an email on file for that matric number, we've sent a password reset link.",
  };
  if (!institutionShortName || !matric) {
    return res.status(400).json({ error: "institutionShortName and matricNumber are required." });
  }

  const institution = await loadInstitutionByShortName(institutionShortName);
  if (!institution) return res.json(generic);

  const studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [institution.id, matric]
  );
  const student = studentRes.rows[0];
  if (!student || !student.password_hash || !student.email) return res.json(generic);

  const token = crypto.randomBytes(24).toString("hex");
  const expiresAt = new Date(Date.now() + RESET_TOKEN_TTL_MS);
  await pool.query("UPDATE students SET reset_token = $1, reset_token_expires_at = $2 WHERE id = $3", [
    storedResetToken(token),
    expiresAt,
    student.id,
  ]);

  const resetUrl = resetUrlFor(token);
  await sendMail({
    to: student.email,
    subject: "Reset your Varsitor student portal password",
    text:
      `Hi ${student.full_name},\n\nSomeone (hopefully you) asked to reset your Varsitor student portal password.\n\n` +
      `Reset it here: ${resetUrl}\n\nThis link expires in 1 hour. If you didn't request this, you can ignore this email.`,
    html:
      `<p>Hi ${student.full_name},</p>` +
      `<p>Someone (hopefully you) asked to reset your Varsitor student portal password.</p>` +
      `<p><a href="${resetUrl}">Reset your password</a> — this link expires in 1 hour.</p>` +
      `<p>If you didn't request this, you can ignore this email.</p>`,
  });

  res.json(generic);
});

studentAuthRouter.post("/student/reset-password", async (req, res) => {
  const { token, password } = req.body || {};
  if (!token || !password) {
    return res.status(400).json({ error: "Reset token and new password are required." });
  }
  if (password.length < MIN_PASSWORD_LENGTH) {
    return res.status(400).json({ error: `Password must be at least ${MIN_PASSWORD_LENGTH} characters.` });
  }

  const result = await pool.query(
    `SELECT s.*, i.name AS institution_name, i.short_name AS institution_short,
            d.name AS department_name, d.short_code AS department_short_code
     FROM students s
     JOIN institutions i ON i.id = s.institution_id
     LEFT JOIN departments d ON d.id = s.department_id
     WHERE s.reset_token = ANY($1::text[])`,
    [resetTokenLookup(token)]
  );
  const student = result.rows[0];
  if (!student || !student.reset_token_expires_at || new Date(student.reset_token_expires_at) < new Date()) {
    return res.status(400).json({ error: "That reset link is invalid or has expired — request a new one." });
  }

  const institution = {
    id: student.institution_id,
    name: student.institution_name,
    short_name: student.institution_short,
  };
  const why = passwordProblem(password, { email: student.email, name: student.full_name, matric: student.matric_number, minLength: MIN_PASSWORD_LENGTH });
  if (why) return res.status(400).json({ error: why });
  const passwordHash = await bcrypt.hash(password, 10);
  await pool.query(
    "UPDATE students SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL WHERE id = $2",
    [passwordHash, student.id]
  );
  await revokeAllStudentSessions(student.id); // a new password signs out every old sign-in

  const jwtToken = signStudentToken({ ...student, password_hash: passwordHash });
  res.json({ token: jwtToken, student: studentPayload(student, institution) });
});
