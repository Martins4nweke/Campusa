// 3D lab pilot routes (2026-11-05, stage 90). See lib/medvrPilot.js for the rules.
// Platform admin: turn a pilot on or off per institution, its privacy settings, who is in it, unblock, end it.
// Student: see the consent text, agree, leave the pilot, and report what the camera check saw (no video is ever sent).
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { recordActivity } from "../lib/auditLog.js";
import { ensurePilotSchema, pilotSettings, logPilotEvent, purgeOldPilotEvents, pilotAccessFor, CONSENT_VERSION, DEFAULT_CONSENT,
  logStaffPilotEvent, STAFF_CONSENT_VERSION, DEFAULT_STAFF_CONSENT } from "../lib/medvrPilot.js";
import { ensureMedvrSwitch, medvrOpenFor } from "../lib/medvrSwitch.js";
import { ensureSurveySchema } from "../lib/surveys.js";

import { inviteStudents, inviteStaff } from "../lib/medvrPilotInvite.js";
export const medvrPilotRouter = Router();
const admin = [requireStaff, requirePlatformAdmin];
const MONITOR_KINDS = ["no_face", "two_faces", "monitor_unavailable", "camera_refused", "camera_lost"];
const uuid = /^[0-9a-f-]{36}$/i;

async function inst(req, res) {
  await ensurePilotSchema();
  await ensureMedvrSwitch();
  if (!uuid.test(req.params.iid || "")) { res.status(404).json({ error: "Institution not found." }); return null; }
  const i = (await pool.query("SELECT id, name, short_name, medvr_pilot_on, medvr_pilot_settings, medvr_students_open, medvr_staff_open FROM institutions WHERE id = $1", [req.params.iid])).rows[0];
  if (!i) { res.status(404).json({ error: "Institution not found." }); return null; }
  return i;
}
const log = (req, i, action, after) => recordActivity({
  institutionId: i.id, actorStaffId: req.staff.staffId, actorRole: "platform_admin", action, entityType: "institution", entityId: i.id, before: null, after,
}).catch(() => {});

