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
import { signStudentToken } from "../lib/auth.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";
import { sendMail } from "../lib/mailer.js";
import { passwordProblem } from "../lib/passwordRules.js";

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
  const res = await pool.query(
    `SELECT s.*, d.name AS department_name, d.short_code AS department_short_code, p.name AS programme_name
     FROM students s
     LEFT JOIN departments d ON d.id = s.department_id
     LEFT JOIN programmes p ON p.id = s.programme_id
     WHERE s.institution_id = $1 AND s.matric_number = $2`,
    [institutionId, matric]
  );
  return res.rows[0] || null;
}

studentAuthRouter.post("/student/register", async (req, res) => {
  const { institutionShortName, matricNumber, password } = req.body || {};
  const matric = (matricNumber || "").trim().toUpperCase();
  if (!institutionShortName || !matric || !password) {
    return res.status(400).json({ error: "institutionShortName, matricNumber, and password are required." });
  }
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

  // Roster-gated (see file comment): a matric number must appear on at
  // least one of this institution's course rosters before a portal
  // account can exist for it. Any one course_roster row is enough — the
  // portal itself will only ever show the courses this student is
  // actually rostered on, so which specific course proved membership
  // here doesn't matter.
  // archived_at IS NULL on both roster AND course (see DECISIONS.md
  // "Course roster: removing a student" and "Course archiving + guarded
  // delete"): only an active roster entry on a non-archived course
  // counts as current course membership for registering a new portal
  // account. A student archived from every course, or whose only course
  // was itself archived, can't newly register (an existing
  // account/password is untouched either way — this route only gates
  // *creating* one).
  const rosterRes = await pool.query(
    `SELECT r.full_name, r.email FROM course_roster r
     JOIN courses c ON c.id = r.course_id
     WHERE c.institution_id = $1 AND r.matric_number = $2
       AND r.archived_at IS NULL AND c.archived_at IS NULL
     LIMIT 1`,
    [institution.id, matric]
  );
  if (rosterRes.rowCount === 0) {
    return res.status(403).json({
      error: "That matric number isn't on any course roster at this institution yet. Contact your lecturer — once you're added to a course roster, you can register.",
    });
  }
  const rosterEntry = rosterRes.rows[0];

  let studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [institution.id, matric]
  );
  let student = studentRes.rows[0];

  if (student && student.password_hash) {
    return res.status(409).json({ error: "This matric number already has a portal account — sign in instead." });
  }
  // An admission applicant's test-taker record (application number, not
  // a matric number) never becomes a student portal account.
  if (student && student.status === "applicant") {
    return res.status(400).json({ error: "That's an application number, not a matric number — sign in to the admission portal instead." });
  }

  const why = passwordProblem(password, { email: rosterEntry.email, matric, minLength: 8 });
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
  }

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
    token,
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
     WHERE s.reset_token = $1`,
    [token]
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
  const why = passwordProblem(password, { email: student.email, name: student.full_name, matric: student.matric_number, minLength: 8 });
  if (why) return res.status(400).json({ error: why });
  const passwordHash = await bcrypt.hash(password, 10);
  await pool.query(
    "UPDATE students SET password_hash = $1, reset_token = NULL, reset_token_expires_at = NULL WHERE id = $2",
    [passwordHash, student.id]
  );

  const jwtToken = signStudentToken({ ...student, password_hash: passwordHash });
  res.json({ token: jwtToken, student: studentPayload(student, institution) });
});
