import { Router } from "express";
import { examRosterCourseIds, examRosterSql } from "../lib/subjectExam.js";
import { platformNoticesFor, platformThreadKey, platformAdminThreadKey } from "../lib/platformNotices.js";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { recomputeIntegrity } from "../lib/integrity.js";
import { loadMonitorableExam } from "../lib/courseAccess.js";
import { signedUrls, institutionAssets } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";
import { notifyExamChat } from "../lib/push.js";
import { computeInitialsBadge } from "../lib/initials.js";
import {
  markThreadRead,
  getLastReadMap,
  examChatThreadKey,
  sessionChatThreadKey,
  courseChatThreadKey,
  lectureChatThreadKey,
  officialTranscriptThreadKey,
  academicVerificationThreadKey,
} from "../lib/chatReads.js";
import { listStaffDmContacts, dmThreadKey } from "../lib/staffDm.js";
import { logoPath } from "./logo.js";
import { dueRemindersForStaff } from "../lib/reminders.js";
import { ensureReinstateSchema, reinstateSession } from "../lib/reinstate.js";
import { addTimeToSession, addTimeToExam } from "../lib/addTime.js";
import { STAFF_FEED_SQL, STAFF_READ_KEY } from "../lib/announcements.js";
import { staffActivityNotifications } from "./staffActivity.js";

export const staffRouter = Router();
staffRouter.use(requireStaff);

// University logo (2026-09-29) — read side for every staff page header
// (Brand.jsx), any role. Deliberately NOT under /institution-admin/assets
// (Institution-Coordinator-only) since every staff member, not just
// coordinators, needs to read this on every page. Upload/replace/remove
// stays coordinator-gated in institutionAdmin.js's ASSET_SLOTS.
staffRouter.get(
  "/staff/institution-logo",
  ah(async (req, res) => {
    const result = await pool.query("SELECT logo_key FROM institutions WHERE id = $1", [req.staff.institutionId]);
    const key = result.rows[0]?.logo_key;
    // Served by the platform itself (routes/logo.js) so browsers cache it.
    res.json({ url: null, path: logoPath(req.staff.institutionId, key) });
  })
);

// Monitoring/chat is visible to a course's coordinator AND anyone the
// coordinator explicitly invited, at either role (see lib/
// courseAccess.js). This list is scoped to that, not just "same
// institution" — a staff member who isn't on a course at all shouldn't
// even see it in a dropdown.
//
// `is_coordinator` is kept as-is (course-level: "am I this course's
// coordinator") for anything that genuinely needs that, e.g. course
// management UI. `can_edit` is the one the builder/grading pages should
// filter on — per co-teaching (see DECISIONS.md), that's "coordinator
// OR I created this specific exam" rather than "coordinator", since a
// co_lecturer's own exams need to show up there too, and another
// lecturer's shouldn't just because they're a co_lecturer on the same
// course.
staffRouter.get("/staff/exams", async (req, res) => {
  const rows = await pool.query(
    `SELECT e.*, (SELECT count(*) FROM exam_sessions s WHERE s.exam_id = e.id) AS joined_count,
            c.code AS course_code, c.title AS course_title,
            c.term AS course_term, cs.name AS course_session_name,
            (c.coordinator_id = $2) AS is_coordinator,
            (c.coordinator_id = $2 OR e.created_by = $2) AS can_edit
     FROM exams e
     JOIN courses c ON c.id = e.course_id
     LEFT JOIN academic_sessions cs ON cs.id = c.academic_session_id
     WHERE e.institution_id = $1
       AND (
         c.coordinator_id = $2
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2)
       )
     ORDER BY e.starts_at DESC`,
    [req.staff.institutionId, req.staff.staffId]
  );

  // Co-grading badge (e.g. "MN-UC-MO") — one combined tag per co_graded
  // exam naming every lecturer who has contributed at least one question
  // so far. Sole exams have exactly one author, so there's nothing to
  // badge; left null for those. See DECISIONS.md "Co-teaching: co-grading
  // badge".
  const coGradedIds = rows.rows.filter((e) => e.grading_mode === "co_graded").map((e) => e.id);
  const badgeByExam = {};
  if (coGradedIds.length) {
    const authors = await pool.query(
      `SELECT DISTINCT q.exam_id, ex.id AS staff_id, ex.full_name
       FROM questions q
       JOIN staff ex ON ex.id = q.created_by
       WHERE q.exam_id = ANY($1)`,
      [coGradedIds]
    );
    const byExam = new Map();
    for (const row of authors.rows) {
      if (!byExam.has(row.exam_id)) byExam.set(row.exam_id, []);
      byExam.get(row.exam_id).push({ id: row.staff_id, full_name: row.full_name });
    }
    for (const [examId, staff] of byExam) badgeByExam[examId] = computeInitialsBadge(staff);
  }

  // Co-invigilator chat unread badge (see DECISIONS.md "Chat unread
  // indicators") — one batched query for the newest message per exam,
  // one batched chat_reads lookup, compared in memory. Cheap even for a
  // long exam list since neither query is per-row.
  const reader = { kind: "staff", id: req.staff.staffId };
  const examIds = rows.rows.map((e) => e.id);
  let latestByExam = {};
  if (examIds.length) {
    const latest = await pool.query(
      `SELECT exam_id, max(created_at) AS latest FROM exam_chat_messages WHERE exam_id = ANY($1) GROUP BY exam_id`,
      [examIds]
    );
    for (const row of latest.rows) latestByExam[row.exam_id] = row.latest;
  }
  const lastReadByExam = await getLastReadMap(reader, examIds.map(examChatThreadKey));

  res.json({
    exams: rows.rows.map((e) => {
      const latest = latestByExam[e.id];
      const lastRead = lastReadByExam[examChatThreadKey(e.id)];
      const unreadChat = !!latest && (!lastRead || new Date(latest) > new Date(lastRead));
      return { ...e, co_grading_badge: badgeByExam[e.id] || null, unread_chat: unreadChat };
    }),
  });
});

