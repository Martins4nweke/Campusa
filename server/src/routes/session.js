import { ensureChoiceColumns } from "../lib/choice.js";
import { Router } from "express";
import { examRosterCourseIds } from "../lib/subjectExam.js";
import { pool } from "../db/pool.js";
import { notifyExamStaffOfSession } from "../lib/push.js";
import { fillStudentStanding } from "../lib/studentStanding.js";
import { BILLING_LOCKED_MESSAGE, isInstitutionLocked } from "../lib/billing.js";
import { signedUrls } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureAddTimeSchema } from "../lib/addTime.js";
import { issueSessionToken, secondDeviceBlock } from "../lib/sessionAccess.js";

export const sessionRouter = Router();

function shuffle(arr) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// Join: validated against the exam's pre-authorized roster (loaded by
// CSV import), not a free-typed name — this is what "institution-scoped"
// means in practice. Also enforces the exam's scheduling window and its
// cohort cap (default 150, an institution can set lower per exam).
sessionRouter.post("/join", async (req, res) => {
  const { code, matricNumber } = req.body;
  if (!code || !matricNumber) {
    return res.status(400).json({ error: "code and matricNumber are required" });
  }

  const examRes = await pool.query(
    `SELECT e.*, i.name AS institution_name, i.short_name AS institution_short,
            i.is_exempt AS institution_is_exempt, i.billing_status AS institution_billing_status,
            c.archived_at AS course_archived_at
     FROM exams e JOIN institutions i ON i.id = e.institution_id
     LEFT JOIN courses c ON c.id = e.course_id
     WHERE e.code = $1`,
    [code.trim().toUpperCase()]
  );
  if (examRes.rowCount === 0) {
    return res.status(404).json({ error: "No exam found for that code." });
  }
  const exam = examRes.rows[0];

  // Archived course (see DECISIONS.md "Course archiving + guarded
  // delete") — blocks a *new* join the same way an archived roster row
  // does; anyone already mid-session is unaffected (this route is only
  // ever hit to start a new session).
  if (exam.course_archived_at) {
    return res.status(403).json({ error: "This course has been archived. Contact your invigilator." });
  }

  // Institution billing / paywall (see DECISIONS.md "Institution
  // billing") — students are part of an institution's usage, so a
  // locked institution blocks joining too, not just staff login.
  // Not the 404-hides-existence pattern: this is the student's own
  // institution being suspended, not someone else's resource.
  if (
    isInstitutionLocked({
      is_exempt: exam.institution_is_exempt,
      billing_status: exam.institution_billing_status,
    })
  ) {
    return res.status(402).json({ error: BILLING_LOCKED_MESSAGE });
  }

  if (!exam.is_published) {
    return res.status(403).json({ error: "This exam hasn't been published yet. Check with your invigilator." });
  }

  // archived_at IS NULL: an archived roster entry (student moved to
  // another class/section — see DECISIONS.md "Course roster: removing a
  // student") can no longer join a new exam, same as if they'd never
  // been on the roster at all. registered_at IS NOT NULL: being
  // eligible (on the roster) is no longer enough by itself either — see
  // DECISIONS.md "Course registration: roster = eligibility,
  // registration = access". This is the code+matric direct-join path
  // (no portal login), so it needs the exact same registration check
  // the logged-in portal's loadEnrolledCourse applies, or a student
  // could simply skip registering and join here instead.
  // A shared subject exam (Professional programmes) also admits students registered on the subject's other courses.
  const rosterRes = await pool.query(
    "SELECT * FROM course_roster WHERE course_id = ANY($1::uuid[]) AND matric_number = $2 AND archived_at IS NULL ORDER BY (registered_at IS NOT NULL) DESC, (course_id = ($1::uuid[])[1]) DESC LIMIT 1",
    [await examRosterCourseIds(exam.course_id), matricNumber.trim().toUpperCase()]
  );
  if (rosterRes.rowCount === 0) {
    return res.status(403).json({
      error: "That matric number isn't on the roster for this course. Contact your invigilator.",
    });
  }
  const rosterEntry = rosterRes.rows[0];
  if (!rosterEntry.registered_at) {
    return res.status(403).json({
      error: "You haven't registered this course yet. Log in to the student portal and register it before joining.",
    });
  }

  let studentRes = await pool.query(
    "SELECT * FROM students WHERE institution_id = $1 AND matric_number = $2",
    [exam.institution_id, rosterEntry.matric_number]
  );
  let student = studentRes.rows[0];
  if (!student) {
    const inserted = await pool.query(
      `INSERT INTO students (institution_id, matric_number, full_name, email)
       VALUES ($1,$2,$3,$4) RETURNING *`,
      [exam.institution_id, rosterEntry.matric_number, rosterEntry.full_name, rosterEntry.email]
    );
    student = inserted.rows[0];
    // Work out department/level from the matric number so the student's fees can be found.
    await fillStudentStanding({ studentId: student.id }).catch(() => {});
  }

  // A student who already has a session (in progress, submitted, or
  // otherwise) must always be able to get back to it — e.g. to see
  // their "submitted" confirmation, or resume after a dropped
  // connection — even if the exam's join window has since closed. The
  // starts_at/ends_at window and the cohort cap below only gate
  // creating a BRAND NEW session; they must never lock a student out
  // of a session that already exists.
  let sessRes = await pool.query(
    "SELECT * FROM exam_sessions WHERE exam_id = $1 AND student_id = $2",
    [exam.id, student.id]
  );
  let session = sessRes.rows[0];
  if (!session) {
    const now = new Date();
    if (now < new Date(exam.starts_at)) {
      return res.status(403).json({ error: `This exam opens at ${new Date(exam.starts_at).toUTCString()} (UTC).` });
    }
    if (now > new Date(exam.ends_at)) {
      return res.status(403).json({ error: "This exam's window has closed." });
    }

    // Cohort cap — count sessions already created, not just "in progress",
    // so the cap can't be bypassed by re-joining after being counted once.
    const countRes = await pool.query(
      "SELECT count(*) FROM exam_sessions WHERE exam_id = $1",
      [exam.id]
    );
    if (Number(countRes.rows[0].count) >= exam.max_students) {
      return res.status(403).json({
        error: `This exam is capped at ${exam.max_students} students and is full.`,
      });
    }
    const inserted = await pool.query(
      `INSERT INTO exam_sessions (exam_id, student_id, extra_minutes)
       VALUES ($1,$2,$3) RETURNING *`,
      [exam.id, student.id, rosterEntry.extra_minutes]
    );
    session = inserted.rows[0];
  }

  // Secret for THIS session: the browser sends it with every later exam call (lib/sessionAccess.js).
  const blocked = await secondDeviceBlock(session, req.body?.deviceId);
  if (blocked) return res.status(409).json({ error: blocked.message, code: blocked.code });
  const accessToken = await issueSessionToken(session.id, req.body?.deviceId);
  res.json({ exam, student, session, accessToken });
});

