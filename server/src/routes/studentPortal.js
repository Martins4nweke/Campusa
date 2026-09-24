// Student portal (see DECISIONS.md "Student portal"): everything a
// logged-in student can do without typing an exam/lecture code — see
// their enrolled courses, this course's lectures + download notes, the
// CA/main exams currently open to start, their own tabulated grades per
// course, and start an exam without retyping their matric number (the
// existing code+matric /join flow in session.js is untouched and still
// works for anyone who isn't logged in).
//
// Every route re-checks course_roster itself rather than trusting
// anything about course access baked into the JWT (see lib/auth.js's
// signStudentToken comment) — a roster can change after the token was
// issued, so "am I actually on this course" is always a fresh query.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";

export const studentPortalRouter = Router();
studentPortalRouter.use(requireStudent);

async function loadEnrolledCourse(courseId, student) {
  const res = await pool.query(
    `SELECT c.* FROM courses c
     JOIN course_roster r ON r.course_id = c.id
     WHERE c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3`,
    [courseId, student.institutionId, student.matricNumber]
  );
  return res.rows[0] || null;
}

studentPortalRouter.get("/student/me", ah(async (req, res) => {
  res.json({ student: req.student });
}));

studentPortalRouter.get("/student/courses", ah(async (req, res) => {
  const rows = await pool.query(
    `SELECT DISTINCT c.* FROM courses c
     JOIN course_roster r ON r.course_id = c.id
     WHERE c.institution_id = $1 AND r.matric_number = $2
     ORDER BY c.code`,
    [req.student.institutionId, req.student.matricNumber]
  );
  res.json({ courses: rows.rows });
}));

// ---- Lectures --------------------------------------------------------

studentPortalRouter.get("/student/courses/:courseId/lectures", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    `SELECT id, code, title, kind, status, notes_text IS NOT NULL AND notes_text != '' AS has_notes,
            started_at, ended_at, created_at
     FROM lectures WHERE course_id = $1 AND status IN ('live', 'ended', 'ready')
     ORDER BY created_at DESC`,
    [course.id]
  );
  res.json({ course, lectures: rows.rows });
}));

// Plain-text download of a lecture's notes — the only "document" a
// lecture note ever is in this build (typed text, optionally appended
// with an uploaded .txt/.md — see routes/lectures.js's /notes route),
// so a .txt attachment is the honest artifact to hand back rather than
// pretending there's a richer original file to serve.
studentPortalRouter.get("/student/lectures/:id/notes", ah(async (req, res) => {
  const lectureRes = await pool.query(
    `SELECT l.* FROM lectures l WHERE l.id = $1 AND l.institution_id = $2 AND l.status IN ('live','ended','ready')`,
    [req.params.id, req.student.institutionId]
  );
  const lecture = lectureRes.rows[0];
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const course = await loadEnrolledCourse(lecture.course_id, req.student);
  if (!course) return res.status(404).json({ error: "Lecture not found." });
  if (!lecture.notes_text || !lecture.notes_text.trim()) {
    return res.status(404).json({ error: "This lecture has no notes yet." });
  }
  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Content-Disposition", `attachment; filename="${lecture.code}-notes.txt"`);
  res.send(lecture.notes_text);
}));

// ---- Exams / CA — only published and currently within the join AND
// availability windows show up as "ready" (see schema.sql's
// available_until comment). Anything the student already has a session
// for is included regardless, so a "Continue"/"View result" tile never
// disappears out from under them mid-sitting or after the window that
// let them start has since closed.
// -----------------------------------------------------------------------

