// Staff activity (2026-10-21): who is doing what, and when, in a department. The HOD sees their own department;
// the Dean picks any department in their faculty. Read-only.
//
// Nothing new is recorded for this: it reads what the platform already keeps.
//   - lectures: set up (created_at), held (started_at -> ended_at, with attendance), recorded lectures uploaded
//   - exams and quizzes (CA tests): created, and their open window with how many students submitted
//   - grading: answers a staff member marked (answers.graded_by / graded_at), grouped per exam per day
//   - results: a course's results submitted to the HOD (courses.result_submitted_at, by its coordinator)
//   - course announcements
// "Who" for a lecture or an exam is the staff member who created it (the platform does not record which
// co-lecturer pressed Start).
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureReminderSchema } from "../lib/reminders.js";
import { ensureInclassSchema } from "../lib/inclass.js";

export const staffActivityRouter = Router();
staffActivityRouter.use("/staff/activity", requireStaff);

const TYPES = ["lecture", "exam", "grading", "results", "announcement"];
const MAX_DAYS = 92;
const MAX_EVENTS = 600;

// Departments this person may watch: those they head, and every department in a faculty they are Dean of.
async function watchableDepartments(staff) {
  const r = await pool.query(
    `SELECT d.id, d.name, d.short_code, f.id AS faculty_id, f.name AS faculty_name,
            (d.head_staff_id = $2) AS as_hod, (f.dean_staff_id = $2) AS as_dean
     FROM departments d
     JOIN faculties f ON f.id = d.faculty_id
     WHERE d.institution_id = $1 AND (d.head_staff_id = $2 OR f.dean_staff_id = $2)
     ORDER BY f.name, d.name`,
    [staff.institutionId, staff.staffId]
  );
  return r.rows;
}

staffActivityRouter.get(
  "/staff/activity/departments",
  ah(async (req, res) => {
    const rows = await watchableDepartments(req.staff);
    res.json({
      departments: rows.map((d) => ({ id: d.id, name: d.name, shortCode: d.short_code, facultyName: d.faculty_name, asHod: d.as_hod, asDean: d.as_dean })),
    });
  })
);

function parseRange(q) {
  const day = 24 * 3600 * 1000;
  let to = q.to ? new Date(`${q.to}T23:59:59.999`) : new Date();
  let from = q.from ? new Date(`${q.from}T00:00:00`) : new Date(to.getTime() - 6 * day);
  if (Number.isNaN(to.getTime())) to = new Date();
  if (Number.isNaN(from.getTime())) from = new Date(to.getTime() - 6 * day);
  if (q.from && /^\d{4}-\d{2}-\d{2}$/.test(q.from) && q.tzOffset != null) {
    // Dates are the viewer's local days: shift by their offset (minutes, as JavaScript's getTimezoneOffset gives).
    const off = Number(q.tzOffset) || 0;
    from = new Date(Date.parse(`${q.from}T00:00:00Z`) + off * 60000);
    if (q.to && /^\d{4}-\d{2}-\d{2}$/.test(q.to)) to = new Date(Date.parse(`${q.to}T23:59:59.999Z`) + off * 60000);
  }
  if (from > to) [from, to] = [to, from];
  if (to - from > MAX_DAYS * day) from = new Date(to.getTime() - MAX_DAYS * day);
  return { from, to };
}

