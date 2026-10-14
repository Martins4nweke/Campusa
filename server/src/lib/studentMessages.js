// Student <-> staff private messaging (see the design notes in the chat
// that introduced it): one private thread per (student, staff member)
// pair, plus one-way course announcements.
//
// WHO CAN MESSAGE WHOM is always worked out fresh from the data, never
// stored in a token:
//   - a student can message the lecturers (course coordinator + the
//     course's other teaching staff) of every course they are currently
//     on the roster of, and the HOD of their own department;
//   - a lecturer can message students on the rosters of their courses;
//   - a HOD can message students in their own department.
// When the link ends (student leaves the course, roster archived), the
// thread stays readable by both sides but becomes read-only.

import { pool } from "../db/pool.js";

export const MAX_BODY = 2000;
export const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const ANNOUNCE_READ_KEY = "announcements";
export const threadKey = (studentId, staffId) => `sdm:${studentId}:${staffId}`;

// The student's current courses — same conditions the student portal's
// "My courses" list uses ($1 institution, $2 matric number).
export const ACTIVE_COURSES_SQL = `
  SELECT c.id, c.code, c.coordinator_id
  FROM courses c JOIN course_roster r ON r.course_id = c.id
  WHERE c.institution_id = $1 AND r.matric_number = $2
    AND r.archived_at IS NULL AND c.archived_at IS NULL
    AND (c.approval_status = 'approved' OR r.registered_at IS NOT NULL)`;

const TEACHERS_SQL = `
  WITH my_courses AS (${ACTIVE_COURSES_SQL}),
  teachers AS (
    SELECT mc.id AS course_id, mc.code, mc.coordinator_id AS staff_id, true AS is_coord
    FROM my_courses mc WHERE mc.coordinator_id IS NOT NULL
    UNION ALL
    SELECT mc.id, mc.code, ci.staff_id, false
    FROM my_courses mc JOIN course_invigilators ci ON ci.course_id = mc.id
  )
  SELECT t.course_id, t.code, t.is_coord, s.id, s.full_name, s.email
  FROM teachers t JOIN staff s ON s.id = t.staff_id AND s.institution_id = $1`;

const HOD_SQL = `
  SELECT s.id, s.full_name, s.email, d.short_code AS dept, f.short_code AS fac
  FROM students st
  JOIN departments d ON d.id = st.department_id
  JOIN staff s ON s.id = d.head_staff_id AND s.institution_id = $1
  LEFT JOIN faculties f ON f.id = d.faculty_id
  WHERE st.id = $2 AND st.institution_id = $1`;

// The Admission Office (head of the admissions department), for students
// who came in through an admission list (2026-10-04).
const ADMISSIONS_SQL = `
  SELECT s.id, s.full_name, s.email
  FROM admission_candidates ac
  JOIN departments d ON d.institution_id = ac.institution_id AND d.is_admissions
  JOIN staff s ON s.id = d.head_staff_id AND s.institution_id = $1
  WHERE ac.student_id = $2 AND ac.institution_id = $1
  LIMIT 1`;

// The institution's admin(s): every student can reach them (2026-10-14).
const ADMINS_SQL = `
  SELECT s.id, s.full_name, s.email FROM staff s
  WHERE s.institution_id = $1 AND s.is_institution_coordinator AND NOT COALESCE(s.is_platform_admin, false)`;

const CONTACTS_TTL_MS = 30000;
const contactCache = new Map();

// Everyone this student may message right now.
export async function listStudentContacts(student) {
  const key = `${student.institutionId}:${student.studentId}`;
  const hit = contactCache.get(key);
  if (hit && Date.now() - hit.at < CONTACTS_TTL_MS) return hit.contacts;

  const [teachQ, hodQ, admQ, instAdminQ] = await Promise.all([
    pool.query(TEACHERS_SQL, [student.institutionId, student.matricNumber]),
    pool.query(HOD_SQL, [student.institutionId, student.studentId]),
    pool.query(ADMISSIONS_SQL, [student.institutionId, student.studentId]),
    pool.query(ADMINS_SQL, [student.institutionId]),
  ]);

  const byId = new Map();
  for (const r of teachQ.rows) {
    const c = byId.get(r.id) || { id: r.id, fullName: r.full_name, email: r.email, kind: "lecturer", courses: [], isCoordinator: false };
    if (!c.courses.includes(r.code)) c.courses.push(r.code);
    if (r.is_coord) c.isCoordinator = true;
    byId.set(r.id, c);
  }
  const hod = hodQ.rows[0];
  if (hod) {
    const c = byId.get(hod.id) || { id: hod.id, fullName: hod.full_name, email: hod.email, courses: [], isCoordinator: false };
    c.kind = "hod";
    c.hodLabel = `HOD${hod.dept ? `, ${hod.dept}` : ""}${hod.fac ? ` (${hod.fac})` : ""}`;
    byId.set(hod.id, c);
  }

  const adm = admQ.rows[0];
  if (adm && !byId.has(adm.id)) {
    byId.set(adm.id, { id: adm.id, fullName: adm.full_name, email: adm.email, kind: "admissions", courses: [], isCoordinator: false });
  }

  for (const a of instAdminQ.rows) {
    if (!byId.has(a.id)) byId.set(a.id, { id: a.id, fullName: a.full_name, email: a.email, kind: "admin", courses: [], isCoordinator: false });
  }

  const contacts = [...byId.values()]
    .map((c) => ({
      id: c.id,
      fullName: c.fullName,
      email: c.email,
      kind: c.kind,
      courses: c.courses.sort(),
      relationship:
        c.kind === "hod"
          ? c.hodLabel + (c.courses.length ? ` · ${c.courses.join(", ")}` : "")
          : c.kind === "admin"
            ? "Institution admin"
            : c.kind === "admissions"
              ? "Admission Office"
              : `${c.isCoordinator ? "Coordinator" : "Lecturer"} · ${c.courses.join(", ")}`,
    }))
    .sort((a, b) => (a.kind === "hod" ? -1 : 0) - (b.kind === "hod" ? -1 : 0) || a.fullName.localeCompare(b.fullName));

  if (contactCache.size > 3000) contactCache.clear();
  contactCache.set(key, { at: Date.now(), contacts });
  return contacts;
}

