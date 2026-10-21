// Puts eligible applicants on the roster of their entrance test paper by themselves, so the
// Admissions HOD no longer has to remember to click "roster sync".
//
// Only ELIGIBLE applicants are added: the same check the Registrar's list uses (JAMB / WAEC or
// postgraduate rules, minimum age, and the application fee confirmed by Accounts when a fee is set).
// It runs at the moments an applicant can become eligible:
//   * when an application is submitted (an applicant with no fee to pay is eligible straight away);
//   * when Accounts confirms an application fee;
//   * when the Admissions HOD links a test paper to a programme, or sets the default test.
// The "roster sync" button still works as a catch-up.
//
// Safe to call again: someone already on a paper's roster (even if the HOD removed them from it)
// is never added back, and nothing here ever removes anyone. A problem here must never stop the
// action that called it, so callers wrap it in try/catch.
import { pool } from "../db/pool.js";
import { evaluateApplication } from "./admissionEligibility.js";
import { loadAdmissionsDepartment } from "./admissionsAccess.js";
import { ensureAdmissionFlowSchema } from "./admissionFlow.js";

// options: { applicationId } for one application, or { programmeId } for one programme; none = everyone submitted.
export async function autoRoster(institutionId, options = {}) {
  const none = { added: 0 };
  const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!inst || !inst.application_session_id) return none;
  const dept = await loadAdmissionsDepartment(institutionId);
  if (!dept) return none;

  await ensureAdmissionFlowSchema();
  const programmes = await pool.query(
    `SELECT p.id, p.name, p.degree_awarded, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff, p.entrance_exam_cutoff, p.entrance_exam_id, p.no_entrance_test,
            COALESCE(array_agg(rs.subject) FILTER (WHERE rs.exam = 'waec'), '{}') AS waec_subjects,
            COALESCE(array_agg(rs.subject) FILTER (WHERE rs.exam = 'jamb'), '{}') AS jamb_subjects
     FROM programmes p LEFT JOIN programme_required_subjects rs ON rs.programme_id = p.id
     WHERE p.institution_id = $1 GROUP BY p.id`,
    [institutionId]
  );
  const progMap = new Map(programmes.rows.map((p) => [p.id, p]));

  const where = ["institution_id = $1", "academic_session_id = $2", "status = 'submitted'", "application_number IS NOT NULL"];
  const params = [institutionId, inst.application_session_id];
  if (options.applicationId) {
    params.push(options.applicationId);
    where.push(`id = $${params.length}`);
  }
  if (options.programmeId) {
    params.push(options.programmeId);
    where.push(`programme_id = $${params.length}`);
  }
  const apps = await pool.query(`SELECT * FROM applications WHERE ${where.join(" AND ")}`, params);

  const courseByExam = new Map();
  async function courseFor(examId) {
    if (!examId) return null;
    if (courseByExam.has(examId)) return courseByExam.get(examId);
    const c = (
      await pool.query(
        `SELECT c.id FROM exams e JOIN courses c ON c.id = e.course_id
         WHERE e.id = $1 AND c.department_id = $2 AND c.archived_at IS NULL`,
        [examId, dept.id]
      )
    ).rows[0];
    courseByExam.set(examId, c ? c.id : null);
    return c ? c.id : null;
  }

  let added = 0;
  for (const a of apps.rows) {
    const prog = progMap.get(a.programme_id);
    if (prog?.no_entrance_test) continue; // this programme admits without a test: no roster
    const courseId = await courseFor(prog?.entrance_exam_id || inst.entrance_exam_id);
    if (!courseId) continue; // no test paper set for this programme yet: added when the HOD links one
    if (!evaluateApplication(a, prog, inst).eligible) continue;
    const already = await pool.query("SELECT 1 FROM course_roster WHERE course_id = $1 AND matric_number = $2", [courseId, a.application_number]);
    if (already.rowCount) continue;

    const name = [a.first_name, a.middle_name, a.surname].filter(Boolean).join(" ");
    let studentId = a.student_id;
    if (!studentId) {
      const st = await pool.query(
        `INSERT INTO students (institution_id, matric_number, full_name, email, status)
         VALUES ($1, $2, $3, $4, 'applicant')
         ON CONFLICT DO NOTHING RETURNING id`,
        [institutionId, a.application_number, name, a.email]
      );
      studentId =
        st.rows[0]?.id ||
        (await pool.query("SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2", [institutionId, a.application_number])).rows[0]?.id;
      if (studentId) await pool.query("UPDATE applications SET student_id = $2 WHERE id = $1", [a.id, studentId]);
    }
    const r = await pool.query(
      `INSERT INTO course_roster (course_id, matric_number, full_name, email, registered_at)
       VALUES ($1, $2, $3, $4, now())
       ON CONFLICT (course_id, matric_number) DO NOTHING
       RETURNING 1`,
      [courseId, a.application_number, name, a.email]
    );
    if (r.rowCount) added += 1;
  }
  return { added };
}