// Department class lists (2026-11-02): who is in the department (name, matric number, programme, level, status), filtered
// by programme / level / stream / status, and exported to Excel for the whole programme or one class. HOD of the department only.
import { Router } from "express";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureStandingColumns, examLabel } from "../lib/studentStanding.js";
import { properName } from "../lib/nameCase.js";
import { programmeCourses } from "./programmeLists.js";
import multer from "multer";
import { importClassList, classListTemplate } from "../lib/classListImport.js";
import { recordActivity } from "../lib/auditLog.js";

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

export const classListRouter = Router();

const STATUS = { active: "Active", suspended: "Suspended", withdrawn: "Withdrawn", on_probation: "On probation", graduated: "Graduated" };

async function ownDept(req, res) {
  const d = (await pool.query("SELECT id, name, head_staff_id FROM departments WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
  if (!d) {
    res.status(404).json({ error: "Department not found." });
    return null;
  }
  if (d.head_staff_id !== req.staff.staffId) {
    res.status(403).json({ error: "You're not the head of this department." });
    return null;
  }
  return d;
}

const nameOf = (s) => properName(s.surname ? `${s.surname} ${s.other_names || ""}` : s.full_name);

async function load(req, dept) {
  await ensureStandingColumns();
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS surname TEXT");
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS other_names TEXT");
  const q = req.query || {};
  const where = ["s.institution_id = $1", "s.department_id = $2", "s.status <> 'applicant'"];
  const params = [req.staff.institutionId, dept.id];
  const add = (sql, v) => {
    params.push(v);
    where.push(sql.replace("?", `$${params.length}`));
  };
  if (q.programmeId) add("s.programme_id = ?", q.programmeId);
  if (q.level && Number.isInteger(Number(q.level))) add("s.current_level = ?", Number(q.level));
  if (q.streamId) add("s.stream_id = ?", q.streamId);
  if (q.status && STATUS[q.status]) add("s.status = ?", q.status);
  // Professional exam the student is in (e.g. 2nd DPT), and students registered on any course of one subject (2026-11-05).
  if (q.stage && Number.isInteger(Number(q.stage))) add("s.professional_stage = ?", Number(q.stage));
  let subjectId = null;
  if (q.subjectId && /^[0-9a-f-]{36}$/i.test(String(q.subjectId))) {
    subjectId = String(q.subjectId);
    params.push(subjectId);
    where.push(`EXISTS (SELECT 1 FROM course_roster r JOIN subject_offering_courses soc ON soc.course_id = r.course_id
      JOIN subject_offerings so ON so.id = soc.offering_id WHERE so.subject_id = $${params.length}
      AND r.matric_number = s.matric_number AND r.registered_at IS NOT NULL AND r.archived_at IS NULL)`);
  }
  if (q.q && String(q.q).trim()) {
    params.push(`%${String(q.q).trim()}%`);
    where.push(`(s.full_name ILIKE $${params.length} OR s.matric_number ILIKE $${params.length})`);
  }
  const r = await pool.query(
    `SELECT s.id, s.full_name, s.surname, s.other_names, s.matric_number, s.email, s.status, s.current_level, s.professional_stage,
            p.name AS programme_name, p.exam_name, st.name AS stream_name
       FROM students s LEFT JOIN programmes p ON p.id = s.programme_id LEFT JOIN programme_streams st ON st.id = s.stream_id
      WHERE ${where.join(" AND ")} ORDER BY lower(coalesce(s.surname, s.full_name)), lower(s.full_name) LIMIT 5000`,
    params
  );
  // For a subject list: which of the subject's courses each student registered.
  const subjectCourses = new Map();
  if (subjectId && r.rows.length) {
    const sc = await pool.query(
      `SELECT r.matric_number, string_agg(DISTINCT c.code, ', ') AS codes FROM course_roster r JOIN courses c ON c.id = r.course_id
         JOIN subject_offering_courses soc ON soc.course_id = c.id JOIN subject_offerings so ON so.id = soc.offering_id
        WHERE so.subject_id = $1 AND r.matric_number = ANY($2::text[]) AND r.registered_at IS NOT NULL AND r.archived_at IS NULL
        GROUP BY r.matric_number`, [subjectId, r.rows.map((x) => x.matric_number)]);
    for (const x of sc.rows) subjectCourses.set(x.matric_number, x.codes);
  }
  return r.rows.map((s) => ({
    subjectCourses: subjectCourses.get(s.matric_number) || "",
    id: s.id,
    name: nameOf(s),
    matric: s.matric_number,
    email: s.email || "",
    programme: s.programme_name || "",
    level: s.current_level || null,
    professionalExam: examLabel(s.professional_stage, s.exam_name) || "",
    stream: s.stream_name || "",
    status: STATUS[s.status] || s.status,
    statusKey: s.status,
  }));
}

classListRouter.get("/staff/hod/departments/:id/students", requireStaff, ah(async (req, res) => {
  const d = await ownDept(req, res);
  if (!d) return;
  const students = await load(req, d);
  const levels = (await pool.query("SELECT DISTINCT current_level FROM students WHERE institution_id = $1 AND department_id = $2 AND current_level IS NOT NULL ORDER BY 1", [req.staff.institutionId, d.id])).rows.map((x) => x.current_level);
  res.json({ students, levels, total: students.length });
}));

// Choices for the class list filters (2026-11-05): professional exams of the department's programmes, and every subject
// with a course in one of its programmes (its own subjects and those of service courses).
classListRouter.get("/staff/hod/departments/:id/class-list-options", requireStaff, ah(async (req, res) => {
  const d = await ownDept(req, res);
  if (!d) return;
  await ensureStandingColumns();
  const progs = (await pool.query("SELECT id, name, department_id, exam_name, exam_first, exam_last FROM programmes WHERE department_id = $1 ORDER BY name", [d.id])).rows;
  const exams = new Map();
  for (const p of progs) {
    const a = Number(p.exam_first), b = Number(p.exam_last);
    if (!Number.isInteger(a) || !Number.isInteger(b) || a < 1 || b < a) continue;
    for (let n = a; n <= b; n++) {
      const label = examLabel(n, p.exam_name) || `Exam ${n}`;
      if (!exams.has(n)) exams.set(n, label);
      else if (!exams.get(n).split(" / ").includes(label)) exams.set(n, `${exams.get(n)} / ${label}`);
    }
  }
  const subjects = new Map();
  for (const p of progs) {
    for (const c of await programmeCourses(p)) if (c.subjectId) subjects.set(c.subjectId, { id: c.subjectId, code: c.subjectCode, name: c.subjectName });
  }
  res.json({
    exams: [...exams.entries()].sort((x, y) => x[0] - y[0]).map(([stage, label]) => ({ stage, label })),
    subjects: [...subjects.values()].sort((x, y) => x.name.localeCompare(y.name)),
  });
}));

classListRouter.get("/staff/hod/departments/:id/students.xlsx", requireStaff, ah(async (req, res) => {
  const d = await ownDept(req, res);
  if (!d) return;
  const students = await load(req, d);
  const inst = (await pool.query("SELECT name FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
  const prog = req.query.programmeId ? (await pool.query("SELECT name FROM programmes WHERE id = $1 AND department_id = $2", [req.query.programmeId, d.id])).rows[0] : null;
  const stream = req.query.streamId ? (await pool.query("SELECT name FROM programme_streams WHERE id = $1", [req.query.streamId])).rows[0] : null;
  const subj = req.query.subjectId && /^[0-9a-f-]{36}$/i.test(String(req.query.subjectId)) ? (await pool.query("SELECT code, name FROM subjects WHERE id = $1 AND institution_id = $2", [req.query.subjectId, req.staff.institutionId])).rows[0] : null;
  const stageProg = req.query.stage ? (await pool.query("SELECT exam_name FROM programmes WHERE department_id = $1 AND exam_name IS NOT NULL" + (req.query.programmeId ? " AND id = $2" : "") + " LIMIT 1", req.query.programmeId ? [d.id, req.query.programmeId] : [d.id])).rows[0] : null;
  const stageText = req.query.stage ? (examLabel(Number(req.query.stage), stageProg?.exam_name) || `Professional exam ${req.query.stage}`) : null;
  const scope = [prog?.name || "All programmes", req.query.level ? `${req.query.level} level` : "All levels", stageText, subj ? `Subject: ${subj.name} (${subj.code})` : null, stream?.name, req.query.status && STATUS[req.query.status]].filter(Boolean).join(" - ");
  const rows = [
    [inst?.name || ""],
    [`Department of ${d.name} - Class list`],
    [scope],
    [`${students.length} student${students.length === 1 ? "" : "s"}`],
    [],
    ["S/N", "Name (surname first)", "Matric number", "Programme", "Level", "Professional exam", "Stream", "Status", "Email", ...(subj ? [`${subj.code} courses registered`] : [])],
    ...students.map((s, i) => [i + 1, s.name, s.matric, s.programme, s.level || "", s.professionalExam, s.stream, s.status, s.email, ...(subj ? [s.subjectCourses] : [])]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 6 }, { wch: 36 }, { wch: 22 }, { wch: 28 }, { wch: 8 }, { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 30 }, { wch: 40 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Class list");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const safe = `${d.name}-${scope}`.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="class-list-${safe}.xlsx"`);
  res.send(buf);
}));
// Class list upload (2026-11-05): the department's HOD, or the Institution admin for any department.
async function uploaderDept(req, res) {
  const d = (await pool.query("SELECT id, name, head_staff_id FROM departments WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
  if (!d) { res.status(404).json({ error: "Department not found." }); return null; }
  if (d.head_staff_id !== req.staff.staffId && !req.staff.isInstitutionCoordinator) {
    res.status(403).json({ error: "Only this department's head or the Institution admin can upload its class list." });
    return null;
  }
  return d;
}
classListRouter.get("/staff/departments/:id/class-list-template.xlsx", requireStaff, ah(async (req, res) => {
  const d = await uploaderDept(req, res);
  if (!d) return;
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", 'attachment; filename="class-list-template.xlsx"');
  res.send(classListTemplate());
}));
classListRouter.post("/staff/departments/:id/class-list-upload", requireStaff, upload.single("file"), ah(async (req, res) => {
  const d = await uploaderDept(req, res);
  if (!d) return;
  if (!req.file) return res.status(400).json({ error: "Attach the class list (Excel or CSV)." });
  let result;
  try {
    result = await importClassList({ institutionId: req.staff.institutionId, departmentId: d.id, buffer: req.file.buffer, filename: req.file.originalname });
  } catch (err) {
    return res.status(err.status || 400).json({ error: err.message });
  }
  if (result.error) return res.status(400).json({ error: result.error });
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: d.head_staff_id === req.staff.staffId ? "hod" : "institution_admin", action: "department.class_list_uploaded", entityType: "department", entityId: d.id, before: null, after: { created: result.created, updated: result.updated, skipped: result.skipped.length } }).catch(() => {});
  res.json(result);
}));
