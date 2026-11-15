// Platform admin <-> institution admin messages, and platform-wide announcements.
//
// Messages: one thread per institution admin (staff.is_institution_coordinator).
// Only an institution admin can write to the platform admin, and only the platform
// admin can write back. Nobody else (lecturers, students) can message the platform admin.
//
// Announcements: written by the platform admin for either
//   'admins' - every institution admin / coordinator, or
//   'all'    - every user of the app (staff and students).
// They are merged into the announcement lists and unread counts that staff and
// students already have, so they show in each person's notification box.
import { pool } from "../db/pool.js";

let ensured = null;
export function ensurePlatformNoticeSchema() {
  if (!ensured) {
    ensured = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_announcements (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          audience TEXT NOT NULL CHECK (audience IN ('admins','all')),
          title TEXT NOT NULL,
          body TEXT NOT NULL,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS platform_messages (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          admin_staff_id UUID NOT NULL,
          sender_id UUID NOT NULL,
          from_platform BOOLEAN NOT NULL,
          body TEXT NOT NULL,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await pool.query(`CREATE INDEX IF NOT EXISTS platform_messages_admin_idx ON platform_messages (admin_staff_id, created_at)`);
    })().catch((err) => {
      ensured = null;
      throw err;
    });
  }
  return ensured;
}

export const PLATFORM_SIGNATURE = "From the Varsitor platform team";
export const platformThreadKey = (adminStaffId) => `pm:${adminStaffId}`; // read marker for the institution admin
export const platformAdminThreadKey = (adminStaffId) => `pmp:${adminStaffId}`; // read marker for a platform admin

// Notices a person should see, newest first, shaped like the other announcements so the
// existing cards render them. isAdmin = institution admin / coordinator (staff only).
// Pass staffId or studentId so a newcomer is not shown notices sent before their
// account existed.
export async function platformNoticesFor({ isAdmin, staffId = null, studentId = null }) {
  await ensurePlatformNoticeSchema();
  const q = await pool.query(
    `SELECT id, audience, title, body, created_at FROM platform_announcements
     WHERE created_at > now() - interval '60 days' AND (audience = 'all' OR ($1::boolean AND audience = 'admins'))
       AND created_at >= COALESCE(
         (SELECT created_at FROM staff WHERE id = $2::uuid),
         (SELECT created_at FROM students WHERE id = $3::uuid),
         'epoch'::timestamptz)
     ORDER BY created_at DESC LIMIT 30`,
    [!!isAdmin, staffId, studentId]
  );
  // Ossevia pilot invitation: only for this student, only while they are invited and have not agreed.
  let pilotRows = [];
  if (studentId) {
    try {
      pilotRows = (await pool.query(
        `SELECT n.title, n.body, n.created_at, n.institution_id FROM medvr_pilot_notices n
           JOIN medvr_pilot_students ps ON ps.institution_id = n.institution_id AND ps.student_id = n.student_id
           JOIN institutions i ON i.id = n.institution_id
          WHERE n.student_id = $1 AND ps.status = 'invited' AND ps.consent_at IS NULL AND i.medvr_pilot_on`, [studentId])).rows;
    } catch { /* the table appears with the first invitation */ }
  }
  // The same invitation for a lecturer (2026-11-15).
  if (staffId) {
    try {
      pilotRows = pilotRows.concat((await pool.query(
        `SELECT pst.notice_title AS title, pst.notice_body AS body, pst.notice_at AS created_at, pst.institution_id FROM medvr_pilot_staff pst
           JOIN institutions i ON i.id = pst.institution_id
          WHERE pst.staff_id = $1 AND pst.status = 'invited' AND pst.consent_at IS NULL AND pst.notice_title IS NOT NULL AND i.medvr_pilot_on`, [staffId])).rows);
    } catch { /* the table appears with the first pilot */ }
  }
  const pilotNotices = pilotRows.map((r) => ({
    id: `pilot:${r.institution_id}`, title: r.title, body: r.body, created_at: r.created_at, scope: "platform", audience: "both",
    sender_role: "platform_admin", staff_id: null, signature: "The Ossevia team", target: "Ossevia pilot", posted_by: null,
  }));
  return [...pilotNotices, ...q.rows.map((r) => ({
    id: `platform:${r.id}`,
    title: r.title,
    body: r.body,
    created_at: r.created_at,
    scope: "platform",
    audience: r.audience === "admins" ? "staff" : "both",
    sender_role: "platform_admin",
    staff_id: null,
    signature: PLATFORM_SIGNATURE,
    target: "Varsitor platform",
    posted_by: null,
  }))].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}

// Merge platform notices into an already-sorted (newest first) list.
export function mergeNewestFirst(list, notices) {
  return [...notices, ...list].sort((a, b) => new Date(b.created_at) - new Date(a.created_at));
}
