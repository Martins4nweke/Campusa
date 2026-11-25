// Adds the courses of the department's curriculum list (curriculum.json) that are missing from the app. Preview by default.
//   node src/db/addMissingCourses.js          -> shows what it WOULD add (nothing is written)
//   node src/db/addMissingCourses.js --go     -> adds them
// Each new course gets the level, semester, credit units and compulsory (C) status of the list, the academic session and
// programme your existing courses of this department use, and NO lecturer yet (assign one in the app). Existing courses are
// never changed. A student roster fills the way it always does (automatic rosters, or "Sync rosters now").
// Settings (environment): INSTITUTION (default DUFUHS), DEPARTMENT (default Physiotherapy).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const GO = process.argv.includes("--go");
const INSTITUTION = process.env.INSTITUTION || "DUFUHS";
const DEPARTMENT = process.env.DEPARTMENT || "Physiotherapy";
const norm = (c) => String(c || "").toUpperCase().replace(/^DUFUHS-/, "").replace(/\s+/g, "");
const list = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "curriculum.json"), "utf8"));

try {
  const insts = (await pool.query("SELECT id, name FROM institutions WHERE lower(short_name) = lower($1) OR name ILIKE $2", [INSTITUTION, `%${INSTITUTION}%`])).rows;
  if (insts.length !== 1) throw new Error(`${insts.length ? "More than one" : "No"} institution matches "${INSTITUTION}". Set INSTITUTION.`);
  const inst = insts[0];
  const deps = (await pool.query("SELECT id, name FROM departments WHERE institution_id = $1 AND name ILIKE $2", [inst.id, `%${DEPARTMENT}%`])).rows;
  if (deps.length !== 1) throw new Error(`${deps.length ? "More than one" : "No"} department matches "${DEPARTMENT}". Set DEPARTMENT.`);
  const dep = deps[0];
  const have = (await pool.query("SELECT code, academic_session_id, programme_id, term, level FROM courses WHERE institution_id = $1 AND department_id = $2 AND archived_at IS NULL", [inst.id, dep.id])).rows;
  const haveCodes = new Set(have.map((c) => norm(c.code)));
  const missing = list.filter((c) => !haveCodes.has(norm(c.code)));

  // The session and programme the department's own DPT-level courses (100 to 600) use: the most common pair.
  const tally = new Map();
  for (const c of have.filter((c) => c.level >= 100 && c.level <= 600)) { const k = `${c.academic_session_id}|${c.programme_id}`; tally.set(k, (tally.get(k) || 0) + 1); }
  const best = [...tally.entries()].sort((a, b) => b[1] - a[1])[0];
  if (!best) throw new Error("This department has no courses at 100 to 600 Level to copy the session and programme from. Stopped.");
  const [sessionId, programmeId] = best[0].split("|").map((x) => (x === "null" ? null : x));
  const sessName = sessionId ? (await pool.query("SELECT name FROM academic_sessions WHERE id = $1", [sessionId])).rows[0]?.name : null;
  const progName = programmeId ? (await pool.query("SELECT name FROM programmes WHERE id = $1", [programmeId])).rows[0]?.name : null;
  // Write the semester the way the existing courses write it.
  const termOf = (sem) => have.map((c) => c.term).filter(Boolean).find((t) => String(t).toLowerCase().startsWith(sem.toLowerCase())) || sem;

  console.log(`${inst.name} / ${dep.name}`);
  console.log(`Session: ${sessName || "(none)"}   Programme: ${progName || "(none)"}   (copied from the ${best[1]} existing 100-600 Level courses)`);
  console.log(`${list.length} courses in the list, ${missing.length} missing from the app.\n`);
  let added = 0, skipped = 0;
  for (const c of missing) {
    const code = c.pdfCode.trim().toUpperCase();
    console.log(`  ${code.padEnd(16)} ${c.level}L ${c.semester.padEnd(6)} ${String(c.units ?? "?").padStart(2)}u  ${c.title}`);
    if (!GO) continue;
    const r = await pool.query(
      `INSERT INTO courses (institution_id, code, title, department_id, academic_session_id, level, term, programme_id, approval_status, approved_at, credit_units, course_status)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,'approved',now(),$9,'C') ON CONFLICT DO NOTHING`,
      [inst.id, code, c.title, dep.id, sessionId, c.level, termOf(c.semester), programmeId, c.units || 3]);
    if (r.rowCount) added++; else { skipped++; console.log("      (skipped: that code is already used in this session)"); }
  }
  if (GO) {
    console.log(`\nAdded ${added}${skipped ? `, skipped ${skipped}` : ""}.`);
    if (added && programmeId) {
      try { const { syncAutoRoster } = await import("../lib/autoRoster.js"); const s = await syncAutoRoster({ institutionId: inst.id, programmeIds: [programmeId] }); console.log(`Rosters: ${s.added} roster entries added for ${s.students} students.${s.message ? ` ${s.message}` : ""}`); }
      catch (e) { console.log(`Rosters were not synced (${e.message}). Use "Sync rosters now" in the app.`); }
    }
  } else console.log(`\nWOULD add ${missing.length}. Nothing was changed.`);
} catch (e) {
  console.error("Stopped:", e.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
