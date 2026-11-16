// Lecture delivery (2026-11-16, part 2 of "lecture delivery"). See DECISIONS.md.
//
// Semester dates: the institution admin sets the start, end and break weeks for a session and semester; an HOD can set
// different dates for the department. Each course is expected to deliver max(2, credit units) hours a week (the HOD can
// raise it) in every teaching week that has passed. Delivered = the length of every online (live) and in-class lecture
// held in the semester, each capped at 6 hours, not counting late entries the HOD has not approved. Green 90%+, amber
// 60-89%, red under 60%.
import { pool } from "../db/pool.js";
import { ensureInclassSchema } from "./inclass.js";

export const MIN_HOURS = 2;
export const GREEN = 90;
export const AMBER = 60;
export const CAP_MINUTES = 6 * 60;
export const LATE_MAX_DAYS = 180; // a late entry can go back at most this far
export const NEAR_METRES = 200; // location check: within this of where the lecture was started (plus phone accuracy, up to 100 m)
const DAY = 86400000;

let ready = null;
export function ensureDeliverySchema() {
  if (!ready) {
    ready = (async () => {
      await ensureInclassSchema();
      await pool.query(`
        CREATE TABLE IF NOT EXISTS semester_calendars (
          id                   UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id       UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
          department_id        UUID REFERENCES departments(id) ON DELETE CASCADE,
          academic_session_id  UUID NOT NULL REFERENCES academic_sessions(id) ON DELETE CASCADE,
          term_key             TEXT NOT NULL DEFAULT '',
          term_label           TEXT,
          starts_on            DATE NOT NULL,
          ends_on              DATE NOT NULL,
          break_weeks          JSONB NOT NULL DEFAULT '[]',
          updated_by           UUID REFERENCES staff(id) ON DELETE SET NULL,
          updated_at           TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE UNIQUE INDEX IF NOT EXISTS semester_calendars_one_idx
          ON semester_calendars (institution_id, COALESCE(department_id, '00000000-0000-0000-0000-000000000000'::uuid), academic_session_id, term_key);
        CREATE TABLE IF NOT EXISTS course_hours (
          course_id       UUID PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
          hours_per_week  NUMERIC(4,1) NOT NULL,
          set_by          UUID REFERENCES staff(id) ON DELETE SET NULL,
          set_at          TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS department_delivery_settings (
          department_id   UUID PRIMARY KEY REFERENCES departments(id) ON DELETE CASCADE,
          location_check  BOOLEAN NOT NULL DEFAULT false,
          updated_by      UUID REFERENCES staff(id) ON DELETE SET NULL,
          updated_at      TIMESTAMPTZ NOT NULL DEFAULT now()
        );
      `);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

export const termKey = (t) => String(t || "").trim().toLowerCase();

export async function currentSession(institutionId) {
  return (await pool.query("SELECT id, name, current_term FROM academic_sessions WHERE institution_id = $1 AND is_current LIMIT 1", [institutionId])).rows[0] || null;
}

// The calendar for a department in a session and semester: the department's own, else the institution's;
// one saved for a named semester wins over one saved for "any semester".
export async function calendarFor(institutionId, departmentId, sessionId, term) {
  await ensureDeliverySchema();
  if (!sessionId) return null;
  const r = await pool.query(
    `SELECT * FROM semester_calendars
      WHERE institution_id = $1 AND academic_session_id = $3 AND (department_id = $2 OR department_id IS NULL) AND term_key IN ($4, '')
      ORDER BY (department_id IS NULL), (term_key = '') LIMIT 1`,
    [institutionId, departmentId || null, sessionId, termKey(term)]
  );
  return r.rows[0] || null;
}

export function calendarView(c) {
  if (!c) return null;
  return {
    id: c.id,
    scope: c.department_id ? "department" : "institution",
    departmentId: c.department_id,
    sessionId: c.academic_session_id,
    term: c.term_label || "",
    startsOn: ymd(c.starts_on),
    endsOn: ymd(c.ends_on),
    breakWeeks: Array.isArray(c.break_weeks) ? c.break_weeks : [],
    updatedAt: c.updated_at,
  };
}
export function ymd(d) {
  if (!d) return null;
  if (typeof d === "string") return d.slice(0, 10);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}
const dayMs = (s) => Date.parse(`${s}T00:00:00Z`);

// Weeks of a calendar at a moment: week 1 starts on the start date. Only weeks that have fully passed are expected.
export function weeksOf(cal, now = Date.now()) {
  const start = dayMs(cal.startsOn);
  const endExcl = dayMs(cal.endsOn) + DAY;
  const total = Math.max(1, Math.ceil((endExcl - start) / (7 * DAY)));
  const breaks = new Set((cal.breakWeeks || []).map((b) => Number(b.week)).filter((w) => w >= 1 && w <= total));
  const done = Math.max(0, Math.min(total, Math.floor((Math.min(now, endExcl) - start) / (7 * DAY))));
  let doneTeaching = 0;
  for (let w = 1; w <= done; w++) if (!breaks.has(w)) doneTeaching++;
  const current = now < start ? 0 : now >= endExcl ? null : done + 1;
  return { total, teaching: total - breaks.size, done, doneTeaching, current, isBreak: current ? breaks.has(current) : false, start, endExcl };
}

export const statusOf = (pct) => (pct === null ? "early" : pct >= GREEN ? "green" : pct >= AMBER ? "amber" : "red");

// The courses of a department in a session and semester.
export async function departmentCourses(departmentId, sessionId, term) {
  const k = termKey(term);
  const r = await pool.query(
    `SELECT c.id, c.code, c.title, c.credit_units, c.coordinator_id, c.term, c.level, s.full_name AS coordinator_name, h.hours_per_week
       FROM courses c
       LEFT JOIN staff s ON s.id = c.coordinator_id
       LEFT JOIN course_hours h ON h.course_id = c.id
      WHERE c.department_id = $1 AND c.archived_at IS NULL
        AND (c.academic_session_id = $2 OR c.academic_session_id IS NULL)
        AND ($3 = '' OR c.term IS NULL OR btrim(c.term) = '' OR lower(btrim(c.term)) = $3)
      ORDER BY c.code`,
    [departmentId, sessionId, k]
  );
  return r.rows;
}

export const hoursPerWeek = (c) => (c.hours_per_week != null ? Number(c.hours_per_week) : Math.max(MIN_HOURS, Number(c.credit_units) || 0));

// Lectures that count as delivered for these courses in [from, to).
export async function deliveredLectures(courseIds, fromMs, toMs) {
  if (!courseIds.length) return [];
  const r = await pool.query(
    `SELECT l.id, l.course_id, l.title, l.kind, l.class_type, l.started_at, l.ended_at, l.recorded_after, l.auto_ended, l.created_by,
            s.full_name AS lecturer, l.week_number,
            LEAST(EXTRACT(EPOCH FROM (l.ended_at - l.started_at)) / 60, $4)::int AS minutes,
            (SELECT count(*)::int FROM lecture_marks m WHERE m.lecture_id = l.id) AS marked,
            (SELECT count(*)::int FROM lecture_attendance a WHERE a.lecture_id = l.id) AS joined
       FROM lectures l LEFT JOIN staff s ON s.id = l.created_by
      WHERE l.course_id = ANY($1::uuid[]) AND l.kind IN ('live', 'inclass') AND l.status = 'ended'
        AND l.started_at IS NOT NULL AND l.ended_at IS NOT NULL AND l.ended_at > l.started_at
        AND l.started_at >= $2 AND l.started_at < $3
        AND COALESCE(l.approval, '') NOT IN ('pending', 'rejected')
      ORDER BY l.started_at DESC`,
    [courseIds, new Date(fromMs).toISOString(), new Date(toMs).toISOString(), CAP_MINUTES]
  );
  return r.rows;
}

// Lecturers on each course: coordinator first, then co-lecturers.
export async function lecturersOf(courseIds) {
  if (!courseIds.length) return new Map();
  const r = await pool.query(
    `SELECT ci.course_id, s.full_name FROM course_invigilators ci JOIN staff s ON s.id = ci.staff_id
      WHERE ci.course_id = ANY($1::uuid[]) AND COALESCE(ci.role, 'co_lecturer') = 'co_lecturer' ORDER BY s.full_name`,
    [courseIds]
  );
  const m = new Map();
  for (const x of r.rows) m.set(x.course_id, [...(m.get(x.course_id) || []), x.full_name]);
  return m;
}

// One row per course for the summary.
export function summarise(courses, lectures, cal, lecturers, now = Date.now()) {
  const wk = cal ? weeksOf(cal, now) : null;
  const byCourse = new Map();
  for (const l of lectures) byCourse.set(l.course_id, [...(byCourse.get(l.course_id) || []), l]);
  return courses.map((c) => {
    const ls = byCourse.get(c.id) || [];
    const online = ls.filter((l) => l.kind === "live").reduce((a, l) => a + l.minutes, 0);
    const inclass = ls.filter((l) => l.kind === "inclass").reduce((a, l) => a + l.minutes, 0);
    const hpw = hoursPerWeek(c);
    const expected = wk ? hpw * wk.doneTeaching : null;
    const pct = expected ? Math.round(((online + inclass) / 60 / expected) * 100) : null;
    const last = ls[0];
    return {
      id: c.id,
      code: c.code,
      title: c.title,
      creditUnits: c.credit_units,
      hoursPerWeek: hpw,
      hoursRaised: c.hours_per_week != null,
      coordinator: c.coordinator_name,
      lecturers: lecturers.get(c.id) || [],
      deliveredMinutes: online + inclass,
      onlineMinutes: online,
      inclassMinutes: inclass,
      lectures: ls.length,
      expectedHours: expected,
      expectedTotalHours: wk ? hpw * wk.teaching : null,
      percent: pct,
      status: statusOf(pct),
      lastLecture: last ? { at: last.started_at, held: last.kind === "inclass" ? "in class" : "online" } : null,
    };
  });
}

// Who may see a department's delivery: its HOD, the faculty's dean, or the institution admin.
export async function canSeeDepartment(staff, departmentId) {
  const r = await pool.query(
    `SELECT d.id, d.name, d.short_code, d.head_staff_id = $2 AS as_hod, f.dean_staff_id = $2 AS as_dean
       FROM departments d LEFT JOIN faculties f ON f.id = d.faculty_id
      WHERE d.id = $1 AND d.institution_id = $3`,
    [departmentId, staff.staffId, staff.institutionId]
  );
  const d = r.rows[0];
  if (!d) return null;
  if (d.as_hod || d.as_dean || staff.isInstitutionCoordinator) return d;
  return null;
}
// May change hours, approve late entries, unlock attendance: the HOD (or the institution admin).
export async function canManageDepartment(staff, departmentId) {
  const d = await canSeeDepartment(staff, departmentId);
  return d && (d.as_hod || staff.isInstitutionCoordinator) ? d : null;
}

export function metresBetween(a, b) {
  const R = 6371000;
  const toR = (x) => (x * Math.PI) / 180;
  const dLat = toR(b.lat - a.lat);
  const dLng = toR(b.lng - a.lng);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(h));
}

export async function locationCheckOn(departmentId) {
  await ensureDeliverySchema();
  if (!departmentId) return false;
  // On by default (decided 17 Nov 2026: in-class check-ins should prove the student is in the room); the HOD can turn it off.
  const r = await pool.query("SELECT location_check FROM department_delivery_settings WHERE department_id = $1", [departmentId]);
  return r.rows[0] ? !!r.rows[0].location_check : true;
}
