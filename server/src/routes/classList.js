// Department class lists (2026-11-02): who is in the department (name, matric number, programme, level, status), filtered
// by programme / level / stream / status, and exported to Excel for the whole programme or one class. HOD of the department only.
import { Router } from "express";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureStandingColumns, examLabel } from "../lib/studentStanding.js";
import { properName } from "../lib/nameCase.js";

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
  return r.rows.map((s) => ({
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

classListRouter.get("/staff/hod/departments/:id/students.xlsx", requireStaff, ah(async (req, res) => {
  const d = await ownDept(req, res);
  if (!d) return;
  const students = await load(req, d);
  const inst = (await pool.query("SELECT name FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
  const prog = req.query.programmeId ? (await pool.query("SELECT name FROM programmes WHERE id = $1 AND department_id = $2", [req.query.programmeId, d.id])).rows[0] : null;
  const stream = req.query.streamId ? (await pool.query("SELECT name FROM programme_streams WHERE id = $1", [req.query.streamId])).rows[0] : null;
  const scope = [prog?.name || "All programmes", req.query.level ? `${req.query.level} level` : "All levels", stream?.name, req.query.status && STATUS[req.query.status]].filter(Boolean).join(" - ");
  const rows = [
    [inst?.name || ""],
    [`Department of ${d.name} - Class list`],
    [scope],
    [`${students.length} student${students.length === 1 ? "" : "s"}`],
    [],
    ["S/N", "Name (surname first)", "Matric number", "Programme", "Level", "Professional exam", "Stream", "Status", "Email"],
    ...students.map((s, i) => [i + 1, s.name, s.matric, s.programme, s.level || "", s.professionalExam, s.stream, s.status, s.email]),
  ];
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 6 }, { wch: 36 }, { wch: 22 }, { wch: 28 }, { wch: 8 }, { wch: 18 }, { wch: 12 }, { wch: 14 }, { wch: 30 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Class list");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const safe = `${d.name}-${scope}`.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 80);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="class-list-${safe}.xlsx"`);
  res.send(buf);
}));