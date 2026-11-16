// Lecture delivery (2026-11-16, part 2): semester dates, hours per course, the HOD / Dean / coordinator summary,
// late-entry approvals, reopening attendance, and the location-check switch. Rules: lib/delivery.js.
import { Router } from "express";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { EDIT_DAYS } from "../lib/inclass.js";
import {
  ensureDeliverySchema, currentSession, calendarFor, calendarView, weeksOf, departmentCourses, deliveredLectures, lecturersOf,
  summarise, canSeeDepartment, canManageDepartment, termKey, hoursPerWeek, MIN_HOURS, GREEN, AMBER, ymd,
} from "../lib/delivery.js";

export const deliveryRouter = Router();
deliveryRouter.use("/staff/delivery", requireStaff);

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// Which session and semester: the one asked for, else the institution's current one.
async function pickPeriod(req) {
  const cur = await currentSession(req.staff.institutionId);
  const sessionId = req.query.sessionId || req.body?.sessionId || cur?.id || null;
  let session = cur && cur.id === sessionId ? cur : null;
  if (!session && sessionId) {
    session = (await pool.query("SELECT id, name, current_term FROM academic_sessions WHERE id = $1 AND institution_id = $2", [sessionId, req.staff.institutionId])).rows[0] || null;
  }
  const term = req.query.term ?? req.body?.term ?? session?.current_term ?? "";
  return { session, term: String(term || "").trim() };
}

async function pendingRequests(departmentIds) {
  if (!departmentIds.length) return [];
  const r = await pool.query(
    `SELECT r.id, r.reason, r.created_at, l.id AS lecture_id, l.title, l.class_type, l.started_at, l.ended_at, l.venue,
            c.id AS course_id, c.code, c.title AS course_title, s.full_name AS lecturer,
            (SELECT count(*)::int FROM lecture_marks m WHERE m.lecture_id = l.id) AS marked
       FROM inclass_late_requests r JOIN lectures l ON l.id = r.lecture_id JOIN courses c ON c.id = l.course_id
       LEFT JOIN staff s ON s.id = r.requested_by
      WHERE r.status = 'pending' AND c.department_id = ANY($1::uuid[])
      ORDER BY r.created_at`,
    [departmentIds]
  );
  return r.rows.map((x) => ({
    id: x.id, reason: x.reason, askedAt: x.created_at, lecturer: x.lecturer,
    lecture: { id: x.lecture_id, title: x.title, classType: x.class_type || "lecture", startedAt: x.started_at, endedAt: x.ended_at, venue: x.venue, minutes: Math.round((new Date(x.ended_at) - new Date(x.started_at)) / 60000) },
    course: { id: x.course_id, code: x.code, title: x.course_title },
  }));
}

async function departmentSummary(req, dept) {
  const { session, term } = await pickPeriod(req);
  const cal = calendarView(await calendarFor(req.staff.institutionId, dept.id, session?.id, term));
  const courses = session ? await departmentCourses(dept.id, session.id, cal ? termKey(cal.term) || termKey(term) : termKey(term)) : [];
  const ids = courses.map((c) => c.id);
  const wk = cal ? weeksOf(cal) : null;
  const lectures = cal ? await deliveredLectures(ids, wk.start, Math.min(Date.now() + 60000, wk.endExcl)) : [];
  const rows = summarise(courses, lectures, cal, await lecturersOf(ids));
  const order = { red: 0, amber: 1, green: 2, early: 3 };
  rows.sort((a, b) => order[a.status] - order[b.status] || (a.percent ?? 999) - (b.percent ?? 999) || a.code.localeCompare(b.code));
  const counts = { green: 0, amber: 0, red: 0, early: 0 };
  for (const r of rows) counts[r.status] += 1;
  return {
    department: { id: dept.id, name: dept.name, shortCode: dept.short_code },
    canManage: !!(dept.as_hod || req.staff.isInstitutionCoordinator),
    session: session ? { id: session.id, name: session.name } : null,
    term,
    calendar: cal,
    weeks: wk ? { total: wk.total, teaching: wk.teaching, done: wk.done, doneTeaching: wk.doneTeaching, current: wk.current, isBreak: wk.isBreak } : null,
    rules: { minHours: MIN_HOURS, green: GREEN, amber: AMBER },
    counts,
    courses: rows,
    requests: await pendingRequests([dept.id]),
  };
}

