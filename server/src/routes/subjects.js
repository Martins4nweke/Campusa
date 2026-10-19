// Subjects for professional programmes (see lib/profProgrammes.js). A subject
// (e.g. Anatomy) belongs to one servicing department. Each academic session it
// has an "offering": the courses linked to it, how its main exam is delivered
// (manual / online / hybrid) and the exam's parts. Programme assessment
// settings (CAT/exam weights, pass mark, floors) are edited here too.
//
// Who may change things: the Institution admin, or the CURRENT head of the
// owning department (for a programme: the head of the programme's department).

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recordActivity } from "../lib/auditLog.js";
import { parseTableFile } from "../lib/parseTable.js";
import { subjectResultsRouter } from "./subjectResults.js";
import { subjectExamRouter } from "./subjectExam.js";
import {
  ensureProfSchema, EXAM_MODES, COMPONENTS, defaultPartsFor, validateParts, validateSettings,
  settingsFromRow, canManageDepartment, loadDepartmentDefaults,
  offeringLocked, lockedProgrammeIds, loadOfferingStudents, syncOfferingCourses,
} from "../lib/profProgrammes.js";

export const subjectsRouter = Router();
subjectsRouter.use(subjectResultsRouter);
subjectsRouter.use(subjectExamRouter);

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const isId = (v) => UUID_RE.test(String(v || ""));
function audit(req, action, entityType, entityId, after) {
  return recordActivity({
    institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId,
    actorRole: req.staff.isInstitutionCoordinator ? "Institution admin" : "Head of department",
    action, entityType, entityId, after,
  });
}
const NOT_YOURS = "Only the Institution admin or the head of the department that owns this subject can change it.";

subjectsRouter.use("/staff/subjects", requireStaff, ah(async (_req, _res, next) => { await ensureProfSchema(); next(); }));
subjectsRouter.use("/staff/subject-offerings", requireStaff, ah(async (_req, _res, next) => { await ensureProfSchema(); next(); }));
subjectsRouter.use("/staff/programmes", requireStaff, ah(async (_req, _res, next) => { await ensureProfSchema(); next(); }));
subjectsRouter.use("/staff/subjects-defaults", requireStaff, ah(async (_req, _res, next) => { await ensureProfSchema(); next(); }));
subjectsRouter.use("/staff/assessment", requireStaff, ah(async (_req, _res, next) => { await ensureProfSchema(); next(); }));

async function departmentsIManage(staff) {
  const r = staff.isInstitutionCoordinator
    ? await pool.query(
        `SELECT d.id, d.name, f.name AS faculty_name FROM departments d JOIN faculties f ON f.id = d.faculty_id
         WHERE d.institution_id = $1 ORDER BY d.name`, [staff.institutionId])
    : await pool.query(
        `SELECT d.id, d.name, f.name AS faculty_name FROM departments d JOIN faculties f ON f.id = d.faculty_id
         WHERE d.institution_id = $1 AND d.head_staff_id = $2 ORDER BY d.name`, [staff.institutionId, staff.staffId]);
  return r.rows;
}

async function loadSubject(id, staff) {
  if (!isId(id)) return null;
  const r = await pool.query(
    `SELECT s.*, d.name AS department_name FROM subjects s JOIN departments d ON d.id = s.department_id
     WHERE s.id = $1 AND s.institution_id = $2`, [id, staff.institutionId]);
  return r.rows[0] || null;
}

async function loadOffering(id, staff) {
  if (!isId(id)) return null;
  const r = await pool.query(
    `SELECT o.*, s.department_id, s.code AS subject_code, s.name AS subject_name, s.archived_at
     FROM subject_offerings o JOIN subjects s ON s.id = o.subject_id
     WHERE o.id = $1 AND o.institution_id = $2`, [id, staff.institutionId]);
  return r.rows[0] || null;
}

const partOut = (p) => ({
  id: p.id, name: p.name, mode: p.mode, maxScore: Number(p.max_score), weightPercent: Number(p.weight_percent),
  minPercent: p.min_percent === null ? null : Number(p.min_percent), examId: p.exam_id, component: p.component,
});

