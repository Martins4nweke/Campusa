// Courses/modules and co-teaching (see DECISIONS.md "Co-invigilation &
// course scoping" and "Co-teaching"). A course has exactly one
// coordinator — whoever created it — and only that coordinator can
// invite/remove people from the course (at either the 'invigilator' or
// 'co_lecturer' role) or manage the roster. Creating modules/exams is
// open to co_lecturers too (not coordinator-only) — see
// loadCourseForContentCreation — but editing/deleting an existing one is
// gated to the coordinator or that specific item's own creator (see
// loadOwnedOrCoordinatedModule and the equivalents in builder.js/
// lectures.js). Everyone on a course, at any role, can see the full
// membership list here.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireExaminer } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadCoordinatedCourse, loadAccessibleCourse, loadCourseForContentCreation, loadOwnedOrCoordinatedModule } from "../lib/courseAccess.js";
import { parseTableFile } from "../lib/parseTable.js";

export const coursesRouter = Router();
coursesRouter.use(requireExaminer);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

// Every course the examiner can see: ones they coordinate, plus ones
// they've been invited onto at either role. `role` tells the client
// which of the three tiers this is — 'coordinator', 'co_lecturer', or
// 'invigilator' — since each sees different UI (full management vs.
// "add your own lectures/quizzes" vs. a read-only membership list).
coursesRouter.get("/examiner/courses", ah(async (req, res) => {
  const rows = await pool.query(
    `SELECT c.*, ex.full_name AS coordinator_name,
       CASE WHEN c.coordinator_id = $2 THEN 'coordinator' ELSE ci.role END AS role
     FROM courses c
     JOIN examiners ex ON ex.id = c.coordinator_id
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.examiner_id = $2
     WHERE c.institution_id = $1
       AND (c.coordinator_id = $2 OR ci.examiner_id = $2)
     ORDER BY c.created_at DESC`,
    [req.examiner.institutionId, req.examiner.examinerId]
  );
  res.json({ courses: rows.rows });
}));

