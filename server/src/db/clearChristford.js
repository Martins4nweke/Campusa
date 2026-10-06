// Removes the ChristFord University DEMO data.
//
//   node src/db/clearChristford.js          (shows what would be removed)
//   node src/db/clearChristford.js --yes    (removes it)
//
// Deletes the institution "CFU"; everything that belongs to it (staff,
// students, courses, exams, applications, admissions, fees...) goes with it.
// Safety: refuses unless every staff e-mail of the institution is a
// martins.nweke+cfu.<tag>@gmail.com address (use --force to override).
import { pool } from "./pool.js";

const YES = process.argv.includes("--yes");
const FORCE = process.argv.includes("--force");

async function main() {
  const client = await pool.connect();
  try {
    const inst = (await client.query("SELECT id, name FROM institutions WHERE short_name = 'CFU'")).rows[0];
    if (!inst) { console.log("ChristFord (CFU) is not in this database. Nothing to clear."); return; }
    const odd = (await client.query("SELECT email FROM staff WHERE institution_id = $1 AND lower(email) NOT LIKE 'martins.nweke+cfu.%@gmail.com'", [inst.id])).rows;
    if (odd.length && !FORCE) {
      console.error(`Stopped: ${odd.length} staff account(s) in CFU are not demo addresses (e.g. ${odd[0].email}). Someone may have registered real staff there. Use --force only if you are sure.`);
      process.exitCode = 1;
      return;
    }
    const q = async (sql) => (await client.query(sql, [inst.id])).rows[0].n;
    console.log(`${inst.name}: ${await q("SELECT count(*)::int n FROM staff WHERE institution_id = $1")} staff, ${await q("SELECT count(*)::int n FROM students WHERE institution_id = $1")} students, ${await q("SELECT count(*)::int n FROM courses WHERE institution_id = $1")} courses, ${await q("SELECT count(*)::int n FROM applications WHERE institution_id = $1")} applications.`);
    if (!YES) { console.log("\nNothing removed. Run again with --yes to remove all of it."); return; }
    const keys = (await client.query("SELECT letterhead_key, vc_signature_key, registrar_signature_key, accounts_signature_key, stamp_key, logo_key FROM institutions WHERE id = $1", [inst.id])).rows[0];
    await client.query("BEGIN");
    await client.query("DELETE FROM institutions WHERE id = $1", [inst.id]);
    await client.query("COMMIT");
    console.log("\nRemoved. ChristFord demo data is gone.");
    try {
      const { institutionAssets } = await import("../lib/storage.js");
      let n = 0;
      for (const k of Object.values(keys || {})) if (k) { await institutionAssets.removeObject(k); n++; }
      if (n) console.log(`Its ${n} uploaded images were removed too.`);
    } catch { /* storage not configured here - nothing to remove */ }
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
