// Assignments (course level). Staff routes: coordinator + co-lecturers only.
// Student routes: students registered on the course. Files live in the
// private lecture-media bucket and are handed out as short-lived signed URLs.
import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadCourseForContentCreation, loadAccessibleCourse } from "../lib/courseAccess.js";
import { lectureMedia } from "../lib/storage.js";
import { ensureAssignmentSchema, MAX_FILE_BYTES, ALLOWED_EXT, safeName } from "../lib/assignments.js";
import { gradeAssignment } from "../lib/gemini.js";
import { withUsage } from "../lib/usage.js";
import { extractNotesText } from "../lib/extractNotesText.js";

export const assignmentsRouter = Router();
assignmentsRouter.use("/staff/courses/:courseId/assignments", requireStaff);
assignmentsRouter.use("/staff/assignments", requireStaff);
assignmentsRouter.use("/staff/submissions", requireStaff);
assignmentsRouter.use("/student/assignments", requireStudent);
assignmentsRouter.use("/student/courses/:courseId/assignments", requireStudent);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: MAX_FILE_BYTES } });

function wrapUpload(field) {
  return (req, res, next) =>
    upload.single(field)(req, res, (err) => {
      if (!err) return next();
      const msg = err.code === "LIMIT_FILE_SIZE" ? "That file is larger than 15 MB." : "Couldn't read the uploaded file.";
      res.status(400).json({ error: msg });
    });
}

async function staffAssignment(id, staff) {
  await ensureAssignmentSchema();
  const r = await pool.query("SELECT * FROM assignments WHERE id = $1", [id]);
  const a = r.rows[0];
  if (!a) return null;
  const course = await loadCourseForContentCreation(a.course_id, staff);
  return course ? { a, course } : null;
}

async function enrolledCourse(courseId, student) {
  const r = await pool.query(
    `SELECT c.* FROM courses c JOIN course_roster r ON r.course_id = c.id
      WHERE c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3
        AND r.archived_at IS NULL AND c.archived_at IS NULL AND r.registered_at IS NOT NULL`,
    [courseId, student.institutionId, student.matricNumber]
  );
  return r.rows[0] || null;
}

function parseDue(v) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const d = new Date(v);
  return Number.isNaN(d.getTime()) ? undefined : d.toISOString();
}

// ---------------- Staff ----------------

assignmentsRouter.get("/staff/courses/:courseId/assignments", ah(async (req, res) => {
  await ensureAssignmentSchema();
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    `SELECT a.*, s.full_name AS created_by_name,
            (SELECT COUNT(*) FROM assignment_submissions x WHERE x.assignment_id = a.id) AS submitted_count,
            (SELECT COUNT(DISTINCT matric_number) FROM course_roster r
               WHERE r.course_id = a.course_id AND r.archived_at IS NULL AND r.registered_at IS NOT NULL) AS roster_count
       FROM assignments a LEFT JOIN staff s ON s.id = a.created_by
      WHERE a.course_id = $1 ORDER BY a.created_at DESC`,
    [course.id]
  );
  res.json({ assignments: rows.rows });
}));

