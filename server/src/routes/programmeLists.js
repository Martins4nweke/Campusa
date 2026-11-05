// Programme course lists and subject lists (2026-11-05). HOD of the programme's department only.
// - A programme's courses: its own courses, plus courses other departments serve to it (department_services,
//   either to every programme of the department or to this programme by name).
// - Professional exam of a course in a programme: an exception set for that course in that programme, otherwise
//   the programme's default for the course's level (e.g. 200L -> 1st DPT, with some 200L courses set to 2nd DPT).
// - Excel downloads: the programme course list, and every subject with its courses listed under it.
import { Router } from "express";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recordActivity } from "../lib/auditLog.js";
import { examLabel } from "../lib/studentStanding.js";
import { ensureCarryoverSchema } from "../lib/carryoverSchema.js";
import { ensureServicesSchema } from "./departmentServices.js";
import { ensureAutoRosterSchema, syncAutoRoster } from "../lib/autoRoster.js";

export const programmeListsRouter = Router();

let ready = null;
function ensureSchema() {
  if (!ready) {
    ready = (async () => {
      await ensureCarryoverSchema();
      await ensureServicesSchema();
      await pool.query(`CREATE TABLE IF NOT EXISTS programme_level_exams (
        programme_id UUID NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
        level        INTEGER NOT NULL,
        exam_number  INTEGER NOT NULL CHECK (exam_number BETWEEN 1 AND 12),
        PRIMARY KEY (programme_id, level)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS programme_course_exams (
        programme_id UUID NOT NULL REFERENCES programmes(id) ON DELETE CASCADE,
        course_id    UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
        exam_number  INTEGER NOT NULL CHECK (exam_number BETWEEN 1 AND 12),
        set_by       UUID REFERENCES staff(id) ON DELETE SET NULL,
        set_at       TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (programme_id, course_id)
      )`);
      // Some databases have no exam numbers on programmes yet (stage 80 adds them on first use elsewhere).
      await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS exam_name TEXT");
      await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS exam_first INTEGER");
      await pool.query("ALTER TABLE programmes ADD COLUMN IF NOT EXISTS exam_last INTEGER");
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function ownProgramme(req, res) {
  await ensureSchema();
  if (!/^[0-9a-f-]{36}$/i.test(req.params.pid || "")) { res.status(404).json({ error: "Programme not found." }); return null; }
  await ensureAutoRosterSchema();
  const p = (await pool.query(
    `SELECT p.id, p.name, p.institution_id, p.department_id, p.exam_name, p.exam_first, p.exam_last, p.auto_roster, p.auto_roster_nightly, p.auto_roster_synced_at,
            d.name AS department_name, d.head_staff_id
       FROM programmes p JOIN departments d ON d.id = p.department_id
      WHERE p.id = $1 AND p.institution_id = $2`, [req.params.pid, req.staff.institutionId])).rows[0];
  if (!p) { res.status(404).json({ error: "Programme not found." }); return null; }
  if (p.head_staff_id !== req.staff.staffId) { res.status(403).json({ error: "You're not the head of this programme's department." }); return null; }
  return p;
}

// Every course in the programme, with subject, teaching department and professional exam.
export async function programmeCourses(p) {
  await ensureSchema();
  const single = (await pool.query("SELECT count(*)::int AS n FROM programmes WHERE department_id = $1", [p.department_id])).rows[0].n === 1;
  const r = await pool.query(
    `WITH picked AS (
       SELECT c.id, false AS served FROM courses c
        WHERE c.archived_at IS NULL AND (c.programme_id = $1 OR ($3 AND c.programme_id IS NULL AND c.department_id = $2))
       UNION
       SELECT c.id, true FROM courses c JOIN department_services ds ON ds.course_id = c.id
        WHERE c.archived_at IS NULL AND ds.receiving_department_id = $2 AND (ds.programme_ids IS NULL OR $1 = ANY(ds.programme_ids))
     )
     SELECT DISTINCT ON (c.id) c.id, c.code, c.title, c.credit_units, c.course_status, c.level, c.term, c.department_id, c.academic_session_id,
            d.name AS teaching_department, sb.id AS subject_id, sb.code AS subject_code, sb.name AS subject_name,
            pce.exam_number AS exam_set, ple.exam_number AS exam_level, bool_or(pk.served) OVER (PARTITION BY c.id) AS served
       FROM picked pk JOIN courses c ON c.id = pk.id
       LEFT JOIN departments d ON d.id = c.department_id
       LEFT JOIN subject_offering_courses soc ON soc.course_id = c.id
       LEFT JOIN subject_offerings so ON so.id = soc.offering_id
       LEFT JOIN subjects sb ON sb.id = so.subject_id AND sb.archived_at IS NULL
       LEFT JOIN programme_course_exams pce ON pce.programme_id = $1 AND pce.course_id = c.id
       LEFT JOIN programme_level_exams ple ON ple.programme_id = $1 AND ple.level = c.level
      ORDER BY c.id`,
    [p.id, p.department_id, single]
  );
  const termRank = (t) => { const s = String(t || "").toLowerCase(); return s.startsWith("first") || s === "1" ? 1 : s.startsWith("second") || s === "2" ? 2 : s.startsWith("third") || s === "3" ? 3 : 9; };
  return r.rows
    .map((c) => {
      const exam = c.exam_set ?? c.exam_level ?? null;
      return {
        id: c.id, code: c.code, title: c.title, units: c.credit_units ?? null, status: c.course_status === "E" ? "E" : "C",
        level: c.level ?? null, term: c.term || "", sessionId: c.academic_session_id || null, teachingDepartment: c.teaching_department || "", served: !!c.served,
        subjectId: c.subject_id || null, subjectCode: c.subject_id ? c.subject_code : "", subjectName: c.subject_id ? c.subject_name : "",
        examNumber: exam, examSource: c.exam_set != null ? "set" : c.exam_level != null ? "level" : null,
        exam: exam ? examLabel(exam, p.exam_name) || `Exam ${exam}` : "",
      };
    })
    .sort((a, b) => (a.level ?? 9999) - (b.level ?? 9999) || termRank(a.term) - termRank(b.term) || a.code.localeCompare(b.code, undefined, { numeric: true }));
}

const examRange = (p) => {
  const a = Number(p.exam_first), b = Number(p.exam_last);
  return Number.isInteger(a) && Number.isInteger(b) && a >= 1 && b >= a ? { first: a, last: b } : null;
};

programmeListsRouter.get("/staff/hod/programmes/:pid/courses", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  const courses = await programmeCourses(p);
  const levelExams = (await pool.query("SELECT level, exam_number FROM programme_level_exams WHERE programme_id = $1 ORDER BY level", [p.id])).rows;
  res.json({
    programme: { id: p.id, name: p.name, examName: p.exam_name || null, examRange: examRange(p) },
    autoRoster: { enabled: !!p.auto_roster, nightly: !!p.auto_roster_nightly, syncedAt: p.auto_roster_synced_at || null },
    levelExams: Object.fromEntries(levelExams.map((x) => [x.level, x.exam_number])),
    courses,
  });
}));

// Automatic rosters for this programme (2026-11-05): { enabled, nightly }. Switching on runs a full sync at once.
programmeListsRouter.put("/staff/hod/programmes/:pid/auto-roster", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  const enabled = !!(req.body || {}).enabled;
  const nightly = enabled && !!(req.body || {}).nightly;
  await pool.query("UPDATE programmes SET auto_roster = $2, auto_roster_nightly = $3 WHERE id = $1", [p.id, enabled, nightly]);
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "programme.auto_roster_set", entityType: "programme", entityId: p.id, before: { enabled: !!p.auto_roster, nightly: !!p.auto_roster_nightly }, after: { enabled, nightly } }).catch(() => {});
  const result = enabled ? await syncAutoRoster({ institutionId: req.staff.institutionId, programmeIds: [p.id] }) : null;
  res.json({ ok: true, enabled, nightly, result });
}));