coursesRouter.post("/examiner/courses", ah(async (req, res) => {
  const { code, title } = req.body;
  if (!code || !title) return res.status(400).json({ error: "code and title are required." });
  try {
    const result = await pool.query(
      `INSERT INTO courses (institution_id, code, title, coordinator_id)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [req.examiner.institutionId, code.trim().toUpperCase(), title.trim(), req.examiner.examinerId]
    );
    res.status(201).json({ course: { ...result.rows[0], role: "coordinator" } });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `Course code "${code}" is already in use.` });
    throw err;
  }
}));

// Update editable course fields — currently just ca_weight_percent (see
// DECISIONS.md "Continuous assessment"). Coordinator-only, same tier as
// everything else that changes a course's configuration.
coursesRouter.patch("/examiner/courses/:courseId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const { caWeightPercent } = req.body;
  if (caWeightPercent === undefined) {
    return res.status(400).json({ error: "No editable fields given." });
  }
  const n = Number(caWeightPercent);
  if (!Number.isFinite(n) || n < 0 || n > 100) {
    return res.status(400).json({ error: "caWeightPercent must be a number between 0 and 100." });
  }
  const result = await pool.query(
    "UPDATE courses SET ca_weight_percent = $1 WHERE id = $2 RETURNING *",
    [n, course.id]
  );
  res.json({ course: result.rows[0] });
}));

// ---- Roster (per-course — see DECISIONS.md "Continuous assessment") -----
// One roster per course, shared by every CA and the main exam under it.
// VIEWING is coordinator-or-co_lecturer (see DECISIONS.md "Co-teaching:
// roster is viewable by co-lecturers") — a co-lecturer delivering
// lectures and grading CA quizzes for this exact roster has a real
// reason to see who's on it, same as loadCourseForContentCreation's
// other uses. Uploading/editing the roster stays coordinator-only
// (below) — that's an administrative, accountability-bearing action,
// unchanged from before co-teaching.
coursesRouter.get("/examiner/courses/:courseId/roster", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = $1 ORDER BY full_name",
    [course.id]
  );
  res.json({ course, roster: rows.rows });
}));

// Accepts a CSV or Excel (.xlsx/.xls) file — see lib/parseTable.js.
// Expected columns: matric_number, full_name, email, extra_minutes.
// Upserts by (course_id, matric_number) so re-uploading a corrected file
// updates rather than duplicates.
coursesRouter.post("/examiner/courses/:courseId/roster/import", upload.single("file"), ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  if (!req.file) return res.status(400).json({ error: "Attach a CSV or Excel file as 'file'." });

  let rows;
  try {
    rows = parseTableFile(req.file.buffer, req.file.originalname);
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }

  // Case-insensitive header lookup — a row's keys may come back as
  // "Matric_Number" or "MATRIC NUMBER" depending on how the sheet was
  // authored, so match loosely rather than requiring an exact header.
  const getField = (row, ...names) => {
    const keys = Object.keys(row);
    for (const name of names) {
      const key = keys.find((k) => k.trim().toLowerCase().replace(/[\s_]+/g, "_") === name);
      if (key !== undefined && row[key] !== undefined && row[key] !== "") return row[key];
    }
    return undefined;
  };

  let imported = 0;
  let skipped = 0;
  for (const row of rows) {
    const matric = String(getField(row, "matric_number", "matric") || "").trim().toUpperCase();
    const fullName = String(getField(row, "full_name", "name") || "").trim();
    if (!matric || !fullName) {
      skipped++;
      continue;
    }
    const email = String(getField(row, "email") || "").trim() || null;
    const extraMinutes = Number.parseInt(getField(row, "extra_minutes"), 10) || 0;

    await pool.query(
      `INSERT INTO course_roster (course_id, matric_number, full_name, email, extra_minutes)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (course_id, matric_number)
       DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email,
                      extra_minutes = EXCLUDED.extra_minutes`,
      [course.id, matric, fullName, email, extraMinutes]
    );
    imported++;
  }

  res.json({ imported, skipped, total: rows.length });
}));

// ---- Modules -------------------------------------------------------------
// Viewable by anyone with access to the course (needed for the builder's
// module picker to make sense to... well, actually only a coordinator
// ever sees the builder, but listing modules is harmless either way).

coursesRouter.get("/examiner/courses/:courseId/modules", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query("SELECT * FROM modules WHERE course_id = $1 ORDER BY title", [course.id]);
  res.json({ course, modules: rows.rows });
}));

// Creating a topic (module) is a co-teaching write, not coordinator-only
// — any co-lecturer can add their own topics, same as the coordinator.
// See loadCourseForContentCreation in courseAccess.js.
coursesRouter.post("/examiner/courses/:courseId/modules", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const { title } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: "title is required." });
  try {
    const result = await pool.query(
      "INSERT INTO modules (course_id, title, created_by) VALUES ($1,$2,$3) RETURNING *",
      [course.id, title.trim(), req.examiner.examinerId]
    );
    res.status(201).json({ module: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `A module named "${title}" already exists on this course.` });
    throw err;
  }
}));

// Rename/delete a topic — coordinator (any module) or the co-lecturer
// who created it (their own only). See loadOwnedOrCoordinatedModule.
coursesRouter.patch("/examiner/courses/:courseId/modules/:moduleId", ah(async (req, res) => {
  const module_ = await loadOwnedOrCoordinatedModule(req.params.moduleId, req.examiner);
  if (!module_ || module_.course_id !== req.params.courseId) return res.status(404).json({ error: "Module not found." });
  const { title } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: "title is required." });
  try {
    const result = await pool.query("UPDATE modules SET title = $1 WHERE id = $2 RETURNING *", [title.trim(), module_.id]);
    res.json({ module: result.rows[0] });
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `A module named "${title}" already exists on this course.` });
    throw err;
  }
}));

coursesRouter.delete("/examiner/courses/:courseId/modules/:moduleId", ah(async (req, res) => {
  const module_ = await loadOwnedOrCoordinatedModule(req.params.moduleId, req.examiner);
  if (!module_ || module_.course_id !== req.params.courseId) return res.status(404).json({ error: "Module not found." });
  await pool.query("DELETE FROM modules WHERE id = $1", [module_.id]);
  res.json({ ok: true });
}));

// ---- Co-invigilators -------------------------------------------------------

coursesRouter.get("/examiner/courses/:courseId/invigilators", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const rows = await pool.query(
    `SELECT ci.id, ci.added_at, ci.role, ex.id AS examiner_id, ex.full_name, ex.email
     FROM course_invigilators ci
     JOIN examiners ex ON ex.id = ci.examiner_id
     WHERE ci.course_id = $1
     ORDER BY ex.full_name`,
    [course.id]
  );
  res.json({ course, invigilators: rows.rows });
}));

// Invites an EXISTING examiner account at the same institution by
// email — deliberately not a general user invite/signup flow. This
// mirrors how the platform already works (examiner accounts are
// provisioned by the institution, not self-registered), and it's what
// "only who the coordinator added" means in practice: you can't add
// someone who isn't already a verified examiner here.
//
// `role` picks the tier being invited at — 'invigilator' (default,
// monitor + chat only) or 'co_lecturer' (full create rights over their
// own content — see DECISIONS.md "Co-teaching"). Only the coordinator
// can invite at either role — a co_lecturer cannot invite others, even
// other co-lecturers, matching the decision that membership stays
// coordinator-controlled.
coursesRouter.post("/examiner/courses/:courseId/invigilators", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const email = (req.body?.email || "").trim().toLowerCase();
  if (!email) return res.status(400).json({ error: "email is required." });
  const role = req.body?.role === "co_lecturer" ? "co_lecturer" : "invigilator";

  const examinerRes = await pool.query(
    "SELECT id, full_name, email FROM examiners WHERE institution_id = $1 AND lower(email) = $2",
    [req.examiner.institutionId, email]
  );
  if (examinerRes.rowCount === 0) {
    return res.status(404).json({ error: "No examiner account with that email at your institution. They need an existing account first." });
  }
  const invitee = examinerRes.rows[0];
  if (invitee.id === course.coordinator_id) {
    return res.status(400).json({ error: "That's you — you're already the coordinator of this course." });
  }

  try {
    await pool.query(
      "INSERT INTO course_invigilators (course_id, examiner_id, added_by, role) VALUES ($1,$2,$3,$4)",
      [course.id, invitee.id, req.examiner.examinerId, role]
    );
  } catch (err) {
    if (err.code === "23505") return res.status(409).json({ error: `${invitee.full_name} is already on this course.` });
    throw err;
  }
  res.status(201).json({ invigilator: { examiner_id: invitee.id, full_name: invitee.full_name, email: invitee.email, role } });
}));

// Change an existing member between invigilator/co_lecturer without a
// remove-then-re-add round trip (which would also churn added_at/added_by).
// Coordinator-only, same tier as inviting.
coursesRouter.patch("/examiner/courses/:courseId/invigilators/:examinerId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const role = req.body?.role === "co_lecturer" ? "co_lecturer" : "invigilator";
  const result = await pool.query(
    "UPDATE course_invigilators SET role = $1 WHERE course_id = $2 AND examiner_id = $3 RETURNING *",
    [role, course.id, req.params.examinerId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "That examiner isn't on this course." });
  res.json({ invigilator: result.rows[0] });
}));

coursesRouter.delete("/examiner/courses/:courseId/invigilators/:examinerId", ah(async (req, res) => {
  const course = await loadCoordinatedCourse(req.params.courseId, req.examiner);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const result = await pool.query(
    "DELETE FROM course_invigilators WHERE course_id = $1 AND examiner_id = $2",
    [course.id, req.params.examinerId]
  );
  if (result.rowCount === 0) return res.status(404).json({ error: "That examiner isn't a co-invigilator on this course." });
  res.json({ ok: true });
}));
