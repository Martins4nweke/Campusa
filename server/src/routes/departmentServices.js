// Service teaching between departments (2026-11-02). Any department can teach a course to students of another department
// (for example Anatomy teaching ANA 201 to Physiotherapy). The providing department keeps the course, lecturers and scores;
// the receiving department's head sees the course and, once results are released, how their own students did.
// Per-route auth, so it is safe to mount early.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recordActivity } from "../lib/auditLog.js";
import { courseGradesSummary } from "./grading.js";
import { autoRosterSoon, programmesOfDepartments } from "../lib/autoRoster.js";

export const departmentServicesRouter = Router();
const NOT_RELEASED = ["draft", "submitted_to_hod", "hod_returned"];

let ready = null;
export function ensureServicesSchema() { return ensureSchema(); }
function ensureSchema() {
  if (!ready) {
    ready = pool.query(`CREATE TABLE IF NOT EXISTS department_services (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
      course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
      receiving_department_id UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
      note TEXT,
      added_by UUID REFERENCES staff(id) ON DELETE SET NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
      UNIQUE (course_id, receiving_department_id)
    )`)
      // Which programmes of the receiving department take the course (2026-11-05). NULL = all of its programmes.
      .then(() => pool.query("ALTER TABLE department_services ADD COLUMN IF NOT EXISTS programme_ids UUID[]"))
      .catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function myDepartment(req, res) {
  const dep = (await pool.query("SELECT id, name, head_staff_id FROM departments WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
  if (!dep) { res.status(404).json({ error: "Department not found." }); return null; }
  if (dep.head_staff_id !== req.staff.staffId) { res.status(403).json({ error: "You're not the head of this department." }); return null; }
  await ensureSchema();
  return dep;
}

departmentServicesRouter.get("/staff/hod/departments/:id/services", requireStaff, ah(async (req, res) => {
  const dep = await myDepartment(req, res);
  if (!dep) return;
  const provides = (await pool.query(
    `SELECT ds.id, c.id AS course_id, c.code, c.title, c.level, d.id AS dept_id, d.name AS dept_name, ds.programme_ids,
            (SELECT string_agg(p.name, ', ' ORDER BY p.name) FROM programmes p WHERE p.id = ANY(ds.programme_ids)) AS programme_names,
            (SELECT count(*)::int FROM course_roster r JOIN students s ON s.matric_number = r.matric_number AND s.institution_id = c.institution_id
              WHERE r.course_id = c.id AND s.department_id = d.id) AS students
     FROM department_services ds JOIN courses c ON c.id = ds.course_id JOIN departments d ON d.id = ds.receiving_department_id
     WHERE c.department_id = $1 ORDER BY d.name, c.code`, [dep.id])).rows;
  const receives = (await pool.query(
    `SELECT ds.id, c.id AS course_id, c.code, c.title, c.result_status, pd.name AS provider_name, st.full_name AS coordinator,
            (SELECT count(*)::int FROM course_roster r JOIN students s ON s.matric_number = r.matric_number AND s.institution_id = c.institution_id
              WHERE r.course_id = c.id AND s.department_id = ds.receiving_department_id) AS students
     FROM department_services ds JOIN courses c ON c.id = ds.course_id
     LEFT JOIN departments pd ON pd.id = c.department_id LEFT JOIN staff st ON st.id = c.coordinator_id
     WHERE ds.receiving_department_id = $1 ORDER BY pd.name, c.code`, [dep.id])).rows;
  const departments = (await pool.query("SELECT id, name FROM departments WHERE institution_id = $1 AND id <> $2 ORDER BY name", [req.staff.institutionId, dep.id])).rows;
  // Each department's programmes, so the HOD can say which of them take the course.
  const progs = (await pool.query("SELECT id, name, department_id FROM programmes WHERE institution_id = $1 ORDER BY name", [req.staff.institutionId])).rows;
  for (const d of departments) d.programmes = progs.filter((p) => p.department_id === d.id).map((p) => ({ id: p.id, name: p.name }));
  const courses = (await pool.query("SELECT id, code, title, level, term FROM courses WHERE department_id = $1 ORDER BY level NULLS LAST, code", [dep.id])).rows;
  res.json({
    provides: provides.map((p) => ({ id: p.id, courseId: p.course_id, code: p.code, title: p.title, level: p.level ?? null, departmentId: p.dept_id, departmentName: p.dept_name, programmeIds: p.programme_ids || null, programmes: p.programme_names || "All programmes", students: p.students })),
    receives: receives.map((r) => ({ id: r.id, courseId: r.course_id, code: r.code, title: r.title, providerName: r.provider_name, coordinator: r.coordinator, students: r.students, released: !NOT_RELEASED.includes(r.result_status) })),
    departments, courses,
  });
}));

// Several courses to several departments in one go (2026-11-05). Still accepts the old single courseId / receivingDepartmentId.
// Every course must be this department's and every department this institution's, or nothing is saved. Existing pairs are skipped.
departmentServicesRouter.post("/staff/hod/departments/:id/services", requireStaff, ah(async (req, res) => {
  const dep = await myDepartment(req, res);
  if (!dep) return;
  const body = req.body || {};
  const list = (many, one) => [...new Set((Array.isArray(many) ? many : one ? [one] : []).map(String))];
  const courseIds = list(body.courseIds, body.courseId);
  const deptIds = list(body.receivingDepartmentIds, body.receivingDepartmentId);
  if (courseIds.length === 0) return res.status(400).json({ error: "Choose at least one of your courses." });
  if (deptIds.length === 0) return res.status(400).json({ error: "Choose at least one department that receives the service." });
  if (courseIds.length > 500 || deptIds.length > 100) return res.status(400).json({ error: "Too many at once. Choose fewer courses or departments." });
  const uuid = /^[0-9a-f-]{36}$/i;
  if (![...courseIds, ...deptIds].every((x) => uuid.test(x))) return res.status(400).json({ error: "Choose from the lists." });
  if (deptIds.includes(dep.id)) return res.status(400).json({ error: "Choose a different department. Your own students are already served." });
  const courses = (await pool.query("SELECT id, code FROM courses WHERE id = ANY($1::uuid[]) AND department_id = $2", [courseIds, dep.id])).rows;
  if (courses.length !== courseIds.length) return res.status(404).json({ error: "Choose only your own department's courses." });
  const recs = (await pool.query("SELECT id, name FROM departments WHERE id = ANY($1::uuid[]) AND institution_id = $2", [deptIds, req.staff.institutionId])).rows;
  if (recs.length !== deptIds.length) return res.status(404).json({ error: "Choose the departments that receive the service from the list." });
  const note = String(body.note || "").trim().slice(0, 300) || null;
  // Which programmes of each receiving department take the courses (2026-11-05). Not sent = all of them (older pages).
  // Ticking every programme of a department is stored as "all", so a programme added later is included too.
  const progSent = Array.isArray(body.programmeIds);
  const wanted = new Set(progSent ? body.programmeIds.map(String) : []);
  const progs = (await pool.query("SELECT id, name, department_id FROM programmes WHERE department_id = ANY($1::uuid[])", [deptIds])).rows;
  if ([...wanted].some((id) => !progs.some((p) => p.id === id))) return res.status(400).json({ error: "Choose programmes of the departments you ticked." });
  const progFor = new Map();
  for (const r of recs) {
    const mine = progs.filter((p) => p.department_id === r.id);
    const chosen = mine.filter((p) => wanted.has(p.id)).map((p) => p.id);
    if (progSent && mine.length > 0 && chosen.length === 0) return res.status(400).json({ error: `Tick at least one programme of ${r.name}.` });
    progFor.set(r.id, !progSent || chosen.length === mine.length ? null : chosen);
  }
  const client = await pool.connect();
  const added = [];
  let updated = 0;
  try {
    await client.query("BEGIN");
    for (const c of courses) {
      for (const r of recs) {
        const pids = progFor.get(r.id);
        const ins = await client.query(
          `INSERT INTO department_services (institution_id, course_id, receiving_department_id, note, added_by, programme_ids) VALUES ($1,$2,$3,$4,$5,$6)
           ON CONFLICT (course_id, receiving_department_id) DO UPDATE SET programme_ids = EXCLUDED.programme_ids
             WHERE $7 AND department_services.programme_ids IS DISTINCT FROM EXCLUDED.programme_ids
           RETURNING (xmax = 0) AS inserted`,
          [req.staff.institutionId, c.id, r.id, note, req.staff.staffId, pids, progSent]);
        if (ins.rowCount && ins.rows[0].inserted) added.push({ course: c, rec: r });
        else if (ins.rowCount) updated++;
      }
    }
    await client.query("COMMIT");
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    client.release();
  }
  for (const a of added) {
    await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "department.service_added", entityType: "course", entityId: a.course.id, before: null, after: { receiving: a.rec.name } }).catch(() => {});
  }
  // Programmes with automatic rosters get their students on newly served courses (2026-11-05).
  if (added.length || updated) autoRosterSoon({ institutionId: req.staff.institutionId, programmeIds: await programmesOfDepartments(recs.map((r) => r.id)) });
  const total = courses.length * recs.length;
  res.status(201).json({ ok: true, added: added.length, updated, alreadyServed: total - added.length - updated });
}));

// Change which programmes of the receiving department take courses already served (2026-11-05).
// { serviceIds: [...], programmeIds: [...] }. Every link must be one of this department's courses, all to the same
// receiving department, and every programme must be that department's, or nothing is saved.
// Ticking every programme is stored as "all programmes", so a programme added later is included.
departmentServicesRouter.patch("/staff/hod/departments/:id/services/programmes", requireStaff, ah(async (req, res) => {
  const dep = await myDepartment(req, res);
  if (!dep) return;
  const uuid = /^[0-9a-f-]{36}$/i;
  const serviceIds = [...new Set((Array.isArray(req.body?.serviceIds) ? req.body.serviceIds : []).map(String))];
  const programmeIds = [...new Set((Array.isArray(req.body?.programmeIds) ? req.body.programmeIds : []).map(String))];
  if (!serviceIds.length) return res.status(400).json({ error: "Tick at least one course." });
  if (serviceIds.length > 1000 || ![...serviceIds, ...programmeIds].every((x) => uuid.test(x))) return res.status(400).json({ error: "Choose from the lists." });
  const links = (await pool.query(
    `SELECT ds.id, ds.course_id, ds.receiving_department_id, ds.programme_ids, c.code, d.name AS dept_name
       FROM department_services ds JOIN courses c ON c.id = ds.course_id JOIN departments d ON d.id = ds.receiving_department_id
      WHERE ds.id = ANY($1::uuid[]) AND c.department_id = $2`, [serviceIds, dep.id])).rows;
  if (links.length !== serviceIds.length) return res.status(404).json({ error: "Choose only courses your department serves." });
  const recIds = [...new Set(links.map((l) => l.receiving_department_id))];
  if (recIds.length !== 1) return res.status(400).json({ error: "Change one receiving department at a time." });
  const progs = (await pool.query("SELECT id FROM programmes WHERE department_id = $1", [recIds[0]])).rows.map((r) => r.id);
  if (programmeIds.some((id) => !progs.includes(id))) return res.status(400).json({ error: `Choose programmes of ${links[0].dept_name}.` });
  if (progs.length > 0 && programmeIds.length === 0) return res.status(400).json({ error: `Tick at least one programme of ${links[0].dept_name}.` });
  const value = programmeIds.length === progs.length ? null : programmeIds;
  const changed = links.filter((l) => JSON.stringify(l.programme_ids ? [...l.programme_ids].sort() : null) !== JSON.stringify(value ? [...value].sort() : null));
  if (changed.length) {
    await pool.query("UPDATE department_services SET programme_ids = $2 WHERE id = ANY($1::uuid[])", [changed.map((l) => l.id), value]);
    for (const l of changed) {
      await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "department.service_programmes_set", entityType: "course", entityId: l.course_id, before: { receiving: l.dept_name, programmes: l.programme_ids || "all" }, after: { receiving: l.dept_name, programmes: value || "all" } }).catch(() => {});
    }
    autoRosterSoon({ institutionId: req.staff.institutionId, programmeIds: await programmesOfDepartments(recIds) });
  }
  res.json({ ok: true, changed: changed.length, unchanged: links.length - changed.length });
}));

