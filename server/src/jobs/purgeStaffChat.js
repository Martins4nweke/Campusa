// Staff chat clean-up: direct messages between staff are deleted once they are
// older than 14 days (2026-10-06 security pass - chat is for day-to-day talk, not
// a permanent record; official decisions belong in announcements / documents).
//
// Runs as one task inside jobs/runDaily.js (`npm run daily`). Idempotent - safe
// to run as often as you like. Never touches the pool's lifecycle.

import { pool } from "../db/pool.js";

export const STAFF_CHAT_RETENTION_DAYS = 14;

export async function run({ dryRun = false } = {}) {
  const days = STAFF_CHAT_RETENTION_DAYS;
  if (dryRun) {
    const r = await pool.query(
      "SELECT COUNT(*)::int AS n FROM staff_dm_messages WHERE created_at < now() - ($1 || ' days')::interval",
      [String(days)]
    );
    return `would delete ${r.rows[0].n} staff chat message(s) older than ${days} days`;
  }
  const r = await pool.query(
    "DELETE FROM staff_dm_messages WHERE created_at < now() - ($1 || ' days')::interval",
    [String(days)]
  );
  return `deleted ${r.rowCount} staff chat message(s) older than ${days} days`;
}

// `node src/jobs/purgeStaffChat.js` for a one-off manual run.
if (process.argv[1] && process.argv[1].endsWith("purgeStaffChat.js")) {
  run({ dryRun: process.argv.includes("--dry-run") })
    .then((s) => console.log(s))
    .catch((e) => { console.error(e); process.exitCode = 1; })
    .finally(() => pool.end());
}
