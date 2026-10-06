// One scheduled entry point for every recurring job this platform needs
// (see DECISIONS.md "One daily cron runner") — instead of a separate
// hosting-platform Cron Job per script (one for purge, one for
// registration reminders, one for whatever comes next), point a SINGLE
// Render Cron Job at `npm run daily` and add new jobs to the TASKS list
// below. Each task is small and independent: one throwing doesn't stop
// the rest from running, it's just reported as failed in the summary,
// and the whole run still exits non-zero so a real failure shows up in
// Render's cron dashboard instead of being silently swallowed.
//
// Every task is just a `run({ dryRun }) => Promise<string>` export from
// its own file under jobs/ (see purgeRetention.js / registrationReminders.js
// for the shape) — it does its own work but never touches the pool's
// lifecycle (no pool.end()), since this runner owns that once, for
// every task, not each task owning it separately.
//
// `npm run purge` / `npm run remind-registration` still work standalone
// too (each file's own CLI guard), for a one-off manual run or debugging
// a single job without pulling in every other one.

import { pool } from "../db/pool.js";
import { run as runPurgeRetention } from "./purgeRetention.js";
import { run as runRegistrationReminders } from "./registrationReminders.js";
import { run as runPurgeStaffChat } from "./purgeStaffChat.js";

const TASKS = [
  { name: "purge-retention", run: runPurgeRetention },
  { name: "remind-registration", run: runRegistrationReminders },
  { name: "purge-staff-chat", run: runPurgeStaffChat }, // staff chat older than 14 days is deleted
  // Add new recurring jobs here as { name, run } — e.g. a future
  // chat-message archival job for institution/department channels (see
  // DECISIONS.md "Staff chat channels" once that phase lands). Nothing
  // else in this file needs to change to add one.
];

async function main() {
  const dryRun = process.argv.includes("--dry-run");
  const results = [];

  for (const task of TASKS) {
    const startedAt = Date.now();
    try {
      const summary = await task.run({ dryRun });
      results.push({ name: task.name, ok: true, summary, ms: Date.now() - startedAt });
    } catch (err) {
      console.error(`[runDaily] ${task.name} failed:`, err);
      results.push({ name: task.name, ok: false, error: err.message, ms: Date.now() - startedAt });
    }
  }

  console.log(`${dryRun ? "[dry run] " : ""}Daily jobs complete:`);
  for (const r of results) {
    console.log(`  - ${r.name}: ${r.ok ? r.summary : `FAILED — ${r.error}`} (${r.ms}ms)`);
  }

  await pool.end();
  // A non-zero exit here is what makes Render's cron dashboard show a
  // failed run instead of a quiet green checkmark over a task that
  // actually broke.
  if (results.some((r) => !r.ok)) process.exit(1);
}

main();