studentPortalRouter.get("/student/courses/:courseId/exams", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const studentRes = await pool.query(
    "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  const studentId = studentRes.rows[0]?.id || null;

  const rows = await pool.query(
    `SELECT e.id, e.code, e.title, e.kind, e.duration_minutes, e.starts_at, e.ends_at,
            e.is_published, e.available_until, e.total_marks,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points,
            s.id AS session_id, s.status AS session_status, s.started_at AS session_started_at,
            s.submitted_at AS session_submitted_at
     FROM exams e
     LEFT JOIN exam_sessions s ON s.exam_id = e.id AND s.student_id = $2
     WHERE e.course_id = $1
       AND (
         (e.is_published = true AND now() BETWEEN e.starts_at AND e.ends_at
           AND (e.available_until IS NULL OR now() < e.available_until))
         OR s.id IS NOT NULL
       )
     ORDER BY e.kind, e.starts_at DESC`,
    [course.id, studentId]
  );

  const exams = rows.rows.map((e) => ({
    ...e,
    // "ready" means a fresh join would succeed right now — distinct from
    // merely having a session already (which stays visible/resumable
    // even after the window closes, per the query above).
    ready: e.is_published && new Date(e.starts_at) <= new Date() && new Date() <= new Date(e.ends_at) && (!e.available_until || new Date() < new Date(e.available_until)),
  }));
  res.json({ course, exams });
}));

