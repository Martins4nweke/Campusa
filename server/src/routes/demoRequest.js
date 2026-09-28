// Public (no auth) endpoint behind the homepage's "Request a demo" form
// (see DECISIONS.md "Homepage: marketing, pricing, demo requests"). No
// database table for this on purpose — a demo request isn't part of the
// academic domain this app otherwise models, so it's simplest as a
// straight-through email to the contact address, same "soft fail if
// SMTP isn't configured" shape as every other mailer.js caller
// (registrationReminders.js, studentAuth.js's forgot-password).
import { Router } from "express";
import { ah } from "../lib/asyncRoute.js";
import { sendMail } from "../lib/mailer.js";

export const demoRequestRouter = Router();

// Overridable via env in case the contact address ever changes without
// a code deploy; defaults to the address actually printed on the
// homepage's Contact section.
const CONTACT_EMAIL = process.env.DEMO_REQUEST_EMAIL || "u19394595@tuks.co.za";

demoRequestRouter.post("/demo-request", ah(async (req, res) => {
  const { name, email, institutionName, role, message, website } = req.body || {};

  // Honeypot: a real visitor never sees or fills this field (hidden via
  // CSS on the client), a scraping bot filling every input on the form
  // does. Pretend success rather than telling the bot its submission
  // was rejected — no reason to help it iterate.
  if (website) {
    res.json({ ok: true });
    return;
  }

  if (!name || !email || !institutionName) {
    const err = new Error("Name, email, and institution name are required.");
    err.status = 400;
    throw err;
  }

  const lines = [
    `Name: ${name}`,
    `Email: ${email}`,
    `Institution: ${institutionName}`,
    role ? `Role: ${role}` : null,
    message ? `Message:\n${message}` : null,
  ].filter(Boolean);

  const sent = await sendMail({
    to: CONTACT_EMAIL,
    subject: `Varsitor demo request — ${institutionName}`,
    text: lines.join("\n\n"),
    html: lines.map((l) => `<p>${l.replace(/\n/g, "<br>")}</p>`).join(""),
    // Lets whoever reads this at CONTACT_EMAIL just hit "Reply" and land
    // in the actual visitor's inbox, not ours.
    replyTo: email,
  });

  if (!sent) {
    const err = new Error("Couldn't send your request right now — please email us directly instead.");
    err.status = 503;
    throw err;
  }

  res.json({ ok: true });
}));
