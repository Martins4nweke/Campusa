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

import "dotenv/config";
import nodemailer from "nodemailer";

function smtpConfig() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT) || 587;
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const from = process.env.SMTP_FROM || process.env.DEMO_REQUEST_EMAIL || "u19394595@tuks.co.za";
  return { host, port, user, pass, from };
}

let transporter = null;
let transporterKey = "";
function getTransporter() {
  const { host, port, user, pass } = smtpConfig();
  if (!host || !user || !pass) return null;

  // Read the environment lazily. This is important because the server's
  // dotenv setup happens during application startup, while ES modules are
  // evaluated before the body of index.js runs. Reading SMTP_* at module
  // import time could therefore make a correctly configured deployment
  // look like SMTP was disabled.
  const key = `${host}|${port}|${user}`;
  if (!transporter || transporterKey !== key) {
    transporter = nodemailer.createTransport({
      host,
      port,
      secure: port === 465, // STARTTLS on 587/25, implicit TLS on 465
      auth: { user, pass },
    });
    transporterKey = key;
  }
  return transporter;
}

export function isMailerConfigured() {
  const { host, user, pass } = smtpConfig();
  return !!(host && user && pass);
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
  const { from } = smtpConfig();
  try {
    await t.sendMail({ from, to, subject, text, html, attachments, replyTo });
    return true;
  } catch (err) {
    console.warn(`[mailer] send failed for ${to}: ${err.message}`);
    return false;
  }
}
