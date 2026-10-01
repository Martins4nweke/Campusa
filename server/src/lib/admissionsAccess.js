// Who can do what with admission applications (2026-09-29).
//   * Admissions HOD — the HOD of the department the University admin
//     marked as the admissions department. Owns every admission setting.
//   * Application reviewers — the Admissions HOD, plus the Registrar/VC.

import { pool } from "../db/pool.js";

export async function loadAdmissionsDepartment(institutionId) {
  const r = await pool.query("SELECT * FROM departments WHERE institution_id = $1 AND is_admissions", [institutionId]);
  return r.rows[0] || null;
}

export async function isAdmissionsHod(staff) {
  if (!staff) return false;
  const dept = await loadAdmissionsDepartment(staff.institutionId);
  return !!dept && dept.head_staff_id === staff.staffId;
}

const NOT_ADMISSIONS_HOD =
  "Only the HOD of the admissions department can change admission settings. The University admin marks a department as the admissions department and assigns its HOD.";

export async function requireAdmissionsHod(req, res, next) {
  try {
    if (await isAdmissionsHod(req.staff)) return next();
    return res.status(403).json({ error: NOT_ADMISSIONS_HOD });
  } catch (err) {
    return next(err);
  }
}

export async function requireApplicationReviewer(req, res, next) {
  try {
    if (req.staff && (req.staff.isRegistrar || req.staff.isVc)) return next();
    if (await isAdmissionsHod(req.staff)) return next();
    return res.status(403).json({ error: "Only the Registrar/VC or the Admissions HOD can view applications." });
  } catch (err) {
    return next(err);
  }
}
