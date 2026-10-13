// Announcements (2026-10-04, Uchay): course, department, faculty and
// university-wide announcements, each signed by the sender's role.
//
// WHO CAN SEND WHAT is worked out fresh from the database on every
// request (never from the sign-in token, so a role given or taken away
// applies at once):
//   course      - the course coordinator ("From Course Coordinator") or a
//                 co-lecturer ("From Lecturer") -> that course's students.
//                 People added to a course only as invigilators can't,
//                 and entrance-test papers aren't offered.
//   department  - the HOD -> every student of the department
//                 ("From HOD, <department>"). Not the admissions office.
//   faculty     - the Dean -> the faculty's students, staff or both
//                 ("From Dean, <faculty>").
//   institution - VC/Registrar, Accounts, the Admissions HOD and the
//                 Institution admin -> all students, all staff or both
//                 ("From VC/Registrar", "From Accounts",
//                 "From Admission Office", "From Institution Admin").
//
// WHO SEES WHAT
//   Students (current students only: active, on probation, suspended):
//     their courses' announcements, their department's, their faculty's
//     and the university's (when addressed to students).
//   Staff: their faculty's and the university's (when addressed to
//     staff). A staff member's faculty is their home department's
//     faculty, plus any faculty they are Dean of or head a department in.

import { pool } from "../db/pool.js";
import { ACTIVE_COURSES_SQL } from "./studentMessages.js";

export const AUDIENCES = ["students", "staff", "both"];
export const AUDIENCE_LABELS = { students: "All students", staff: "All staff", both: "All students and staff" };
export const STAFF_READ_KEY = "staff-announcements";
export const TITLE_MAX = 120;
export const BODY_MAX = 4000;

const INSTITUTION_ROLES = [
  { role: "vc_registrar", as: "VC/Registrar", signature: "From VC/Registrar" },
  { role: "accounts", as: "Accounts", signature: "From Accounts" },
  { role: "admissions", as: "Admission Office", signature: "From Admission Office" },
  { role: "institution_admin", as: "Institution Admin", signature: "From Institution Admin" },
];

// Students who still receive announcements (not applicants, graduates or
// withdrawn students).
export const CURRENT_STUDENT_STATUSES = ["active", "on_probation", "suspended"];

// Everything this staff member may announce to, as a list of options.
// Each option: { key, scope, label, group, signature, senderRole,
// audiences, courseId?, departmentId?, facultyId? }.
export async function senderOptions(institutionId, staffId) {
  const [meQ, coursesQ, deptsQ, facsQ, admQ] = await Promise.all([
    pool.query(
      "SELECT is_vc, is_registrar, is_accounts, is_institution_coordinator FROM staff WHERE id = $1 AND institution_id = $2",
      [staffId, institutionId]
    ),
    pool.query(
      `SELECT c.id, c.code, c.title, (c.coordinator_id = $2) AS is_coord
       FROM courses c
       WHERE c.institution_id = $1 AND c.archived_at IS NULL
         -- not entrance-test papers (their candidates are applicants)
         AND NOT EXISTS (SELECT 1 FROM departments ad WHERE ad.id = c.department_id AND ad.is_admissions)
         AND (c.coordinator_id = $2
              OR EXISTS (SELECT 1 FROM course_invigilators ci
                         WHERE ci.course_id = c.id AND ci.staff_id = $2 AND ci.role = 'co_lecturer'))
       ORDER BY c.code`,
      [institutionId, staffId]
    ),
    pool.query(
      `SELECT d.id, d.name, d.short_code FROM departments d
       WHERE d.institution_id = $1 AND d.head_staff_id = $2 AND NOT COALESCE(d.is_admissions, false)
       ORDER BY d.name`,
      [institutionId, staffId]
    ),
    pool.query(
      "SELECT f.id, f.name, f.short_code FROM faculties f WHERE f.institution_id = $1 AND f.dean_staff_id = $2 ORDER BY f.name",
      [institutionId, staffId]
    ),
    pool.query(
      "SELECT 1 FROM departments WHERE institution_id = $1 AND is_admissions AND head_staff_id = $2 LIMIT 1",
      [institutionId, staffId]
    ),
  ]);
  const me = meQ.rows[0];
  if (!me) return [];
  const options = [];

  for (const c of coursesQ.rows) {
    options.push({
      key: `course:${c.id}`,
      scope: "course",
      courseId: c.id,
      group: "Your courses",
      label: `${c.code} — ${c.title}`,
      senderRole: c.is_coord ? "course_coordinator" : "lecturer",
      signature: c.is_coord ? "From Course Coordinator" : "From Lecturer",
      audiences: ["students"],
    });
  }
  for (const d of deptsQ.rows) {
    options.push({
      key: `department:${d.id}`,
      scope: "department",
      departmentId: d.id,
      group: "Your department",
      label: `All students in ${d.name}`,
      senderRole: "hod",
      signature: `From HOD, ${d.name}`,
      audiences: ["students"],
    });
  }
  for (const f of facsQ.rows) {
    options.push({
      key: `faculty:${f.id}`,
      scope: "faculty",
      facultyId: f.id,
      group: "Your faculty",
      label: f.name,
      senderRole: "dean",
      signature: `From Dean, ${f.name}`,
      audiences: AUDIENCES,
    });
  }
  const holds = {
    vc_registrar: me.is_vc || me.is_registrar,
    accounts: me.is_accounts,
    admissions: admQ.rowCount > 0,
    institution_admin: me.is_institution_coordinator,
  };
  for (const r of INSTITUTION_ROLES) {
    if (!holds[r.role]) continue;
    options.push({
      key: `institution:${r.role}`,
      scope: "institution",
      group: "Whole university",
      label: `Whole university, as ${r.as}`,
      senderRole: r.role,
      signature: r.signature,
      audiences: AUDIENCES,
    });
  }
  return options;
}

