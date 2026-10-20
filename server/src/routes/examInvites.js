// Emails an exam's join link and schedule to the roster, with the exam time
// converted to EACH student's own time zone. The zone is learned from the
// student's browser when they use the portal (students.time_zone); a student
// we have never seen online gets the sending lecturer's zone, and every
// message also carries a calendar file, which phones/laptops always show in
// local time, so the equivalent is right even if our guess was wrong.
import { Router } from "express";
import { examRosterCourseIds, examRosterSql } from "../lib/subjectExam.js";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadMonitorableExam } from "../lib/courseAccess.js";
import { sendMail } from "../lib/mailer.js";

export const examInvitesRouter = Router();
examInvitesRouter.use("/staff/exams/:examId/email-roster", requireStaff);
examInvitesRouter.use("/student/time-zone", requireStudent);

let ready = null;
function ensureSchema() {
  if (!ready) {
    ready = pool.query(`ALTER TABLE students ADD COLUMN IF NOT EXISTS time_zone TEXT`).catch((err) => {
      ready = null;
      throw err;
    });
  }
  return ready;
}

function validZone(z) {
  if (typeof z !== "string" || !z || z.length > 64) return null;
  try {
    new Intl.DateTimeFormat("en", { timeZone: z });
    return z;
  } catch {
    return null;
  }
}

function fmt(date, zone) {
  const d = new Date(date);
  const main = new Intl.DateTimeFormat("en-GB", {
    timeZone: zone, weekday: "long", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false,
  }).format(d);
  const name = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "long" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value || zone;
  const off = new Intl.DateTimeFormat("en-GB", { timeZone: zone, timeZoneName: "shortOffset" }).formatToParts(d).find((p) => p.type === "timeZoneName")?.value || "";
  return `${main} (${name}, ${off.replace("GMT", "UTC")})`;
}

const icsDate = (d) => new Date(d).toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s) => String(s).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

function buildExamIcs(exam, link) {
  const start = new Date(exam.starts_at);
  const end = exam.ends_at ? new Date(exam.ends_at) : new Date(start.getTime() + exam.duration_minutes * 60_000);
  return [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Varsitor//Exam//EN", "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
    "BEGIN:VEVENT",
    `UID:exam-${exam.id}@varsitor`,
    `DTSTAMP:${icsDate(new Date())}`,
    `DTSTART:${icsDate(start)}`,
    `DTEND:${icsDate(end)}`,
    `SUMMARY:${icsText(`${exam.title} (${exam.code})`)}`,
    `LOCATION:${icsText("Online (Varsitor)")}`,
    `DESCRIPTION:${icsText(`Venue: Online. Join: ${link}`)}`,
    "BEGIN:VALARM", "ACTION:DISPLAY", "DESCRIPTION:Exam soon", "TRIGGER:-PT30M", "END:VALARM",
    "END:VEVENT", "END:VCALENDAR", "",
  ].join("\r\n");
}

// Student's browser tells us its zone (called from the portal).
examInvitesRouter.post("/student/time-zone", ah(async (req, res) => {
  await ensureSchema();
  const zone = validZone(req.body?.timeZone);
  if (!zone) return res.status(400).json({ error: "Unknown time zone." });
  await pool.query(`UPDATE students SET time_zone = $1 WHERE id = $2 AND time_zone IS DISTINCT FROM $1`, [zone, req.student.studentId]);
  res.json({ ok: true });
}));

examInvitesRouter.post("/staff/exams/:examId/email-roster", ah(async (req, res) => {
  await ensureSchema();
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found." });
  const fallbackZone = validZone(req.body?.timeZone) || "UTC";
  const base = (process.env.CLIENT_URL || process.env.CORS_ORIGIN || "").split(",")[0].trim().replace(/\/$/, "");
  const link = `${base}/j/${encodeURIComponent(exam.code)}`;

  const rows = await pool.query(
    `SELECT DISTINCT ON (lower(coalesce(nullif(r.email,''), st.email)))
            r.full_name, coalesce(nullif(r.email,''), st.email) AS email, st.time_zone
       FROM course_roster r
       LEFT JOIN students st ON st.institution_id = $2 AND st.matric_number = r.matric_number
      WHERE r.course_id = ANY($1::uuid[]) AND r.archived_at IS NULL
        AND coalesce(nullif(r.email,''), st.email) IS NOT NULL`,
    [await examRosterCourseIds(exam.course_id), exam.institution_id]
  );
  const total = (await pool.query(`SELECT count(DISTINCT matric_number)::int AS n FROM course_roster WHERE course_id = ANY($1::uuid[]) AND archived_at IS NULL`, [await examRosterCourseIds(exam.course_id)])).rows[0].n;
  if (!rows.rowCount) return res.status(400).json({ error: "No student emails on this roster to send to." });

  const hasTime = !!exam.starts_at;
  const ics = hasTime ? buildExamIcs(exam, link) : null;
  let sent = 0;
  let guessed = 0;
  for (const r of rows.rows) {
    const known = validZone(r.time_zone);
    const zone = known || fallbackZone;
    if (!known) guessed++;
    const lines = [`Hello ${r.full_name || "student"},`, "", `You are on the roster for ${exam.title} (${exam.code}).`, ""];
    if (hasTime) {
      lines.push(`Starts: ${fmt(exam.starts_at, zone)}`);
      if (exam.ends_at) lines.push(`Closes: ${fmt(exam.ends_at, zone)}`);
      lines.push(`Duration: ${exam.duration_minutes} minutes`, "", "These times are shown in your own time zone. The attached calendar file adds the exam to your calendar at the right local time.");
    } else {
      lines.push("Date and time: to be announced by your lecturer.", `Duration: ${exam.duration_minutes} minutes`);
    }
    lines.push("", "Venue: Online (on Varsitor, using the link below).");
    lines.push(
      "",
      "Before you start:",
      "- Apart from the device you are using for the exam, keep no phone or any other electronic device with you or within sight.",
      "- Your laptop or phone camera must be working.",
      "- A laptop is preferred. Use a phone only if you do not have access to a laptop."
    );
    lines.push("", `Join using this link (enter your matric number when you get there):`, link, "", `If the link doesn't work, open the Varsitor join page and enter code ${exam.code} with your matric number.`);
    const ok = await sendMail({
      to: r.email,
      subject: `${exam.title} (${exam.code})${hasTime ? " — " + new Intl.DateTimeFormat("en-GB", { timeZone: zone, day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hour12: false }).format(new Date(exam.starts_at)) : ""}`.slice(0, 150),
      text: lines.join("\n"),
      institutionId: exam.institution_id,
      attachments: ics ? [{ filename: "exam.ics", content: ics, contentType: "text/calendar; charset=utf-8; method=PUBLISH" }] : undefined,
    });
    if (ok) sent++;
  }
  res.json({ sent, attempted: rows.rowCount, rosterTotal: total, guessedZone: guessed, fallbackZone });
}));
