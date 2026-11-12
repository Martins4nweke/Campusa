// Pilot invitations: an optional notice in the student portal, an optional email, and one automatic reminder for students who
// have not agreed. Taking part stays voluntary: the wording says so, and nothing here starts the camera or the pilot.
import { pool } from "../db/pool.js";
import { sendMail, isMailerConfigured } from "./mailer.js";
import { ensurePilotSchema } from "./medvrPilot.js";

export const REMINDER_AFTER_DAYS = 3;
export const NOTICE_TITLE = "You are invited to the Ossevia pilot";
export const NOTICE_BODY = "You've been invited to the Ossevia pilot. Open Ossevia and read the consent screen. Taking part is your choice.";
export const REMINDER_BODY = "A reminder: you've been invited to the Ossevia pilot. Open Ossevia and read the consent screen if you would like to take part. It is your choice, and you can ignore this if you would rather not.";
export const EMAIL_SUBJECT = "Invitation to try Ossevia (optional)";
export const REMINDER_SUBJECT = "Reminder: your invitation to try Ossevia (optional)";

let ready = null;
export function ensureInviteSchema() {
  if (!ready) {
    ready = (async () => {
      await ensurePilotSchema();
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS invite_portal BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS invite_email BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS invited_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE medvr_pilot_students ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ");
      await pool.query(`CREATE TABLE IF NOT EXISTS medvr_pilot_notices (
        institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
        student_id     UUID NOT NULL REFERENCES students(id) ON DELETE CASCADE,
        title          TEXT NOT NULL,
        body           TEXT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (institution_id, student_id)
      )`);
    })().catch((err) => { ready = null; throw err; });
  }
  return ready;
}

function clientBase() {
  const configured = process.env.CLIENT_URL || process.env.CORS_ORIGIN || "";
  return (configured.split(",")[0] || "").trim().replace(/\/$/, "");
}
const esc = (s) => String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const validEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || "").trim());

function emailParts(name, reminder) {
  const base = clientBase();
  const link = base ? `${base}/student/lab` : "";
  const intro = reminder
    ? "This is a reminder of your invitation to try Ossevia, the 3D learning lab for rehabilitation sciences. It is optional."
    : "You have been invited to take part in a short pilot of Ossevia, the 3D learning lab for rehabilitation sciences. Taking part is your choice, and you can leave at any time.";
  const points = [
    "While you use Ossevia in the pilot, your device's camera checks that someone is at the screen and whether anyone else is in view.",
    "The check runs in your own browser. It does not identify you, and no video or photo is recorded or sent anywhere.",
    "If your camera is off or no face is seen, the lab pauses until you are back.",
    "You may later be invited to a short anonymous survey, which you can decline.",
    "You can leave the pilot at any time, and your pilot data is then deleted.",
  ];
  const how = "To take part, sign in to your student portal, open Ossevia and read the consent screen. You join only if you choose to agree. If you would rather not take part, you do not need to do anything.";
  const text = [`Hello ${name},`, intro, "What to know before you decide:\n- " + points.join("\n- "), how, link ? `Open Ossevia: ${link}` : ""].filter(Boolean).join("\n\n");
  const html = `<p>Hello ${esc(name)},</p><p>${esc(intro)}</p><p><strong>What to know before you decide:</strong></p><ul>${points.map((p) => `<li>${esc(p)}</li>`).join("")}</ul><p>${esc(how)}</p>` +
    (link ? `<p><a href="${esc(link)}">Open Ossevia</a></p>` : "");
  return { text, html };
}

async function sendInviteEmail(row, reminder) {
  const { text, html } = emailParts(row.full_name || "there", reminder);
  return sendMail({ to: row.email.trim(), subject: reminder ? REMINDER_SUBJECT : EMAIL_SUBJECT, text, html, institutionId: row.institution_id });
}

// Tell these students (who are in the pilot and have not agreed yet). Portal notices are written now; emails go out in the background.
export async function inviteStudents(institutionId, studentIds, { portal = false, email = false } = {}) {
  await ensureInviteSchema();
  const out = { portal: 0, emailQueued: 0, noEmail: [], mailerOff: false };
  if (!studentIds.length || (!portal && !email)) return out;
  const rows = (await pool.query(
    `SELECT ps.student_id, ps.institution_id, s.full_name, s.email, s.matric_number
       FROM medvr_pilot_students ps JOIN students s ON s.id = ps.student_id
      WHERE ps.institution_id = $1 AND ps.student_id = ANY($2::uuid[]) AND ps.status = 'invited' AND ps.consent_at IS NULL`,
    [institutionId, studentIds])).rows;
  const toMail = [];
  for (const r of rows) {
    if (portal) {
      await pool.query(
        `INSERT INTO medvr_pilot_notices (institution_id, student_id, title, body) VALUES ($1,$2,$3,$4)
         ON CONFLICT (institution_id, student_id) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, created_at = now()`,
        [institutionId, r.student_id, NOTICE_TITLE, NOTICE_BODY]);
      out.portal++;
    }
    if (email) { if (validEmail(r.email)) toMail.push(r); else out.noEmail.push(r.matric_number); }
    await pool.query(
      `UPDATE medvr_pilot_students SET invite_portal = invite_portal OR $3, invite_email = invite_email OR $4, invited_at = now(), reminded_at = NULL
        WHERE institution_id = $1 AND student_id = $2`,
      [institutionId, r.student_id, !!portal, !!email]);
  }
  if (email) {
    out.mailerOff = !isMailerConfigured();
    if (!out.mailerOff && toMail.length) {
      out.emailQueued = toMail.length;
      (async () => { for (const r of toMail) { try { await sendInviteEmail(r, false); } catch (err) { console.warn("[pilot invite] email failed:", err.message); } } })();
    }
  }
  return out;
}

// Once, a few days after the invitation: students who have not agreed, through the same ways they were first told.
let sweeping = false;
export async function sweepPilotReminders() {
  if (sweeping) return;
  sweeping = true;
  try {
    await ensureInviteSchema();
    const rows = (await pool.query(
      `SELECT ps.institution_id, ps.student_id, ps.invite_portal, ps.invite_email, s.full_name, s.email
         FROM medvr_pilot_students ps
         JOIN students s ON s.id = ps.student_id
         JOIN institutions i ON i.id = ps.institution_id
        WHERE i.medvr_pilot_on AND ps.status = 'invited' AND ps.consent_at IS NULL AND ps.reminded_at IS NULL
          AND (ps.invite_portal OR ps.invite_email) AND ps.invited_at IS NOT NULL
          AND ps.invited_at <= now() - make_interval(days => $1) LIMIT 200`, [REMINDER_AFTER_DAYS])).rows;
    for (const r of rows) {
      try {
        if (r.invite_portal) {
          await pool.query(
            `INSERT INTO medvr_pilot_notices (institution_id, student_id, title, body) VALUES ($1,$2,$3,$4)
             ON CONFLICT (institution_id, student_id) DO UPDATE SET title = EXCLUDED.title, body = EXCLUDED.body, created_at = now()`,
            [r.institution_id, r.student_id, "Reminder: Ossevia pilot invitation", REMINDER_BODY]);
        }
        if (r.invite_email && validEmail(r.email) && isMailerConfigured()) await sendInviteEmail(r, true);
        await pool.query("UPDATE medvr_pilot_students SET reminded_at = now() WHERE institution_id = $1 AND student_id = $2", [r.institution_id, r.student_id]);
      } catch (err) { console.warn("[pilot reminder] failed:", err.message); }
    }
  } catch (err) { console.warn("[pilot reminder] sweep failed:", err.message); }
  finally { sweeping = false; }
}