// "Sync rosters now".
programmeListsRouter.post("/staff/hod/programmes/:pid/auto-roster/sync", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  if (!p.auto_roster) return res.status(400).json({ error: "Switch on automatic rosters for this programme first." });
  const result = await syncAutoRoster({ institutionId: req.staff.institutionId, programmeIds: [p.id] });
  res.json({ ok: true, result });
}));

// The level defaults: { levels: { "200": 1, "300": 2, "400": null } } (null clears a level).
programmeListsRouter.put("/staff/hod/programmes/:pid/level-exams", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  const range = examRange(p);
  if (!range) return res.status(400).json({ error: "Set this programme's professional exam numbers first (Programmes in your department)." });
  const levels = (req.body || {}).levels || {};
  const entries = Object.entries(levels);
  for (const [lv, ex] of entries) {
    if (!Number.isInteger(Number(lv)) || Number(lv) < 100 || Number(lv) > 900 || Number(lv) % 100) return res.status(400).json({ error: "Levels are 100 to 900." });
    if (ex !== null && ex !== "" && (!Number.isInteger(Number(ex)) || Number(ex) < range.first || Number(ex) > range.last)) {
      return res.status(400).json({ error: `Choose a professional exam from ${range.first} to ${range.last}.` });
    }
  }
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    for (const [lv, ex] of entries) {
      if (ex === null || ex === "") await client.query("DELETE FROM programme_level_exams WHERE programme_id = $1 AND level = $2", [p.id, Number(lv)]);
      else await client.query(
        "INSERT INTO programme_level_exams (programme_id, level, exam_number) VALUES ($1,$2,$3) ON CONFLICT (programme_id, level) DO UPDATE SET exam_number = EXCLUDED.exam_number",
        [p.id, Number(lv), Number(ex)]);
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "programme.level_exams_set", entityType: "programme", entityId: p.id, before: null, after: levels }).catch(() => {});
  res.json({ ok: true });
}));