// The monitoring wall's data: one row per rostered student, with session
// status, integrity/connection status, and the latest face + screen
// snapshot path — everything the tile grid needs in a single call so the
// dashboard can poll this on an interval instead of N+1-ing per tile.
staffRouter.get("/staff/exam/:examId/roster", ah(async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  await ensureReinstateSchema();
  const rows = await pool.query(
    `SELECT
       r.matric_number, r.full_name, r.email, r.extra_minutes,
       s.id AS session_id, s.status, s.integrity_status, s.connection_status,
       s.started_at, s.deadline_at, s.submitted_at,
       (SELECT count(*) FROM proctor_events pe WHERE pe.session_id = s.id AND pe.severity = 'flag' AND pe.status = 'open') AS open_flag_count,
       (SELECT count(*) FROM proctor_events pe WHERE pe.session_id = s.id AND pe.status = 'contested') AS contested_count,
       (SELECT count(*) FROM exam_reinstatements x WHERE x.session_id = s.id) AS reinstated_count,
       face.image_path AS face_snapshot, face.captured_at AS face_captured_at,
       screen.image_path AS screen_snapshot, screen.captured_at AS screen_captured_at
     FROM ${examRosterSql("$3")} r
     LEFT JOIN exam_sessions s ON s.exam_id = $1
       AND s.student_id = (SELECT id FROM students st WHERE st.institution_id = $2 AND st.matric_number = r.matric_number)
     LEFT JOIN LATERAL (
       SELECT image_path, captured_at FROM proctor_snapshots
       WHERE session_id = s.id AND kind = 'face' AND purged_at IS NULL
       ORDER BY captured_at DESC LIMIT 1
     ) face ON true
     LEFT JOIN LATERAL (
       SELECT image_path, captured_at FROM proctor_snapshots
       WHERE session_id = s.id AND kind = 'screen' AND purged_at IS NULL
       ORDER BY captured_at DESC LIMIT 1
     ) screen ON true
     -- Archived roster entries (see DECISIONS.md "Course roster:
     -- removing a student") drop off this live-monitoring tile grid
     -- UNLESS they actually have a session for this exam — an archived
     -- student who never showed up shouldn't leave a permanent "not
     -- started" tile behind, but one who did sit it (then got archived
     -- afterward) should stay visible like everyone else being watched.
     WHERE (r.archived_at IS NULL OR s.id IS NOT NULL)
     ORDER BY r.full_name`,
    [req.params.examId, req.staff.institutionId, await examRosterCourseIds(exam.course_id)]
  );

  // face_snapshot/screen_snapshot are Supabase Storage keys (private
  // bucket — see lib/storage.js), not directly loadable URLs. Sign them
  // in one batch call and hand the dashboard *_url fields to render;
  // the raw keys stay on the row too, harmlessly, for debugging.
  const keys = rows.rows.flatMap((r) => [r.face_snapshot, r.screen_snapshot]).filter(Boolean);
  let urlMap = {};
  try {
    urlMap = await signedUrls(keys);
  } catch (err) {
    // Storage misconfigured (or keys.length was 0 and this never even
    // reached Supabase — signedUrls short-circuits that case). Don't
    // fail the whole roster over it: the dashboard just shows "no
    // snapshot yet" for every tile, same as a session with no snapshots
    // at all, rather than a 500. Logged so it's not silently invisible.
    console.error("Failed to sign proctor snapshot URLs for roster:", err.message);
  }
  // Student↔invigilator chat unread badge (see DECISIONS.md "Chat unread
  // indicators") — same batched-latest + batched-last-read shape as the
  // exams-list badge above, keyed by session_id instead of exam_id. A
  // tile with no session yet (student hasn't started) has no chat and
  // is simply never flagged.
  const sessionIds = rows.rows.map((r) => r.session_id).filter(Boolean);
  let latestBySession = {};
  if (sessionIds.length) {
    const latest = await pool.query(
      `SELECT session_id, max(created_at) AS latest FROM exam_session_chat_messages WHERE session_id = ANY($1) GROUP BY session_id`,
      [sessionIds]
    );
    for (const row of latest.rows) latestBySession[row.session_id] = row.latest;
  }
  const reader = { kind: "staff", id: req.staff.staffId };
  const lastReadBySession = await getLastReadMap(reader, sessionIds.map(sessionChatThreadKey));

  const roster = rows.rows.map((r) => {
    const latest = r.session_id ? latestBySession[r.session_id] : null;
    const lastRead = r.session_id ? lastReadBySession[sessionChatThreadKey(r.session_id)] : null;
    const unreadSessionChat = !!latest && (!lastRead || new Date(latest) > new Date(lastRead));
    return {
      ...r,
      face_snapshot_url: r.face_snapshot ? urlMap[r.face_snapshot] || null : null,
      screen_snapshot_url: r.screen_snapshot ? urlMap[r.screen_snapshot] || null : null,
      unread_session_chat: unreadSessionChat,
    };
  });

  res.json({ exam, roster });
}));

