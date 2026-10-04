// Admission lists (2026-10-04): every session's list of admitted
// candidates, in batches, with search, and messaging from the Admission
// Office. Numbering rules: lib/admissionList.js.
//
// Who: the Admissions HOD sees and messages; the Registrar/VC can view.
// Messages: one student with a portal account -> a private two-way
// conversation (their Messages page). Several students -> a one-way
// announcement signed "From Admission Office", shown only to them.
// Everyone with an email address also gets it by email.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { isAdmissionsHod } from "../lib/admissionsAccess.js";
import { sendMail, isMailerConfigured } from "../lib/mailer.js";
import { allowSend, UUID_RE } from "../lib/studentMessages.js";
import { listSessions, listRows, loadRecipients, batchLetter } from "../lib/admissionList.js";

export const admissionListsRouter = Router();

function needStaffId(req, res, next) {
  if (!req.staff || !req.staff.staffId) return res.status(401).json({ error: "Sign in required." });
  next();
}

// Admissions HOD, or (view only) Registrar/VC - checked fresh.
async function access(req) {
  const admissions = await isAdmissionsHod(req.staff);
  if (admissions) return { view: true, message: true };
  const me = (await pool.query("SELECT is_vc, is_registrar FROM staff WHERE id = $1 AND institution_id = $2", [req.staff.staffId, req.staff.institutionId]))
    .rows[0];
  return { view: !!(me && (me.is_vc || me.is_registrar)), message: false };
}

admissionListsRouter.use("/staff/admission-lists", requireStaff, needStaffId, (req, res, next) => {
  access(req)
    .then((a) => {
      if (!a.view) return res.status(403).json({ error: "Only the Admissions HOD and the Registrar/VC can see the admission lists." });
      req.listAccess = a;
      next();
    })
    .catch(next);
});

admissionListsRouter.get("/staff/admission-lists/sessions", ah(async (req, res) => {
  const sessions = await listSessions(req.staff.institutionId);
  res.json({ sessions, canMessage: req.listAccess.message });
}));

admissionListsRouter.get("/staff/admission-lists", ah(async (req, res) => {
  const sessionId = UUID_RE.test(String(req.query.sessionId || "")) ? req.query.sessionId : null;
  const q = String(req.query.q || "");
  if (!sessionId && !q.trim()) return res.json({ rows: [], truncated: false });
  res.json(await listRows(req.staff.institutionId, { sessionId, q }));
}));

const escapeHtml = (s) =>
  String(s).replace(/[&<>"']/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[ch]);

admissionListsRouter.post("/staff/admission-lists/message", ah(async (req, res) => {
  if (!req.listAccess.message) return res.status(403).json({ error: "Only the Admissions HOD can send messages from the admission list." });
  const { institutionId, staffId } = req.staff;
  const b = req.body || {};
  const subject = String(b.subject ?? "").trim();
  const body = String(b.body ?? "").trim();
  if (subject.length < 2 || subject.length > 120) return res.status(400).json({ error: "Give the message a short subject (2–120 characters)." });
  if (body.length < 2 || body.length > 4000) return res.status(400).json({ error: "The message must be 2–4000 characters." });

  const candidateIds = Array.isArray(b.candidateIds) ? b.candidateIds.filter((id) => UUID_RE.test(String(id))) : null;
  const sessionId = UUID_RE.test(String(b.sessionId || "")) ? b.sessionId : null;
  const batchNo = Number.isInteger(b.batchNo) && b.batchNo > 0 ? b.batchNo : null;
  if (!(candidateIds && candidateIds.length) && !sessionId) return res.status(400).json({ error: "Choose who to send it to." });

  let recipients = await loadRecipients(institutionId, { candidateIds, sessionId, batchNo });
  // A whole batch or session leaves out withdrawn candidates; ticked
  // names are sent to as chosen.
  if (!(candidateIds && candidateIds.length)) recipients = recipients.filter((r) => r.status !== "withdrawn");
  if (!recipients.length) return res.status(400).json({ error: "Nobody to send to." });
  if (!allowSend(`adm-list:${staffId}`, 20, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many messages in a short time — please wait." });
  }

  const withAccount = recipients.filter((r) => r.student_id);
  let portal = "none";
  if (recipients.length === 1 && withAccount.length === 1) {
    // One student: a private conversation they can reply to.
    await pool.query(
      `INSERT INTO student_staff_messages (institution_id, student_id, staff_id, sender_kind, body)
       VALUES ($1, $2, $3, 'staff', $4)`,
      [institutionId, withAccount[0].student_id, staffId, `${subject}\n\n${body}`]
    );
    portal = "conversation";
  } else if (withAccount.length) {
    // Several students: one announcement, only they see it.
    await pool.query(
      `INSERT INTO course_announcements
         (institution_id, scope, audience, staff_id, sender_role, signature, title, body, recipient_student_ids)
       VALUES ($1, 'admission', 'students', $2, 'admissions', 'From Admission Office', $3, $4, $5::uuid[])`,
      [institutionId, staffId, subject, body, withAccount.map((r) => r.student_id)]
    );
    portal = "announcement";
  }

  // Email everyone with an address, in the background (a long list takes
  // a while; the page doesn't wait).
  const emails = [...new Set(recipients.map((r) => (r.email || "").trim().toLowerCase()).filter(Boolean))];
  const mailer = isMailerConfigured();
  if (mailer && emails.length) {
    const inst = (await pool.query("SELECT name FROM institutions WHERE id = $1", [institutionId])).rows[0];
    const instName = inst?.name || "the University";
    (async () => {
      for (const to of emails) {
        await sendMail({
          to,
          subject: `${subject} — ${instName} Admission Office`,
          text: `${body}\n\n— From Admission Office, ${instName}`,
          html: `<p>${escapeHtml(body).replace(/\n/g, "<br>")}</p><p><strong>— From Admission Office</strong><br>${escapeHtml(instName)}</p>`,
        }).catch((err) => console.error("Admission list email failed:", err.message));
      }
    })().catch((err) => console.error("Admission list emails failed:", err.message));
  }

  const scopeLabel =
    candidateIds && candidateIds.length
      ? `${recipients.length} selected`
      : batchNo
        ? `Batch ${batchLetter(batchNo)}`
        : "the whole session";
  res.status(201).json({
    sentTo: recipients.length,
    scope: scopeLabel,
    portal,
    portalCount: withAccount.length,
    emailCount: mailer ? emails.length : 0,
    mailerConfigured: mailer,
  });
}));