sessionRouter.post("/session/:id/device-check", async (req, res) => {
  const { camera, mic, screenShare, browserOk, cameraOnly } = req.body;
  // A phone/tablet cannot share its screen; cameraOnly stands in for it.
  const passed = !!(camera && (screenShare || cameraOnly) && browserOk);
  const updated = await pool.query(
    `UPDATE exam_sessions SET device_check_passed = $1,
       status = CASE WHEN status = 'not_started' THEN 'device_check' ELSE status END
     WHERE id = $2 RETURNING *`,
    [passed, req.params.id]
  );
  res.json({ session: updated.rows[0], passed, details: { camera, mic, screenShare, browserOk } });
});

// Lightweight context for the pre-exam screens (consent copy needs the
// institution's actual retention numbers, not a vague promise) — does
// NOT include questions, so nothing about the paper leaks before consent.
sessionRouter.get("/session/:id/context", async (req, res) => {
  const sessRes = await pool.query("SELECT * FROM exam_sessions WHERE id = $1", [
    req.params.id,
  ]);
  if (sessRes.rowCount === 0) return res.status(404).json({ error: "Session not found" });
  const session = sessRes.rows[0];
  const examRes = await pool.query(
    `SELECT e.id, e.title, e.subject, e.duration_minutes, e.max_students,
            e.voice_evidence_mode,
            i.name AS institution_name, i.short_name AS institution_short,
            i.snapshot_retention_days, e.appeal_window_days
     FROM exams e JOIN institutions i ON i.id = e.institution_id
     WHERE e.id = $1`,
    [session.exam_id]
  );
  res.json({ exam: examRes.rows[0], session });
});

