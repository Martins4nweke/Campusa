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
import { pool } from "../db/pool.js";
import { signStudentToken } from "../lib/auth.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";

export const studentAuthRouter = Router();

const MIN_PASSWORD_LENGTH = 8;

async function loadInstitutionByShortName(shortName) {
  const res = await pool.query(
    "SELECT * FROM institutions WHERE lower(short_name) = lower($1)",
    [(shortName || "").trim()]
  );
  return res.rows[0] || null;
}

function studentPayload(student, institution) {
  return {
    id: student.id,
    fullName: student.full_name,
    matricNumber: student.matric_number,
    email: student.email,
    institutionId: institution.id,
    institutionName: institution.name,
    institutionShort: institution.short_name,
  };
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
  const rosterRes = await pool.query(
    `SELECT r.full_name, r.email FROM course_roster r
     JOIN courses c ON c.id = r.course_id
     WHERE c.institution_id = $1 AND r.matric_number = $2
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
  res.status(201).json({ token, student: studentPayload(student, institution) });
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

  const studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [institution.id, matric]
  );
  const student = studentRes.rows[0];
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