async function offeringDetail(offeringId) {
  const [o, parts, courses, scores] = await Promise.all([
    pool.query(
      `SELECT o.*, a.name AS session_name FROM subject_offerings o
       JOIN academic_sessions a ON a.id = o.academic_session_id WHERE o.id = $1`, [offeringId]),
    pool.query("SELECT * FROM subject_exam_parts WHERE offering_id = $1 ORDER BY component, position, name", [offeringId]),
    pool.query(
      `SELECT c.id, c.code, c.title, c.level, c.term, c.credit_units, c.programme_id, p.name AS programme_name,
              d.name AS department_name
       FROM subject_offering_courses soc JOIN courses c ON c.id = soc.course_id
       LEFT JOIN programmes p ON p.id = c.programme_id LEFT JOIN departments d ON d.id = c.department_id
       WHERE soc.offering_id = $1 ORDER BY c.code`, [offeringId]),
    pool.query("SELECT count(*)::int AS n FROM subject_scores WHERE offering_id = $1 AND score IS NOT NULL", [offeringId]),
  ]);
  const row = o.rows[0];
  // An offering made before CATs had parts (or by a script) gets its starting CAT part the first time it is read.
  if (!parts.rows.some((p) => p.component === "cat")) {
    const c = await pool.connect();
    try { await insertParts(c, offeringId, defaultPartsFor(row.cat_mode || "manual", "cat"), "cat"); } finally { c.release(); }
    parts.rows = (await pool.query("SELECT * FROM subject_exam_parts WHERE offering_id = $1 ORDER BY component, position, name", [offeringId])).rows;
  }
  return {
    id: row.id, subjectId: row.subject_id, academicSessionId: row.academic_session_id, sessionName: row.session_name,
    term: row.term, examMode: row.exam_mode, catMode: row.cat_mode,
    catWeightOverride: row.cat_weight_override === null ? null : Number(row.cat_weight_override),
    scoresEntered: scores.rows[0].n,
    parts: parts.rows.filter((p) => p.component === "main").map(partOut),
    catParts: parts.rows.filter((p) => p.component === "cat").map(partOut),
    courses: courses.rows.map((c) => ({
      id: c.id, code: c.code, title: c.title, level: c.level, term: c.term, creditUnits: c.credit_units === null ? null : Number(c.credit_units),
      programmeId: c.programme_id, programmeName: c.programme_name, departmentName: c.department_name,
    })),
  };
}

