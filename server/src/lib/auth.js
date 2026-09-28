import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "./billing.js";

const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";
const EXPIRY = "8h"; // an invigilation shift, roughly — re-login after, not "forever"

export function signStaffToken(staff) {
  return jwt.sign(
    {
      staffId: staff.id,
      institutionId: staff.institution_id,
      email: staff.email,
      isPlatformAdmin: !!staff.is_platform_admin,
      // Institution Coordinator (see PLATFORM_BLUEPRINT.md §1) — full
      // write access + assigns every other role within their own
      // institution. One tier below platform admin, and (unlike
      // platform admin) still scoped to institutionId above.
      isInstitutionCoordinator: !!staff.is_institution_coordinator,
      // Institution-wide signatory/finance flags (see
      // PLATFORM_BLUEPRINT.md §1/Phase 4) — plain booleans, not a
      // single-holder column, since more than one person can plausibly
      // hold Registrar or Accounts at a real institution.
      isVc: !!staff.is_vc,
      isRegistrar: !!staff.is_registrar,
      isAccounts: !!staff.is_accounts,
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
export async function requireStaff(req, res, next) {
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

  req.staff = payload;
  next();
}

// Student portal login (see DECISIONS.md "Student portal") — a
// separate token shape from a staff member's, deliberately: it carries a
// studentId + institutionId + matricNumber and nothing about course
// access, since every student-portal route re-checks course_roster
// itself rather than trusting anything baked into the token about which
// courses this student is on (a roster can change after the token was
// issued). Longer-lived than a staff member's 8h shift token — a student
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

// Same billing-lock-checked-fresh reasoning as requireStaff above —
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
// billing"). Used after requireStaff, so req.staff is already
// populated from a verified token. A plain 403 here (not the 404-hides-
// existence pattern used for course-coordinator-only routes) — there is
// no "resource" being hidden, just an authenticated staff who knows
// exactly which tier they lack, same as this app already does for
// other tier checks that need the caller to know they're missing a
// permission rather than pretending nothing is there.
export function requirePlatformAdmin(req, res, next) {
  if (!req.staff || !req.staff.isPlatformAdmin) {
    return res.status(403).json({ error: "Platform admin access required." });
  }
  next();
}

// Institution Coordinator gate (see PLATFORM_BLUEPRINT.md §1) — same
// plain-403 pattern as requirePlatformAdmin above. A platform admin is
// NOT automatically an institution coordinator (different tiers, and a
// platform admin normally isn't scoped into one institution's day-to-
// day structure), so this checks the flag directly rather than OR-ing
// in isPlatformAdmin.
export function requireInstitutionCoordinator(req, res, next) {
  if (!req.staff || !req.staff.isInstitutionCoordinator) {
    return res.status(403).json({ error: "Institution coordinator access required." });
  }
  next();
}

// Registrar OR VC (see PLATFORM_BLUEPRINT.md §1 — "either one is
// sufficient" for signatory sign-off, first decided for transcripts and
// reused here for the final results-approval step). Deliberately an OR,
// not two separate gates, since the whole point of having both roles is
// that either can act.
export function requireSignatory(req, res, next) {
  if (!req.staff || !(req.staff.isVc || req.staff.isRegistrar)) {
    return res.status(403).json({ error: "Registrar or VC access required." });
  }
  next();
}

// Registrar-only (see PLATFORM_BLUEPRINT.md §3/Phase 5) — the admission
// pipeline's batch-upload/approve/forward steps are Registrar-specific
// (unlike final results sign-off, where VC can stand in for Registrar),
// so this is deliberately its own gate rather than reusing
// requireSignatory's OR-with-VC.
export function requireRegistrar(req, res, next) {
  if (!req.staff || !req.staff.isRegistrar) {
    return res.status(403).json({ error: "Registrar access required." });
  }
  next();
}

// Accounts-only (see PLATFORM_BLUEPRINT.md §1/Phase 5 — "one
// institution-wide Accounts office"). Same plain-403 pattern as the
// other role gates above.
export function requireAccounts(req, res, next) {
  if (!req.staff || !req.staff.isAccounts) {
    return res.status(403).json({ error: "Accounts access required." });
  }
  next();
}
