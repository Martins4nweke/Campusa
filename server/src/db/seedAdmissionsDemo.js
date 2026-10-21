// Admissions demo, ADD-ONLY. Prepares DUFUHS so the whole admission
// journey can be shown (and filmed by VideoScript) with demo accounts:
// admissions setup -> application -> entrance test -> cut-off -> registrar.
//
// Safe by design:
//   - never deletes anything and never changes a real person's account;
//   - every row it creates is clearly labelled "(Demo)" or uses a demo.* email;
//   - existing settings (an open session, an admissions office that already
//     has a head, ...) are left exactly as they are and reported instead;
//   - safe to run again: the second run only reports "already there".
//
//   node src/db/seedAdmissionsDemo.js               (create, with roles assigned)
//   node src/db/seedAdmissionsDemo.js --leave-roles (accounts only, so the
//        "assign the roles" video can show the institution admin doing it)
//   node src/db/seedAdmissionsDemo.js --dry-run     (show what would happen; changes nothing)
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";

// SAFETY (2026-10-21): the accounts above get a publicly known password (including an institution admin and a
// registrar), so this must never run against the live database. Like seed.js, it refuses unless DATABASE_URL points
// at this computer, or VARSITOR_DEMO_DB=yes is set on purpose for a demo database kept online.
{
  const url = process.env.DATABASE_URL || "";
  const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) || /^postgres(ql)?:\/\/(localhost|127\.0\.0\.1)/.test(url);
  if (!local && process.env.VARSITOR_DEMO_DB !== "yes") {
    console.error("Not run: DATABASE_URL is not on this computer. The admissions demo creates logins with a publicly known password, so it is for a demo copy only (set VARSITOR_DEMO_DB=yes only for a demo database kept online).");
    process.exit(1);
  }
}

const SHORT = process.env.DEMO_INSTITUTION || "DUFUHS";
const PASSWORD = process.env.DEMO_PASSWORD || "Demo-Varsitor-2026";
const DRY = process.argv.includes("--dry-run");
const LEAVE_ROLES = process.argv.includes("--leave-roles");

const STAFF = [
  { key: "admin", role: "Institution admin", email: "demo.admin@dufuhs.edu.ng", name: "Ada Okafor (Demo institution admin)" },
  { key: "admissions", role: "Admissions office", email: "demo.admissions@dufuhs.edu.ng", name: "Bola Adeyemi (Demo admissions officer)" },
  { key: "hod", role: "Academic HOD", email: "demo.hod@dufuhs.edu.ng", name: "Chinedu Eze (Demo HOD, Nursing Science)" },
  { key: "registrar", role: "Registrar", email: "demo.registrar@dufuhs.edu.ng", name: "Dupe Bello (Demo registrar)" },
];
const APPLICANT = { email: "demo.applicant@example.com" };

const log = [];
const say = (s) => { log.push(s); console.log(s); };