staffRouter.get("/staff/exam/:examId/events", async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const rows = await pool.query(
    `SELECT pe.*, r.full_name, r.matric_number, snap.image_path AS clip_path, snap.kind AS clip_kind
     FROM proctor_events pe
     JOIN exam_sessions s ON s.id = pe.session_id
     JOIN students st ON st.id = s.student_id
     JOIN ${examRosterSql("$2")} r ON r.matric_number = st.matric_number
     LEFT JOIN proctor_snapshots snap ON snap.id = pe.snapshot_id
     -- 'info' events are filtered out as noise (e.g. mic_silent) EXCEPT
     -- exam_submitted, which is 'info' on purpose (never affects integrity)
     -- but is exactly the kind of thing this feed exists to alert on —
     -- see DECISIONS.md "Invigilator alert on student submission".
     -- detector_status/device_detected_brief added 2026-09-25 (see
     -- DECISIONS.md "Phone detection: diagnostic events made visible") —
     -- these were built as 'info' events specifically so a coordinator
     -- could check whether a detector ever loaded/ran, but were never
     -- actually surfaced anywhere, making the diagnostic logging useless
     -- in practice. Fixed here rather than left invisible.
     WHERE s.exam_id = $1 AND (pe.severity != 'info' OR pe.event_type IN ('exam_submitted', 'exam_reinstated', 'time_added', 'chat_message', 'break_approved', 'break_ended'))
       -- detector_status / device_detected_brief are diagnostics ("gaze detector: loaded"
       -- and the like). They are still recorded, but no longer shown in the alert feed:
       -- invigilators only want actionable alerts.
     ORDER BY pe.occurred_at DESC
     LIMIT 200`,
    [req.params.examId, await examRosterCourseIds(exam.course_id)]
  );

  // Same signed-URL pattern as the face/screen tiles above — clip_path is
  // a private-bucket storage key, never handed to the client directly
  // (see DECISIONS.md "Proctoring: voice detection", Stage 4).
  const clipKeys = rows.rows.map((r) => r.clip_path).filter(Boolean);
  let clipUrlMap = {};
  if (clipKeys.length) {
    try {
      clipUrlMap = await signedUrls(clipKeys);
    } catch {
      // Storage not configured / unreachable — events still list, just
      // without a playable clip link, rather than failing the whole feed.
    }
  }
  const events = rows.rows.map((r) => ({
    ...r,
    clip_url: r.clip_path ? clipUrlMap[r.clip_path] || null : null,
    // 'audio' = a voice clip (playable); 'face'/'screen' = a still image.
    clip_kind: r.clip_kind || null,
  }));

  res.json({ events });
});

// Reinstate an auto-submitted exam (lib/reinstate.js). Open to everyone who can monitor
// the exam, for any reason, with a written reason that is kept as an audit record.
staffRouter.post("/staff/session/:sessionId/reinstate", ah(async (req, res) => {
  const sess = await pool.query(`SELECT id, exam_id FROM exam_sessions WHERE id = $1`, [req.params.sessionId]);
  const row = sess.rows[0];
  const exam = row && (await loadMonitorableExam(row.exam_id, req.staff));
  if (!exam) return res.status(404).json({ error: "Session not found" });
  const out = await reinstateSession(row.id, req.staff, {
    reason: req.body?.reason,
    extraMinutes: req.body?.extraMinutes,
    resetStrikes: req.body?.resetStrikes !== false,
  });
  if (out.error) return res.status(out.status || 400).json({ error: out.error });
  res.json({ session: out.session });
}));

// Add time during an exam: one student, or everyone sitting it (lib/addTime.js).
staffRouter.post("/staff/session/:sessionId/add-time", ah(async (req, res) => {
  const sess = await pool.query(`SELECT id, exam_id FROM exam_sessions WHERE id = $1`, [req.params.sessionId]);
  const row = sess.rows[0];
  const exam = row && (await loadMonitorableExam(row.exam_id, req.staff));
  if (!exam) return res.status(404).json({ error: "Session not found" });
  const out = await addTimeToSession(row.id, req.staff, { minutes: req.body?.minutes, reason: req.body?.reason });
  if (out.error) return res.status(out.status || 400).json({ error: out.error });
  res.json(out.result);
}));

staffRouter.post("/staff/exam/:examId/add-time", ah(async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });
  const out = await addTimeToExam(exam, req.staff, { minutes: req.body?.minutes, reason: req.body?.reason });
  if (out.error) return res.status(out.status || 400).json({ error: out.error });
  res.json(out.result);
}));

// Who reinstated an exam, when and why (the permanent audit record).
staffRouter.get("/staff/session/:sessionId/reinstatements", ah(async (req, res) => {
  const sess = await pool.query(`SELECT id, exam_id FROM exam_sessions WHERE id = $1`, [req.params.sessionId]);
  const row = sess.rows[0];
  const exam = row && (await loadMonitorableExam(row.exam_id, req.staff));
  if (!exam) return res.status(404).json({ error: "Session not found" });
  await ensureReinstateSchema();
  const r = await pool.query(`SELECT * FROM exam_reinstatements WHERE session_id = $1 ORDER BY created_at DESC`, [row.id]);
  res.json({ reinstatements: r.rows });
}));