// ---- Summary for a department (HOD, Dean, institution admin) ----
deliveryRouter.get("/staff/delivery/departments/:id", ah(async (req, res) => {
  await ensureDeliverySchema();
  const dept = await canSeeDepartment(req.staff, req.params.id);
  if (!dept) return res.status(404).json({ error: "Department not found, or you are not its HOD or Dean." });
  res.json(await departmentSummary(req, dept));
}));

deliveryRouter.get("/staff/delivery/departments/:id/export.xlsx", ah(async (req, res) => {
  await ensureDeliverySchema();
  const dept = await canSeeDepartment(req.staff, req.params.id);
  if (!dept) return res.status(404).json({ error: "Department not found, or you are not its HOD or Dean." });
  const s = await departmentSummary(req, dept);
  const h = (m) => Math.round((m / 60) * 10) / 10;
  const label = { green: "On track", amber: "Behind", red: "Far behind", early: "Too early to tell" };
  const rows = [
    ["Course", "Title", "Coordinator", "Co-lecturers", "Hours a week", "Delivered (h)", "Online (h)", "In class (h)", "Expected so far (h)", "Delivered %", "Status", "Lectures", "Last lecture"],
    ...s.courses.map((c) => [c.code, c.title, c.coordinator || "", c.lecturers.join(", "), c.hoursPerWeek, h(c.deliveredMinutes), h(c.onlineMinutes), h(c.inclassMinutes), c.expectedHours ?? "", c.percent ?? "", label[c.status], c.lectures, c.lastLecture ? `${ymd(new Date(c.lastLecture.at))} (${c.lastLecture.held})` : ""]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 10 }, { wch: 32 }, { wch: 22 }, { wch: 28 }, ...Array(9).fill({ wch: 13 })];
  XLSX.utils.book_append_sheet(wb, ws, "Lecture delivery");
  const note = XLSX.utils.aoa_to_sheet([
    [`${s.department.name} · ${s.session?.name || ""} ${s.term || ""}`],
    [s.calendar ? `Semester ${s.calendar.startsOn} to ${s.calendar.endsOn}; ${s.weeks.doneTeaching} teaching weeks passed of ${s.weeks.teaching}.` : "Semester dates not set."],
    [`Expected = hours a week (credit units, at least ${MIN_HOURS}) x teaching weeks passed. Online and in-class lectures count together; each lecture counts at most 6 hours.`],
    [`On track ${GREEN}% and above; behind ${AMBER}-${GREEN - 1}%; far behind under ${AMBER}%.`],
    [`Downloaded ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC`],
  ]);
  XLSX.utils.book_append_sheet(wb, note, "About");
  res.set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.set("Content-Disposition", `attachment; filename="lecture-delivery-${String(dept.short_code || "dept").replace(/[^A-Za-z0-9]+/g, "")}-${ymd(new Date())}.xlsx"`);
  res.send(XLSX.write(wb, { type: "buffer", bookType: "xlsx" }));
}));

// ---- One course: summary and every lecture (HOD, Dean, admin, the coordinator and co-lecturers) ----
async function courseAccess(staff, courseId) {
  const c = (await pool.query(
    `SELECT c.*, s.full_name AS coordinator_name, h.hours_per_week,
            EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2) AS on_course
       FROM courses c LEFT JOIN staff s ON s.id = c.coordinator_id LEFT JOIN course_hours h ON h.course_id = c.id
      WHERE c.id = $1 AND c.institution_id = $3`, [courseId, staff.staffId, staff.institutionId])).rows[0];
  if (!c) return null;
  const dept = c.department_id ? await canSeeDepartment(staff, c.department_id) : null;
  if (!dept && String(c.coordinator_id) !== String(staff.staffId) && !c.on_course) return null;
  return { course: c, dept };
}

