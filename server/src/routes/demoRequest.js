// Public (no-auth) endpoint behind the homepage's "Request a demo" form.
// This route must remain above every requireStaff router in server/src/index.js.
// A demo request is deliberately not an academic-domain record: it is a
// marketing enquiry sent by email to the Varsitor contact address, with a
// confirmation sent back to the person who requested the demo.
import { Router } from "express";
import { ah } from "../lib/asyncRoute.js";
import { sendMail } from "../lib/mailer.js";

export const demoRequestRouter = Router();

// "Request a quote" (2026-10-06): the homepage no longer shows prices. A quote is
// worked out from the number of staff, the number of students and the way the
// institution teaches, so the form collects exactly those three things.
export const STAFF_RANGES = ["1-25", "26-100", "101-300", "301-1000", "1000+"];
export const LEARNING_MODES = { hybrid: "Hybrid (campus and online)", online: "Fully online" };

function contactEmail() {
  return process.env.DEMO_REQUEST_EMAIL || "u19394595@tuks.co.za";
}

function escapeHtml(value) {
  return String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;",
    "<": "&lt;",
    ">": "&gt;",
    '"': "&quot;",
    "'": "&#39;",
  })[c]);
}

function validEmail(value) {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(value || "").trim());
}

demoRequestRouter.post("/demo-request", ah(async (req, res) => {
  const { name, email, institutionName, role, message, website, requestType, country, staffRange, studentCount, learningMode } = req.body || {};
  const isQuote = requestType === "quote";

  // Honeypot: pretend success for automated submissions without sending mail.
  if (website) {
    res.json({ ok: true });
    return;
  }

  const cleanName = String(name || "").trim();
  const cleanEmail = String(email || "").trim().toLowerCase();
  const cleanInstitution = String(institutionName || "").trim();
  const cleanRole = String(role || "").trim();
  const cleanMessage = String(message || "").trim();

  if (!cleanName || !cleanEmail || !cleanInstitution) {
    const err = new Error("Name, email, and institution name are required.");
    err.status = 400;
    throw err;
  }
  if (!validEmail(cleanEmail)) {
    const err = new Error("Please enter a valid email address.");
    err.status = 400;
    throw err;
  }

  const cleanCountry = String(country || "").trim().slice(0, 80);
  let students = null;
  if (isQuote) {
    if (!STAFF_RANGES.includes(String(staffRange))) {
      const err = new Error("Please choose how many staff your institution has.");
      err.status = 400;
      throw err;
    }
    students = Number.parseInt(String(studentCount).replace(/[,\s]/g, ""), 10);
    if (!Number.isFinite(students) || students < 1 || students > 2_000_000) {
      const err = new Error("Please enter the approximate number of students (a whole number).");
      err.status = 400;
      throw err;
    }
    if (!LEARNING_MODES[learningMode]) {
      const err = new Error("Please choose hybrid or fully online.");
      err.status = 400;
      throw err;
    }
  }

  const lines = [
    isQuote ? "QUOTE REQUEST" : null,
    `Name: ${cleanName}`,
    `Email: ${cleanEmail}`,
    `Institution: ${cleanInstitution}`,
    cleanCountry ? `Country: ${cleanCountry}` : null,
    cleanRole ? `Role: ${cleanRole}` : null,
    isQuote ? `Number of staff: ${staffRange}` : null,
    isQuote ? `Number of students: ${students.toLocaleString("en-US")}` : null,
    isQuote ? `Mode of learning: ${LEARNING_MODES[learningMode]}` : null,
    cleanMessage ? `Message:\n${cleanMessage}` : null,
  ].filter(Boolean);
  const what = isQuote ? "quote request" : "demo request";

  // 1. Notify the Varsitor contact address. Replying to this notification
  // goes directly to the prospective institution/person.
  const internalSent = await sendMail({
    to: contactEmail(),
    subject: `Varsitor ${what} — ${cleanInstitution}`,
    text: lines.join("\n\n"),
    html: lines.map((line) => `<p>${escapeHtml(line).replace(/\n/g, "<br>")}</p>`).join(""),
    replyTo: cleanEmail,
  });

  // 2. Confirm receipt to the person who submitted the form. This is the
  // email applicants/visitors should receive immediately after submitting.
  const confirmationText =
    `Hello ${cleanName},\n\n` +
    `Thank you for your Varsitor ${what} for ${cleanInstitution}. ` +
    `We have received it and will be in touch shortly.` +
    (isQuote ? ` We will prepare your quote from the details you gave us: ${staffRange} staff, about ${students.toLocaleString("en-US")} students, ${LEARNING_MODES[learningMode].toLowerCase()}.` : "") +
    `\n\n` +
    `Varsitor`;
  const confirmationHtml =
    `<p>Hello ${escapeHtml(cleanName)},</p>` +
    `<p>Thank you for your Varsitor ${what} for <strong>${escapeHtml(cleanInstitution)}</strong>.</p>` +
    `<p>We have received it and will be in touch shortly.` +
    (isQuote ? ` We will prepare your quote from the details you gave us: ${escapeHtml(staffRange)} staff, about ${students.toLocaleString("en-US")} students, ${escapeHtml(LEARNING_MODES[learningMode].toLowerCase())}.` : "") +
    `</p>` +
    `<p>Varsitor</p>`;

  const confirmationSent = await sendMail({
    to: cleanEmail,
    subject: `We received your Varsitor ${what}`,
    text: confirmationText,
    html: confirmationHtml,
  });

  // A successful form submission should not silently report success when the
  // mail system is down. If either required email failed, tell the browser so
  // the visitor can retry or use the published contact address.
  if (!internalSent || !confirmationSent) {
    const err = new Error("We couldn't send the demo request email right now. Please try again or email us directly.");
    err.status = 503;
    throw err;
  }

  res.json({ ok: true, emailed: true });
}));
