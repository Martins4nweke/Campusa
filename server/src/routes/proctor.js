import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { recomputeIntegrity } from "../lib/integrity.js";
import { uploadBuffer } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";
import { activeBreak } from "../lib/examModes.js";

export const proctorRouter = Router();

// memoryStorage, not diskStorage — the buffer goes straight to Supabase
// Storage (see lib/storage.js) rather than local disk, matching the
// memoryStorage + parseTableFile convention already used for CSV/XLSX
// uploads in routes/courses.js.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });

// Periodic background capture — the client posts a face or screen frame
// every few seconds while the exam is running. This build stores the
// frame; it does not run real computer-vision inference (see events
// below for how flags are actually raised in this prototype).
proctorRouter.post("/proctor/:sessionId/snapshot", upload.single("image"), ah(async (req, res) => {
  if (!req.file) return res.status(400).json({ error: "No image uploaded" });
  // 'audio' added for voice-evidence clips (see DECISIONS.md "Proctoring:
  // gaze + voice monitoring", Stage 3) — same upload pipeline as the
  // face/screen image snapshots, just a WAV blob instead of a JPEG one.
  // The field name stays "image" client-side (api.js's proctorSnapshot
  // is shared across all three kinds) even though it's audio bytes.
  const kind = ["screen", "audio"].includes(req.query.kind) ? req.query.kind : "face";
  const ext = kind === "audio" ? "wav" : "jpg";
  const storageKey = `${req.params.sessionId}/snapshots/${kind}/${Date.now()}.${ext}`;
  try {
    await uploadBuffer(storageKey, req.file.buffer, req.file.mimetype);
  } catch (err) {
    // Same reasoning as gemini.js callers (see routes/builder.js,
    // routes/grading.js): a config/upload error carries a 503/502 status,
    // and the global error middleware in index.js hides any >=500
    // message behind a generic "Internal error" — so this is answered
    // directly here, with the real (actionable) message intact.
    return res.status(err.status || 500).json({ error: err.message });
  }
  const row = await pool.query(
    `INSERT INTO proctor_snapshots (session_id, kind, image_path) VALUES ($1,$2,$3) RETURNING *`,
    [req.params.sessionId, kind, storageKey]
  );
  res.json({ snapshot: row.rows[0] });
}));

// Gaze-shift lockout (see DECISIONS.md "Proctoring: gaze + voice
// monitoring") — confirmed with the user: the 1st and 2nd sustained
// (20s+ continuous) gaze-away events in a session are warnings only; the
// 3rd and every one after it locks the student's exam screen for 5% of
// the exam's total duration, clock still running (the lockout itself is
// the penalty, not an extension). Counted server-side, off the actual
// proctor_events row count for this session — not a client-held counter
// — specifically so a page refresh can't reset a student's strike count.
const GAZE_LOCKOUT_AFTER = 3; // 1st/2nd = warning, 3rd = lockout
const GAZE_LOCKOUT_SECONDS = 120; // decided 2026-10-08: flat 2-minute lock (was 5% of the exam)
const GAZE_AUTOSUBMIT_AFTER = 4; // 4th gaze violation (the final warning was shown after the lock) = auto-submit

// Tab-switch lockout (decided 2026-09-25, see DECISIONS.md "Tab-switch
// lockout") — same shape as the gaze lockout above, but a flat 5-minute
// penalty rather than one scaled to the exam's own duration (explicit
// user choice), and triggered after only 2 violations rather than 3. Only
// counts a tab_switch event already logged at 'flag' severity — the
// client only assigns that above a 10s-away cutoff (ProctorRuntime.jsx),
// so a brief accidental blur (a notification popup, a stray OS focus
// change) never counts as a strike; two genuinely longer switches away
// do.
//
// Rule changed 2026-10-08 (agreed with Uchay): the first TAB_GRACE_SWITCHES
// switches away are forgiven if each lasted no more than 2 seconds (the client
// sends those as 'info'). A longer switch ('flag'), or any switch after the
// grace ones, locks the screen for TAB_LOCKOUT_SECONDS; the student must then
// press Resume, and the exam is submitted if they have not resumed within
// TAB_RESUME_DEADLINE_SECONDS of the violation (enforced in ExamRoom.jsx).
const TAB_GRACE_SWITCHES = 2;
const TAB_LOCKOUT_SECONDS = 120;
const TAB_RESUME_DEADLINE_SECONDS = 300;