async function main() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const inst = (await client.query("SELECT * FROM institutions WHERE lower(short_name) = lower($1)", [SHORT])).rows[0];
    if (!inst) throw new Error(`No institution with short name ${SHORT}. Run this against the database that has the demo university.`);
    let where = "the database in DATABASE_URL";
    try { const u = new URL(process.env.DATABASE_URL); where = `${u.hostname}${u.port ? ":" + u.port : ""}${u.pathname}`; } catch {}
    say(`Database: ${where}  (host only; no password shown)`);
    say(`Institution: ${inst.name} (${inst.short_name})`);
    const hash = await bcrypt.hash(PASSWORD, 10);

    // 1. Staff demo accounts (a staff email is unique across Varsitor).
    const staff = {};
    for (const s of STAFF) {
      const found = (await client.query("SELECT id, institution_id FROM staff WHERE lower(email) = lower($1)", [s.email])).rows[0];
      if (found && found.institution_id !== inst.id) throw new Error(`${s.email} already belongs to another institution; stopping without changes.`);
      if (found) { staff[s.key] = found.id; say(`  staff ${s.email}: already there (password not changed)`); continue; }
      staff[s.key] = (await client.query(
        "INSERT INTO staff (institution_id, email, password_hash, full_name) VALUES ($1,$2,$3,$4) RETURNING id",
        [inst.id, s.email, hash, s.name]
      )).rows[0].id;
      say(`  staff ${s.email}: created`);
    }

    // 2. A demo faculty to hold the two departments.
    const faculty = await upsertByCode(client, "faculties", inst.id, "DEMO-FHS",
      "INSERT INTO faculties (institution_id, name, short_code) VALUES ($1, 'Faculty of Health Sciences (Demo)', 'DEMO-FHS') RETURNING id");

    // 3. The admissions office: one per institution. Reuse it when it exists.
    let admissions = (await client.query("SELECT id, name, head_staff_id FROM departments WHERE institution_id = $1 AND is_admissions", [inst.id])).rows[0];
    if (admissions) say(`  admissions office: using the existing "${admissions.name}"`);
    else {
      admissions = (await client.query(
        "INSERT INTO departments (institution_id, faculty_id, name, short_code, is_admissions) VALUES ($1,$2,'Admissions Office (Demo)','DEMO-ADM',true) RETURNING id, name, head_staff_id",
        [inst.id, faculty]
      )).rows[0];
      say(`  admissions office: created "Admissions Office (Demo)"`);
    }

    // 4. An academic department with a programme that accepts applications.
    const dept = await upsertByCode(client, "departments", inst.id, "DEMO-NSC",
      "INSERT INTO departments (institution_id, faculty_id, name, short_code) VALUES ($1, $2, 'Nursing Science (Demo)', 'DEMO-NSC') RETURNING id", [faculty]);
    let prog = (await client.query("SELECT id, accepting_applications FROM programmes WHERE department_id = $1 AND name = 'B.N.Sc. Nursing Science (Demo)'", [dept])).rows[0];
    if (!prog) {
      prog = (await client.query(
        `INSERT INTO programmes (institution_id, department_id, name, duration_years, degree_awarded, accepting_applications, entrance_exam_cutoff)
         VALUES ($1,$2,'B.N.Sc. Nursing Science (Demo)',5,'B.N.Sc.',true,NULL) RETURNING id, accepting_applications`,
        [inst.id, dept]
      )).rows[0];
      say("  programme B.N.Sc. Nursing Science (Demo): created, accepting applications (cut-off left for the video)");
    } else if (!prog.accepting_applications) {
      await client.query("UPDATE programmes SET accepting_applications = true WHERE id = $1", [prog.id]);
      say("  programme B.N.Sc. Nursing Science (Demo): now accepting applications");
    } else say("  programme B.N.Sc. Nursing Science (Demo): already there");

    // 5. Admission session and the portal. Only fills what is empty.
    if (!inst.application_session_id) {
      let sess = (await client.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND name = '2026/2027'", [inst.id])).rows[0];
      if (!sess) sess = (await client.query("INSERT INTO academic_sessions (institution_id, name) VALUES ($1,'2026/2027') RETURNING id", [inst.id])).rows[0];
      await client.query("UPDATE institutions SET application_session_id = $2 WHERE id = $1", [inst.id, sess.id]);
      say("  admission session: set to 2026/2027");
    } else say("  admission session: already chosen (left as it is)");
    if (!inst.applications_open) {
      await client.query("UPDATE institutions SET applications_open = true WHERE id = $1", [inst.id]);
      say("  application portal: opened");
    } else say("  application portal: already open");
    if (inst.application_close_date && new Date(inst.application_close_date) < new Date()) {
      say(`  WARNING: the closing date ${inst.application_close_date.toISOString?.().slice(0, 10) ?? inst.application_close_date} has passed, so the portal shows as closed. Change it in Admissions setup (not changed here).`);
    }

    // 6. Roles. Skipped with --leave-roles so the video can show assigning them.
    if (!LEAVE_ROLES) {
      await setIfFalse(client, staff.admin, "is_institution_coordinator", "demo.admin is institution admin");
      await setIfFalse(client, staff.registrar, "is_registrar", "demo.registrar is registrar");
      await client.query("UPDATE staff SET department_id = $2 WHERE id = $1 AND department_id IS NULL", [staff.admissions, admissions.id]);
      await client.query("UPDATE staff SET department_id = $2 WHERE id = $1 AND department_id IS NULL", [staff.hod, dept]);
      if (!admissions.head_staff_id) {
        await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [admissions.id, staff.admissions]);
        say("  demo.admissions is head of the admissions office");
      } else if (admissions.head_staff_id !== staff.admissions) say("  admissions office already has a head (left as it is): sign in as that person for the admissions videos");
      await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1 AND head_staff_id IS NULL", [dept, staff.hod]);
      say("  demo.hod is head of Nursing Science (Demo)");
    } else say("  roles: left unassigned (--leave-roles)");

    // 7. A demo applicant with a verified portal account but no application yet,
    //    so the "apply" video can fill in the form. Another applicant can always
    //    sign up on camera through the advert link.
    const ap = (await client.query("SELECT id FROM applicants WHERE institution_id = $1 AND lower(email) = lower($2)", [inst.id, APPLICANT.email])).rows[0];
    if (ap) say(`  applicant ${APPLICANT.email}: already there (password not changed)`);
    else {
      await client.query("INSERT INTO applicants (institution_id, email, password_hash, email_verified_at) VALUES ($1,$2,$3,now())", [inst.id, APPLICANT.email, hash]);
      say(`  applicant ${APPLICANT.email}: created (email marked verified)`);
    }

    if (DRY) { await client.query("ROLLBACK"); say("\nDry run: nothing was saved."); }
    else await client.query("COMMIT");

    const site = `/apply/${inst.short_name}`;
    console.log(`\nApplication portal: ${site}`);
    console.log(`Demo password for every account created above: ${process.env.DEMO_PASSWORD ? "(the DEMO_PASSWORD you set)" : PASSWORD}`);
    console.log("Add these on VideoScript's Connect page -> Demo accounts:");
    for (const s of STAFF) console.log(`  ${s.role.padEnd(18)} ${s.email}  (sign-in page /staff/login)`);
    console.log(`  ${"Applicant".padEnd(18)} ${APPLICANT.email}  (sign-in page ${site})`);
  } catch (e) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("Stopped, nothing was saved: " + e.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}

async function upsertByCode(client, table, instId, code, insertSql, extra = []) {
  const found = (await client.query(`SELECT id FROM ${table} WHERE institution_id = $1 AND short_code = $2`, [instId, code])).rows[0];
  if (found) { say(`  ${table.slice(0, -1).replace(/ie$/, "y")} ${code}: already there`); return found.id; }
  const id = (await client.query(insertSql, [instId, ...extra])).rows[0].id;
  say(`  ${table.slice(0, -1).replace(/ie$/, "y")} ${code}: created`);
  return id;
}

async function setIfFalse(client, staffId, column, what) {
  await client.query(`UPDATE staff SET ${column} = true WHERE id = $1`, [staffId]);
  say(`  ${what}`);
}

main();
