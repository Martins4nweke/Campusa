// Applications for admission — staff review (2026-09-29).
//   Registrar/VC + Admissions HOD:  /staff/admission-applications...   the Applications for
//                  Admission card: every submitted application with its
//                  eligibility check (reasons), fee status, entrance exam
//                  result against the programme's cut-off, full details,
//                  and manual/paper entrance-exam scores (typed or CSV).
//   Accounts:      /accounts/application-fees... confirm application fees.

import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { requireStaff, requireAccounts } from "../lib/auth.js";
import { requireApplicationReviewer, isAdmissionsHod } from "../lib/admissionsAccess.js";
import { ah } from "../lib/asyncRoute.js";
import { admissionDocuments } from "../lib/storage.js";
import { recordActivity } from "../lib/auditLog.js";
import { sendMail, isMailerConfigured } from "../lib/mailer.js";
import { evaluateApplication, admissionStatus } from "../lib/admissionEligibility.js";
import { minimumsText } from "../lib/postgradAdmission.js";
import { applicationFeeSql, feeForLevel } from "../lib/applicationFee.js";
import { parseTableFile } from "../lib/parseTable.js";
import { loadOnlineScoresByExam, onlineFor, examIdFor, effectiveEntranceScore } from "../lib/entranceScores.js";
import { autoRoster } from "../lib/entranceRoster.js";
import { ensureAdmissionFlowSchema, sendOffersForBatch } from "../lib/admissionFlow.js";



