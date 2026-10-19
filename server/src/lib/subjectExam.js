// One online exam serving a whole Professional subject.
//
// The subject's main exam is an ordinary exam built in the normal exam builder under ONE of the subject's courses
// (its "home" course, run by that course's coordinator and co-lecturers as always). The head of the department that
// owns the subject then links it to the subject's online main-exam part. From then on:
//   - students registered on ANY course of the subject can join it (same code, same invitation link),
//   - the invigilator's live wall, marking lists, scripts, breaks and invitation emails include all of them,
//   - the marks are brought into the subject's main-exam part with "Bring in scores".
//
// Exams that are not linked behave exactly as before: every helper here returns just the exam's own course, and
// every query it feeds is equivalent to the old one when only one course is involved. If the subject tables do not
// exist yet, or anything goes wrong, the helpers fall back to the exam's own course, so ordinary exams never break.

import { pool } from "../db/pool.js";

let tablesKnown = false;
async function tablesExist(db) {
  if (tablesKnown) return true;
  const ok = (await db.query("SELECT to_regclass('public.subject_exam_parts') IS NOT NULL AS ok")).rows[0].ok;
  if (ok) tablesKnown = true;
  return ok;
}

// [home course, ...the subject's other courses] for an exam linked as a subject's online main exam; otherwise [courseId].
export async function examRosterCourseIds(courseId, db = pool) {
  if (!courseId) return [courseId];
  try {
    if (!(await tablesExist(db))) return [courseId];
    const r = await db.query(
      `SELECT DISTINCT soc.course_id
       FROM subject_exam_parts p
       JOIN exams e ON e.id = p.exam_id
       JOIN subject_offering_courses soc ON soc.offering_id = p.offering_id
       WHERE e.course_id = $1 AND p.component = 'main' AND p.mode = 'online' AND soc.course_id <> $1`, [courseId]);
    return [courseId, ...r.rows.map((x) => x.course_id)];
  } catch {
    return [courseId];
  }
}

// Subject exams that students of this course may take although they were built under another course.
export async function subjectExamIdsForCourse(courseId, db = pool) {
  if (!courseId) return [];
  try {
    if (!(await tablesExist(db))) return [];
    const r = await db.query(
      `SELECT DISTINCT p.exam_id
       FROM subject_offering_courses soc
       JOIN subject_exam_parts p ON p.offering_id = soc.offering_id
       JOIN exams e ON e.id = p.exam_id
       WHERE soc.course_id = $1 AND p.component = 'main' AND p.mode = 'online' AND p.exam_id IS NOT NULL AND e.course_id <> $1`, [courseId]);
    return r.rows.map((x) => x.exam_id);
  } catch {
    return [];
  }
}

// The exam's roster as one row per student: `p` is the SQL parameter holding the array from examRosterCourseIds.
// A student on several of the courses appears once; an active, registered entry on the home course is preferred.
export const examRosterSql = (p) =>
  `(SELECT DISTINCT ON (matric_number) * FROM course_roster WHERE course_id = ANY(${p}::uuid[]) ` +
  `ORDER BY matric_number, (archived_at IS NULL) DESC, (registered_at IS NOT NULL) DESC, (course_id = (${p}::uuid[])[1]) DESC)`;