// Exceptions: { courseIds: [...], exam: 2 } sets them; exam: null goes back to the level default.
programmeListsRouter.patch("/staff/hod/programmes/:pid/course-exams", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  const range = examRange(p);
  if (!range) return res.status(400).json({ error: "Set this programme's professional exam numbers first (Programmes in your department)." });
  const { exam } = req.body || {};
  const ids = [...new Set((Array.isArray(req.body?.courseIds) ? req.body.courseIds : []).map(String))];
  if (!ids.length) return res.status(400).json({ error: "Tick at least one course." });
  const clear = exam === null || exam === "";
  if (!clear && (!Number.isInteger(Number(exam)) || Number(exam) < range.first || Number(exam) > range.last)) {
    return res.status(400).json({ error: `Choose a professional exam from ${range.first} to ${range.last}.` });
  }
  const inProgramme = new Set((await programmeCourses(p)).map((c) => c.id));
  if (!ids.every((id) => inProgramme.has(id))) return res.status(404).json({ error: "Choose only courses in this programme." });
  if (clear) {
    await pool.query("DELETE FROM programme_course_exams WHERE programme_id = $1 AND course_id = ANY($2::uuid[])", [p.id, ids]);
  } else {
    await pool.query(
      `INSERT INTO programme_course_exams (programme_id, course_id, exam_number, set_by)
       SELECT $1, x, $3, $4 FROM unnest($2::uuid[]) AS x
       ON CONFLICT (programme_id, course_id) DO UPDATE SET exam_number = EXCLUDED.exam_number, set_by = EXCLUDED.set_by, set_at = now()`,
      [p.id, ids, Number(exam), req.staff.staffId]);
  }
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "programme.course_exams_set", entityType: "programme", entityId: p.id, before: null, after: { courses: ids.length, exam: clear ? "level default" : Number(exam) } }).catch(() => {});
  res.json({ ok: true, count: ids.length });
}));

