// Thin SMTP wrapper (see DECISIONS.md "Registration deadline reminder
// emails") — one function, one transport, built from plain SMTP env vars
// rather than a specific provider's SDK, so any provider that speaks SMTP
// (Gmail, Outlook, SendGrid, Mailgun, Brevo, Amazon SES, a college's own
// mail server) works without new code, just different env values.
//
// Same "soft fail if unconfigured" shape as routes/turn.js's Metered
// integration: if the SMTP_* env vars aren't set, sendMail logs a warning
// and returns false instead of throwing — a job that calls this should
// treat "email didn't send because it's not configured yet" as
// informational, not a crash.
//
// BRANDING: every email passes through brandHtml() below, which wraps the
// caller's html (or, when only `text` is given, the text) in one shared
// Varsitor layout — colour logo, a call-to-action button, a fallback link
// and a footer. Callers keep writing the same simple <p>…</p> html they
// always did; a paragraph that starts with a link becomes the button.
// Pass `plain: true` to skip the wrapper for a one-off raw email.

import nodemailer from "nodemailer";
import { VARSITOR_MARK_PNG } from "./emailAssets.js";
import { pool } from "../db/pool.js";
import { institutionAssets } from "./storage.js";

const SMTP_HOST = process.env.SMTP_HOST;
const SMTP_PORT = Number(process.env.SMTP_PORT) || 587;
const SMTP_USER = process.env.SMTP_USER;
const SMTP_PASS = process.env.SMTP_PASS;
// Falls back to SMTP_USER (the login) — only needs setting separately when
// the provider's login isn't itself a valid, verified sender address.
const SMTP_FROM = process.env.SMTP_FROM || SMTP_USER;

let transporter = null;
function getTransporter() {
  if (!SMTP_HOST || !SMTP_USER || !SMTP_PASS) return null;
  if (!transporter) {
    transporter = nodemailer.createTransport({
      host: SMTP_HOST,
      port: SMTP_PORT,
      secure: SMTP_PORT === 465, // STARTTLS on 587/25/2525, implicit TLS on 465
      auth: { user: SMTP_USER, pass: SMTP_PASS },
    });
  }
  return transporter;
}

export function isMailerConfigured() {
  return !!(SMTP_HOST && SMTP_USER && SMTP_PASS);
}

// ---------------------------------------------------------------------
// Branded layout
// ---------------------------------------------------------------------
const INK = "#101720";
const GOLD = "#b4842a";
const PAPER = "#f3f4ef";
const BORDER = "#d6d8ce";
const MUTED = "#5b6470";

const escapeHtml = (s) =>
  String(s).replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

// Plain text -> paragraphs, with bare URLs turned into links.
function textToHtml(text) {
  return String(text)
    .split(/\n{2,}/)
    .map((block) => {
      const safe = escapeHtml(block.trim()).replace(/\n/g, "<br>");
      const linked = safe.replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>');
      return `<p>${linked}</p>`;
    })
    .join("");
}

function button(url, label) {
  return (
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0" style="margin:22px 0 6px;"><tr>` +
    `<td align="center" bgcolor="${INK}" style="border-radius:8px;">` +
    `<a href="${url}" target="_blank" style="display:inline-block;padding:13px 28px;font-family:Arial,Helvetica,sans-serif;` +
    `font-size:15px;font-weight:bold;color:#ffffff;text-decoration:none;border-radius:8px;border-bottom:3px solid ${GOLD};">${label}</a>` +
    `</td></tr></table>`
  );
}

// A paragraph that STARTS with a link (<p><a href="…">Label</a> — note</p>)
// is the email's main action: render it as a button, keep any trailing text
// as a small note, and print the raw link underneath in case the button is
// blocked by the mail app.
function styleBody(html) {
  let firstUrl = null;
  const out = html.replace(
    /<p>\s*<a\s+[^>]*href="([^"]+)"[^>]*>([\s\S]*?)<\/a>([\s\S]*?)<\/p>/g,
    (_, url, label, rest) => {
      if (!firstUrl) firstUrl = url;
      // "<a>Label</a> — more words" -> note is the part after the dash.
      // "<a>Label</a> and more words" -> note is the whole sentence.
      // "<a>Label</a>." -> no note.
      const hasDash = /^\s*[\u2014\u2013-]/.test(rest);
      let note = hasDash ? rest.replace(/^[\s\u2014\u2013-]+/, "").trim() : (label.replace(/<[^>]*>/g, "") + rest).trim();
      if (/^[.!?\s]*$/.test(rest) && !hasDash) note = "";
      if (note) note = note.charAt(0).toUpperCase() + note.slice(1);
      return button(url, label) + (note ? `<p style="margin:8px 0 20px;font-size:13px;color:${MUTED};">${note}</p>` : "");
    }
  );
  const fallback = firstUrl
    ? `<p style="margin:22px 0 0;font-size:12px;line-height:1.5;color:${MUTED};">If the button doesn't work, copy and paste this link into your browser:<br>` +
      `<a href="${firstUrl}" style="color:${GOLD};word-break:break-all;">${firstUrl}</a></p>`
    : "";
  return out + fallback;
}

