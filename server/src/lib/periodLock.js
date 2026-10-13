// Closed academic periods are read-only.
//
// An institution admin can CLOSE a period (session + term). Every course
// of that period then refuses changes from staff: roster edits, lectures,
// exams and questions, assignments, marks and results submission. Reading
// is never blocked, nor are course chat, HOD or Institution-admin actions.
// The institution admin can reopen a period for a correction.
//
// This is deliberately a switch someone flips, not something that happens
// by itself: a semester that has just passed may still be in active use.

import { pool } from "../db/pool.js";

export const CLOSED_MESSAGE =
  "This academic period is closed, so this course is read-only. Ask your Institution admin to reopen it if a correction is needed.";

let ensuring = null;
export function ensurePeriodLockSchema() {
  if (!ensuring) {
    ensuring = pool
      .query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS period_closed_at TIMESTAMPTZ")
      .catch((err) => { ensuring = null; throw err; });
  }
  return ensuring;
}

const UUID = "[0-9a-fA-F]{8}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{4}-[0-9a-fA-F]{12}";

// path pattern -> how to find that thing's course
const RULES = [
  { re: new RegExp(`^/staff/courses/(${UUID})(?:/(?!chat(?:/|$)|open-for-session$).*)?$`), sql: "SELECT period_closed_at FROM courses WHERE id = $1" },
  { re: new RegExp(`^/staff/exams/(${UUID})(?:/.*)?$`), sql: "SELECT c.period_closed_at FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1" },
  { re: new RegExp(`^/staff/exam/(${UUID})/(?:grade-mcq|grade-essays|finalize-grades|scripts)(?:/.*)?$`), sql: "SELECT c.period_closed_at FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1" },
  { re: new RegExp(`^/staff/lectures/(${UUID})(?:/.*)?$`), sql: "SELECT c.period_closed_at FROM lectures l JOIN courses c ON c.id = l.course_id WHERE l.id = $1" },
  { re: new RegExp(`^/staff/assignments/(${UUID})(?:/.*)?$`), sql: "SELECT c.period_closed_at FROM assignments a JOIN courses c ON c.id = a.course_id WHERE a.id = $1" },
  { re: new RegExp(`^/staff/submissions/(${UUID})(?:/.*)?$`), sql: "SELECT c.period_closed_at FROM assignment_submissions s JOIN assignments a ON a.id = s.assignment_id JOIN courses c ON c.id = a.course_id WHERE s.id = $1" },
  { re: new RegExp(`^/staff/answer/(${UUID})(?:/.*)?$`), sql: "SELECT c.period_closed_at FROM answers an JOIN questions q ON q.id = an.question_id JOIN exams e ON e.id = q.exam_id JOIN courses c ON c.id = e.course_id WHERE an.id = $1" },
];

export async function periodLockGuard(req, res, next) {
  try {
    if (req.method === "GET" || req.method === "HEAD" || req.method === "OPTIONS") return next();
    const path = req.path;
    if (!path.startsWith("/staff/")) return next();
    await ensurePeriodLockSchema();
    let closed = false;
    if (req.method === "POST" && path === "/staff/exams") {
      const courseId = req.body && req.body.courseId;
      if (courseId && new RegExp(`^${UUID}$`).test(String(courseId))) {
        const r = await pool.query("SELECT period_closed_at FROM courses WHERE id = $1", [courseId]);
        closed = !!r.rows[0]?.period_closed_at;
      }
    } else {
      for (const rule of RULES) {
        const m = path.match(rule.re);
        if (!m) continue;
        const r = await pool.query(rule.sql, [m[1]]);
        closed = !!r.rows[0]?.period_closed_at;
        break;
      }
    }
    if (closed) return res.status(409).json({ error: CLOSED_MESSAGE });
  } catch {
    // Never let the guard itself take staff routes down: on any error, allow.
  }
  next();
}
