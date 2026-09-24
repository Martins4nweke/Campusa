import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "./billing.js";

const SECRET = process.env.JWT_SECRET || "invigil-dev-secret-change-me";
const EXPIRY = "8h"; // an invigilation shift, roughly — re-login after, not "forever"

export function signExaminerToken(examiner) {
  return jwt.sign(
    {
      examinerId: examiner.id,
      institutionId: examiner.institution_id,
      email: examiner.email,
      isPlatformAdmin: !!examiner.is_platform_admin,
    },
    SECRET,
    { expiresIn: EXPIRY }
  );
}

// Institution billing check (see DECISIONS.md "Institution billing").
// A JWT-only middleware can't see a billing_status flip that happened
// after the token was issued, and an already-issued token staying
// valid until it locks out access defeats "locked access resumes
// immediately." The query is a single indexed primary-key lookup, so
// hitting the DB on every authenticated request is cheap enough to be
// worth the correctness — this is the more-correct option the design
// notes call out, not the JWT-only shortcut.
export async function requireExaminer(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Sign in required." });

  let payload;
  try {
    payload = jwt.verify(token, SECRET);
  } catch {
    return res.status(401).json({ error: "Your session has expired — sign in again." });
  }

  try {
    const instRes = await pool.query(
      "SELECT is_exempt, billing_status FROM institutions WHERE id = $1",
      [payload.institutionId]
    );
    if (isInstitutionLocked(instRes.rows[0])) {
      return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
    }
  } catch (err) {
    return next(err);
  }

  req.examiner = payload;
  next();
}

// Student portal login (see DECISIONS.md "Student portal") — a
// separate token shape from an examiner's, deliberately: it carries a
// studentId + institutionId + matricNumber and nothing about course
// access, since every student-portal route re-checks course_roster
// itself rather than trusting anything baked into the token about which
// courses this student is on (a roster can change after the token was
// issued). Longer-lived than an examiner's 8h shift token — a student
// checking a score days after an exam shouldn't have to re-login for
// that, so this matches ordinary "remember me" expectations instead.
const STUDENT_EXPIRY = "30d";

export function signStudentToken(student) {
  return jwt.sign(
    { studentId: student.id, institutionId: student.institution_id, matricNumber: student.matric_number },
    SECRET,
    { expiresIn: STUDENT_EXPIRY }
  );
}

// Same billing-lock-checked-fresh reasoning as requireExaminer above —
// see its comment.
export async function requireStudent(req, res, next) {
  const header = req.headers.authorization || "";
  const token = header.startsWith("Bearer ") ? header.slice(7) : null;
  if (!token) return res.status(401).json({ error: "Sign in required." });

  let payload;
  try {
    payload = jwt.verify(token, SECRET);
  } catch {
    return res.status(401).json({ error: "Your session has expired — sign in again." });
  }
  if (!payload.studentId) return res.status(401).json({ error: "Sign in required." });

  try {
    const instRes = await pool.query(
      "SELECT is_exempt, billing_status FROM institutions WHERE id = $1",
      [payload.institutionId]
    );
    if (isInstitutionLocked(instRes.rows[0])) {
      return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
    }
  } catch (err) {
    return next(err);
  }

  req.student = payload;
  next();
}

// Platform-level super-admin gate (see DECISIONS.md "Institution
// billing"). Used after requireExaminer, so req.examiner is already
// populated from a verified token. A plain 403 here (not the 404-hides-
// existence pattern used for course-coordinator-only routes) — there is
// no "resource" being hidden, just an authenticated examiner who knows
// exactly which tier they lack, same as this app already does for
// other tier checks that need the caller to know they're missing a
// permission rather than pretending nothing is there.
export function requirePlatformAdmin(req, res, next) {
  if (!req.examiner || !req.examiner.isPlatformAdmin) {
    return res.status(403).json({ error: "Platform admin access required." });
  }
  next();
}
