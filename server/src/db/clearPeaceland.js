// Removes the Peaceland University, Enugu DEMO data (2026-10-05).
//
//   node src/db/clearPeaceland.js          (shows what would be removed)
//   node src/db/clearPeaceland.js --yes    (removes it)
//
// Deletes the institution "PLU"; everything that belongs to it (staff,
// students, courses, applications, admissions, fees...) goes with it.
// Safety: refuses unless every staff email of the institution ends with
// @peacelanduni.edu.ng (use --force to override).
import { pool } from "./pool.js";

const YES = process.argv.includes("--yes");
const FORCE = process.argv.includes("--force");
const DOMAIN = "peacelanduni.edu.ng";

async function main() {
  const client = await pool.connect();
  try {
    const inst = (await client.query("SELECT id, name FROM institutions WHERE short_name = 'PLU'")).rows[0];
    if (!inst) { console.log("Peaceland (PLU) is not in this database. Nothing to clear."); return; }
    const odd = (await client.query("SELECT email FROM staff WHERE institution_id = $1 AND lower(email) NOT LIKE $2", [inst.id, `%@${DOMAIN}`])).rows;
    if (odd.length && !FORCE) {
      console.error(`Stopped: ${odd.length} staff account(s) in PLU do not use @${DOMAIN} (e.g. ${odd[0].email}). Someone may have added real people. Use --force only if you are sure.`);
      process.exitCode = 1;
      return;
    }
    const q = async (sql) => (await client.query(sql, [inst.id])).rows[0].n;
    const info = {
      staff: await q("SELECT count(*)::int n FROM staff WHERE institution_id = $1"),
      students: await q("SELECT count(*)::int n FROM students WHERE institution_id = $1"),
      courses: await q("SELECT count(*)::int n FROM courses WHERE institution_id = $1"),
      applications: await q("SELECT count(*)::int n FROM applications WHERE institution_id = $1"),
    };
    console.log(`${inst.name}: ${info.staff} staff, ${info.students} students, ${info.courses} courses, ${info.applications} applications.`);
    if (!YES) { console.log("\nNothing removed. Run again with --yes to remove all of it."); return; }
    await client.query("BEGIN");
    await client.query("DELETE FROM institutions WHERE id = $1", [inst.id]);
    await client.query("COMMIT");
    console.log("\nRemoved. Peaceland demo data is gone.");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("FAILED - nothing was removed.\n", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