staffActivityRouter.get(
  "/staff/activity/departments/:id",
  ah(async (req, res) => {
    // One department, or "all": every department in the Dean's faculty (or faculties) at once.
    const watchable = await watchableDepartments(req.staff);
    let depts;
    if (req.params.id === "all") {
      depts = watchable.filter((d) => d.as_dean);
      if (!depts.length) depts = watchable;
    } else {
      depts = watchable.filter((d) => d.id === req.params.id);
    }
    if (!depts.length) return res.status(403).json({ error: "You can see staff activity only for a department you head, or one in your faculty as Dean." });
    const ids = depts.map((d) => d.id);
    const deptName = new Map(depts.map((d) => [d.id, d.name]));
    const faculties = [...new Set(depts.map((d) => d.faculty_name))];
    const dept = depts.length === 1 ? depts[0] : { id: "all", name: `All departments${faculties.length === 1 ? ` in ${faculties[0]}` : ""}`, faculty_name: faculties.join(", ") };
    await ensureReminderSchema(); // lectures.scheduled_at, for "Coming up"
    await ensureInclassSchema(); // lecture_marks, for lectures held in class
    const { from, to } = parseRange(req.query);
    const staffFilter = /^[0-9a-f-]{36}$/i.test(String(req.query.staffId || "")) ? String(req.query.staffId) : null;
    const typeFilter = TYPES.includes(String(req.query.type)) ? String(req.query.type) : null;
    const tzOffset = Number(req.query.tzOffset) || 0; // for grouping grading by the viewer's day
    const P = [ids, from, to];

    const [people, lectures, exams, grading, results, announcements, liveLectures, openExams, comingLectures, comingExams] = await Promise.all([
      // Everyone teaching in the department: home department here, or coordinator / co-lecturer of one of its courses.
      pool.query(
        `SELECT s.id, s.full_name, s.email,
                (s.department_id = ANY($1::uuid[])) AS home, s.department_id AS home_dept,
                COALESCE(array_agg(DISTINCT c.code) FILTER (WHERE c.id IS NOT NULL), '{}') AS courses
         FROM staff s
         LEFT JOIN courses c ON c.department_id = ANY($1::uuid[]) AND c.archived_at IS NULL
              AND (c.coordinator_id = s.id OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = s.id AND ci.role = 'co_lecturer'))
         WHERE s.institution_id = $2
           AND (s.department_id = ANY($1::uuid[]) OR c.id IS NOT NULL)
         GROUP BY s.id
         ORDER BY s.full_name`,
        [ids, req.staff.institutionId]
      ),
      pool.query(
        `SELECT l.id, l.title, l.kind, l.status, l.week_number, l.created_at, l.started_at, l.ended_at, l.created_by,
                c.id AS course_id, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title,
                (SELECT count(*)::int FROM lecture_attendance la WHERE la.lecture_id = l.id) AS attendees,
                (SELECT count(*)::int FROM lecture_marks lm WHERE lm.lecture_id = l.id) AS marked, l.class_type, l.recorded_after, l.auto_ended, l.approval
         FROM lectures l JOIN courses c ON c.id = l.course_id
         WHERE c.department_id = ANY($1::uuid[])
           AND (l.created_at BETWEEN $2 AND $3 OR l.started_at BETWEEN $2 AND $3 OR l.ended_at BETWEEN $2 AND $3)`,
        P
      ),
      pool.query(
        `SELECT e.id, e.title, e.kind, e.is_published, e.created_at, e.starts_at, e.ends_at, e.created_by, e.duration_minutes,
                c.id AS course_id, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.submitted_at IS NOT NULL) AS submitted,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.started_at IS NOT NULL) AS started
         FROM exams e JOIN courses c ON c.id = e.course_id
         WHERE c.department_id = ANY($1::uuid[])
           AND (e.created_at BETWEEN $2 AND $3 OR (e.starts_at BETWEEN $2 AND $3 AND e.is_published))`,
        P
      ),
      pool.query(
        `SELECT a.graded_by, e.id AS exam_id, e.title, e.kind, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title,
                to_char(a.graded_at - make_interval(mins => $4), 'YYYY-MM-DD') AS day,
                count(*)::int AS answers, min(a.graded_at) AS first_at, max(a.graded_at) AS last_at
         FROM answers a
         JOIN exam_sessions s ON s.id = a.session_id
         JOIN exams e ON e.id = s.exam_id
         JOIN courses c ON c.id = e.course_id
         WHERE c.department_id = ANY($1::uuid[]) AND a.graded_by IS NOT NULL AND a.graded_at BETWEEN $2 AND $3
         GROUP BY a.graded_by, e.id, c.id, day`,
        [...P, tzOffset]
      ),
      pool.query(
        `SELECT c.id AS course_id, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title, c.coordinator_id, c.result_submitted_at, c.result_status
         FROM courses c
         WHERE c.department_id = ANY($1::uuid[]) AND c.result_submitted_at BETWEEN $2 AND $3`,
        P
      ),
      pool.query(
        `SELECT a.id, a.title, a.staff_id, a.created_at, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title
         FROM course_announcements a JOIN courses c ON c.id = a.course_id
         WHERE c.department_id = ANY($1::uuid[]) AND a.created_at BETWEEN $2 AND $3`,
        P
      ),
      pool.query(
        `SELECT l.id, l.title, l.started_at, l.created_by, c.department_id AS dept_id, c.code AS course_code,
                (SELECT count(*)::int FROM lecture_attendance la WHERE la.lecture_id = l.id AND la.left_at IS NULL) AS present
         FROM lectures l JOIN courses c ON c.id = l.course_id
         WHERE c.department_id = ANY($1::uuid[]) AND l.status = 'live'`,
        [ids]
      ),
      pool.query(
        `SELECT e.id, e.title, e.kind, e.starts_at, e.ends_at, e.created_by, c.department_id AS dept_id, c.code AS course_code,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.started_at IS NOT NULL AND s.submitted_at IS NULL) AS writing,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.submitted_at IS NOT NULL) AS submitted
         FROM exams e JOIN courses c ON c.id = e.course_id
         WHERE c.department_id = ANY($1::uuid[]) AND e.is_published AND e.starts_at <= now() AND COALESCE(e.available_until, e.ends_at) >= now()`,
        [ids]
      ),
      // Coming up (next 14 days): scheduled lectures and exams/quizzes not started yet.
      pool.query(
        `SELECT l.id, l.title, l.kind, l.scheduled_at, l.created_by, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title
         FROM lectures l JOIN courses c ON c.id = l.course_id
         WHERE c.department_id = ANY($1::uuid[]) AND l.status = 'scheduled'
           AND l.scheduled_at BETWEEN now() AND now() + interval '14 days'
         ORDER BY l.scheduled_at LIMIT 100`,
        [ids]
      ),
      pool.query(
        `SELECT e.id, e.title, e.kind, e.is_published, e.starts_at, e.ends_at, e.duration_minutes, e.created_by, c.department_id AS dept_id, c.code AS course_code, c.title AS course_title
         FROM exams e JOIN courses c ON c.id = e.course_id
         WHERE c.department_id = ANY($1::uuid[]) AND e.starts_at BETWEEN now() AND now() + interval '14 days'
         ORDER BY e.starts_at LIMIT 100`,
        [ids]
      ),
    ]);

    // Names for anyone who acted here but is not in the list above (e.g. moved to another department since).
    const names = new Map(people.rows.map((p) => [p.id, p.full_name]));
    const actorIds = new Set();
    for (const l of lectures.rows) if (l.created_by) actorIds.add(l.created_by);
    for (const e of exams.rows) if (e.created_by) actorIds.add(e.created_by);
    for (const g of grading.rows) actorIds.add(g.graded_by);
    for (const r of results.rows) if (r.coordinator_id) actorIds.add(r.coordinator_id);
    for (const a of announcements.rows) if (a.staff_id) actorIds.add(a.staff_id);
    for (const l of liveLectures.rows) if (l.created_by) actorIds.add(l.created_by);
    for (const e of openExams.rows) if (e.created_by) actorIds.add(e.created_by);
    for (const r of [...comingLectures.rows, ...comingExams.rows]) if (r.created_by) actorIds.add(r.created_by);
    const missing = [...actorIds].filter((id) => !names.has(id));
    if (missing.length) {
      const extra = await pool.query("SELECT id, full_name FROM staff WHERE id = ANY($1::uuid[])", [missing]);
      for (const s of extra.rows) names.set(s.id, s.full_name);
    }
    const who = (id) => (id ? names.get(id) || "Former staff" : "Unknown");
    const examKind = (k) => (k === "ca" ? "quiz / test" : "exam");
    const inRange = (t) => t && new Date(t) >= from && new Date(t) <= to;
    const minutes = (a, b) => Math.max(0, Math.round((new Date(b) - new Date(a)) / 60000));

    const events = [];
    const dn = (id) => deptName.get(id) || null;
    const add = (e) => events.push(e);
    for (const l of lectures.rows) {
      const course = { code: l.course_code, title: l.course_title };
      if (l.kind === "recorded" && inRange(l.created_at)) {
        add({ type: "lecture", department: dn(l.dept_id), at: l.created_at, staffId: l.created_by, course, what: `Uploaded a recorded lecture: ${l.title}`, detail: l.week_number ? `Week ${l.week_number}` : null });
      } else if (l.kind === "live" && inRange(l.created_at)) {
        add({ type: "lecture", department: dn(l.dept_id), at: l.created_at, staffId: l.created_by, course, what: `Set up a live lecture: ${l.title}`, detail: l.status === "scheduled" ? "Not started yet" : null });
      }
      // Held in class (2026-11-16): started with a check-in code, or recorded afterwards with names ticked / Excel.
      if (l.kind === "inclass" && l.started_at && (inRange(l.started_at) || inRange(l.ended_at))) {
        const live = l.status === "live";
        add({
          type: "lecture",
          department: dn(l.dept_id),
          at: l.started_at,
          endAt: live ? null : l.ended_at,
          staffId: l.created_by,
          course,
          what: `${live ? "Teaching in class now" : `Taught in class (${l.class_type || "lecture"})`}: ${l.title}`,
          detail: [live ? "still running" : l.ended_at ? `${minutes(l.started_at, l.ended_at)} min` : null, `${l.marked} student${l.marked === 1 ? "" : "s"} present`, l.recorded_after ? "recorded after the lecture" : null, l.auto_ended ? "ended automatically" : null, l.approval === "pending" ? "late entry waiting for HOD approval" : l.approval === "rejected" ? "late entry not approved" : null].filter(Boolean).join(" · "),
          minutes: !live && l.ended_at && !["pending", "rejected"].includes(l.approval) ? minutes(l.started_at, l.ended_at) : 0,
          held: true,
          live,
        });
      }
      if (l.kind === "live" && l.started_at && (inRange(l.started_at) || inRange(l.ended_at))) {
        const live = l.status === "live";
        add({
          type: "lecture",
          department: dn(l.dept_id),
          at: l.started_at,
          endAt: live ? null : l.ended_at,
          staffId: l.created_by,
          course,
          what: `${live ? "Teaching now" : "Taught a live lecture"}: ${l.title}`,
          detail: [live ? "still live" : l.ended_at ? `${minutes(l.started_at, l.ended_at)} min` : null, `${l.attendees} student${l.attendees === 1 ? "" : "s"} attended`].filter(Boolean).join(" · "),
          minutes: !live && l.ended_at ? minutes(l.started_at, l.ended_at) : 0,
          held: true,
          live,
        });
      }
    }
    for (const e of exams.rows) {
      const course = { code: e.course_code, title: e.course_title };
      if (inRange(e.created_at)) {
        add({ type: "exam", department: dn(e.dept_id), at: e.created_at, staffId: e.created_by, course, what: `Created ${examKind(e.kind)}: ${e.title}`, detail: e.is_published ? null : "Not published yet", opensAt: e.is_published ? e.starts_at : null, created: true });
      }
      if (e.is_published && inRange(e.starts_at)) {
        add({ type: "exam", department: dn(e.dept_id), at: e.starts_at, endAt: e.ends_at, staffId: e.created_by, course, what: `${examKind(e.kind) === "exam" ? "Exam" : "Quiz / test"} ${new Date(e.ends_at) < new Date() ? "held" : "opened"}: ${e.title}`, detail: `${new Date(e.ends_at) < new Date() ? "closed · " : "open now · "}${e.submitted} submitted${e.started > e.submitted ? `, ${e.started - e.submitted} started but not submitted` : ""} · ${e.duration_minutes} min` });
      }
    }
    for (const g of grading.rows) {
      add({
        type: "grading",
        department: dn(g.dept_id),
        at: g.first_at,
        endAt: g.last_at,
        staffId: g.graded_by,
        course: { code: g.course_code, title: g.course_title },
        what: `Marked ${g.answers} answer${g.answers === 1 ? "" : "s"}: ${g.title}`,
        detail: examKind(g.kind),
        answers: g.answers,
      });
    }
    for (const r of results.rows) {
      add({ type: "results", department: dn(r.dept_id), at: r.result_submitted_at, staffId: r.coordinator_id, course: { code: r.course_code, title: r.course_title }, what: "Submitted the course results to the HOD", detail: null });
    }
    for (const a of announcements.rows) {
      add({ type: "announcement", department: dn(a.dept_id), at: a.created_at, staffId: a.staff_id, course: { code: a.course_code, title: a.course_title }, what: `Posted an announcement: ${a.title}`, detail: null });
    }

    // Per person, over the whole period (before the person/type filters, so the summary always shows everyone).
    const summary = new Map();
    const blank = (id) => ({ staffId: id, name: who(id), courses: [], lecturesHeld: 0, minutesTaught: 0, recordedUploaded: 0, examsCreated: 0, answersMarked: 0, resultsSubmitted: 0, announcements: 0, lastActiveAt: null, inDepartment: false });
    for (const p of people.rows) summary.set(p.id, { ...blank(p.id), courses: p.courses, inDepartment: true, department: dn(p.home_dept) });
    for (const e of events) {
      if (!e.staffId) continue;
      if (!summary.has(e.staffId)) summary.set(e.staffId, blank(e.staffId));
      const s = summary.get(e.staffId);
      if (e.type === "lecture" && e.held) {
        s.lecturesHeld += 1;
        s.minutesTaught += e.minutes || 0;
      }
      if (e.type === "lecture" && e.what.startsWith("Uploaded")) s.recordedUploaded += 1;
      if (e.type === "exam" && e.created) s.examsCreated += 1;
      if (e.type === "grading") s.answersMarked += e.answers;
      if (e.type === "results") s.resultsSubmitted += 1;
      if (e.type === "announcement") s.announcements += 1;
      const last = e.endAt && new Date(e.endAt) <= to ? e.endAt : e.at;
      if (!s.lastActiveAt || new Date(last) > new Date(s.lastActiveAt)) s.lastActiveAt = last;
    }

    let list = events.filter((e) => (!staffFilter || e.staffId === staffFilter) && (!typeFilter || e.type === typeFilter));
    list.sort((a, b) => new Date(b.at) - new Date(a.at));
    const truncated = list.length > MAX_EVENTS;
    list = list.slice(0, MAX_EVENTS).map(({ held, created, minutes: _m, answers: _a, ...e }) => ({ ...e, staffName: who(e.staffId) }));

    res.json({
      department: { id: dept.id, name: dept.name, facultyName: dept.faculty_name },
      multiple: depts.length > 1,
      from: from.toISOString(),
      to: to.toISOString(),
      now: {
        lectures: liveLectures.rows.map((l) => ({ id: l.id, title: l.title, department: dn(l.dept_id), courseCode: l.course_code, staffName: who(l.created_by), startedAt: l.started_at, present: l.present })),
        exams: openExams.rows.map((e) => ({ id: e.id, title: e.title, kind: e.kind, department: dn(e.dept_id), courseCode: e.course_code, staffName: who(e.created_by), startsAt: e.starts_at, endsAt: e.ends_at, writing: e.writing, submitted: e.submitted })),
      },
      people: [...summary.values()].sort((a, b) => (b.lastActiveAt ? 1 : 0) - (a.lastActiveAt ? 1 : 0) || a.name.localeCompare(b.name)),
      events: list,
      upcoming: [
        ...comingLectures.rows.map((l) => ({ type: "lecture", at: l.scheduled_at, staffName: who(l.created_by), department: dn(l.dept_id), course: { code: l.course_code, title: l.course_title }, what: `${l.kind === "live" ? "Live lecture" : "Lecture"}: ${l.title}` })),
        ...comingExams.rows.map((e) => ({ type: "exam", at: e.starts_at, endAt: e.ends_at, staffName: who(e.created_by), department: dn(e.dept_id), course: { code: e.course_code, title: e.course_title }, what: `${e.kind === "ca" ? "Quiz / test" : "Exam"}: ${e.title}`, detail: `${e.duration_minutes} min${e.is_published ? "" : " · not published yet"}` })),
      ].sort((a, b) => new Date(a.at) - new Date(b.at)),
      truncated,
    });
  })
);