// Resolving a contest is the staff action the appeals data model was
// built for. Accepting it clears the flag from the integrity count;
// rejecting it leaves the flag counted but marks the appeal as heard
// rather than silently ignored. Either way, integrity_status is
// recomputed afterward — accepting a dispute can pull a session back
// from 'flagged' to 'watch' or 'clean'.
staffRouter.post("/staff/event/:eventId/resolve", async (req, res) => {
  const { resolution, note } = req.body; // resolution: 'accepted' | 'rejected'
  if (!["accepted", "rejected"].includes(resolution)) {
    return res.status(400).json({ error: "resolution must be 'accepted' or 'rejected'" });
  }

  // Resolving a flag is a monitoring action, not an edit one — open to
  // the course's coordinator AND its co-invigilators (see
  // lib/courseAccess.js), same tier as the roster/events/chat routes.
  const eventRes = await pool.query(
    `SELECT pe.* FROM proctor_events pe
     JOIN exam_sessions s ON s.id = pe.session_id
     JOIN exams e ON e.id = s.exam_id
     JOIN courses c ON c.id = e.course_id
     WHERE pe.id = $1 AND e.institution_id = $2
       AND (
         c.coordinator_id = $3
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $3)
       )`,
    [req.params.eventId, req.staff.institutionId, req.staff.staffId]
  );
  if (eventRes.rowCount === 0) return res.status(404).json({ error: "Event not found" });
  const event = eventRes.rows[0];

  const updated = await pool.query(
    `UPDATE proctor_events
     SET status = 'resolved', resolution = $1, resolved_at = now(), resolved_by = $2,
         contest_note = coalesce($3, contest_note)
     WHERE id = $4 RETURNING *`,
    [resolution, req.staff.staffId, note || null, req.params.eventId]
  );

  // An accepted appeal stops counting toward integrity_status; a
  // rejected one still counts, it's just no longer "unexplained."
  const session = await recomputeIntegrity(event.session_id);

  res.json({ event: updated.rows[0], session });
});

// ---- Co-invigilator chat, per exam sitting -----------------------------
// Scoped exactly like the monitoring routes above (coordinator + this
// course's invited co-invigilators) — chat about a sitting is part of
// watching it, not a separate permission. Polled by the client on the
// same kind of interval as the roster/events feeds (see DECISIONS.md);
// no WebSocket channel needed for this to feel responsive enough for
// two people typing during an exam.
staffRouter.get("/staff/exam/:examId/chat", async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const rows = await pool.query(
    `SELECT m.id, m.body, m.created_at, m.staff_id, ex.full_name AS staff_name
     FROM exam_chat_messages m
     JOIN staff ex ON ex.id = m.staff_id
     WHERE m.exam_id = $1
     ORDER BY m.created_at ASC
     LIMIT 300`,
    [exam.id]
  );
  // Fetching this thread IS viewing it (see lib/chatReads.js) — no
  // separate "mark read" call from the client.
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, examChatThreadKey(exam.id));
  res.json({ messages: rows.rows });
});

staffRouter.post("/staff/exam/:examId/chat", async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.staff);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const body = (req.body?.body || "").trim();
  if (!body) return res.status(400).json({ error: "Message body is required." });
  if (body.length > 2000) return res.status(400).json({ error: "Message is too long (2000 characters max)." });

  // The JWT payload only carries id/institutionId/email (see lib/auth.js),
  // not full_name, so the insert is joined back to staff the same
  // way the GET above does rather than trusting anything off the token.
  const inserted = await pool.query(
    `INSERT INTO exam_chat_messages (exam_id, staff_id, body)
     VALUES ($1,$2,$3)
     RETURNING id, body, created_at, staff_id,
       (SELECT full_name FROM staff WHERE id = $2) AS staff_name`,
    [exam.id, req.staff.staffId, body]
  );
  notifyExamChat(exam.id, req.staff.staffId, body); // phone alert for the other lecturers and invigilators
  // Sending is also viewing, up to this point (see DECISIONS.md
  // "Notifications: mark-read on send").
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, examChatThreadKey(exam.id));
  res.status(201).json({ message: inserted.rows[0] });
});

// Student↔invigilator chat for one specific sitting (see DECISIONS.md
// "Student-invigilator chat") — distinct from the exam-wide co-invigilator
// chat above. Permission is the session's own exam's monitor access
// (same loadMonitorableExam check everywhere else in this file), not a
// separate grant — resolved via the session row itself since the client
// only has a sessionId, not the exam it belongs to.
async function loadMonitorableSession(sessionId, staff) {
  const sessRes = await pool.query("SELECT id, exam_id FROM exam_sessions WHERE id = $1", [sessionId]);
  if (sessRes.rowCount === 0) return null;
  const exam = await loadMonitorableExam(sessRes.rows[0].exam_id, staff);
  if (!exam) return null;
  return { sessionId, exam };
}

