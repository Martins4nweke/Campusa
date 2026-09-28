// Thin SMTP wrapper (see DECISIONS.md "Registration deadline reminder
// emails") — the first place this app has ever needed to send outbound
// email at all, so this is deliberately minimal: one function, one
// transport, built from plain SMTP env vars rather than a specific
// provider's SDK, so any provider that speaks SMTP (which is all of
// them — Gmail, Outlook, SendGrid, Mailgun, Amazon SES, a college's own
// mail server) works without new code, just different env values.
//
// Same "soft fail if unconfigured" shape as routes/turn.js's Metered
// integration: if the SMTP_* env vars aren't set (the common case for
// local dev, or a deployment that hasn't set this up yet), sendMail
// logs a warning and returns false instead of throwing — a job that
// calls this should treat "email didn't send because it's not
// configured yet" as informational, not a crash.

import nodemailer from "nodemailer";

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
// Falls back to SMTP_USER (the login) — most providers are fine with
// that as the visible "From" address too, so this only needs setting
// separately when you want a different display name/address.
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;

let transporter = null;
function getTransporter() {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465, // STARTTLS on 587/25, implicit TLS on 465 — standard convention
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return transporter;
}

export function isMailerConfigured() {
  return !!(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

// Returns true on send, false if unconfigured OR the send itself
// failed (network hiccup, bad recipient, provider throttling) — callers
// that are sending many emails in a loop (the reminder job) shouldn't
// let one bad address blow up the whole run.
// `attachments` (added for Phase 5's offer-letter PDF — see
// DECISIONS.md "Phase 5") is passed straight through to nodemailer's own
// shape: an array of { filename, content } where content is a Buffer.
// Optional, so every existing caller (which never attaches anything)
// is unaffected.
// `replyTo` (added for the homepage's demo-request form — see
// DECISIONS.md "Homepage: marketing, pricing, demo requests") lets a
// notification email sent from our own SMTP_FROM address still let the
// recipient hit "Reply" and land in the actual visitor's inbox, not
// ours. Optional — every existing caller that omits it is unaffected.
export async function sendMail({ to, subject, text, html, attachments, replyTo }) {
  const t = getTransporter();
  if (!t) {
    console.warn(`[mailer] SMTP not configured — skipped email to ${to}: "${subject}"`);
    return false;
  }
  try {
    await t.sendMail({ from: SMTP_FROM, to, subject, text, html, attachments, replyTo });
    return true;
  } catch (err) {
    console.warn(`[mailer] send failed for ${to}: ${err.message}`);
    return false;
  }
}
