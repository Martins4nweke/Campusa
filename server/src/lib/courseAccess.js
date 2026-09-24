import { pool } from "../db/pool.js";

// Three access tiers now, matching the course/co-teaching model (see
// DECISIONS.md "Co-invigilation & course scoping" and "Co-teaching"):
//
//   COORDINATOR   — whoever created the course. Full control: edit/
//                   delete ANY lecture/module/exam in the course
//                   (an override, not just their own), publish/
//                   unpublish, grade, manage the roster, invite or
//                   remove people at either role below.
//   CO_LECTURER   — invited by the coordinator with role='co_lecturer'
//                   in course_invigilators. Can create lectures,
//                   topics (modules), and quizzes/CAs/exams, and can
//                   edit/delete ONLY the ones they personally created
//                   (created_by = them) — never another lecturer's,
//                   even another co_lecturer's. Sees everything in the
//                   course (same as INVIGILATOR below).
//   INVIGILATOR   — invited with role='invigilator' (the original,
//                   still-default role). Monitor + chat only — no
//                   create/edit/delete rights over anything.
//
// Every course-scoped route picks the tier it needs and loads the
// resource through one of the helpers below rather than checking
// institution_id alone — no matching row means either "doesn't exist"
// or "exists, but you don't have this level of access to it," and
// callers should treat both as a 404 rather than leaking which one it
// was.
//
// Naming convention: `loadCoordinated*` = coordinator-only (unchanged
// from before co-teaching). `loadOwnedOrCoordinated*` = coordinator OR
// the resource's own creator (the new co-teaching edit tier).
// `loadMonitorable*`/`loadAccessible*` = anyone with ANY course access
// (coordinator, co_lecturer, or invigilator) — view/monitor only, and
// deliberately unchanged: a co_lecturer's extra rights are about
// *editing their own content*, not about seeing more than an
// invigilator already could.