deliveryRouter.get("/staff/delivery/courses/:id", ah(async (req, res) => {
  await ensureDeliverySchema();
  const a = await courseAccess(req.staff, req.params.id);
  if (!a) return res.status(404).json({ error: "Course not found." });
  const c = a.course;
  const cur = await currentSession(req.staff.institutionId);
  const sessionId = c.academic_session_id || cur?.id;
  const term = c.term || (sessionId === cur?.id ? cur?.current_term : "") || "";
  const cal = calendarView(await calendarFor(req.staff.institutionId, c.department_id, sessionId, term));
  const wk = cal ? weeksOf(cal) : null;
  const lectures = cal ? await deliveredLectures([c.id], wk.start, Math.min(Date.now() + 60000, wk.endExcl)) : await deliveredLectures([c.id], Date.now() - 200 * 86400000, Date.now() + 60000);
  const [row] = summarise([c], lectures, cal, await lecturersOf([c.id]));
  const pending = (await pool.query(
    `SELECT l.id, l.title, l.started_at, l.approval, r.reason, r.note, r.status FROM lectures l LEFT JOIN inclass_late_requests r ON r.lecture_id = l.id
      WHERE l.course_id = $1 AND l.approval IN ('pending', 'rejected') ORDER BY l.started_at DESC LIMIT 20`, [c.id])).rows;
  res.json({
    course: row,
    calendar: cal,
    weeks: wk ? { total: wk.total, teaching: wk.teaching, done: wk.done, doneTeaching: wk.doneTeaching, current: wk.current, isBreak: wk.isBreak } : null,
    canManage: !!(a.dept && (a.dept.as_hod || req.staff.isInstitutionCoordinator)),
    rules: { minHours: MIN_HOURS, green: GREEN, amber: AMBER, editDays: EDIT_DAYS },
    lectures: lectures.map((l) => ({
      id: l.id, title: l.title, held: l.kind === "inclass" ? "in class" : "online", classType: l.class_type, startedAt: l.started_at, endedAt: l.ended_at,
      minutes: l.minutes, lecturer: l.lecturer, present: l.kind === "inclass" ? l.marked : l.joined, recordedAfter: l.recorded_after, autoEnded: l.auto_ended, weekNumber: l.week_number,
    })),
    notCounted: pending.map((p) => ({ id: p.id, title: p.title, startedAt: p.started_at, status: p.approval, reason: p.reason, note: p.note })),
  });
}));

// ---- Hours a week for a course (HOD) ----
deliveryRouter.put("/staff/delivery/courses/:id/hours", ah(async (req, res) => {
  await ensureDeliverySchema();
  const a = await courseAccess(req.staff, req.params.id);
  if (!a || !a.dept || !(a.dept.as_hod || req.staff.isInstitutionCoordinator)) return res.status(403).json({ error: "Only the HOD can change a course's hours." });
  const raw = req.body?.hoursPerWeek;
  if (raw === null || raw === "" || raw === undefined) {
    await pool.query("DELETE FROM course_hours WHERE course_id = $1", [a.course.id]);
  } else {
    const n = Math.round(Number(raw) * 2) / 2;
    if (!Number.isFinite(n) || n < MIN_HOURS || n > 30) return res.status(400).json({ error: `Hours a week must be between ${MIN_HOURS} and 30.` });
    await pool.query(
      `INSERT INTO course_hours (course_id, hours_per_week, set_by) VALUES ($1,$2,$3)
       ON CONFLICT (course_id) DO UPDATE SET hours_per_week = EXCLUDED.hours_per_week, set_by = EXCLUDED.set_by, set_at = now()`,
      [a.course.id, n, req.staff.staffId]
    );
  }
  const c = (await pool.query("SELECT c.credit_units, h.hours_per_week FROM courses c LEFT JOIN course_hours h ON h.course_id = c.id WHERE c.id = $1", [a.course.id])).rows[0];
  res.json({ hoursPerWeek: hoursPerWeek(c), hoursRaised: c.hours_per_week != null });
}));

