import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { recomputeIntegrity } from "../lib/integrity.js";
import { uploadBuffer } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";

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
  const kind = req.query.kind === "screen" ? "screen" : "face";
  const storageKey = `${req.params.sessionId}/snapshots/${kind}/${Date.now()}.jpg`;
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

// Client-detected integrity events (no face in frame, tab switched,
// fullscreen exited, second face seen, ...). Recomputes the session's
// integrity_status (see lib/integrity.js) so the examiner dashboard can
// read one field instead of re-deriving it from the raw event log.
proctorRouter.post("/proctor/:sessionId/event", async (req, res) => {
  const { eventType, severity, detail } = req.body;
  if (!eventType || !["info", "warn", "flag"].includes(severity)) {
    return res.status(400).json({ error: "eventType and a valid severity are required" });
  }

  const inserted = await pool.query(
    `INSERT INTO proctor_events (session_id, event_type, severity, detail)
     VALUES ($1,$2,$3,$4) RETURNING *`,
    [req.params.sessionId, eventType, severity, detail || null]
  );

  const updatedSession = await recomputeIntegrity(req.params.sessionId);

  res.json({ event: inserted.rows[0], session: updatedSession });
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
// examiner action — there's no examiner login/dashboard yet to do that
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
