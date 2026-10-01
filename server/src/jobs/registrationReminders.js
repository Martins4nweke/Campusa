// Registration-deadline reminder emails (see DECISIONS.md "Registration
// deadline reminder emails" and "Course registration: roster =
// eligibility, registration = access" for the feature this sits on top
// of). For every course with a registration_deadline set, every
// eligible-but-not-yet-registered student on its roster gets exactly
// one email at each of three milestones as the deadline approaches — 14
// days out, 5 days out, and 24 hours out — sent to the email address
// the coordinator uploaded in the roster (not any student-portal login
// email, which may not even exist yet — a student who hasn't made a
// portal account is exactly who most needs the nudge).
//
// Run standalone on a schedule: `npm run remind-registration`. Or, since
// jobs/runDaily.js (see DECISIONS.md "One daily cron runner"), as one
// task inside that — `run()` below does the actual work and never
// touches the pool's lifecycle, same convention as purgeRetention.js's
// run(). Idempotent either way — the UNIQUE (course_roster_id,
// milestone) constraint on registration_reminders_sent means running it
// as often as you like never double-sends a milestone.
//
// A course whose deadline passed since the last run still gets caught
// by the WHERE clause below until the deadline is in the past, at which
// point it simply stops matching — no reminder is ever sent once
// there's no more time left to register.

import { pool } from "../db/pool.js";
import { sendMail, isMailerConfigured } from "../lib/mailer.js";

const MILESTONES = [
  { key: "14d", ms: 14 * 24 * 60 * 60 * 1000, label: "14 days" },
  { key: "5d", ms: 5 * 24 * 60 * 60 * 1000, label: "5 days" },
  { key: "24h", ms: 24 * 60 * 60 * 1000, label: "24 hours" },
];

function clientUrl() {
  return process.env.CLIENT_URL || process.env.CORS_ORIGIN || null;
}

function emailBody({ fullName, courseCode, courseTitle, deadline, label }) {
  const configuredClientUrl = clientUrl();
  const deadlineStr = new Date(deadline).toLocaleString();
  const portalLine = configuredClientUrl
    ? `Log in to the student portal to register: ${configuredClientUrl}/student`
    : "Log in to the student portal to register.";
  const text =
    `Hi ${fullName},\n\n` +
    `You're eligible for ${courseCode} — ${courseTitle}, but you haven't registered yet. ` +
    `Registration closes in about ${label} (${deadlineStr}). ` +
    `Once it closes, you won't be able to attend lectures or write CA/exams for this course until you register.\n\n` +
    `${portalLine}\n\n` +
    `If you've already registered, you can ignore this message.`;
  const html =
    `<p>Hi ${fullName},</p>` +
    `<p>You're eligible for <strong>${courseCode} — ${courseTitle}</strong>, but you haven't registered yet. ` +
    `Registration closes in about <strong>${label}</strong> (${deadlineStr}). ` +
    `Once it closes, you won't be able to attend lectures or write CA/exams for this course until you register.</p>` +
    (configuredClientUrl
      ? `<p><a href="${configuredClientUrl}/student">Log in to the student portal to register</a>.</p>`
      : `<p>Log in to the student portal to register.</p>`) +
    `<p>If you've already registered, you can ignore this message.</p>`;
  return { text, html };
}

export async function run({ dryRun = false } = {}) {
  if (!isMailerConfigured() && !dryRun) {
    console.warn("[remind-registration] SMTP isn't configured (SMTP_HOST/SMTP_USER/SMTP_PASS) — nothing will actually send. Running anyway so reminders still get logged as attempted; set SMTP_* to make them real.");
  }

  // Every eligible, unregistered, still-open-to-register roster row —
  // archived_at IS NULL on both sides (see the same checks throughout
  // studentPortal.js) and a deadline that hasn't already passed.
  const rows = await pool.query(
    `SELECT r.id AS roster_id, r.full_name, r.email, r.registered_at,
            c.code AS course_code, c.title AS course_title, c.registration_deadline
     FROM course_roster r
     JOIN courses c ON c.id = r.course_id
     WHERE r.registered_at IS NULL
       AND r.archived_at IS NULL
       AND c.archived_at IS NULL
       AND c.registration_deadline IS NOT NULL
       AND c.registration_deadline > now()
       AND r.email IS NOT NULL AND r.email != ''`
  );

  let sent = 0;

  for (const row of rows.rows) {
    const msRemaining = new Date(row.registration_deadline).getTime() - Date.now();

    for (const milestone of MILESTONES) {
      if (msRemaining > milestone.ms) continue; // not there yet

      const already = await pool.query(
        "SELECT 1 FROM registration_reminders_sent WHERE course_roster_id = $1 AND milestone = $2",
        [row.roster_id, milestone.key]
      );
      if (already.rowCount > 0) continue; // already sent this one — idempotent re-run

      const { text, html } = emailBody({
        fullName: row.full_name,
        courseCode: row.course_code,
        courseTitle: row.course_title,
        deadline: row.registration_deadline,
        label: milestone.label,
      });
      const subject = `Registration closes in ${milestone.label}: ${row.course_code}`;

      if (dryRun) {
        console.log(`[dry run] would email ${row.email} (${row.full_name}) — ${subject}`);
      } else {
        const ok = await sendMail({ to: row.email, subject, text, html });
        if (ok) {
          await pool.query(
            "INSERT INTO registration_reminders_sent (course_roster_id, milestone) VALUES ($1,$2) ON CONFLICT DO NOTHING",
            [row.roster_id, milestone.key]
          );
          sent++;
        }
      }
    }
  }

  return `${dryRun ? "[dry run] " : ""}${sent} sent, ${rows.rowCount} unregistered roster row(s) checked`;
}

// Only run as a standalone CLI script (`npm run remind-registration`)
// when invoked directly — not when imported by jobs/runDaily.js, which
// calls run() itself and owns the pool's lifecycle.
if (import.meta.url === `file://${process.argv[1]}`) {
  const dryRun = process.argv.includes("--dry-run");
  run({ dryRun })
    .then((summary) => {
      console.log(`Registration reminders: ${summary}.`);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