// ---- Semester dates ----
// Read: the institution's dates and (when a department is given) the department's own, for a session and semester.
deliveryRouter.get("/staff/delivery/calendar", ah(async (req, res) => {
  await ensureDeliverySchema();
  const { session, term } = await pickPeriod(req);
  const sessions = (await pool.query("SELECT id, name, is_current, current_term FROM academic_sessions WHERE institution_id = $1 ORDER BY created_at DESC", [req.staff.institutionId])).rows;
  const departmentId = req.query.departmentId || null;
  let dept = null;
  if (departmentId) {
    dept = await canSeeDepartment(req.staff, departmentId);
    if (!dept) return res.status(404).json({ error: "Department not found." });
  }
  const row = async (deptId) =>
    session ? calendarView((await pool.query(
      "SELECT * FROM semester_calendars WHERE institution_id = $1 AND academic_session_id = $2 AND term_key = $3 AND department_id IS NOT DISTINCT FROM $4",
      [req.staff.institutionId, session.id, termKey(term), deptId])).rows[0]) : null;
  const loc = dept ? (await pool.query("SELECT location_check FROM department_delivery_settings WHERE department_id = $1", [dept.id])).rows[0] : null;
  res.json({
    sessions: sessions.map((s) => ({ id: s.id, name: s.name, isCurrent: s.is_current, currentTerm: s.current_term })),
    session: session ? { id: session.id, name: session.name } : null,
    term,
    institution: await row(null),
    department: dept ? await row(dept.id) : null,
    effective: session ? calendarView(await calendarFor(req.staff.institutionId, dept?.id, session.id, term)) : null,
    locationCheck: loc ? !!loc.location_check : true, // on unless the HOD turned it off
    canEditInstitution: !!req.staff.isInstitutionCoordinator,
    canEditDepartment: !!(dept && (dept.as_hod || req.staff.isInstitutionCoordinator)),
  });
}));

function cleanBreaks(list, total) {
  const seen = new Set();
  const out = [];
  for (const b of Array.isArray(list) ? list : []) {
    const week = Math.round(Number(b?.week));
    if (!Number.isFinite(week) || week < 1 || week > total || seen.has(week)) continue;
    seen.add(week);
    out.push({ week, label: String(b?.label || "").trim().slice(0, 60) || "Break" });
  }
  return out.sort((a, b) => a.week - b.week);
}

// Save: scope "institution" (institution admin) or "department" (its HOD). remove: true takes the department's own
// dates away so the institution's apply again.
deliveryRouter.put("/staff/delivery/calendar", ah(async (req, res) => {
  await ensureDeliverySchema();
  const { session, term } = await pickPeriod(req);
  if (!session) return res.status(400).json({ error: "Set a current academic session first (institution admin, Academic sessions)." });
  const scope = req.body?.scope === "department" ? "department" : "institution";
  let deptId = null;
  if (scope === "institution") {
    if (!req.staff.isInstitutionCoordinator) return res.status(403).json({ error: "Only the institution admin can set the institution's semester dates." });
  } else {
    const dept = await canManageDepartment(req.staff, req.body?.departmentId);
    if (!dept) return res.status(403).json({ error: "Only the HOD can set the department's semester dates." });
    deptId = dept.id;
    if (req.body?.remove) {
      await pool.query("DELETE FROM semester_calendars WHERE institution_id = $1 AND academic_session_id = $2 AND term_key = $3 AND department_id = $4", [req.staff.institutionId, session.id, termKey(term), deptId]);
      return res.json({ ok: true, removed: true });
    }
  }
  const { startsOn, endsOn } = req.body || {};
  if (!DATE_RE.test(String(startsOn)) || !DATE_RE.test(String(endsOn))) return res.status(400).json({ error: "Give the start and end dates." });
  const days = (Date.parse(endsOn) - Date.parse(startsOn)) / 86400000;
  if (days < 27) return res.status(400).json({ error: "The semester must be at least 4 weeks long, ending after it starts." });
  if (days > 40 * 7) return res.status(400).json({ error: "The semester can be at most 40 weeks long." });
  const total = Math.ceil((days + 1) / 7);
  const breaks = cleanBreaks(req.body?.breakWeeks, total);
  const r = await pool.query(
    `INSERT INTO semester_calendars (institution_id, department_id, academic_session_id, term_key, term_label, starts_on, ends_on, break_weeks, updated_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)
     ON CONFLICT (institution_id, COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid), academic_session_id, term_key)
     DO UPDATE SET term_label = EXCLUDED.term_label, starts_on = EXCLUDED.starts_on, ends_on = EXCLUDED.ends_on,
                   break_weeks = EXCLUDED.break_weeks, updated_by = EXCLUDED.updated_by, updated_at = now()
     RETURNING *`,
    [req.staff.institutionId, deptId, session.id, termKey(term), term || null, startsOn, endsOn, JSON.stringify(breaks), req.staff.staffId]
  );
  res.json({ calendar: calendarView(r.rows[0]) });
}));