function sendXlsx(res, wb, name) {
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const safe = name.replace(/[^A-Za-z0-9]+/g, "-").replace(/^-|-$/g, "").slice(0, 90);
  res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.setHeader("Content-Disposition", `attachment; filename="${safe}.xlsx"`);
  res.send(buf);
}
const institutionName = async (id) => (await pool.query("SELECT name FROM institutions WHERE id = $1", [id])).rows[0]?.name || "";
const levelText = (l) => (l ? `${l}L` : "");
const units = (list) => list.reduce((a, c) => a + (Number(c.units) || 0), 0);

// Programme course list: Code, Title, Units, C/E, Level, Semester, Professional exam, Subject, Taught by; totals per level.
programmeListsRouter.get("/staff/hod/programmes/:pid/courses.xlsx", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  const courses = await programmeCourses(p);
  const rows = [
    [await institutionName(req.staff.institutionId)],
    [`${p.name} - Course list`],
    [`Department of ${p.department_name}. C = compulsory, E = elective. ${courses.length} courses, ${units(courses)} units.`],
    [],
    ["S/N", "Code", "Title", "Units", "C/E", "Level", "Semester", "Professional exam", "Subject", "Taught by"],
  ];
  let n = 0;
  const levels = [...new Set(courses.map((c) => c.level ?? null))];
  for (const lv of levels) {
    const list = courses.filter((c) => (c.level ?? null) === lv);
    for (const c of list) rows.push([++n, c.code, c.title, c.units ?? "", c.status, levelText(c.level), c.term, c.exam, c.subjectId ? `${c.subjectCode} - ${c.subjectName}` : "", c.teachingDepartment]);
    const e = units(list.filter((c) => c.status === "E"));
    rows.push(["", "", `Total for ${lv ? `${lv} level` : "courses with no level"}`, units(list), `C ${units(list) - e} / E ${e}`]);
    rows.push([]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 5 }, { wch: 16 }, { wch: 52 }, { wch: 7 }, { wch: 10 }, { wch: 7 }, { wch: 10 }, { wch: 18 }, { wch: 34 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Courses");
  sendXlsx(res, wb, `${p.name}-course-list`);
}));

// Every subject with its courses listed under it (Code, Title, Units, C/E, Level, Professional exam), then courses in no subject.
programmeListsRouter.get("/staff/hod/programmes/:pid/subjects.xlsx", requireStaff, ah(async (req, res) => {
  const p = await ownProgramme(req, res);
  if (!p) return;
  const courses = await programmeCourses(p);
  const subjects = [];
  const byId = new Map();
  for (const c of courses) {
    const key = c.subjectId || "none";
    if (!byId.has(key)) { const s = { code: c.subjectCode, name: c.subjectName, none: !c.subjectId, courses: [] }; byId.set(key, s); subjects.push(s); }
    byId.get(key).courses.push(c);
  }
  subjects.sort((a, b) => (a.none - b.none) || a.name.localeCompare(b.name));
  const rows = [
    [await institutionName(req.staff.institutionId)],
    [`${p.name} - Subjects and their courses`],
    [`Department of ${p.department_name}. C = compulsory, E = elective.`],
    [],
  ];
  for (const s of subjects) {
    rows.push([s.none ? "Not in a subject" : `${s.name} (${s.code})`, "", "", `${s.courses.length} course${s.courses.length === 1 ? "" : "s"}, ${units(s.courses)} units`]);
    rows.push(["S/N", "Code", "Title", "Units", "C/E", "Level", "Professional exam", "Taught by"]);
    s.courses.forEach((c, i) => rows.push([i + 1, c.code, c.title, c.units ?? "", c.status, levelText(c.level), c.exam, c.teachingDepartment]));
    rows.push([]);
  }
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 30 }, { wch: 16 }, { wch: 52 }, { wch: 7 }, { wch: 6 }, { wch: 7 }, { wch: 18 }, { wch: 24 }];
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, ws, "Subjects");
  sendXlsx(res, wb, `${p.name}-subjects`);
}));