// Device (phone) detection NO LONGER locks the screen (decided
// 2026-09-26, see DECISIONS.md "Device + voice detection: no longer
// lock the screen") — it did briefly (DEVICE_LOCKOUT_AFTER/SECONDS,
// "Phone detection lockout"), but object detection from a single 2D
// webcam frame is the least precise of the detectors here (see
// deviceTracker.js's own known-limitation note), and an auto-lockout on
// that signal alone was judged too heavy-handed a consequence for a
// false positive (a book, a calculator, a dark phone-shaped case) to
// impose automatically. device_detected is still logged at 'flag'
// severity below, still shows on the staff's alert feed, still
// counts toward integrity_status — strictly a human-reviewed signal
// now, same "log + let a human judge" model voice detection always
// used. Old device_lockout events already in the database from before
// this change are left as historical record, not backfilled away.

// Client-detected integrity events (no face in frame, tab switched,
// fullscreen exited, second face seen, gaze shifted, voice detected,
// ...). Recomputes the session's integrity_status (see lib/integrity.js)
// so the staff dashboard can read one field instead of re-deriving it
// from the raw event log.
proctorRouter.post("/proctor/:sessionId/event", async (req, res) => {
  const { eventType, severity, detail, snapshotId, networkContext } = req.body;
  if (!eventType || !["info", "warn", "flag"].includes(severity)) {
    return res.status(400).json({ error: "eventType and a valid severity are required" });
  }
  // Proctoring is paused during an approved break: nothing is recorded or
  // counted (the exam clock still runs).
  try {
    if (await activeBreak(req.params.sessionId)) return res.json({ ignored: true, paused: true });
  } catch {
    // never let the break check block a real violation from being recorded
  }
  // See DECISIONS.md "Network-drop context on violations" — client-
  // reported, purely informational, never trusted for anything the
  // server itself decides (enforcement is unaffected either way).
  // Validated against the schema's own CHECK constraint rather than
  // trusting an arbitrary string onto a column an invigilator later reads.
  const validNetworkContext = ["recent_drop", "delivered_late"].includes(networkContext) ? networkContext : null;

  // snapshotId (see DECISIONS.md "Proctoring: voice detection", Stage 4)
  // links this event to an evidence clip already uploaded via
  // POST /proctor/:sessionId/snapshot?kind=audio — the client uploads the
  // clip first (record_clip mode only) and passes the returned snapshot
  // id back here, rather than this route trying to guess which snapshot
  // belongs to which event by timestamp proximity.
  const inserted = await pool.query(
    `INSERT INTO proctor_events (session_id, event_type, severity, detail, snapshot_id, network_context)
     VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
    [req.params.sessionId, eventType, severity, detail || null, snapshotId || null, validNetworkContext]
  );

  let lockout = null;
  let autoSubmit = false;
  let gazeStrike = null; // returned even below the lockout threshold, so the client can show "warning N of 2"
  if (eventType === "gaze_away") {
    // Fetched up front (not just when a lockout is about to trigger) so
    // the gaze_lockout_relaxed check below can gate the warning/lockout
    // path without a second round trip. See DECISIONS.md "Pen-and-paper
    // false positives": a relaxed exam still gets this gaze_away row
    // logged above for human review, it just never escalates into a
    // warning toast or an automatic lockout on the student's screen.
    const examRes = await pool.query(
      `SELECT e.duration_minutes, e.gaze_lockout_relaxed FROM exam_sessions s JOIN exams e ON e.id = s.exam_id WHERE s.id = $1`,
      [req.params.sessionId]
    );
    const gazeLockoutRelaxed = !!examRes.rows[0]?.gaze_lockout_relaxed;
    if (!gazeLockoutRelaxed) {
      const countRes = await pool.query(
        `SELECT count(*) FROM proctor_events WHERE session_id = $1 AND event_type = 'gaze_away'`,
        [req.params.sessionId]
      );
      const violationNumber = Number(countRes.rows[0].count); // includes the one just inserted
      gazeStrike = violationNumber;
      if (violationNumber >= GAZE_AUTOSUBMIT_AFTER) {
        autoSubmit = true;
        await pool.query(
          `INSERT INTO proctor_events (session_id, event_type, severity, detail)
           VALUES ($1, 'gaze_autosubmit', 'flag', $2)`,
          [req.params.sessionId, `Gaze violation #${violationNumber} after the lock and final warning — exam auto-submitted.`]
        );
      } else if (violationNumber >= GAZE_LOCKOUT_AFTER) {
        const seconds = GAZE_LOCKOUT_SECONDS;
        lockout = { seconds, violationNumber };
        await pool.query(
          `INSERT INTO proctor_events (session_id, event_type, severity, detail)
           VALUES ($1, 'gaze_lockout', 'flag', $2)`,
          [req.params.sessionId, `Screen locked for ${seconds}s after gaze-away violation #${violationNumber}. Next gaze violation auto-submits.`]
        );
      }
    }
  }

  let tabLockout = null;
  let tabStrike = null;
  if (eventType === "tab_switch") {
    const countRes = await pool.query(
      `SELECT count(*) FROM proctor_events WHERE session_id = $1 AND event_type = 'tab_switch'`,
      [req.params.sessionId]
    );
    const switchNumber = Number(countRes.rows[0].count); // includes the one just inserted
    tabStrike = switchNumber;
    const longSwitch = severity === "flag";
    if (longSwitch || switchNumber > TAB_GRACE_SWITCHES) {
      if (!longSwitch) {
        // A short switch past the free ones becomes a real, visible flag.
        await pool.query(
          `UPDATE proctor_events SET severity = 'flag', detail = coalesce(detail, '') || $2 WHERE id = $1`,
          [inserted.rows[0].id, ` (switch #${switchNumber}: beyond the ${TAB_GRACE_SWITCHES} free short switches)`]
        );
      }
      tabLockout = { seconds: TAB_LOCKOUT_SECONDS, resumeWithinSeconds: TAB_RESUME_DEADLINE_SECONDS, violationNumber: switchNumber };
      await pool.query(
        `INSERT INTO proctor_events (session_id, event_type, severity, detail)
         VALUES ($1, 'tab_lockout', 'flag', $2)`,
        [req.params.sessionId, `Screen locked for ${TAB_LOCKOUT_SECONDS / 60} minutes after tab-switch #${switchNumber}; must resume within ${TAB_RESUME_DEADLINE_SECONDS / 60} minutes or the exam is submitted.`]
      );
    }
  }

  // device_detected and voice_detected/voice_content_match deliberately
  // do NOT have a lockout block here — see the comment above
  // DEVICE_LOCKOUT_AFTER's old location and DECISIONS.md "Device + voice
  // detection: no longer lock the screen". Both are still inserted
  // above like any other event (still 'flag'/'warn' severity, still
  // shown on the alert feed, still counted by recomputeIntegrity below)
  // — they just never generate a *_lockout event or a lockout object in
  // this response, so the student's screen is never auto-locked over
  // either signal. A human invigilator reviewing the feed is the only
  // thing that acts on them.

  const updatedSession = await recomputeIntegrity(req.params.sessionId);

  res.json({
    event: inserted.rows[0],
    session: updatedSession,
    lockout,
    autoSubmit,
    gazeStrike,
    tabLockout,
    tabStrike,
  });
});