// A DATE column comes back from pg as local midnight; format it from its
// local parts (toISOString() would shift it to UTC and can show the day
// before).
function dateOnly(d) {
  if (!d) return null;
  const x = new Date(d);
  return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, "0")}-${String(x.getDate()).padStart(2, "0")}`;
}

export const admissionReviewRouter = Router();
admissionReviewRouter.use("/staff/admission-applications", requireStaff, requireApplicationReviewer);
admissionReviewRouter.use("/accounts/application-fees", requireStaff, requireAccounts);

const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function loadProgrammes(institutionId) {
  await ensureAdmissionFlowSchema();
  const r = await pool.query(
    `SELECT p.id, p.name, p.degree_awarded, p.level, p.min_degree_class, p.min_cgpa, p.min_cgpa_scale, p.jamb_cutoff, p.entrance_exam_cutoff, p.entrance_exam_id, p.no_entrance_test, p.department_id, d.name AS department_name,
            COALESCE(array_agg(rs.subject) FILTER (WHERE rs.exam = 'waec'), '{}') AS waec_subjects,
            COALESCE(array_agg(rs.subject) FILTER (WHERE rs.exam = 'jamb'), '{}') AS jamb_subjects
     FROM programmes p
     JOIN departments d ON d.id = p.department_id
     LEFT JOIN programme_required_subjects rs ON rs.programme_id = p.id
     WHERE p.institution_id = $1
     GROUP BY p.id, d.name`,
    [institutionId]
  );
  return new Map(r.rows.map((p) => [p.id, p]));
}

function fullName(a) {
  return [a.first_name, a.middle_name, a.surname].filter(Boolean).join(" ");
}

function rowOut(a, programme, ev) {
  const status = admissionStatus(a, ev);
  return {
    id: a.id,
    applicationNumber: a.application_number,
    name: fullName(a),
    email: a.email,
    phone: a.phone,
    gender: a.gender,
    age: ev.age,
    stateOfOrigin: a.state_of_origin,
    programmeId: a.programme_id,
    programmeName: programme?.degree_awarded || programme?.name || "—",
    departmentName: programme?.department_name || null,
    level: programme?.level || "undergraduate",
    degreeClassLabel: ev.degreeClassLabel,
    cgpaText: ev.cgpaText,
    jambTotal: ev.jambTotal,
    jambCutoff: ev.jambCutoff,
    eligible: ev.eligible,
    reasons: ev.reasons,
    feeStatus: ev.feeStatus,
    entrance: ev.entrance,
    status,
    registrarDecision: a.registrar_decision,
    submittedAt: a.submitted_at,
  };
}

async function loadEvaluated(institutionId, sessionId) {
  const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [institutionId])).rows[0];
  const sid = sessionId || inst.application_session_id;
  if (!sid) return { inst, rows: [], sessionId: null };
  const [apps, programmes] = await Promise.all([
    pool.query(
      `SELECT a.*, ac.status AS candidate_status
       FROM applications a
       LEFT JOIN admission_candidates ac ON ac.id = a.admission_candidate_id
       WHERE a.institution_id = $1 AND a.academic_session_id = $2 AND a.status = 'submitted'
       ORDER BY a.submitted_at DESC`,
      [institutionId, sid]
    ),
    loadProgrammes(institutionId),
  ]);
  const byExam = await loadOnlineScoresByExam(
    apps.rows.map((a) => examIdFor(programmes.get(a.programme_id), inst)),
    inst.entrance_exam_max_score || 100
  );
  const rows = apps.rows.map((a) => {
    const programme = programmes.get(a.programme_id);
    const eff = effectiveEntranceScore(a, onlineFor(byExam, programme, inst));
    const ev = evaluateApplication({ ...a, entrance_exam_score: eff.score }, programme, inst);
    ev.entrance.source = eff.source;
    ev.entrance.testStatus = eff.testStatus || null;
    return { app: a, programme, ev };
  });
  return { inst, rows, sessionId: sid };
}

// GET /staff/admission-applications — list + summary. Filters: programmeId,
// view (all | eligible | ineligible | awaiting_fee | awaiting_exam |
// qualified | below_cutoff | offered | not_offered), search, sessionId,
// limit, offset.
admissionReviewRouter.get(
  "/staff/admission-applications",
  ah(async (req, res) => {
    const { inst, rows, sessionId } = await loadEvaluated(req.staff.institutionId, req.query.sessionId);
    const summary = { total: rows.length, eligible: 0, ineligible: 0, awaiting_fee: 0, awaiting_exam: 0, qualified: 0, below_cutoff: 0, offered: 0, not_offered: 0 };
    for (const r of rows) {
      r.status = admissionStatus(r.app, r.ev);
      summary[r.ev.eligible ? "eligible" : "ineligible"] += 1;
      if (summary[r.status.key] !== undefined && r.status.key !== "ineligible") summary[r.status.key] += 1;
    }
    // Every programme's numbers for this session (before the other
    // filters), and the sessions that have applications at all.
    const byProgramme = new Map();
    for (const r of rows) {
      const key = r.app.programme_id || "none";
      if (!byProgramme.has(key)) {
        byProgramme.set(key, {
          programmeId: r.app.programme_id,
          programmeName: r.programme?.degree_awarded || r.programme?.name || "No programme",
          departmentName: r.programme?.department_name || null,
          cutoff: r.programme?.entrance_exam_cutoff != null ? Number(r.programme.entrance_exam_cutoff) : null,
          noEntranceTest: !!r.programme?.no_entrance_test,
          total: 0, eligible: 0, ineligible: 0, awaiting_fee: 0, awaiting_exam: 0, qualified: 0, below_cutoff: 0, offered: 0, not_offered: 0,
        });
      }
      const b = byProgramme.get(key);
      b.total += 1;
      b[r.ev.eligible ? "eligible" : "ineligible"] += 1;
      if (b[r.status.key] !== undefined && r.status.key !== "ineligible") b[r.status.key] += 1;
    }
    const sessions = await pool.query(
      `SELECT s.id, s.name, count(a.id)::int AS applications
       FROM academic_sessions s JOIN applications a ON a.academic_session_id = s.id AND a.status = 'submitted'
       WHERE s.institution_id = $1 GROUP BY s.id ORDER BY s.name DESC`,
      [req.staff.institutionId]
    );
    let filtered = rows;
    if (req.query.programmeId) filtered = filtered.filter((r) => r.app.programme_id === req.query.programmeId);
    const view = req.query.view || "all";
    if (view === "eligible") filtered = filtered.filter((r) => r.ev.eligible);
    else if (view === "ineligible") filtered = filtered.filter((r) => !r.ev.eligible);
    else if (view !== "all") filtered = filtered.filter((r) => r.status.key === view);
    const q = String(req.query.search || "").trim().toLowerCase();
    if (q) {
      filtered = filtered.filter((r) =>
        [fullName(r.app), r.app.email, r.app.application_number, r.app.phone].some((v) => String(v || "").toLowerCase().includes(q))
      );
    }
    const limit = Math.min(Math.max(Number.parseInt(req.query.limit, 10) || 50, 1), 200);
    const offset = Math.max(Number.parseInt(req.query.offset, 10) || 0, 0);
    const session = sessionId ? (await pool.query("SELECT name FROM academic_sessions WHERE id = $1", [sessionId])).rows[0] : null;
    res.json({
      sessionId,
      sessionName: session?.name || null,
      entranceExamMaxScore: inst.entrance_exam_max_score || 100,
      summary,
      sessions: sessions.rows,
      byProgramme: [...byProgramme.values()].sort((a, b) => b.total - a.total || a.programmeName.localeCompare(b.programmeName)),
      total: filtered.length,
      applications: filtered.slice(offset, offset + limit).map((r) => rowOut(r.app, r.programme, r.ev)),
    });
  })
);

// ---------------------------------------------------------------------
// Offer admission — tick applicants who passed; they go into the normal
// admission batches (one new batch per department). When the Registrar or
// VC ticks them (or the institution turned off "Offers need the
// Registrar's approval"), the offers go out at once; otherwise the
// Registrar's "Approve — send offers" sends them. The applicant then
// accepts and pays in the applicant portal.
// ---------------------------------------------------------------------
function actorRoleOf(staff) {
  return staff.isRegistrar ? "registrar" : staff.isVc ? "vc" : "admissions_hod";
}

function idList(body) {
  const ids = Array.isArray(body?.applicationIds) ? body.applicationIds.filter((x) => typeof x === "string" && x) : [];
  return [...new Set(ids)].slice(0, 2000);
}

const OFFER_SKIP_REASONS = {
  decided: "already offered or marked not offered",
  ineligible: "not eligible",
  awaiting_fee: "application fee not confirmed",
  awaiting_exam: "no entrance exam score yet",
  below_cutoff: "below the entrance exam cut-off",
  no_programme: "no programme chosen",
  no_email: "no email address",
};

admissionReviewRouter.post(
  "/staff/admission-applications/offer",
  ah(async (req, res) => {
    const ids = idList(req.body);
    if (ids.length === 0) return res.status(400).json({ error: "Tick at least one applicant." });
    const { rows } = await loadEvaluated(req.staff.institutionId, req.body?.sessionId);
    const picked = rows.filter((r) => ids.includes(r.app.id));
    const skipped = [];
    const groups = new Map(); // department_id -> rows
    for (const r of picked) {
      const status = admissionStatus(r.app, r.ev);
      let why = null;
      if (r.app.registrar_decision) why = "decided";
      else if (!r.programme) why = "no_programme";
      else if (!r.app.email) why = "no_email";
      else if (["ineligible", "awaiting_fee", "awaiting_exam", "below_cutoff"].includes(status.key)) why = status.key;
      if (why) {
        skipped.push({ id: r.app.id, name: fullName(r.app), reason: OFFER_SKIP_REASONS[why] });
        continue;
      }
      const key = r.programme.department_id;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(r);
    }
    const batches = [];
    let offered = 0;
    // Department batches created by this one action share a release
    // number, so the Registrar's approvals keep them in one admission-list
    // batch (lib/admissionList.js).
    const firstGroup = groups.values().next().value;
    const releaseNo = firstGroup
      ? (
          await pool.query(
            "SELECT COALESCE(max(release_no), 0) + 1 AS n FROM admission_batches WHERE institution_id = $1 AND academic_session_id = $2",
            [req.staff.institutionId, firstGroup[0].app.academic_session_id]
          )
        ).rows[0].n
      : null;
    for (const [departmentId, list] of groups) {
      const client = await pool.connect();
      try {
        await client.query("BEGIN");
        // One batch per department and session (applicants in one call all
        // share the current application session).
        const sessionId = list[0].app.academic_session_id;
        const batch = (
          await client.query(
            `INSERT INTO admission_batches (institution_id, department_id, academic_session_id, uploaded_by, release_no)
             VALUES ($1,$2,$3,$4,$5) RETURNING id`,
            [req.staff.institutionId, departmentId, sessionId, req.staff.staffId, releaseNo]
          )
        ).rows[0];
        for (const r of list) {
          const cand = (
            await client.query(
              `INSERT INTO admission_candidates
                 (batch_id, institution_id, department_id, academic_session_id, full_name, email, phone, level, programme_id, application_id)
               VALUES ($1,$2,$3,$4,$5,$6,$7,100,$8,$9) RETURNING id`,
              [batch.id, req.staff.institutionId, departmentId, sessionId, fullName(r.app), String(r.app.email).trim().toLowerCase(), r.app.phone || null, r.app.programme_id, r.app.id]
            )
          ).rows[0];
          const upd = await client.query(
            `UPDATE applications SET registrar_decision = 'offered', decided_by = $2, decided_at = now(), admission_candidate_id = $3, updated_at = now()
             WHERE id = $1 AND registrar_decision IS NULL`,
            [r.app.id, req.staff.staffId, cand.id]
          );
          if (upd.rowCount === 0) throw Object.assign(new Error("An applicant was decided by someone else just now — refresh and try again."), { status: 409 });
        }
        await client.query("COMMIT");
        offered += list.length;
        batches.push({ id: batch.id, departmentId, departmentName: list[0].programme.department_name, count: list.length });
      } catch (err) {
        await client.query("ROLLBACK");
        if (err.status === 409) return res.status(409).json({ error: err.message, offered, batches });
        throw err;
      } finally {
        client.release();
      }
    }
    if (offered > 0) {
      await recordActivity({
        institutionId: req.staff.institutionId,
        actorStaffId: req.staff.staffId,
        actorRole: actorRoleOf(req.staff),
        action: "application.offer",
        entityType: "application",
        entityId: null,
        after: { offered, batches: batches.map((b) => ({ id: b.id, department: b.departmentName, count: b.count })) },
      });
    }
    // Offers go out now when the Registrar (or VC) ticked them, or when the institution lets the Admissions office
    // send offers (Institution admin -> Settings). Otherwise they wait for the Registrar's "Approve — send offers".
    await ensureAdmissionFlowSchema();
    const inst = (await pool.query("SELECT admission_offers_need_registrar FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const sendNow = req.staff.isRegistrar || req.staff.isVc || inst?.admission_offers_need_registrar === false;
    let offersSent = 0;
    let emailsSkipped = 0;
    if (sendNow) {
      for (const b of batches) {
        const r = await sendOffersForBatch(b.id, { institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: actorRoleOf(req.staff) });
        offersSent += r.candidateCount;
        emailsSkipped += r.emailsSkipped;
      }
    }
    res.json({ offered, batches, skipped, offersSent, emailsSkipped, waitingForRegistrar: !sendNow && offered > 0 });
  })
);

// POST /staff/admission-applications/not-offered — close ticked
// applications without an offer.
admissionReviewRouter.post(
  "/staff/admission-applications/not-offered",
  ah(async (req, res) => {
    const ids = idList(req.body);
    if (ids.length === 0) return res.status(400).json({ error: "Tick at least one applicant." });
    const r = await pool.query(
      `UPDATE applications SET registrar_decision = 'not_offered', decided_by = $3, decided_at = now(), updated_at = now()
       WHERE institution_id = $1 AND id = ANY($2::uuid[]) AND status = 'submitted' AND registrar_decision IS NULL
       RETURNING id`,
      [req.staff.institutionId, ids, req.staff.staffId]
    );
    if (r.rowCount > 0) {
      await recordActivity({
        institutionId: req.staff.institutionId,
        actorStaffId: req.staff.staffId,
        actorRole: actorRoleOf(req.staff),
        action: "application.not_offered",
        entityType: "application",
        entityId: null,
        after: { count: r.rowCount },
      });
    }
    res.json({ updated: r.rowCount, skipped: ids.length - r.rowCount });
  })
);

// POST /staff/admission-applications/reopen — undo "Not offered" for
// ticked applicants (offers are undone by rejecting their batch).
admissionReviewRouter.post(
  "/staff/admission-applications/reopen",
  ah(async (req, res) => {
    const ids = idList(req.body);
    if (ids.length === 0) return res.status(400).json({ error: "Tick at least one applicant." });
    const r = await pool.query(
      `UPDATE applications SET registrar_decision = NULL, decided_by = NULL, decided_at = NULL, updated_at = now()
       WHERE institution_id = $1 AND id = ANY($2::uuid[]) AND registrar_decision = 'not_offered'
       RETURNING id`,
      [req.staff.institutionId, ids]
    );
    if (r.rowCount > 0) {
      await recordActivity({
        institutionId: req.staff.institutionId,
        actorStaffId: req.staff.staffId,
        actorRole: actorRoleOf(req.staff),
        action: "application.reopen",
        entityType: "application",
        entityId: null,
        after: { count: r.rowCount },
      });
    }
    res.json({ updated: r.rowCount, skipped: ids.length - r.rowCount });
  })
);

// ---------------------------------------------------------------------
// Email applicants — subject + message to everyone, eligible only, one
// programme, or ticked applicants. Emails go out in the background; each
// message also shows in the applicant's portal.
// ---------------------------------------------------------------------
function escapeHtml(s) {
  return String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

async function deliverMessage(messageId, recipients, subject, body, instName, replyTo) {
  const html =
    `<div style="font-family:Arial,sans-serif;font-size:15px;line-height:1.55">` +
    escapeHtml(body).replace(/(https?:\/\/[^\s<]+)/g, '<a href="$1">$1</a>').replace(/\n/g, "<br>") +
    `<p style="color:#666;font-size:13px;margin-top:24px">${escapeHtml(instName)} — Admissions office. This message also appears in your application portal.</p></div>`;
  const text = `${body}\n\n— ${instName}, Admissions office. This message also appears in your application portal.`;
  let emailed = 0;
  let failed = 0;
  for (const r of recipients) {
    const ok = await sendMail({ to: r.email, subject, text, html, replyTo });
    if (ok) {
      emailed += 1;
      await pool.query("UPDATE application_message_recipients SET emailed = true WHERE message_id = $1 AND application_id = $2", [messageId, r.id]).catch(() => {});
    } else failed += 1;
    if ((emailed + failed) % 20 === 0) {
      await pool.query("UPDATE application_messages SET emailed_count = $2, failed_count = $3 WHERE id = $1", [messageId, emailed, failed]).catch(() => {});
    }
  }
  await pool.query("UPDATE application_messages SET emailed_count = $2, failed_count = $3, email_status = 'done' WHERE id = $1", [messageId, emailed, failed]).catch(() => {});
}

const VIEW_LABELS = {
  all: "All applicants",
  eligible: "Eligible applicants",
  ineligible: "Not eligible",
  awaiting_fee: "Fee not confirmed",
  awaiting_exam: "Awaiting entrance exam",
  qualified: "Passed cut-off",
  below_cutoff: "Below cut-off",
  offered: "Offered",
  not_offered: "Not offered",
};

admissionReviewRouter.post(
  "/staff/admission-applications/messages",
  ah(async (req, res) => {
    const subject = String(req.body?.subject || "").trim();
    const body = String(req.body?.body || "").trim();
    if (!subject) return res.status(400).json({ error: "Enter a subject." });
    if (!body) return res.status(400).json({ error: "Enter a message." });
    if (subject.length > 200) return res.status(400).json({ error: "Subject is too long (200 characters max)." });
    if (body.length > 10000) return res.status(400).json({ error: "Message is too long (10,000 characters max)." });
    const audience = req.body?.audience === "selected" ? "selected" : "filter";
    const { inst, rows } = await loadEvaluated(req.staff.institutionId, req.body?.sessionId);
    let list = rows;
    let label;
    if (audience === "selected") {
      const ids = idList(req.body);
      if (ids.length === 0) return res.status(400).json({ error: "Tick at least one applicant, or choose another audience." });
      list = rows.filter((r) => ids.includes(r.app.id));
      label = `Ticked applicants (${list.length})`;
    } else {
      const view = VIEW_LABELS[req.body?.view] ? req.body.view : "all";
      if (view === "eligible") list = list.filter((r) => r.ev.eligible);
      else if (view === "ineligible") list = list.filter((r) => !r.ev.eligible);
      else if (view !== "all") list = list.filter((r) => admissionStatus(r.app, r.ev).key === view);
      label = VIEW_LABELS[view];
      if (req.body?.programmeId) {
        list = list.filter((r) => r.app.programme_id === req.body.programmeId);
        const p = list[0]?.programme || rows.find((r) => r.app.programme_id === req.body.programmeId)?.programme;
        label += ` — ${p?.degree_awarded || p?.name || "one programme"}`;
      }
    }
    const recipients = list.filter((r) => r.app.email).map((r) => ({ id: r.app.id, email: String(r.app.email).trim() }));
    if (recipients.length === 0) return res.status(400).json({ error: "No applicants match that audience." });
    const configured = isMailerConfigured();
    const client = await pool.connect();
    let message;
    try {
      await client.query("BEGIN");
      message = (
        await client.query(
          `INSERT INTO application_messages (institution_id, sent_by, subject, body, audience, recipient_count, emailed_count, failed_count, email_status)
           VALUES ($1,$2,$3,$4,$5,$6,0,0,$7) RETURNING *`,
          [req.staff.institutionId, req.staff.staffId, subject, body, label, recipients.length, configured ? "sending" : "not_configured"]
        )
      ).rows[0];
      await client.query(
        `INSERT INTO application_message_recipients (message_id, application_id)
         SELECT $1, unnest($2::uuid[]) ON CONFLICT DO NOTHING`,
        [message.id, recipients.map((r) => r.id)]
      );
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: actorRoleOf(req.staff),
      action: "application.message",
      entityType: "application_message",
      entityId: message.id,
      after: { subject, audience: label, recipients: recipients.length },
    });
    if (configured) {
      const replyTo = req.staff.email || undefined;
      deliverMessage(message.id, recipients, subject, body, inst.name, replyTo).catch((err) =>
        console.error("Applicant message delivery failed:", err.message)
      );
    }
    res.status(201).json({
      message: { id: message.id, subject, audience: label, recipientCount: recipients.length, emailStatus: message.email_status },
      emailConfigured: configured,
    });
  })
);

admissionReviewRouter.get(
  "/staff/admission-applications/messages",
  ah(async (req, res) => {
    const r = await pool.query(
      `SELECT m.*, s.full_name AS sent_by_name
       FROM application_messages m
       LEFT JOIN staff s ON s.id = m.sent_by
       WHERE m.institution_id = $1
       ORDER BY m.created_at DESC
       LIMIT 50`,
      [req.staff.institutionId]
    );
    res.json({
      emailConfigured: isMailerConfigured(),
      messages: r.rows.map((m) => ({
        id: m.id,
        subject: m.subject,
        body: m.body,
        audience: m.audience,
        recipientCount: m.recipient_count,
        emailedCount: m.emailed_count,
        failedCount: m.failed_count,
        emailStatus: m.email_status,
        sentBy: m.sent_by_name,
        createdAt: m.created_at,
      })),
    });
  })
);

// GET /staff/admission-applications/:id — full application + document links.
admissionReviewRouter.get(
  "/staff/admission-applications/:id",
  ah(async (req, res) => {
    const a = (
      await pool.query(
        `SELECT a.*, ac.status AS candidate_status FROM applications a
         LEFT JOIN admission_candidates ac ON ac.id = a.admission_candidate_id
         WHERE a.id = $1 AND a.institution_id = $2 AND a.status = 'submitted'`,
        [req.params.id, req.staff.institutionId]
      )
    ).rows[0];
    if (!a) return res.status(404).json({ error: "Application not found." });
    const inst = (await pool.query("SELECT * FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const programme = (await loadProgrammes(req.staff.institutionId)).get(a.programme_id);
    const byExam = await loadOnlineScoresByExam([examIdFor(programme, inst)], inst.entrance_exam_max_score || 100);
    const eff = effectiveEntranceScore(a, onlineFor(byExam, programme, inst));
    const ev = evaluateApplication({ ...a, entrance_exam_score: eff.score }, programme, inst);
    ev.entrance.source = eff.source;
    ev.entrance.testStatus = eff.testStatus || null;
    const docCols = { passport: "passport_key", waec: "waec_doc_key", jamb: "jamb_doc_key", birthCertificate: "birth_cert_key", receipt: "receipt_key", transcript: "transcript_key", researchProposal: "research_proposal_key" };
    let urls = {};
    try {
      urls = await admissionDocuments.signedUrls(Object.values(docCols).map((c) => a[c]));
    } catch (err) {
      console.error("Application documents: could not sign links:", err.message);
    }
    const documents = {};
    for (const [k, col] of Object.entries(docCols)) documents[k] = a[col] ? { uploaded: true, url: urls[a[col]] || null } : { uploaded: false, url: null };
    res.json({
      application: {
        ...rowOut(a, programme, ev),
        firstName: a.first_name,
        middleName: a.middle_name,
        surname: a.surname,
        certificateName: a.certificate_name,
        country: a.country,
        stateOfResidence: a.state_of_residence,
        dateOfBirth: dateOnly(a.date_of_birth),
        contactAddress: a.contact_address,
        guardianName: a.guardian_name,
        guardianPhone: a.guardian_phone,
        jambRegNumber: a.jamb_reg_number,
        jambSubjects: a.jamb_subjects,
        waecExamNumber: a.waec_exam_number,
        waecSittings: a.waec_sittings,
        waecResults: a.waec_results,
        firstDegreeTitle: a.first_degree_title,
        firstDegreeInstitution: a.first_degree_institution,
        firstDegreeYear: a.first_degree_year,
        referees: a.referees || [],
        minRequirementText: minimumsText(programme),
        paymentReference: a.payment_reference,
        requiredWaec: programme?.waec_subjects || [],
        requiredJamb: programme?.jamb_subjects || [],
        documents,
      },
    });
  })
);

function parseScore(value, max) {
  if (value === "" || value === null || value === undefined) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > max) {
    throw Object.assign(new Error(`Score must be a number from 0 to ${max}.`), { status: 400 });
  }
  return n;
}

// PATCH /staff/admission-applications/:id/entrance-score — type in a score
// (paper exam, or a correction). Blank clears it.
admissionReviewRouter.patch(
  "/staff/admission-applications/:id/entrance-score",
  ah(async (req, res) => {
    const inst = (await pool.query("SELECT entrance_exam_max_score FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const score = parseScore(req.body?.score, inst.entrance_exam_max_score || 100);
    const r = await pool.query(
      `UPDATE applications SET entrance_exam_score = $3, entrance_exam_recorded_by = $4, entrance_exam_recorded_at = now(), updated_at = now()
       FROM (SELECT id, entrance_exam_score AS old FROM applications WHERE id = $1) o
       WHERE applications.id = $1 AND applications.id = o.id AND applications.institution_id = $2 AND applications.status = 'submitted'
       RETURNING applications.application_number, o.old`,
      [req.params.id, req.staff.institutionId, score, req.staff.staffId]
    );
    if (!r.rowCount) return res.status(404).json({ error: "Application not found." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isRegistrar ? "registrar" : req.staff.isVc ? "vc" : "admissions_hod",
      action: "application.entrance_score",
      entityType: "application",
      entityId: req.params.id,
      matricNumber: r.rows[0].application_number,
      before: { score: r.rows[0].old != null ? Number(r.rows[0].old) : null },
      after: { score },
    });
    res.json({ score });
  })
);

// POST /staff/admission-applications/entrance-scores — CSV/Excel upload with
// two columns: application number (or email) and score.
admissionReviewRouter.post(
  "/staff/admission-applications/entrance-scores",
  upload.single("file"),
  ah(async (req, res) => {
    if (!req.file) return res.status(400).json({ error: "Choose a CSV or Excel file." });
    const inst = (await pool.query("SELECT entrance_exam_max_score, application_session_id FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    const max = inst.entrance_exam_max_score || 100;
    const rows = parseTableFile(req.file.buffer, req.file.originalname);
    let updated = 0;
    const skipped = [];
    for (const [i, row] of rows.entries()) {
      const keys = Object.keys(row);
      const idKey = keys.find((k) => /application|number|exam.?no|email/i.test(k));
      const scoreKey = keys.find((k) => /score|mark/i.test(k));
      const ident = String(row[idKey] ?? "").trim();
      if (!idKey || !scoreKey || !ident) {
        skipped.push({ row: i + 2, reason: "Needs an 'application number' (or 'email') column and a 'score' column." });
        continue;
      }
      let score;
      try {
        score = parseScore(row[scoreKey], max);
      } catch (err) {
        skipped.push({ row: i + 2, reason: err.message });
        continue;
      }
      const r = await pool.query(
        `UPDATE applications SET entrance_exam_score = $3, entrance_exam_recorded_by = $4, entrance_exam_recorded_at = now(), updated_at = now()
         WHERE institution_id = $1 AND status = 'submitted' AND academic_session_id = $5
           AND (upper(application_number) = upper($2) OR lower(email) = lower($2))`,
        [req.staff.institutionId, ident, score, req.staff.staffId, inst.application_session_id]
      );
      if (r.rowCount) updated += r.rowCount;
      else skipped.push({ row: i + 2, reason: `No submitted application matches "${ident}".` });
    }
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: req.staff.isRegistrar ? "registrar" : req.staff.isVc ? "vc" : "admissions_hod",
      action: "application.entrance_scores_upload",
      entityType: "application",
      entityId: null,
      matricNumber: null,
      before: null,
      after: { updated, skipped: skipped.length, file: req.file.originalname },
    });
    res.json({ updated, skipped });
  })
);

// ---------------------------------------------------------------------
// Accounts — application fee confirmation
// ---------------------------------------------------------------------
admissionReviewRouter.get(
  "/accounts/application-fees",
  ah(async (req, res) => {
    const r = await pool.query(
      `SELECT a.*, p.degree_awarded, p.name AS programme_name, p.level AS programme_level,
              ${applicationFeeSql("a", "i", "p")} AS fee_due
       FROM applications a
       JOIN institutions i ON i.id = a.institution_id
       LEFT JOIN programmes p ON p.id = a.programme_id
       WHERE a.institution_id = $1 AND a.status = 'submitted' AND NOT a.payment_confirmed
         AND ${applicationFeeSql("a", "i", "p")} > 0
       ORDER BY (a.fee_rejected_reason IS NOT NULL), a.submitted_at`,
      [req.staff.institutionId]
    );
    const inst = (await pool.query("SELECT application_fee_amount, application_fee_pg_amount FROM institutions WHERE id = $1", [req.staff.institutionId])).rows[0];
    let urls = {};
    try {
      urls = await admissionDocuments.signedUrls(r.rows.map((a) => a.receipt_key));
    } catch (err) {
      console.error("Application fees: could not sign receipt links:", err.message);
    }
    res.json({
      feeAmount: inst?.application_fee_amount != null ? Number(inst.application_fee_amount) : null,
      feeUndergraduate: feeForLevel(inst, "undergraduate") || null,
      feePostgraduate: feeForLevel(inst, "postgraduate") || null,
      applications: r.rows.map((a) => ({
        id: a.id,
        applicationNumber: a.application_number,
        name: fullName(a),
        email: a.email,
        phone: a.phone,
        programmeName: a.degree_awarded || a.programme_name,
        programmeLevel: a.programme_level === "postgraduate" ? "postgraduate" : "undergraduate",
        feeDue: a.fee_due != null ? Number(a.fee_due) : null,
        paymentReference: a.payment_reference,
        hasReceipt: !!a.receipt_key,
        receiptUrl: a.receipt_key ? urls[a.receipt_key] || null : null,
        submittedAt: a.submitted_at,
        rejectedReason: a.fee_rejected_reason,
        rejectedAt: a.fee_rejected_at,
      })),
    });
  })
);

admissionReviewRouter.patch(
  "/accounts/application-fees/:id/confirm",
  ah(async (req, res) => {
    const r = await pool.query(
      `UPDATE applications SET payment_confirmed = true, payment_confirmed_by = $3, payment_confirmed_at = now(),
              payment_reference = COALESCE(NULLIF($4, ''), payment_reference),
              fee_rejected_reason = NULL, fee_rejected_at = NULL, fee_rejected_by = NULL, updated_at = now()
       WHERE id = $1 AND institution_id = $2 AND status = 'submitted' AND NOT payment_confirmed
       RETURNING application_number, payment_reference, email, first_name`,
      [req.params.id, req.staff.institutionId, req.staff.staffId, String(req.body?.paymentReference || "").trim()]
    );
    if (!r.rowCount) return res.status(404).json({ error: "No unconfirmed application fee with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "application.fee_confirm",
      entityType: "application",
      entityId: req.params.id,
      matricNumber: r.rows[0].application_number,
      before: { payment_confirmed: false },
      after: { payment_confirmed: true, payment_reference: r.rows[0].payment_reference },
    });
    // The fee is part of eligibility, so a confirmed fee may make this applicant eligible for the entrance test roster.
    try { await autoRoster(req.staff.institutionId, { applicationId: req.params.id }); } catch (err) { console.error("auto roster skipped:", err.message); }
    notifyApplicant(req.staff.institutionId, r.rows[0], "Application fee confirmed",
      `Dear ${r.rows[0].first_name || "applicant"},\n\nThe Accounts office has confirmed your application fee (application number ${r.rows[0].application_number}). ` +
        "Watch your email and your application portal for the entrance test date, venue and time.");
    res.json({ ok: true });
  })
);

// PATCH /accounts/application-fees/:id/reject — the receipt can't be
// matched to a payment. The applicant sees the reason in their portal and
// uploads a new receipt, which puts them back in this queue.
admissionReviewRouter.patch(
  "/accounts/application-fees/:id/reject",
  ah(async (req, res) => {
    const reason = String(req.body?.reason || "").trim();
    if (!reason) return res.status(400).json({ error: "Give the reason, so the applicant knows what to fix." });
    if (reason.length > 500) return res.status(400).json({ error: "Reason is too long (500 characters max)." });
    const r = await pool.query(
      `UPDATE applications SET fee_rejected_reason = $3, fee_rejected_at = now(), fee_rejected_by = $4, updated_at = now()
       WHERE id = $1 AND institution_id = $2 AND status = 'submitted' AND NOT payment_confirmed
       RETURNING application_number, email, first_name`,
      [req.params.id, req.staff.institutionId, reason, req.staff.staffId]
    );
    if (!r.rowCount) return res.status(404).json({ error: "No unconfirmed application fee with that id." });
    await recordActivity({
      institutionId: req.staff.institutionId,
      actorStaffId: req.staff.staffId,
      actorRole: "accounts",
      action: "application.fee_reject",
      entityType: "application",
      entityId: req.params.id,
      matricNumber: r.rows[0].application_number,
      before: null,
      after: { reason },
    });
    notifyApplicant(req.staff.institutionId, r.rows[0], "Application fee receipt not accepted",
      `Dear ${r.rows[0].first_name || "applicant"},\n\nThe Accounts office could not confirm your application fee payment ` +
        `(application number ${r.rows[0].application_number}).\n\nReason: ${reason}\n\n` +
        "Please sign in to your application portal and upload a correct receipt. Until the fee is confirmed you cannot be scheduled for the entrance test.");
    res.json({ ok: true });
  })
);

// Fire-and-forget email to an applicant (soft-fails when email isn't set up).
function notifyApplicant(institutionId, app, subject, text) {
  if (!app?.email) return;
  pool
    .query("SELECT name FROM institutions WHERE id = $1", [institutionId])
    .then(({ rows }) => sendMail({ to: app.email, subject: `${rows[0]?.name || "Admissions"} — ${subject}`, text: `${text}\n\n— Admissions office` }))
    .catch((err) => console.error("Applicant email failed:", err.message));
}
