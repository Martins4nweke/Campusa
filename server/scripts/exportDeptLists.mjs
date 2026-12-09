// Read-only export of a department's staff names and courses to CSV.
// Run from the server folder:  node scripts/exportDeptLists.mjs physio [outFolder]
// "physio" is matched (case-insensitive) against department name or short code.
// Nothing is written to the database. Emails and password hashes are NOT exported.
import "dotenv/config";
import fs from "node:fs";
import path from "node:path";
import pg from "pg";

const term = process.argv[2] || "physio";
const outDir = process.argv[3] || ".";
fs.mkdirSync(outDir, { recursive: true });
const url = process.env.DATABASE_URL || "";
if (!url) {
  console.error("DATABASE_URL is not set (run this from the server folder where .env lives).");
  process.exit(1);
}
const pool = new pg.Pool({ connectionString: url, ssl: /localhost|127\.0\.0\.1/.test(url) ? false : { rejectUnauthorized: false } });
const csv = (rows, cols) =>
  [cols.join(",")]
    .concat(rows.map((r) => cols.map((c) => `"${String(r[c] ?? "").replace(/"/g, '""')}"`).join(",")))
    .join("\r\n");

try {
  const like = `%${term}%`;
  const depts = (await pool.query(`SELECT d.id, d.name, d.short_code, i.name AS institution FROM departments d JOIN institutions i ON i.id = d.institution_id WHERE d.name ILIKE $1 OR d.short_code ILIKE $1`, [like])).rows;
  if (!depts.length) throw new Error(`No department matches "${term}".`);
  console.log("Departments matched:");
  depts.forEach((d) => console.log(`  ${d.institution} | ${d.name} (${d.short_code})`));
  const ids = depts.map((d) => d.id);
  const staff = (
    await pool.query(
      `SELECT s.full_name, d.short_code AS department, i.name AS institution FROM staff s
         JOIN departments d ON d.id = s.department_id JOIN institutions i ON i.id = s.institution_id
        WHERE s.department_id = ANY($1) ORDER BY s.full_name`,
      [ids]
    )
  ).rows;
  const courses = (
    await pool.query(
      `SELECT c.code, c.title, c.level, c.term, c.credit_units, d.short_code AS department FROM courses c
         JOIN departments d ON d.id = c.department_id WHERE c.department_id = ANY($1) ORDER BY c.code`,
      [ids]
    )
  ).rows;
  fs.writeFileSync(path.join(outDir, "varsitor-staff.csv"), "﻿" + csv(staff, ["institution", "department", "full_name"]));
  fs.writeFileSync(path.join(outDir, "varsitor-courses.csv"), "﻿" + csv(courses, ["department", "code", "title", "level", "term", "credit_units"]));
  console.log(`Wrote ${staff.length} staff and ${courses.length} courses to ${path.resolve(outDir)}`);
} catch (e) {
  console.error("Export failed:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
