// Change one student's email everywhere it is stored for them:
// the student record, every course roster row, and every exam roster row.
// Usage (from the server folder):
//   node src/db/changeStudentEmail.js --institution SHORT --from old@x.com --to new@x.com          (dry run)
//   node src/db/changeStudentEmail.js --institution SHORT --from old@x.com --to new@x.com --yes    (apply)
// Matches the student by their current email inside that institution only.
import { pool } from "./pool.js";

const args = process.argv.slice(2);
const val = (flag) => { const i = args.indexOf(flag); return i >= 0 ? args[i + 1] : null; };
const short = val("--institution");
const from = (val("--from") || "").trim().toLowerCase();
const to = (val("--to") || "").trim();
const apply = args.includes("--yes");
if (!short || !from || !to || !to.includes("@")) {
  console.error("Usage: node src/db/changeStudentEmail.js --institution SHORT --from old@x.com --to new@x.com [--yes]");
  process.exit(1);
}

const inst = await pool.query("SELECT id FROM institutions WHERE short_name = $1", [short]);
if (inst.rowCount === 0) { console.error(`Institution "${short}" not found.`); process.exit(1); }
const institutionId = inst.rows[0].id;

const found = await pool.query(
  "SELECT id, matric_number, full_name FROM students WHERE institution_id = $1 AND lower(email) = $2",
  [institutionId, from]
);
if (found.rowCount === 0) { console.error(`No student at ${short} has the email ${from}.`); process.exit(1); }
if (found.rowCount > 1) {
  console.error(`More than one student has ${from}; refusing to guess:`);
  for (const s of found.rows) console.error(`  ${s.matric_number}  ${s.full_name}`);
  process.exit(1);
}
const s = found.rows[0];

const clash = await pool.query(
  "SELECT matric_number, full_name FROM students WHERE institution_id = $1 AND lower(email) = $2 AND id <> $3",
  [institutionId, to.toLowerCase(), s.id]
);
if (clash.rowCount > 0) {
  console.error(`${to} already belongs to another student (${clash.rows[0].matric_number}, ${clash.rows[0].full_name}). Nothing changed.`);
  process.exit(1);
}

const counts = {
  course: (await pool.query(
    `SELECT count(*)::int n FROM course_roster r JOIN courses c ON c.id = r.course_id
     WHERE c.institution_id = $1 AND r.matric_number = $2`, [institutionId, s.matric_number])).rows[0].n,
  exam: (await pool.query(
    `SELECT count(*)::int n FROM exam_roster r JOIN exams e ON e.id = r.exam_id
     WHERE e.institution_id = $1 AND r.matric_number = $2`, [institutionId, s.matric_number])).rows[0].n,
};
console.log(`Student: ${s.full_name} (${s.matric_number})`);
console.log(`  ${from}  ->  ${to}`);
console.log(`  will update: 1 student record, ${counts.course} course roster row(s), ${counts.exam} exam roster row(s)`);
if (!apply) { console.log("\nDry run only. Add --yes to apply."); await pool.end(); process.exit(0); }

const client = await pool.connect();
try {
  await client.query("BEGIN");
  await client.query("UPDATE students SET email = $2 WHERE id = $1", [s.id, to]);
  await client.query(
    `UPDATE course_roster r SET email = $3 FROM courses c
     WHERE c.id = r.course_id AND c.institution_id = $1 AND r.matric_number = $2`, [institutionId, s.matric_number, to]);
  await client.query(
    `UPDATE exam_roster r SET email = $3 FROM exams e
     WHERE e.id = r.exam_id AND e.institution_id = $1 AND r.matric_number = $2`, [institutionId, s.matric_number, to]);
  await client.query("COMMIT");
  console.log("\nDone. The new email is now on her student record and all her course and exam rosters.");
} catch (err) {
  await client.query("ROLLBACK");
  console.error("Failed, nothing changed:", err.message);
  process.exitCode = 1;
} finally {
  client.release();
  await pool.end();
}
