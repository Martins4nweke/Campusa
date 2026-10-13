// Staff announcements (2026-10-04): send course, department, faculty and
// university-wide announcements, and read the ones addressed to staff.
// Who may send what, and who sees what: lib/announcements.js.
//
// Auth is path-scoped (same reason as routes/studentMessagesRoutes.js).

import { Router } from "express";
import { pool } from "../db/pool.js";
import { notifyAnnouncement } from "../lib/push.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { markThreadRead, getLastReadMap } from "../lib/chatReads.js";
import { allowSend } from "../lib/studentMessages.js";
import { platformNoticesFor, mergeNewestFirst } from "../lib/platformNotices.js";
import {
  AUDIENCES,
  STAFF_READ_KEY,
  STAFF_FEED_SQL,
  SIGNATURE_SQL,
  TARGET_SQL,
  senderOptions,
  cleanAnnouncement,
  insertAnnouncement,
  countRecipients,
} from "../lib/announcements.js";

export const announcementsRouter = Router();

// A student token also passes requireStaff, so insist on a staff id.
function needStaffId(req, res, next) {
  if (!req.staff || !req.staff.staffId) return res.status(401).json({ error: "Sign in required." });
  next();
}
announcementsRouter.use("/staff/announcements", requireStaff, needStaffId);

const bg = (promise) => promise.catch((err) => console.error("announcements background task failed:", err.message));

// What this staff member can announce to.
announcementsRouter.get("/staff/announcements/options", ah(async (req, res) => {
  const options = await senderOptions(req.staff.institutionId, req.staff.staffId);
  res.json({ options });
}));

// How many people a choice would reach.
announcementsRouter.get("/staff/announcements/reach", ah(async (req, res) => {
  const options = await senderOptions(req.staff.institutionId, req.staff.staffId);
  const option = options.find((o) => o.key === String(req.query.target || ""));
  if (!option) return res.status(404).json({ error: "You can't announce to that group." });
  const audience = AUDIENCES.includes(req.query.audience) && option.audiences.includes(req.query.audience) ? req.query.audience : option.audiences[0];
  res.json(await countRecipients(req.staff.institutionId, option, audience));
}));

announcementsRouter.post("/staff/announcements", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const options = await senderOptions(institutionId, staffId);
  const option = options.find((o) => o.key === String(req.body?.target || ""));
  if (!option) return res.status(403).json({ error: "You can't announce to that group. Choose one from the list." });
  const audience = String(req.body?.audience || option.audiences[0]);
  if (!option.audiences.includes(audience)) return res.status(400).json({ error: "Choose who should receive it." });
  const cleaned = cleanAnnouncement(req.body?.title, req.body?.body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  const wide = option.scope === "institution" || option.scope === "faculty";
  if (!allowSend(`a:${staffId}`, wide ? 10 : 20, 60 * 60 * 1000)) {
    return res.status(429).json({ error: "Too many announcements in a short time — please wait." });
  }
  const announcement = await insertAnnouncement(institutionId, staffId, option, audience, cleaned.title, cleaned.body);
  notifyAnnouncement(institutionId, option, audience, announcement.title, announcement.body);
  res.status(201).json({ announcement });
}));

// Announcements this staff member has sent.
announcementsRouter.get("/staff/announcements/sent", ah(async (req, res) => {
  const q = await pool.query(
    `SELECT a.id, a.title, a.body, a.created_at, a.scope, a.audience,
            ${SIGNATURE_SQL("a")} AS signature, ${TARGET_SQL} AS target
     FROM course_announcements a
     LEFT JOIN courses c ON c.id = a.course_id
     LEFT JOIN departments d ON d.id = a.department_id
     LEFT JOIN faculties f ON f.id = a.faculty_id
     WHERE a.institution_id = $1 AND a.staff_id = $2
     ORDER BY a.created_at DESC LIMIT 50`,
    [req.staff.institutionId, req.staff.staffId]
  );
  res.json({ announcements: q.rows });
}));

// Announcements addressed to staff (faculty and university-wide).
// Opening this list marks them read.
announcementsRouter.get("/staff/announcements/received", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const reader = { kind: "staff", id: staffId };
  const [listQ, readMap] = await Promise.all([
    pool.query(`${STAFF_FEED_SQL} ORDER BY a.created_at DESC LIMIT 60`, [institutionId, staffId]),
    getLastReadMap(reader, [STAFF_READ_KEY]),
  ]);
  bg(markThreadRead(reader, STAFF_READ_KEY));
  // Platform-wide notices (from the platform admin) are shown with the rest.
  const platform = await platformNoticesFor({ isAdmin: !!req.staff.isInstitutionCoordinator, staffId }).catch(() => []);
  res.json({
    announcements: mergeNewestFirst(
      listQ.rows.map(({ staff_id: sender, ...a }) => ({ ...a, mine: sender === staffId })),
      platform.map(({ staff_id: _s, ...a }) => ({ ...a, mine: false }))
    ),
    lastReadAt: readMap[STAFF_READ_KEY] || null,
  });
}));