async function pilotView(i) {
  await purgeOldPilotEvents().catch(() => {});
  const students = (await pool.query(
    `SELECT ps.student_id, ps.status, ps.added_at, ps.consent_at, ps.locked_at, ps.lock_reason, ps.withdrawn_at,
            s.matric_number, s.full_name, d.name AS department_name, s.current_level
       FROM medvr_pilot_students ps JOIN students s ON s.id = ps.student_id LEFT JOIN departments d ON d.id = s.department_id
      WHERE ps.institution_id = $1 ORDER BY (ps.status = 'locked') DESC, (ps.status = 'withdrawn'), s.full_name`, [i.id])).rows;
  const events = (await pool.query(
    "SELECT kind, matric_number, staff_email, detail, created_at FROM medvr_pilot_events WHERE institution_id = $1 ORDER BY created_at DESC LIMIT 100", [i.id])).rows;
  // Lecturers in the pilot (2026-11-15): no camera, so no pause.
  const staff = (await pool.query(
    `SELECT pst.staff_id, pst.status, pst.added_at, pst.consent_at, pst.withdrawn_at, s.full_name, s.email, d.name AS department_name
       FROM medvr_pilot_staff pst JOIN staff s ON s.id = pst.staff_id LEFT JOIN departments d ON d.id = s.department_id
      WHERE pst.institution_id = $1 ORDER BY (pst.status = 'withdrawn'), s.full_name`, [i.id])).rows;
  // The end-of-pilot survey: the surveys that can be chosen, and counts only (nobody is named, answers are never shown here).
  let surveys = [];
  let surveyStats = null;
  try {
    await ensureSurveySchema();
    surveys = (await pool.query("SELECT id, title, closed, audiences FROM surveys WHERE 'student' = ANY(audiences) OR 'staff' = ANY(audiences) ORDER BY created_at DESC LIMIT 50")).rows
      .map((x) => ({ id: x.id, title: x.title, closed: !!x.closed, forStudents: (x.audiences || []).includes("student"), forStaff: (x.audiences || []).includes("staff") }));
    const st = pilotSettings(i.medvr_pilot_settings);
    if (st.surveyId) {
      const c = (await pool.query(
        `SELECT count(*)::int AS shown, (count(*) FILTER (WHERE p.state = 'answered'))::int AS answered, (count(*) FILTER (WHERE p.state = 'declined'))::int AS declined
           FROM survey_participation p JOIN medvr_pilot_students ps ON ps.student_id = p.user_id AND ps.institution_id = $2
          WHERE p.survey_id = $1 AND p.kind = 'student'`, [st.surveyId, i.id])).rows[0];
      const d = (await pool.query(
        `SELECT count(*)::int AS agreed,
                (count(*) FILTER (WHERE $2::int IS NULL OR ps.consent_at + make_interval(days => 7 * $2::int) <= now()))::int AS due
           FROM medvr_pilot_students ps WHERE ps.institution_id = $1 AND ps.consent_at IS NOT NULL`, [i.id, st.surveyWeeks])).rows[0];
      surveyStats = { shown: c.shown, answered: c.answered, declined: c.declined, agreed: d.agreed, due: d.due };
    }
  } catch { /* the survey part is optional: the pilot page still loads */ }
  return {
    surveys, surveyStats,
    institution: { id: i.id, name: i.name, shortName: i.short_name || "", studentsOpen: i.medvr_students_open !== false, staffOpen: await medvrOpenFor(i.id, "staff") },
    on: !!i.medvr_pilot_on,
    settings: pilotSettings(i.medvr_pilot_settings),
    defaultConsent: DEFAULT_CONSENT,
    defaultStaffConsent: DEFAULT_STAFF_CONSENT,
    staff: staff.map((s) => ({
      staffId: s.staff_id, name: s.full_name, email: s.email, department: s.department_name || "",
      status: s.status, addedAt: s.added_at, consentAt: s.consent_at, withdrawnAt: s.withdrawn_at,
    })),
    students: students.map((s) => ({
      studentId: s.student_id, matric: s.matric_number, name: s.full_name, department: s.department_name || "", level: s.current_level || null,
      status: s.status, addedAt: s.added_at, consentAt: s.consent_at, lockedAt: s.locked_at, lockReason: s.lock_reason, withdrawnAt: s.withdrawn_at,
    })),
    events: events.map((e) => ({ kind: e.kind, matric: e.matric_number, email: e.staff_email, detail: e.detail, at: e.created_at })),
  };
}

// ---------- platform admin ----------
medvrPilotRouter.get("/platform-admin/medvr-pilot/:iid", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  res.json(await pilotView(i));
}));

medvrPilotRouter.put("/platform-admin/medvr-pilot/:iid/settings", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const s = pilotSettings({ ...pilotSettings(i.medvr_pilot_settings), ...(req.body || {}) });
  if (!s.dpiaDone && i.medvr_pilot_on) return res.status(400).json({ error: "End the pilot before unticking the impact assessment." });
  await pool.query("UPDATE institutions SET medvr_pilot_settings = $2 WHERE id = $1", [i.id, JSON.stringify(s)]);
  await log(req, i, "medvr_pilot.settings", { dpiaDone: s.dpiaDone, retentionDays: s.retentionDays, snapshots: s.snapshots, customConsent: !!s.consentText });
  res.json(await pilotView({ ...i, medvr_pilot_settings: s }));
}));

medvrPilotRouter.put("/platform-admin/medvr-pilot/:iid/on", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const on = !!(req.body || {}).on;
  if (on && !pilotSettings(i.medvr_pilot_settings).dpiaDone) {
    return res.status(400).json({ error: "Confirm that a data protection impact assessment (or your country's equivalent) has been done and approved first." });
  }
  await pool.query("UPDATE institutions SET medvr_pilot_on = $2 WHERE id = $1", [i.id, on]);
  await logPilotEvent(i.id, null, on ? "pilot_started" : "pilot_paused");
  await log(req, i, on ? "medvr_pilot.started" : "medvr_pilot.paused", { on });
  res.json(await pilotView({ ...i, medvr_pilot_on: on }));
}));