// The university's own identity for the email header (logo + short name), looked up from the
// institution id when the caller knows it, otherwise from the recipient's address. Only PNG/JPEG
// logos are used (mail apps don't show SVG/WebP). Any problem just means "Varsitor only".
const brandCache = new Map(); // institutionId -> { at, brand }
const withTimeout = (p, ms) => Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(null), ms))]);

const deptBrandCache = new Map(); // departmentId -> { at, brand }
async function departmentBrandFor(institutionId, to) {
  try {
    const addr = String(Array.isArray(to) ? to[0] : to).trim();
    if (!addr) return null;
    const r = await pool.query(
      `SELECT d.id, d.name, d.display_name, d.logo_key, i.name AS inst_name, i.logo_key AS inst_logo_key
         FROM staff s JOIN departments d ON d.id = s.department_id JOIN institutions i ON i.id = d.institution_id
        WHERE lower(s.email) = lower($1) AND i.id = $2 AND i.brand_by_department`,
      [addr, institutionId]
    );
    const d = r.rows[0];
    if (!d) return null;
    const hit = deptBrandCache.get(d.id);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.brand;
    let logo = null;
    for (const key of [d.logo_key, d.inst_logo_key]) {
      const m = key ? String(key).toLowerCase().match(/\.(png|jpe?g)$/) : null;
      if (!m) continue;
      const buf = await withTimeout(institutionAssets.downloadObject(key), 4000);
      if (buf) { logo = { buf, contentType: m[1] === "png" ? "image/png" : "image/jpeg" }; break; }
    }
    const name = (d.display_name && d.display_name.trim()) || d.name;
    const brand = { name, fullName: `${name}, part of ${d.inst_name}`, logo };
    deptBrandCache.set(d.id, { at: Date.now(), brand });
    return brand;
  } catch {
    return null; // branding must never stop an email
  }
}

export async function institutionBrand(institutionId, to) {
  try {
    let id = institutionId;
    if (!id && to) {
      const addr = String(Array.isArray(to) ? to[0] : to).trim();
      if (addr) {
        const r = await pool.query(
          `SELECT institution_id FROM students WHERE lower(email) = lower($1)
           UNION ALL SELECT institution_id FROM staff WHERE lower(email) = lower($1)
           UNION ALL SELECT institution_id FROM applicants WHERE lower(email) = lower($1)
           LIMIT 1`,
          [addr]
        );
        id = r.rows[0]?.institution_id || null;
      }
    }
    if (!id) return null;
    // A department the person belongs to can have its own name and logo (only where the institution switched that on).
    if (to) {
      const dept = await departmentBrandFor(id, to);
      if (dept) return dept;
    }
    const hit = brandCache.get(id);
    if (hit && Date.now() - hit.at < 10 * 60 * 1000) return hit.brand;
    const r = await pool.query("SELECT name, short_name, logo_key FROM institutions WHERE id = $1", [id]);
    const row = r.rows[0];
    if (!row) return null;
    let logo = null;
    const m = row.logo_key ? String(row.logo_key).toLowerCase().match(/\.(png|jpe?g)$/) : null;
    if (m) {
      const buf = await withTimeout(institutionAssets.downloadObject(row.logo_key), 4000);
      if (buf) logo = { buf, contentType: m[1] === "png" ? "image/png" : "image/jpeg" };
    }
    const brand = { name: row.short_name || row.name, fullName: row.name || row.short_name, logo };
    brandCache.set(id, { at: Date.now(), brand });
    return brand;
  } catch (err) {
    console.warn(`[mailer] could not load the university logo: ${err.message}`);
    return null;
  }
}