assignmentsRouter.post("/staff/courses/:courseId/assignments", wrapUpload("file"), ah(async (req, res) => {
  await ensureAssignmentSchema();
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { title, instructions, maxScore, allowLate, rubric } = req.body || {};
  if (!title || !String(title).trim()) return res.status(400).json({ error: "A title is required." });
  const due = parseDue(req.body?.dueAt);
  if (due === undefined) return res.status(400).json({ error: "That due date isn't valid." });
  const max = maxScore === undefined || maxScore === "" ? null : Number(maxScore);
  if (max !== null && (!Number.isFinite(max) || max <= 0)) return res.status(400).json({ error: "Maximum score must be a positive number." });
  const ins = await pool.query(
    `INSERT INTO assignments (course_id, title, instructions, due_at, max_score, allow_late, created_by, rubric)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
    [course.id, String(title).trim(), instructions || null, due, max, allowLate === "false" || allowLate === false ? false : true, req.staff.staffId, rubric ? String(rubric).trim() || null : null]
  );
  let a = ins.rows[0];
  if (req.file) {
    if (!ALLOWED_EXT.test(req.file.originalname)) return res.status(400).json({ error: "That file type isn't accepted." });
    const key = `assignments/${course.id}/${a.id}/brief-${Date.now()}-${safeName(req.file.originalname)}`;
    await lectureMedia.uploadBuffer(key, req.file.buffer, req.file.mimetype);
    a = (await pool.query("UPDATE assignments SET attachment_path=$2, attachment_name=$3 WHERE id=$1 RETURNING *", [a.id, key, safeName(req.file.originalname)])).rows[0];
  }
  res.status(201).json({ assignment: a });
}));

assignmentsRouter.patch("/staff/assignments/:id", ah(async (req, res) => {
  const found = await staffAssignment(req.params.id, req.staff);
  if (!found) return res.status(404).json({ error: "Assignment not found." });
  const b = req.body || {};
  const sets = [];
  const vals = [found.a.id];
  const add = (col, v) => { vals.push(v); sets.push(`${col} = $${vals.length}`); };
  if (b.title !== undefined) { if (!String(b.title).trim()) return res.status(400).json({ error: "A title is required." }); add("title", String(b.title).trim()); }
  if (b.instructions !== undefined) add("instructions", b.instructions || null);
  if (b.dueAt !== undefined) { const d = parseDue(b.dueAt); if (d === undefined) return res.status(400).json({ error: "That due date isn't valid." }); add("due_at", d); }
  if (b.maxScore !== undefined) add("max_score", b.maxScore === "" || b.maxScore === null ? null : Number(b.maxScore));
  if (b.allowLate !== undefined) add("allow_late", !!b.allowLate);
  if (b.rubric !== undefined) add("rubric", b.rubric ? String(b.rubric).trim() || null : null);
  if (!sets.length) return res.json({ assignment: found.a });
  const r = await pool.query(`UPDATE assignments SET ${sets.join(", ")} WHERE id = $1 RETURNING *`, vals);
  res.json({ assignment: r.rows[0] });
}));

assignmentsRouter.delete("/staff/assignments/:id", ah(async (req, res) => {
  const found = await staffAssignment(req.params.id, req.staff);
  if (!found) return res.status(404).json({ error: "Assignment not found." });
  const files = await pool.query("SELECT file_path FROM assignment_submissions WHERE assignment_id = $1", [found.a.id]);
  await pool.query("DELETE FROM assignments WHERE id = $1", [found.a.id]);
  for (const f of files.rows) await lectureMedia.removeObject(f.file_path).catch(() => {});
  if (found.a.attachment_path) await lectureMedia.removeObject(found.a.attachment_path).catch(() => {});
  res.json({ ok: true });
}));

// Everyone registered on the course, with their submission if any.
assignmentsRouter.get("/staff/assignments/:id/submissions", ah(async (req, res) => {
  const found = await staffAssignment(req.params.id, req.staff);
  if (!found) return res.status(404).json({ error: "Assignment not found." });
  const rows = await pool.query(
    `SELECT r.matric_number, r.full_name,
            s.id AS submission_id, s.file_name, s.file_path, s.note, s.submitted_at, s.is_late,
            s.score, s.feedback, s.graded_at, s.ai_score, s.ai_confidence, s.ai_feedback, s.ai_at
       FROM (SELECT DISTINCT ON (matric_number) matric_number, full_name FROM course_roster
              WHERE course_id = $1 AND archived_at IS NULL AND registered_at IS NOT NULL
              ORDER BY matric_number) r
       LEFT JOIN assignment_submissions s ON s.assignment_id = $2 AND s.matric_number = r.matric_number
      ORDER BY r.matric_number`,
    [found.course.id, found.a.id]
  );
  const keys = rows.rows.map((x) => x.file_path).filter(Boolean);
  const urls = keys.length ? await lectureMedia.signedUrls(keys, 3600).catch(() => ({})) : {};
  const briefUrl = found.a.attachment_path ? await lectureMedia.signedUrl(found.a.attachment_path, 3600).catch(() => null) : null;
  res.json({
    assignment: { ...found.a, attachment_url: briefUrl },
    students: rows.rows.map(({ file_path, ...x }) => ({ ...x, fileUrl: file_path ? urls[file_path] || null : null })),
  });
}));

assignmentsRouter.patch("/staff/submissions/:id", ah(async (req, res) => {
  await ensureAssignmentSchema();
  const r = await pool.query(
    `SELECT s.id, a.max_score, a.course_id FROM assignment_submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = $1`,
    [req.params.id]
  );
  const row = r.rows[0];
  if (!row || !(await loadCourseForContentCreation(row.course_id, req.staff))) return res.status(404).json({ error: "Submission not found." });
  const { score, feedback } = req.body || {};
  const sc = score === "" || score === null || score === undefined ? null : Number(score);
  if (sc !== null && (!Number.isFinite(sc) || sc < 0 || (row.max_score !== null && sc > Number(row.max_score)))) {
    return res.status(400).json({ error: `Score must be between 0 and ${row.max_score ?? "the maximum"}.` });
  }
  const u = await pool.query(
    `UPDATE assignment_submissions SET score=$2, feedback=$3, graded_by=$4, graded_at=now() WHERE id=$1 RETURNING id, score, feedback, graded_at`,
    [row.id, sc, feedback || null, req.staff.staffId]
  );
  res.json({ submission: u.rows[0] });
}));

// AI suggestion for one submission. Reads the student's file, marks it against the
// assignment's instructions and rubric, and stores the suggestion in the ai_* columns.
// It never writes `score`: a lecturer approves it with the normal Save, and only that
// saved score counts toward the course result (lib/courseWeights.js assignmentMarks).
const IMAGE_MIME = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp" };
const MAX_INLINE_BYTES = 12 * 1024 * 1024;

assignmentsRouter.post("/staff/submissions/:id/ai-suggest", ah(async (req, res) => {
  await ensureAssignmentSchema();
  const r = await pool.query(
    `SELECT s.id, s.file_path, s.file_name, s.note, a.title, a.instructions, a.rubric, a.max_score, a.course_id
       FROM assignment_submissions s JOIN assignments a ON a.id = s.assignment_id WHERE s.id = $1`,
    [req.params.id]
  );
  const row = r.rows[0];
  if (!row || !(await loadCourseForContentCreation(row.course_id, req.staff))) return res.status(404).json({ error: "Submission not found." });
  const max = Number(row.max_score);
  if (!Number.isFinite(max) || max <= 0) {
    return res.status(400).json({ error: "Set the marks for this assignment first, so the AI knows what to mark out of." });
  }
  const ext = String(row.file_name || "").toLowerCase().split(".").pop();
  let buffer;
  try {
    buffer = await lectureMedia.downloadObject(row.file_path);
  } catch (err) {
    return res.status(err.status || 502).json({ error: "Couldn't open the student's file just now. Try again." });
  }
  let studentText = "";
  const files = [];
  try {
    if (IMAGE_MIME[ext]) {
      if (buffer.length > MAX_INLINE_BYTES) return res.status(400).json({ error: "That picture is too large for AI marking. Mark it by hand." });
      files.push({ mimeType: IMAGE_MIME[ext], base64: buffer.toString("base64") });
    } else if (["txt", "md", "csv", "docx", "pptx", "pdf"].includes(ext)) {
      studentText = (await extractNotesText(buffer, row.file_name).catch(() => "")) || "";
      // A scanned or handwritten PDF has no selectable text: let the model read the pages itself.
      if (ext === "pdf" && studentText.trim().length < 80) {
        if (buffer.length > MAX_INLINE_BYTES) return res.status(400).json({ error: "That scanned PDF is too large for AI marking. Mark it by hand." });
        files.push({ mimeType: "application/pdf", base64: buffer.toString("base64") });
        studentText = "";
      }
    } else {
      return res.status(400).json({ error: `AI marking can't read ${ext ? "." + ext : "this"} files. It reads PDF, Word, PowerPoint, text and pictures. Mark this one by hand.` });
    }
  } catch {
    return res.status(400).json({ error: "Couldn't read that file for AI marking. Mark it by hand." });
  }
  let out;
  try {
    out = await withUsage({ institutionId: req.staff.institutionId, kind: "assignment_grade", refId: row.id }, () =>
      gradeAssignment({
        title: row.title, instructions: row.instructions, rubric: row.rubric, maxPoints: max,
        studentText, studentNote: row.note, files,
      })
    );
  } catch (err) {
    return res.status(err.status || 502).json({ error: err.message || "The AI marker is busy. Try again in a moment." });
  }
  const u = await pool.query(
    `UPDATE assignment_submissions SET ai_score=$2, ai_confidence=$3, ai_feedback=$4, ai_at=now() WHERE id=$1
     RETURNING id, ai_score, ai_confidence, ai_feedback, ai_at`,
    [row.id, out.score, out.confidence, out.feedback]
  );
  res.json({ suggestion: u.rows[0] });
}));