// End the pilot: off, every student out, monitoring records deleted. A minimal record stays (who took part, consent,
// locks, unblocks) so the institution can show what happened.
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/end", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  await pool.query("UPDATE institutions SET medvr_pilot_on = false WHERE id = $1", [i.id]);
  const out = await pool.query("UPDATE medvr_pilot_students SET status = 'withdrawn', withdrawn_at = now() WHERE institution_id = $1 AND status <> 'withdrawn'", [i.id]);
  const outStaff = await pool.query("UPDATE medvr_pilot_staff SET status = 'withdrawn', withdrawn_at = now() WHERE institution_id = $1 AND status <> 'withdrawn'", [i.id]);
  await pool.query("DELETE FROM medvr_pilot_events WHERE institution_id = $1 AND kind = ANY($2::text[])", [i.id, MONITOR_KINDS]);
  await logPilotEvent(i.id, null, "pilot_ended", { students: out.rowCount, lecturers: outStaff.rowCount });
  await log(req, i, "medvr_pilot.ended", { students: out.rowCount, lecturers: outStaff.rowCount });
  res.json(await pilotView({ ...i, medvr_pilot_on: false }));
}));

// Add students by matric number (pasted list).
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/students", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  // One per line, or separated by commas/semicolons/tabs. Spaces inside a matric number are removed ("DUFUHS/ PST/..." works).
  const raw = Array.isArray(req.body?.matrics) ? req.body.matrics : String(req.body?.matrics || "").split(/[\n\r,;\t]+/);
  const matrics = [...new Set(raw.map((m) => String(m).replace(/\s+/g, "").toUpperCase()).filter(Boolean))].slice(0, 2000);
  if (!matrics.length) return res.status(400).json({ error: "Paste at least one matric number." });
  const found = (await pool.query("SELECT id, matric_number, status FROM students WHERE institution_id = $1 AND matric_number = ANY($2::text[])", [i.id, matrics])).rows;
  const usable = found.filter((s) => !["graduated", "suspended", "withdrawn", "applicant"].includes(s.status));
  let added = 0;
  const addedIds = [];
  for (const s of usable) {
    const r = await pool.query(
      `INSERT INTO medvr_pilot_students (institution_id, student_id, added_by) VALUES ($1,$2,$3)
       ON CONFLICT (institution_id, student_id) DO UPDATE SET status = 'invited', withdrawn_at = NULL, consent_at = NULL, consent_version = NULL, added_by = EXCLUDED.added_by, added_at = now()
         WHERE medvr_pilot_students.status = 'withdrawn'
       RETURNING student_id`, [i.id, s.id, req.staff.staffId]);
    if (r.rowCount) { added++; addedIds.push(s.id); await logPilotEvent(i.id, s.id, "added"); }
  }
  const foundSet = new Set(found.map((s) => s.matric_number));
  await log(req, i, "medvr_pilot.students_added", { added });
  let invite = null;
  try { invite = await inviteStudents(i.id, addedIds, { portal: !!req.body?.notifyPortal, email: !!req.body?.notifyEmail }); } catch (err) { console.error("Pilot invite failed:", err.message); }
  res.json({ ...(await pilotView(i)), invite, added, notFound: matrics.filter((m) => !foundSet.has(m)), notActive: found.filter((s) => !usable.includes(s)).map((s) => s.matric_number) });
}));

// Send (or send again) the invitation to ticked students who are still invited and have not agreed.
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/students/notify", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const ids = (Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).filter((x) => uuid.test(String(x)));
  if (!ids.length) return res.status(400).json({ error: "Tick at least one student." });
  if (!req.body?.notifyPortal && !req.body?.notifyEmail) return res.status(400).json({ error: "Tick the portal notice, the email, or both." });
  const invite = await inviteStudents(i.id, ids, { portal: !!req.body.notifyPortal, email: !!req.body.notifyEmail });
  await log(req, i, "medvr_pilot.invited", { portal: invite.portal, email: invite.emailQueued });
  res.json({ ...(await pilotView(i)), invite });
}));

// Remove students (their pilot data goes; a minimal "removed" record stays).
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/students/remove", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const ids = (Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).filter((x) => uuid.test(String(x)));
  if (!ids.length) return res.status(400).json({ error: "Tick at least one student." });
  await pool.query("UPDATE medvr_pilot_students SET status = 'withdrawn', withdrawn_at = now() WHERE institution_id = $1 AND student_id = ANY($2::uuid[])", [i.id, ids]);
  await pool.query("DELETE FROM medvr_pilot_events WHERE institution_id = $1 AND student_id = ANY($2::uuid[]) AND kind = ANY($3::text[])", [i.id, ids, MONITOR_KINDS]);
  for (const id of ids) await logPilotEvent(i.id, id, "removed");
  await log(req, i, "medvr_pilot.students_removed", { count: ids.length });
  res.json(await pilotView(i));
}));

