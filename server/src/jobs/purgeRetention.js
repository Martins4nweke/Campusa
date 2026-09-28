// Retention purge job — implements DECISIONS.md's two-tier policy for
// real, rather than leaving it as a promise in the consent copy.
//
//   1. Answer records (typed text, essay photo pages, MCQ selections,
//      grades) are NEVER touched here — they're the academic record, kept
//      per the institution's own exam-script policy.
//   2. Proctoring surveillance media (face/screen snapshot image files —
//      not the event log, which stays) is deleted once:
//        now >= exam.grades_finalized_at + exam.appeal_window_days
//               + institution.snapshot_retention_days
//      UNLESS the session has an unresolved flagged event (status 'open',
//      or 'contested' with no resolved_at yet), in which case it's held
//      until resolved_at + institution.flagged_hold_buffer_days.
//
// The database row for a purged snapshot is kept (purged_at is stamped)
// so the audit trail — who was monitored, when, how many snapshots — is
// not itself erased; only the image file and its file path are removed.
//
// Run standalone on a schedule: `npm run purge`. Or, since jobs/runDaily.js
// (see DECISIONS.md "One daily cron runner"), as one task inside that —
// `run()` below does the actual work and is what runDaily.js calls
// directly; it deliberately never touches the pool's lifecycle (no
// pool.end()) since a shared runner owns that, not any one task.
// Idempotent either way — safe to run as often as you like.

import { pool } from "../db/pool.js";
import { removeObject } from "../lib/storage.js";

export async function run({ dryRun = false } = {}) {
  const examsRes = await pool.query(
    `SELECT e.id, e.code, e.title, e.grades_finalized_at, e.appeal_window_days,
            i.snapshot_retention_days, i.flagged_hold_buffer_days
     FROM exams e JOIN institutions i ON i.id = e.institution_id
     WHERE e.grades_finalized_at IS NOT NULL`
  );

  let totalPurged = 0;
  let totalHeld = 0;

  for (const exam of examsRes.rows) {
    const purgeEligibleAt = new Date(exam.grades_finalized_at);
    purgeEligibleAt.setDate(purgeEligibleAt.getDate() + exam.appeal_window_days + exam.snapshot_retention_days);
    if (new Date() < purgeEligibleAt) {
      continue; // not old enough yet, regardless of dispute state
    }

    const sessionsRes = await pool.query(
      `SELECT s.id FROM exam_sessions s WHERE s.exam_id = $1`,
      [exam.id]
    );

    for (const session of sessionsRes.rows) {
      const disputeRes = await pool.query(
        `SELECT * FROM proctor_events
         WHERE session_id = $1 AND severity = 'flag'
           AND (status = 'open' OR (status = 'contested' AND resolved_at IS NULL))`,
        [session.id]
      );

      if (disputeRes.rowCount > 0) {
        totalHeld++;
        continue; // unresolved dispute — hold indefinitely until resolved
      }

      // A contested-and-resolved flag still needs its buffer to elapse.
      const resolvedRes = await pool.query(
        `SELECT max(resolved_at) AS last_resolved FROM proctor_events
         WHERE session_id = $1 AND status = 'contested' AND resolved_at IS NOT NULL`,
        [session.id]
      );
      const lastResolved = resolvedRes.rows[0].last_resolved;
      if (lastResolved) {
        const holdUntil = new Date(lastResolved);
        holdUntil.setDate(holdUntil.getDate() + exam.flagged_hold_buffer_days);
        if (new Date() < holdUntil) {
          totalHeld++;
          continue;
        }
      }

      const snapshotsRes = await pool.query(
        `SELECT * FROM proctor_snapshots WHERE session_id = $1 AND purged_at IS NULL`,
        [session.id]
      );

      for (const snap of snapshotsRes.rows) {
        if (!dryRun) {
          // image_path is a Supabase Storage key now (see lib/storage.js),
          // not a local file path — removeObject logs and continues on
          // failure rather than throwing, same fire-and-forget tolerance
          // the old fs.rm(..., { force: true }) call had.
          await removeObject(snap.image_path);
          await pool.query(
            "UPDATE proctor_snapshots SET purged_at = now(), image_path = '' WHERE id = $1",
            [snap.id]
          );
        }
        totalPurged++;
      }
    }
  }

  return `${dryRun ? "[dry run] " : ""}${totalPurged} snapshot(s) purged, ${totalHeld} session(s) held (unresolved dispute or buffer not yet elapsed)`;
}

// Only run as a standalone CLI script (`npm run purge`) when invoked
// directly — not when imported by jobs/runDaily.js, which calls run()
// itself and owns the pool's lifecycle.
if (import.meta.url === `file://${process.argv[1]}`) {
  const dryRun = process.argv.includes("--dry-run");
  run({ dryRun })
    .then((summary) => {
      console.log(`Purge complete: ${summary}.`);
      return pool.end();
    })
    .catch((err) => {
      console.error(err);
      process.exit(1);
    });
}
