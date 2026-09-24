// CLI roster import: npm run import-roster -- <COURSE_CODE> <path/to/roster.csv|xlsx>
//
// Columns (header row required): matric_number,full_name,email,extra_minutes
// extra_minutes is optional (defaults to 0) — use it for extended-time
// accommodations, e.g. a student with an accessibility plan gets 15.
//
// The roster is per-COURSE (see DECISIONS.md "Continuous assessment") —
// every CA and the main exam under a course share the same list, loaded
// once here rather than re-imported per exam sitting.
//
// This is a CLI because there's no institution-admin UI yet (see README).
// It upserts: re-importing the same matric_number for the same course
// updates the roster row rather than duplicating it, so a registrar can
// re-run this after fixing a typo without creating dupes.

import { readFileSync } from "fs";
import { parseTableFile } from "../lib/parseTable.js";
import { pool } from "./pool.js";

async function main() {
  const [courseCode, filePath] = process.argv.slice(2);
  if (!courseCode || !filePath) {
    console.error("Usage: npm run import-roster -- <COURSE_CODE> <path/to/roster.csv|xlsx>");
    process.exit(1);
  }

  const courseRes = await pool.query("SELECT id FROM courses WHERE code = $1", [
    courseCode.toUpperCase(),
  ]);
  if (courseRes.rowCount === 0) {
    console.error(`No course found with code ${courseCode}`);
    process.exit(1);
  }
  const courseId = courseRes.rows[0].id;

  const raw = readFileSync(filePath);
  const rows = parseTableFile(raw, filePath);

  let inserted = 0,
    updated = 0,
    skipped = 0;

  for (const row of rows) {
    const matric = (row.matric_number || "").trim();
    const name = (row.full_name || "").trim();
    if (!matric || !name) {
      skipped++;
      continue;
    }
    const extra = Number.parseInt(row.extra_minutes, 10) || 0;
    const email = (row.email || "").trim() || null;

    const result = await pool.query(
      `INSERT INTO course_roster (course_id, matric_number, full_name, email, extra_minutes)
       VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (course_id, matric_number)
       DO UPDATE SET full_name = EXCLUDED.full_name, email = EXCLUDED.email,
                      extra_minutes = EXCLUDED.extra_minutes
       RETURNING (xmax = 0) AS inserted`,
      [courseId, matric, name, email, extra]
    );
    if (result.rows[0].inserted) inserted++;
    else updated++;
  }

  console.log(`Roster import for ${courseCode}: ${inserted} added, ${updated} updated, ${skipped} skipped (missing matric/name).`);
  await pool.end();
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
