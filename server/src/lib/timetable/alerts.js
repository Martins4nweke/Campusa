// Timetable (2026-11-25, package 2): reminders and alerts, using what Varsitor already has.
//  Reminders: rows in the existing course_reminders (linked to each lecture), so the existing sweep sends them in the
//  app, by push and, when the timetable says so, by email, to the course's students and lecturers; they follow the
//  lecture if its time changes, and go if it is removed. The timetable keeps only the next 8 days' reminders in place
//  (topped up every 30 minutes), and tidies the ones that fired, so a course never reaches the cap on linked
//  reminders that lecturers' own reminders count against.
//  Alerts: push to the allocated lecturers (their lectures) and the students on the courses (timetable ready or
//  changed), through the existing push service.
import { pool } from "../../db/pool.js";
import { notifyMeetingPeople } from "../push.js";
import { ensureTimetable } from "./store.js";
import { cleanSettings } from "./schedule.js";

const lead = (m) => (m === 0 ? "starts now" : m >= 1440 ? `starts in ${m / 1440} day${m === 1440 ? "" : "s"}` : m >= 60 ? `starts in ${m / 60} hour${m === 60 ? "" : "s"}` : `starts in ${m} minutes`);

// Make the coming week's reminders for one timetable, or every published one.
export async function topUpReminders(timetableId = null) {
  await ensureTimetable();
  const tts = (await pool.query(`SELECT id, settings FROM tt_timetables WHERE status = 'published' ${timetableId ? "AND id = $1" : ""}`, timetableId ? [timetableId] : [])).rows;
  let made = 0;
  for (const t of tts) {
    const s = cleanSettings(t.settings);
    // reminders the timetable no longer wants (offset removed in Settings) and not yet sent: remove
    await pool.query(
      `DELETE FROM course_reminders r USING tt_reminders x WHERE x.reminder_id = r.id AND x.timetable_id = $1 AND r.emailed_at IS NULL AND NOT (r.offset_minutes = ANY($2::int[]))`,
      [t.id, s.reminders]
    );
    // reminders not yet sent follow their lecture's new time straight away (the reminder sweep would within a minute)
    await pool.query(
      `UPDATE course_reminders r SET remind_at = l.scheduled_at - (r.offset_minutes * interval '1 minute')
         FROM tt_reminders x, lectures l WHERE x.reminder_id = r.id AND x.timetable_id = $1 AND l.id = r.target_id AND r.emailed_at IS NULL
          AND l.scheduled_at IS NOT NULL AND r.remind_at <> l.scheduled_at - (r.offset_minutes * interval '1 minute')`,
      [t.id]
    );
    if (!s.reminders.length) continue;
    const lectures = (
      await pool.query(
        `SELECT l.id, l.course_id, l.title, l.scheduled_at FROM tt_lectures tl JOIN lectures l ON l.id = tl.lecture_id
          WHERE tl.timetable_id = $1 AND l.status = 'scheduled' AND l.scheduled_at > now() AND l.scheduled_at < now() + interval '8 days'`,
        [t.id]
      )
    ).rows;
    for (const l of lectures)
      for (const off of s.reminders) {
        const at = new Date(new Date(l.scheduled_at).getTime() - off * 60000);
        if (at.getTime() < Date.now() + 60000) continue;
        const r = await pool.query(
          `INSERT INTO course_reminders (course_id, message, remind_at, created_by, target_type, target_id, offset_minutes, send_email)
           VALUES ($1,$2,$3,NULL,'lecture',$4,$5,$6)
           ON CONFLICT (course_id, target_type, target_id, offset_minutes) WHERE target_id IS NOT NULL DO NOTHING RETURNING id`,
          [l.course_id, `Lecture: ${l.title} ${lead(off)}`.slice(0, 300), at.toISOString(), l.id, off, s.reminderEmail]
        );
        if (r.rows[0]) {
          await pool.query(`INSERT INTO tt_reminders (reminder_id, timetable_id) VALUES ($1,$2) ON CONFLICT DO NOTHING`, [r.rows[0].id, t.id]);
          made++;
        }
      }
  }
  // the timetable's reminders that fired more than a day ago: tidy them away
  await pool.query(`DELETE FROM course_reminders r USING tt_reminders x WHERE x.reminder_id = r.id AND r.emailed_at IS NOT NULL AND r.remind_at < now() - interval '1 day'`);
  return made;
}
// A timetable removed from the department: its reminders not yet sent go too.
export async function dropReminders(timetableId) {
  await ensureTimetable();
  await pool.query(`DELETE FROM course_reminders r USING tt_reminders x WHERE x.reminder_id = r.id AND x.timetable_id = $1 AND r.emailed_at IS NULL`, [timetableId]);
}

let timer = null;
export function startReminderTopUp() {
  if (timer) return;
  const run = () => topUpReminders().catch((e) => console.warn("[timetable] reminder top-up:", e.message));
  timer = setInterval(run, 30 * 60 * 1000);
  setTimeout(run, 90 * 1000);
}

// After "Add to the department": tell the lecturers what they teach, and the students that their timetable is ready
// (first time) or changed (only the courses that changed).
// changes: Map courseId -> { lecturers: Set(staffId) } for courses whose lectures were created or changed
export async function alertTimetable({ title, first, changes }) {
  if (!changes.size) return { lecturers: 0, students: 0 };
  const ids = [...changes.keys()];
  const courses = new Map((await pool.query(`SELECT id, code FROM courses WHERE id = ANY($1)`, [ids])).rows.map((c) => [c.id, c.code]));
  // lecturers: their own courses in one alert
  const per = new Map();
  for (const [cid, v] of changes) for (const s of v.lecturers) per.set(s, [...(per.get(s) || []), courses.get(cid)].filter(Boolean));
  const staff = [...per.keys()].map((id) => ({ kind: "staff", id }));
  if (staff.length)
    await notifyMeetingPeople(
      staff,
      (p) => ({ title: first ? "You have lectures on the timetable" : "Your lectures were updated", body: `${title}: ${[...new Set(per.get(p.id))].join(", ")}. Open Timetable to see the dates and topics.`, url: "/staff/timetable", tag: `timetable-${p.id}` }),
      { urgent: false }
    );
  // students on those courses (once each, naming their changed courses)
  const st = (
    await pool.query(
      `SELECT st.id, array_agg(DISTINCT c.code) AS codes FROM course_roster r JOIN courses c ON c.id = r.course_id
         JOIN students st ON st.institution_id = c.institution_id AND st.matric_number = r.matric_number
        WHERE r.course_id = ANY($1) AND r.archived_at IS NULL GROUP BY st.id`,
      [ids]
    )
  ).rows;
  if (st.length) {
    const codes = new Map(st.map((x) => [x.id, x.codes]));
    await notifyMeetingPeople(
      st.map((x) => ({ kind: "student", id: x.id })),
      (p) => ({ title: first ? "Your timetable is ready" : "Your timetable changed", body: `${(codes.get(p.id) || []).join(", ")}: lecture times and lecturers are in My timetable.`, url: "/student/timetable", tag: "timetable" }),
      { urgent: false }
    );
  }
  return { lecturers: staff.length, students: st.length };
}
