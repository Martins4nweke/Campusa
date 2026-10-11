// Course reminders.
//
// Rules (agreed with Uchay):
//   * Only a lecturer (course coordinator or co-lecturer) sets them.
//   * Up to 3 per course, each at a different date and time.
//   * They go to the course's registered students AND its lecturers:
//     shown in the app, emailed when due, with a calendar (.ics) file.
import { pool } from "../db/pool.js";
import { sendMail } from "./mailer.js";
import { notifyReminder } from "./push.js";
import { ensureAssignmentSchema } from "./assignments.js";

export const MAX_REMINDERS = 3;
const STALE_MS = 24 * 3600 * 1000; // a reminder missed by more than a day is not emailed late

export const MAX_LINKED = 30;
export const OFFSETS = [0, 15, 60, 180, 1440, 2880]; // minutes before the lecture/exam starts

let ready = null;
export function ensureReminderSchema() {
  if (!ready) {
    // Assignment reminders read the assignments table, so it must exist first.
    ready = ensureAssignmentSchema()
      .then(() => pool.query(`
        CREATE TABLE IF NOT EXISTS course_reminders (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          message TEXT NOT NULL,
          remind_at TIMESTAMPTZ NOT NULL,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          emailed_at TIMESTAMPTZ -- set when the reminder has fired (email/push sent)
        );
        ALTER TABLE course_reminders ADD COLUMN IF NOT EXISTS target_type TEXT NOT NULL DEFAULT 'custom';
        ALTER TABLE course_reminders ADD COLUMN IF NOT EXISTS target_id UUID;
        ALTER TABLE course_reminders ADD COLUMN IF NOT EXISTS offset_minutes INTEGER NOT NULL DEFAULT 0;
        ALTER TABLE course_reminders ADD COLUMN IF NOT EXISTS send_email BOOLEAN NOT NULL DEFAULT true;
        ALTER TABLE course_reminders DROP CONSTRAINT IF EXISTS course_reminders_course_id_remind_at_key;
        CREATE UNIQUE INDEX IF NOT EXISTS course_reminders_target_uq
          ON course_reminders (course_id, target_type, target_id, offset_minutes) WHERE target_id IS NOT NULL;
        CREATE INDEX IF NOT EXISTS course_reminders_due_idx ON course_reminders (remind_at) WHERE emailed_at IS NULL;
        ALTER TABLE lectures ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ;
        CREATE TABLE IF NOT EXISTS reminder_prefs (
          user_kind TEXT NOT NULL, -- 'student' | 'staff'
          user_id UUID NOT NULL,
          course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          push BOOLEAN NOT NULL DEFAULT true,
          email BOOLEAN NOT NULL DEFAULT true,
          updated_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          PRIMARY KEY (user_kind, user_id, course_id)
        );
      `))
      .catch((err) => {
        ready = null;
        throw err;
      });
  }
  return ready;
}

// Linked reminders follow their lecture/exam: if it is rescheduled before the
// reminder fires, the reminder moves with it. If it is deleted, the reminder goes.
async function refreshLinked(courseId = null) {
  const scope = courseId ? "AND r.course_id = $1" : "";
  const params = courseId ? [courseId] : [];
  await pool.query(
    `UPDATE course_reminders r SET remind_at = e.starts_at - (r.offset_minutes * interval '1 minute')
       FROM exams e WHERE r.target_type = 'exam' AND r.target_id = e.id AND r.emailed_at IS NULL ${scope}
        AND r.remind_at <> e.starts_at - (r.offset_minutes * interval '1 minute')`,
    params
  );
  await pool.query(
    `UPDATE course_reminders r SET remind_at = l.scheduled_at - (r.offset_minutes * interval '1 minute')
       FROM lectures l WHERE r.target_type = 'lecture' AND r.target_id = l.id AND l.scheduled_at IS NOT NULL AND r.emailed_at IS NULL ${scope}
        AND r.remind_at <> l.scheduled_at - (r.offset_minutes * interval '1 minute')`,
    params
  );
  // An assignment's reminder follows its due date. If the due date is removed, the reminder is dropped below.
  await pool.query(
    `UPDATE course_reminders r SET remind_at = a.due_at - (r.offset_minutes * interval '1 minute')
       FROM assignments a WHERE r.target_type = 'assignment' AND r.target_id = a.id AND a.due_at IS NOT NULL AND r.emailed_at IS NULL ${scope}
        AND r.remind_at <> a.due_at - (r.offset_minutes * interval '1 minute')`,
    params
  );
  await pool.query(
    `DELETE FROM course_reminders r WHERE r.emailed_at IS NULL ${scope}
       AND ((r.target_type = 'exam' AND NOT EXISTS (SELECT 1 FROM exams e WHERE e.id = r.target_id))
         OR (r.target_type = 'lecture' AND NOT EXISTS (SELECT 1 FROM lectures l WHERE l.id = r.target_id))
         OR (r.target_type = 'assignment' AND NOT EXISTS (SELECT 1 FROM assignments a WHERE a.id = r.target_id AND a.due_at IS NOT NULL)))`,
    params
  );
}