// Starts (or resumes) a session for the authenticated student, without
// requiring them to retype their matric number the way the anonymous
// /join flow does — everything downstream (device-check, consent, the
// exam room, and every proctoring feature in it) is the existing,
// untouched pipeline: this route's only job is producing the same
// exam_sessions row /join would, so the client can navigate to
// /session/:id/device-check exactly as it already does today.
studentPortalRouter.post("/student/courses/:courseId/exams/:examId/start", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const examRes = await pool.query("SELECT * FROM exams WHERE id = $1 AND course_id = $2", [req.params.examId, course.id]);
  const exam = examRes.rows[0];
  if (!exam) return res.status(404).json({ error: "Exam not found." });

  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 AND matric_number = $2",
    [course.id, req.student.matricNumber]
  );
  const rosterEntry = rosterRes.rows[0];
  if (!rosterEntry) return res.status(403).json({ error: "You're not on the roster for this course." });

  let studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  let student = studentRes.rows[0];
  if (!student) {
    const inserted = await pool.query(
      `INSERT INTO students (institution_id, matric_number, full_name, email) VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.student.institutionId, req.student.matricNumber, rosterEntry.full_name, rosterEntry.email]
    );
    student = inserted.rows[0];
  }

  let sessRes = await pool.query("SELECT * FROM exam_sessions WHERE exam_id = $1 AND student_id = $2", [exam.id, student.id]);
  let session = sessRes.rows[0];
  if (!session) {
    if (!exam.is_published) return res.status(403).json({ error: "This exam isn't published." });
    const now = new Date();
    if (now < new Date(exam.starts_at)) return res.status(403).json({ error: `This exam opens at ${exam.starts_at}.` });
    if (now > new Date(exam.ends_at)) return res.status(403).json({ error: "This exam's window has closed." });
    if (exam.available_until && now > new Date(exam.available_until)) {
      return res.status(403).json({ error: "This exam is no longer available to start." });
    }
    const countRes = await pool.query("SELECT count(*) FROM exam_sessions WHERE exam_id = $1", [exam.id]);
    if (Number(countRes.rows[0].count) >= exam.max_students) {
      return res.status(403).json({ error: `This exam is capped at ${exam.max_students} students and is full.` });
    }
    const inserted = await pool.query(
      `INSERT INTO exam_sessions (exam_id, student_id, extra_minutes) VALUES ($1,$2,$3) RETURNING *`,
      [exam.id, student.id, rosterEntry.extra_minutes]
    );
    session = inserted.rows[0];
  }

  res.json({ exam, student, session });
}));

// ---- Grades ------------------------------------------------------------
// Same pooling formula as grading.js's courseGradesSummary (see
// DECISIONS.md "Continuous assessment"), computed for exactly this one
// student plus a per-exam breakdown grading.js's roster-wide version
// doesn't need to return — kept as its own small query here rather than
// reused, since the two callers want different shapes.

async function studentCourseGrades(course, studentId) {
  const examsRes = await pool.query(
    `SELECT e.id, e.code, e.title, e.kind, e.total_marks, e.is_published,
            (SELECT coalesce(sum(points), 0) FROM questions WHERE exam_id = e.id) AS question_points
     FROM exams e WHERE e.course_id = $1
     ORDER BY e.kind, e.created_at`,
    [course.id]
  );
  // Only exams the student could plausibly have a grade for: currently
  // published, or ones they already have a session on (took it before
  // it was unpublished/expired) — a still-draft exam has no business
  // appearing on a student's grade sheet.
  const sessionsRes = studentId
    ? await pool.query("SELECT exam_id FROM exam_sessions WHERE student_id = $1", [studentId])
    : { rows: [] };
  const sessionExamIds = new Set(sessionsRes.rows.map((r) => r.exam_id));
  const visibleExams = examsRes.rows.filter((e) => e.is_published || sessionExamIds.has(e.id));

  let earnedByExam = {};
  let sessionByExam = {};
  if (studentId && visibleExams.length) {
    const earnedRes = await pool.query(
      `SELECT s.exam_id, s.id AS session_id, s.integrity_status, s.submitted_at,
              coalesce(sum(a.score) FILTER (WHERE a.submitted), 0) AS earned
       FROM exam_sessions s
       LEFT JOIN answers a ON a.session_id = s.id
       WHERE s.exam_id = ANY($1) AND s.student_id = $2
       GROUP BY s.exam_id, s.id`,
      [visibleExams.map((e) => e.id), studentId]
    );
    for (const row of earnedRes.rows) {
      earnedByExam[row.exam_id] = Number(row.earned);
      sessionByExam[row.exam_id] = { sessionId: row.session_id, integrityStatus: row.integrity_status, submittedAt: row.submitted_at };
    }
  }

  const items = visibleExams.map((e) => {
    const possible = e.kind === "ca" ? Number(e.total_marks || 0) : Number(e.question_points || 0);
    const earned = earnedByExam[e.id] ?? 0;
    return {
      examId: e.id,
      code: e.code,
      title: e.title,
      kind: e.kind,
      earned,
      possible,
      percent: possible > 0 ? (earned / possible) * 100 : null,
      session: sessionByExam[e.id] || null,
    };
  });

  const caWeight = Number(course.ca_weight_percent);
  const caItems = items.filter((i) => i.kind === "ca");
  const mainItem = items.find((i) => i.kind === "main") || null;
  const caEarned = caItems.reduce((s, i) => s + i.earned, 0);
  const caPossible = caItems.reduce((s, i) => s + i.possible, 0);
  const caPercent = caPossible > 0 ? (caEarned / caPossible) * caWeight : 0;
  const mainPercent = mainItem && mainItem.possible > 0 ? (mainItem.earned / mainItem.possible) * (100 - caWeight) : 0;

  return { items, caWeightPercent: caWeight, caEarned, caPossible, caPercent, mainItem, mainPercent, combined: caPercent + mainPercent };
}

studentPortalRouter.get("/student/courses/:courseId/grades", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const studentRes = await pool.query(
    "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  const grades = await studentCourseGrades(course, studentRes.rows[0]?.id || null);
  res.json({ course, ...grades });
}));

studentPortalRouter.get("/student/courses/:courseId/grades/export.csv", ah(async (req, res) => {
  const course = await loadEnrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const studentRes = await pool.query(
    "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
    [req.student.institutionId, req.student.matricNumber]
  );
  const grades = await studentCourseGrades(course, studentRes.rows[0]?.id || null);
  const csvEscape = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const round1 = (n) => (n === null || n === undefined ? "" : Math.round(n * 10) / 10);
  const header = "Code,Title,Kind,Earned,Possible,Percent\n";
  const lines = grades.items.map((i) => [i.code, i.title, i.kind, i.earned, i.possible, round1(i.percent)].map(csvEscape).join(","));
  lines.push(["", "Combined (CA + Main)", "", "", "", round1(grades.combined)].map(csvEscape).join(","));
  res.setHeader("Content-Type", "text/csv");
  res.setHeader("Content-Disposition", `attachment; filename="${course.code}-my-grades.csv"`);
  res.send(header + lines.join("\n") + "\n");
}));
