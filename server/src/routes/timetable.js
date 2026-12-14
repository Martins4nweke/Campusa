// Timetable (2026-11-25): course outlines and the department timetable.
//  Course outlines: the course coordinator (or the HOD) makes the weekly topics, or uploads the outline (Word or pasted
//  text), and allocates lecturers to the course (they join its team as co-lecturers) and to each week's topic.
//  Timetable: the HOD (or an institution coordinator) starts one for a department, session and term. The department's
//  courses are imported and can be removed, added or edited (code, title, level, hours, lecturers) on the timetable
//  only. Sessions are placed automatically without clashes and can be moved by hand. "Add to the department"
//  publishes it: a scheduled Classroom lecture for every session in every teaching week, titled with that week's
//  topic and given to that week's lecturer. Publishing again updates the lectures that haven't started.
//  Reports: lecturers see their lectures this week; the HOD sees held, upcoming and missed lectures per course and
//  per lecturer; students see each course's timetable, scheduled lectures and lecturer.
import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { requireTool } from "../lib/toolLocks.js";
import { ensureTimetable } from "../lib/timetable/store.js";
import { cleanSettings, cleanItems, autoSchedule, computeMakeUps, holidayName, clashes, lecturerLoad, lectureDates, zonedToUtc, outlineLastWeek, sessionLecturer, hhmm, DAYS, DEFAULT_SETTINGS } from "../lib/timetable/schedule.js";
import { readDocxText, outlineWeeks, outlineCoordinator, matchStaff, NotAnOutlineFile } from "../lib/timetable/outline.js";
import { resolve as resolveClashes, weekClashCounts } from "../lib/timetable/resolve.js";
import { headerCode, findItem, expandUploads } from "../lib/timetable/bulk.js";
import { workload, signature } from "../lib/timetable/workload.js";
import { reviewTimetable } from "../lib/timetable/review.js";
import { topUpReminders, dropReminders, startReminderTopUp, alertTimetable } from "../lib/timetable/alerts.js";
import { timetablePdf, outlineTemplate, outlinePdf } from "../lib/timetable/files.js";

export const timetableRouter = Router();
startReminderTopUp(); // the coming week's lecture reminders, every 30 minutes (package 2)
timetableRouter.use("/staff/timetable", requireStaff, requireTool("timetable"));
timetableRouter.use("/student/timetable", requireStudent, requireTool("timetable"));
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 15 * 1024 * 1024 } });
const bad = (status, message) => Object.assign(new Error(message), { status });
const UUID = /^[0-9a-f-]{36}$/i;
const str = (x, n) => String(x ?? "").trim().slice(0, n);
const get = (path, fn) => timetableRouter.get(`/staff/timetable${path}`, ah(fn));
const post = (path, ...fns) => {
  const fn = fns.pop();
  timetableRouter.post(`/staff/timetable${path}`, ...fns, ah(fn));
};
const put = (path, fn) => timetableRouter.put(`/staff/timetable${path}`, ah(fn));
const del = (path, fn) => timetableRouter.delete(`/staff/timetable${path}`, ah(fn));
const q = (sql, args) => pool.query(sql, args).then((r) => r.rows);
const soft = (p) => p.catch(() => []);

// ---------------- who may do what
async function managedDepartments(staff) {
  await ensureTimetable(); // adds the coordinator column
  const rows = await q(
    `SELECT d.id, d.name, d.short_code, d.timetable_coordinator_staff_id AS coordinator_id, c.full_name AS coordinator_name,
            (d.head_staff_id = $2 OR $3) AS can_name
       FROM departments d LEFT JOIN staff c ON c.id = d.timetable_coordinator_staff_id
      WHERE d.institution_id = $1 AND (d.head_staff_id = $2 OR d.timetable_coordinator_staff_id = $2 OR $3) ORDER BY d.name`,
    [staff.institutionId, staff.staffId, !!staff.isInstitutionCoordinator]
  );
  // the HOD (or an institution coordinator) can name the timetable coordinator from the department's staff
  for (const d of rows) {
    d.coordinator = d.coordinator_id ? { id: d.coordinator_id, name: d.coordinator_name } : null;
    d.canName = !!d.can_name;
    d.staff = d.can_name ? (await q(`SELECT id, full_name AS name FROM staff WHERE department_id = $1 ORDER BY full_name`, [d.id])) : [];
    delete d.coordinator_id;
    delete d.coordinator_name;
    delete d.can_name;
  }
  return rows;
}
async function manageDept(departmentId, staff) {
  await ensureTimetable();
  if (!UUID.test(departmentId || "")) throw bad(404, "Department not found.");
  const [d] = await q(`SELECT id, name, short_code, head_staff_id, timetable_coordinator_staff_id FROM departments WHERE id = $1 AND institution_id = $2`, [departmentId, staff.institutionId]);
  if (!d) throw bad(404, "Department not found.");
  if (d.head_staff_id !== staff.staffId && d.timetable_coordinator_staff_id !== staff.staffId && !staff.isInstitutionCoordinator) throw bad(403, "Only the department's HOD, its timetable coordinator (named by the HOD) or an institution coordinator can make its timetable.");
  return d;
}
// Final (locked) timetable (2026-12): "Finalise" records who locked it and when; while it is final nothing that changes the days, times,
// settings or the courses on it can be done (placing, resolving, moving, saving) until a coordinator unlocks it. Outlines and printing stay open.
let lockReady = null;
function ensureLock() {
  if (!lockReady)
    lockReady = pool
      .query("ALTER TABLE tt_timetables ADD COLUMN IF NOT EXISTS finalised_at TIMESTAMPTZ; ALTER TABLE tt_timetables ADD COLUMN IF NOT EXISTS finalised_by UUID REFERENCES staff(id) ON DELETE SET NULL")
      .catch((e) => {
        lockReady = null;
        throw e;
      });
  return lockReady;
}
const notFinal = (t) => {
  if (t.finalised_at) throw bad(423, "This timetable is final (locked). A coordinator has to unlock it before it can be changed.");
};
async function myTimetable(id, staff) {
  await ensureTimetable();
  await ensureLock();
  if (!UUID.test(id || "")) throw bad(404, "Timetable not found.");
  const [t] = await q(`SELECT * FROM tt_timetables WHERE id = $1 AND institution_id = $2`, [id, staff.institutionId]);
  if (!t) throw bad(404, "Timetable not found.");
  await manageDept(t.department_id, staff);
  return t;
}
// The course's outline: coordinator, the HOD of its department, or an institution coordinator may change it;
// co-lecturers may read it.
async function outlineAccess(courseId, staff) {
  await ensureTimetable();
  if (!UUID.test(courseId || "")) throw bad(404, "Course not found.");
  const [c] = await q(
    `SELECT c.id, c.code, c.title, c.level, c.department_id, c.coordinator_id, d.head_staff_id, d.timetable_coordinator_staff_id,
            EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $3) AS on_team
       FROM courses c LEFT JOIN departments d ON d.id = c.department_id WHERE c.id = $1 AND c.institution_id = $2`,
    [courseId, staff.institutionId, staff.staffId]
  );
  if (!c) throw bad(404, "Course not found.");
  const edit = c.coordinator_id === staff.staffId || c.head_staff_id === staff.staffId || c.timetable_coordinator_staff_id === staff.staffId || !!staff.isInstitutionCoordinator;
  if (!edit && !c.on_team) throw bad(403, "Only the course coordinator, the HOD or the course's lecturers can open this outline.");
  return { course: c, edit };
}
async function team(courseIds) {
  if (!courseIds.length) return new Map();
  const rows = await q(
    `SELECT c.id AS course_id, c.coordinator_id AS staff_id, 'coordinator' AS role FROM courses c WHERE c.id = ANY($1) AND c.coordinator_id IS NOT NULL
     UNION SELECT ci.course_id, ci.staff_id, ci.role FROM course_invigilators ci WHERE ci.course_id = ANY($1) AND ci.role = 'co_lecturer'`,
    [courseIds]
  );
  const m = new Map();
  for (const r of rows) {
    if (!m.has(r.course_id)) m.set(r.course_id, []);
    if (!m.get(r.course_id).some((x) => x.staff_id === r.staff_id)) m.get(r.course_id).push(r);
  }
  return m;
}
async function staffNames(ids) {
  const list = [...new Set(ids.filter(Boolean))];
  if (!list.length) return {};
  return Object.fromEntries((await q(`SELECT id, full_name FROM staff WHERE id = ANY($1)`, [list])).map((s) => [s.id, s.full_name]));
}
// Put a lecturer on the course's team (as co-lecturer) so they can run the lectures they're given.
async function joinTeam(db, courseId, staffId, by) {
  await db.query(
    `INSERT INTO course_invigilators (course_id, staff_id, added_by, role)
     SELECT $1, $2, $3, 'co_lecturer' WHERE NOT EXISTS (SELECT 1 FROM courses WHERE id = $1 AND coordinator_id = $2)
     ON CONFLICT (course_id, staff_id) DO UPDATE SET role = 'co_lecturer'`,
    [courseId, staffId, by]
  );
}

// ---------------- the department's courses
async function departmentCourses(departmentId, sessionId, term, programmeId) {
  const hours = await soft(q(`SELECT course_id, hours_per_week FROM course_hours`, []));
  const hrs = new Map(hours.map((h) => [h.course_id, Number(h.hours_per_week)]));
  const rows = await q(
    `SELECT c.id, c.code, c.title, c.level, c.term, c.credit_units, c.coordinator_id FROM courses c
      WHERE c.department_id = $1 AND c.archived_at IS NULL AND ($2::uuid IS NULL OR c.academic_session_id = $2 OR c.academic_session_id IS NULL)
        AND ($3 = '' OR c.term IS NULL OR c.term = '' OR lower(c.term) = lower($3))
        AND ($4::uuid IS NULL OR c.programme_id = $4 OR c.programme_id IS NULL)
      ORDER BY c.level NULLS LAST, c.code`,
    [departmentId, sessionId || null, term || "", programmeId || null]
  );
  const tm = await team(rows.map((r) => r.id));
  return rows.map((c) => ({
    key: `c${c.id.slice(0, 8)}`,
    courseId: c.id,
    code: c.code,
    title: c.title,
    level: c.level,
    lecturers: (tm.get(c.id) || []).map((x) => x.staff_id),
    hoursPerWeek: hrs.get(c.id) || c.credit_units || 2,
    sessionHours: null,
    venue: "",
    slots: [],
  }));
}

// ---------------- overview for the page
get("/me", async (req, res) => {
  await ensureTimetable();
  const depts = await managedDepartments(req.staff);
  const [sess] = await q(`SELECT id, name, current_term FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1`, [req.staff.institutionId]);
  const timetables = depts.length
    ? await q(
        `SELECT t.id, t.title, t.term, t.status, t.department_id, t.session_id, t.updated_at, t.published_at, s.name AS session, t.programme_id, p.name AS programme, jsonb_array_length(t.items) AS courses
           FROM tt_timetables t LEFT JOIN academic_sessions s ON s.id = t.session_id LEFT JOIN programmes p ON p.id = t.programme_id WHERE t.department_id = ANY($1) ORDER BY t.updated_at DESC`,
        [depts.map((d) => d.id)]
      )
    : [];
  // courses whose outline I can make: those I coordinate, and every course of the departments I lead
  const courses = await q(
    `SELECT c.id, c.code, c.title, c.level, c.term, s.name AS session, (o.course_id IS NOT NULL) AS has_outline, jsonb_array_length(coalesce(o.weeks, '[]'::jsonb)) AS weeks
       FROM courses c LEFT JOIN departments d ON d.id = c.department_id LEFT JOIN tt_outlines o ON o.course_id = c.id LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
      WHERE c.institution_id = $1 AND c.archived_at IS NULL AND (c.coordinator_id = $2 OR d.head_staff_id = $2 OR d.timetable_coordinator_staff_id = $2
            OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2 AND ci.role = 'co_lecturer'))
      ORDER BY s.name DESC NULLS LAST, c.code LIMIT 800`,
    [req.staff.institutionId, req.staff.staffId]
  );
  // every session of the institution, so a timetable can be started for another session or semester
  const sessions = await q(`SELECT id, name, is_current, current_term FROM academic_sessions WHERE institution_id = $1 ORDER BY is_current DESC, name DESC LIMIT 30`, [req.staff.institutionId]);
  // the programmes of the departments (e.g. DPT, MSc, PhD): each can have its own timetable
  const programmes = depts.length ? await q(`SELECT id, name, department_id FROM programmes WHERE department_id = ANY($1) ORDER BY name`, [depts.map((d) => d.id)]) : [];
  res.json({ departments: depts, session: sess || null, sessions, programmes, timetables, courses, defaults: DEFAULT_SETTINGS });
});

// How many courses a new timetable would bring in for a department, session, semester and programme (shown before it is started)
get("/import-count", async (req, res) => {
  const d = await manageDept(req.query.departmentId, req.staff);
  const [cur] = await q(`SELECT id FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1`, [req.staff.institutionId]);
  const sid = req.query.sessionId && UUID.test(String(req.query.sessionId)) ? req.query.sessionId : cur?.id || null;
  const pid = req.query.programmeId && UUID.test(String(req.query.programmeId)) ? req.query.programmeId : null;
  const [n] = await q(
    `SELECT count(*)::int AS count, count(*) FILTER (WHERE c.programme_id IS NULL)::int AS no_programme FROM courses c
      WHERE c.department_id = $1 AND c.archived_at IS NULL AND ($2::uuid IS NULL OR c.academic_session_id = $2 OR c.academic_session_id IS NULL)
        AND ($3 = '' OR c.term IS NULL OR c.term = '' OR lower(c.term) = lower($3))
        AND ($4::uuid IS NULL OR c.programme_id = $4 OR c.programme_id IS NULL)`,
    [d.id, sid, String(req.query.term || "").slice(0, 40), pid]
  );
  res.json({ count: n?.count || 0, noProgramme: pid ? n?.no_programme || 0 : 0 });
});

// The HOD (or an institution coordinator) names the department's timetable coordinator, who can then make and update the timetable
// and the course outlines of the department. staffId null removes them.
put("/coordinator", async (req, res) => {
  await ensureTimetable();
  const depId = req.body?.departmentId;
  if (!UUID.test(depId || "")) throw bad(404, "Department not found.");
  const [d] = await q(`SELECT id, head_staff_id FROM departments WHERE id = $1 AND institution_id = $2`, [depId, req.staff.institutionId]);
  if (!d) throw bad(404, "Department not found.");
  if (d.head_staff_id !== req.staff.staffId && !req.staff.isInstitutionCoordinator) throw bad(403, "Only the HOD can name the timetable coordinator.");
  const id = req.body?.staffId || null;
  if (id) {
    if (!UUID.test(id)) throw bad(400, "Choose someone in the department.");
    const [ok] = await q(`SELECT 1 AS ok FROM staff WHERE id = $1 AND department_id = $2 AND institution_id = $3`, [id, d.id, req.staff.institutionId]);
    if (!ok) throw bad(400, "Choose someone in the department.");
  }
  await pool.query(`UPDATE departments SET timetable_coordinator_staff_id = $1 WHERE id = $2`, [id, d.id]);
  res.json({ ok: true, departments: await managedDepartments(req.staff) });
});

