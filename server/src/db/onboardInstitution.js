// Pilot-institution bulk onboarding (see DECISIONS.md "Pilot institution
// onboarding: template + batch script"). Reads a folder of CSV/XLSX
// template files and writes institution/department/staff/course/student
// data directly to Postgres — bypassing the HTTP API entirely, the same
// way seed.js does, because the API itself has no route that lets an
// admin bulk-create staff or students (staff must self-register their
// own password; a `students` row is normally created lazily by the
// admission pipeline or on first exam/lecture join, not by an admin
// endpoint).
//
// WHY DIRECT-TO-DB: the alternative would be scripting a chain of HTTP
// calls as different logged-in roles (platform admin -> institution
// coordinator -> each HOD, since only a sitting HOD can create their
// own department's programmes) — for a fresh pilot none of those staff
// accounts exist yet with a real, self-chosen password, so there is no
// token to call the API with. Writing straight to the tables this
// script targets is the only thing that doesn't require every staff
// member to already have logged in once.
//
// STAFF PASSWORDS: every staff row this script creates gets a random
// temporary password (see `Onboarding report`, printed at the end and
// also written to onboarding-report.csv in the same folder) — never
// left blank, since staff.password_hash is NOT NULL. Nobody needs to
// distribute that temp password by hand, though: because the account
// has a real email on file, each person can immediately use "Forgot
// password?" on the login page to set their own password themselves,
// which is the intended handoff.
//
// ONLY WHAT WAS ASKED FOR: this seeds institution/department/faculty/
// programme/academic-session/settings/staff/course/student+roster data
// only. It never touches exams, lectures, chat, grades, or any other
// activity data — a freshly onboarded institution should show up with
// an empty gradebook, no lectures, no messages, same as if every
// person had just logged in for the first time and hadn't done
// anything yet.
//
// BATCHING: every file is optional and every write is an upsert keyed
// on the same natural key the schema itself already enforces uniqueness
// on (institution name, staff email, faculty/department short_code,
// course code, student matric number, etc.) — so this script is safe
// to run again and again against the same folder as more rows get
// added, or against a folder that only has a subset of the files (e.g.
// just this week's new students.csv). Nothing is ever deleted; later
// batches only add to or update what's already there.
//
// Usage:
//   npm run onboard -- --institution KFU /path/to/onboarding-folder
//
// The --institution flag is the institution's short_name and is
// ALWAYS required, even on a run that includes institution.csv itself
// (that file's own short_name must match it) — this is a deliberate
// guard so a typo'd folder path can never silently write into the
// wrong institution.
//
// Expected files in the folder, ALL OPTIONAL (skipped if absent), each
// a .csv or .xlsx with a header row:
//   institution.csv              (0-1 row)  name, short_name, email_domain, snapshot_retention_days, flagged_hold_buffer_days
//   settings.csv                 (0-1 row)  term_system, max_credit_load_per_term, max_credit_load_per_session, carryover_cgpa_policy, admission_offer_validity_days, admission_fee_amount, admission_fee_currency, admission_bank_name, admission_bank_account_name, admission_bank_account_number
//   matric_pattern.csv           (0-1 row)  prefix, delimiter, year_digits, seq_digits
//   faculties.csv                           name, short_code, dean_email
//   departments.csv                         faculty_short_code, name, short_code, head_email
//   programmes.csv                          department_short_code, name, duration_years
//   academic_sessions.csv                   name, current_term, is_current
//   staff.csv                               full_name, email, is_institution_coordinator, is_vc, is_registrar, is_accounts, accounts_head, exams_records_role, department_short_code, dean_of_faculty, hod_of_department
//   courses.csv                             code, title, department_short_code, programme_name, academic_session_name, level, term, coordinator_email, ca_weight_percent, credit_units
//   grading_bands.csv            (full replace of the whole set, when present)  letter_grade, min_score, max_score, grade_point
//   degree_classifications.csv   (full replace of the whole set, when present)  label, min_cgpa, max_cgpa
//   graduation_requirements.csv             department_short_code, programme_name, min_cgpa, min_credit_units
//   students.csv                            matric_number, full_name, email, department_short_code, current_level, course_code, extra_minutes
//
// See onboarding-template/ (delivered alongside this script) for a
// filled-in example of every file above.