sessionRouter.post("/session/:id/consent", async (req, res) => {
  const updated = await pool.query(
    `UPDATE exam_sessions SET consent_given_at = now(), status = 'consented'
     WHERE id = $1 RETURNING *`,
    [req.params.id]
  );
  res.json({ session: updated.rows[0] });
});

// Starts the clock, generates this student's randomized question/option
// order, and applies both the extended-time accommodation and late-join
// proration: nobody's deadline can run past the exam's own ends_at, and
// extra_minutes (an accommodation, not a bonus for joining late) still
// applies on top of whatever time is left in the window.
sessionRouter.post("/session/:id/start", async (req, res) => {
  const current = await pool.query("SELECT * FROM exam_sessions WHERE id = $1", [
    req.params.id,
  ]);
  if (current.rowCount === 0) return res.status(404).json({ error: "Session not found" });
  const session = current.rows[0];

  if (session.started_at) {
    return res.json({ session }); // idempotent for refreshes
  }

  await ensureAddTimeSchema(); // adds exams.bonus_minutes (time a lecturer added for everyone)
  const examRes = await pool.query("SELECT * FROM exams WHERE id = $1", [session.exam_id]);
  const exam = examRes.rows[0];

  if (!exam.is_published) {
    return res.status(403).json({ error: "This exam is no longer published." });
  }

  const now = new Date();
  if (now > new Date(exam.ends_at)) {
    return res.status(403).json({ error: "This exam's window has closed — you can no longer start it." });
  }

  // exam.bonus_minutes = time a lecturer added for everyone during the sitting; a student who
  // starts after that gets it too (those already running had it added to their clock directly).
  const fullDurationMs = (exam.duration_minutes + session.extra_minutes + Number(exam.bonus_minutes || 0)) * 60 * 1000;
  const naturalDeadline = new Date(now.getTime() + fullDurationMs);
  const windowClose = new Date(exam.ends_at);
  const deadline = naturalDeadline < windowClose ? naturalDeadline : windowClose;

  // MCQs first, then essays; shuffled within each group so two students
  // still never see the same paper laid out identically.
  const qRes = await pool.query("SELECT id, type FROM questions WHERE exam_id = $1", [exam.id]);
  const questionOrder = [
    ...shuffle(qRes.rows.filter((r) => r.type === "mcq").map((r) => r.id)),
    ...shuffle(qRes.rows.filter((r) => r.type !== "mcq").map((r) => r.id)),
  ];

  const optRes = await pool.query(
    `SELECT o.id, o.question_id FROM mcq_options o
     JOIN questions q ON q.id = o.question_id WHERE q.exam_id = $1`,
    [exam.id]
  );
  const optionsByQuestion = {};
  for (const o of optRes.rows) (optionsByQuestion[o.question_id] ??= []).push(o.id);
  const optionOrder = {};
  for (const qid of Object.keys(optionsByQuestion)) {
    optionOrder[qid] = shuffle(optionsByQuestion[qid]);
  }

  const updated = await pool.query(
    `UPDATE exam_sessions
     SET started_at = now(), deadline_at = $1, status = 'in_progress',
         question_order = $2, option_order = $3, last_heartbeat_at = now(),
         connection_status = 'connected'
     WHERE id = $4 RETURNING *`,
    [deadline.toISOString(), JSON.stringify(questionOrder), JSON.stringify(optionOrder), req.params.id]
  );
  res.json({ session: updated.rows[0], proratedForWindowClose: naturalDeadline > windowClose });
});