// people to allocate: the department's staff first, then anyone in the institution by name
get("/staff", async (req, res) => {
  const qq = str(req.query.q, 60);
  const dept = UUID.test(req.query.department || "") ? req.query.department : null;
  const rows = await q(
    `SELECT s.id, s.full_name AS name, d.short_code AS dept FROM staff s LEFT JOIN departments d ON d.id = s.department_id
      WHERE s.institution_id = $1 AND ($2 = '' OR s.full_name ILIKE '%' || $2 || '%') AND ($3::uuid IS NULL OR $2 <> '' OR s.department_id = $3)
      ORDER BY (s.department_id = $3) DESC NULLS LAST, s.full_name LIMIT 60`,
    [req.staff.institutionId, qq, dept]
  );
  res.json({ staff: rows });
});
get("/courses", async (req, res) => {
  const qq = str(req.query.q, 60);
  if (qq.length < 2) return res.json({ courses: [] });
  // the same course exists once for each session it has run in, so the timetable's own session and term are asked for
  const sid = UUID.test(String(req.query.sessionId || "")) ? String(req.query.sessionId) : null;
  const term = str(req.query.term, 40);
  const rows = await q(
    `SELECT c.id, c.code, c.title, c.level, c.credit_units, c.term, s.name AS session, d.short_code AS dept, ((SELECT count(*) FROM (SELECT s2.id FROM staff s2 WHERE s2.department_id = c.department_id UNION SELECT d2.head_staff_id FROM departments d2 WHERE d2.id = c.department_id AND d2.head_staff_id IS NOT NULL) x) <= 1) AS dept_solo
       FROM courses c LEFT JOIN departments d ON d.id = c.department_id LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
      WHERE c.institution_id = $1 AND c.archived_at IS NULL AND (c.code ILIKE '%' || $2 || '%' OR c.title ILIKE '%' || $2 || '%')
        AND ($3::uuid IS NULL OR c.academic_session_id = $3 OR c.academic_session_id IS NULL)
        AND ($4 = '' OR c.term IS NULL OR c.term = '' OR lower(c.term) = lower($4))
      ORDER BY s.name DESC NULLS LAST, c.code LIMIT 30`,
    [req.staff.institutionId, qq, sid, term]
  );
  res.json({ courses: rows });
});