// Bell notifications (routes/staff.js -> /staff/notifications): lectures and exams/quizzes in the departments this
// person watches, from the last 24 hours, not counting their own. Each leaves the bell once opened.
export async function staffActivityNotifications(staff) {
  const depts = await watchableDepartments(staff);
  if (!depts.length) return [];
  const ids = depts.map((d) => d.id);
  const byId = new Map(depts.map((d) => [d.id, d]));
  const [lectures, exams] = await Promise.all([
    pool.query(
      `SELECT l.id, l.title, l.kind, l.status, l.created_at, l.started_at, l.created_by, s.full_name, c.code, c.department_id
       FROM lectures l JOIN courses c ON c.id = l.course_id LEFT JOIN staff s ON s.id = l.created_by
       WHERE c.department_id = ANY($1::uuid[]) AND l.created_by IS DISTINCT FROM $2
         AND (l.created_at > now() - interval '24 hours' OR l.started_at > now() - interval '24 hours')`,
      [ids, staff.staffId]
    ),
    pool.query(
      `SELECT e.id, e.title, e.kind, e.is_published, e.created_at, e.starts_at, e.created_by, s.full_name, c.code, c.department_id
       FROM exams e JOIN courses c ON c.id = e.course_id LEFT JOIN staff s ON s.id = e.created_by
       WHERE c.department_id = ANY($1::uuid[]) AND e.created_by IS DISTINCT FROM $2
         AND (e.created_at > now() - interval '24 hours' OR (e.is_published AND e.starts_at BETWEEN now() - interval '24 hours' AND now()))`,
      [ids, staff.staffId]
    ),
  ]);
  const day = Date.now() - 24 * 3600 * 1000;
  const recent = (t) => t && new Date(t).getTime() > day && new Date(t).getTime() <= Date.now();
  const out = [];
  const push = (key, deptId, title, preview, at) => {
    const d = byId.get(deptId);
    const page = d.as_hod ? "/staff/hod" : "/staff/dean";
    out.push({ key, type: "staff_activity", title: `${title} · ${d.short_code || d.name}`, preview, at, link: `${page}?activity=${deptId}` });
  };
  for (const l of lectures.rows) {
    const name = l.full_name || "A lecturer";
    if (l.kind !== "inclass" && recent(l.created_at)) push(`activity-lecture-new-${l.id}`, l.department_id, l.kind === "recorded" ? "Recorded lecture uploaded" : "Live lecture set up", `${name} — ${l.code}: ${l.title}`, l.created_at);
    if (l.kind === "inclass" && recent(l.started_at)) push(`activity-lecture-inclass-${l.id}`, l.department_id, l.status === "live" ? "Teaching in class now" : "Lecture held in class", `${name} — ${l.code}: ${l.title}`, l.started_at);
    if (l.kind === "live" && recent(l.started_at)) push(`activity-lecture-live-${l.id}`, l.department_id, l.status === "live" ? "Lecture live now" : "Lecture held", `${name} — ${l.code}: ${l.title}`, l.started_at);
  }
  // Late in-class lectures waiting for the HOD (lecture delivery part 2): stay in the bell while they wait, up to 14 days.
  await ensureInclassSchema();
  const late = await pool.query(
    `SELECT r.id, r.created_at, l.title, s.full_name, c.code, c.department_id
       FROM inclass_late_requests r JOIN lectures l ON l.id = r.lecture_id JOIN courses c ON c.id = l.course_id
       LEFT JOIN staff s ON s.id = r.requested_by
      WHERE r.status = 'pending' AND c.department_id = ANY($1::uuid[]) AND r.created_at > now() - interval '14 days'`,
    [depts.filter((d) => d.as_hod).map((d) => d.id)]
  );
  for (const r of late.rows) {
    const d = byId.get(r.department_id);
    out.push({ key: `delivery-late-${r.id}`, type: "staff_activity", title: `Late lecture to approve · ${d.short_code || d.name}`, preview: `${r.full_name || "A lecturer"} — ${r.code}: ${r.title}`, at: r.created_at, link: "/staff/hod?tab=delivery" });
  }
  for (const e of exams.rows) {
    const name = e.full_name || "A lecturer";
    const kind = e.kind === "ca" ? "Quiz / test" : "Exam";
    if (recent(e.created_at)) push(`activity-exam-new-${e.id}`, e.department_id, `${kind} created`, `${name} — ${e.code}: ${e.title}`, e.created_at);
    if (e.is_published && recent(e.starts_at)) push(`activity-exam-open-${e.id}`, e.department_id, `${kind} opened`, `${name} — ${e.code}: ${e.title}`, e.starts_at);
  }
  return out.sort((a, b) => new Date(b.at) - new Date(a.at)).slice(0, 20);
}