// Display signature for a row (older course announcements have none).
export const SIGNATURE_SQL = (a = "a") =>
  `COALESCE(${a}.signature, CASE WHEN ${a}.scope = 'course' THEN 'From Lecturer' ELSE 'From the University' END)`;

// Where an announcement went, for display: course code, department,
// faculty or "Whole university". Needs LEFT JOINs c (courses),
// d (departments) and f (faculties) on the announcement's ids.
export const TARGET_SQL = `
  CASE a.scope
    WHEN 'course' THEN c.code
    WHEN 'department' THEN d.name
    WHEN 'faculty' THEN f.name
    WHEN 'admission' THEN 'Admissions'
    ELSE 'Whole university'
  END`;

// Announcements a student can see. $1 institution, $2 matric number,
// $3 student id. Adds the columns every list needs.
export const STUDENT_FEED_SQL = `
  WITH me AS (
    SELECT st.id, st.department_id, dep.faculty_id, st.created_at AS joined_at
    FROM students st LEFT JOIN departments dep ON dep.id = st.department_id
    WHERE st.id = $3 AND st.institution_id = $1
  )
  SELECT a.id, a.title, a.body, a.created_at, a.scope, a.audience, a.sender_role,
         ${SIGNATURE_SQL("a")} AS signature,
         c.code AS course_code, c.title AS course_title,
         ${TARGET_SQL} AS target,
         s.full_name AS posted_by
  FROM course_announcements a
  CROSS JOIN me
  LEFT JOIN courses c ON c.id = a.course_id
  LEFT JOIN departments d ON d.id = a.department_id
  LEFT JOIN faculties f ON f.id = a.faculty_id
  LEFT JOIN staff s ON s.id = a.staff_id
  WHERE a.institution_id = $1 AND (
    (a.scope = 'course' AND a.course_id IN (SELECT x.id FROM (${ACTIVE_COURSES_SQL}) x))
    -- Department, faculty and university notices only reach people who had an
    -- account when they were sent (course notices stay visible to the class).
    OR (a.scope = 'department' AND a.department_id = me.department_id AND a.created_at >= me.joined_at)
    OR (a.scope = 'faculty' AND a.faculty_id = me.faculty_id AND a.audience IN ('students', 'both') AND a.created_at >= me.joined_at)
    OR (a.scope = 'institution' AND a.audience IN ('students', 'both') AND a.created_at >= me.joined_at)
    -- Admission Office messages to chosen admitted students
    OR (a.scope = 'admission' AND me.id = ANY(a.recipient_student_ids))
  )`;

