// Institution-level staff direct messages (see DECISIONS.md "Staff chat
// channels: institution role DMs") — Registrar/VC <-> Dean/HOD/Accounts,
// Dean <-> HOD-in-faculty, Accounts <-> Accounts, one-on-one (see
// lib/staffDm.js for exactly which pairs and why). Distinct from
// course_chat_messages (course-scoped, many members) and
// exam_chat_messages (exam-scoped) — this is a fixed two-person thread
// per relationship, with no membership list to manage.
//
// requireStaff + this router's own path scoping mirror every other
// router in this app (see DECISIONS.md's studentPortalRouter bug fix —
// an unscoped router.use(middleware) would intercept every request
// reaching this router; ".use("/staff/staff-dm", ...)" avoids that
// exact class of bug from the start, same as semesterRegistration.js).

import { Router } from "express";
import { pool } from "../db/pool.js";
import { notifyStaffDm } from "../lib/push.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { listStaffDmContacts, canStaffDm, dmThreadKey, searchStaffForAdmin } from "../lib/staffDm.js";
import { markThreadRead, getLastReadMap } from "../lib/chatReads.js";

export const staffDmRouter = Router();
staffDmRouter.use("/staff/staff-dm", requireStaff);

// Institution admin only: find any staff member of the institution by name or email.
staffDmRouter.get(
  "/staff/staff-dm/search",
  ah(async (req, res) => {
    if (!req.staff.staffId || req.staff.isInstitutionCoordinator !== true) {
      return res.status(403).json({ error: "Only the institution admin can search all staff." });
    }
    res.json({ staff: await searchStaffForAdmin(req.staff.institutionId, req.staff.staffId, req.query.q) });
  })
);

// Who this staff is allowed to message, each with an unread flag —
// same batched-latest + batched-last-read shape as every other unread
// badge in this app (see lib/chatReads.js), just keyed by thread rather
// than by exam/course id.
staffDmRouter.get(
  "/staff/staff-dm/contacts",
  ah(async (req, res) => {
    const contacts = await listStaffDmContacts(req.staff.institutionId, req.staff);
    if (!contacts.length) return res.json({ contacts: [] });

    const threadKeys = contacts.map((c) => dmThreadKey(req.staff.institutionId, req.staff.staffId, c.id));
    // Latest message per thread (its time drives the unread dot; its text
    // and sender are the preview in the combined Messages inbox).
    const latest = await pool.query(
      `SELECT DISTINCT ON (thread_key) thread_key, created_at AS latest, body, sender_id
       FROM staff_dm_messages WHERE thread_key = ANY($1)
       ORDER BY thread_key, created_at DESC`,
      [threadKeys]
    );
    const latestByThread = {};
    const latestRow = {};
    for (const row of latest.rows) {
      latestByThread[row.thread_key] = row.latest;
      latestRow[row.thread_key] = row;
    }

    const reader = { kind: "staff", id: req.staff.staffId };
    const lastReadByThread = await getLastReadMap(reader, threadKeys);

    res.json({
      contacts: contacts.map((c) => {
        const threadKey = dmThreadKey(req.staff.institutionId, req.staff.staffId, c.id);
        const latestAt = latestByThread[threadKey];
        const lastRead = lastReadByThread[threadKey];
        const last = latestRow[threadKey];
        // Own messages never count as unread.
        const unread = !!latestAt && last.sender_id !== req.staff.staffId && (!lastRead || new Date(latestAt) > new Date(lastRead));
        return { ...c, unread, lastMessage: last ? last.body : null, lastAt: latestAt || null };
      }),
    });
  })
);

staffDmRouter.get(
  "/staff/staff-dm/:otherId/messages",
  ah(async (req, res) => {
    const allowed = await canStaffDm(req.staff.institutionId, req.staff, req.params.otherId);
    if (!allowed) return res.status(404).json({ error: "You can't message this person." });

    const threadKey = dmThreadKey(req.staff.institutionId, req.staff.staffId, req.params.otherId);
    const rows = await pool.query(
      `SELECT m.id, m.body, m.created_at, m.sender_id, ex.full_name AS sender_name
       FROM staff_dm_messages m
       JOIN staff ex ON ex.id = m.sender_id
       WHERE m.thread_key = $1
       ORDER BY m.created_at ASC
       LIMIT 300`,
      [threadKey]
    );
    markThreadRead({ kind: "staff", id: req.staff.staffId }, threadKey).catch((err) => console.error("markThreadRead failed:", err.message));
    res.json({ messages: rows.rows });
  })
);

staffDmRouter.post(
  "/staff/staff-dm/:otherId/messages",
  ah(async (req, res) => {
    const allowed = await canStaffDm(req.staff.institutionId, req.staff, req.params.otherId);
    if (!allowed) return res.status(404).json({ error: "You can't message this person." });

    const body = (req.body?.body || "").trim();
    if (!body) return res.status(400).json({ error: "Message body is required." });
    if (body.length > 2000) return res.status(400).json({ error: "Message is too long (2000 characters max)." });

    const threadKey = dmThreadKey(req.staff.institutionId, req.staff.staffId, req.params.otherId);
    const inserted = await pool.query(
      `INSERT INTO staff_dm_messages (institution_id, thread_key, sender_id, body)
       VALUES ($1,$2,$3,$4)
       RETURNING id, body, created_at, sender_id,
         (SELECT full_name FROM staff WHERE id = $3) AS sender_name`,
      [req.staff.institutionId, threadKey, req.staff.staffId, body]
    );
    // Sending is also viewing, up to this point (see DECISIONS.md
    // "Notifications: mark-read on send").
    markThreadRead({ kind: "staff", id: req.staff.staffId }, threadKey).catch((err) => console.error("markThreadRead failed:", err.message));
    res.status(201).json({ message: inserted.rows[0] });
    notifyStaffDm(req.params.otherId, inserted.rows[0].sender_name, body);
  })
);