// Full exam view for the student, reordered per this session's stored
// randomization so a refresh shows the same order but two students never
// see an identical paper laid out the same way.
sessionRouter.get("/session/:id/exam", ah(async (req, res) => {
  const sessRes = await pool.query("SELECT * FROM exam_sessions WHERE id = $1", [
    req.params.id,
  ]);
  if (sessRes.rowCount === 0) return res.status(404).json({ error: "Session not found" });
  const session = sessRes.rows[0];

  await ensureChoiceColumns();
  const examRes = await pool.query("SELECT * FROM exams WHERE id = $1", [session.exam_id]);
  const exam = examRes.rows[0];

  const qRes = await pool.query(
    "SELECT id, position, type, prompt, points, section FROM questions WHERE exam_id = $1",
    [exam.id]
  );
  const questionsById = Object.fromEntries(qRes.rows.map((q) => [q.id, q]));
  const order = session.question_order?.length ? session.question_order : qRes.rows.map((q) => q.id);
  // Stable re-sort so MCQs always come before essays — also fixes sessions
  // that were started before this rule existed.
  const questions = order
    .map((id) => questionsById[id])
    .filter(Boolean)
    .sort((a, b) => (a.type === "mcq" ? 0 : 1) - (b.type === "mcq" ? 0 : 1));

  const optRes = await pool.query(
    `SELECT o.id, o.question_id, o.label FROM mcq_options o
     JOIN questions q ON q.id = o.question_id WHERE q.exam_id = $1`,
    [exam.id]
  );
  const optionsById = Object.fromEntries(optRes.rows.map((o) => [o.id, o]));
  const optionOrder = session.option_order || {};

  const ansRes = await pool.query("SELECT * FROM answers WHERE session_id = $1", [session.id]);
  const answersByQuestion = {};
  for (const a of ansRes.rows) answersByQuestion[a.question_id] = a;

  const answerIds = ansRes.rows.map((a) => a.id);
  let pagesByAnswer = {};
  if (answerIds.length) {
    const pageRes = await pool.query(
      "SELECT * FROM answer_pages WHERE answer_id = ANY($1) AND image_path <> '' ORDER BY page_number",
      [answerIds]
    );
    // image_path is a private Supabase Storage key (see lib/storage.js),
    // not a directly-loadable URL — sign every page's key in one batch
    // call and attach it as `url` so PhotoCapture.jsx's review thumbnails
    // (a student looking back at pages they've already captured for this
    // question) have something to render.
    let urlMap = {};
    try {
      urlMap = await signedUrls(pageRes.rows.map((p) => p.image_path));
    } catch (err) {
      console.error("Failed to sign answer page URLs:", err.message);
    }
    for (const p of pageRes.rows) {
      (pagesByAnswer[p.answer_id] ??= []).push({ ...p, url: urlMap[p.image_path] || null });
    }
  }

  res.json({
    exam,
    session,
    questions: questions.map((q) => ({
      ...q,
      options: q.type === "mcq" ? (optionOrder[q.id] || []).map((oid) => optionsById[oid]).filter(Boolean) : null,
      answer: answersByQuestion[q.id] || null,
      pages: answersByQuestion[q.id] ? pagesByAnswer[answersByQuestion[q.id].id] || [] : [],
    })),
  });
}));

// Heartbeat: the client pings this every ~15s while the exam is open. A
// session with no heartbeat for longer than the grace window is marked
// 'lost' by a background check (see jobs/) rather than by a proctoring
// event — a dropped connection is not the same claim as "left the exam",
// and shouldn't count toward the integrity flag threshold.
sessionRouter.post("/session/:id/heartbeat", async (req, res) => {
  const updated = await pool.query(
    `UPDATE exam_sessions SET last_heartbeat_at = now(), connection_status = 'connected'
     WHERE id = $1 AND status = 'in_progress' RETURNING id, connection_status, deadline_at`,
    [req.params.id]
  );
  // deadline_at is returned so a student's clock follows time a lecturer adds during the exam.
  res.json({ ok: updated.rowCount > 0, deadlineAt: updated.rows[0]?.deadline_at || null });
});