// Unblock students whose access was paused by the check.
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/students/unblock", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const ids = (Array.isArray(req.body?.studentIds) ? req.body.studentIds : []).filter((x) => uuid.test(String(x)));
  if (!ids.length) return res.status(400).json({ error: "Tick at least one student." });
  const r = await pool.query(
    "UPDATE medvr_pilot_students SET status = CASE WHEN consent_at IS NULL THEN 'invited' ELSE 'active' END, locked_at = NULL, lock_reason = NULL WHERE institution_id = $1 AND student_id = ANY($2::uuid[]) AND status = 'locked' RETURNING student_id",
    [i.id, ids]);
  for (const x of r.rows) await logPilotEvent(i.id, x.student_id, "unblocked");
  await log(req, i, "medvr_pilot.unblocked", { count: r.rowCount });
  res.json(await pilotView(i));
}));

// Why can't this student see Ossevia? Every condition, in plain words, so the platform admin can see what is missing.
medvrPilotRouter.get("/platform-admin/medvr-pilot/:iid/check", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const matric = String(req.query.matric || "").replace(/\s+/g, "").toUpperCase();
  if (!matric) return res.status(400).json({ error: "Type the student's matric number." });
  const s = (await pool.query("SELECT id, full_name, matric_number, status FROM students WHERE institution_id = $1 AND matric_number = $2", [i.id, matric])).rows[0];
  if (!s) {
    const other = (await pool.query("SELECT 1 FROM students WHERE matric_number = $1 LIMIT 1", [matric])).rowCount;
    return res.json({ found: false, matric, verdict: other
      ? "This matric number belongs to a student of a different institution, so it cannot be added here. Choose that institution in the list above."
      : "No student with this matric number was found. Check the number (spaces and letter case do not matter)." });
  }
  const settings = pilotSettings(i.medvr_pilot_settings);
  const row = (await pool.query("SELECT status, consent_at, consent_version FROM medvr_pilot_students WHERE institution_id = $1 AND student_id = $2", [i.id, s.id])).rows[0];
  const open = await medvrOpenFor(i.id, "student");
  const access = await pilotAccessFor(i.id, s.id);
  const inactive = ["graduated", "suspended", "withdrawn", "applicant"].includes(s.status);
  const checks = [
    { label: "The pilot is switched on", ok: !!i.medvr_pilot_on, fix: "Press \"Start the pilot\"." },
    { label: "The impact assessment box is ticked and saved", ok: settings.dpiaDone, fix: "Tick it under Privacy settings and press \"Save privacy settings\". Without it the pilot is ignored." },
    { label: "The student is in the pilot list", ok: !!row && row.status !== "withdrawn", fix: row ? "They were removed or left the pilot. Add their matric number again." : "Paste their matric number and press \"Add to the pilot\"." },
    { label: "The student's account is active", ok: !inactive, fix: "Their account status is \"" + s.status + "\", so they were skipped when added." },
    { label: "Access is not paused", ok: !row || row.status !== "locked", fix: "Their access was paused by the camera check. Tick them and press \"Unblock ticked\"." },
  ];
  const problems = checks.filter((c) => !c.ok);
  res.json({
    found: true, name: s.full_name, matric: s.matric_number, accountStatus: s.status,
    pilotStatus: row?.status || null, agreed: !!row?.consent_at && row?.consent_version === CONSENT_VERSION,
    labOpenForEveryone: open, seesOssevia: !!access, checks: checks.map((c) => ({ label: c.label, ok: c.ok, fix: c.ok ? "" : c.fix })),
    verdict: problems.length
      ? "Not yet: fix the items marked Problem."
      : "All set on the server: this student should see the Ossevia button and open it through the pilot, with the consent screen first. If they still do not, ask them to sign out and in again and refresh the page (Ctrl+Shift+R), or reopen the app, because the app keeps an old copy of itself.",
  });
}));