// Is this lecturer (coordinator / teaching staff of one of the student's
// current courses) or HOD (of the student's department) allowed to write
// to this student right now? $1 institution, $2 student, $3 staff.
export async function staffCanMessageStudent(institutionId, staffId, studentId) {
  const r = await pool.query(
    `SELECT 1 FROM students st
     WHERE st.id = $2 AND st.institution_id = $1 AND (
       EXISTS (
         SELECT 1 FROM course_roster r JOIN courses c ON c.id = r.course_id
         WHERE c.institution_id = $1 AND r.matric_number = st.matric_number
           AND r.archived_at IS NULL AND c.archived_at IS NULL
           AND (c.coordinator_id = $3
                OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $3))
       )
       OR EXISTS (SELECT 1 FROM departments d WHERE d.id = st.department_id AND d.head_staff_id = $3)
       -- the Institution admin, with any student of the institution
       OR EXISTS (SELECT 1 FROM staff adm WHERE adm.id = $3 AND adm.institution_id = $1 AND adm.is_institution_coordinator)
       -- the Admissions HOD, with students from the admission lists
       OR EXISTS (SELECT 1 FROM admission_candidates ac
                  JOIN departments ad ON ad.institution_id = ac.institution_id AND ad.is_admissions AND ad.head_staff_id = $3
                  WHERE ac.student_id = st.id AND ac.institution_id = $1)
     ) LIMIT 1`,
    [institutionId, studentId, staffId]
  );
  return r.rowCount > 0;
}

// Students a lecturer / HOD can start a conversation with, optionally
// filtered by name or matric number.
export async function listMessageableStudents(institutionId, staffId, q) {
  const like = `%${String(q || "").trim().slice(0, 60)}%`;
  const [courseQ, hodQ] = await Promise.all([
    pool.query(
      `SELECT st.id, st.full_name, st.matric_number, array_agg(DISTINCT c.code) AS codes
       FROM courses c
       JOIN course_roster r ON r.course_id = c.id AND r.archived_at IS NULL
       JOIN students st ON st.institution_id = c.institution_id AND st.matric_number = r.matric_number
       WHERE c.institution_id = $1 AND c.archived_at IS NULL
         AND (c.coordinator_id = $2 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2))
         AND (st.full_name ILIKE $3 OR st.matric_number ILIKE $3)
       GROUP BY st.id, st.full_name, st.matric_number
       ORDER BY st.full_name LIMIT 60`,
      [institutionId, staffId, like]
    ),
    pool.query(
      `SELECT st.id, st.full_name, st.matric_number
       FROM students st JOIN departments d ON d.id = st.department_id
       WHERE st.institution_id = $1 AND d.head_staff_id = $2
         AND (st.full_name ILIKE $3 OR st.matric_number ILIKE $3)
       ORDER BY st.full_name LIMIT 60`,
      [institutionId, staffId, like]
    ),
  ]);
  const byId = new Map();
  // The Institution admin can search every student of the institution.
  const adminQ = await pool.query(
    `SELECT st.id, st.full_name, st.matric_number FROM students st
     WHERE st.institution_id = $1 AND (st.full_name ILIKE $3 OR st.matric_number ILIKE $3)
       AND EXISTS (SELECT 1 FROM staff a WHERE a.id = $2 AND a.institution_id = $1 AND a.is_institution_coordinator)
     ORDER BY st.full_name LIMIT 60`,
    [institutionId, staffId, like]
  );
  for (const r of adminQ.rows) byId.set(r.id, { id: r.id, fullName: r.full_name, matric: r.matric_number, courses: [], department: true });
  for (const r of courseQ.rows) byId.set(r.id, { id: r.id, fullName: r.full_name, matric: r.matric_number, courses: (r.codes || []).sort() });
  for (const r of hodQ.rows) if (!byId.has(r.id)) byId.set(r.id, { id: r.id, fullName: r.full_name, matric: r.matric_number, courses: [], department: true });
  return [...byId.values()].sort((a, b) => a.fullName.localeCompare(b.fullName)).slice(0, 60);
}

// Simple in-memory sliding-window limiter (single server instance; if
// the API is ever run on several instances this needs a shared store).
const hits = new Map();
export function allowSend(key, limit, windowMs) {
  const now = Date.now();
  const recent = (hits.get(key) || []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return false;
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) {
    for (const [k, v] of hits) if (!v.length || now - v[v.length - 1] > windowMs) hits.delete(k);
  }
  return true;
}

// Trimmed message body, or an error string.
export function cleanBody(raw) {
  const body = String(raw ?? "").trim();
  if (!body) return { error: "Write a message first." };
  if (body.length > MAX_BODY) return { error: `Messages can be at most ${MAX_BODY} characters.` };
  return { body };
}
