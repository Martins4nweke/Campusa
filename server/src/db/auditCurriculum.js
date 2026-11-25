// Compares ONE department's courses with a curriculum list (curriculum.json, next to this file) and reports the differences.
// It changes nothing unless you add --go with MAKE_COMPULSORY=yes (then every course of the department that is in the list is marked C).
//   node src/db/auditCurriculum.js              -> report only
// Settings (environment): INSTITUTION (short name or part of the name, default DUFUHS), DEPARTMENT (default Physiotherapy),
// MAKE_COMPULSORY=yes with --go to set the status of the listed courses to C.
// CLEAN_ROSTER=yes with --go archives the unregistered roster entries above the student's level (part 4).
// Part 2 of the report: students whose level is LOWER than the level of a course they are on the roster of.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const GO = process.argv.includes("--go");
const INSTITUTION = process.env.INSTITUTION || "DUFUHS";
const DEPARTMENT = process.env.DEPARTMENT || "Physiotherapy";
const here = path.dirname(fileURLToPath(import.meta.url));
const list = JSON.parse(fs.readFileSync(path.join(here, "curriculum.json"), "utf8"));
const norm = (c) => String(c || "").toUpperCase().replace(/^DUFUHS-/, "").replace(/\s+/g, "");
const normTitle = (t) => String(t || "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
const wanted = new Map(list.map((c) => [norm(c.code), c]));

try {
  const insts = (await pool.query("SELECT id, name, short_name FROM institutions WHERE lower(short_name) = lower($1) OR name ILIKE $2", [INSTITUTION, `%${INSTITUTION}%`])).rows;
  if (insts.length !== 1) throw new Error(`${insts.length ? "More than one" : "No"} institution matches "${INSTITUTION}". Set INSTITUTION.`);
  const inst = insts[0];
  const deps = (await pool.query("SELECT id, name FROM departments WHERE institution_id = $1 AND name ILIKE $2", [inst.id, `%${DEPARTMENT}%`])).rows;
  if (deps.length !== 1) throw new Error(`${deps.length ? "More than one" : "No"} department matches "${DEPARTMENT}". Set DEPARTMENT.`);
  const dep = deps[0];
  const rows = (await pool.query(
    `SELECT c.id, c.code, c.title, c.level, c.term, c.credit_units, c.course_status, c.archived_at, s.name AS session
       FROM courses c LEFT JOIN academic_sessions s ON s.id = c.academic_session_id
      WHERE c.institution_id = $1 AND c.department_id = $2 AND c.archived_at IS NULL ORDER BY c.code`, [inst.id, dep.id])).rows;
  console.log(`${inst.name} / ${dep.name}: ${rows.length} courses in the app, ${list.length} in the curriculum list.\n`);

  const have = new Map();
  for (const r of rows) { const k = norm(r.code); if (!have.has(k)) have.set(k, []); have.get(k).push(r); }
  const missing = [...wanted.keys()].filter((k) => !have.has(k));
  const extra = [...have.keys()].filter((k) => !wanted.has(k));
  console.log(`1. In the curriculum list but NOT in the app (${missing.length}):`);
  for (const k of missing) { const c = wanted.get(k); console.log(`   ${c.pdfCode}  ${c.title}  (${c.level} Level, ${c.semester} semester, ${c.units ?? "?"} units)`); }
  console.log(`\n2. In the app but NOT in the curriculum list (${extra.length}):`);
  for (const k of extra) for (const r of have.get(k)) console.log(`   ${r.code}  ${r.title}  (${r.level ?? "no"} Level)`);

  console.log("\n3. Differences for courses in both:");
  let diffs = 0;
  for (const [k, c] of wanted) for (const r of have.get(k) || []) {
    const d = [];
    if (r.level != null && Number(r.level) !== c.level) d.push(`level is ${r.level}, list says ${c.level}`);
    if (r.level == null) d.push(`no level set, list says ${c.level}`);
    if (r.term && !String(r.term).toLowerCase().startsWith(c.semester.toLowerCase())) d.push(`semester is ${r.term}, list says ${c.semester}`);
    if (c.units != null && r.credit_units != null && Number(r.credit_units) !== c.units) d.push(`units ${r.credit_units}, list says ${c.units}`);
    if (normTitle(r.title) !== normTitle(c.title)) d.push(`title "${r.title}", list says "${c.title}"`);
    if ((r.course_status || "C") !== "C") d.push(`status is ${r.course_status}, should be C`);
    if (d.length) { diffs++; console.log(`   ${r.code}${r.session ? ` [${r.session}]` : ""}: ${d.join("; ")}`); }
  }
  if (!diffs) console.log("   none");

  const low = (await pool.query(
    `SELECT s.matric_number, s.full_name, s.current_level, c.code, c.level AS course_level, r.registered_at
       FROM course_roster r JOIN courses c ON c.id = r.course_id JOIN students s ON s.matric_number = r.matric_number AND s.institution_id = c.institution_id
      WHERE c.institution_id = $1 AND c.department_id = $2 AND r.archived_at IS NULL AND c.archived_at IS NULL
        AND s.current_level IS NOT NULL AND c.level IS NOT NULL AND c.level > s.current_level
      ORDER BY s.current_level, s.matric_number, c.code`, [inst.id, dep.id])).rows;
  console.log(`\n4. Students on the roster of a course ABOVE their level (${low.length} roster entries):`);
  const by = new Map();
  for (const r of low) { const k = `${r.matric_number} ${r.full_name} (${r.current_level}L)`; if (!by.has(k)) by.set(k, []); by.get(k).push(`${r.code} ${r.course_level}L${r.registered_at ? " REGISTERED" : ""}`); }
  for (const [k, v] of by) console.log(`   ${k}: ${v.join(", ")}`);
  if (!low.length) console.log("   none");

  if (process.env.MAKE_COMPULSORY === "yes") {
    const ids = rows.filter((r) => wanted.has(norm(r.code)) && (r.course_status || "C") !== "C").map((r) => r.id);
    console.log(`\n${GO ? "Marking" : "WOULD mark"} ${ids.length} course(s) as compulsory (C).`);
    if (GO && ids.length) await pool.query("UPDATE courses SET course_status = 'C' WHERE id = ANY($1::uuid[])", [ids]);
  }
  // CLEAN_ROSTER=yes (with --go): archive the roster entries of part 4 that the student has NOT registered. Archived rows are
  // hidden from the student and the coordinator's roster, are not deleted, and are not re-added by the automatic roster.
  if (process.env.CLEAN_ROSTER === "yes") {
    const res = await pool.query(
      `SELECT r.id FROM course_roster r JOIN courses c ON c.id = r.course_id JOIN students s ON s.matric_number = r.matric_number AND s.institution_id = c.institution_id
        WHERE c.institution_id = $1 AND c.department_id = $2 AND r.archived_at IS NULL AND c.archived_at IS NULL AND r.registered_at IS NULL
          AND s.current_level IS NOT NULL AND c.level IS NOT NULL AND c.level > s.current_level`, [inst.id, dep.id]);
    console.log(`\n${GO ? "Archiving" : "WOULD archive"} ${res.rowCount} unregistered roster entr${res.rowCount === 1 ? "y" : "ies"} above the student's level.`);
    if (GO && res.rowCount) await pool.query("UPDATE course_roster SET archived_at = now() WHERE id = ANY($1::uuid[])", [res.rows.map((r) => r.id)]);
  }
  if (!GO) console.log("\nNothing was changed.");
} catch (e) {
  console.error("Stopped:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