// ---------------- Student ----------------

assignmentsRouter.get("/student/courses/:courseId/assignments", ah(async (req, res) => {
  await ensureAssignmentSchema();
  const course = await enrolledCourse(req.params.courseId, req.student);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    `SELECT a.id, a.title, a.instructions, a.due_at, a.max_score, a.allow_late, a.attachment_path, a.attachment_name, a.created_at,
            s.id AS submission_id, s.file_name, s.note, s.submitted_at, s.is_late, s.score, s.feedback, s.graded_at
       FROM assignments a
       LEFT JOIN assignment_submissions s ON s.assignment_id = a.id AND s.matric_number = $2
      WHERE a.course_id = $1 ORDER BY a.due_at ASC NULLS LAST, a.created_at DESC`,
    [course.id, req.student.matricNumber]
  );
  const out = [];
  for (const { attachment_path, ...a } of rows.rows) {
    out.push({ ...a, attachment_url: attachment_path ? await lectureMedia.signedUrl(attachment_path, 3600).catch(() => null) : null });
  }
  res.json({ assignments: out });
}));

assignmentsRouter.post("/student/assignments/:id/submit", wrapUpload("file"), ah(async (req, res) => {
  await ensureAssignmentSchema();
  const ar = await pool.query("SELECT * FROM assignments WHERE id = $1", [req.params.id]);
  const a = ar.rows[0];
  const course = a && (await enrolledCourse(a.course_id, req.student));
  if (!course) return res.status(404).json({ error: "Assignment not found." });
  if (!req.file) return res.status(400).json({ error: "Choose a file to submit." });
  if (!ALLOWED_EXT.test(req.file.originalname)) {
    return res.status(400).json({ error: "Accepted files: PDF, Word, PowerPoint, Excel, text, zip or an image." });
  }
  const late = !!a.due_at && new Date(a.due_at) < new Date();
  if (late && !a.allow_late) return res.status(400).json({ error: "The deadline has passed and this assignment no longer accepts submissions." });
  const old = await pool.query("SELECT file_path FROM assignment_submissions WHERE assignment_id=$1 AND matric_number=$2", [a.id, req.student.matricNumber]);
  const key = `assignments/${a.course_id}/${a.id}/${req.student.matricNumber.replace(/[^\w-]/g, "_")}-${Date.now()}-${safeName(req.file.originalname)}`;
  await lectureMedia.uploadBuffer(key, req.file.buffer, req.file.mimetype);
  const r = await pool.query(
    `INSERT INTO assignment_submissions (assignment_id, student_id, matric_number, file_path, file_name, note, is_late)
     VALUES ($1,$2,$3,$4,$5,$6,$7)
     ON CONFLICT (assignment_id, matric_number) DO UPDATE
       SET file_path=EXCLUDED.file_path, file_name=EXCLUDED.file_name, note=EXCLUDED.note,
           submitted_at=now(), is_late=EXCLUDED.is_late, score=NULL, feedback=NULL, graded_at=NULL, graded_by=NULL
     RETURNING id, file_name, note, submitted_at, is_late`,
    [a.id, req.student.studentId, req.student.matricNumber, key, safeName(req.file.originalname), (req.body?.note || "").slice(0, 500) || null, late]
  );
  if (old.rows[0]?.file_path) await lectureMedia.removeObject(old.rows[0].file_path).catch(() => {});
  res.status(201).json({ submission: r.rows[0] });
}));