async function insertParts(client, offeringId, parts, component = "main") {
  let pos = 1;
  for (const p of parts) {
    await client.query(
      `INSERT INTO subject_exam_parts (offering_id, position, name, mode, max_score, weight_percent, min_percent, exam_id, component)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [offeringId, pos++, p.name, p.mode, p.maxScore, p.weightPercent, p.minPercent, p.examId || null, component]);
  }
}

// ---------- subjects ----------

subjectsRouter.get("/staff/subjects", ah(async (req, res) => {
  const mine = await departmentsIManage(req.staff);
  if (!mine.length) return res.json({ subjects: [], departments: [] });
  const r = await pool.query(
    `SELECT s.id, s.code, s.name, s.department_id, d.name AS department_name, s.archived_at,
            (SELECT count(*)::int FROM subject_offerings o WHERE o.subject_id = s.id) AS offerings
     FROM subjects s JOIN departments d ON d.id = s.department_id
     WHERE s.institution_id = $1 AND s.department_id = ANY($2) ORDER BY s.code`,
    [req.staff.institutionId, mine.map((d) => d.id)]);
  res.json({
    subjects: r.rows.map((s) => ({
      id: s.id, code: s.code, name: s.name, departmentId: s.department_id, departmentName: s.department_name,
      archived: !!s.archived_at, offerings: s.offerings,
    })),
    departments: mine.map((d) => ({ id: d.id, name: d.name, facultyName: d.faculty_name })),
  });
}));

subjectsRouter.post("/staff/subjects", ah(async (req, res) => {
  const { departmentId } = req.body || {};
  const code = String(req.body?.code || "").trim().toUpperCase().slice(0, 30);
  const name = String(req.body?.name || "").trim().slice(0, 120);
  if (!isId(departmentId)) return res.status(400).json({ error: "Choose the department that owns this subject." });
  if (!code || !name) return res.status(400).json({ error: "A subject needs a code and a name." });
  const dep = await pool.query("SELECT id FROM departments WHERE id = $1 AND institution_id = $2", [departmentId, req.staff.institutionId]);
  if (!dep.rowCount) return res.status(404).json({ error: "Department not found." });
  if (!(await canManageDepartment(req.staff, departmentId))) return res.status(403).json({ error: NOT_YOURS });
  const dup = await pool.query("SELECT 1 FROM subjects WHERE institution_id = $1 AND code = $2", [req.staff.institutionId, code]);
  if (dup.rowCount) return res.status(409).json({ error: `A subject with the code ${code} already exists.` });
  const ins = await pool.query(
    `INSERT INTO subjects (institution_id, department_id, code, name, created_by) VALUES ($1,$2,$3,$4,$5) RETURNING id`,
    [req.staff.institutionId, departmentId, code, name, req.staff.staffId]);
  await audit(req, "subject.created", "subject", ins.rows[0].id, { code, name, departmentId });
  res.status(201).json({ id: ins.rows[0].id });
}));

subjectsRouter.get("/staff/subjects/:id", ah(async (req, res) => {
  const s = await loadSubject(req.params.id, req.staff);
  if (!s) return res.status(404).json({ error: "Subject not found." });
  if (!(await canManageDepartment(req.staff, s.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const offs = await pool.query("SELECT id FROM subject_offerings WHERE subject_id = $1 ORDER BY created_at DESC", [s.id]);
  const offerings = [];
  for (const o of offs.rows) offerings.push(await offeringDetail(o.id));
  const sessions = await pool.query(
    "SELECT id, name, is_current FROM academic_sessions WHERE institution_id = $1 ORDER BY created_at DESC", [req.staff.institutionId]);
  res.json({
    subject: { id: s.id, code: s.code, name: s.name, departmentId: s.department_id, departmentName: s.department_name, archived: !!s.archived_at },
    offerings,
    sessions: sessions.rows.map((x) => ({ id: x.id, name: x.name, isCurrent: x.is_current })),
  });
}));

subjectsRouter.patch("/staff/subjects/:id", ah(async (req, res) => {
  const s = await loadSubject(req.params.id, req.staff);
  if (!s) return res.status(404).json({ error: "Subject not found." });
  if (!(await canManageDepartment(req.staff, s.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const name = req.body?.name === undefined ? s.name : String(req.body.name).trim().slice(0, 120);
  if (!name) return res.status(400).json({ error: "The subject needs a name." });
  const archived = req.body?.archived === undefined ? !!s.archived_at : !!req.body.archived;
  await pool.query("UPDATE subjects SET name = $2, archived_at = $3 WHERE id = $1", [s.id, name, archived ? (s.archived_at || new Date()) : null]);
  res.json({ ok: true });
}));

// ---------- offerings ----------

subjectsRouter.post("/staff/subjects/:id/offerings", ah(async (req, res) => {
  const s = await loadSubject(req.params.id, req.staff);
  if (!s) return res.status(404).json({ error: "Subject not found." });
  if (!(await canManageDepartment(req.staff, s.department_id))) return res.status(403).json({ error: NOT_YOURS });
  if (s.archived_at) return res.status(409).json({ error: "This subject is archived." });
  const { academicSessionId } = req.body || {};
  const dflt = await loadDepartmentDefaults(s.department_id);
  const examMode = EXAM_MODES.includes(req.body?.examMode) ? req.body.examMode : dflt.examMode;
  const catMode = EXAM_MODES.includes(req.body?.catMode) ? req.body.catMode : dflt.catMode;
  const term = req.body?.term ? String(req.body.term).slice(0, 30) : null;
  if (!isId(academicSessionId)) return res.status(400).json({ error: "Choose the academic session." });
  const sess = await pool.query("SELECT id FROM academic_sessions WHERE id = $1 AND institution_id = $2", [academicSessionId, req.staff.institutionId]);
  if (!sess.rowCount) return res.status(404).json({ error: "Academic session not found." });
  const dup = await pool.query("SELECT 1 FROM subject_offerings WHERE subject_id = $1 AND academic_session_id = $2", [s.id, academicSessionId]);
  if (dup.rowCount) return res.status(409).json({ error: "This subject already has an offering for that session." });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const ins = await client.query(
      `INSERT INTO subject_offerings (subject_id, institution_id, academic_session_id, term, exam_mode, cat_mode, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
      [s.id, req.staff.institutionId, academicSessionId, term, examMode, catMode, req.staff.staffId]);
    await insertParts(client, ins.rows[0].id, defaultPartsFor(examMode, "main"), "main");
    await insertParts(client, ins.rows[0].id, defaultPartsFor(catMode, "cat"), "cat");
    await client.query("COMMIT");
    res.status(201).json({ id: ins.rows[0].id });
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
}));

subjectsRouter.patch("/staff/subject-offerings/:id", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const body = req.body || {};
  let examMode = o.exam_mode;
  if (body.examMode !== undefined) {
    if (!EXAM_MODES.includes(body.examMode)) return res.status(400).json({ error: "The exam mode must be manual, online or hybrid." });
    examMode = body.examMode;
  }
  let catMode = o.cat_mode;
  if (body.catMode !== undefined) {
    if (!EXAM_MODES.includes(body.catMode)) return res.status(400).json({ error: "The CAT mode must be manual, online or hybrid." });
    catMode = body.catMode;
  }
  let override = o.cat_weight_override;
  if (body.catWeightOverride !== undefined) {
    if (body.catWeightOverride === null || body.catWeightOverride === "") override = null;
    else {
      const n = Number(body.catWeightOverride);
      if (!Number.isFinite(n) || n < 0 || n > 100) return res.status(400).json({ error: "The CAT weight must be between 0 and 100." });
      override = n;
    }
  }
  const term = body.term === undefined ? o.term : (body.term ? String(body.term).slice(0, 30) : null);
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (examMode !== o.exam_mode) {
      const sc = await client.query("SELECT 1 FROM subject_scores WHERE offering_id = $1 AND score IS NOT NULL LIMIT 1", [o.id]);
      if (sc.rowCount) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Scores are already entered, so the exam mode can no longer change." }); }
      await client.query("DELETE FROM subject_exam_parts WHERE offering_id = $1 AND component = 'main'", [o.id]);
      await insertParts(client, o.id, defaultPartsFor(examMode, "main"), "main");
    }
    if (catMode !== o.cat_mode) {
      await client.query("DELETE FROM subject_exam_parts WHERE offering_id = $1 AND component = 'cat'", [o.id]);
      await insertParts(client, o.id, defaultPartsFor(catMode, "cat"), "cat");
    }
    await client.query("UPDATE subject_offerings SET exam_mode = $2, cat_mode = $3, cat_weight_override = $4, term = $5 WHERE id = $1", [o.id, examMode, catMode, override, term]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  res.json({ offering: await offeringDetail(o.id) });
}));

