// Platform admin <-> institution admin messages, and platform announcements.
// See lib/platformNotices.js for the rules. Each router is path-scoped (same
// reason as the other routers here) so it never intercepts unrelated requests.

import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { markThreadRead, getLastReadMap } from "../lib/chatReads.js";
import { allowSend } from "../lib/studentMessages.js";
import { notifyStaffDm, notifyPlatformAnnouncement } from "../lib/push.js";
import { ensurePlatformNoticeSchema, platformThreadKey, platformAdminThreadKey } from "../lib/platformNotices.js";

export const platformMessagesRouter = Router();

function needStaffId(req, res, next) {
  if (!req.staff || !req.staff.staffId) return res.status(401).json({ error: "Sign in required." });
  next();
}
function needInstitutionAdmin(req, res, next) {
  if (!req.staff.isInstitutionCoordinator) {
    return res.status(403).json({ error: "Only an institution admin can message the platform admin." });
  }
  next();
}

const BODY_MAX = 2000;
function cleanBody(raw) {
  const body = String(raw ?? "").trim();
  if (!body) return { error: "Write a message first." };
  if (body.length > BODY_MAX) return { error: `Message is too long (${BODY_MAX} characters max).` };
  return { body };
}
const bg = (p) => p.catch((err) => console.error("platform messages background task failed:", err.message));

// ---- Institution admin's side --------------------------------------------
platformMessagesRouter.use("/staff/platform-messages", requireStaff, needStaffId, needInstitutionAdmin);

// The row shown in the Messages inbox.
platformMessagesRouter.get("/staff/platform-messages/summary", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  const q = await pool.query(
    `SELECT body, created_at, from_platform FROM platform_messages WHERE admin_staff_id = $1 ORDER BY created_at DESC LIMIT 1`,
    [req.staff.staffId]
  );
  const last = q.rows[0] || null;
  const reader = { kind: "staff", id: req.staff.staffId };
  const lastRead = (await getLastReadMap(reader, [platformThreadKey(req.staff.staffId)]))[platformThreadKey(req.staff.staffId)];
  const unread = !!last && last.from_platform && (!lastRead || new Date(last.created_at) > new Date(lastRead));
  res.json({ lastMessage: last ? last.body : null, lastAt: last ? last.created_at : null, unread });
}));

platformMessagesRouter.get("/staff/platform-messages/thread", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  const q = await pool.query(
    `SELECT id, body, created_at, from_platform FROM platform_messages WHERE admin_staff_id = $1 ORDER BY created_at ASC LIMIT 300`,
    [req.staff.staffId]
  );
  bg(markThreadRead({ kind: "staff", id: req.staff.staffId }, platformThreadKey(req.staff.staffId)));
  res.json({
    messages: q.rows.map((m) => ({ id: m.id, body: m.body, created_at: m.created_at, sender_kind: m.from_platform ? "them" : "me", sender_name: m.from_platform ? "Platform admin" : "You" })),
    readOnly: false,
  });
}));

platformMessagesRouter.post("/staff/platform-messages/thread", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  const cleaned = cleanBody(req.body?.body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  if (!allowSend(`pm:${req.staff.staffId}`, 30, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many messages in a short time. Please wait a little." });
  }
  const ins = await pool.query(
    `INSERT INTO platform_messages (admin_staff_id, sender_id, from_platform, body) VALUES ($1,$1,false,$2)
     RETURNING id, body, created_at`,
    [req.staff.staffId, cleaned.body]
  );
  bg(markThreadRead({ kind: "staff", id: req.staff.staffId }, platformThreadKey(req.staff.staffId)));
  const m = ins.rows[0];
  res.status(201).json({ message: { id: m.id, body: m.body, created_at: m.created_at, sender_kind: "me", sender_name: "You" } });
}));

// ---- Platform admin's side -----------------------------------------------
platformMessagesRouter.use("/platform-admin/messages", requireStaff, needStaffId, requirePlatformAdmin);
platformMessagesRouter.use("/platform-admin/announcements", requireStaff, needStaffId, requirePlatformAdmin);

