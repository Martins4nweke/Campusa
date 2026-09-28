// One-off, deliberately destructive reset script (NOT run automatically
// by anything — no npm lifecycle hook, no scheduled job calls this).
// Wipes every institution's data — courses, students, exams, lectures,
// admissions, results, transcripts, the audit log, everything — while
// preserving the login (and platform-admin status) of any staff row
// with is_platform_admin = true.
//
// HOW IT WORKS: every institution-scoped table in schema.sql references
// institutions(id) ON DELETE CASCADE, directly or transitively (a table
// that only references courses/exams/departments etc. still cascades,
// because THOSE in turn cascade from institutions) — so deleting an
// institution row deletes everything under it in one statement, with no
// need to enumerate every table by hand. The one thing that would
// otherwise cascade away along with its institution is the institution's
// own staff rows (staff.institution_id is also ON DELETE CASCADE)
// — including a platform admin's. So before deleting anything, this:
//   1. Reads every existing is_platform_admin staff row in full.
//   2. Creates (or reuses, if run more than once) one small "holding"
//      institution for them to belong to instead — a platform admin's
//      institution_id is a formality anyway (see the staff table's
//      own schema comment: "Not institution-scoped in effect").
//   3. Re-points those staff rows at the holding institution.
//   4. Deletes every OTHER institution — which cascades away literally
//      everything else in the database.
// The platform admin's email/password/full_name/id are untouched, so
// they log in exactly as before; only their institution_id changes.
//
// SAFETY: refuses to run at all unless invoked with --yes, and refuses
// to run if there are NO platform-admin staff to preserve (that
// would just be "delete literally everything with no way back in" —
// almost certainly not what was intended, so this stops rather than
// guessing). Prints exactly what it's about to do before doing it.
//
// Usage:  node src/db/resetKeepPlatformAdmins.js --yes

import { pool } from "./pool.js";

const HOLDING_INSTITUTION_NAME = "Platform Admin (reset holding institution)";

async function main() {
  if (!process.argv.includes("--yes")) {
    console.error(
      "This PERMANENTLY deletes every institution's data (courses, students, exams, " +
      "lectures, admissions, results, transcripts, audit log — everything) except the " +
      "login of any platform-admin staff. This cannot be undone.\n\n" +
      "Re-run with --yes to actually do it:\n" +
      "  node src/db/resetKeepPlatformAdmins.js --yes"
    );
    process.exit(1);
  }

  // Printed so it's obvious which database is about to be wiped —
  // credentials redacted, host/db name kept.
  const target = (process.env.DATABASE_URL || "").replace(/:\/\/[^@]*@/, "://***@");
  console.log(`Target database: ${target || "(DATABASE_URL not set)"}`);

  const client = await pool.connect();
  try {
    await client.query("BEGIN");

    const adminsRes = await client.query("SELECT * FROM staff WHERE is_platform_admin = true");
    if (adminsRes.rowCount === 0) {
      console.error(
        "No platform-admin staff found — refusing to run. If you really want to " +
        "delete every institution with nothing left to log back in with, do that by " +
        "hand instead of through this script."
      );
      await client.query("ROLLBACK");
      process.exit(1);
    }
    console.log(`Preserving ${adminsRes.rowCount} platform-admin login(s): ${adminsRes.rows.map((a) => a.email).join(", ")}`);

    let holding = await client.query("SELECT id FROM institutions WHERE name = $1", [HOLDING_INSTITUTION_NAME]);
    let holdingId;
    if (holding.rowCount > 0) {
      holdingId = holding.rows[0].id;
      console.log(`Reusing existing holding institution (${holdingId}).`);
    } else {
      const created = await client.query(
        "INSERT INTO institutions (name) VALUES ($1) RETURNING id",
        [HOLDING_INSTITUTION_NAME]
      );
      holdingId = created.rows[0].id;
      console.log(`Created holding institution (${holdingId}).`);
    }

    await client.query(
      "UPDATE staff SET institution_id = $1 WHERE is_platform_admin = true",
      [holdingId]
    );

    const deleted = await client.query(
      "DELETE FROM institutions WHERE id != $1 RETURNING id, name",
      [holdingId]
    );
    console.log(`Deleted ${deleted.rowCount} institution(s) and everything under them:`);
    for (const row of deleted.rows) console.log(`  - ${row.name} (${row.id})`);

    await client.query("COMMIT");
    console.log("\nDone. Every institution's data is gone except the holding institution above, and platform-admin logins are unchanged.");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