subjectsRouter.delete("/staff/subject-offerings/:id", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const sc = await pool.query("SELECT 1 FROM subject_scores WHERE offering_id = $1 LIMIT 1", [o.id]);
  if (sc.rowCount) return res.status(409).json({ error: "Scores are already entered for this offering, so it cannot be deleted." });
  await pool.query("DELETE FROM subject_offerings WHERE id = $1", [o.id]);
  res.json({ ok: true });
}));

// Replace the exam's parts (Written / Practical / OSCE ...). Only before any score is entered.
subjectsRouter.put("/staff/subject-offerings/:id/parts", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const component = COMPONENTS.includes(req.body?.component) ? req.body.component : "main";
  const v = validateParts(req.body?.parts, component === "cat" ? o.cat_mode : o.exam_mode, component === "cat" ? "CAT" : "exam");
  if (v.error) return res.status(400).json({ error: v.error });
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (component === "main") {
      const sc = await client.query("SELECT 1 FROM subject_scores WHERE offering_id = $1 AND score IS NOT NULL LIMIT 1", [o.id]);
      if (sc.rowCount) { await client.query("ROLLBACK"); return res.status(409).json({ error: "Scores are already entered, so the exam parts can no longer change." }); }
    }
    await client.query("DELETE FROM subject_exam_parts WHERE offering_id = $1 AND component = $2", [o.id, component]);
    await insertParts(client, o.id, v.parts, component);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  res.json({ offering: await offeringDetail(o.id) });
}));

// Replace the courses linked to this offering. A course must belong to the same
// academic session and sit in at most one subject offering.
subjectsRouter.put("/staff/subject-offerings/:id/courses", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const ids = [...new Set((Array.isArray(req.body?.courseIds) ? req.body.courseIds : []).filter(isId))];
  if (ids.length) {
    const found = await pool.query(
      "SELECT id, code, academic_session_id FROM courses WHERE id = ANY($1) AND institution_id = $2", [ids, req.staff.institutionId]);
    if (found.rowCount !== ids.length) return res.status(404).json({ error: "One of the courses was not found." });
    const wrong = found.rows.find((c) => c.academic_session_id !== o.academic_session_id);
    if (wrong) return res.status(409).json({ error: `${wrong.code} belongs to a different academic session than this offering.` });
    const taken = await pool.query(
      `SELECT c.code, s.code AS subject_code FROM subject_offering_courses soc
       JOIN courses c ON c.id = soc.course_id JOIN subject_offerings o2 ON o2.id = soc.offering_id
       JOIN subjects s ON s.id = o2.subject_id
       WHERE soc.course_id = ANY($1) AND soc.offering_id <> $2`, [ids, o.id]);
    if (taken.rowCount) return res.status(409).json({ error: `${taken.rows[0].code} is already linked to subject ${taken.rows[0].subject_code}.` });
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("DELETE FROM subject_offering_courses WHERE offering_id = $1", [o.id]);
    for (const id of ids) await client.query("INSERT INTO subject_offering_courses (offering_id, course_id) VALUES ($1,$2)", [o.id, id]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  res.json({ offering: await offeringDetail(o.id) });
}));

// Courses that can be linked to this offering (same session, not in another subject).
subjectsRouter.get("/staff/subject-offerings/:id/available-courses", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const r = await pool.query(
    `SELECT c.id, c.code, c.title, c.level, c.term, p.name AS programme_name, d.name AS department_name
     FROM courses c LEFT JOIN programmes p ON p.id = c.programme_id LEFT JOIN departments d ON d.id = c.department_id
     WHERE c.institution_id = $1 AND c.academic_session_id = $2 AND c.archived_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM subject_offering_courses soc WHERE soc.course_id = c.id AND soc.offering_id <> $3)
     ORDER BY c.code`, [req.staff.institutionId, o.academic_session_id, o.id]);
  res.json({ courses: r.rows.map((c) => ({ id: c.id, code: c.code, title: c.title, level: c.level, term: c.term, programmeName: c.programme_name, departmentName: c.department_name })) });
}));