export async function listReminders(courseId) {
  await ensureReminderSchema();
  await refreshLinked(courseId);
  const r = await pool.query(
    `SELECT r.id, r.message, r.remind_at, r.created_at, (r.emailed_at IS NOT NULL) AS sent,
            r.target_type, r.target_id, r.offset_minutes, r.send_email,
            CASE r.target_type
              WHEN 'exam' THEN (SELECT e.title FROM exams e WHERE e.id = r.target_id)
              WHEN 'lecture' THEN (SELECT l.title FROM lectures l WHERE l.id = r.target_id)
              WHEN 'assignment' THEN (SELECT a.title FROM assignments a WHERE a.id = r.target_id)
            END AS target_title
       FROM course_reminders r WHERE r.course_id = $1 ORDER BY r.remind_at`,
    [courseId]
  );
  return r.rows;
}

// What a reminder can be linked to: the course's exams/quizzes and its lectures
// that have a scheduled start.
export async function listTargets(courseId) {
  await ensureReminderSchema();
  const exams = await pool.query(
    `SELECT id, title, kind, starts_at FROM exams WHERE course_id = $1 AND starts_at > now() - interval '1 day' ORDER BY starts_at`,
    [courseId]
  );
  const lectures = await pool.query(
    `SELECT id, title, kind, scheduled_at FROM lectures WHERE course_id = $1 AND kind = 'live' AND status = 'scheduled' ORDER BY scheduled_at NULLS LAST, created_at DESC LIMIT 60`,
    [courseId]
  );
  const assignments = await pool.query(
    `SELECT id, title, due_at FROM assignments WHERE course_id = $1 AND due_at IS NOT NULL AND due_at > now() - interval '1 day' ORDER BY due_at`,
    [courseId]
  );
  return { exams: exams.rows, lectures: lectures.rows, assignments: assignments.rows };
}