// Announcements addressed to a staff member. $1 institution, $2 staff id.
export const STAFF_FEED_SQL = `
  WITH my_faculties AS (
    SELECT dep.faculty_id AS id FROM staff s JOIN departments dep ON dep.id = s.department_id
    WHERE s.id = $2 AND s.institution_id = $1
    UNION SELECT f.id FROM faculties f WHERE f.institution_id = $1 AND f.dean_staff_id = $2
    UNION SELECT dep.faculty_id FROM departments dep WHERE dep.institution_id = $1 AND dep.head_staff_id = $2
  )
  SELECT a.id, a.title, a.body, a.created_at, a.scope, a.audience, a.sender_role, a.staff_id,
         ${SIGNATURE_SQL("a")} AS signature,
         ${TARGET_SQL} AS target,
         s.full_name AS posted_by
  FROM course_announcements a
  LEFT JOIN courses c ON c.id = a.course_id
  LEFT JOIN departments d ON d.id = a.department_id
  LEFT JOIN faculties f ON f.id = a.faculty_id
  LEFT JOIN staff s ON s.id = a.staff_id
  WHERE a.institution_id = $1 AND a.audience IN ('staff', 'both')
    AND a.created_at >= COALESCE((SELECT s2.created_at FROM staff s2 WHERE s2.id = $2), 'epoch'::timestamptz) AND (
    a.scope = 'institution'
    OR (a.scope = 'faculty' AND a.faculty_id IN (SELECT id FROM my_faculties))
  )`;

// Trimmed title/body, or an error string.
export function cleanAnnouncement(rawTitle, rawBody) {
  const title = String(rawTitle ?? "").trim();
  const body = String(rawBody ?? "").trim();
  if (title.length < 2 || title.length > TITLE_MAX) return { error: `Give the announcement a short title (2–${TITLE_MAX} characters).` };
  if (body.length < 2 || body.length > BODY_MAX) return { error: `The announcement text must be 2–${BODY_MAX} characters.` };
  return { title, body };
}

// Saves an announcement for one of the sender's options.
export async function insertAnnouncement(institutionId, staffId, option, audience, title, body) {
  const r = await pool.query(
    `INSERT INTO course_announcements
       (institution_id, scope, course_id, department_id, faculty_id, audience, staff_id, sender_role, signature, title, body)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11)
     RETURNING id, title, body, created_at, scope, audience, signature`,
    [
      institutionId,
      option.scope,
      option.courseId || null,
      option.departmentId || null,
      option.facultyId || null,
      audience,
      staffId,
      option.senderRole,
      option.signature,
      title,
      body,
    ]
  );
  return r.rows[0];
}

// How many people an announcement would reach (shown before sending).
export async function countRecipients(institutionId, option, audience) {
  const wantStudents = audience === "students" || audience === "both";
  const wantStaff = audience === "staff" || audience === "both";
  let students = 0;
  let staff = 0;
  if (wantStudents) {
    let q;
    if (option.scope === "course") {
      q = await pool.query(
        `SELECT count(DISTINCT r.matric_number)::int AS n FROM course_roster r
         WHERE r.course_id = $1 AND r.archived_at IS NULL`,
        [option.courseId]
      );
    } else if (option.scope === "department") {
      q = await pool.query(
        "SELECT count(*)::int AS n FROM students WHERE institution_id = $1 AND department_id = $2 AND status = ANY($3)",
        [institutionId, option.departmentId, CURRENT_STUDENT_STATUSES]
      );
    } else if (option.scope === "faculty") {
      q = await pool.query(
        `SELECT count(*)::int AS n FROM students st JOIN departments d ON d.id = st.department_id
         WHERE st.institution_id = $1 AND d.faculty_id = $2 AND st.status = ANY($3)`,
        [institutionId, option.facultyId, CURRENT_STUDENT_STATUSES]
      );
    } else {
      q = await pool.query("SELECT count(*)::int AS n FROM students WHERE institution_id = $1 AND status = ANY($2)", [
        institutionId,
        CURRENT_STUDENT_STATUSES,
      ]);
    }
    students = q.rows[0].n;
  }
  if (wantStaff) {
    let q;
    if (option.scope === "faculty") {
      q = await pool.query(
        `SELECT count(DISTINCT s.id)::int AS n FROM staff s
         LEFT JOIN departments home ON home.id = s.department_id
         WHERE s.institution_id = $1 AND (
           home.faculty_id = $2
           OR s.id IN (SELECT dean_staff_id FROM faculties WHERE id = $2)
           OR s.id IN (SELECT head_staff_id FROM departments WHERE faculty_id = $2))`,
        [institutionId, option.facultyId]
      );
    } else {
      q = await pool.query("SELECT count(*)::int AS n FROM staff WHERE institution_id = $1", [institutionId]);
    }
    staff = q.rows[0].n;
  }
  return { students, staff };
}
