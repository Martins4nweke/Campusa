// Read-only check: what did the voice detector do in the most recent exam sessions?
// Run from the server folder:  node voice-check.mjs
import "dotenv/config";
import { pool } from "./src/db/pool.js";

try {
  const sessions = await pool.query(
    `SELECT s.id, s.status, s.started_at, e.title, e.voice_evidence_mode
       FROM exam_sessions s JOIN exams e ON e.id = s.exam_id
      WHERE s.started_at IS NOT NULL ORDER BY s.started_at DESC LIMIT 3`
  );
  if (!sessions.rowCount) console.log("No started exam sessions found.");
  for (const s of sessions.rows) {
    console.log("\n=== " + s.title + " | started " + new Date(s.started_at).toISOString() + " | status " + s.status + " | voice evidence mode: " + s.voice_evidence_mode);
    const ev = await pool.query(
      `SELECT event_type, severity, detail, snapshot_id, occurred_at FROM proctor_events
        WHERE session_id = $1 AND event_type IN ('detector_status','voice_detected','voice_content_match','mic_silent','camera_used')
        ORDER BY occurred_at`,
      [s.id]
    );
    if (!ev.rowCount) console.log("  (no voice or detector events recorded)");
    for (const e of ev.rows) {
      console.log("  " + new Date(e.occurred_at).toISOString().slice(11, 19) + "  " + e.event_type + "  " + (e.detail || "") + (e.snapshot_id ? "  [clip attached]" : ""));
    }
    const clips = await pool.query(`SELECT count(*)::int AS n FROM proctor_snapshots WHERE session_id = $1 AND kind = 'audio'`, [s.id]);
    console.log("  audio clips saved for this session: " + clips.rows[0].n);
  }
} catch (err) {
  console.error("Check failed:", err.message);
} finally {
  process.exit(0);
}