// Returns { reminder } or { error }.
// body: { message, remindAt } for a custom one; { targetType: 'exam'|'lecture', targetId, offsetMinutes, message? } for a linked one.
export async function createReminder(courseId, staffId, body) {
  await ensureReminderSchema();
  const sendEmail = body.sendEmail === true; // email is opt-in per reminder
  const targetType = ["exam", "lecture", "assignment"].includes(body.targetType) ? body.targetType : "custom";
  let text = String(body.message || "").trim();
  let when;
  let targetId = null;
  let offset = 0;

  if (targetType === "custom") {
    if (!text) return { error: "Write what the reminder is for." };
    when = new Date(body.remindAt);
    if (Number.isNaN(when.getTime())) return { error: "Choose a valid date and time." };
    const count = await pool.query(`SELECT count(*)::int AS n FROM course_reminders WHERE course_id = $1 AND target_type = 'custom'`, [courseId]);
    if (count.rows[0].n >= MAX_REMINDERS) return { error: `A course can have at most ${MAX_REMINDERS} custom reminders. Delete one first, or link the reminder to a lecture or exam.` };
    const same = await pool.query(`SELECT 1 FROM course_reminders WHERE course_id = $1 AND target_type = 'custom' AND remind_at = $2`, [courseId, when.toISOString()]);
    if (same.rowCount) return { error: "This course already has a custom reminder at that exact date and time." };
  } else {
    offset = Number(body.offsetMinutes ?? 0);
    if (!OFFSETS.includes(offset)) return { error: "Choose when to remind: at the start, or 15 minutes, 1 hour, 3 hours, 1 day or 2 days before." };
    targetId = body.targetId;
    let start = null;
    let title = "";
    if (targetType === "exam") {
      const r = await pool.query(`SELECT title, kind, starts_at FROM exams WHERE id = $1 AND course_id = $2`, [targetId, courseId]);
      if (!r.rowCount) return { error: "Exam not found on this course." };
      start = r.rows[0].starts_at;
      title = `${r.rows[0].kind === "ca" ? "Quiz" : "Exam"}: ${r.rows[0].title}`;
    } else if (targetType === "assignment") {
      const r = await pool.query(`SELECT title, due_at FROM assignments WHERE id = $1 AND course_id = $2`, [targetId, courseId]);
      if (!r.rowCount) return { error: "Assignment not found on this course." };
      start = r.rows[0].due_at;
      if (!start) return { error: "Give that assignment a due date first, then set the reminder." };
      title = `Assignment: ${r.rows[0].title}`;
    } else {
      const r = await pool.query(`SELECT title, scheduled_at FROM lectures WHERE id = $1 AND course_id = $2`, [targetId, courseId]);
      if (!r.rowCount) return { error: "Lecture not found on this course." };
      start = r.rows[0].scheduled_at;
      if (!start) return { error: "Set a scheduled start for that lecture first." };
      title = `Lecture: ${r.rows[0].title}`;
    }
    when = new Date(new Date(start).getTime() - offset * 60_000);
    if (!text) {
      const verb = targetType === "assignment" ? "is due" : "starts";
      const lead = offset === 0 ? (targetType === "assignment" ? "is due now" : "starts now") : offset >= 1440 ? `${verb} in ${offset / 1440} day${offset === 1440 ? "" : "s"}` : offset >= 60 ? `${verb} in ${offset / 60} hour${offset === 60 ? "" : "s"}` : `${verb} in ${offset} minutes`;
      text = `${title} ${lead}`;
    }
    const count = await pool.query(`SELECT count(*)::int AS n FROM course_reminders WHERE course_id = $1 AND target_type <> 'custom'`, [courseId]);
    if (count.rows[0].n >= MAX_LINKED) return { error: "Too many linked reminders on this course. Delete some that are done." };
  }
  if (text.length > 300) return { error: "Keep the reminder under 300 characters." };
  if (when.getTime() < Date.now() - 60_000) {
    if (targetType === "custom") return { error: "That moment has already passed. Pick a time later than now." };
    const mins = Math.round((Date.now() - when.getTime()) / 60_000);
    return { error: `That reminder would have fired ${mins} minute${mins === 1 ? "" : "s"} ago (the ${targetType} starts soon, and you chose to remind ${offset ? offset + " minutes before" : "at the start"}). Choose a shorter lead time, or use a custom reminder at an exact time.` };
  }

  try {
    const r = await pool.query(
      `INSERT INTO course_reminders (course_id, message, remind_at, created_by, target_type, target_id, offset_minutes, send_email)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8)
       RETURNING id, message, remind_at, created_at, false AS sent, target_type, target_id, offset_minutes, send_email`,
      [courseId, text, when.toISOString(), staffId, targetType, targetId, offset, sendEmail]
    );
    return { reminder: r.rows[0] };
  } catch (err) {
    if (err.code === "23505") return { error: "You already set that reminder for this lecture or exam." };
    throw err;
  }
}

// Each person's own choice, per course, of whether reminders reach them by push
// and by email. Both default to on. The in-app alert is never switchable.
export async function getPrefs(kind, userId, courseId) {
  await ensureReminderSchema();
  const r = await pool.query(`SELECT push, email FROM reminder_prefs WHERE user_kind = $1 AND user_id = $2 AND course_id = $3`, [kind, userId, courseId]);
  return r.rows[0] || { push: true, email: true };
}

export async function setPrefs(kind, userId, courseId, { push, email }) {
  await ensureReminderSchema();
  const cur = await getPrefs(kind, userId, courseId);
  const next = { push: typeof push === "boolean" ? push : cur.push, email: typeof email === "boolean" ? email : cur.email };
  await pool.query(
    `INSERT INTO reminder_prefs (user_kind, user_id, course_id, push, email) VALUES ($1,$2,$3,$4,$5)
     ON CONFLICT (user_kind, user_id, course_id) DO UPDATE SET push = EXCLUDED.push, email = EXCLUDED.email, updated_at = now()`,
    [kind, userId, courseId, next.push, next.email]
  );
  return next;
}

export async function deleteReminder(courseId, reminderId) {
  await ensureReminderSchema();
  const r = await pool.query(`DELETE FROM course_reminders WHERE id = $1 AND course_id = $2`, [reminderId, courseId]);
  return r.rowCount > 0;
}

// Due in the last 24 hours (exact, independent of the email sweep), for the
// in-app alerts and the staff bell.
export async function dueRemindersForStudent(student) {
  await ensureReminderSchema();
  await refreshLinked();
  const r = await pool.query(
    `SELECT r.id, r.message, r.remind_at, c.id AS course_id, c.code, c.title
       FROM course_reminders r JOIN courses c ON c.id = r.course_id
       JOIN course_roster ro ON ro.course_id = c.id AND ro.matric_number = $1 AND ro.archived_at IS NULL AND ro.registered_at IS NOT NULL
      WHERE c.institution_id = $2 AND r.remind_at <= now() AND r.remind_at > now() - interval '24 hours'
      ORDER BY r.remind_at DESC LIMIT 20`,
    [student.matricNumber, student.institutionId]
  );
  return r.rows;
}

