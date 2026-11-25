// Adds lecturer accounts to ONE department of an existing institution (2026-11-25). Safe to run twice:
// an email that already exists is not touched, except that it is put in the department if it has none.
//   node src/db/addLecturers.js            -> shows what it WOULD do (nothing is written)
//   node src/db/addLecturers.js --go       -> does it
// Settings (environment): LECTURER_PASSWORD (required), INSTITUTION (short name or part of the name, default DUFUHS),
// DEPARTMENT (part of the department name, default Physiotherapy).
// The password is saved directly, so it does not have to meet the sign-up rules (a short shared start password is fine
// here); whoever changes it later in the app is held to those rules.
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";

const GO = process.argv.includes("--go");
const PASSWORD = process.env.LECTURER_PASSWORD || "";
const INSTITUTION = process.env.INSTITUTION || "DUFUHS";
const DEPARTMENT = process.env.DEPARTMENT || "Physiotherapy";
const EMAILS = (process.env.LECTURER_EMAILS || "").split(/[\s,;]+/).map((e) => e.trim().toLowerCase()).filter(Boolean);

// Real names, if you have them: LECTURER_NAMES="email=Full Name;email2=Full Name 2". An account that already exists gets the
// name too (that is how a wrong name is corrected).
const NAMES = Object.fromEntries((process.env.LECTURER_NAMES || "").split(";").map((p) => p.split("=")).filter((p) => p.length === 2).map(([e, n]) => [e.trim().toLowerCase(), n.trim()]));
// A temporary display name from the email (the lecturer or you can correct it later): "ojukwucs" -> "Ojukwucs".
const nameOf = (email) => NAMES[email] || email.split("@")[0].replace(/[._-]+/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());

try {
  if (!PASSWORD) throw new Error("Set LECTURER_PASSWORD.");
  if (!EMAILS.length) throw new Error("Set LECTURER_EMAILS (separated by commas).");
  const insts = (await pool.query("SELECT id, name, short_name FROM institutions WHERE lower(short_name) = lower($1) OR name ILIKE $2", [INSTITUTION, `%${INSTITUTION}%`])).rows;
  if (insts.length !== 1) {
    const all = (await pool.query("SELECT name, short_name FROM institutions ORDER BY name")).rows;
    throw new Error(`${insts.length ? "More than one" : "No"} institution matches "${INSTITUTION}". Institutions here: ${all.map((i) => `${i.name} (${i.short_name || "-"})`).join("; ")}. Set INSTITUTION to one of them.`);
  }
  const inst = insts[0];
  const deps = (await pool.query("SELECT id, name FROM departments WHERE institution_id = $1 AND name ILIKE $2", [inst.id, `%${DEPARTMENT}%`])).rows;
  if (deps.length !== 1) {
    const all = (await pool.query("SELECT name FROM departments WHERE institution_id = $1 ORDER BY name", [inst.id])).rows;
    throw new Error(`${deps.length ? "More than one" : "No"} department at ${inst.name} matches "${DEPARTMENT}". Departments: ${all.map((d) => d.name).join("; ") || "(none)"}. Set DEPARTMENT to one of them.`);
  }
  const dep = deps[0];
  console.log(`${GO ? "Adding" : "WOULD add"} lecturers at ${inst.name} to ${dep.name}:`);
  const hash = GO ? await bcrypt.hash(PASSWORD, 10) : null;
  for (const email of EMAILS) {
    const have = (await pool.query("SELECT id, institution_id, department_id FROM staff WHERE lower(email) = $1", [email])).rows[0];
    if (have && have.institution_id !== inst.id) { console.log(`  ${email}: already used at another institution, skipped`); continue; }
    if (have) {
      if (NAMES[email]) { if (GO) await pool.query("UPDATE staff SET full_name = $2 WHERE id = $1", [have.id, NAMES[email]]); console.log(`  ${email}: name set to "${NAMES[email]}"`); }
      if (have.department_id) console.log(`  ${email}: already has an account and a department, left as it is`);
      else {
        if (GO) await pool.query("UPDATE staff SET department_id = $2 WHERE id = $1", [have.id, dep.id]);
        console.log(`  ${email}: already had an account, put in ${dep.name} (password not changed)`);
      }
      continue;
    }
    if (GO) await pool.query("INSERT INTO staff (institution_id, email, password_hash, full_name, department_id) VALUES ($1,$2,$3,$4,$5)", [inst.id, email, hash, nameOf(email), dep.id]);
    console.log(`  ${email}: ${GO ? "created" : "would be created"} as "${nameOf(email)}"`);
  }
  if (!GO) console.log("\nNothing was written. Run again with --go to do it.");
} catch (err) {
  console.error("STOPPED - nothing was added.\n", err.message);
  process.exitCode = 1;
} finally {
  await pool.end();
}