import { readFileSync, existsSync, writeFileSync } from "fs";
import { join } from "path";
import crypto from "crypto";
import bcrypt from "bcryptjs";
import { parseTableFile } from "../lib/parseTable.js";
import { pool } from "./pool.js";
import { fillStudentStanding } from "../lib/studentStanding.js";

function readTable(folder, filename) {
  const path = join(folder, filename);
  if (existsSync(path)) return parseTableFile(readFileSync(path), filename);
  const xlsxPath = path.replace(/\.csv$/, ".xlsx");
  if (existsSync(xlsxPath)) return parseTableFile(readFileSync(xlsxPath), xlsxPath);
  return null; // file not present in this batch — nothing to do for it
}

function truthy(v) {
  if (v === true) return true;
  const s = String(v ?? "").trim().toLowerCase();
  return s === "true" || s === "yes" || s === "1";
}

function intOrNull(v) {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = parseInt(v, 10);
  return Number.isNaN(n) ? null : n;
}

function numOrNull(v) {
  if (v === undefined || v === null || String(v).trim() === "") return null;
  const n = Number(v);
  return Number.isNaN(n) ? null : n;
}

function strOrNull(v) {
  const s = String(v ?? "").trim();
  return s === "" ? null : s;
}

function randomTempPassword() {
  // 12 random alphanumeric chars — long enough to satisfy the app's own
  // min-8-char rule with room to spare, never actually typed by anyone
  // (see file header: staff use "Forgot password?" instead).
  return crypto.randomBytes(9).toString("base64").replace(/[+/=]/g, "").slice(0, 12);
}

