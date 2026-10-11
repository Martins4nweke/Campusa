// Course grade weights: assignments + quizzes (CA tests) + the exam.
//
// Stored on the course as two numbers, so everything that already reads
// ca_weight_percent (raw-score entry, results sheets, transcripts) keeps working:
//   ca_weight_percent         = quiz % + assignment %   (all continuous assessment)
//   assignment_weight_percent = the assignment share of that
// so quiz % = ca - assignment, and exam % = 100 - ca.
// Only the exam is compulsory: its weight must stay above 0. With quiz and
// assignment both 0, the exam is 100% and the grade goes straight into the workflow.
import { pool } from "../db/pool.js";
import { ensureAssignmentSchema } from "./assignments.js";

let ensured = null;
export function ensureCourseWeightSchema() {
  if (!ensured) {
    ensured = pool
      .query(`ALTER TABLE courses ADD COLUMN IF NOT EXISTS assignment_weight_percent NUMERIC NOT NULL DEFAULT 0`)
      .catch((err) => {
        ensured = null; // try again next time
        throw err;
      });
  }
  return ensured;
}

export function courseWeights(course) {
  const ca = Number(course?.ca_weight_percent ?? 0);
  const assignment = Math.min(ca, Math.max(0, Number(course?.assignment_weight_percent ?? 0)));
  return { assignment, quiz: ca - assignment, exam: 100 - ca, ca };
}

// Validates weights typed by a coordinator or HOD. Returns { ok, error } or
// { ok: true, quiz, assignment, exam, ca }.
export function checkWeights({ quizWeightPercent, assignmentWeightPercent }) {
  const quiz = Number(quizWeightPercent ?? 0);
  const assignment = Number(assignmentWeightPercent ?? 0);
  if (![quiz, assignment].every((n) => Number.isFinite(n) && n >= 0 && n <= 100)) {
    return { ok: false, error: "Quiz and assignment weights must be numbers between 0 and 100." };
  }
  const ca = quiz + assignment;
  const exam = 100 - ca;
  if (exam <= 0) {
    return { ok: false, error: "The exam is compulsory, so its weight must be above 0. Quiz + assignment must be less than 100." };
  }
  return { ok: true, quiz, assignment, exam, ca };
}

// Per-student assignment marks for a course: { matric: { earned, possible } }.
// An assignment counts toward a student's total once it is past its due date, or
// as soon as that student's own submission has been scored. Past due with no
// submission = 0 for that student (it still counts in the total). An assignment
// with no due date and nothing scored for the student yet is not counted.
export async function assignmentMarks(courseId, matrics) {
  await ensureAssignmentSchema();
  const asg = await pool.query(
    `SELECT id, max_score, due_at FROM assignments WHERE course_id = $1 AND max_score IS NOT NULL AND max_score > 0`,
    [courseId]
  );
  const out = {};
  for (const m of matrics) out[m] = { earned: 0, possible: 0 };
  if (!asg.rowCount) return out;
  const subs = await pool.query(
    `SELECT assignment_id, matric_number, score FROM assignment_submissions WHERE assignment_id = ANY($1)`,
    [asg.rows.map((a) => a.id)]
  );
  const scoreBy = new Map(subs.rows.map((s) => [`${s.assignment_id}::${s.matric_number}`, s.score]));
  const now = Date.now();
  for (const m of matrics) {
    for (const a of asg.rows) {
      const score = scoreBy.get(`${a.id}::${m}`);
      const scored = score !== undefined && score !== null;
      const closed = a.due_at && new Date(a.due_at).getTime() < now;
      if (!closed && !scored) continue;
      out[m].possible += Number(a.max_score);
      out[m].earned += scored ? Math.max(0, Number(score)) : 0;
    }
  }
  return out;
}
