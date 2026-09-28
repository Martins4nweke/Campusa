// @Mention forwarding for course chat (see DECISIONS.md "Course chat
// @mentions"). Confirmed with Uchay: course chat ONLY (not exam/session
// chat) — course chat is the one place a coordinator/co-lecturer/
// invigilator is naturally talking about a specific course's approval
// chain, so the recognized tags are exactly the roles in that chain
// scoped to THIS course: @HOD (the course's department head), @Dean
// (that department's faculty dean), @Registrar/@VC (institution-wide).
// @Accounts/@HeadOfAccounts are deliberately NOT recognized here — an
// Accounts office has no natural role in a course-level conversation.
//
// The core rule, same for every tag: a mention only ever forwards to a
// role the SENDER already has a real one-on-one staff DM channel to
// (lib/staffDm.js's canStaffDm) — never invents a new permission, never
// creates a group thread, and never lets someone fake a "such-and-such
// is aware" claim. An unresolvable mention (no department, no dean, no
// channel) just stays as plain text in the message with nothing forwarded.

import { pool } from "../db/pool.js";
import { canStaffDm, dmThreadKey } from "./staffDm.js";

// Word-boundary, case-insensitive — "@HODs" or an email-like
// "@hod.example.com" won't false-trigger.
const TAG_PATTERNS = [
  { role: "HOD", pattern: /@HOD\b/i },
  { role: "DEAN", pattern: /@DEAN\b/i },
  { role: "REGISTRAR_VC", pattern: /@REGISTRAR\b/i },
  { role: "REGISTRAR_VC", pattern: /@VC\b/i },
];

export function parseMentions(body) {
  const found = new Set();
  for (const { role, pattern } of TAG_PATTERNS) {
    if (pattern.test(body)) found.add(role);
  }
  return [...found];
}

async function resolveHod(course) {
  if (!course.department_id) return [];
  const dept = await pool.query("SELECT head_staff_id FROM departments WHERE id = $1", [course.department_id]);
  const headId = dept.rows[0]?.head_staff_id;
  return headId ? [headId] : [];
}

async function resolveDean(course) {
  if (!course.department_id) return [];
  const row = await pool.query(
    `SELECT f.dean_staff_id FROM departments d JOIN faculties f ON f.id = d.faculty_id WHERE d.id = $1`,
    [course.department_id]
  );
  const deanId = row.rows[0]?.dean_staff_id;
  return deanId ? [deanId] : [];
}

// Registrar/VC ambiguity (confirmed with Uchay): forward to whichever
// Registrar/VC the sender already has DM history with; if there's no
// prior conversation with any of them (including the common case of a
// first-ever mention), forward to every current Registrar/VC instead,
// so it still reaches someone rather than picking arbitrarily.
async function resolveRegistrarVc(institutionId, senderStaffId) {
  const holders = await pool.query(
    "SELECT id FROM staff WHERE institution_id = $1 AND (is_vc OR is_registrar)",
    [institutionId]
  );
  const holderIds = holders.rows.map((r) => r.id);
  if (holderIds.length === 0) return [];

  const withHistory = [];
  for (const holderId of holderIds) {
    const key = dmThreadKey(institutionId, senderStaffId, holderId);
    const existing = await pool.query(
      "SELECT 1 FROM staff_dm_messages WHERE institution_id = $1 AND thread_key = $2 LIMIT 1",
      [institutionId, key]
    );
    if (existing.rowCount > 0) withHistory.push(holderId);
  }
  return withHistory.length > 0 ? withHistory : holderIds;
}

// Forwards `body` into the sender's real staff DM thread with each
// resolved target that canStaffDm still actually allows (re-checked
// fresh here, never assumed — same "recompute every time" reasoning as
// the rest of staffDm.js, since Dean/HOD positions can change without
// re-login). Returns the list of {id, fullName, role} actually forwarded
// to, so the course-chat message can be marked with proof, not just the
// sender's own claim.
export async function forwardCourseMentions({ institutionId, course, senderStaff, body }) {
  const roles = parseMentions(body);
  if (roles.length === 0) return [];

  const forwarded = [];
  const seen = new Set(); // dedupe — the same person could be resolved by more than one tag (rare, but possible)
  for (const role of roles) {
    let candidateIds = [];
    if (role === "HOD") candidateIds = await resolveHod(course);
    else if (role === "DEAN") candidateIds = await resolveDean(course);
    else if (role === "REGISTRAR_VC") candidateIds = await resolveRegistrarVc(institutionId, senderStaff.staffId);

    for (const targetId of candidateIds) {
      if (targetId === senderStaff.staffId || seen.has(targetId)) continue;
      const allowed = await canStaffDm(institutionId, senderStaff, targetId);
      if (!allowed) continue;

      const targetRow = await pool.query("SELECT id, full_name FROM staff WHERE id = $1", [targetId]);
      const target = targetRow.rows[0];
      if (!target) continue;

      const key = dmThreadKey(institutionId, senderStaff.staffId, targetId);
      await pool.query(
        `INSERT INTO staff_dm_messages (institution_id, thread_key, sender_id, body)
         VALUES ($1, $2, $3, $4)`,
        [institutionId, key, senderStaff.staffId, `[Forwarded from course chat — ${course.code}] ${body}`]
      );
      seen.add(targetId);
      forwarded.push({ id: target.id, fullName: target.full_name, role });
    }
  }
  return forwarded;
}