// ---------------- timetables
post("/timetables", async (req, res) => {
  await ensureTimetable();
  const d = await manageDept(req.body?.departmentId, req.staff);
  const [cur] = await q(`SELECT id, name, current_term FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1`, [req.staff.institutionId]);
  // another session of the institution can be chosen (the next one, or an earlier one); the current session is the default
  const [chosen] = req.body?.sessionId && UUID.test(String(req.body.sessionId))
    ? await q(`SELECT id, name, current_term FROM academic_sessions WHERE id = $1 AND institution_id = $2`, [req.body.sessionId, req.staff.institutionId])
    : [];
  const sess = chosen || cur;
  const term = str(req.body?.term ?? (chosen ? "" : sess?.current_term) ?? "", 40);
  // a programme of the department can be chosen: its courses (and those with no programme set) come in
  const [prog] = req.body?.programmeId && UUID.test(String(req.body.programmeId)) ? await q(`SELECT id, name FROM programmes WHERE id = $1 AND department_id = $2`, [req.body.programmeId, d.id]) : [];
  const items = await departmentCourses(d.id, sess?.id, term, prog?.id);
  const title = str(req.body?.title, 120) || `${d.short_code || d.name}${prog ? ` ${prog.name}` : ""} timetable${sess ? ` · ${sess.name}` : ""}${term ? ` · ${term}` : ""}`;
  const [t] = await q(
    `INSERT INTO tt_timetables (institution_id, department_id, session_id, term, title, settings, items, created_by, programme_id) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
    [req.staff.institutionId, d.id, sess?.id || null, term, title, JSON.stringify(cleanSettings({})), JSON.stringify(items), req.staff.staffId, prog?.id || null]
  );
  res.status(201).json({ id: t.id, imported: items.length });
});

// The sessions of the institution's other timetables for the same session and semester, in the same weeks (a lecturer or a venue
// cannot be in two places, whichever programme or department the timetable belongs to). Their levels are dropped: two programmes
// can both have a 200 level.
async function otherSessions(t, settings) {
  const rows = await q(`SELECT id, title, settings, items FROM tt_timetables WHERE institution_id = $1 AND id <> $2 AND session_id IS NOT DISTINCT FROM $3 AND lower(term) = lower($4)`, [t.institution_id, t.id, t.session_id, t.term || ""]);
  const span = (s) => {
    const a = Date.parse(s.startDate || "");
    return Number.isFinite(a) ? [a, a + (s.weeks || 13) * 7 * 864e5] : null;
  };
  const mine = span(settings);
  const out = [];
  for (const r of rows) {
    const sp = span(cleanSettings(r.settings));
    if (mine && sp && (sp[1] <= mine[0] || mine[1] <= sp[0])) continue; // not in the same weeks
    for (const it of cleanItems(r.items)) if (it.slots.length) out.push({ ...it, level: null, group: null, from: { id: r.id, title: r.title } });
  }
  return out;
}
// Clashes of this timetable with the other timetables: the same lecturer or the same venue at the same time.
async function crossClashes(t, items) {
  const others = await otherSessions(t, cleanSettings(t.settings));
  const out = [];
  for (const it of items)
    for (const [j, s] of it.slots.entries())
      for (const o of others) {
        if (o.courseId && o.courseId === it.courseId) continue; // the same course in two timetables is one class for both programmes
        for (const so of o.slots) {
          if (!(s.day === so.day && s.start < so.start + so.len && so.start < s.start + s.len)) continue;
          const shared = it.lecturers.filter((x) => o.lecturers.includes(x));
          const va = s.venue || it.venue;
          const vb = so.venue || o.venue;
          const why = [];
          if (shared.length) why.push("same lecturer in another timetable");
          if (va && vb && va === vb) why.push(`same venue (${va}) in another timetable`);
          if (why.length) out.push({ a: { key: it.key, slot: j }, b: { key: "other", slot: 0 }, ext: { code: o.code, title: o.from.title, timetableId: o.from.id, lecturers: shared }, why, day: s.day, start: Math.max(s.start, so.start) });
        }
      }
  return out.slice(0, 60);
}

// Holiday make-ups (2026-12-13): the lectures lost to holidays and where each is made up (see computeMakeUps). olMap: { courseId -> outline weeks }.
async function makeUpsFor(t, items, settings, olMap) {
  const ol = olMap || new Map((await q(`SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)`, [items.map((i) => i.courseId).filter(Boolean)])).map((o) => [o.course_id, Array.isArray(o.weeks) ? o.weeks : []]));
  const r = computeMakeUps(items, settings, {
    lastWeek: (it) => outlineLastWeek(ol.get(it.courseId)),
    whoOf: (it, slot, week) => {
      const w = (ol.get(it.courseId) || []).find((x) => Number(x.week) === week);
      const id = sessionLecturer(it, slot, week, w?.lecturerId && UUID.test(String(w.lecturerId)) ? w.lecturerId : null);
      return id ? [id] : it.lecturers;
    },
    external: await otherSessions(t, settings),
  });
  const name = (m) => ({ ...m, holiday: holidayName(settings, m.lostDate) }); // the holiday's name, from Settings or the built-in list
  return { made: r.made.map(name), fix: r.fix.map(name) };
}
async function view(t) {
  const items = cleanItems(t.items);
  const settings = cleanSettings(t.settings);
  const ids = items.map((i) => i.courseId).filter(Boolean);
  const outlines = ids.length ? await q(`SELECT course_id, jsonb_array_length(weeks) AS weeks, weeks AS rows FROM tt_outlines WHERE course_id = ANY($1)`, [ids]) : [];
  // who the outline names for each week of a course: { courseId: { week: lecturerId } } (the grid and the print show one lecturer per session)
  const outlineLecturers = {};
  for (const o of outlines) {
    const m = {};
    for (const w of Array.isArray(o.rows) ? o.rows : []) if (w && UUID.test(String(w.lecturerId || ""))) m[Number(w.week)] = w.lecturerId;
    outlineLecturers[o.course_id] = m;
  }
  // the department's name can be shown in place of lecturer names; offered for courses whose department has only one person (head or staff)
  const deptRows = ids.length ? await q(`SELECT c.id, d.name, ((SELECT count(*) FROM (SELECT s2.id FROM staff s2 WHERE s2.department_id = c.department_id UNION SELECT d2.head_staff_id FROM departments d2 WHERE d2.id = c.department_id AND d2.head_staff_id IS NOT NULL) x) <= 1) AS solo FROM courses c JOIN departments d ON d.id = c.department_id WHERE c.id = ANY($1)`, [ids]) : [];
  const deptNames = Object.fromEntries(deptRows.map((r) => [r.id, r.name]));
  const deptChoice = deptRows.filter((r) => r.solo).map((r) => r.id);
  const wk = weekClashCounts(items, settings, new Map(outlines.map((o) => [o.course_id, Array.isArray(o.rows) ? o.rows : []])));
  const olMap = new Map(outlines.map((o) => [o.course_id, Array.isArray(o.rows) ? o.rows : []]));
  const wl = workload(items, settings, olMap, { caps: settings.workloadCaps });
  const coRows = ids.length ? await q(`SELECT id, coordinator_id FROM courses WHERE id = ANY($1) AND coordinator_id IS NOT NULL`, [ids]) : [];
  const coordinators = Object.fromEntries(coRows.map((r) => [r.id, r.coordinator_id])); // the course coordinator of each course, shown with an asterisk in the print
  const makeUps = await makeUpsFor(t, items, settings, olMap);
  const names = await staffNames([...makeUps.made.flatMap((m) => m.who), ...makeUps.fix.flatMap((m) => m.who), ...coRows.map((r) => r.coordinator_id), ...items.flatMap((i) => i.lecturers), ...Object.values(outlineLecturers).flatMap((m) => Object.values(m)), ...wl.before.list.map((g) => g.id)]);
  const [d] = await q(`SELECT name, short_code FROM departments WHERE id = $1`, [t.department_id]);
  const [s] = t.session_id ? await q(`SELECT name FROM academic_sessions WHERE id = $1`, [t.session_id]) : [null];
  const made = t.status === "published" ? (await q(`SELECT count(*)::int AS n FROM tt_lectures WHERE timetable_id = $1`, [t.id]))[0].n : 0;
  // How each lecture has gone, once the timetable is added to the department (2026-11-26): { "itemKey|week|slot": held | live | missed | upcoming }.
  // Held = started or finished; missed = still not started an hour after its time (the same rule as the report).
  const progress = {};
  if (t.status === "published")
    for (const r of await q(
      `SELECT tl.item_key, tl.week, tl.slot, CASE WHEN l.status = 'live' THEN 'live' WHEN l.status IN ('ended', 'ready') THEN 'held'
              WHEN l.status = 'scheduled' AND l.scheduled_at < now() - interval '1 hour' THEN 'missed' ELSE 'upcoming' END AS s
         FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id WHERE tl.timetable_id = $1`,
      [t.id]
    ))
      progress[`${r.item_key}|${r.week}|${r.slot}`] = r.s;
  // make-ups already made as lectures (same course, week and time), so the coordinator is not shown them again
  const madeUp = new Set();
  if (t.status === "published")
    for (const r of await q(`SELECT tl.item_key, tl.week, tl.slot, l.scheduled_at FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id WHERE tl.timetable_id = $1 AND tl.slot >= 100`, [t.id])) madeUp.add(`${r.item_key}|${r.week}|${r.slot}|${new Date(r.scheduled_at).getTime()}`);
  const allClashes = [...clashes(items).map((c) => (c.why.length === 1 && c.why[0] === "same lecturer" ? { ...c, weeks: wk.get(`${c.a.key}|${c.b.key}`) ?? null } : c)), ...(await crossClashes(t, items))];
  const wlSummary = { list: wl.before.list, least: wl.before.least, flagged: wl.before.flagged, kept: !!settings.workloadKept && settings.workloadKept === signature(wl.before) };
  const review = reviewTimetable({ items, settings, outlines: olMap, clashes: allClashes, workload: wlSummary, names });
  return {
    id: t.id,
    title: t.title,
    term: t.term,
    session: s?.name || null,
    department: d,
    departmentId: t.department_id,
    sessionId: t.session_id,
    status: t.status,
    finalised: t.finalised_at ? { at: t.finalised_at, by: t.finalised_by || null, byName: t.finalised_by ? (await staffNames([t.finalised_by]))[t.finalised_by] || "" : "" } : null,
    publishedAt: t.published_at,
    updatedAt: t.updated_at,
    settings,
    items,
    // a clash that is only "same lecturer" may not happen in any week once the weeks are shared out: say in how many weeks it does
    clashes: [...clashes(items).map((c) => (c.why.length === 1 && c.why[0] === "same lecturer" ? { ...c, weeks: wk.get(`${c.a.key}|${c.b.key}`) ?? null } : c)), ...(await crossClashes(t, items))],
    load: lecturerLoad(items, settings),
    // each lecturer's teaching hours over the semester, who is carrying much more than the least-loaded, and whether the coordinator has said to keep it
    workload: { list: wl.before.list.map((g) => ({ ...g, name: names[g.id] || "—" })), least: wl.before.least, flagged: wl.before.flagged, kept: !!settings.workloadKept && settings.workloadKept === signature(wl.before) },
    outlines: Object.fromEntries(outlines.map((o) => [o.course_id, o.weeks])),
    outlineLecturers,
    coordinators,
    makeUps: { ...makeUps, made: makeUps.made.map((m) => ({ ...m, applied: madeUp.has(`${m.key}|${m.week}|${100 + m.slotIndex}|${zonedToUtc(m.date, m.start, settings.timezone).getTime()}`) })) }, // lectures lost to holidays (applied = its lecture is already made): { made: [{ key, week, lostDate, date, day, start, len, who }], fix: [{ key, week, lostDate, who, why }] }
    outlineLast: Object.fromEntries(outlines.map((o) => [o.course_id, outlineLastWeek(o.rows)]).filter(([, w]) => w)), // the outline's last week overrides the Weeks setting
    review, // what needs the coordinator's attention, and why
    deptNames,
    deptChoice,
    names,
    lectures: made,
    progress,
  };
}
get("/timetables/:id", async (req, res) => res.json(await view(await myTimetable(req.params.id, req.staff))));
put("/timetables/:id", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  notFinal(t);
  const settings = req.body?.settings ? cleanSettings(req.body.settings) : cleanSettings(t.settings);
  const items = req.body?.items ? cleanItems(req.body.items) : cleanItems(t.items);
  const title = str(req.body?.title, 120) || t.title;
  const [n] = await q(`UPDATE tt_timetables SET title = $2, settings = $3, items = $4, updated_at = now() WHERE id = $1 RETURNING *`, [t.id, title, JSON.stringify(settings), JSON.stringify(items)]);
  if (n.status === "published") await topUpReminders(n.id).catch(() => {}); // reminder choices take effect at once
  res.json(await view(n));
});
// place every session that isn't fixed by hand (saves the result)
post("/timetables/:id/auto", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  notFinal(t);
  const settings = cleanSettings(req.body?.settings || t.settings);
  const items = cleanItems(req.body?.items || t.items);
  // the sessions of the other timetables (other programmes) count as taken: a lecturer is not put where they teach elsewhere
  const coRows = items.some((i) => i.courseId) ? await q(`SELECT id, coordinator_id FROM courses WHERE id = ANY($1) AND coordinator_id IS NOT NULL`, [items.map((i) => i.courseId).filter(Boolean)]) : [];
  const r = autoSchedule(items, settings, { relaxLecturers: !!req.body?.relaxLecturers, external: await otherSessions(t, settings), coordinators: Object.fromEntries(coRows.map((c) => [c.id, c.coordinator_id])) });
  const [n] = await q(`UPDATE tt_timetables SET settings = $2, items = $3, updated_at = now() WHERE id = $1 RETURNING *`, [t.id, JSON.stringify(settings), JSON.stringify(r.items)]);
  const who = await staffNames(r.unplaced.flatMap((u) => u.lecturerIds || []));
  res.json({ ...(await view(n)), unplaced: r.unplaced.map((u) => ({ ...u, lecturerNames: (u.lecturerIds || []).map((x) => who[x]).filter(Boolean) })), offDays: r.moved }); // offDays: courses with no session on a day its lecturers asked for
});
// Step 1 shares out the weeks of team-taught courses so no lecturer is in two places; step 2 suggests (or, if asked, makes) swaps of
// equal-length sessions or moves to free hours for what step 1 cannot fix. Preview changes nothing; apply returns what is needed to undo.
async function editableCourseIds(t, items, staff) {
  const ids = items.map((i) => i.courseId).filter(Boolean);
  if (!ids.length) return new Set();
  const rows = await q(`SELECT id, department_id, coordinator_id FROM courses WHERE id = ANY($1)`, [ids]);
  return new Set(rows.filter((c) => staff.isInstitutionCoordinator || c.department_id === t.department_id || c.coordinator_id === staff.staffId).map((c) => c.id));
}
post("/timetables/:id/resolve", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  if (req.body?.apply === true) notFinal(t); // the preview changes nothing
  const settings = cleanSettings(t.settings);
  const items = cleanItems(t.items);
  const ids = items.map((i) => i.courseId).filter(Boolean);
  // the other timetables' sessions (other programmes) are fixed: nobody is put where they teach elsewhere
  const extra = (await otherSessions(t, settings)).filter((o) => !(o.courseId && ids.includes(o.courseId)));
  const allIds = [...new Set([...ids, ...extra.map((o) => o.courseId).filter(Boolean)])];
  const rows = allIds.length ? await q(`SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)`, [allIds]) : [];
  const outlines = new Map(rows.map((o) => [o.course_id, o.weeks || []]));
  const editable = await editableCourseIds(t, items, req.staff);
  const fixedCourses = new Set(ids.filter((id) => !editable.has(id)));
  const pins = new Set((Array.isArray(req.body?.pins) ? req.body.pins : []).filter((p) => UUID.test(String(p?.courseId || ""))).map((p) => `${p.courseId}|${Math.round(Number(p.week))}`));
  const apply = req.body?.apply === true;
  const allowMoves = req.body?.allowMoves === true;
  const r = resolveClashes(items, settings, outlines, { allowMoves, pins, fixedCourses: new Set([...fixedCourses, ...extra.map((o) => o.courseId).filter(Boolean)]), extraItems: extra });
  const who = await staffNames([...r.weekChanges.flatMap((x) => [x.from, x.to]), ...r.remaining.map((x) => x.lecturerId), ...r.shares.flatMap((s) => [...Object.keys(s.before), ...Object.keys(s.after)])]);
  const nm = (id) => who[id] || "—";
  const out = {
    applied: false,
    before: r.before,
    after: r.after,
    weekChanges: r.weekChanges.map((x) => ({ courseId: x.courseId, code: x.code, week: x.week, from: nm(x.from), to: nm(x.to) })),
    shares: r.shares.map((s) => ({ code: s.code, before: Object.entries(s.before).map(([id, n]) => ({ name: nm(id), weeks: n })), after: Object.entries(s.after).map(([id, n]) => ({ name: nm(id), weeks: n })) })),
    slotChanges: r.slotChanges,
    suggestions: r.suggestions,
    remaining: r.remaining.map((x) => ({ a: x.a, b: x.b, lecturer: nm(x.lecturerId), weeks: x.weeks })),
    fixedCourses: items.filter((i) => fixedCourses.has(i.courseId)).map((i) => i.code),
    noOutline: items.filter((i) => i.courseId && !(outlines.get(i.courseId) || []).length && i.lecturers.length > 1).map((i) => i.code),
  };
  if (apply) {
    const byCourse = new Map();
    for (const x of r.weekChanges) {
      if (!x.courseId || !editable.has(x.courseId)) continue;
      if (!byCourse.has(x.courseId)) byCourse.set(x.courseId, []);
      byCourse.get(x.courseId).push(x);
    }
    const undo = { outlines: [], items: t.items };
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      for (const [courseId, list] of byCourse) {
        const weeks = outlines.get(courseId) || [];
        const prev = list.map((x) => ({ week: x.week, lecturerId: weeks.find((w) => Number(w.week) === x.week)?.lecturerId || null }));
        const next = weeks.map((w) => {
          const ch = list.find((x) => x.week === Number(w.week));
          return ch ? { ...w, lecturerId: ch.to } : w;
        });
        await c.query(`UPDATE tt_outlines SET weeks = $2, updated_by = $3, updated_at = now() WHERE course_id = $1`, [courseId, JSON.stringify(next), req.staff.staffId]);
        for (const x of list) await joinTeam(c, courseId, x.to, req.staff.staffId);
        undo.outlines.push({ courseId, weeks: prev });
      }
      if (r.slotChanges.length) await c.query(`UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1`, [t.id, JSON.stringify(cleanItems(r.items))]);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
    const [n] = await q(`SELECT * FROM tt_timetables WHERE id = $1`, [t.id]);
    out.applied = true;
    out.undo = undo;
    out.timetable = await view(n);
    out.republish = t.status === "published";
  }
  res.json(out);
});
post("/timetables/:id/resolve/undo", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  notFinal(t);
  const items = cleanItems(t.items);
  const onTt = new Set(items.map((i) => i.courseId).filter(Boolean));
  const editable = await editableCourseIds(t, items, req.staff);
  const u = req.body?.undo || {};
  const c = await pool.connect();
  try {
    await c.query("BEGIN");
    for (const o of Array.isArray(u.outlines) ? u.outlines : []) {
      if (!UUID.test(String(o?.courseId || "")) || !onTt.has(o.courseId) || !editable.has(o.courseId)) continue;
      const [cur] = (await c.query(`SELECT weeks FROM tt_outlines WHERE course_id = $1`, [o.courseId])).rows;
      if (!cur) continue;
      const prev = new Map((Array.isArray(o.weeks) ? o.weeks : []).map((w) => [Math.round(Number(w.week)), UUID.test(String(w.lecturerId || "")) ? w.lecturerId : null]));
      const next = (cur.weeks || []).map((w) => (prev.has(Number(w.week)) ? { ...w, lecturerId: prev.get(Number(w.week)) } : w));
      await c.query(`UPDATE tt_outlines SET weeks = $2, updated_by = $3, updated_at = now() WHERE course_id = $1`, [o.courseId, JSON.stringify(next), req.staff.staffId]);
    }
    for (const m of Array.isArray(u.team) ? u.team : []) if (UUID.test(String(m?.courseId || "")) && UUID.test(String(m?.staffId || "")) && onTt.has(m.courseId) && editable.has(m.courseId)) await joinTeam(c, m.courseId, m.staffId, req.staff.staffId);
    if (Array.isArray(u.items)) await c.query(`UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1`, [t.id, JSON.stringify(cleanItems(u.items))]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  const [n] = await q(`SELECT * FROM tt_timetables WHERE id = $1`, [t.id]);
  res.json(await view(n));
});
// Workload balance: preview the hand-overs that would even out the teaching hours, apply the ones the coordinator picks (undo uses
// /resolve/undo), or keep the assignment as it is. "caps" = { staffId: most lecture hours a week } for senior academics with other duties: never given more than that, and not compared with the others.
post("/timetables/:id/workload", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  if (req.body?.caps || req.body?.targets || req.body?.keep === true || req.body?.apply === true) notFinal(t); // the preview changes nothing
  let settings = cleanSettings(t.settings);
  const items = cleanItems(t.items);
  const ids = items.map((i) => i.courseId).filter(Boolean);
  const rows = ids.length ? await q(`SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)`, [ids]) : [];
  const outlines = new Map(rows.map((o) => [o.course_id, o.weeks || []]));
  const editable = await editableCourseIds(t, items, req.staff);
  const save = async (patch) => {
    settings = cleanSettings({ ...settings, ...patch });
    await pool.query(`UPDATE tt_timetables SET settings = $2, updated_at = now() WHERE id = $1`, [t.id, JSON.stringify(settings)]);
  };
  if (req.body?.caps && typeof req.body.caps === "object") await save({ workloadCaps: req.body.caps, workloadKept: "" });
  if (req.body?.targets && typeof req.body.targets === "object") await save({ workloadTargets: req.body.targets, workloadKept: "" });
  const fixedCourses = new Set(ids.filter((id) => !editable.has(id)));
  const skip = new Set((Array.isArray(req.body?.skip) ? req.body.skip : []).filter((p) => UUID.test(String(p?.courseId || ""))).map((p) => `${p.courseId}|${Math.round(Number(p.week))}`));
  const w = workload(items, settings, outlines, { caps: settings.workloadCaps, targets: settings.workloadTargets, wholeCourses: req.body?.whole === true, fixedCourses, skip });
  if (req.body?.keep === true) {
    await save({ workloadKept: signature(w.before) });
    const [n] = await q(`SELECT * FROM tt_timetables WHERE id = $1`, [t.id]);
    return res.json({ kept: true, timetable: await view(n) });
  }
  const who = await staffNames([...w.moves.flatMap((m) => [m.from, m.to]), ...w.stuck.map((x) => x.who), ...w.before.list.map((g) => g.id), ...Object.keys(settings.workloadCaps), ...Object.keys(settings.workloadTargets), ...w.relieved.map((x) => x.who)]);
  const nm = (id) => who[id] || "—";
  const side = (s) => ({ least: s.least, flagged: s.flagged.map(nm), list: s.list.map((g) => ({ ...g, name: nm(g.id) })) });
  const out = { applied: false, ratio: w.ratio, before: side(w.before), after: side(w.after), moves: w.moves.map((m) => ({ ...m, fromName: nm(m.from), toName: nm(m.to) })),
    noOutline: w.noOutline,
    stuck: w.stuck.map((x) => ({ ...x, name: nm(x.who) })),
    caps: Object.entries(settings.workloadCaps).map(([id, hours]) => ({ id, name: nm(id), hours })),
    targets: Object.entries(settings.workloadTargets).map(([id, hours]) => ({ id, name: nm(id), hours })),
    relieved: w.relieved.map((x) => ({ ...x, name: nm(x.who) })), short: w.short.map((x) => ({ ...x, name: nm(x.id) })), span: w.span, whole: req.body?.whole === true, fixedCourses: items.filter((i) => fixedCourses.has(i.courseId)).map((i) => i.code) };
  if (req.body?.apply === true) {
    // apply exactly the moves the coordinator chose, each re-checked: on the timetable, editable, the person is on the course's team, the week has an outline topic
    const chosen = (Array.isArray(req.body?.moves) ? req.body.moves : []).filter((m) => UUID.test(String(m?.courseId || "")) && UUID.test(String(m?.to || "")));
    // a lecturer asked for more hours may join a course team to take them (the move says join: true); they must be staff of this institution
    const joinIds = [...new Set(chosen.filter((m) => m.join === true).map((m) => m.to))];
    const okJoin = new Set(joinIds.length ? (await q(`SELECT id FROM staff WHERE id = ANY($1) AND institution_id = $2`, [joinIds, req.staff.institutionId])).map((r) => r.id) : []);
    const joined = new Map(); // courseId -> [staffId] added to the course team
    const byCourse = new Map();
    for (const m of chosen) {
      const it = items.find((i) => i.courseId === m.courseId);
      const weeks = outlines.get(m.courseId) || [];
      const row = weeks.find((x) => Number(x.week) === Math.round(Number(m.week)));
      if (!it || !editable.has(m.courseId) || !row?.lecturerId) continue;
      const team = new Set([...it.lecturers, ...weeks.map((x) => x.lecturerId).filter(Boolean)]);
      if (!team.has(m.to)) {
        if (!(m.join === true && okJoin.has(m.to))) continue;
        joined.set(m.courseId, [...new Set([...(joined.get(m.courseId) || []), m.to])]);
      }
      if (!byCourse.has(m.courseId)) byCourse.set(m.courseId, []);
      byCourse.get(m.courseId).push({ week: Math.round(Number(m.week)), to: m.to });
    }
    const undo = { outlines: [], items: t.items };
    const c = await pool.connect();
    try {
      await c.query("BEGIN");
      for (const [courseId, list] of byCourse) {
        const weeks = outlines.get(courseId) || [];
        const prev = list.map((x) => ({ week: x.week, lecturerId: weeks.find((r) => Number(r.week) === x.week)?.lecturerId || null }));
        const next = weeks.map((r) => {
          const ch = list.find((x) => x.week === Number(r.week));
          return ch ? { ...r, lecturerId: ch.to } : r;
        });
        await c.query(`UPDATE tt_outlines SET weeks = $2, updated_by = $3, updated_at = now() WHERE course_id = $1`, [courseId, JSON.stringify(next), req.staff.staffId]);
        for (const x of list) await joinTeam(c, courseId, x.to, req.staff.staffId);
        undo.outlines.push({ courseId, weeks: prev });
      }
      // the timetable's own list of lecturers for a course follows (so clashes on the grid know about the new lecturer)
      // optional: take a lecturer off a course completely, once none of their weeks is left in it
      const relieve = (Array.isArray(req.body?.relieve) ? req.body.relieve : []).filter((r) => UUID.test(String(r?.courseId || "")) && UUID.test(String(r?.staffId || "")) && editable.has(r.courseId));
      const dropped = new Map();
      for (const r of relieve) {
        const weeks = outlines.get(r.courseId) || [];
        const moved = new Set((byCourse.get(r.courseId) || []).map((x) => x.week));
        const stillNamed = weeks.some((x) => x.lecturerId === r.staffId && !moved.has(Number(x.week)));
        const [co] = (await c.query(`SELECT coordinator_id FROM courses WHERE id = $1`, [r.courseId])).rows;
        if (stillNamed || co?.coordinator_id === r.staffId) continue; // not emptied, or the course coordinator: stays
        await c.query(`DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2`, [r.courseId, r.staffId]);
        dropped.set(r.courseId, [...(dropped.get(r.courseId) || []), r.staffId]);
      }
      if (joined.size || dropped.size) {
        const next = items.map((it) => (joined.has(it.courseId) || dropped.has(it.courseId) ? { ...it, lecturers: [...new Set([...it.lecturers, ...(joined.get(it.courseId) || [])])].filter((x) => !(dropped.get(it.courseId) || []).includes(x)) } : it));
        await c.query(`UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1`, [t.id, JSON.stringify(cleanItems(next))]);
      }
      undo.team = [...dropped].flatMap(([courseId, ids]) => ids.map((staffId) => ({ courseId, staffId })));
      out.relievedDone = [...dropped.values()].reduce((a, l) => a + l.length, 0);
      await c.query("COMMIT");
    } catch (e) {
      await c.query("ROLLBACK").catch(() => {});
      throw e;
    } finally {
      c.release();
    }
    const [n] = await q(`SELECT * FROM tt_timetables WHERE id = $1`, [t.id]);
    out.applied = true;
    out.changed = [...byCourse.values()].reduce((a, l) => a + l.length, 0);
    out.undo = undo;
    out.timetable = await view(n);
    out.republish = t.status === "published";
  }
  res.json(out);
});
// bring in department courses that aren't on the timetable yet
post("/timetables/:id/import", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  notFinal(t);
  const items = cleanItems(t.items);
  const have = new Set(items.map((i) => i.courseId).filter(Boolean));
  const add = (await departmentCourses(t.department_id, t.session_id, t.term, t.programme_id)).filter((c) => !have.has(c.courseId));
  const [n] = await q(`UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1 RETURNING *`, [t.id, JSON.stringify(cleanItems([...items, ...add]))]);
  res.json({ ...(await view(n)), added: add.length });
});
del("/timetables/:id", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  notFinal(t);
  if (t.status === "published") throw bad(409, "Remove it from the department first (its scheduled lectures are removed with it).");
  await pool.query(`DELETE FROM tt_timetables WHERE id = $1`, [t.id]);
  res.json({ ok: true });
});

// ---------------- add to the department: scheduled lectures for every session
async function uniqueCode(db, courseCode) {
  for (let k = 0; k < 10; k++) {
    const code = `${String(courseCode || "LEC").replace(/\s+/g, "")}-L-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    if (!(await db.query("SELECT 1 FROM lectures WHERE code = $1", [code])).rowCount) return code;
  }
  throw bad(500, "Could not make a lecture code.");
}
post("/timetables/:id/publish", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  const settings = cleanSettings(t.settings);
  if (!settings.startDate) throw bad(400, "Set the date teaching starts (Settings) before adding the timetable to the department.");
  let items = cleanItems(t.items).filter((i) => i.courseId && i.slots.length);
  if (!items.length) throw bad(400, "No course has a time on the timetable yet. Place the courses first.");
  // a clash that is only "same lecturer" is not one when the outlines give the two courses different lecturers in every week they meet
  const allItems = cleanItems(t.items);
  const olRows = await q(`SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)`, [allItems.map((i) => i.courseId).filter(Boolean)]);
  const wkc = weekClashCounts(allItems, settings, new Map(olRows.map((o) => [o.course_id, o.weeks || []])));
  const cl = [...clashes(allItems).filter((c) => !(c.why.length === 1 && c.why[0] === "same lecturer" && wkc.get(`${c.a.key}|${c.b.key}`) === 0)), ...(await crossClashes(t, allItems))];
  if (cl.length && !req.body?.allowClashes) throw bad(409, `${cl.length} clash${cl.length === 1 ? "" : "es"} on the timetable. Fix ${cl.length === 1 ? "it" : "them"}, or publish anyway.`);
  const ups = await makeUpsFor(t, allItems, settings); // lectures lost to holidays, made up in the same week
  const courses = new Map((await q(`SELECT id, code, coordinator_id FROM courses WHERE id = ANY($1) AND institution_id = $2`, [items.map((i) => i.courseId), req.staff.institutionId])).map((c) => [c.id, c]));
  const outlines = new Map((await q(`SELECT course_id, weeks FROM tt_outlines WHERE course_id = ANY($1)`, [[...courses.keys()]])).map((o) => [o.course_id, o.weeks || []]));
  // A lecture needs a topic and a lecturer, which come from the course's outline, so a course with no outline is never
  // scheduled. The person is asked once; noOutline "skip" leaves those courses out (and takes out any lectures they already
  // had that haven't started).
  items = items.filter((i) => !i.external); // taught elsewhere: shown on the timetable, but no lectures are made here
  const missing = items.filter((i) => !(outlines.get(i.courseId) || []).length);
  if (missing.length) {
    if (req.body?.noOutline !== "skip") {
      const codes = missing.map((i) => courses.get(i.courseId)?.code || i.code || "?");
      return res.status(409).json({ error: `${codes.length} course${codes.length === 1 ? " has" : "s have"} no outline yet (no weekly topics or lecturers): ${codes.join(", ")}.`, needOutline: codes });
    }
    items = items.filter((i) => (outlines.get(i.courseId) || []).length);
    if (!items.length) throw bad(400, "None of the courses on the timetable has an outline yet. Add the weekly topics and lecturers to a course (Course outlines) first.");
  }
  const c = await pool.connect();
  const counts = { created: 0, updated: 0, removed: 0, kept: 0 };
  let changed = new Map();
  try {
    await c.query("BEGIN");
    await c.query("SELECT id FROM tt_timetables WHERE id = $1 FOR UPDATE", [t.id]);
    const old = new Map((await c.query(`SELECT tl.lecture_id, tl.item_key, tl.week, tl.slot, tl.course_id, l.status, l.title, l.scheduled_at, l.created_by FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id WHERE tl.timetable_id = $1`, [t.id])).rows.map((r) => [`${r.item_key}|${r.week}|${r.slot}`, r]));
    // courses whose lectures were created or changed, and the lecturers concerned (for the alerts)
    changed = new Map();
    const mark = (cid, who) => {
      if (!changed.has(cid)) changed.set(cid, { lecturers: new Set() });
      if (who) changed.get(cid).lecturers.add(who);
    };
    const keep = new Set();
    for (const it of items) {
      const course = courses.get(it.courseId);
      if (!course) continue;
      const weeks = new Map((outlines.get(it.courseId) || []).map((w) => [Number(w.week), w]));
      const slots = [...it.slots].sort((a, b) => a.day - b.day || a.start - b.start);
      const used = new Set();
      const lastWeek = outlineLastWeek(outlines.get(it.courseId)); // a 12-week outline gives 12 weeks of lectures, whatever Weeks says
      // one lecture of this course: week, time, the slot's number (make-ups use 100 + the slot's number), and the words added to its title
      const lectureFor = async (week, at, k, slot, extra) => {
        const ow = weeks.get(week);
        const lecturer = sessionLecturer(it, slot, week, ow?.lecturerId && UUID.test(ow.lecturerId) ? ow.lecturerId : null) || course.coordinator_id || req.staff.staffId;
        used.add(lecturer);
        const title = `Week ${week}: ${it.practical ? "Practical: " : ""}${ow?.topic ? ow.topic : "Lecture"}${extra || (slots.length > 1 ? ` (${DAYS[slot.day]})` : "")}`.slice(0, 200);
        const key = `${it.key}|${week}|${k}`;
        keep.add(key);
        const was = old.get(key);
        if (was) {
          if (was.status === "scheduled") {
            if (was.title !== title || new Date(was.scheduled_at).getTime() !== at.getTime() || was.created_by !== lecturer) {
              await c.query(`UPDATE lectures SET title = $2, scheduled_at = $3, created_by = $4, week_number = $5 WHERE id = $1`, [was.lecture_id, title, at.toISOString(), lecturer, week]);
              counts.updated++;
              mark(course.id, lecturer);
              if (was.created_by && was.created_by !== lecturer) mark(course.id, was.created_by);
            }
          } else counts.kept++;
          return;
        }
        const code = await uniqueCode(c, course.code);
        const [l] = (
          await c.query(
            `INSERT INTO lectures (institution_id, course_id, code, title, week_number, kind, created_by, scheduled_at) VALUES ($1,$2,$3,$4,$5,'live',$6,$7) RETURNING id`,
            [req.staff.institutionId, course.id, code, title, week, lecturer, at.toISOString()]
          )
        ).rows;
        await c.query(`INSERT INTO tt_lectures (lecture_id, timetable_id, course_id, item_key, week, slot) VALUES ($1,$2,$3,$4,$5,$6)`, [l.id, t.id, course.id, it.key, week, k]);
        counts.created++;
        mark(course.id, lecturer);
      };
      for (const [k, slot] of slots.entries()) for (const { week, at } of lectureDates(settings, slot, lastWeek)) await lectureFor(week, at, k, slot, "");
      // a lecture lost to a holiday and made up in the same week (another day): its own lecture, slot number 100 + the lost slot's
      for (const m of ups.made.filter((x) => x.key === it.key)) {
        const dt = new Date(`${m.lostDate}T00:00:00Z`);
        const lost = `${DAYS[m.lostDay].slice(0, 3)} ${dt.getUTCDate()} ${dt.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
        await lectureFor(m.week, zonedToUtc(m.date, m.start, settings.timezone), 100 + m.slotIndex, { ...slots[m.slotIndex], day: m.day, start: m.start }, ` (make-up for ${lost}, a holiday)`);
      }
      for (const s of new Set([...used, ...it.lecturers])) await joinTeam(c, course.id, s, req.staff.staffId);
    }
    // sessions no longer on the timetable: remove their lectures if they haven't started
    for (const [key, r] of old)
      if (!keep.has(key) && r.status === "scheduled") {
        await c.query(`DELETE FROM lectures WHERE id = $1`, [r.lecture_id]);
        counts.removed++;
        mark(r.course_id, r.created_by);
      }
    await c.query(`UPDATE tt_timetables SET status = 'published', published_at = now(), published_by = $2, updated_at = now() WHERE id = $1`, [t.id, req.staff.staffId]);
    await c.query("COMMIT");
  } catch (e) {
    await c.query("ROLLBACK").catch(() => {});
    throw e;
  } finally {
    c.release();
  }
  // reminders for the coming week, and alerts to the lecturers and students concerned (they don't hold up the answer)
  const reminders = await topUpReminders(t.id).catch((e) => (console.warn("[timetable] reminders", e.message), 0));
  alertTimetable({ title: t.title, first: t.status !== "published", changes: changed }).catch((e) => console.warn("[timetable] alerts", e.message));
  res.json({ ...counts, reminders, alerted: changed.size, ...(await view((await q(`SELECT * FROM tt_timetables WHERE id = $1`, [t.id]))[0])) });
});
// Finalise: lock the timetable. Unlock: only the people who can make it (the HOD, the timetable coordinator named by the HOD, an institution coordinator).
post("/timetables/:id/finalise", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  if (t.finalised_at) return res.json(await view(t));
  const placed = cleanItems(t.items).some((i) => i.courseId && i.slots.length);
  if (!placed) throw bad(400, "Nothing is placed on the timetable yet.");
  const [n] = await q(`UPDATE tt_timetables SET finalised_at = now(), finalised_by = $2 WHERE id = $1 RETURNING *`, [t.id, req.staff.staffId]);
  res.json(await view(n));
});
post("/timetables/:id/unlock", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  const [n] = await q(`UPDATE tt_timetables SET finalised_at = NULL, finalised_by = NULL WHERE id = $1 RETURNING *`, [t.id]);
  res.json(await view(n));
});
post("/timetables/:id/unpublish", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  notFinal(t);
  await dropReminders(t.id);
  const r = await pool.query(`DELETE FROM lectures WHERE id IN (SELECT tl.lecture_id FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id WHERE tl.timetable_id = $1 AND l.status = 'scheduled')`, [t.id]);
  await pool.query(`DELETE FROM tt_lectures WHERE timetable_id = $1`, [t.id]); // lectures already held stay in Classroom
  await pool.query(`UPDATE tt_timetables SET status = 'draft', updated_at = now() WHERE id = $1`, [t.id]);
  res.json({ removed: r.rowCount });
});

// ---------------- reports
const HELD = "l.status IN ('live', 'ended', 'ready')";
const MISSED = "l.status = 'scheduled' AND l.scheduled_at < now() - interval '1 hour'";
get("/timetables/:id/report", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  const sum = (by) =>
    q(
      `SELECT ${by} AS k, count(*)::int AS total, count(*) FILTER (WHERE ${HELD})::int AS held, count(*) FILTER (WHERE ${MISSED})::int AS missed,
              count(*) FILTER (WHERE l.status = 'scheduled' AND l.scheduled_at >= now() - interval '1 hour')::int AS upcoming
         FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id WHERE tl.timetable_id = $1 GROUP BY ${by}`,
      [t.id]
    );
  const byCourse = await sum("l.course_id");
  const byLecturer = await sum("l.created_by");
  const courses = Object.fromEntries((await q(`SELECT id, code, title FROM courses WHERE id = ANY($1)`, [byCourse.map((x) => x.k)])).map((c) => [c.id, c]));
  const names = await staffNames(byLecturer.map((x) => x.k));
  const missed = await q(
    `SELECT l.id, l.title, l.scheduled_at, c.code, s.full_name AS lecturer, (SELECT settings->>'timezone' FROM tt_timetables WHERE id = tl.timetable_id) AS tz FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id JOIN courses c ON c.id = l.course_id
       LEFT JOIN staff s ON s.id = l.created_by WHERE tl.timetable_id = $1 AND ${MISSED} ORDER BY l.scheduled_at DESC LIMIT 40`,
    [t.id]
  );
  res.json({
    courses: byCourse.map((x) => ({ ...x, code: courses[x.k]?.code, title: courses[x.k]?.title })).sort((a, b) => String(a.code).localeCompare(String(b.code))),
    lecturers: byLecturer.map((x) => ({ ...x, name: names[x.k] || "—" })).sort((a, b) => a.name.localeCompare(b.name)),
    missed,
  });
});

// my lectures this week (overview card), and for an HOD the department's week
get("/week", async (req, res) => {
  await ensureTimetable();
  const me = req.staff.staffId;
  const mine = await q(
    `SELECT l.id, l.title, l.scheduled_at, l.status, l.course_id, c.code, t.settings->>'timezone' AS tz FROM lectures l JOIN courses c ON c.id = l.course_id
       LEFT JOIN tt_lectures tl ON tl.lecture_id = l.id LEFT JOIN tt_timetables t ON t.id = tl.timetable_id
      WHERE l.created_by = $1 AND l.scheduled_at IS NOT NULL AND l.status IN ('scheduled', 'live') AND l.scheduled_at > now() - interval '7 days' AND l.scheduled_at < now() + interval '7 days'
      ORDER BY l.scheduled_at LIMIT 20`,
    [me]
  );
  const missedMine = (await q(`SELECT count(*)::int AS n FROM lectures l WHERE l.created_by = $1 AND ${MISSED} AND l.scheduled_at > now() - interval '14 days'`, [me]))[0].n;
  const depts = await q(`SELECT id, short_code, name FROM departments WHERE institution_id = $1 AND (head_staff_id = $2 OR timetable_coordinator_staff_id = $2)`, [req.staff.institutionId, me]);
  const department = depts.length
    ? (
        await q(
          `SELECT count(*) FILTER (WHERE ${HELD} AND l.scheduled_at > now() - interval '7 days')::int AS held,
                  count(*) FILTER (WHERE ${MISSED} AND l.scheduled_at > now() - interval '7 days')::int AS missed,
                  count(*) FILTER (WHERE l.status = 'scheduled' AND l.scheduled_at >= now() - interval '1 hour' AND l.scheduled_at < now() + interval '7 days')::int AS upcoming
             FROM tt_lectures tl JOIN tt_timetables t ON t.id = tl.timetable_id JOIN lectures l ON l.id = tl.lecture_id WHERE t.department_id = ANY($1)`,
          [depts.map((d) => d.id)]
        )
      )[0]
    : null;
  res.json({ lectures: mine, missed: missedMine, department: department && { ...department, name: depts.map((d) => d.short_code || d.name).join(", ") } });
});

// For the Start button on the timetable: my lecture for each session of a timetable, { "<item_key>|<slot>": { id, title, at, status } }.
// The one that is live, else the earliest of mine not started yet (a late one counts, up to two weeks back).
get("/timetables/:id/my-lectures", async (req, res) => {
  await ensureTimetable();
  if (!UUID.test(req.params.id || "")) throw bad(404, "Timetable not found.");
  const rows = await q(
    `SELECT tl.item_key, tl.slot, l.id, l.title, l.scheduled_at, l.status FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id JOIN tt_timetables t ON t.id = tl.timetable_id
      WHERE tl.timetable_id = $1 AND t.institution_id = $2 AND l.created_by = $3 AND l.status IN ('scheduled', 'live') AND l.scheduled_at > now() - interval '14 days'
      ORDER BY (l.status = 'live') DESC, l.scheduled_at`,
    [req.params.id, req.staff.institutionId, req.staff.staffId]
  );
  const out = {};
  for (const r of rows) {
    const k = `${r.item_key}|${r.slot}`;
    if (!out[k]) out[k] = { id: r.id, title: r.title, at: r.scheduled_at, status: r.status };
  }
  res.json({ lectures: out });
});

// ---------------- course outlines
get("/courses/:cid/outline", async (req, res) => {
  await ensureTimetable();
  const { course, edit } = await outlineAccess(req.params.cid, req.staff);
  const [o] = await q(`SELECT weeks, source, file_name, (file_data IS NOT NULL) AS has_file, updated_at, updated_by FROM tt_outlines WHERE course_id = $1`, [course.id]);
  const tm = (await team([course.id])).get(course.id) || [];
  const names = await staffNames([...tm.map((x) => x.staff_id), ...(o?.weeks || []).map((w) => w.lecturerId), o?.updated_by]);
  res.json({
    course: { id: course.id, code: course.code, title: course.title, level: course.level, departmentId: course.department_id },
    canEdit: edit,
    team: tm.map((x) => ({ id: x.staff_id, name: names[x.staff_id] || "—", role: x.role })),
    weeks: o?.weeks || [],
    source: o?.source || null,
    fileName: o?.file_name || null,
    hasFile: !!o?.has_file,
    updatedAt: o?.updated_at || null,
    updatedBy: o ? names[o.updated_by] || null : null,
  });
});
put("/courses/:cid/outline", async (req, res) => {
  await ensureTimetable();
  const { course, edit } = await outlineAccess(req.params.cid, req.staff);
  if (!edit) throw bad(403, "Only the course coordinator or the HOD can change the outline.");
  const lecturers = [...new Set((Array.isArray(req.body?.lecturers) ? req.body.lecturers : []).filter((x) => UUID.test(String(x))))].slice(0, 15);
  if (lecturers.length) {
    const ok = await q(`SELECT id FROM staff WHERE id = ANY($1) AND institution_id = $2`, [lecturers, req.staff.institutionId]);
    if (ok.length !== lecturers.length) throw bad(400, "One of the lecturers wasn't found in this institution.");
  }
  const seen = new Set();
  const weeks = (Array.isArray(req.body?.weeks) ? req.body.weeks : [])
    .map((w) => ({ week: Math.round(Number(w?.week)), topic: str(w?.topic, 200), details: str(w?.details, 600), lecturerId: UUID.test(String(w?.lecturerId || "")) ? w.lecturerId : null }))
    .filter((w) => w.week >= 1 && w.week <= 30 && w.topic && !seen.has(w.week) && seen.add(w.week))
    .sort((a, b) => a.week - b.week);
  for (const w of weeks) if (w.lecturerId && !lecturers.includes(w.lecturerId)) lecturers.push(w.lecturerId);
  await pool.query(
    `INSERT INTO tt_outlines (course_id, institution_id, weeks, source, file_name, updated_by, updated_at) VALUES ($1,$2,$3,$4,$5,$6,now())
     ON CONFLICT (course_id) DO UPDATE SET weeks = EXCLUDED.weeks, source = EXCLUDED.source, file_name = coalesce(EXCLUDED.file_name, tt_outlines.file_name), updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [course.id, req.staff.institutionId, JSON.stringify(weeks), req.body?.source === "uploaded" ? "uploaded" : "made", str(req.body?.fileName, 200) || null, req.staff.staffId]
  );
  // the allocated lecturers join the course team (removing someone from the team stays a Course team action)
  for (const s of lecturers) await joinTeam(pool, course.id, s, req.staff.staffId);
  // lectures already scheduled from a published timetable take the new topics and lecturers (if they haven't started)
  const sched = await q(`SELECT tl.lecture_id, tl.week, l.title FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id WHERE tl.course_id = $1 AND l.status = 'scheduled'`, [course.id]);
  const wk = new Map(weeks.map((w) => [w.week, w]));
  let updated = 0;
  for (const s of sched) {
    const w = wk.get(s.week);
    if (!w) continue;
    const day = (s.title.match(/\((Monday|Tuesday|Wednesday|Thursday|Friday|Saturday|Sunday)\)$/) || [])[0];
    await pool.query(`UPDATE lectures SET title = $2${w.lecturerId ? ", created_by = $3" : ""} WHERE id = $1`, [s.lecture_id, `Week ${s.week}: ${w.topic}${day ? ` ${day}` : ""}`.slice(0, 200), ...(w.lecturerId ? [w.lecturerId] : [])]);
    updated++;
  }
  res.json({ ok: true, weeks: weeks.length, lecturesUpdated: updated });
});
// read an uploaded outline (Word) or pasted text; nothing is saved until the outline is saved
post("/courses/:cid/outline/read", upload.single("file"), async (req, res) => {
  const { course } = await outlineAccess(req.params.cid, req.staff);
  let src;
  if (req.file) {
    if (!/\.docx$/i.test(req.file.originalname || "")) throw bad(400, "Upload the outline as a Word file (.docx), or paste its weekly schedule.");
    try {
      src = await readDocxText(req.file.buffer);
    } catch (e) {
      if (e instanceof NotAnOutlineFile) throw bad(400, e.message);
      throw e;
    }
  } else src = { tables: [], lines: String(req.body?.text || "").slice(0, 100000).split(/\r?\n/) };
  const weeks = outlineWeeks(src);
  if (!weeks.length) throw bad(400, 'No weekly topics were found. Varsitor looks for a table with "Week" and "Topic" columns, or lines like "Week 1: Introduction".');
  // match lecturer names to the course team first, then the department's staff
  const tm = (await team([course.id])).get(course.id) || [];
  const people = await q(
    `SELECT s.id, s.full_name AS name FROM staff s WHERE s.institution_id = $1 AND (s.id = ANY($2) OR s.department_id = $3)`,
    [req.staff.institutionId, tm.map((x) => x.staff_id), course.department_id]
  );
  const teamPeople = people.filter((p) => tm.some((x) => x.staff_id === p.id));
  const unmatched = new Set();
  const out = weeks.map((w) => {
    let lecturerId = null;
    for (const n of w.lecturerNames) {
      const id = matchStaff(n, teamPeople) || matchStaff(n, people);
      if (id) {
        lecturerId = id;
        break;
      }
      unmatched.add(n);
    }
    return { week: w.week, topic: w.topic, lecturerId, lecturerNames: w.lecturerNames };
  });
  res.json({ weeks: out, unmatched: [...unmatched], people: people.map((p) => ({ id: p.id, name: p.name })), fileName: req.file?.originalname || null });
});

// ---------------- many outlines at once (2026-12)
// Choose all the Word outlines together: each is matched to a course on the timetable by the "CODE: Title" line at its top, the weeks and
// lecturers are read as for a single outline, and nothing is saved until the person confirms (apply). The Word files are kept too.
const DEPT_WORDS = /\b(dept|department|supervisor|unit|faculty)\b/i;
async function bulkOutlines(t, files, map, staff, apply) {
  const items = cleanItems(t.items).filter((i) => i.courseId);
  const taken = new Map();
  const out = [];
  for (const f of files) {
    const rec = { fileName: f.originalname, status: "ok", issues: [], weeks: 0, matched: 0, unmatched: [] };
    out.push(rec);
    let src;
    try {
      src = await readDocxText(f.buffer);
    } catch (e) {
      rec.status = "error";
      rec.issues.push(e instanceof NotAnOutlineFile ? e.message : "This doesn't look like a Word (.docx) file.");
      continue;
    }
    const head = headerCode(src.lines);
    rec.codeInFile = head?.code || null;
    const chosen = map?.[f.originalname];
    let hit = chosen ? { item: items.find((i) => i.courseId === chosen), exact: true } : head ? findItem(items, head.code) : null;
    // a course that is in Varsitor for this session and term (often another department's, e.g. Pathology) but not yet on this timetable is added with its outline
    if (!hit?.item && head) {
      const cands = await q(
        `SELECT c.id, c.code, c.title, c.level, c.credit_units, c.department_id FROM courses c
          WHERE c.institution_id = $1 AND c.archived_at IS NULL AND ($2::uuid IS NULL OR c.academic_session_id = $2) AND ($3 = '' OR c.term IS NULL OR c.term = '' OR lower(c.term) = lower($3))`,
        [staff.institutionId, t.session_id || null, t.term || ""]
      );
      const found = findItem(cands.map((c) => ({ courseId: c.id, code: c.code, row: c })), head.code);
      if (found) {
        hit = { item: { courseId: found.item.courseId, code: found.item.code, title: found.item.row.title, row: found.item.row }, exact: found.exact, adding: true };
        rec.willAdd = true;
      }
    }
    if (!hit?.item) {
      rec.status = "nomatch";
      rec.issues.push(head ? `No course on this timetable has the code ${head.code}.` : 'No "CODE: Title" line was found at the top of the file.');
      continue;
    }
    const item = hit.item;
    rec.courseId = item.courseId;
    rec.code = item.code;
    rec.title = item.title;
    if (hit.adding) rec.issues.push(`${item.code} is not on this timetable yet: it will be added with its outline.`);
    if (!hit.exact) rec.issues.push(`The file says ${head.code}; matched to ${item.code}.`);
    if (taken.has(item.courseId)) {
      rec.status = "duplicate";
      rec.issues.push(`${item.code} already has another file in this upload (${taken.get(item.courseId)}).`);
      continue;
    }
    taken.set(item.courseId, f.originalname);
    const weeks = outlineWeeks(src);
    if (!weeks.length) {
      rec.status = "noweeks";
      rec.issues.push('No weekly topics were found (Varsitor looks for a table with "Week" and "Topic" columns).');
      continue;
    }
    let access;
    try {
      access = await outlineAccess(item.courseId, staff);
    } catch {
      access = null;
    }
    if (!access?.edit) {
      rec.status = "noaccess";
      rec.issues.push("Only the course's coordinator or its department's HOD can change this outline.");
      continue;
    }
    const tm = (await team([item.courseId])).get(item.courseId) || [];
    const people = await q(`SELECT s.id, s.full_name AS name FROM staff s WHERE s.institution_id = $1 AND (s.id = ANY($2) OR s.department_id = $3)`, [staff.institutionId, tm.map((x) => x.staff_id), access.course.department_id]);
    const teamPeople = people.filter((p) => tm.some((x) => x.staff_id === p.id));
    const unmatched = new Set();
    const rows = weeks.map((w) => {
      let lecturerId = null;
      for (const n of w.lecturerNames) {
        const id = matchStaff(n, teamPeople) || matchStaff(n, people);
        if (id) {
          lecturerId = id;
          break;
        }
        if (!DEPT_WORDS.test(n)) unmatched.add(n);
      }
      return { week: w.week, topic: w.topic, details: w.details || "", lecturerId };
    });
    // the coordinator marked with * in the Lecturers line
    const coName = outlineCoordinator(src);
    if (coName) {
      const coId = matchStaff(coName, teamPeople) || matchStaff(coName, people);
      if (!coId) rec.issues.push(`Coordinator ${coName} (marked *) was not found in the staff list.`);
      else {
        const [cur] = await q(`SELECT coordinator_id FROM courses WHERE id = $1`, [item.courseId]);
        rec.coordinator = { name: people.find((p) => p.id === coId)?.name || coName, change: cur?.coordinator_id !== coId };
        rec._coordinatorId = rec.coordinator.change ? coId : null;
      }
    }
    rec.weeks = rows.length;
    rec.matched = rows.filter((r) => r.lecturerId).length;
    rec.unmatched = [...unmatched];
    if (unmatched.size) rec.issues.push(`Lecturers not found in the staff list: ${[...unmatched].join(", ")}.`);
    rec._rows = rows;
    rec._file = f;
    rec._add = hit.adding ? hit.item.row : null;
  }
  if (apply) {
    for (const rec of out) {
      if (rec.status !== "ok" || !rec._rows) continue;
      const lecturers = [...new Set(rec._rows.map((r) => r.lecturerId).filter(Boolean))];
      await pool.query(
        `INSERT INTO tt_outlines (course_id, institution_id, weeks, source, file_name, file_data, file_mime, updated_by, updated_at) VALUES ($1,$2,$3,'uploaded',$4,$5,$6,$7,now())
         ON CONFLICT (course_id) DO UPDATE SET weeks = EXCLUDED.weeks, source = 'uploaded', file_name = EXCLUDED.file_name, file_data = EXCLUDED.file_data, file_mime = EXCLUDED.file_mime, updated_by = EXCLUDED.updated_by, updated_at = now()`,
        [rec.courseId, staff.institutionId, JSON.stringify(rec._rows), str(rec._file.originalname, 200), rec._file.buffer, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", staff.staffId]
      );
      if (rec._coordinatorId) await pool.query(`UPDATE courses SET coordinator_id = $2 WHERE id = $1 AND institution_id = $3`, [rec.courseId, rec._coordinatorId, staff.institutionId]); // before the lecturers join the team, so a former coordinator who still teaches stays on it
      for (const sid of lecturers) await joinTeam(pool, rec.courseId, sid, staff.staffId);
      rec.saved = true;
    }
    // courses brought in with their outline: appended to the timetable (shown with their department's name; no lecturers of ours)
    const adds = out.filter((r) => r.saved && r._add).map((r) => r._add);
    if (adds.length && !t.finalised_at) {
      const [cur] = await q(`SELECT items FROM tt_timetables WHERE id = $1`, [t.id]);
      const have = new Set(cleanItems(cur.items).map((i) => i.courseId));
      const fresh = adds.filter((c) => !have.has(c.id)).map((c) => ({ key: `c${c.id.slice(0, 8)}`, courseId: c.id, code: c.code, title: c.title, level: c.level, lecturers: [], hoursPerWeek: Number(c.credit_units) || 2, labelDept: c.department_id !== t.department_id, slots: [] }));
      if (fresh.length) await pool.query(`UPDATE tt_timetables SET items = $2, updated_at = now() WHERE id = $1`, [t.id, JSON.stringify(cleanItems([...cleanItems(cur.items), ...fresh]))]);
    }
  }
  return out.map(({ _rows, _file, _add, _coordinatorId, ...r }) => r);
}
post("/timetables/:id/outlines", upload.array("files", 60), async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  const files = await expandUploads(req.files || []); // Word files, and the Word files inside any .zip
  if (!files.length) throw bad(400, "Choose one or more Word (.docx) outlines, or a .zip of them.");
  let map = {};
  try {
    map = JSON.parse(String(req.body?.map || "{}")) || {};
  } catch {
    map = {};
  }
  const apply = String(req.body?.apply || "") === "1";
  const results = await bulkOutlines(t, files, map, req.staff, apply);
  res.json({ applied: apply, results, saved: results.filter((r) => r.saved).length, republish: apply && t.status === "published" });
});

// ---------------- students
timetableRouter.get(
  "/student/timetable",
  ah(async (req, res) => {
    await ensureTimetable();
    const inst = req.student.institutionId;
    const courses = await q(
      `SELECT c.id, c.code, c.title, c.level FROM courses c JOIN course_roster r ON r.course_id = c.id
        WHERE c.institution_id = $1 AND r.matric_number = $2 AND r.archived_at IS NULL AND c.archived_at IS NULL ORDER BY c.code`,
      [inst, req.student.matricNumber]
    );
    const ids = courses.map((c) => c.id);
    if (!ids.length) return res.json({ courses: [], grid: null });
    // the latest published timetable that has each course
    const tts = await q(`SELECT id, title, settings, items, published_at FROM tt_timetables WHERE institution_id = $1 AND status = 'published' ORDER BY published_at DESC`, [inst]);
    const slotOf = new Map();
    let grid = null;
    for (const t of tts)
      for (const it of cleanItems(t.items))
        if (it.courseId && !it.practical && ids.includes(it.courseId) && !slotOf.has(it.courseId)) {
          slotOf.set(it.courseId, { slots: it.slots, lecturers: it.lecturers, timetable: t.title, labelDept: !!it.labelDept, labelText: it.labelText || "", external: !!it.external });
          if (!grid) {
            const s = cleanSettings(t.settings);
            grid = { days: s.days, dayStart: s.dayStart, dayEnd: s.dayEnd, startDate: s.startDate, weeks: s.weeks, timezone: s.timezone };
          }
        }
    const lectures = await q(
      `SELECT l.id, l.course_id, l.title, l.week_number, l.scheduled_at, l.status, s.full_name AS lecturer FROM lectures l LEFT JOIN staff s ON s.id = l.created_by
        WHERE l.course_id = ANY($1) AND l.scheduled_at IS NOT NULL ORDER BY l.scheduled_at`,
      [ids]
    );
    const deptOf = new Map((await q(`SELECT c.id, d.name FROM courses c JOIN departments d ON d.id = c.department_id WHERE c.id = ANY($1)`, [ids])).map((r) => [r.id, r.name]));
    const tm = await team(ids);
    const outRows = await q(`SELECT course_id, weeks, (file_data IS NOT NULL) AS has_file FROM tt_outlines WHERE course_id = ANY($1)`, [ids]);
    const outs = new Map(outRows.map((o) => [o.course_id, o.weeks || []]));
    const outFile = new Set(outRows.filter((o) => o.has_file).map((o) => o.course_id));
    const names = await staffNames([...[...tm.values()].flat().map((x) => x.staff_id), ...[...slotOf.values()].flatMap((x) => x.lecturers), ...[...outs.values()].flat().map((w) => w.lecturerId)]);
    res.json({
      grid,
      courses: courses.map((c) => {
        const sl = slotOf.get(c.id);
        const ls = lectures.filter((l) => l.course_id === c.id);
        const next = ls.find((l) => l.status === "live" || (l.status === "scheduled" && new Date(l.scheduled_at) > Date.now() - 3600e3));
        return {
          id: c.id,
          code: c.code,
          title: c.title,
          // a course with no outline is not scheduled yet, so it shows no times
          slots: (outs.get(c.id) || []).length || sl?.external ? sl?.slots || [] : [],
          lecturers: sl?.labelDept && sl.labelText ? [sl.labelText] : sl?.labelDept && deptOf.get(c.id) ? [deptOf.get(c.id)] : [...new Set([...((outs.get(c.id) || []).length ? sl?.lecturers || [] : []), ...(tm.get(c.id) || []).map((x) => x.staff_id)])].map((x) => names[x]).filter(Boolean),
          outline: (outs.get(c.id) || []).map((w) => ({ week: w.week, topic: w.topic, lecturer: names[w.lecturerId] || "" })),
          outlineFile: outFile.has(c.id),
          next: next ? { id: next.id, title: next.title, at: next.scheduled_at, lecturer: next.lecturer, live: next.status === "live" } : null,
          lectures: ls.map((l) => ({ id: l.id, title: l.title, week: l.week_number, at: l.scheduled_at, lecturer: l.lecturer, status: l.status })),
        };
      }),
    });
  })
);
timetableRouter.get(
  "/student/timetable/week",
  ah(async (req, res) => {
    const rows = await q(
      `SELECT l.id, l.title, l.scheduled_at, l.status, c.code, s.full_name AS lecturer, t.settings->>'timezone' AS tz FROM lectures l JOIN courses c ON c.id = l.course_id
         JOIN course_roster r ON r.course_id = c.id LEFT JOIN staff s ON s.id = l.created_by
         LEFT JOIN tt_lectures tl ON tl.lecture_id = l.id LEFT JOIN tt_timetables t ON t.id = tl.timetable_id
        WHERE c.institution_id = $1 AND r.matric_number = $2 AND r.archived_at IS NULL AND l.scheduled_at IS NOT NULL
          AND l.status IN ('scheduled', 'live') AND l.scheduled_at > now() - interval '2 hours' AND l.scheduled_at < now() + interval '7 days'
        ORDER BY l.scheduled_at LIMIT 20`,
      [req.student.institutionId, req.student.matricNumber]
    );
    res.json({ lectures: rows });
  })
);

// ---------------- files to print and share (package 2)
const short = (n) => String(n || "").replace(/^(dr|prof|professor|mr|mrs|ms|miss|engr)\.?\s+/i, (m) => m).trim();
const send = (res, buf, type, name) => {
  res.setHeader("Content-Type", type);
  const plain = name.replace(/[\\/:*?"<>|]+/g, "-").replace(/\s*·\s*/g, " - ").replace(/[^\x20-\x7E]/g, "");
  res.setHeader("Content-Disposition", `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(name.replace(/[\\/:*?"<>|]+/g, "-"))}`);
  res.send(buf);
};
// a lecturer's own timetable (the courses they teach on the timetables added to the department), to print or share
// The courses a lecturer takes on the timetables the department has added: strictly the courses whose outline names them for at least one week
// (a course with no outline is not scheduled; one another department teaches is not a lecturer's own). One grid's settings for all of them.
async function mySessions(staff) {
  await ensureTimetable();
  const me = staff.staffId;
  const [who] = await q(`SELECT s.full_name, i.name AS institution FROM staff s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1`, [me]);
  const tts = await q(`SELECT t.id, t.session_id, t.term, t.settings, t.items, p.name AS programme FROM tt_timetables t LEFT JOIN programmes p ON p.id = t.programme_id WHERE t.institution_id = $1 AND t.status = 'published' ORDER BY t.published_at DESC`, [staff.institutionId]);
  const rowsOf = new Map((await q(`SELECT course_id, weeks, (file_data IS NOT NULL) AS has_file FROM tt_outlines WHERE institution_id = $1 AND jsonb_array_length(weeks) > 0`, [staff.institutionId])).map((r) => [r.course_id, Array.isArray(r.weeks) ? r.weeks : []]));
  const fileOf = new Set((await q(`SELECT course_id FROM tt_outlines WHERE institution_id = $1 AND file_data IS NOT NULL`, [staff.institutionId])).map((r) => r.course_id)); // outlines with an uploaded Word file to download
  const coOf = new Map((await q(`SELECT c.id, c.coordinator_id, s.full_name AS coordinator FROM courses c LEFT JOIN staff s ON s.id = c.coordinator_id WHERE c.institution_id = $1`, [staff.institutionId])).map((r) => [r.id, r]));
  const seen = new Set();
  const found = [];
  const makeUps = []; // this lecturer's lectures lost to a holiday and made up (or still to be fixed), from today on
  const today = new Date().toISOString().slice(0, 10);
  let settings = null;
  for (const t of tts) {
    const tItems = cleanItems(t.items);
    const tSettings = cleanSettings(t.settings);
    const ups = tSettings.holidays.length ? await makeUpsFor({ id: t.id, institution_id: staff.institutionId, session_id: t.session_id, term: t.term }, tItems, tSettings).catch(() => ({ made: [], fix: [] })) : { made: [], fix: [] };
    for (const m of [...ups.made.map((x) => ({ ...x, ok: true })), ...ups.fix.map((x) => ({ ...x, ok: false }))]) {
      const it = tItems.find((i) => i.key === m.key);
      if (!it || it.external || !(m.who || []).includes(me) || (m.ok ? m.date : m.lostDate) < today) continue;
      makeUps.push({ courseId: it.courseId, code: it.code, title: it.title, week: m.week, holiday: m.holiday, lostDate: m.lostDate, ok: m.ok, date: m.ok ? m.date : null, start: m.ok ? m.start : null, len: m.ok ? m.len : null, venue: m.venue || it.venue || "" });
    }
    for (const it of tItems) {
      if (!it.courseId || seen.has(it.courseId) || !it.slots.length || it.external || !rowsOf.has(it.courseId)) continue;
      const myWeeks = rowsOf.get(it.courseId).filter((w) => w && w.lecturerId === me).map((w) => Number(w.week)).sort((a, b) => a - b);
      if (!myWeeks.length) continue; // not named for any week of this course
      seen.add(it.courseId);
      const co = coOf.get(it.courseId);
      found.push({ ...it, st: tSettings, programme: t.programme || "", hasFile: fileOf.has(it.courseId), myWeeks, coordinator: co?.coordinator || "", iAmCoordinator: co?.coordinator_id === me });
      // one grid for every programme's timetable: the days and hours of all of them
      const ts = cleanSettings(t.settings);
      settings = settings
        ? { ...settings, days: [...new Set([...settings.days, ...ts.days])].sort((a, b) => a - b), dayStart: ts.dayStart < settings.dayStart ? ts.dayStart : settings.dayStart, dayEnd: ts.dayEnd > settings.dayEnd ? ts.dayEnd : settings.dayEnd }
        : ts;
    }
  }
  makeUps.sort((a, b) => (a.date || a.lostDate).localeCompare(b.date || b.lostDate) || a.code.localeCompare(b.code));
  return { who, found, settings, makeUps };
}
// "3-4, 10, 13-14" from a list of week numbers
const weekRanges = (ws) => {
  const out = [];
  for (const w of ws) {
    const last = out[out.length - 1];
    if (last && w === last[1] + 1) last[1] = w;
    else out.push([w, w]);
  }
  return out.map(([a, b]) => (a === b ? `${a}` : `${a}-${b}`)).join(", ");
};
// The same, on screen: every lecturer sees their own timetable here, whether or not they manage one.
get("/my", async (req, res) => {
  const { found, settings, makeUps } = await mySessions(req.staff);
  res.json({
    makeUps, // lectures lost to a holiday: { code, title, week, holiday, lostDate, ok, date, start, len } (ok false = the lecturer and students fix a time)
    days: settings?.days || [],
    items: found.map((it) => ({ courseId: it.courseId, hasFile: it.hasFile, code: it.code, title: it.title, level: it.level, programme: it.programme, venue: it.venue || "", external: !!it.external, weeks: weekRanges(it.myWeeks), coordinator: it.iAmCoordinator ? "you" : it.coordinator, slots: it.slots.map((x) => ({ day: x.day, start: x.start, len: x.len, venue: x.venue || it.venue || "" })) })),
  });
});
get("/my.pdf", async (req, res) => {
  const { who, found, settings, makeUps } = await mySessions(req.staff);
  if (!found.length) throw bad(404, "You have no scheduled lectures yet. They appear here once your department adds its timetable.");
  const page = { heading: who?.full_name || "", sessions: [], key: [] };
  found.forEach((it, k) => {
    page.key.push([it.code, it.title, [it.level ? `${it.level} level` : "", it.programme, `your weeks: ${weekRanges(it.myWeeks)}`, it.coordinator ? `coordinator: ${it.iAmCoordinator ? "you" : it.coordinator}` : ""].filter(Boolean).join(" · ")]);
    for (const s of it.slots) page.sessions.push({ ...s, code: it.code, venue: s.venue || it.venue, lecturer: "", colour: k });
  });
  const pages = [page];
  const dtx = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`);
    return `${DAYS[((d.getUTCDay() + 6) % 7) + 1].slice(0, 3)} ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
  };
  // Two summary pages (2026-12-14): the lecturer's lecture days and weeks per course, then every lecture of theirs with its week, day and date.
  {
    const dFull = (iso) => {
      const d = new Date(`${iso}T00:00:00Z`);
      return { day: DAYS[((d.getUTCDay() + 6) % 7) + 1], date: `${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })} ${d.getUTCFullYear()}` };
    };
    const tm = (a, l) => `${hhmm(a)}-${hhmm(a + l)}`;
    const sumRows = [];
    const all = [];
    for (const it of found)
      it.slots.forEach((sl, k) => {
        const mine = it.st?.startDate ? lectureDates(it.st, sl, Math.max(...it.myWeeks)).filter((d) => it.myWeeks.includes(d.week)) : [];
        // "1-8 (6 Jan to 24 Feb 2027), 15-16 (12 Apr to 19 Apr 2027)": each run of weeks with the dates of its first and last lecture
        const runs = [];
        for (const w of it.myWeeks) {
          const last = runs[runs.length - 1];
          if (last && w === last[1] + 1) last[1] = w;
          else runs.push([w, w]);
        }
        const wk = runs
          .map(([a, b]) => {
            const ds = mine.filter((d) => d.week >= a && d.week <= b).map((d) => d.date);
            const lab = a === b ? `${a}` : `${a}-${b}`;
            if (!ds.length) return lab;
            const f = dFull(ds[0]).date, l = dFull(ds[ds.length - 1]).date;
            return ds.length === 1 ? `${lab} (${f})` : `${lab} (${f.replace(/ \d{4}$/, "")} to ${l})`;
          })
          .join(", ");
        sumRows.push([it.code, it.title, `${DAYS[sl.day]} ${tm(sl.start, sl.len)}`, wk]);
        for (const d of mine) all.push({ ...dFull(d.date), iso: d.date, week: d.week, start: sl.start, time: tm(sl.start, sl.len), code: it.code, venue: sl.venue || it.venue || "", note: "" });
      });
    const holsAll = [...new Set(makeUps.filter((m) => m.ok).map((m) => m.lostDate))];
    for (const m of makeUps) if (m.ok) all.push({ ...dFull(m.date), iso: m.date, week: m.week, start: m.start, time: tm(m.start, m.len), code: m.code, venue: m.venue || "", note: `make-up for ${dtx(m.lostDate)}`, fill: holsAll.indexOf(m.lostDate) });
    all.sort((a, b) => a.iso.localeCompare(b.iso) || a.start - b.start || a.code.localeCompare(b.code));
    pages.push({
      heading: "**My lecture days and weeks**",
      table: { head: ["Course", "Title", "Lecture day and time", "Your weeks"], widths: [90, 230, 140, 322], rows: sumRows.map((cells) => ({ cells })), legend: "Your weeks are the weeks of the semester in which you are named to teach the course, with the date of the first and last lecture of each run. The next page gives the date of every lecture." },
    });
    if (all.length) {
      const venues = all.some((r) => r.venue);
      const CH = 26; // rows to a page, so the key at the foot never runs into the table
      const n = Math.ceil(all.length / CH);
      for (let k = 0; k < n; k++)
        pages.push({
          heading: `**My lectures: week, day and date**${n > 1 ? ` (page ${k + 1} of ${n})` : ""}`,
          table: {
            head: venues ? ["Week", "Day", "Date", "Time", "Course", "Venue"] : ["Week", "Day", "Date", "Time", "Course"],
            widths: venues ? [50, 90, 100, 100, 232, 210] : [60, 110, 130, 120, 362],
            rows: all.slice(k * CH, (k + 1) * CH).map((r) => ({ cells: [`Week ${r.week}`, r.day, r.date, r.time, r.note ? `${r.code} · ${r.note}` : r.code, ...(venues ? [r.venue] : [])], fills: r.note ? [null, null, r.fill, null, null, null] : undefined })),
            swatches: holsAll.map((d, i) => ({ fill: i, label: `${makeUps.find((m) => m.lostDate === d)?.holiday || "Holiday"} (${dtx(d)}): make-up lectures` })),
            legend: "Dates are the real dates of your lectures. A lecture lost to a public holiday is not listed on its own date: its make-up appears on the make-up date, coloured.",
          },
        });
    }
  }
  if (makeUps.length) {
    const hols = [...new Set(makeUps.map((m) => m.lostDate))];
    pages.push({
      heading: "**My lectures lost to holidays**",
      table: {
        head: ["Course", "Holiday", "Lost on", "Made up on"],
        widths: [110, 190, 150, 332],
        rows: makeUps.map((m) => ({ cells: [m.code, m.holiday, `${dtx(m.lostDate)} (week ${m.week})`, m.ok ? `${dtx(m.date)}, ${hhmm(m.start)}-${hhmm(m.start + m.len)}` : "To be agreed with your students"], fills: [null, hols.indexOf(m.lostDate), hols.indexOf(m.lostDate)], marks: m.ok ? undefined : ["", "", "", "missed"] })),
        swatches: [...hols.map((d, i) => ({ fill: i, label: `${makeUps.find((m) => m.lostDate === d)?.holiday || "Holiday"} (${dtx(d)})` })), ...(makeUps.some((m) => !m.ok) ? [{ red: true, label: "Agree a time with your students" }] : [])],
        legend: "Each holiday has its own colour. A make-up is a real lecture: it shows under Your coming lectures and you get its reminders.",
      },
    });
  }
  const buf = await timetablePdf({ title: "My timetable", subtitle: who?.institution || "", settings, pages, footer: `Made with Varsitor · ${new Date().toISOString().slice(0, 10)}` });
  send(res, buf, "application/pdf", "My timetable.pdf");
});
// the department timetable, to print. ?layout=summary (default): per level, the grid and a table of who takes each session in each
// week; ?layout=weeks: a grid for every week (level by level); ?week=N: the grid of that one week.
const plainName = (n) => String(n || "").replace(/\b(dr|prof|professor|mr|mrs|ms|miss|engr|barr|pharm)\.?(\s+|$)/gi, "").trim();
const surnameOf = (n) => plainName(n).split(/\s+/).pop() || "";
get("/timetables/:id/pdf", async (req, res) => {
  const t = await myTimetable(req.params.id, req.staff);
  const v = await view(t);
  const [inst] = await q(`SELECT name FROM institutions WHERE id = $1`, [req.staff.institutionId]);
  // the grid is as wide as the longest outline; each course stops at its own outline's last week
  const st = { ...v.settings, weeks: Math.max(v.settings.weeks, ...Object.values(v.outlineLast || {})) };
  const layout = req.query.layout === "weeks" ? "weeks" : req.query.layout === "progress" ? "progress" : "summary";
  // the progress report can cover some weeks only: ?from=1&to=2 (one week: from = to); no range = every week
  const wkNum = (x, d) => (Math.round(Number(x)) >= 1 && Math.round(Number(x)) <= (st.weeks || 99) ? Math.round(Number(x)) : d);
  const pA = layout === "progress" ? wkNum(req.query.from, 1) : 1;
  const pB = layout === "progress" ? wkNum(req.query.to, st.weeks || 1) : 1;
  const pFrom = Math.min(pA, pB);
  const pTo = Math.max(pA, pB);
  if (layout === "progress" && v.status !== "published") throw bad(409, "Add the timetable to the department first. Held and missed lectures are recorded from the lectures it makes in Classroom.");
  // how a session went in a week (the lecture's slot number is its place among the course's sessions by day and time)
  const slotNo = (it, s) => [...it.slots].sort((a, b) => a.day - b.day || a.start - b.start).findIndex((x) => x.day === s.day && x.start === s.start && x.len === s.len);
  const stOf = (it, s, w) => v.progress?.[`${it.key}|${w}|${slotNo(it, s)}`] || "";
  const rangeTxt = layout === "progress" && (pFrom !== 1 || pTo !== st.weeks) ? (pFrom === pTo ? `week ${pFrom}` : `weeks ${pFrom}-${pTo}`) : "";
  const oneWeek = Math.round(Number(req.query.week)) >= 1 && Math.round(Number(req.query.week)) <= st.weeks ? Math.round(Number(req.query.week)) : 0;
  // a surname for each lecturer (a first initial when two share one), as on the screen
  const allN = Object.values(v.names);
  // the surname printed for a lecturer: the one set in the timetable settings (names kept surname-first, e.g. "Ngwoke Ibuchukwum Bernice"), else the last word
  const surOf = (id) => (st.surnames || {})[id] || surnameOf(v.names[id]);
  const sn = (id) => {
    const n = v.names[id];
    if (!n) return "";
    return (Object.keys(v.names).filter((k) => surOf(k) === surOf(id)).length > 1 ? `${plainName(n)[0]}. ` : "") + surOf(id);
  };
  // the weeks a session is held (term holidays leave a week out); with no start date every week counts
  const lastOf = (it) => v.outlineLast?.[it.courseId] || st.weeks;
  const heldWeeks = (slot, it) => new Set(st.startDate ? lectureDates(st, slot, it && lastOf(it)).map((x) => x.week) : Array.from({ length: it ? lastOf(it) : st.weeks }, (_, k) => k + 1));
  // why a session has no lecture in a week: its day is before the start date (shown as a dash), or a holiday
  const gapWhy = (slot, w, it) => {
    if (it && w > lastOf(it)) return "-"; // past the end of this course's own outline
    if (!st.startDate) return "Holiday";
    const d0 = new Date(`${st.startDate}T00:00:00Z`);
    const date = new Date(d0.getTime() + (1 - (d0.getUTCDay() || 7) + 7 * (w - 1) + (slot.day - 1)) * 864e5).toISOString().slice(0, 10);
    return date < st.startDate ? "No lecture expected" : "Holiday";
  };
  // a course marked "show the department" prints its department's name where lecturers' names would go
  const deptLabel = (it) => (it.labelDept ? it.labelText || v.deptNames?.[it.courseId] || "" : "");
  const abbr = (n) => (/^general studies$/i.test(String(n).trim()) ? "GST" : n); // General Studies prints as GST in the tables and grid blocks (the course key names it in full)
  // the lecturer of a session by surname, with * after the course coordinator's
  const whoIn = (it, slot, w) => {
    if (deptLabel(it)) return abbr(deptLabel(it));
    const id = sessionLecturer(it, slot, w, v.outlineLecturers?.[it.courseId]?.[w]);
    return sn(id) + (id && id === v.coordinators?.[it.courseId] ? "*" : "");
  };
  // lectures lost to a holiday and made up that week (see computeMakeUps)
  const ups = v.makeUps || { made: [], fix: [] };
  const upAt = new Map(ups.made.map((m) => [`${m.key}|${m.slotIndex}|${m.week}`, m]));
  // one colour for each holiday that cost a lecture, the same in the tables and in the last page
  const holInfo = new Map([...ups.made, ...ups.fix].map((m) => [m.lostDate, m.holiday]));
  // the key under a table: one swatch for each holiday colour used on the page, and red for a lecture with no free hour
  const swatchesOf = (fills, hasRed) => [
    ...[...new Set(fills.filter((x) => x != null))].sort((a, b) => a - b).map((idx) => {
      const d = [...holIdx].find(([, i]) => i === idx)?.[0];
      return { fill: idx, label: `${holInfo.get(d) || "Holiday"} (${dtxt(d)})` };
    }),
    ...(hasRed ? [{ red: true, label: "No free hour that week: the lecturer and the students agree a time" }] : []),
  ];
  const fixAt = new Map(ups.fix.map((m) => [`${m.key}|${m.slotIndex}|${m.week}`, m]));
  const holIdx = new Map([...new Set([...ups.made, ...ups.fix].map((m) => m.lostDate))].sort().map((d, i) => [d, i]));
  const sortedSlots = (it) => [...it.slots].sort((a, b) => a.day - b.day || a.start - b.start);
  const dtxt = (iso) => {
    const d = new Date(`${iso}T00:00:00Z`);
    return `${DAYS[((d.getUTCDay() + 6) % 7) + 1].slice(0, 3)} ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}`;
  };
  const groups = new Map();
  // Only courses that are actually scheduled (they have an outline) are printed, draft or added to the department. The rest
  // are named in a note on their level's page.
  v.items.forEach((it, k) => {
    const g = it.level ? `${it.level} level${it.group ? ` (${it.group})` : ""}` : "Other courses";
    if (!groups.has(g)) groups.set(g, { heading: g, items: [], key: [], pending: [], titles: {} });
    if (it.courseId && !v.outlines[it.courseId] && !it.external) { groups.get(g).pending.push(it.code); groups.get(g).titles[it.code] = it.title || ""; return; }
    // who teaches it (as the outline names them, else the course team on the timetable) with the coordinator first and marked *
    const co = v.coordinators?.[it.courseId] || null;
    const teaching = [...new Set(Object.values(v.outlineLecturers?.[it.courseId] || {}))];
    const ids = [...new Set([...(co ? [co] : []), ...(teaching.length ? teaching : it.lecturers)])];
    const lect = deptLabel(it) ? [deptLabel(it)] : ids.map((x) => (v.names[x] ? short(v.names[x]) + (x === co ? "*" : "") : "")).filter(Boolean);
    groups.get(g).key.push([it.code, it.title, lect.join(", ")]);
    groups.get(g).items.push({ it, k });
  });
  const allLevels = [...groups.values()].sort((a, b) => (parseInt(a.heading) || 9999) - (parseInt(b.heading) || 9999));
  // ?level=300 prints one level only (?level=other: the courses with no level)
  const wantLevel = String(req.query.level || "").trim().toLowerCase().slice(0, 20);
  const levels = wantLevel ? allLevels.filter((g) => (wantLevel === "other" ? !parseInt(g.heading) : String(parseInt(g.heading)) === wantLevel)) : allLevels;
  if (wantLevel && !levels.length) throw bad(404, "That level has no courses on this timetable.");
  const pendingNote = (g) => (g.pending.length ? `Not scheduled yet (no outline): ${g.pending.join(", ")}` : "");
  const monday = (w) => {
    const d = new Date(`${st.startDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() || 7) - 1) + 7 * (w - 1));
    return d.toUTCString().slice(5, 16);
  };
  const weekHead = (w) => (st.startDate ? `Week ${w} (from ${monday(w)})` : `Week ${w}`);
  // the exact date of a weekday in teaching week w, as "12 Jan", and the date's notes (a holiday, or before the term starts)
  const dayDate = (w, day) => {
    const d = new Date(`${st.startDate}T00:00:00Z`);
    d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() || 7) - 1) + 7 * (w - 1) + day - 1);
    return d;
  };
  const dlab = (d) => d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" });
  const isoOf = (d) => d.toISOString().slice(0, 10);
  const weekDates = (w) => {
    if (!st.startDate) return undefined;
    return Object.fromEntries(st.days.map((d) => {
      const dt = dayDate(w, d), iso = isoOf(dt);
      const note = (st.holidays || []).includes(iso) ? ` · ${(st.holidayNames || {})[iso] || "Holiday"}` : iso < st.startDate ? " · before start" : "";
      return [d, dlab(dt) + note];
    }));
  };
  // the first date each weekday is taught (the pattern page): "from 11 Jan"
  const firstDates = () => {
    if (!st.startDate) return undefined;
    return Object.fromEntries(st.days.map((d) => {
      for (let w = 1; w <= st.weeks + 2; w++) {
        const dt = dayDate(w, d), iso = isoOf(dt);
        if (iso >= st.startDate && !(st.holidays || []).includes(iso)) return [d, `from ${dlab(dt)}`];
      }
      return [d, ""];
    }));
  };
  // the grid of one week: each session shows the lecturer who takes it that week
  const weekPage = (g, w) => {
    const sessions = [];
    for (const { it, k } of g.items) for (const s of it.slots) if (heldWeeks(s, it).has(w)) sessions.push({ ...s, code: it.code, venue: s.venue || it.venue, lecturer: whoIn(it, s, w), colour: k, status: stOf(it, s, w) });
    for (const { it, k } of g.items) for (const m of ups.made) if (m.key === it.key && m.week === w) sessions.push({ day: m.day, start: m.start, len: m.len, code: `${it.code} make-up`, venue: m.venue || it.venue, lecturer: whoIn(it, sortedSlots(it)[m.slotIndex], w), colour: k, status: "" });
    return { heading: `**${g.heading}** · ${weekHead(w)}`, dates: weekDates(w), sessions, key: g.key, note: [sessions.length ? "" : "No lectures this week.", pendingNote(g)].filter(Boolean).join(" ") };
  };
  const pages = [];
  if (oneWeek) for (const g of levels) pages.push(weekPage(g, oneWeek));
  else if (layout === "weeks") for (const g of levels) for (let w = 1; w <= st.weeks; w++) pages.push(weekPage(g, w));
  else if (layout === "progress") {
    // The progress report, to share with the department: per level, each course's held / missed / coming lectures, then every session week by
    // week (green held, red missed, grey coming up) with the lecturer's surname from the outline.
    for (const g of levels) {
      const rows = [];
      const sumRows = [];
      for (const { it, k } of g.items) {
        const c = { held: 0, missed: 0, upcoming: 0, none: 0, due: 0 };
        // a course with no outline is not scheduled at all (no lectures are made for it)
        const noOut = !(v.outlines?.[it.courseId] > 0);
        const lec = new Set();
        for (const s of [...it.slots].sort((a, b) => a.day - b.day || a.start - b.start)) {
          const cells = [];
          const marks = [];
          for (let w = 1; w <= st.weeks; w++) {
            if (!heldWeeks(s, it).has(w)) (cells.push(gapWhy(s, w, it)), marks.push(""));
            else {
              const x = stOf(it, s, w);
              const nm = whoIn(it, s, w);
              if (w >= pFrom && w <= pTo) c.due += 1;
              if (noOut && !x) {
                cells.push("No outline");
                marks.push("nooutline");
                continue;
              }
              // a lecture that should be there but isn't in Classroom: say so instead of counting it as 0
              cells.push(x ? nm || "-" : "Not set up");
              marks.push(x || "none");
              if (w >= pFrom && w <= pTo) {
                // the summary counts only the weeks chosen
                if (nm) lec.add(nm);
                if (x === "held" || x === "live") c.held += 1;
                else if (x === "missed") c.missed += 1;
                else if (x) c.upcoming += 1;
                else c.none += 1;
              }
            }
          }
          rows.push({ colour: k, cells: [it.code, `${DAYS[s.day]} ${hhmm(s.start)}-${hhmm(s.start + s.len)}`, ...cells], marks: ["", "", ...marks] });
        }
        const due = c.held + c.missed;
        sumRows.push({ colour: k, cells: [it.code, it.title, noOut && !lec.size ? "Not scheduled (no outline)" : lec.size ? [...lec].join(", ") : c.due ? "No lecturer named in the outline" : "No lecture in these weeks", String(c.held), String(c.missed), String(c.upcoming), String(c.none), due ? `${Math.round((100 * c.held) / due)}%` : "-"] });
      }
      // courses with no outline are not scheduled at all: list them so the report accounts for every course
      for (const code of g.pending || []) sumRows.push({ colour: 0, cells: [code, g.titles?.[code] || "", "Not scheduled (no outline)", "-", "-", "-", "-", "-"] });
      if (!sumRows.length) continue;
      pages.push({ heading: `**${g.heading}** · progress summary${rangeTxt ? `, ${rangeTxt}` : ""}`, table: { head: ["Course", "Title", "Lecturers", "Held", "Missed", "Coming", "Not set up", "Delivered"], widths: [80, 160, 188, 40, 44, 46, 58, 58], rows: sumRows, legend: `Delivered = held out of the lectures due so far (held + missed). Missed = not started an hour after its time. Not set up = no lecture in Classroom yet. No outline = not scheduled.${rangeTxt ? ` Counts cover ${rangeTxt} only.` : ""}` } });
      for (let from = pFrom; from <= pTo && rows.length; from += 16) {
        const to = Math.min(pTo, from + 15);
        const n = to - from + 1;
        const rest = 842 - 60 - 80 - 104;
        pages.push({ heading: `**${g.heading}** · progress by week, ${from === to ? `week ${from}` : `weeks ${from}-${to}`}`, table: { head: ["Course", "Session", ...Array.from({ length: n }, (_, x) => `Wk ${from + x}`)], widths: [80, 104, ...Array.from({ length: n }, () => rest / n)], rows: rows.map((r) => ({ colour: r.colour, cells: [r.cells[0], r.cells[1], ...r.cells.slice(2 + from - 1, 2 + to).map((c) => (n > 7 && c === "No lecture expected" ? "No lecture" : c))], marks: ["", "", ...r.marks.slice(2 + from - 1, 2 + to)] })), legend: "Green held, red missed, grey coming up. Not set up = no lecture in Classroom yet. No outline = course not scheduled. Holiday = no lecture. No lecture expected = before teaching starts." } });
      }
    }
  }
  else
    for (const g of levels) {
      // the level's grid, then who takes each session in each week
      const sessions = [];
      for (const { it, k } of g.items)
        for (const s of it.slots) {
          // the lecturers named in the outline for this course's weeks, as surnames: "Obi / Johnson" when they take turns; more than three: "Obi / Johnson / Eze +1"
          const who = [...new Set([...heldWeeks(s, it)].sort((a, b) => a - b).map((w) => whoIn(it, s, w)).filter(Boolean))];
          sessions.push({ ...s, code: it.code, venue: s.venue || it.venue, lecturer: who.slice(0, 3).join(" / ") + (who.length > 3 ? ` +${who.length - 3}` : ""), colour: k });
        }
      const eg = sessions.find((x) => / \/ /.test(x.lecturer || ""));
      const starNote = g.items.some(({ it }) => v.coordinators?.[it.courseId]) ? "* = course coordinator. " : "";
      pages.push({ heading: `**${g.heading}**`, dates: firstDates(), sessions, key: g.key, note: pendingNote(g), foot: starNote + (eg ? `Where a session shows more than one surname (for example ${eg.lecturer}), those lecturers take turns, week by week. See the summary table on the next page for who takes each week.` : "") });
      const rows = [];
      for (const { it, k } of g.items)
        for (const [si, s] of sortedSlots(it).entries()) rows.push({ colour: k, cells: [it.code, `${DAYS[s.day]} ${hhmm(s.start)}-${hhmm(s.start + s.len)}`, ...Array.from({ length: st.weeks }, (_, x) => (heldWeeks(s, it).has(x + 1) ? whoIn(it, s, x + 1) || "-" : upAt.has(`${it.key}|${si}|${x + 1}`) || fixAt.has(`${it.key}|${si}|${x + 1}`) ? whoIn(it, s, x + 1) || "-" : "no lectures"))], marks: [null, null, ...Array.from({ length: st.weeks }, (_, x) => (fixAt.has(`${it.key}|${si}|${x + 1}`) ? "missed" : ""))], fills: [null, null, ...Array.from({ length: st.weeks }, (_, x) => { const m = upAt.get(`${it.key}|${si}|${x + 1}`) || fixAt.get(`${it.key}|${si}|${x + 1}`); return m ? holIdx.get(m.lostDate) : null; })], subs: st.startDate ? Array.from({ length: st.weeks }, (_, x) => { const m = upAt.get(`${it.key}|${si}|${x + 1}`); return m ? `→ ${dlab(new Date(`${m.date}T00:00:00Z`))}` : fixAt.has(`${it.key}|${si}|${x + 1}`) ? "agree time" : dlab(dayDate(x + 1, s.day)); }) : undefined });
      if (rows.length)
        for (let from = 1; from <= st.weeks; from += 16) {
          const to = Math.min(st.weeks, from + 15);
          const n = to - from + 1;
          const rest = 842 - 60 - 80 - 104;
          pages.push({ heading: `**${g.heading}** · who takes each session, weeks ${from}-${to}`, table: { head: ["Course", "Session", ...Array.from({ length: n }, (_, x) => `Wk ${from + x}`)], widths: [80, 104, ...Array.from({ length: n }, () => rest / n)], rows: rows.map((r) => ({ colour: r.colour, cells: [r.cells[0], r.cells[1], ...r.cells.slice(2 + from - 1, 2 + to)], fills: r.fills ? [null, null, ...r.fills.slice(2 + from - 1, 2 + to)] : undefined, marks: r.marks ? ["", "", ...r.marks.slice(2 + from - 1, 2 + to)] : undefined, subs: r.subs ? r.subs.slice(from - 1, to) : undefined })), swatches: swatchesOf(rows.flatMap((r) => (r.fills || []).slice(2 + from - 1, 2 + to)), rows.some((r) => (r.marks || []).slice(2 + from - 1, 2 + to).includes("missed"))), legend: [starNote.trim(), g.items.some(({ it }) => ups.made.some((m) => m.key === it.key)) ? "Coloured cell = a lecture lost to a holiday, made up on the date after the arrow (red: agree a time). The colour names the holiday on the last page." : ""].filter(Boolean).join(" ") } });
        }
    }
  // the lectures lost to holidays, where each is made up, and those the lecturer and the students must fix
  const shown = new Set(levels.flatMap((g) => g.items.map((x) => x.it.key)));
  const upRows = [...ups.made.map((m) => ({ ...m, ok: true })), ...ups.fix.map((m) => ({ ...m, ok: false }))].filter((m) => shown.has(m.key)).sort((a, b) => a.lostDate.localeCompare(b.lostDate) || a.key.localeCompare(b.key));
  if (layout === "summary" && !oneWeek && upRows.length) {
    const codeOf = (key) => v.items.find((i) => i.key === key)?.code || "";
    // each holiday gets its own colour, on its name and on the date lost, so the lectures lost to one holiday are seen together
    const rowsUp = upRows.map((m) => ({
      cells: [codeOf(m.key), (m.who || []).map(sn).filter(Boolean).join(" / ") || "-", m.holiday, `${dtxt(m.lostDate)} (week ${m.week})`, m.ok ? `${dtxt(m.date)}, ${hhmm(m.start)}-${hhmm(m.start + m.len)}` : "To be fixed by the lecturer and the students"],
      fills: [null, null, holIdx.get(m.lostDate), holIdx.get(m.lostDate)],
      marks: m.ok ? undefined : ["", "", "", "", "missed"],
    }));
    pages.push({ heading: "**Lectures lost to holidays**", table: { head: ["Course", "Lecturer", "Holiday", "Lost on", "Made up on"], widths: [90, 140, 160, 130, 262], rows: rowsUp, swatches: swatchesOf(rowsUp.map((r) => r.fills[2]), upRows.some((m) => !m.ok)), legend: `Each holiday has its own colour. Made up in the same week, on the lecturer's own day first (at ${st.dayStart} if free, else at any free hour); if none of the lecturer's days has room, on another weekday, Monday last. Where nothing is free (red), the lecturer and students agree a time.` } });
  }
  const buf = await timetablePdf({
    title: layout === "progress" ? `${v.title} · Progress report${rangeTxt ? `, ${rangeTxt}` : ""}` : v.title,
    subtitle: [inst?.name, v.department?.name, st.startDate ? `**teaching from ${new Date(`${st.startDate}T00:00:00Z`).toUTCString().slice(5, 16)}**, ${st.weeks} weeks` : null].filter(Boolean).join(" · "),
    settings: st,
    pages,
    footer: layout === "progress" ? `Made with Varsitor · progress as at ${new Date().toLocaleString("en-GB", { timeZone: st.timezone, dateStyle: "medium", timeStyle: "short" })} (${st.timezone})` : `Made with Varsitor · ${v.status === "published" ? "added to the department" : "draft"} · ${new Date().toISOString().slice(0, 10)} · times in ${st.timezone}`,
  });
  send(res, buf, "application/pdf", `${v.title}${wantLevel ? ` - ${wantLevel === "other" ? "other courses" : `${wantLevel} level`}` : ""}${oneWeek ? ` - week ${oneWeek}` : layout === "weeks" ? " - every week" : layout === "progress" ? ` - progress report${rangeTxt ? ` ${rangeTxt}` : ""}` : ""}.pdf`);
});
// The date and time of each week's lecture(s) of a course, from the timetable it is placed on (an added-to-the-department
// timetable first, else the newest draft): { week -> "Mon 30 Nov, 08:00-10:00" }. Empty when the course is not on a timetable yet.
async function weekTimes(courseId, institutionId) {
  const tts = await q(`SELECT * FROM tt_timetables WHERE institution_id = $1 ORDER BY (status = 'published') DESC, updated_at DESC`, [institutionId]);
  for (const t of tts) {
    const it = cleanItems(t.items).find((i) => i.courseId === courseId && !i.practical && i.slots.length);
    if (!it) continue;
    const settings = cleanSettings(t.settings);
    const byWeek = new Map();
    for (const slot of [...it.slots].sort((a, b) => a.day - b.day || a.start - b.start))
      for (const { week, date } of lectureDates(settings, slot)) {
        const d = new Date(`${date}T00:00:00Z`);
        const text = `${DAYS[slot.day].slice(0, 3)} ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}, ${hhmm(slot.start)}-${hhmm(slot.start + slot.len)}`;
        byWeek.set(week, [...(byWeek.get(week) || []), text]);
      }
    // a lecture lost to a holiday and made up that week
    if (byWeek.size || settings.holidays.length)
      for (const m of (await makeUpsFor(t, cleanItems(t.items), settings).catch(() => ({ made: [] }))).made.filter((x) => x.key === it.key)) {
        const d = new Date(`${m.date}T00:00:00Z`);
        byWeek.set(m.week, [...(byWeek.get(m.week) || []), `${DAYS[m.day].slice(0, 3)} ${d.getUTCDate()} ${d.toLocaleString("en-GB", { month: "short", timeZone: "UTC" })}, ${hhmm(m.start)}-${hhmm(m.start + m.len)} (make-up)`]);
      }
    if (byWeek.size) return new Map([...byWeek].map(([w, list]) => [w, list.join("; ")]));
  }
  return new Map();
}
// the Word file an outline was uploaded from: kept on the outline, so the course's lecturers and its students can download it
post("/courses/:cid/outline/file", upload.single("file"), async (req, res) => {
  const { course, edit } = await outlineAccess(req.params.cid, req.staff);
  if (!edit) throw bad(403, "Only the course coordinator or the HOD can change the outline.");
  if (!req.file || !/\.docx$/i.test(req.file.originalname || "")) throw bad(400, "Attach the outline as a Word file (.docx).");
  try {
    await readDocxText(req.file.buffer); // must really be a Word file
  } catch (e) {
    if (e instanceof NotAnOutlineFile) throw bad(400, e.message);
    throw bad(400, "That doesn't look like a Word (.docx) file.");
  }
  const r = await pool.query(`UPDATE tt_outlines SET file_data = $2, file_mime = $3, file_name = $4, updated_at = now() WHERE course_id = $1`, [
    course.id,
    req.file.buffer,
    "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
    str(req.file.originalname, 200),
  ]);
  if (!r.rowCount) throw bad(409, "Save the outline first, then attach the file.");
  res.json({ ok: true, fileName: str(req.file.originalname, 200) });
});
// download it (the course's lecturers, its coordinator and the HOD)
get("/courses/:cid/outline/file", async (req, res) => {
  const { course } = await outlineAccess(req.params.cid, req.staff); // coordinator, HOD, institution coordinator or a lecturer on the course
  const [o] = await q(`SELECT file_data, file_mime, file_name FROM tt_outlines WHERE course_id = $1`, [course.id]);
  if (!o?.file_data) throw bad(404, "No uploaded file is kept for this outline. Use \"Download outline\" for a Word copy made from what is saved.");
  send(res, o.file_data, o.file_mime || "application/octet-stream", o.file_name || `${course.code} course outline.docx`);
});
// a Word outline template, filled with what is saved
get("/courses/:cid/outline/template", async (req, res) => {
  await ensureTimetable();
  const { course } = await outlineAccess(req.params.cid, req.staff);
  const [o] = await q(`SELECT weeks FROM tt_outlines WHERE course_id = $1`, [course.id]);
  const [c] = await q(`SELECT c.credit_units, i.name AS institution, d.name AS department FROM courses c JOIN institutions i ON i.id = c.institution_id LEFT JOIN departments d ON d.id = c.department_id WHERE c.id = $1`, [course.id]);
  const tm = (await team([course.id])).get(course.id) || [];
  const names = await staffNames([...tm.map((x) => x.staff_id), ...(o?.weeks || []).map((w) => w.lecturerId)]);
  const buf = await outlineTemplate({
    institution: c?.institution,
    department: c?.department ? `Department of ${c.department.replace(/^department of\s+/i, "")}` : "",
    course: { code: course.code, title: course.title, credit_units: c?.credit_units },
    weeks: (o?.weeks || []).map((w) => ({ week: w.week, topic: w.topic, lecturer: names[w.lecturerId] || "" })),
    lecturers: tm.map((x) => names[x.staff_id]).filter(Boolean),
    times: await weekTimes(course.id, req.staff.institutionId),
  });
  send(res, buf, "application/vnd.openxmlformats-officedocument.wordprocessingml.document", `${course.code} course outline.docx`);
});
// the uploaded Word outline, for a student registered on the course
timetableRouter.get(
  "/student/timetable/courses/:cid/outline/file",
  ah(async (req, res) => {
    await ensureTimetable();
    if (!UUID.test(req.params.cid || "")) throw bad(404, "This course wasn't found.");
    const [row] = await q(
      `SELECT c.code, o.file_data, o.file_mime, o.file_name FROM courses c JOIN course_roster r ON r.course_id = c.id JOIN tt_outlines o ON o.course_id = c.id
        WHERE c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3 AND r.archived_at IS NULL AND c.archived_at IS NULL`,
      [req.params.cid, req.student.institutionId, req.student.matricNumber]
    );
    if (!row?.file_data) throw bad(404, "Your lecturers haven't uploaded an outline file for this course. Use the PDF instead.");
    send(res, row.file_data, row.file_mime || "application/octet-stream", row.file_name || `${row.code} course outline.docx`);
  })
);
// a course outline as a PDF, for a student registered on the course
timetableRouter.get(
  "/student/timetable/courses/:cid/outline.pdf",
  ah(async (req, res) => {
    await ensureTimetable();
    if (!UUID.test(req.params.cid || "")) throw bad(404, "This course wasn't found.");
    const [course] = await q(
      `SELECT c.id, c.code, c.title, c.credit_units, i.name AS institution, d.name AS department FROM courses c JOIN course_roster r ON r.course_id = c.id JOIN institutions i ON i.id = c.institution_id LEFT JOIN departments d ON d.id = c.department_id
        WHERE c.id = $1 AND c.institution_id = $2 AND r.matric_number = $3 AND r.archived_at IS NULL AND c.archived_at IS NULL`,
      [req.params.cid, req.student.institutionId, req.student.matricNumber]
    );
    if (!course) throw bad(404, "This course wasn't found among your registered courses.");
    const [o] = await q(`SELECT weeks FROM tt_outlines WHERE course_id = $1`, [course.id]);
    if (!o || !(o.weeks || []).length) throw bad(404, "This course has no outline yet. Your lecturers add it, and it appears here.");
    const tm = (await team([course.id])).get(course.id) || [];
    const names = await staffNames([...tm.map((x) => x.staff_id), ...o.weeks.map((w) => w.lecturerId)]);
    const buf = await outlinePdf({
      institution: course.institution,
      department: course.department ? `Department of ${course.department.replace(/^department of\s+/i, "")}` : "",
      course,
      lecturers: [...new Set(tm.map((x) => names[x.staff_id]).filter(Boolean))],
      weeks: o.weeks.map((w) => ({ week: w.week, topic: w.topic, lecturer: names[w.lecturerId] || "" })),
      times: await weekTimes(course.id, req.student.institutionId),
      footer: `Made with Varsitor · ${new Date().toISOString().slice(0, 10)}`,
    });
    send(res, buf, "application/pdf", `${course.code} course outline.pdf`);
  })
);
// a student's own timetable
timetableRouter.get(
  "/student/timetable/pdf",
  ah(async (req, res) => {
    await ensureTimetable();
    const inst = req.student.institutionId;
    const [me] = await q(`SELECT s.full_name, s.matric_number, i.name AS institution FROM students s JOIN institutions i ON i.id = s.institution_id WHERE s.id = $1`, [req.student.studentId]);
    const courses = await q(
      `SELECT c.id, c.code, c.title FROM courses c JOIN course_roster r ON r.course_id = c.id
        WHERE c.institution_id = $1 AND r.matric_number = $2 AND r.archived_at IS NULL AND c.archived_at IS NULL ORDER BY c.code`,
      [inst, req.student.matricNumber]
    );
    const ids = courses.map((c) => c.id);
    const tts = await q(`SELECT settings, items FROM tt_timetables WHERE institution_id = $1 AND status = 'published' ORDER BY published_at DESC`, [inst]);
    const found = new Map();
    let settings = null;
    const outlined = new Set((await q(`SELECT course_id FROM tt_outlines WHERE institution_id = $1 AND jsonb_array_length(weeks) > 0`, [inst])).map((r) => r.course_id));
    for (const t of tts)
      for (const it of cleanItems(t.items))
        if (it.courseId && ids.includes(it.courseId) && outlined.has(it.courseId) && !found.has(it.courseId)) {
          found.set(it.courseId, it);
          settings ||= cleanSettings(t.settings);
        }
    const names = await staffNames([...found.values()].flatMap((it) => it.lecturers));
    const deptOfCourse = new Map((await q(`SELECT c.id, d.name FROM courses c JOIN departments d ON d.id = c.department_id WHERE c.id = ANY($1)`, [ids])).map((r) => [r.id, r.name]));
    const page = { heading: `${me?.full_name || ""}${me?.matric_number ? ` (${me.matric_number})` : ""}`, sessions: [], key: [] };
    courses.forEach((c, k) => {
      const it = found.get(c.id);
      const lect = it?.labelDept && it.labelText ? [it.labelText] : it?.labelDept && deptOfCourse.get(c.id) ? [deptOfCourse.get(c.id)] : (it?.lecturers || []).map((x) => short(names[x])).filter(Boolean);
      page.key.push([c.code, c.title, lect.join(", ")]);
      for (const s of it?.slots || []) page.sessions.push({ ...s, code: c.code, venue: s.venue || it.venue, lecturer: lect.slice(0, 2).join(", "), colour: k });
    });
    const buf = await timetablePdf({ title: "My timetable", subtitle: me?.institution || "", settings: settings || cleanSettings({}), pages: [page], footer: `Made with Varsitor · ${new Date().toISOString().slice(0, 10)}${settings ? ` · times in ${settings.timezone}` : ""}` });
    send(res, buf, "application/pdf", "My timetable.pdf");
  })
);