departmentServicesRouter.delete("/staff/hod/departments/:id/services/:serviceId", requireStaff, ah(async (req, res) => {
  const dep = await myDepartment(req, res);
  if (!dep) return;
  const r = await pool.query(
    "DELETE FROM department_services ds USING courses c WHERE ds.id = $1 AND c.id = ds.course_id AND c.department_id = $2 RETURNING ds.course_id",
    [req.params.serviceId, dep.id]);
  if (!r.rowCount) return res.status(404).json({ error: "Service not found." });
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "department.service_removed", entityType: "course", entityId: r.rows[0].course_id, before: null, after: null }).catch(() => {});
  res.json({ ok: true });
}));

// The receiving HOD sees how their own students did in a service course, once the providing department has released it.
departmentServicesRouter.get("/staff/hod/departments/:id/services/received/:courseId", requireStaff, ah(async (req, res) => {
  const dep = await myDepartment(req, res);
  if (!dep) return;
  const course = (await pool.query(
    `SELECT c.* FROM courses c JOIN department_services ds ON ds.course_id = c.id AND ds.receiving_department_id = $2
     WHERE c.id = $1 AND c.institution_id = $3`, [req.params.courseId, dep.id, req.staff.institutionId])).rows[0];
  if (!course) return res.status(404).json({ error: "This course is not served to your department." });
  if (NOT_RELEASED.includes(course.result_status)) return res.json({ released: false, code: course.code, title: course.title, rows: [] });
  const mine = new Set((await pool.query("SELECT matric_number FROM students WHERE institution_id = $1 AND department_id = $2", [req.staff.institutionId, dep.id])).rows.map((x) => x.matric_number));
  const all = await courseGradesSummary(course);
  const rows = all.filter((r) => mine.has(r.matricNumber)).map((r) => ({ matricNumber: r.matricNumber, fullName: r.fullName, caPercent: r.caPercent, mainPercent: r.mainPercent, combined: r.combined, grade: r.grade ?? null }));
  res.json({ released: true, code: course.code, title: course.title, rows });
}));