// ---------- platform admin: lecturers in the pilot (2026-11-15) ----------
// Added by email address (one per line, or separated by commas). They only matter while Ossevia is closed to staff.
medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/staff", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const raw = Array.isArray(req.body?.emails) ? req.body.emails : String(req.body?.emails || "").split(/[\n\r,;\t ]+/);
  const emails = [...new Set(raw.map((e) => String(e).trim().toLowerCase()).filter(Boolean))].slice(0, 500);
  if (!emails.length) return res.status(400).json({ error: "Paste at least one staff email address." });
  const found = (await pool.query("SELECT id, lower(email) AS email FROM staff WHERE institution_id = $1 AND lower(email) = ANY($2::text[])", [i.id, emails])).rows;
  let added = 0;
  const addedIds = [];
  for (const s of found) {
    const r = await pool.query(
      `INSERT INTO medvr_pilot_staff (institution_id, staff_id, added_by) VALUES ($1,$2,$3)
       ON CONFLICT (institution_id, staff_id) DO UPDATE SET status = 'invited', withdrawn_at = NULL, consent_at = NULL, consent_version = NULL,
              added_by = EXCLUDED.added_by, added_at = now(), notice_title = NULL, notice_body = NULL, reminded_at = NULL
         WHERE medvr_pilot_staff.status = 'withdrawn'
       RETURNING staff_id`, [i.id, s.id, req.staff.staffId]);
    if (r.rowCount) { added++; addedIds.push(s.id); await logStaffPilotEvent(i.id, s.id, "added"); }
  }
  const foundSet = new Set(found.map((s) => s.email));
  await log(req, i, "medvr_pilot.staff_added", { added });
  let invite = null;
  try { invite = await inviteStaff(i.id, addedIds, { notice: !!req.body?.notifyNotice, email: !!req.body?.notifyEmail }); } catch (err) { console.error("Pilot staff invite failed:", err.message); }
  res.json({ ...(await pilotView(i)), invite, added, notFound: emails.filter((e) => !foundSet.has(e)) });
}));

medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/staff/notify", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const ids = (Array.isArray(req.body?.staffIds) ? req.body.staffIds : []).filter((x) => uuid.test(String(x)));
  if (!ids.length) return res.status(400).json({ error: "Tick at least one lecturer." });
  if (!req.body?.notifyNotice && !req.body?.notifyEmail) return res.status(400).json({ error: "Tick the Varsitor notice, the email, or both." });
  const invite = await inviteStaff(i.id, ids, { notice: !!req.body.notifyNotice, email: !!req.body.notifyEmail });
  await log(req, i, "medvr_pilot.staff_invited", { notice: invite.notice, email: invite.emailQueued });
  res.json({ ...(await pilotView(i)), invite });
}));

medvrPilotRouter.post("/platform-admin/medvr-pilot/:iid/staff/remove", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const ids = (Array.isArray(req.body?.staffIds) ? req.body.staffIds : []).filter((x) => uuid.test(String(x)));
  if (!ids.length) return res.status(400).json({ error: "Tick at least one lecturer." });
  await pool.query("UPDATE medvr_pilot_staff SET status = 'withdrawn', withdrawn_at = now() WHERE institution_id = $1 AND staff_id = ANY($2::uuid[])", [i.id, ids]);
  for (const id of ids) await logStaffPilotEvent(i.id, id, "removed");
  await log(req, i, "medvr_pilot.staff_removed", { count: ids.length });
  res.json(await pilotView(i));
}));