proctorRouter.get("/proctor/:sessionId/events", async (req, res) => {
  const rows = await pool.query(
    "SELECT * FROM proctor_events WHERE session_id = $1 ORDER BY occurred_at DESC",
    [req.params.sessionId]
  );
  res.json({ events: rows.rows });
});

// Appeals — student side. A student can contest a flag with a short note
// ("I was checking the clock on the wall"); it moves to 'contested' so it
// stops reading as unexplained in the log. Resolving a contest (accepting
// or rejecting it, and whether that reverses the integrity_status) is an
// staff action — there's no staff login/dashboard yet to do that
// from, so contested events sit visibly pending until that milestone.
proctorRouter.post("/proctor/:sessionId/event/:eventId/contest", async (req, res) => {
  const { note } = req.body;
  if (!note || !note.trim()) {
    return res.status(400).json({ error: "A short explanation is required to contest a flag." });
  }
  const updated = await pool.query(
    `UPDATE proctor_events SET status = 'contested', contest_note = $1, contested_at = now()
     WHERE id = $2 AND session_id = $3 AND status = 'open'
     RETURNING *`,
    [note.trim(), req.params.eventId, req.params.sessionId]
  );
  if (updated.rowCount === 0) {
    return res.status(404).json({ error: "Flag not found, or it's already been contested/resolved." });
  }
  res.json({ event: updated.rows[0] });
});