// The caller's role on a course, or null if they have none at all.
// Used where a route needs to gate on "can create" (coordinator or
// co_lecturer) rather than on ownership of one specific existing row.
export async function getCourseRole(courseId, examiner) {
  const res = await pool.query(
    `SELECT
       CASE
         WHEN c.coordinator_id = $3 THEN 'coordinator'
         ELSE ci.role
       END AS role
     FROM courses c
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.examiner_id = $3
     WHERE c.id = $1 AND c.institution_id = $2
       AND (c.coordinator_id = $3 OR ci.examiner_id = $3)`,
    [courseId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0]?.role || null;
}

// Course row if the caller may create content (lectures/modules/exams)
// under it — coordinator or co_lecturer. Same shape as
// loadCoordinatedCourse/loadAccessibleCourse below, but for "can I add
// something new here" rather than "can I edit this specific thing" or
// "can I see this at all".
export async function loadCourseForContentCreation(courseId, examiner) {
  const res = await pool.query(
    `SELECT c.* FROM courses c
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.examiner_id = $3 AND ci.role = 'co_lecturer'
     WHERE c.id = $1 AND c.institution_id = $2
       AND (c.coordinator_id = $3 OR ci.examiner_id IS NOT NULL)`,
    [courseId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

export async function loadCoordinatedExam(examId, examiner) {
  const res = await pool.query(
    `SELECT e.* FROM exams e
     JOIN courses c ON c.id = e.course_id
     WHERE e.id = $1 AND e.institution_id = $2 AND c.coordinator_id = $3`,
    [examId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Coordinator OR the exam's own creator — the co-teaching edit tier.
// created_by can be NULL on old/seeded rows (predates this column); a
// NULL never matches an examiner id, so those rows fall back to
// coordinator-only, same as before co-teaching existed.
export async function loadOwnedOrCoordinatedExam(examId, examiner) {
  const res = await pool.query(
    `SELECT e.* FROM exams e
     JOIN courses c ON c.id = e.course_id
     WHERE e.id = $1 AND e.institution_id = $2
       AND (c.coordinator_id = $3 OR e.created_by = $3)`,
    [examId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Grading access for an exam (see DECISIONS.md "Co-teaching: co-grading").
// Unlike every other co-teaching permission, a SOLE exam's grading is
// creator-only with NO coordinator override — confirmed explicitly with
// the user: the coordinator may still see that the exam exists (via
// loadOwnedOrCoordinatedExam, used for viewing) but may not grade it or
// touch a score, mirroring loadOwnLecture's reasoning for presenting. A
// CO_GRADED exam's exam-wide grading actions (auto-grade MCQs, run AI
// essays, finalize) are coordinator-or-creator for now; *which specific
// question* a given grader may score is enforced separately once each
// answer's question.created_by is checked (see grading.js) — this only
// gates "can reach grading for this exam at all."
export async function loadGradableExam(examId, examiner) {
  const res = await pool.query(
    `SELECT e.* FROM exams e
     JOIN courses c ON c.id = e.course_id
     WHERE e.id = $1 AND e.institution_id = $2
       AND (
         (e.grading_mode = 'sole' AND e.created_by = $3)
         OR (e.grading_mode = 'co_graded' AND (c.coordinator_id = $3 OR e.created_by = $3))
       )`,
    [examId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Who may add/view questions on this exam's builder. A SOLE exam keeps
// the existing coordinator-or-creator content rule unchanged — grading
// is the only thing narrowed for sole exams, not authoring. A CO_GRADED
// exam opens this up to anyone who can create content on the course at
// all (coordinator or any co_lecturer), since the whole point is several
// lecturers contributing questions into the one shared exam — see
// DECISIONS.md "Co-teaching: co-grading".
export async function loadExamForQuestionAuthoring(examId, examiner) {
  const res = await pool.query(
    `SELECT e.* FROM exams e
     JOIN courses c ON c.id = e.course_id
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.examiner_id = $3 AND ci.role = 'co_lecturer'
     WHERE e.id = $1 AND e.institution_id = $2
       AND (
         c.coordinator_id = $3
         OR e.created_by = $3
         OR (e.grading_mode = 'co_graded' AND ci.examiner_id IS NOT NULL)
       )`,
    [examId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Who may publish/unpublish this exam. SOLE: unchanged, coordinator-or-
// creator. CO_GRADED: coordinator-only — several lecturers may have
// contributed questions, so publishing is a deliberate single checkpoint
// rather than something any one contributor can do unilaterally (see
// DECISIONS.md "Co-teaching: co-grading").
export async function loadPublishableExam(examId, examiner) {
  const res = await pool.query(
    `SELECT e.* FROM exams e
     JOIN courses c ON c.id = e.course_id
     WHERE e.id = $1 AND e.institution_id = $2
       AND (
         (e.grading_mode = 'sole' AND (c.coordinator_id = $3 OR e.created_by = $3))
         OR (e.grading_mode = 'co_graded' AND c.coordinator_id = $3)
       )`,
    [examId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

export async function loadMonitorableExam(examId, examiner) {
  const res = await pool.query(
    `SELECT e.* FROM exams e
     JOIN courses c ON c.id = e.course_id
     WHERE e.id = $1 AND e.institution_id = $2
       AND (
         c.coordinator_id = $3
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.examiner_id = $3)
       )`,
    [examId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

export async function loadCoordinatedCourse(courseId, examiner) {
  const res = await pool.query(
    `SELECT * FROM courses WHERE id = $1 AND institution_id = $2 AND coordinator_id = $3`,
    [courseId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

export async function loadAccessibleCourse(courseId, examiner) {
  const res = await pool.query(
    `SELECT c.* FROM courses c
     WHERE c.id = $1 AND c.institution_id = $2
       AND (
         c.coordinator_id = $3
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.examiner_id = $3)
       )`,
    [courseId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Lecture equivalents of the exam helpers above — same coordinator/
// owner/anyone-with-access shape, since lectures live under a course
// exactly like exams do.
export async function loadCoordinatedLecture(lectureId, examiner) {
  const res = await pool.query(
    `SELECT l.* FROM lectures l
     JOIN courses c ON c.id = l.course_id
     WHERE l.id = $1 AND l.institution_id = $2 AND c.coordinator_id = $3`,
    [lectureId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

export async function loadOwnedOrCoordinatedLecture(lectureId, examiner) {
  const res = await pool.query(
    `SELECT l.* FROM lectures l
     JOIN courses c ON c.id = l.course_id
     WHERE l.id = $1 AND l.institution_id = $2
       AND (c.coordinator_id = $3 OR l.created_by = $3)`,
    [lectureId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Creator-only — no coordinator override. Unlike every other
// co-teaching permission, going live is an act of presenting, not
// editing content: starting/ending a lecture means the person clicking
// the button is the one who shows up on camera as that session. The
// coordinator's "can override anyone's content" right (confirmed with
// the user) covers notes/quiz/exam/delete, but was never meant to let
// the coordinator start broadcasting under a co-lecturer's own
// scheduled lecture — that's presenting as someone else, not managing
// their content. See DECISIONS.md "Co-teaching: start/end is
// creator-only". Used only by the /start and /end routes.
export async function loadOwnLecture(lectureId, examiner) {
  const res = await pool.query(
    `SELECT l.* FROM lectures l
     JOIN courses c ON c.id = l.course_id
     WHERE l.id = $1 AND l.institution_id = $2 AND l.created_by = $3`,
    [lectureId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

export async function loadAccessibleLecture(lectureId, examiner) {
  const res = await pool.query(
    `SELECT l.* FROM lectures l
     JOIN courses c ON c.id = l.course_id
     WHERE l.id = $1 AND l.institution_id = $2
       AND (
         c.coordinator_id = $3
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.examiner_id = $3)
       )`,
    [lectureId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}

// Module (topic) equivalents — modules only just gained created_by (see
// schema.sql "Co-teaching"), so this is new territory rather than
// mirroring an existing coordinator-only helper the way the lecture
// ones above do.
export async function loadOwnedOrCoordinatedModule(moduleId, examiner) {
  const res = await pool.query(
    `SELECT m.* FROM modules m
     JOIN courses c ON c.id = m.course_id
     WHERE m.id = $1 AND c.institution_id = $2
       AND (c.coordinator_id = $3 OR m.created_by = $3)`,
    [moduleId, examiner.institutionId, examiner.examinerId]
  );
  return res.rows[0] || null;
}
