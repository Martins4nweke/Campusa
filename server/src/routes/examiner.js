import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireExaminer } from "../lib/auth.js";
import { recomputeIntegrity } from "../lib/integrity.js";
import { loadMonitorableExam } from "../lib/courseAccess.js";
import { signedUrls } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";
import { computeInitialsBadge } from "../lib/initials.js";

export const examinerRouter = Router();
examinerRouter.use(requireExaminer);

// Monitoring/chat is visible to a course's coordinator AND anyone the
// coordinator explicitly invited, at either role (see lib/
// courseAccess.js). This list is scoped to that, not just "same
// institution" — an examiner who isn't on a course at all shouldn't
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
examinerRouter.get("/examiner/exams", async (req, res) => {
  const rows = await pool.query(
    `SELECT e.*, (SELECT count(*) FROM exam_sessions s WHERE s.exam_id = e.id) AS joined_count,
            c.code AS course_code, c.title AS course_title,
            (c.coordinator_id = $2) AS is_coordinator,
            (c.coordinator_id = $2 OR e.created_by = $2) AS can_edit
     FROM exams e
     JOIN courses c ON c.id = e.course_id
     WHERE e.institution_id = $1
       AND (
         c.coordinator_id = $2
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.examiner_id = $2)
       )
     ORDER BY e.starts_at DESC`,
    [req.examiner.institutionId, req.examiner.examinerId]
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
      `SELECT DISTINCT q.exam_id, ex.id AS examiner_id, ex.full_name
       FROM questions q
       JOIN examiners ex ON ex.id = q.created_by
       WHERE q.exam_id = ANY($1)`,
      [coGradedIds]
    );
    const byExam = new Map();
    for (const row of authors.rows) {
      if (!byExam.has(row.exam_id)) byExam.set(row.exam_id, []);
      byExam.get(row.exam_id).push({ id: row.examiner_id, full_name: row.full_name });
    }
    for (const [examId, examiners] of byExam) badgeByExam[examId] = computeInitialsBadge(examiners);
  }

  res.json({ exams: rows.rows.map((e) => ({ ...e, co_grading_badge: badgeByExam[e.id] || null })) });
});

// The monitoring wall's data: one row per rostered student, with session
// status, integrity/connection status, and the latest face + screen
// snapshot path — everything the tile grid needs in a single call so the
// dashboard can poll this on an interval instead of N+1-ing per tile.
examinerRouter.get("/examiner/exam/:examId/roster", ah(async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.examiner);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const rows = await pool.query(
    `SELECT
       r.matric_number, r.full_name, r.email, r.extra_minutes,
       s.id AS session_id, s.status, s.integrity_status, s.connection_status,
       s.started_at, s.deadline_at, s.submitted_at,
       (SELECT count(*) FROM proctor_events pe WHERE pe.session_id = s.id AND pe.severity = 'flag' AND pe.status = 'open') AS open_flag_count,
       (SELECT count(*) FROM proctor_events pe WHERE pe.session_id = s.id AND pe.status = 'contested') AS contested_count,
       face.image_path AS face_snapshot, face.captured_at AS face_captured_at,
       screen.image_path AS screen_snapshot, screen.captured_at AS screen_captured_at
     FROM course_roster r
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
     WHERE r.course_id = $3
     ORDER BY r.full_name`,
    [req.params.examId, req.examiner.institutionId, exam.course_id]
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
  const roster = rows.rows.map((r) => ({
    ...r,
    face_snapshot_url: r.face_snapshot ? urlMap[r.face_snapshot] || null : null,
    screen_snapshot_url: r.screen_snapshot ? urlMap[r.screen_snapshot] || null : null,
  }));

  res.json({ exam, roster });
}));

examinerRouter.get("/examiner/exam/:examId/events", async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.examiner);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const rows = await pool.query(
    `SELECT pe.*, r.full_name, r.matric_number
     FROM proctor_events pe
     JOIN exam_sessions s ON s.id = pe.session_id
     JOIN students st ON st.id = s.student_id
     JOIN course_roster r ON r.course_id = $2 AND r.matric_number = st.matric_number
     WHERE s.exam_id = $1 AND pe.severity != 'info'
     ORDER BY pe.occurred_at DESC
     LIMIT 200`,
    [req.params.examId, exam.course_id]
  );
  res.json({ events: rows.rows });
});

// Resolving a contest is the examiner action the appeals data model was
// built for. Accepting it clears the flag from the integrity count;
// rejecting it leaves the flag counted but marks the appeal as heard
// rather than silently ignored. Either way, integrity_status is
// recomputed afterward — accepting a dispute can pull a session back
// from 'flagged' to 'watch' or 'clean'.
examinerRouter.post("/examiner/event/:eventId/resolve", async (req, res) => {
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
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.examiner_id = $3)
       )`,
    [req.params.eventId, req.examiner.institutionId, req.examiner.examinerId]
  );
  if (eventRes.rowCount === 0) return res.status(404).json({ error: "Event not found" });
  const event = eventRes.rows[0];

  const updated = await pool.query(
    `UPDATE proctor_events
     SET status = 'resolved', resolution = $1, resolved_at = now(), resolved_by = $2,
         contest_note = coalesce($3, contest_note)
     WHERE id = $4 RETURNING *`,
    [resolution, req.examiner.examinerId, note || null, req.params.eventId]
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
examinerRouter.get("/examiner/exam/:examId/chat", async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.examiner);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const rows = await pool.query(
    `SELECT m.id, m.body, m.created_at, m.examiner_id, ex.full_name AS examiner_name
     FROM exam_chat_messages m
     JOIN examiners ex ON ex.id = m.examiner_id
     WHERE m.exam_id = $1
     ORDER BY m.created_at ASC
     LIMIT 300`,
    [exam.id]
  );
  res.json({ messages: rows.rows });
});

examinerRouter.post("/examiner/exam/:examId/chat", async (req, res) => {
  const exam = await loadMonitorableExam(req.params.examId, req.examiner);
  if (!exam) return res.status(404).json({ error: "Exam not found" });

  const body = (req.body?.body || "").trim();
  if (!body) return res.status(400).json({ error: "Message body is required." });
  if (body.length > 2000) return res.status(400).json({ error: "Message is too long (2000 characters max)." });

  // The JWT payload only carries id/institutionId/email (see lib/auth.js),
  // not full_name, so the insert is joined back to examiners the same
  // way the GET above does rather than trusting anything off the token.
  const inserted = await pool.query(
    `INSERT INTO exam_chat_messages (exam_id, examiner_id, body)
     VALUES ($1,$2,$3)
     RETURNING id, body, created_at, examiner_id,
       (SELECT full_name FROM examiners WHERE id = $2) AS examiner_name`,
    [exam.id, req.examiner.examinerId, body]
  );
  res.status(201).json({ message: inserted.rows[0] });
});