// Location check switch for a department (HOD). Off unless turned on.
deliveryRouter.put("/staff/delivery/departments/:id/location-check", ah(async (req, res) => {
  await ensureDeliverySchema();
  const dept = await canManageDepartment(req.staff, req.params.id);
  if (!dept) return res.status(403).json({ error: "Only the HOD can change this." });
  const on = !!req.body?.on;
  await pool.query(
    `INSERT INTO department_delivery_settings (department_id, location_check, updated_by) VALUES ($1,$2,$3)
     ON CONFLICT (department_id) DO UPDATE SET location_check = EXCLUDED.location_check, updated_by = EXCLUDED.updated_by, updated_at = now()`,
    [dept.id, on, req.staff.staffId]
  );
  res.json({ locationCheck: on });
}));

// ---- Late entries ----
deliveryRouter.post("/staff/delivery/requests/:id", ah(async (req, res) => {
  await ensureDeliverySchema();
  const r = (await pool.query(
    `SELECT r.*, c.department_id, l.id AS lid FROM inclass_late_requests r JOIN lectures l ON l.id = r.lecture_id JOIN courses c ON c.id = l.course_id
      WHERE r.id = $1 AND l.institution_id = $2`, [req.params.id, req.staff.institutionId])).rows[0];
  if (!r) return res.status(404).json({ error: "Request not found." });
  if (!(await canManageDepartment(req.staff, r.department_id))) return res.status(403).json({ error: "Only the HOD can decide this." });
  if (r.status !== "pending") return res.status(409).json({ error: `This request was already ${r.status}.` });
  const approve = req.body?.decision === "approve";
  if (req.body?.decision !== "approve" && req.body?.decision !== "reject") return res.status(400).json({ error: "Approve or reject." });
  const note = String(req.body?.note || "").trim().slice(0, 500) || null;
  if (!approve && !note) return res.status(400).json({ error: "Say briefly why, so the lecturer knows." });
  await pool.query("UPDATE inclass_late_requests SET status = $2, decided_by = $3, decided_at = now(), note = $4 WHERE id = $1", [r.id, approve ? "approved" : "rejected", req.staff.staffId, note]);
  await pool.query(
    `UPDATE lectures SET approval = $2, marks_unlocked_until = CASE WHEN $2 = 'approved' THEN now() + make_interval(days => $3) ELSE NULL END WHERE id = $1`,
    [r.lid, approve ? "approved" : "rejected", EDIT_DAYS]
  );
  res.json({ ok: true, status: approve ? "approved" : "rejected" });
}));

// Reopen an older lecture's attendance for 7 days (HOD), so the lecturer can correct it.
deliveryRouter.post("/staff/delivery/lectures/:id/unlock", ah(async (req, res) => {
  await ensureDeliverySchema();
  const l = (await pool.query("SELECT l.id, l.kind, l.approval, c.department_id FROM lectures l JOIN courses c ON c.id = l.course_id WHERE l.id = $1 AND l.institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
  if (!l || l.kind !== "inclass") return res.status(404).json({ error: "In-class lecture not found." });
  if (!(await canManageDepartment(req.staff, l.department_id))) return res.status(403).json({ error: "Only the HOD can reopen attendance." });
  if (l.approval === "pending" || l.approval === "rejected") return res.status(409).json({ error: "Decide the late-entry request first." });
  const r = await pool.query("UPDATE lectures SET marks_unlocked_until = now() + make_interval(days => $2) WHERE id = $1 RETURNING marks_unlocked_until", [l.id, EDIT_DAYS]);
  res.json({ unlockedUntil: r.rows[0].marks_unlocked_until });
}));