staffRouter.get("/staff/session/:sessionId/chat", ah(async (req, res) => {
  const ctx = await loadMonitorableSession(req.params.sessionId, req.staff);
  if (!ctx) return res.status(404).json({ error: "Session not found" });

  const rows = await pool.query(
    `SELECT m.id, m.body, m.created_at, m.sender_kind, m.staff_id, ex.full_name AS staff_name
     FROM exam_session_chat_messages m
     LEFT JOIN staff ex ON ex.id = m.staff_id
     WHERE m.session_id = $1
     ORDER BY m.created_at`,
    [req.params.sessionId]
  );
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, sessionChatThreadKey(req.params.sessionId));
  res.json({ messages: rows.rows });
}));

staffRouter.post("/staff/session/:sessionId/chat", ah(async (req, res) => {
  const ctx = await loadMonitorableSession(req.params.sessionId, req.staff);
  if (!ctx) return res.status(404).json({ error: "Session not found" });

  const body = (req.body?.body || "").trim();
  if (!body) return res.status(400).json({ error: "Message body is required." });
  if (body.length > 2000) return res.status(400).json({ error: "Message is too long (2000 characters max)." });

  const inserted = await pool.query(
    `INSERT INTO exam_session_chat_messages (session_id, sender_kind, staff_id, body)
     VALUES ($1, 'staff', $2, $3)
     RETURNING id, body, created_at, sender_kind, staff_id,
       (SELECT full_name FROM staff WHERE id = $2) AS staff_name`,
    [req.params.sessionId, req.staff.staffId, body]
  );
  // Sending is also viewing, up to this point (see DECISIONS.md
  // "Notifications: mark-read on send").
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, sessionChatThreadKey(req.params.sessionId));
  res.status(201).json({ message: inserted.rows[0] });
}));