// Why can't this lecturer open Ossevia? Every condition, in plain words.
medvrPilotRouter.get("/platform-admin/medvr-pilot/:iid/check-staff", ...admin, ah(async (req, res) => {
  const i = await inst(req, res);
  if (!i) return;
  const email = String(req.query.email || "").trim().toLowerCase();
  if (!email) return res.status(400).json({ error: "Type the lecturer's email address." });
  const s = (await pool.query("SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2", [i.id, email])).rows[0];
  if (!s) {
    const other = (await pool.query("SELECT 1 FROM staff WHERE lower(email) = $1 LIMIT 1", [email])).rowCount;
    return res.json({ found: false, email, verdict: other
      ? "This email belongs to staff of a different institution. Choose that institution in the list above."
      : "No staff member with this email was found. Check the address." });
  }
  const settings = pilotSettings(i.medvr_pilot_settings);
  const row = (await pool.query("SELECT status, consent_at, consent_version FROM medvr_pilot_staff WHERE institution_id = $1 AND staff_id = $2", [i.id, s.id])).rows[0];
  const open = await medvrOpenFor(i.id, "staff");
  const checks = [
    { label: "The pilot is switched on", ok: !!i.medvr_pilot_on, fix: "Press \"Start the pilot\"." },
    { label: "The impact assessment box is ticked and saved", ok: settings.dpiaDone, fix: "Tick it under Privacy settings and press \"Save privacy settings\"." },
    { label: "The lecturer is in the pilot list", ok: !!row && row.status !== "withdrawn", fix: row ? "They were removed or left the pilot. Add their email again." : "Paste their email under Lecturers and press \"Add lecturers\"." },
  ];
  const problems = checks.filter((c) => !c.ok);
  res.json({
    found: true, name: s.full_name, email: s.email, pilotStatus: row?.status || null,
    agreed: !!row?.consent_at && row?.consent_version === STAFF_CONSENT_VERSION,
    labOpenForEveryone: open, checks: checks.map((c) => ({ label: c.label, ok: c.ok, fix: c.ok ? "" : c.fix })),
    verdict: open
      ? "Ossevia is open to all staff at this institution, so this lecturer gets in anyway (a plan or trial still applies). The pilot list only matters while staff are closed."
      : problems.length
        ? "Not yet: fix the items marked Problem."
        : "All set: this lecturer can open Ossevia through the pilot, with the consent screen first. If not, ask them to sign out and in again and refresh the page (Ctrl+Shift+R).",
  });
}));

// ---------- lecturer ----------
async function myStaffPilot(req) {
  await ensurePilotSchema();
  const row = (await pool.query(
    `SELECT pst.status, pst.consent_at, pst.consent_version, i.name AS institution_name, i.medvr_pilot_on, i.medvr_pilot_settings
       FROM medvr_pilot_staff pst JOIN institutions i ON i.id = pst.institution_id
      WHERE pst.institution_id = $1 AND pst.staff_id = $2`, [req.staff.institutionId, req.staff.staffId])).rows[0];
  if (!row || !row.medvr_pilot_on || row.status === "withdrawn" || !pilotSettings(row.medvr_pilot_settings).dpiaDone) return null;
  return row;
}

// inPilot is true only when the pilot is what lets this lecturer in (Ossevia closed to staff); otherwise the normal lab.
medvrPilotRouter.get("/staff/medvr-pilot", requireStaff, ah(async (req, res) => {
  if (req.staff.isPlatformAdmin) return res.json({ inPilot: false });
  const row = await myStaffPilot(req);
  if (!row || (await medvrOpenFor(req.staff.institutionId, "staff"))) return res.json({ inPilot: false });
  const s = pilotSettings(row.medvr_pilot_settings);
  res.json({
    inPilot: true, status: row.status,
    consented: !!row.consent_at && row.consent_version === STAFF_CONSENT_VERSION,
    consentText: s.staffConsentText || DEFAULT_STAFF_CONSENT,
    institutionName: row.institution_name, country: s.country, contact: s.contact,
  });
}));

medvrPilotRouter.post("/staff/medvr-pilot/consent", requireStaff, ah(async (req, res) => {
  if ((req.body || {}).agree !== true) return res.status(400).json({ error: "Tick that you agree to take part." });
  const row = await myStaffPilot(req);
  if (!row) return res.status(404).json({ error: "You're not in an Ossevia pilot." });
  await pool.query(
    "UPDATE medvr_pilot_staff SET consent_at = now(), consent_version = $3, status = 'active' WHERE institution_id = $1 AND staff_id = $2",
    [req.staff.institutionId, req.staff.staffId, STAFF_CONSENT_VERSION]);
  await logStaffPilotEvent(req.staff.institutionId, req.staff.staffId, "consent", { version: STAFF_CONSENT_VERSION });
  res.json({ ok: true });
}));