// Roll the offering forward to another session: same mode, weights and parts, and
// the courses that exist in the new session with the same code.
subjectsRouter.post("/staff/subject-offerings/:id/copy-forward", ah(async (req, res) => {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) return res.status(404).json({ error: "Offering not found." });
  if (!(await canManageDepartment(req.staff, o.department_id))) return res.status(403).json({ error: NOT_YOURS });
  const toId = req.body?.toAcademicSessionId;
  if (!isId(toId)) return res.status(400).json({ error: "Choose the session to copy into." });
  if (toId === o.academic_session_id) return res.status(400).json({ error: "Choose a different session." });
  const sess = await pool.query("SELECT id FROM academic_sessions WHERE id = $1 AND institution_id = $2", [toId, req.staff.institutionId]);
  if (!sess.rowCount) return res.status(404).json({ error: "Academic session not found." });
  const dup = await pool.query("SELECT 1 FROM subject_offerings WHERE subject_id = $1 AND academic_session_id = $2", [o.subject_id, toId]);
  if (dup.rowCount) return res.status(409).json({ error: "This subject already has an offering for that session." });
  const parts = await pool.query("SELECT * FROM subject_exam_parts WHERE offering_id = $1 ORDER BY position", [o.id]);
  const oldCourses = await pool.query(
    "SELECT c.code FROM subject_offering_courses soc JOIN courses c ON c.id = soc.course_id WHERE soc.offering_id = $1", [o.id]);
  const client = await pool.connect();
  const linked = [];
  const missing = [];
  let newId;
  try {
    await client.query("BEGIN");
    const ins = await client.query(
      `INSERT INTO subject_offerings (subject_id, institution_id, academic_session_id, term, exam_mode, cat_mode, cat_weight_override, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING id`,
      [o.subject_id, o.institution_id, toId, o.term, o.exam_mode, o.cat_mode, o.cat_weight_override, req.staff.staffId]);
    newId = ins.rows[0].id;
    for (const component of COMPONENTS) {
      await insertParts(client, newId, parts.rows.filter((p) => p.component === component).map((p) => ({
        name: p.name, mode: p.mode, maxScore: Number(p.max_score), weightPercent: Number(p.weight_percent),
        minPercent: p.min_percent === null ? null : Number(p.min_percent), examId: null,
      })), component);
    }
    for (const oc of oldCourses.rows) {
      const c = await client.query(
        `SELECT c.id FROM courses c WHERE c.institution_id = $1 AND c.academic_session_id = $2 AND c.code = $3
           AND NOT EXISTS (SELECT 1 FROM subject_offering_courses soc WHERE soc.course_id = c.id)`,
        [req.staff.institutionId, toId, oc.code]);
      if (c.rowCount) {
        await client.query("INSERT INTO subject_offering_courses (offering_id, course_id) VALUES ($1,$2)", [newId, c.rows[0].id]);
        linked.push(oc.code);
      } else missing.push(oc.code);
    }
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  res.status(201).json({ id: newId, linked, missing });
}));

// ---------- department delivery defaults ----------
// How the department normally delivers CATs and main exams. A department that does everything
// offline picks manual / manual: Varsitor then only enters, computes and carries the results.

subjectsRouter.get("/staff/subjects-defaults/:departmentId", ah(async (req, res) => {
  const dep = isId(req.params.departmentId)
    ? (await pool.query("SELECT id, name FROM departments WHERE id = $1 AND institution_id = $2", [req.params.departmentId, req.staff.institutionId])).rows[0]
    : null;
  if (!dep) return res.status(404).json({ error: "Department not found." });
  if (!(await canManageDepartment(req.staff, dep.id))) return res.status(403).json({ error: NOT_YOURS });
  res.json({ departmentId: dep.id, ...(await loadDepartmentDefaults(dep.id)) });
}));