async function main() {
  const args = process.argv.slice(2);
  const instFlagIdx = args.indexOf("--institution");
  const shortName = instFlagIdx >= 0 ? args[instFlagIdx + 1] : null;
  const folder = args.filter((a, i) => a !== "--institution" && i !== instFlagIdx + 1)[0];

  if (!shortName || !folder) {
    console.error(
      "Usage: npm run onboard -- --institution <SHORT_NAME> /path/to/onboarding-folder"
    );
    process.exit(1);
  }
  if (!existsSync(folder)) {
    console.error(`Folder not found: ${folder}`);
    process.exit(1);
  }

  const report = []; // { email, tempPassword } — printed + written to onboarding-report.csv
  const counts = {};
  const bump = (key, n = 1) => { counts[key] = (counts[key] || 0) + n; };

  // ---- institution.csv --------------------------------------------------
  let institutionId;
  {
    const existing = await pool.query("SELECT id FROM institutions WHERE short_name = $1", [shortName]);
    const rows = readTable(folder, "institution.csv");
    if (rows && rows.length > 0) {
      const r = rows[0];
      if (strOrNull(r.short_name) && r.short_name.trim() !== shortName) {
        console.error(`institution.csv short_name "${r.short_name}" doesn't match --institution "${shortName}" — refusing to guess which one you meant.`);
        process.exit(1);
      }
      if (existing.rowCount > 0) {
        institutionId = existing.rows[0].id;
        await pool.query(
          `UPDATE institutions SET
             name = COALESCE($2, name),
             email_domain = COALESCE($3, email_domain),
             snapshot_retention_days = COALESCE($4, snapshot_retention_days),
             flagged_hold_buffer_days = COALESCE($5, flagged_hold_buffer_days)
           WHERE id = $1`,
          [institutionId, strOrNull(r.name), strOrNull(r.email_domain), intOrNull(r.snapshot_retention_days), intOrNull(r.flagged_hold_buffer_days)]
        );
        bump("institutions updated");
      } else {
        const ins = await pool.query(
          `INSERT INTO institutions (name, short_name, email_domain, snapshot_retention_days, flagged_hold_buffer_days)
           VALUES ($1,$2,$3,$4,$5) RETURNING id`,
          [strOrNull(r.name) || shortName, shortName, strOrNull(r.email_domain), intOrNull(r.snapshot_retention_days) ?? 45, intOrNull(r.flagged_hold_buffer_days) ?? 14]
        );
        institutionId = ins.rows[0].id;
        bump("institutions created");
      }
    } else if (existing.rowCount > 0) {
      institutionId = existing.rows[0].id;
    } else {
      console.error(`No institution "${shortName}" exists yet, and this batch has no institution.csv to create it. Include institution.csv on the first batch.`);
      process.exit(1);
    }
  }
  console.log(`Institution: ${shortName} (${institutionId})`);

  // ---- settings.csv -------------------------------------------------------
  {
    const rows = readTable(folder, "settings.csv");
    if (rows && rows.length > 0) {
      const r = rows[0];
      await pool.query(
        `UPDATE institutions SET
           term_system = COALESCE($2, term_system),
           max_credit_load_per_term = COALESCE($3, max_credit_load_per_term),
           max_credit_load_per_session = COALESCE($4, max_credit_load_per_session),
           carryover_cgpa_policy = COALESCE($5, carryover_cgpa_policy),
           admission_offer_validity_days = COALESCE($6, admission_offer_validity_days),
           admission_fee_amount = COALESCE($7, admission_fee_amount),
           admission_fee_currency = COALESCE($8, admission_fee_currency),
           admission_bank_name = COALESCE($9, admission_bank_name),
           admission_bank_account_name = COALESCE($10, admission_bank_account_name),
           admission_bank_account_number = COALESCE($11, admission_bank_account_number)
         WHERE id = $1`,
        [
          institutionId,
          strOrNull(r.term_system),
          intOrNull(r.max_credit_load_per_term),
          intOrNull(r.max_credit_load_per_session),
          strOrNull(r.carryover_cgpa_policy),
          intOrNull(r.admission_offer_validity_days),
          numOrNull(r.admission_fee_amount),
          strOrNull(r.admission_fee_currency),
          strOrNull(r.admission_bank_name),
          strOrNull(r.admission_bank_account_name),
          strOrNull(r.admission_bank_account_number),
        ]
      );
      bump("settings updated");
    }
  }

  // ---- matric_pattern.csv --------------------------------------------------
  {
    const rows = readTable(folder, "matric_pattern.csv");
    if (rows && rows.length > 0) {
      const r = rows[0];
      await pool.query(
        `UPDATE institutions SET
           matric_prefix = COALESCE($2, matric_prefix),
           matric_delimiter = COALESCE($3, matric_delimiter),
           matric_year_digits = COALESCE($4, matric_year_digits),
           matric_seq_digits = COALESCE($5, matric_seq_digits)
         WHERE id = $1`,
        [institutionId, strOrNull(r.prefix), strOrNull(r.delimiter), intOrNull(r.year_digits), intOrNull(r.seq_digits)]
      );
      bump("matric pattern set");
    }
  }

  // ---- faculties.csv --------------------------------------------------------
  const facultyIdByCode = {};
  {
    const existing = await pool.query("SELECT id, short_code FROM faculties WHERE institution_id = $1", [institutionId]);
    for (const row of existing.rows) facultyIdByCode[row.short_code] = row.id;

    const rows = readTable(folder, "faculties.csv") || [];
    for (const r of rows) {
      const code = strOrNull(r.short_code)?.toUpperCase();
      if (!code || !strOrNull(r.name)) continue;
      const res = await pool.query(
        `INSERT INTO faculties (institution_id, name, short_code)
         VALUES ($1,$2,$3)
         ON CONFLICT (institution_id, short_code) DO UPDATE SET name = EXCLUDED.name
         RETURNING id`,
        [institutionId, r.name.trim(), code]
      );
      facultyIdByCode[code] = res.rows[0].id;
      bump("faculties upserted");
    }
  }

  // ---- departments.csv -------------------------------------------------------
  const departmentIdByCode = {};
  {
    const existing = await pool.query("SELECT id, short_code FROM departments WHERE institution_id = $1", [institutionId]);
    for (const row of existing.rows) departmentIdByCode[row.short_code] = row.id;

    const rows = readTable(folder, "departments.csv") || [];
    for (const r of rows) {
      const code = strOrNull(r.short_code)?.toUpperCase();
      const facultyCode = strOrNull(r.faculty_short_code)?.toUpperCase();
      if (!code || !strOrNull(r.name) || !facultyCode) continue;
      const facultyId = facultyIdByCode[facultyCode];
      if (!facultyId) {
        console.warn(`Skipping department "${r.name}" — faculty "${facultyCode}" not found (create it in faculties.csv first, same batch or an earlier one).`);
        continue;
      }
      const res = await pool.query(
        `INSERT INTO departments (institution_id, faculty_id, name, short_code)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (institution_id, short_code) DO UPDATE SET name = EXCLUDED.name, faculty_id = EXCLUDED.faculty_id
         RETURNING id`,
        [institutionId, facultyId, r.name.trim(), code]
      );
      departmentIdByCode[code] = res.rows[0].id;
      bump("departments upserted");
    }
  }

  // ---- academic_sessions.csv -------------------------------------------------
  const sessionIdByName = {};
  {
    const existing = await pool.query("SELECT id, name FROM academic_sessions WHERE institution_id = $1", [institutionId]);
    for (const row of existing.rows) sessionIdByName[row.name] = row.id;

    const rows = readTable(folder, "academic_sessions.csv") || [];
    for (const r of rows) {
      const name = strOrNull(r.name);
      if (!name) continue;
      const res = await pool.query(
        `INSERT INTO academic_sessions (institution_id, name, current_term)
         VALUES ($1,$2,$3)
         ON CONFLICT (institution_id, name) DO UPDATE SET current_term = COALESCE(EXCLUDED.current_term, academic_sessions.current_term)
         RETURNING id`,
        [institutionId, name, strOrNull(r.current_term)]
      );
      sessionIdByName[name] = res.rows[0].id;
      bump("academic sessions upserted");
      if (truthy(r.is_current)) {
        await pool.query("UPDATE academic_sessions SET is_current = false WHERE institution_id = $1", [institutionId]);
        await pool.query("UPDATE academic_sessions SET is_current = true WHERE id = $1", [res.rows[0].id]);
      }
    }
  }

  // ---- programmes.csv ---------------------------------------------------------
  const programmeIdByDeptAndName = {};
  {
    const existing = await pool.query(
      `SELECT p.id, p.name, d.short_code FROM programmes p
       JOIN departments d ON d.id = p.department_id
       WHERE p.institution_id = $1`,
      [institutionId]
    );
    for (const row of existing.rows) programmeIdByDeptAndName[`${row.short_code}::${row.name}`] = row.id;

    const rows = readTable(folder, "programmes.csv") || [];
    for (const r of rows) {
      const deptCode = strOrNull(r.department_short_code)?.toUpperCase();
      const name = strOrNull(r.name);
      const years = intOrNull(r.duration_years);
      if (!deptCode || !name || !years) continue;
      const departmentId = departmentIdByCode[deptCode];
      if (!departmentId) {
        console.warn(`Skipping programme "${name}" — department "${deptCode}" not found.`);
        continue;
      }
      const res = await pool.query(
        `INSERT INTO programmes (institution_id, department_id, name, duration_years)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (department_id, name) DO UPDATE SET duration_years = EXCLUDED.duration_years
         RETURNING id`,
        [institutionId, departmentId, name, years]
      );
      programmeIdByDeptAndName[`${deptCode}::${name}`] = res.rows[0].id;
      bump("programmes upserted");
    }
  }

  // ---- staff.csv ----------------------------------------------------------------
  const staffIdByEmail = {};
  {
    const existing = await pool.query("SELECT id, email FROM staff WHERE institution_id = $1", [institutionId]);
    for (const row of existing.rows) staffIdByEmail[row.email.toLowerCase()] = row.id;

    const rows = readTable(folder, "staff.csv") || [];
    // Pass 1: create/update every staff row itself.
    for (const r of rows) {
      const email = strOrNull(r.email)?.toLowerCase();
      const fullName = strOrNull(r.full_name);
      if (!email || !fullName) continue;
      const deptCode = strOrNull(r.department_short_code)?.toUpperCase();
      const departmentId = deptCode ? departmentIdByCode[deptCode] : null;

      let staffId = staffIdByEmail[email];
      if (staffId) {
        await pool.query(
          `UPDATE staff SET
             full_name = $2,
             is_institution_coordinator = COALESCE($3, is_institution_coordinator),
             is_vc = COALESCE($4, is_vc),
             is_registrar = COALESCE($5, is_registrar),
             is_accounts = COALESCE($6, is_accounts),
             department_id = COALESCE($7, department_id)
           WHERE id = $1`,
          [staffId, fullName, truthy(r.is_institution_coordinator) || null, truthy(r.is_vc) || null, truthy(r.is_registrar) || null, truthy(r.is_accounts) || null, departmentId]
        );
        bump("staff updated");
      } else {
        const tempPassword = randomTempPassword();
        const passwordHash = await bcrypt.hash(tempPassword, 10);
        const res = await pool.query(
          `INSERT INTO staff (institution_id, email, password_hash, full_name, is_institution_coordinator, is_vc, is_registrar, is_accounts, department_id)
           VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9) RETURNING id`,
          [institutionId, email, passwordHash, fullName, truthy(r.is_institution_coordinator), truthy(r.is_vc), truthy(r.is_registrar), truthy(r.is_accounts), departmentId]
        );
        staffId = res.rows[0].id;
        report.push({ email, fullName, tempPassword });
        bump("staff created");
      }
      staffIdByEmail[email] = staffId;
    }
    // Pass 2: role assignments that reference OTHER staff rows (accounts
    // head, exams & records office, dean, HOD) — done after every staff
    // row in this batch exists, so ordering within staff.csv doesn't matter.
    for (const r of rows) {
      const email = strOrNull(r.email)?.toLowerCase();
      if (!email) continue;
      const staffId = staffIdByEmail[email];
      if (!staffId) continue;

      if (truthy(r.accounts_head)) {
        await pool.query(
          `UPDATE institutions SET accounts_head_staff_id = $2 WHERE id = $1`,
          [institutionId, staffId]
        );
        bump("accounts head assigned");
      }
      const erRole = strOrNull(r.exams_records_role)?.toLowerCase();
      if (erRole === "head" || erRole === "member") {
        const office = await pool.query(
          `INSERT INTO exams_records_offices (institution_id)
           VALUES ($1) ON CONFLICT (institution_id) DO UPDATE SET institution_id = EXCLUDED.institution_id
           RETURNING id`,
          [institutionId]
        );
        await pool.query("UPDATE staff SET exams_records_office_id = $1 WHERE id = $2", [office.rows[0].id, staffId]);
        if (erRole === "head") {
          await pool.query("UPDATE exams_records_offices SET head_staff_id = $1 WHERE id = $2", [staffId, office.rows[0].id]);
        }
        bump("exams & records assignments");
      }
      const deanOfFaculty = strOrNull(r.dean_of_faculty)?.toUpperCase();
      if (deanOfFaculty) {
        const facultyId = facultyIdByCode[deanOfFaculty];
        if (facultyId) {
          await pool.query("UPDATE faculties SET dean_staff_id = $1 WHERE id = $2", [staffId, facultyId]);
          bump("deans assigned");
        } else {
          console.warn(`Skipping dean assignment for ${email} — faculty "${deanOfFaculty}" not found.`);
        }
      }
      const hodOfDepartment = strOrNull(r.hod_of_department)?.toUpperCase();
      if (hodOfDepartment) {
        const departmentId = departmentIdByCode[hodOfDepartment];
        if (departmentId) {
          await pool.query("UPDATE departments SET head_staff_id = $1 WHERE id = $2", [staffId, departmentId]);
          bump("HODs assigned");
        } else {
          console.warn(`Skipping HOD assignment for ${email} — department "${hodOfDepartment}" not found.`);
        }
      }
    }
  }

  // ---- courses.csv ----------------------------------------------------------------
  const courseIdByCode = {};
  {
    const existing = await pool.query("SELECT id, code FROM courses WHERE institution_id = $1", [institutionId]);
    for (const row of existing.rows) courseIdByCode[row.code] = row.id;

    const rows = readTable(folder, "courses.csv") || [];
    for (const r of rows) {
      const code = strOrNull(r.code)?.toUpperCase();
      const title = strOrNull(r.title);
      if (!code || !title) continue;
      const deptCode = strOrNull(r.department_short_code)?.toUpperCase();
      const departmentId = deptCode ? departmentIdByCode[deptCode] : null;
      const sessionName = strOrNull(r.academic_session_name);
      const academicSessionId = sessionName ? sessionIdByName[sessionName] : null;
      const programmeName = strOrNull(r.programme_name);
      const programmeId = programmeName && deptCode ? programmeIdByDeptAndName[`${deptCode}::${programmeName}`] : null;
      const coordinatorEmail = strOrNull(r.coordinator_email)?.toLowerCase();
      const coordinatorId = coordinatorEmail ? staffIdByEmail[coordinatorEmail] : null;
      if (coordinatorEmail && !coordinatorId) {
        console.warn(`Course ${code}: coordinator "${coordinatorEmail}" not found in staff.csv — creating the course with no coordinator instead.`);
      }

      const res = await pool.query(
        `INSERT INTO courses (institution_id, code, title, department_id, academic_session_id, programme_id, level, term, coordinator_id, ca_weight_percent, credit_units)
         VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,COALESCE($10,30),COALESCE($11,3))
         ON CONFLICT (institution_id, code, academic_session_id) DO UPDATE SET
           title = EXCLUDED.title,
           department_id = COALESCE(EXCLUDED.department_id, courses.department_id),
           academic_session_id = COALESCE(EXCLUDED.academic_session_id, courses.academic_session_id),
           programme_id = COALESCE(EXCLUDED.programme_id, courses.programme_id),
           level = COALESCE(EXCLUDED.level, courses.level),
           term = COALESCE(EXCLUDED.term, courses.term),
           coordinator_id = COALESCE(EXCLUDED.coordinator_id, courses.coordinator_id)
         RETURNING id`,
        [institutionId, code, title, departmentId, academicSessionId, programmeId, intOrNull(r.level), strOrNull(r.term), coordinatorId, numOrNull(r.ca_weight_percent), intOrNull(r.credit_units)]
      );
      courseIdByCode[code] = res.rows[0].id;
      bump("courses upserted");
    }
  }

  // ---- students.csv (creates BOTH the student record and their course roster entry) --
  {
    const rows = readTable(folder, "students.csv") || [];
    for (const r of rows) {
      const matric = strOrNull(r.matric_number)?.toUpperCase();
      const fullName = strOrNull(r.full_name);
      if (!matric || !fullName) continue;
      const email = strOrNull(r.email);
      const deptCode = strOrNull(r.department_short_code)?.toUpperCase();
      const departmentId = deptCode ? departmentIdByCode[deptCode] : null;
      if (deptCode && !departmentId) {
        console.warn(`Student ${matric}: department "${deptCode}" not found — leaving their department unset.`);
      }
      const currentLevel = intOrNull(r.current_level ?? r.level);

      const studentRes = await pool.query(
        `INSERT INTO students (institution_id, matric_number, full_name, email, department_id, current_level)
         VALUES ($1,$2,$3,$4,$5,$6)
         ON CONFLICT (institution_id, matric_number) DO UPDATE SET
           full_name = EXCLUDED.full_name,
           email = COALESCE(EXCLUDED.email, students.email),
           department_id = COALESCE(EXCLUDED.department_id, students.department_id),
           current_level = COALESCE(EXCLUDED.current_level, students.current_level)
         RETURNING id`,
        [institutionId, matric, fullName, email, departmentId, currentLevel]
      );
      bump("students upserted");

      const courseCode = strOrNull(r.course_code)?.toUpperCase();
      if (courseCode) {
        const courseId = courseIdByCode[courseCode];
        if (!courseId) {
          console.warn(`Skipping roster entry for ${matric} — course "${courseCode}" not found.`);
          continue;
        }
        await pool.query(
          `INSERT INTO course_roster (course_id, matric_number, full_name, email, extra_minutes)
           VALUES ($1,$2,$3,$4,COALESCE($5,0))
           ON CONFLICT (course_id, matric_number) DO UPDATE SET
             full_name = EXCLUDED.full_name,
             email = COALESCE(EXCLUDED.email, course_roster.email),
             extra_minutes = EXCLUDED.extra_minutes`,
          [courseId, matric, fullName, email, intOrNull(r.extra_minutes)]
        );
        bump("course roster entries upserted");
      }
      void studentRes;
    }
  }

  // Fill department/level the roster didn't carry, from each matric number
  // and the current session, then say how many still need a person.
  {
    const { updated, stillMissing } = await fillStudentStanding({ institutionId });
    if (updated) console.log(`Filled missing department/level for ${updated} student(s) from their matric numbers.`);
    if (stillMissing) console.warn(`${stillMissing} student(s) still have no department or level — set them in Institution admin > Find a student, or add department_short_code and current_level columns to students.csv.`);
  }

  // ---- grading_bands.csv (full replace, only when the file is present) ------------
  {
    const rows = readTable(folder, "grading_bands.csv");
    if (rows) {
      await pool.query("DELETE FROM institution_grade_bands WHERE institution_id = $1", [institutionId]);
      for (const r of rows) {
        if (!strOrNull(r.letter_grade)) continue;
        await pool.query(
          `INSERT INTO institution_grade_bands (institution_id, letter_grade, min_score, max_score, grade_point)
           VALUES ($1,$2,$3,$4,$5)`,
          [institutionId, r.letter_grade.trim(), numOrNull(r.min_score), numOrNull(r.max_score), numOrNull(r.grade_point)]
        );
        bump("grading bands inserted");
      }
    }
  }

  // ---- degree_classifications.csv (full replace) -----------------------------------
  {
    const rows = readTable(folder, "degree_classifications.csv");
    if (rows) {
      await pool.query("DELETE FROM institution_degree_classifications WHERE institution_id = $1", [institutionId]);
      for (const r of rows) {
        if (!strOrNull(r.label)) continue;
        await pool.query(
          `INSERT INTO institution_degree_classifications (institution_id, label, min_cgpa, max_cgpa)
           VALUES ($1,$2,$3,$4)`,
          [institutionId, r.label.trim(), numOrNull(r.min_cgpa), numOrNull(r.max_cgpa)]
        );
        bump("degree classifications inserted");
      }
    }
  }

  // ---- graduation_requirements.csv --------------------------------------------------
  {
    const rows = readTable(folder, "graduation_requirements.csv") || [];
    for (const r of rows) {
      const programmeName = strOrNull(r.programme_name);
      const deptCode = strOrNull(r.department_short_code)?.toUpperCase();
      if (!programmeName) {
        // Blank programme_name row = institution-wide default.
        await pool.query(
          `UPDATE institutions SET
             grad_min_cgpa = COALESCE($2, grad_min_cgpa),
             grad_min_credit_units = COALESCE($3, grad_min_credit_units)
           WHERE id = $1`,
          [institutionId, numOrNull(r.min_cgpa), intOrNull(r.min_credit_units)]
        );
        bump("institution graduation default set");
        continue;
      }
      const programmeId = deptCode ? programmeIdByDeptAndName[`${deptCode}::${programmeName}`] : null;
      if (!programmeId) {
        console.warn(`Skipping graduation requirement for "${programmeName}" — programme not found (check department_short_code).`);
        continue;
      }
      await pool.query(
        `INSERT INTO programme_graduation_requirements (programme_id, institution_id, min_cgpa, min_credit_units)
         VALUES ($1,$2,$3,$4)
         ON CONFLICT (programme_id) DO UPDATE SET
           min_cgpa = EXCLUDED.min_cgpa,
           min_credit_units = EXCLUDED.min_credit_units,
           updated_at = now()`,
        [programmeId, institutionId, numOrNull(r.min_cgpa), intOrNull(r.min_credit_units)]
      );
      bump("programme graduation requirements upserted");
    }
  }

  // ---- summary --------------------------------------------------------------------
  console.log("\nDone. This batch:");
  for (const [key, n] of Object.entries(counts)) console.log(`  ${key}: ${n}`);

  if (report.length > 0) {
    const reportPath = join(folder, "onboarding-report.csv");
    const lines = ["email,full_name,temp_password"];
    for (const r of report) lines.push(`${r.email},"${r.fullName}",${r.tempPassword}`);
    writeFileSync(reportPath, lines.join("\n") + "\n");
    console.log(`\n${report.length} new staff account(s) created with random temp passwords.`);
    console.log(`Written to: ${reportPath}`);
    console.log(`They don't need that password at all — tell them to use "Forgot password?" on the staff login page with their own email instead; it's just there because the database requires SOME password hash to exist.`);
  }
}

main()
  .then(() => pool.end())
  .catch((err) => {
    console.error(err);
    pool.end();
    process.exit(1);
  });