medvrPilotRouter.post("/staff/medvr-pilot/withdraw", requireStaff, ah(async (req, res) => {
  await ensurePilotSchema();
  const r = await pool.query(
    "UPDATE medvr_pilot_staff SET status = 'withdrawn', withdrawn_at = now() WHERE institution_id = $1 AND staff_id = $2 AND status <> 'withdrawn' RETURNING staff_id",
    [req.staff.institutionId, req.staff.staffId]);
  if (r.rowCount) await logStaffPilotEvent(req.staff.institutionId, req.staff.staffId, "withdrew");
  res.json({ ok: true });
}));

// ---------- student ----------
async function myPilot(req) {
  await ensurePilotSchema();
  const row = (await pool.query(
    `SELECT ps.status, ps.consent_at, ps.consent_version, i.name AS institution_name, i.medvr_pilot_on, i.medvr_pilot_settings
       FROM medvr_pilot_students ps JOIN institutions i ON i.id = ps.institution_id
      WHERE ps.institution_id = $1 AND ps.student_id = $2`, [req.student.institutionId, req.student.studentId])).rows[0];
  if (!row || !row.medvr_pilot_on || row.status === "withdrawn") return null;
  return row;
}

medvrPilotRouter.get("/student/medvr-pilot", requireStudent, ah(async (req, res) => {
  const row = await myPilot(req);
  if (!row) return res.json({ inPilot: false });
  const s = pilotSettings(row.medvr_pilot_settings);
  res.json({
    inPilot: true, status: row.status,
    consented: !!row.consent_at && row.consent_version === CONSENT_VERSION,
    consentText: s.consentText || DEFAULT_CONSENT,
    institutionName: row.institution_name, country: s.country, contact: s.contact, retentionDays: s.retentionDays,
  });
}));

medvrPilotRouter.post("/student/medvr-pilot/consent", requireStudent, ah(async (req, res) => {
  if ((req.body || {}).agree !== true) return res.status(400).json({ error: "Tick that you agree to take part." });
  const row = await myPilot(req);
  if (!row) return res.status(404).json({ error: "You're not in a 3D lab pilot." });
  if (row.status === "locked") return res.status(403).json({ error: "Your pilot access is paused. The platform administrator will review it." });
  await pool.query(
    "UPDATE medvr_pilot_students SET consent_at = now(), consent_version = $3, status = 'active' WHERE institution_id = $1 AND student_id = $2",
    [req.student.institutionId, req.student.studentId, CONSENT_VERSION]);
  await logPilotEvent(req.student.institutionId, req.student.studentId, "consent", { version: CONSENT_VERSION });
  res.json({ ok: true });
}));

// Leave the pilot: as easy as joining. Their monitoring records are deleted at once.
medvrPilotRouter.post("/student/medvr-pilot/withdraw", requireStudent, ah(async (req, res) => {
  await ensurePilotSchema();
  const r = await pool.query(
    "UPDATE medvr_pilot_students SET status = 'withdrawn', withdrawn_at = now() WHERE institution_id = $1 AND student_id = $2 AND status <> 'withdrawn' RETURNING student_id",
    [req.student.institutionId, req.student.studentId]);
  await pool.query("DELETE FROM medvr_pilot_events WHERE institution_id = $1 AND student_id = $2 AND kind = ANY($3::text[])", [req.student.institutionId, req.student.studentId, MONITOR_KINDS]);
  if (r.rowCount) await logPilotEvent(req.student.institutionId, req.student.studentId, "withdrew");
  res.json({ ok: true });
}));

// What the camera check saw: a kind only (no image, no video). At most one of each kind per student every 5 minutes.
medvrPilotRouter.post("/student/medvr-pilot/event", requireStudent, ah(async (req, res) => {
  const kind = String((req.body || {}).kind || "");
  if (!MONITOR_KINDS.includes(kind)) return res.status(400).json({ error: "Unknown event." });
  const row = await myPilot(req);
  if (!row) return res.json({ ok: true, ignored: true });
  const recent = await pool.query(
    "SELECT 1 FROM medvr_pilot_events WHERE institution_id = $1 AND student_id = $2 AND kind = $3 AND created_at > now() - interval '5 minutes' LIMIT 1",
    [req.student.institutionId, req.student.studentId, kind]);
  if (!recent.rowCount) await logPilotEvent(req.student.institutionId, req.student.studentId, kind);
  res.json({ ok: true });
}));