// =====================================================================
// Cross-app unread notifications (see DECISIONS.md "Notifications:
// cross-app unread bell") — one bell shown on every staff dashboard
// (StaffNav), rather than only ever seeing "you have a new message"
// while you happen to already be on that one page's own unread dot.
// Pulls together every chat surface staff can be a party to — staff DMs,
// course chat, exam co-invigilator chat, exam-session (student)
// chat, and lecture chat — reusing exactly the same latest-message vs.
// chat_reads comparison each of those pages already does for its own
// inline dot, just aggregated across all of them and with enough
// context to link straight back to the right chat.
//
// Deliberately polled by the client on a short interval rather than
// pushed — every other "live" surface in this app (chat itself, the
// monitoring roster, the alert feed) already works this way, so this
// stays consistent rather than introducing the one WebSocket-pushed
// exception.
staffRouter.get("/staff/notifications", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const reader = { kind: "staff", id: staffId };
  const notifications = [];

  // --- Staff DMs ---------------------------------------------------
  const contacts = await listStaffDmContacts(institutionId, req.staff);
  if (contacts.length) {
    const threadKeys = contacts.map((c) => dmThreadKey(institutionId, staffId, c.id));
    const latest = await pool.query(
      `SELECT DISTINCT ON (thread_key) thread_key, body, created_at
       FROM staff_dm_messages WHERE thread_key = ANY($1)
       ORDER BY thread_key, created_at DESC`,
      [threadKeys]
    );
    const latestByThread = {};
    for (const row of latest.rows) latestByThread[row.thread_key] = row;
    const lastReadByThread = await getLastReadMap(reader, threadKeys);
    for (const c of contacts) {
      const threadKey = dmThreadKey(institutionId, staffId, c.id);
      const msg = latestByThread[threadKey];
      const lastRead = lastReadByThread[threadKey];
      if (msg && (!lastRead || new Date(msg.created_at) > new Date(lastRead))) {
        notifications.push({
          type: "dm",
          key: threadKey,
          title: c.fullName,
          preview: msg.body,
          at: msg.created_at,
          link: `/staff/messages?contact=${c.id}`,
        });
      }
    }
  }

  // --- Student messages ----------------------------------------------
  const studentThreads = await pool.query(
    `SELECT DISTINCT ON (m.student_id) m.student_id, m.body, m.created_at, st.full_name
     FROM student_staff_messages m JOIN students st ON st.id = m.student_id
     WHERE m.institution_id = $1 AND m.staff_id = $2 AND m.sender_kind = 'student'
     ORDER BY m.student_id, m.created_at DESC LIMIT 100`,
    [institutionId, staffId]
  );
  if (studentThreads.rowCount) {
    const studentKeys = studentThreads.rows.map((r) => `sdm:${r.student_id}:${staffId}`);
    const studentLastRead = await getLastReadMap(reader, studentKeys);
    for (const r of studentThreads.rows) {
      const key = `sdm:${r.student_id}:${staffId}`;
      if (!studentLastRead[key] || new Date(r.created_at) > new Date(studentLastRead[key])) {
        notifications.push({
          type: "student_dm",
          key,
          title: r.full_name,
          preview: r.body,
          at: r.created_at,
          link: `/staff/messages?student=${r.student_id}`,
        });
      }
    }
  }

  // --- Announcements to staff (faculty / university-wide) -----------
  const staffAnnRead = (await getLastReadMap(reader, [STAFF_READ_KEY]))[STAFF_READ_KEY] || null;
  const staffAnn = await pool.query(
    `SELECT feed.id, feed.title, feed.signature, feed.created_at FROM (${STAFF_FEED_SQL}) feed
     WHERE feed.created_at > COALESCE($3::timestamptz, 'epoch'::timestamptz)
       AND feed.staff_id IS DISTINCT FROM $2
     ORDER BY feed.created_at DESC LIMIT 10`,
    [institutionId, staffId, staffAnnRead]
  );
  for (const a of staffAnn.rows) {
    notifications.push({
      type: "announcement",
      key: `announcement:${a.id}`,
      title: a.signature,
      preview: a.title,
      at: a.created_at,
      link: "/staff/announcements",
    });
  }
  // Platform-wide notices, and messages between the platform admin and institution admins.
  try {
    const platformNotices = await platformNoticesFor({ isAdmin: !!req.staff.isInstitutionCoordinator, staffId });
    for (const a of platformNotices) {
      if (staffAnnRead && new Date(a.created_at) <= new Date(staffAnnRead)) continue;
      notifications.push({
        type: "announcement",
        key: `announcement:${a.id}`,
        title: a.signature,
        preview: a.title,
        at: a.created_at,
        link: "/staff/announcements",
      });
    }
    if (req.staff.isInstitutionCoordinator) {
      const pm = await pool.query(
        "SELECT body, created_at FROM platform_messages WHERE admin_staff_id = $1 AND from_platform ORDER BY created_at DESC LIMIT 1",
        [staffId]
      );
      const lr = (await getLastReadMap(reader, [platformThreadKey(staffId)]))[platformThreadKey(staffId)];
      if (pm.rows[0] && (!lr || new Date(pm.rows[0].created_at) > new Date(lr))) {
        notifications.push({ type: "dm", key: platformThreadKey(staffId), title: "Platform admin", preview: pm.rows[0].body, at: pm.rows[0].created_at, link: "/staff/messages?platform=1" });
      }
    }
    if (req.staff.isPlatformAdmin) {
      const inbound = await pool.query(
        `SELECT DISTINCT ON (m.admin_staff_id) m.admin_staff_id, m.body, m.created_at, m.from_platform, s.full_name, i.short_name
         FROM platform_messages m JOIN staff s ON s.id = m.admin_staff_id JOIN institutions i ON i.id = s.institution_id
         ORDER BY m.admin_staff_id, m.created_at DESC LIMIT 100`
      );
      const reads = await getLastReadMap(reader, inbound.rows.map((r) => platformAdminThreadKey(r.admin_staff_id)));
      for (const r of inbound.rows) {
        const lr = reads[platformAdminThreadKey(r.admin_staff_id)];
        if (!r.from_platform && (!lr || new Date(r.created_at) > new Date(lr))) {
          notifications.push({ type: "dm", key: platformAdminThreadKey(r.admin_staff_id), title: `${r.full_name} (${r.short_name})`, preview: r.body, at: r.created_at, link: "/platform-admin?tab=messages" });
        }
      }
    }
  } catch (err) {
    console.error("platform notices for the bell failed:", err.message);
  }

  // --- Course chat ---------------------------------------------------
  const courses = await pool.query(
    `SELECT c.id, c.code, c.title FROM courses c
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.staff_id = $2
     WHERE c.institution_id = $1 AND (c.coordinator_id = $2 OR ci.staff_id = $2)`,
    [institutionId, staffId]
  );
  if (courses.rowCount) {
    const courseIds = courses.rows.map((c) => c.id);
    const latest = await pool.query(
      `SELECT DISTINCT ON (m.course_id) m.course_id, m.body, m.created_at, ex.full_name AS sender_name
       FROM course_chat_messages m JOIN staff ex ON ex.id = m.staff_id
       WHERE m.course_id = ANY($1) ORDER BY m.course_id, m.created_at DESC`,
      [courseIds]
    );
    const latestByCourse = {};
    for (const row of latest.rows) latestByCourse[row.course_id] = row;
    const lastReadByCourse = await getLastReadMap(reader, courseIds.map(courseChatThreadKey));
    for (const c of courses.rows) {
      const msg = latestByCourse[c.id];
      const lastRead = lastReadByCourse[courseChatThreadKey(c.id)];
      if (msg && (!lastRead || new Date(msg.created_at) > new Date(lastRead))) {
        notifications.push({
          type: "course",
          key: courseChatThreadKey(c.id),
          title: `${c.code} — ${msg.sender_name}`,
          preview: msg.body,
          at: msg.created_at,
          link: `/staff/courses?courseChat=${c.id}`,
        });
      }
    }
  }

  // --- Exam co-invigilator chat ---------------------------------------
  const exams = await pool.query(
    `SELECT e.id, e.code, e.title FROM exams e
     JOIN courses c ON c.id = e.course_id
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.staff_id = $2
     WHERE e.institution_id = $1 AND (c.coordinator_id = $2 OR ci.staff_id = $2)`,
    [institutionId, staffId]
  );
  if (exams.rowCount) {
    const examIds = exams.rows.map((e) => e.id);
    const latest = await pool.query(
      `SELECT DISTINCT ON (m.exam_id) m.exam_id, m.body, m.created_at, ex.full_name AS sender_name
       FROM exam_chat_messages m JOIN staff ex ON ex.id = m.staff_id
       WHERE m.exam_id = ANY($1) ORDER BY m.exam_id, m.created_at DESC`,
      [examIds]
    );
    const latestByExam = {};
    for (const row of latest.rows) latestByExam[row.exam_id] = row;
    const lastReadByExam = await getLastReadMap(reader, examIds.map(examChatThreadKey));
    for (const e of exams.rows) {
      const msg = latestByExam[e.id];
      const lastRead = lastReadByExam[examChatThreadKey(e.id)];
      if (msg && (!lastRead || new Date(msg.created_at) > new Date(lastRead))) {
        notifications.push({
          type: "exam",
          key: examChatThreadKey(e.id),
          title: `${e.code} — ${msg.sender_name}`,
          preview: msg.body,
          at: msg.created_at,
          link: `/staff?examChat=${e.id}`,
        });
      }
    }

    // --- Break requests waiting for an answer (students in an exam) ----
    try {
      const pending = await pool.query(
        `SELECT b.id, b.minutes, b.requested_at, s.id AS session_id, s.exam_id, st.full_name AS student_name
         FROM exam_breaks b
         JOIN exam_sessions s ON s.id = b.session_id
         JOIN students st ON st.id = s.student_id
         WHERE s.exam_id = ANY($1) AND b.status = 'pending' AND s.status = 'in_progress'
           AND b.requested_at > now() - interval '12 hours'
         ORDER BY b.requested_at`,
        [examIds]
      );
      for (const b of pending.rows) {
        const e = exams.rows.find((x) => x.id === b.exam_id);
        notifications.push({
          type: "break",
          key: `break:${b.id}`,
          title: `${e ? e.code : "Exam"} — ${b.student_name}`,
          preview: `Asking for a ${b.minutes}-minute break`,
          at: b.requested_at,
          link: `/staff?examChat=${b.exam_id}&sessionChat=${b.session_id}`,
        });
      }
    } catch (err) {
      console.error("break requests for the bell failed:", err.message);
    }

    // --- Exam-session (student) chat, scoped to those same exams ------
    const sessions = await pool.query(
      `SELECT s.id, s.exam_id, e.code AS exam_code, st.full_name AS student_name
       FROM exam_sessions s
       JOIN exams e ON e.id = s.exam_id
       JOIN students st ON st.id = s.student_id
       WHERE s.exam_id = ANY($1)`,
      [examIds]
    );
    if (sessions.rowCount) {
      const sessionIds = sessions.rows.map((s) => s.id);
      const latest = await pool.query(
        `SELECT DISTINCT ON (session_id) session_id, body, created_at
         FROM exam_session_chat_messages WHERE session_id = ANY($1)
         ORDER BY session_id, created_at DESC`,
        [sessionIds]
      );
      const latestBySession = {};
      for (const row of latest.rows) latestBySession[row.session_id] = row;
      const lastReadBySession = await getLastReadMap(reader, sessionIds.map(sessionChatThreadKey));
      for (const s of sessions.rows) {
        const msg = latestBySession[s.id];
        const lastRead = lastReadBySession[sessionChatThreadKey(s.id)];
        if (msg && (!lastRead || new Date(msg.created_at) > new Date(lastRead))) {
          notifications.push({
            type: "session",
            key: sessionChatThreadKey(s.id),
            title: `${s.exam_code} — ${s.student_name}`,
            preview: msg.body,
            at: msg.created_at,
            link: `/staff?examChat=${s.exam_id}&sessionChat=${s.id}`,
          });
        }
      }
    }
  }

  // --- Lecture chat ---------------------------------------------------
  const lectures = await pool.query(
    `SELECT l.id, l.title, c.code AS course_code FROM lectures l
     JOIN courses c ON c.id = l.course_id
     LEFT JOIN course_invigilators ci ON ci.course_id = c.id AND ci.staff_id = $2
     WHERE l.institution_id = $1 AND (c.coordinator_id = $2 OR ci.staff_id = $2)`,
    [institutionId, staffId]
  );
  if (lectures.rowCount) {
    const lectureIds = lectures.rows.map((l) => l.id);
    const latest = await pool.query(
      `SELECT DISTINCT ON (lecture_id) lecture_id, body, sender_name, created_at
       FROM lecture_chat_messages WHERE lecture_id = ANY($1)
       ORDER BY lecture_id, created_at DESC`,
      [lectureIds]
    );
    const latestByLecture = {};
    for (const row of latest.rows) latestByLecture[row.lecture_id] = row;
    const lastReadByLecture = await getLastReadMap(reader, lectureIds.map(lectureChatThreadKey));
    for (const l of lectures.rows) {
      const msg = latestByLecture[l.id];
      const lastRead = lastReadByLecture[lectureChatThreadKey(l.id)];
      if (msg && (!lastRead || new Date(msg.created_at) > new Date(lastRead))) {
        notifications.push({
          type: "lecture",
          key: lectureChatThreadKey(l.id),
          title: `${l.course_code} — ${msg.sender_name}`,
          preview: msg.body,
          at: msg.created_at,
          link: `/staff/classroom/live/${l.id}`,
        });
      }
    }
  }

  // --- Official transcript / Academic verification requests -----------
  // Not real chat threads — reused purely for "has this staff member
  // seen this request yet" bookkeeping (see chatReads.js's comment on
  // these two thread-key helpers). Accounts is notified when a new
  // request needs payment confirmed; Registrar/VC when one is confirmed
  // and needs sending. Exams & Records can also review Official
  // transcript requests, but per the explicit decision only Accounts
  // and Registrar/VC get notified — not Exams & Records.
  if (req.staff.isAccounts) {
    const [otr, avr] = await Promise.all([
      pool.query(
        `SELECT id, destination_org_name, requested_at FROM official_transcript_requests
         WHERE institution_id = $1 AND status = 'pending_payment'`,
        [institutionId]
      ),
      pool.query(
        `SELECT id, destination_org_name, requested_at FROM academic_verification_requests
         WHERE institution_id = $1 AND status = 'pending_payment'`,
        [institutionId]
      ),
    ]);
    const keys = [
      ...otr.rows.map((r) => officialTranscriptThreadKey(r.id)),
      ...avr.rows.map((r) => academicVerificationThreadKey(r.id)),
    ];
    const lastReadByKey = await getLastReadMap(reader, keys);
    for (const r of otr.rows) {
      const key = officialTranscriptThreadKey(r.id);
      const lastRead = lastReadByKey[key];
      if (!lastRead || new Date(r.requested_at) > new Date(lastRead)) {
        notifications.push({
          type: "official_transcript",
          key,
          title: "Official transcript request",
          preview: `${r.destination_org_name} — awaiting payment confirmation`,
          at: r.requested_at,
          link: "/staff/accounts",
        });
      }
    }
    for (const r of avr.rows) {
      const key = academicVerificationThreadKey(r.id);
      const lastRead = lastReadByKey[key];
      if (!lastRead || new Date(r.requested_at) > new Date(lastRead)) {
        notifications.push({
          type: "academic_verification",
          key,
          title: "Academic verification request",
          preview: `${r.destination_org_name} — awaiting payment confirmation`,
          at: r.requested_at,
          link: "/staff/accounts",
        });
      }
    }
  }

  if (req.staff.isVc || req.staff.isRegistrar) {
    const [otr, avr] = await Promise.all([
      pool.query(
        `SELECT id, destination_org_name, payment_confirmed_at FROM official_transcript_requests
         WHERE institution_id = $1 AND status = 'payment_confirmed'`,
        [institutionId]
      ),
      pool.query(
        `SELECT id, destination_org_name, payment_confirmed_at FROM academic_verification_requests
         WHERE institution_id = $1 AND status = 'payment_confirmed'`,
        [institutionId]
      ),
    ]);
    const keys = [
      ...otr.rows.map((r) => officialTranscriptThreadKey(r.id)),
      ...avr.rows.map((r) => academicVerificationThreadKey(r.id)),
    ];
    const lastReadByKey = await getLastReadMap(reader, keys);
    for (const r of otr.rows) {
      const key = officialTranscriptThreadKey(r.id);
      const lastRead = lastReadByKey[key];
      if (!lastRead || new Date(r.payment_confirmed_at) > new Date(lastRead)) {
        notifications.push({
          type: "official_transcript",
          key,
          title: "Official transcript ready to send",
          preview: `${r.destination_org_name} — payment confirmed`,
          at: r.payment_confirmed_at,
          link: "/staff/registrar",
        });
      }
    }
    for (const r of avr.rows) {
      const key = academicVerificationThreadKey(r.id);
      const lastRead = lastReadByKey[key];
      if (!lastRead || new Date(r.payment_confirmed_at) > new Date(lastRead)) {
        notifications.push({
          type: "academic_verification",
          key,
          title: "Academic verification ready to send",
          preview: `${r.destination_org_name} — payment confirmed`,
          at: r.payment_confirmed_at,
          link: "/staff/registrar",
        });
      }
    }
  }

  // Files colleagues uploaded to my department's shared documents in the last 3 days
  // (the bell hides one once it is opened, remembered on this device).
  try {
    const docs = await pool.query(
      `SELECT dd.id, dd.file_name, dd.uploaded_at, up.full_name AS uploader, d.name AS department_name
       FROM department_documents dd
       JOIN staff me ON me.id = $2 AND me.department_id = dd.department_id AND me.institution_id = dd.institution_id
       JOIN departments d ON d.id = dd.department_id
       LEFT JOIN staff up ON up.id = dd.uploaded_by
       WHERE dd.institution_id = $1
         AND dd.uploaded_by IS DISTINCT FROM $2
         AND dd.uploaded_at > now() - interval '3 days'
       ORDER BY dd.uploaded_at DESC LIMIT 10`,
      [institutionId, staffId]
    );
    for (const r of docs.rows) {
      notifications.push({
        key: `deptdoc-${r.id}`,
        type: "department_document",
        title: `New file in ${r.department_name}`,
        preview: `${r.uploader || "A colleague"} uploaded ${r.file_name}`,
        at: r.uploaded_at,
        link: "/staff/department-documents",
      });
    }
  } catch (err) {
    console.error("Department document notifications skipped:", err.message);
  }

  // Lectures and exams/quizzes in departments I head (or, as Dean, in my faculty) from the last 24 hours
  // (routes/staffActivity.js). Each leaves the bell once opened.
  try {
    notifications.push(...(await staffActivityNotifications(req.staff)));
  } catch (err) {
    console.error("Staff activity notifications skipped:", err.message);
  }

  // Course reminders that came due in the last 24 hours (the bell hides one once it is opened).
  try {
    for (const r of await dueRemindersForStaff(req.staff)) {
      notifications.push({ key: `reminder-${r.id}`, type: "reminder", title: `Reminder: ${r.code}`, preview: r.message, at: r.remind_at, link: "/staff/classroom" });
    }
  } catch (err) {
    console.error("Reminder notifications skipped:", err.message);
  }
  notifications.sort((a, b) => new Date(b.at) - new Date(a.at));
  res.json({ notifications, count: notifications.length });
}));