function institutionFooter(inst) {
  if (!inst) return "";
  const name = inst.fullName || inst.name;
  if (!name && !inst.hasLogo) return "";
  const line = name
    ? `<div style="font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:${MUTED};">Brought to you by <strong style="color:${INK};">${escapeHtml(name)}</strong></div>`
    : "";
  const logo = inst.hasLogo
    ? `<div style="padding-top:${line ? 10 : 0}px;"><img src="cid:institution-logo" height="56" alt="" style="display:inline-block;border:0;height:56px;width:auto;max-width:200px;"></div>`
    : "";
  return `<tr><td align="center" style="padding:18px 30px 26px;border-top:1px solid ${BORDER};">${line}${logo}</td></tr>`;
}

export function brandHtml(innerHtml, { preheader = "", institution = null } = {}) {
  const by = institutionFooter(institution);
  const body = styleBody(innerHtml);
  const hidden = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;opacity:0;color:transparent;">${escapeHtml(preheader)}</div>`
    : "";
  return (
    `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">` +
    `<meta name="color-scheme" content="light"><title>Varsitor</title>` +
    `<style>p{margin:0 0 14px;} a{color:${GOLD};}</style></head>` +
    `<body style="margin:0;padding:0;background:${PAPER};">${hidden}` +
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${PAPER}" style="background:${PAPER};"><tr><td align="center" style="padding:28px 14px;">` +
    `<table role="presentation" width="560" cellpadding="0" cellspacing="0" border="0" style="width:100%;max-width:560px;background:#ffffff;border:1px solid ${BORDER};border-radius:12px;">` +
    // header
    `<tr><td style="padding:22px 30px 18px;border-bottom:1px solid ${BORDER};">` +
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>` +
    `<td valign="middle"><img src="cid:varsitor-mark" width="36" height="36" alt="" style="display:block;border:0;"></td>` +
    `<td valign="middle" style="padding-left:10px;font-family:Georgia,'Times New Roman',serif;font-size:24px;font-weight:bold;color:${INK};">Varsitor</td>` +
    `</tr></table></td></tr>` +
    // body
    `<tr><td style="padding:28px 30px 12px;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#1c2530;">${body}</td></tr>` +
    // footer
    `<tr><td style="padding:16px 30px 24px;border-top:1px solid ${BORDER};font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:${MUTED};">` +
    `This is an automated message from Varsitor. If you weren't expecting it, you can safely ignore it.` +
    `</td></tr>` + by + `</table></td></tr></table></body></html>`
  );
}

// Returns true on send, false if unconfigured OR the send itself failed
// (network hiccup, bad recipient, provider throttling) — callers that are
// sending many emails in a loop (the reminder job) shouldn't let one bad
// address blow up the whole run.
// `attachments` (offer-letter PDF etc.) goes straight through to nodemailer:
// an array of { filename, content }. `replyTo` lets a notification sent from
// our own SMTP_FROM still let the recipient hit "Reply" and reach the real
// person. `plain: true` sends the html exactly as given, unbranded.
export async function sendMail({ to, subject, text, html, attachments, replyTo, plain = false, institutionId = null }) {
  const t = getTransporter();
  if (!t) {
    console.warn(`[mailer] SMTP not configured — skipped email to ${to}: "${subject}"`);
    return false;
  }
  try {
    let finalHtml = html;
    let finalAttachments = attachments;
    if (!plain && (html || text)) {
      const inner = html || textToHtml(text);
      const preheader = String(text || "").replace(/\s+/g, " ").trim().slice(0, 110);
      // Every branded email carries the Varsitor logo and, when we know the university, its logo too.
      const brand = await institutionBrand(institutionId, to);
      finalHtml = brandHtml(inner, { preheader, institution: brand ? { name: brand.name, fullName: brand.fullName, hasLogo: !!brand.logo } : null });
      finalAttachments = [
        ...(attachments || []),
        { filename: "varsitor-mark.png", content: VARSITOR_MARK_PNG, cid: "varsitor-mark", contentType: "image/png", contentDisposition: "inline" },
        ...(brand && brand.logo ? [{ filename: "university-logo", content: brand.logo.buf, cid: "institution-logo", contentType: brand.logo.contentType, contentDisposition: "inline" }] : []),
      ];
    }
    await t.sendMail({ from: SMTP_FROM, to, subject, text, html: finalHtml, attachments: finalAttachments, replyTo });
    return true;
  } catch (err) {
    console.warn(`[mailer] send failed for ${to}: ${err.message}`);
    return false;
  }
}