sessionRouter.post("/session/:id/submit", async (req, res) => {
  const auto = !!req.body?.auto;
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    await client.query(
      `UPDATE answers SET submitted = true, auto_submitted = $2
       WHERE session_id = $1 AND submitted = false`,
      [req.params.id, auto]
    );
    const updated = await client.query(
      `UPDATE exam_sessions SET status = $2, submitted_at = now() WHERE id = $1 RETURNING *`,
      [req.params.id, auto ? "auto_submitted" : "submitted"]
    );
    // Invigilator alert on submission (2026-09-25, see DECISIONS.md) —
    // reuses the existing proctor_events/alert-feed pipeline rather than
    // building a separate notification channel. 'info' severity so it
    // never counts toward integrity_status (recomputeIntegrity only looks
    // at 'flag'/'warn' — see lib/integrity.js), and never shows in the
    // student's own "Your flags" list (MyFlags filters out 'info').
    await client.query(
      `INSERT INTO proctor_events (session_id, event_type, severity, detail)
       VALUES ($1, 'exam_submitted', 'info', $2)`,
      [req.params.id, auto ? "Exam auto-submitted" : "Exam submitted"]
    );
    await client.query("COMMIT");
    res.json({ session: updated.rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
});

// Student↔invigilator chat (see DECISIONS.md "Student-invigilator chat").
// sessionId is the same capability-token pattern every other student
// endpoint in this file uses — no separate student login exists.
sessionRouter.get("/session/:id/chat", ah(async (req, res) => {
  const rows = await pool.query(
    `SELECT m.id, m.body, m.created_at, m.sender_kind, m.staff_id, ex.full_name AS staff_name
     FROM exam_session_chat_messages m
     LEFT JOIN staff ex ON ex.id = m.staff_id
     WHERE m.session_id = $1
     ORDER BY m.created_at`,
    [req.params.id]
  );
  res.json({ messages: rows.rows });
}));

sessionRouter.post("/session/:id/chat", ah(async (req, res) => {
  const body = (req.body?.body || "").trim();
  if (!body) return res.status(400).json({ error: "Message body is required." });
  if (body.length > 2000) return res.status(400).json({ error: "Message is too long (2000 characters max)." });

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inserted = await client.query(
      `INSERT INTO exam_session_chat_messages (session_id, sender_kind, body)
       VALUES ($1, 'student', $2)
       RETURNING id, body, created_at, sender_kind, staff_id`,
      [req.params.id, body]
    );
    // Surfaced to the invigilator through the same alert-feed pipeline as
    // exam_submitted above — 'info' severity, carved back into the feed's
    // WHERE clause (staff.js) the same way. Lets an invigilator notice
    // a student's question without having to keep every student's chat
    // panel open at once.
    await client.query(
      `INSERT INTO proctor_events (session_id, event_type, severity, detail)
       VALUES ($1, 'chat_message', 'info', $2)`,
      [req.params.id, `New message: "${body.slice(0, 120)}${body.length > 120 ? "…" : ""}"`]
    );
    await client.query("COMMIT");
    notifyExamStaffOfSession(req.params.id, "message", body); // phone alert for the exam's lecturers and invigilators
    res.status(201).json({ message: inserted.rows[0] });
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
}));

sessionRouter.get("/session/:id/summary", async (req, res) => {
  const sessRes = await pool.query("SELECT * FROM exam_sessions WHERE id = $1", [
    req.params.id,
  ]);
  const session = sessRes.rows[0];
  if (!session) return res.status(404).json({ error: "Exam session not found." });
  const fixed = await pool.query(
    `SELECT q.position, q.type, q.prompt, a.mode, a.submitted, a.auto_submitted, a.word_count,
            (SELECT count(*) FROM answer_pages p WHERE p.answer_id = a.id AND p.image_path <> '') AS page_count
     FROM questions q
     LEFT JOIN answers a ON a.question_id = q.id AND a.session_id = $1
     WHERE q.exam_id = $2
     ORDER BY q.position`,
    [session.id, session.exam_id]
  );
  res.json({ session, items: fixed.rows });
});