export async function dueRemindersForStaff(staff) {
  await ensureReminderSchema();
  const r = await pool.query(
    `SELECT r.id, r.message, r.remind_at, c.id AS course_id, c.code, c.title
       FROM course_reminders r JOIN courses c ON c.id = r.course_id
      WHERE c.institution_id = $2 AND r.remind_at <= now() AND r.remind_at > now() - interval '24 hours'
        AND (c.coordinator_id = $1 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $1 AND ci.role = 'co_lecturer'))
      ORDER BY r.remind_at DESC LIMIT 20`,
    [staff.staffId, staff.institutionId]
  );
  return r.rows;
}

// ---- calendar file ------------------------------------------------------
const icsDate = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

export function buildIcs({ id, courseCode, courseTitle, message, remindAt }) {
  const start = new Date(remindAt);
  const end = new Date(start.getTime() + 30 * 60_000);
  return [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Varsitor//Reminders//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:${id}@varsitor`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(`${courseCode}: ${message}`)}`,
    `DESCRIPTION:${icsText(`${courseCode} ${courseTitle}\n${message}`)}`,
    "BEGIN:VALARM",
    "ACTION:DISPLAY",
    `DESCRIPTION:${icsText(message)}`,
    "TRIGGER:-PT15M",
    "END:VALARM",
    "END:VEVENT",
    "END:VCALENDAR",
    "",
  ].join("\r\n");
}

// ---- email sweep --------------------------------------------------------
let lastLinkedSync = 0;
export async function sweepDueReminders() {
  try {
    await ensureReminderSchema();
    // Linked reminders are re-synced at most once a minute; the due check below runs every few seconds.
    if (Date.now() - lastLinkedSync >= 60_000) {
      lastLinkedSync = Date.now();
      await refreshLinked();
    }
    const due = await pool.query(
      `SELECT r.*, c.code, c.title, c.institution_id, c.coordinator_id
         FROM course_reminders r JOIN courses c ON c.id = r.course_id
        WHERE r.emailed_at IS NULL AND r.remind_at <= now() ORDER BY r.remind_at LIMIT 20`
    );
    for (const r of due.rows) {
      // Claim it first so two server instances never send it twice.
      const claim = await pool.query(`UPDATE course_reminders SET emailed_at = now() WHERE id = $1 AND emailed_at IS NULL`, [r.id]);
      if (claim.rowCount === 0) continue;
      if (Date.now() - new Date(r.remind_at).getTime() > STALE_MS) continue;
      notifyReminder(r); // push to phones and laptops that allowed it (free, never throws)
      if (!r.send_email) continue;

      const students = await pool.query(
        `SELECT DISTINCT coalesce(nullif(ro.email,''), st.email) AS email
           FROM course_roster ro
           LEFT JOIN students st ON st.matric_number = ro.matric_number AND st.institution_id = $2
          WHERE ro.course_id = $1 AND ro.archived_at IS NULL AND ro.registered_at IS NOT NULL
            AND NOT EXISTS (SELECT 1 FROM reminder_prefs p WHERE p.user_kind = 'student' AND p.user_id = st.id AND p.course_id = $1 AND p.email = false)`,
        [r.course_id, r.institution_id]
      );
      const staff = await pool.query(
        `SELECT s.email FROM staff s
          WHERE (s.id = $2 OR s.id IN (SELECT staff_id FROM course_invigilators WHERE course_id = $1 AND role = 'co_lecturer'))
            AND NOT EXISTS (SELECT 1 FROM reminder_prefs p WHERE p.user_kind = 'staff' AND p.user_id = s.id AND p.course_id = $1 AND p.email = false)`,
        [r.course_id, r.coordinator_id]
      );
      const emails = [...new Set([...students.rows, ...staff.rows].map((x) => (x.email || "").trim().toLowerCase()).filter(Boolean))];
      const ics = buildIcs({ id: r.id, courseCode: r.code, courseTitle: r.title, message: r.message, remindAt: r.remind_at });
      let sent = 0;
      for (const to of emails) {
        const ok = await sendMail({
          to,
          subject: `Reminder: ${r.code} — ${r.message}`.slice(0, 150),
          text: `Reminder for ${r.code} ${r.title}:\n\n${r.message}\n\nThe attached calendar file adds this to Google Calendar, Outlook or Apple Calendar.`,
          attachments: [{ filename: "reminder.ics", content: ics, contentType: "text/calendar; charset=utf-8; method=PUBLISH" }],
        });
        if (ok) sent++;
      }
      console.log(`[reminders] ${r.code} "${r.message}": emailed ${sent} of ${emails.length}`);
    }
  } catch (err) {
    console.error("Reminder sweep failed:", err.message);
  }
}