// Every institution admin, with the latest message and an unread flag.
platformMessagesRouter.get("/platform-admin/messages/threads", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  const admins = await pool.query(
    `SELECT s.id, s.full_name, s.email, i.name AS institution_name, i.short_name
     FROM staff s JOIN institutions i ON i.id = s.institution_id
     WHERE s.is_institution_coordinator = true AND coalesce(s.is_platform_admin, false) = false
     ORDER BY i.name, s.full_name`
  );
  const ids = admins.rows.map((a) => a.id);
  const last = ids.length
    ? await pool.query(
        `SELECT DISTINCT ON (admin_staff_id) admin_staff_id, body, created_at, from_platform
         FROM platform_messages WHERE admin_staff_id = ANY($1) ORDER BY admin_staff_id, created_at DESC`,
        [ids]
      )
    : { rows: [] };
  const lastBy = new Map(last.rows.map((r) => [r.admin_staff_id, r]));
  const reader = { kind: "staff", id: req.staff.staffId };
  const reads = await getLastReadMap(reader, ids.map(platformAdminThreadKey));
  res.json({
    threads: admins.rows.map((a) => {
      const l = lastBy.get(a.id);
      const lr = reads[platformAdminThreadKey(a.id)];
      return {
        adminId: a.id,
        fullName: a.full_name,
        email: a.email,
        institutionName: a.institution_name,
        institutionShort: a.short_name,
        lastMessage: l ? l.body : null,
        lastAt: l ? l.created_at : null,
        unread: !!l && !l.from_platform && (!lr || new Date(l.created_at) > new Date(lr)),
      };
    }),
  });
}));

async function loadAdmin(adminId) {
  const q = await pool.query(
    `SELECT id FROM staff WHERE id = $1 AND is_institution_coordinator = true AND coalesce(is_platform_admin, false) = false`,
    [adminId]
  );
  return q.rowCount > 0;
}

platformMessagesRouter.get("/platform-admin/messages/:adminId", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  if (!(await loadAdmin(req.params.adminId))) return res.status(404).json({ error: "Institution admin not found." });
  const q = await pool.query(
    `SELECT id, body, created_at, from_platform FROM platform_messages WHERE admin_staff_id = $1 ORDER BY created_at ASC LIMIT 300`,
    [req.params.adminId]
  );
  bg(markThreadRead({ kind: "staff", id: req.staff.staffId }, platformAdminThreadKey(req.params.adminId)));
  res.json({
    messages: q.rows.map((m) => ({ id: m.id, body: m.body, created_at: m.created_at, sender_kind: m.from_platform ? "me" : "them", sender_name: m.from_platform ? "You" : "Institution admin" })),
    readOnly: false,
  });
}));

platformMessagesRouter.post("/platform-admin/messages/:adminId", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  if (!(await loadAdmin(req.params.adminId))) return res.status(404).json({ error: "Institution admin not found." });
  const cleaned = cleanBody(req.body?.body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  const ins = await pool.query(
    `INSERT INTO platform_messages (admin_staff_id, sender_id, from_platform, body) VALUES ($1,$2,true,$3)
     RETURNING id, body, created_at`,
    [req.params.adminId, req.staff.staffId, cleaned.body]
  );
  bg(markThreadRead({ kind: "staff", id: req.staff.staffId }, platformAdminThreadKey(req.params.adminId)));
  const m = ins.rows[0];
  res.status(201).json({ message: { id: m.id, body: m.body, created_at: m.created_at, sender_kind: "me", sender_name: "You" } });
  notifyStaffDm(req.params.adminId, "Platform admin", cleaned.body);
}));

// Platform announcements: audience 'admins' (institution admins/coordinators) or 'all' (everyone).
platformMessagesRouter.post("/platform-admin/announcements", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  const audience = String(req.body?.audience || "");
  if (!["admins", "all"].includes(audience)) return res.status(400).json({ error: "Choose who it is for: institution admins, or all users." });
  const title = String(req.body?.title ?? "").trim();
  const body = String(req.body?.body ?? "").trim();
  if (title.length < 2 || title.length > 120) return res.status(400).json({ error: "Give it a short title (2 to 120 characters)." });
  if (body.length < 2 || body.length > 4000) return res.status(400).json({ error: "Write the announcement (up to 4000 characters)." });
  const ins = await pool.query(
    `INSERT INTO platform_announcements (audience, title, body, created_by) VALUES ($1,$2,$3,$4)
     RETURNING id, audience, title, body, created_at`,
    [audience, title, body, req.staff.staffId]
  );
  notifyPlatformAnnouncement(audience, title, body);
  res.status(201).json({ announcement: ins.rows[0] });
}));

platformMessagesRouter.get("/platform-admin/announcements", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  const q = await pool.query(`SELECT id, audience, title, body, created_at FROM platform_announcements ORDER BY created_at DESC LIMIT 50`);
  res.json({ announcements: q.rows });
}));

platformMessagesRouter.delete("/platform-admin/announcements/:id", ah(async (req, res) => {
  await ensurePlatformNoticeSchema();
  await pool.query(`DELETE FROM platform_announcements WHERE id = $1`, [req.params.id]);
  res.json({ ok: true });
}));