subjectsRouter.put("/staff/subjects-defaults/:departmentId", ah(async (req, res) => {
  const dep = isId(req.params.departmentId)
    ? (await pool.query("SELECT id, name FROM departments WHERE id = $1 AND institution_id = $2", [req.params.departmentId, req.staff.institutionId])).rows[0]
    : null;
  if (!dep) return res.status(404).json({ error: "Department not found." });
  if (!(await canManageDepartment(req.staff, dep.id))) return res.status(403).json({ error: NOT_YOURS });
  const { catMode, examMode } = req.body || {};
  if (!EXAM_MODES.includes(catMode) || !EXAM_MODES.includes(examMode)) return res.status(400).json({ error: "Choose manual, online or hybrid for both the CAT and the main exam." });
  await pool.query(
    `INSERT INTO department_assessment_defaults (department_id, cat_mode, exam_mode, updated_by, updated_at) VALUES ($1,$2,$3,$4, now())
     ON CONFLICT (department_id) DO UPDATE SET cat_mode = EXCLUDED.cat_mode, exam_mode = EXCLUDED.exam_mode, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [dep.id, catMode, examMode, req.staff.staffId]);
  res.json({ departmentId: dep.id, catMode, examMode });
}));

// ---------- programme assessment settings ----------

async function loadProgramme(id, staff) {
  if (!isId(id)) return null;
  const r = await pool.query("SELECT * FROM programmes WHERE id = $1 AND institution_id = $2", [id, staff.institutionId]);
  return r.rows[0] || null;
}

subjectsRouter.get("/staff/assessment/programmes", ah(async (req, res) => {
  const deps = await departmentsIManage(req.staff);
  if (!deps.length) return res.json({ programmes: [] });
  const r = await pool.query(
    `SELECT p.*, d.name AS department_name, s.cat_weight, s.subject_pass_mark, s.course_floor, s.exam_min_percent,
            s.cat_min_percent, s.distinction_mark, s.promo_max_failed_subjects, s.promo_block_incomplete,
            s.promo_require_final, s.promo_max_resit_courses, (s.programme_id IS NOT NULL) AS has_settings
     FROM programmes p JOIN departments d ON d.id = p.department_id
     LEFT JOIN programme_assessment_settings s ON s.programme_id = p.id
     WHERE p.institution_id = $1 AND p.department_id = ANY($2) ORDER BY p.name`,
    [req.staff.institutionId, deps.map((d) => d.id)]);
  res.json({
    programmes: r.rows.map((p) => ({
      ...settingsFromRow(p, p.has_settings ? p : null), name: p.name, departmentId: p.department_id, departmentName: p.department_name,
    })),
  });
}));

subjectsRouter.get("/staff/programmes/:id/assessment", ah(async (req, res) => {
  const p = await loadProgramme(req.params.id, req.staff);
  if (!p) return res.status(404).json({ error: "Programme not found." });
  if (!(await canManageDepartment(req.staff, p.department_id))) return res.status(403).json({ error: "Only the Institution admin or this programme's head of department can see these settings." });
  const s = await pool.query("SELECT * FROM programme_assessment_settings WHERE programme_id = $1", [p.id]);
  res.json({ settings: settingsFromRow(p, s.rows[0] || null), name: p.name });
}));

subjectsRouter.put("/staff/programmes/:id/assessment", ah(async (req, res) => {
  const p = await loadProgramme(req.params.id, req.staff);
  if (!p) return res.status(404).json({ error: "Programme not found." });
  if (!(await canManageDepartment(req.staff, p.department_id))) return res.status(403).json({ error: "Only the Institution admin or this programme's head of department can change these settings." });
  const v = validateSettings(req.body);
  if (v.error) return res.status(400).json({ error: v.error });
  const cur = await pool.query("SELECT * FROM programme_assessment_settings WHERE programme_id = $1", [p.id]);
  const merged = settingsFromRow(p, cur.rows[0] || null);
  const next = {
    scheme: v.values.scheme === undefined ? merged.scheme : v.values.scheme,
    catWeight: v.values.catWeight === null ? merged.catWeight : v.values.catWeight,
  };
  for (const k of ["subjectPassMark", "courseFloor", "examMinPercent", "catMinPercent", "distinctionMark", "promoMaxFailedSubjects", "promoBlockIncomplete", "promoRequireFinal", "promoMaxResitCourses"]) {
    next[k] = v.values[k] === undefined ? merged[k] : v.values[k];
  }
  if (next.catWeight === undefined) next.catWeight = merged.catWeight;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query("UPDATE programmes SET assessment_scheme = $2 WHERE id = $1", [p.id, next.scheme]);
    await client.query(
      `INSERT INTO programme_assessment_settings
         (programme_id, cat_weight, subject_pass_mark, course_floor, exam_min_percent, cat_min_percent, distinction_mark, updated_by, updated_at,
          promo_max_failed_subjects, promo_block_incomplete, promo_require_final, promo_max_resit_courses)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now(), $9,$10,$11,$12)
       ON CONFLICT (programme_id) DO UPDATE SET cat_weight = EXCLUDED.cat_weight, subject_pass_mark = EXCLUDED.subject_pass_mark,
         course_floor = EXCLUDED.course_floor, exam_min_percent = EXCLUDED.exam_min_percent, cat_min_percent = EXCLUDED.cat_min_percent,
         distinction_mark = EXCLUDED.distinction_mark, updated_by = EXCLUDED.updated_by, updated_at = now(),
         promo_max_failed_subjects = EXCLUDED.promo_max_failed_subjects, promo_block_incomplete = EXCLUDED.promo_block_incomplete,
         promo_require_final = EXCLUDED.promo_require_final, promo_max_resit_courses = EXCLUDED.promo_max_resit_courses`,
      [p.id, next.catWeight, next.subjectPassMark, next.courseFloor, next.examMinPercent, next.catMinPercent, next.distinctionMark, req.staff.staffId,
       next.promoMaxFailedSubjects, next.promoBlockIncomplete, next.promoRequireFinal, next.promoMaxResitCourses]);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
  }
  await audit(req, "programme.assessment_settings_changed", "programme", p.id, next);
  res.json({ settings: { ...next, examWeight: 100 - next.catWeight, programmeId: p.id } });
}));

// ---------- score entry (manual parts) ----------
// Main exam scores belong to the subject (one per student) and are entered by the owning department's head.
// CAT scores belong to a COURSE (each course keeps its own CAT): the course's lecturer, the owning head or the
// Institution admin enters them, for the students on that course's roster.

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function loadScorePart(offeringId, partId) {
  if (!isId(partId)) return null;
  const r = await pool.query("SELECT * FROM subject_exam_parts WHERE id = $1 AND offering_id = $2", [partId, offeringId]);
  return r.rows[0] || null;
}

async function isCourseLecturer(staff, courseId) {
  const r = await pool.query(
    `SELECT 1 FROM courses c WHERE c.id = $1 AND c.institution_id = $3 AND (
       c.coordinator_id = $2 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2 AND ci.role = 'co_lecturer')) LIMIT 1`,
    [courseId, staff.staffId, staff.institutionId]);
  return r.rowCount > 0;
}

// Resolves offering, part and (for a CAT part) course, and checks who may enter. Sends the error itself.
async function scoreContext(req, res, partId, courseId) {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) { res.status(404).json({ error: "Subject offering not found." }); return null; }
  const owner = await canManageDepartment(req.staff, o.department_id);
  const part = await loadScorePart(o.id, partId);
  if (!part) { res.status(400).json({ error: "Pick which part to enter scores for." }); return null; }
  let course = null;
  if (part.component === "cat") {
    if (!isId(courseId)) { res.status(400).json({ error: "Pick the course this CAT is for." }); return null; }
    course = (await pool.query(
      `SELECT c.id, c.code FROM subject_offering_courses soc JOIN courses c ON c.id = soc.course_id WHERE soc.offering_id = $1 AND c.id = $2`,
      [o.id, courseId])).rows[0];
    if (!course) { res.status(400).json({ error: "That course is not part of this subject." }); return null; }
    if (!owner && !(await isCourseLecturer(req.staff, course.id))) { res.status(403).json({ error: "Only this course's lecturer, the subject's head of department or the Institution admin can enter its CAT." }); return null; }
  } else if (!owner) { res.status(403).json({ error: NOT_YOURS }); return null; }
  return { o, part, course, owner };
}

// Students who can be given a score for this part: the whole subject for the main exam, the course roster for a CAT.
async function scoreStudents(o, course, institutionId) {
  const { students, excluded } = await loadOfferingStudents(o.id, institutionId);
  if (!course) return { students, excluded };
  const ro = await pool.query("SELECT matric_number FROM course_roster WHERE course_id = $1", [course.id]);
  const on = new Set(ro.rows.map((r) => String(r.matric_number).toUpperCase()));
  return { students: students.filter((s) => on.has(String(s.matricNumber).toUpperCase())), excluded };
}

async function saveScores(req, ctx, entries) {
  const { o, part, course } = ctx;
  const { students } = await scoreStudents(o, course, req.staff.institutionId);
  const roster = new Map(students.map((s) => [String(s.matricNumber).toUpperCase(), s.matricNumber]));
  const frozen = await lockedProgrammeIds(o.id);
  const programmeOf = new Map(students.map((s) => [String(s.matricNumber).toUpperCase(), s.programmeId]));
  const max = Number(part.max_score);
  const courseId = course ? course.id : null;
  const saved = [];
  const skipped = [];
  for (const e of entries) {
    const key = String(e.matricNumber || "").trim().toUpperCase();
    if (!key) continue;
    const matric = roster.get(key);
    if (!matric) { skipped.push({ matricNumber: e.matricNumber, reason: course ? "Not on this course's list." : "Not on this subject's list." }); continue; }
    if (frozen.has(programmeOf.get(key))) { skipped.push({ matricNumber: matric, reason: "Already confirmed and sent on." }); continue; }
    const raw = e.score;
    if (raw === null || raw === undefined || String(raw).trim() === "") {
      await pool.query("DELETE FROM subject_scores WHERE part_id = $1 AND upper(matric_number) = $2 AND course_id IS NOT DISTINCT FROM $3", [part.id, key, courseId]);
      saved.push(matric);
      continue;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n < 0 || n > max) { skipped.push({ matricNumber: matric, reason: `Score must be between 0 and ${max}.` }); continue; }
    const q = courseId
      ? `INSERT INTO subject_scores (offering_id, part_id, course_id, matric_number, score, entered_by, entered_at, updated_at)
         VALUES ($1,$2,$6,$3,$4,$5, now(), now())
         ON CONFLICT (part_id, matric_number, course_id) WHERE course_id IS NOT NULL
         DO UPDATE SET score = EXCLUDED.score, entered_by = EXCLUDED.entered_by, entered_at = now(), updated_at = now()`
      : `INSERT INTO subject_scores (offering_id, part_id, matric_number, score, entered_by, entered_at, updated_at)
         VALUES ($1,$2,$3,$4,$5, now(), now())
         ON CONFLICT (part_id, matric_number) WHERE course_id IS NULL
         DO UPDATE SET score = EXCLUDED.score, entered_by = EXCLUDED.entered_by, entered_at = now(), updated_at = now()`;
    await pool.query(q, courseId ? [o.id, part.id, matric, n, req.staff.staffId, courseId] : [o.id, part.id, matric, n, req.staff.staffId]);
    saved.push(matric);
  }
  await audit(req, "subject.scores_saved", "subject_offering", o.id, { partId: part.id, courseId, saved: saved.length, skipped: skipped.length });
  return { saved: saved.length, skipped };
}

const LOCK_MSG = "These scores have been confirmed and sent on. They can be changed only after an approver sends them back.";

subjectsRouter.get("/staff/subject-offerings/:id/scores", ah(async (req, res) => {
  const ctx = await scoreContext(req, res, req.query.partId, req.query.courseId); if (!ctx) return;
  const { o, part, course } = ctx;
  const { students, excluded } = await scoreStudents(o, course, req.staff.institutionId);
  const sc = await pool.query("SELECT matric_number, score FROM subject_scores WHERE part_id = $1 AND course_id IS NOT DISTINCT FROM $2", [part.id, course ? course.id : null]);
  const byMatric = new Map(sc.rows.map((r) => [String(r.matric_number).toUpperCase(), r.score === null ? null : Number(r.score)]));
  const frozen = await lockedProgrammeIds(o.id);
  res.json({
    part: partOut(part), course, excluded, locked: students.length > 0 && students.every((s) => frozen.has(s.programmeId)),
    students: students.map((s) => ({ ...s, locked: frozen.has(s.programmeId), score: byMatric.has(String(s.matricNumber).toUpperCase()) ? byMatric.get(String(s.matricNumber).toUpperCase()) : null })),
  });
}));

subjectsRouter.put("/staff/subject-offerings/:id/scores", ah(async (req, res) => {
  const ctx = await scoreContext(req, res, req.body?.partId, req.body?.courseId); if (!ctx) return;
  if (ctx.part.mode !== "manual") return res.status(400).json({ error: "This part is taken from the online exam; scores cannot be typed here." });
  {
    const { students } = await scoreStudents(ctx.o, ctx.course, req.staff.institutionId);
    const frozen = await lockedProgrammeIds(ctx.o.id);
    if (students.length > 0 && students.every((st) => frozen.has(st.programmeId))) return res.status(409).json({ error: LOCK_MSG });
  }
  const entries = Array.isArray(req.body?.entries) ? req.body.entries : null;
  if (!entries || entries.length === 0) return res.status(400).json({ error: "No scores to save." });
  if (entries.length > 5000) return res.status(400).json({ error: "Too many rows in one save." });
  res.json(await saveScores(req, ctx, entries));
}));

subjectsRouter.post("/staff/subject-offerings/:id/scores/upload", upload.single("file"), ah(async (req, res) => {
  const ctx = await scoreContext(req, res, req.body?.partId, req.body?.courseId); if (!ctx) return;
  if (ctx.part.mode !== "manual") return res.status(400).json({ error: "This part is taken from the online exam; scores cannot be uploaded." });
  {
    const { students } = await scoreStudents(ctx.o, ctx.course, req.staff.institutionId);
    const frozen = await lockedProgrammeIds(ctx.o.id);
    if (students.length > 0 && students.every((st) => frozen.has(st.programmeId))) return res.status(409).json({ error: LOCK_MSG });
  }
  if (!req.file) return res.status(400).json({ error: "Attach a .csv or .xlsx file." });
  let rows;
  try { rows = parseTableFile(req.file.buffer, req.file.originalname); }
  catch (err) { return res.status(err.status || 400).json({ error: err.message }); }
  const norm = (k) => String(k).toLowerCase().replace(/[^a-z]/g, "");
  const entries = rows.map((r) => {
    const m = {};
    for (const [k, v] of Object.entries(r)) m[norm(k)] = v;
    return { matricNumber: m.matricnumber ?? m.matric ?? m.matricno ?? "", score: m.score ?? m.mark ?? "" };
  });
  if (!entries.some((e) => String(e.matricNumber).trim())) return res.status(400).json({ error: "Columns needed: matric_number and score." });
  res.json(await saveScores(req, ctx, entries));
}));

async function scoreGuard(req, res) {
  const o = await loadOffering(req.params.id, req.staff);
  if (!o) { res.status(404).json({ error: "Subject offering not found." }); return null; }
  if (!(await canManageDepartment(req.staff, o.department_id))) { res.status(403).json({ error: NOT_YOURS }); return null; }
  return o;
}

subjectsRouter.post("/staff/subject-offerings/:id/sync-courses", ah(async (req, res) => {
  const o = await scoreGuard(req, res); if (!o) return;
  const r = await syncOfferingCourses(pool, o.id);
  await audit(req, "subject.courses_synced", "subject_offering", o.id, r);
  res.json({ ...r, offering: await offeringDetail(o.id) });
}));
