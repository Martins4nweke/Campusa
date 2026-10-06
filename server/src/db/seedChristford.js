// ChristFord University - DEMO data seeder.
//
//   CFU_DEMO_PASSWORD='...' node src/db/seedChristford.js [--dry-run]
//
// Creates a complete, fictitious university for testing Varsitor end to
// end: two faculties with two departments each, a Business School with
// MBA / EBA / DBA and a live advert, lecturers, students, courses, exams
// and quizzes (graded, awaiting marking, and open), lectures with notes,
// announcements and messages, school fees, admissions in progress, one
// graduated student with a complete record ready for a transcript request,
// and the letterhead, logo, stamp and signatures.
//
// Everything is written in ONE transaction: if anything fails, nothing is
// kept. --dry-run does the whole run and then rolls back.
//
// It refuses to run if "CFU" already exists. To start over (or to remove
// the demo for good) run clearChristford.js first.
//
// The demo password (CFU_DEMO_PASSWORD, at least 8 characters) is only ever
// held in memory: it is hashed with bcrypt and never written to a file or
// printed.

import crypto from "crypto";
import fs from "fs";
import path from "path";
import { fileURLToPath } from "url";
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";
import { recomputeCgpaForRoster } from "../lib/grading.js";
import {
  INSTITUTION, FEES, SCHOOL_FEE, SCHOOL_FEE_PG, FACULTIES, BUSINESS_SCHOOL, ADMIN_FACULTY, ADMISSIONS_DEPT,
  ROLES, GRADUATE, QUIZ, LECTURES, ANNOUNCEMENTS, COURSE_CHAT, STUDENT_MESSAGES, APPLICANT_FIRST, APPLICANT_LAST, mail,
} from "./christfordData.js";

const DRY = process.argv.includes("--dry-run");
const PASSWORD = process.env.CFU_DEMO_PASSWORD || "";
if (PASSWORD.length < 8) {
  console.error("Set CFU_DEMO_PASSWORD to a demo password of at least 8 characters.");
  process.exit(1);
}
const HERE = path.dirname(fileURLToPath(import.meta.url));

// ---------- small helpers -------------------------------------------------
const uuid = () => crypto.randomUUID();
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = rng(20261006);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));
const NOW = Date.now();
const day = (offsetDays) => new Date(NOW + offsetDays * 86400000).toISOString();
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
const split = (full) => { const p = full.replace(/^(Prof\.|Dr\.|Mr\.|Mrs\.|Ms\.)\s+/, "").split(" "); return { first: p[0], last: p.slice(1).join(" ") }; };

async function bulk(client, table, cols, rows, tail = "") {
  const CHUNK = 400;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    const params = [];
    const values = part.map((r) => `(${r.map((v) => { params.push(v); return `$${params.length}`; }).join(",")})`);
    await client.query(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${values.join(",")} ${tail}`, params);
  }
}

// Creates an exam with its questions and options. mcq rows are
// [prompt, correct, wrong1, wrong2, wrong3]; the correct answer is placed at
// a different position for each question.
async function makeExam(client, e) {
  const examId = uuid();
  await client.query(
    `INSERT INTO exams (id, institution_id, course_id, code, title, kind, total_marks, duration_minutes, starts_at, ends_at, is_published, grades_finalized_at, created_by)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,$11,$12)`,
    [examId, e.instId, e.courseId, e.code, e.title, e.kind, e.kind === "ca" ? e.mcq.length * e.pointsEach : null, e.minutes, e.starts, e.ends, e.finalized || null, e.createdBy]
  );
  const qs = [];
  const qRows = [];
  const oRows = [];
  let pos = 0;
  for (const [i, row] of (e.mcq || []).entries()) {
    const [prompt, correct, ...wrong] = row;
    const qid = uuid();
    pos++;
    qRows.push([qid, examId, pos, "mcq", prompt, e.pointsEach, "manual", null]);
    const labels = [...wrong];
    labels.splice(i % 4, 0, correct);
    const opts = labels.map((label, k) => ({ id: uuid(), label, correct: label === correct, k }));
    for (const o of opts) oRows.push([o.id, qid, o.k + 1, o.label, o.correct]);
    qs.push({ id: qid, type: "mcq", points: e.pointsEach, opts });
  }
  for (const [prompt, rubric] of e.essays || []) {
    const qid = uuid();
    pos++;
    qRows.push([qid, examId, pos, "essay", prompt, e.essayPoints, "manual", rubric]);
    qs.push({ id: qid, type: "essay", points: e.essayPoints });
  }
  await bulk(client, "questions", ["id", "exam_id", "position", "type", "prompt", "points", "source", "rubric"], qRows);
  await bulk(client, "mcq_options", ["id", "question_id", "position", "label", "is_correct"], oRows);
  return { id: examId, qs };
}

// A submitted sitting for one student. `correct` = how many MCQs they got
// right. graded=true stamps scores (auto-marked MCQs); essays stay unmarked.
async function submitSession(client, exam, student, correct, o) {
  const sid = uuid();
  await client.query(
    `INSERT INTO exam_sessions (id, exam_id, student_id, status, device_check_passed, consent_given_at, started_at, submitted_at)
     VALUES ($1,$2,$3,'submitted',true,$4,$4,$5)`,
    [sid, exam.id, student.id, o.at, new Date(new Date(o.at).getTime() + 40 * 60000).toISOString()]
  );
  const mcqs = exam.qs.filter((q) => q.type === "mcq");
  const rows = [];
  mcqs.forEach((q, j) => {
    const right = ((j + student.idx) % mcqs.length) < correct;
    const opt = right ? q.opts.find((x) => x.correct) : q.opts.find((x) => !x.correct);
    rows.push([sid, q.id, "mcq", opt.id, null, 0, true, right ? q.points : 0, o.at, o.gradedBy]);
  });
  for (const q of exam.qs.filter((x) => x.type === "essay")) {
    const text = "In double-entry bookkeeping every transaction is recorded twice, once as a debit and once as a credit, so the accounting equation always balances. (Seeded sample answer.)";
    rows.push([sid, q.id, "typed", null, text, text.split(/\s+/).length, true, null, null, null]);
  }
  await bulk(client, "answers", ["session_id", "question_id", "mode", "selected_option_id", "typed_text", "word_count", "submitted", "score", "graded_at", "graded_by"], rows);
}

// ---------- the build -------------------------------------------------------
async function build(client) {
  const exists = await client.query("SELECT 1 FROM institutions WHERE short_name = $1 OR name = $2", [INSTITUTION.shortName, INSTITUTION.name]);
  if (exists.rowCount) throw new Error(`"${INSTITUTION.shortName}" already exists. Run clearChristford.js first if you want to start again.`);
  const gmail = await client.query("SELECT name FROM institutions WHERE lower(email_domain) = 'gmail.com'");
  if (gmail.rowCount) throw new Error(`Another institution (${gmail.rows[0].name}) already uses the gmail.com e-mail domain, so staff sign-up could not tell them apart. Change that first.`);
  const hash = await bcrypt.hash(PASSWORD, 10);
  const counts = {};
  const bump = (k, n = 1) => { counts[k] = (counts[k] || 0) + n; };

  // ----- institution + settings ---------------------------------------------
  const instId = uuid();
  await client.query(
    `INSERT INTO institutions (id, name, short_name, email_domain, snapshot_retention_days, flagged_hold_buffer_days, is_exempt)
     VALUES ($1,$2,$3,$4,45,14,true)`,
    [instId, INSTITUTION.name, INSTITUTION.shortName, INSTITUTION.emailDomain]
  );
  await client.query(
    `UPDATE institutions SET
       term_system = 'semester', matric_prefix = $2, matric_delimiter = '/', matric_year_digits = 2, matric_seq_digits = 3,
       admission_offer_validity_days = 21, admission_fee_amount = $3, admission_fee_currency = 'NGN',
       admission_bank_name = $7, admission_bank_account_name = $8, admission_bank_account_number = $9,
       application_fee_amount = $4, application_fee_pg_amount = $5, applications_open = true, application_close_date = $10,
       admission_min_waec_grade = 'C6', admission_jamb_cutoff = 180, admission_max_waec_sittings = 2, entrance_exam_max_score = 100,
       admission_contact_phone = $11, admission_contact_email = $6, admission_contact_address = $12,
       portal_theme = 'navy', grad_min_cgpa = 1.0, grad_min_credit_units = 12, max_credit_load_per_term = 24,
       student_transcript_fee_amount = $13, official_transcript_fee_national = $14, official_transcript_fee_africa = $15,
       official_transcript_fee_america = $16, official_transcript_fee_europe = $17, official_transcript_fee_asia = $18,
       academic_verification_fee_amount = $19
     WHERE id = $1`,
    [instId, INSTITUTION.shortName, FEES.acceptance, FEES.applicationUg, FEES.applicationPg, mail("admissions"), INSTITUTION.bankName, INSTITUTION.bankAccountName,
      INSTITUTION.bankAccountNumber, INSTITUTION.applicationCloseDate, INSTITUTION.contactPhone, INSTITUTION.contactAddress, FEES.studentTranscript, FEES.officialNational,
      FEES.officialAfrica, FEES.officialAmerica, FEES.officialEurope, FEES.officialAsia, FEES.academicVerification]
  );

  const bands = [["A", 70, 100, 5], ["B", 60, 69.99, 4], ["C", 50, 59.99, 3], ["D", 45, 49.99, 2], ["E", 40, 44.99, 1], ["F", 0, 39.99, 0]];
  await bulk(client, "institution_grade_bands", ["institution_id", "letter_grade", "min_score", "max_score", "grade_point"], bands.map((b) => [instId, ...b]));
  const classes = [["First Class", 4.5, null], ["Second Class Upper", 3.5, 4.49], ["Second Class Lower", 2.4, 3.49], ["Third Class", 1.5, 2.39], ["Pass", 1.0, 1.49]];
  await bulk(client, "institution_degree_classifications", ["institution_id", "label", "min_cgpa", "max_cgpa"], classes.map((c) => [instId, ...c]));
  const classify = (cgpa) => (classes.find((c) => cgpa >= c[1]) || classes[classes.length - 1])[0];

  // ----- sessions ---------------------------------------------------------------
  const sessionNames = ["2022/2023", "2023/2024", "2024/2025", "2025/2026", "2026/2027", "2027/2028"];
  const sess = {};
  for (const n of sessionNames) sess[n] = uuid();
  await bulk(client, "academic_sessions", ["id", "institution_id", "name", "is_current", "current_term"],
    sessionNames.map((n) => [sess[n], instId, n, n === "2026/2027", n === "2026/2027" ? "First" : null]));
  const CUR = sess["2026/2027"], PAST = sess["2025/2026"], NEXT = sess["2027/2028"];
  await client.query("UPDATE institutions SET application_session_id = $2 WHERE id = $1", [instId, NEXT]);

  // ----- faculties, departments, programmes ----------------------------------------
  const allFaculties = [...FACULTIES.map((f) => ({ code: f.code, name: f.name })), ADMIN_FACULTY];
  const facId = {};
  for (const f of allFaculties) facId[f.code] = uuid();
  await bulk(client, "faculties", ["id", "institution_id", "name", "short_code"], allFaculties.map((f) => [facId[f.code], instId, f.name, f.code]));
  bump("faculties", allFaculties.length);

  const depts = []; // academic departments
  for (const f of FACULTIES) for (const d of f.departments) depts.push({ ...d, id: uuid(), facultyCode: f.code, progId: uuid(), feeLevel: f.code });
  const cbs = { id: uuid(), code: BUSINESS_SCHOOL.code, name: BUSINESS_SCHOOL.name, facultyCode: BUSINESS_SCHOOL.facultyCode, programmes: BUSINESS_SCHOOL.programmes.map((p) => ({ ...p, id: uuid() })) };
  const adm = { id: uuid(), code: ADMISSIONS_DEPT.code, name: ADMISSIONS_DEPT.name, facultyCode: ADMIN_FACULTY.code };
  const allDepts = [...depts, cbs, adm];
  await bulk(client, "departments", ["id", "institution_id", "faculty_id", "name", "short_code"], allDepts.map((d) => [d.id, instId, facId[d.facultyCode], d.name, d.code]));
  await client.query("UPDATE departments SET is_admissions = true WHERE id = $1", [adm.id]);
  bump("departments", allDepts.length);

  const progRows = [];
  for (const d of depts) progRows.push([d.progId, instId, d.id, d.programme.name, d.programme.years, d.programme.degree, "undergraduate", true, 180, 50, null, null]);
  for (const p of cbs.programmes) progRows.push([p.id, instId, cbs.id, p.name, p.years, p.degree, "postgraduate", true, null, 60, "second_lower", 3.0]);
  await bulk(client, "programmes", ["id", "institution_id", "department_id", "name", "duration_years", "degree_awarded", "level", "accepting_applications", "jamb_cutoff", "entrance_exam_cutoff", "min_degree_class", "min_cgpa"], progRows);
  bump("programmes", progRows.length);

  const feeRows = [];
  for (const d of depts) for (const lvl of [100, 200, 300, 400]) feeRows.push([instId, d.id, lvl, SCHOOL_FEE[d.facultyCode]]);
  for (const lvl of [100, 200]) feeRows.push([instId, cbs.id, lvl, 2200000]);
  await bulk(client, "school_fee_schedule", ["institution_id", "department_id", "level", "amount"], feeRows);

  // ----- staff -----------------------------------------------------------------------
  const staff = [];
  const byTag = {};
  const addStaff = (name, tag, deptId, flags = {}) => {
    const s = { id: uuid(), name, email: mail(tag), tag, deptId, flags };
    staff.push(s); byTag[tag] = s; return s;
  };
  const vc = addStaff(ROLES.vc.name, ROLES.vc.tag, null, { is_vc: true, is_institution_coordinator: true });
  const registrar = addStaff(ROLES.registrar.name, ROLES.registrar.tag, null, { is_registrar: true, is_institution_coordinator: true });
  const coordinator = addStaff(ROLES.coordinator.name, ROLES.coordinator.tag, null, { is_institution_coordinator: true });
  const accounts = ROLES.accounts.map((a) => addStaff(a.name, a.tag, null, { is_accounts: true }));
  const admStaff = ROLES.admissions.map((a) => addStaff(a.name, a.tag, adm.id));
  const examsStaff = ROLES.exams.map((a) => addStaff(a.name, a.tag, null));
  const bschoolHod = addStaff(BUSINESS_SCHOOL.hod.name, BUSINESS_SCHOOL.hod.tag, cbs.id);
  const deanByFaculty = {};
  for (const f of FACULTIES) deanByFaculty[f.code] = addStaff(f.dean.name, f.dean.tag, null);
  for (const d of depts) d.lecs = d.lecturers.map((n, i) => addStaff(n, `${d.code.toLowerCase()}.${i === 0 ? "hod" : "lecturer" + (i + 1)}`, d.id));
  await bulk(client, "staff",
    ["id", "institution_id", "email", "password_hash", "full_name", "department_id", "is_vc", "is_registrar", "is_accounts", "is_institution_coordinator"],
    staff.map((s) => [s.id, instId, s.email, hash, s.name, s.deptId, !!s.flags.is_vc, !!s.flags.is_registrar, !!s.flags.is_accounts, !!s.flags.is_institution_coordinator]));
  bump("staff", staff.length);
  await client.query("UPDATE institutions SET accounts_head_staff_id = $2 WHERE id = $1", [instId, accounts[0].id]);
  for (const d of depts) await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [d.id, d.lecs[0].id]);
  await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [cbs.id, bschoolHod.id]);
  await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [adm.id, admStaff[0].id]);
  for (const f of FACULTIES) await client.query("UPDATE faculties SET dean_staff_id = $2 WHERE id = $1", [facId[f.code], deanByFaculty[f.code].id]);
  // Exams & Records office
  const eroId = uuid();
  await client.query("INSERT INTO exams_records_offices (id, institution_id, head_staff_id) VALUES ($1,$2,$3)", [eroId, instId, examsStaff[0].id]);
  for (const s of examsStaff) await client.query("UPDATE staff SET exams_records_office_id = $2 WHERE id = $1", [s.id, eroId]);

  // ----- Business School adverts ---------------------------------------------------------
  await client.query("ALTER TABLE programme_adverts ADD COLUMN IF NOT EXISTS school_name TEXT");
  const advRows = cbs.programmes.map((p, i) => {
    const a = BUSINESS_SCHOOL.adverts[p.prefix];
    return [instId, p.id, i + 1, a[0], a[1], a[2], a[3], JSON.stringify(a[4]), INSTITUTION.applicationCloseDate, "Apply now", admStaff[0].id, BUSINESS_SCHOOL.name];
  });
  await bulk(client, "programme_adverts", ["institution_id", "programme_id", "position", "mark", "headline", "ribbon", "description", "facts", "apply_by", "button_text", "created_by", "school_name"], advRows);
  bump("portal adverts", advRows.length);

  // ----- courses (4 per department) -------------------------------------------------------
  const courseRows = [];
  const coRows = [];
  const courses = {}; // code -> { id, dept, i, coord, co }
  for (const d of depts) {
    d.courseList = [];
    d.courses.forEach((title, i) => {
      const code = `${d.programme.prefix} 21${i + 1}`;
      const coord = d.lecs[i];
      const co = d.lecs[(i + 1) % 4];
      const id = uuid();
      courseRows.push([id, instId, code, title, coord.id, d.id, CUR, d.progId, 200, "First", 3, 30]);
      coRows.push([id, co.id, coord.id, "co_lecturer"]);
      const c = { id, code, title, dept: d, i, coord, co };
      courses[code] = c; d.courseList.push(c);
    });
  }
  // The graduate's earlier courses (all in Computer Science).
  const csc = depts.find((d) => d.code === GRADUATE.deptCode);
  const pastCourses = GRADUATE.courses.map(([code, title, level, session, units, score]) => {
    const id = uuid();
    courseRows.push([id, instId, code, title, csc.lecs[0].id, csc.id, sess[session], csc.progId, level, "First", units, 0]);
    return { id, code, title, level, session, units, score };
  });
  await bulk(client, "courses", ["id", "institution_id", "code", "title", "coordinator_id", "department_id", "academic_session_id", "programme_id", "level", "term", "credit_units", "ca_weight_percent"], courseRows);
  await bulk(client, "course_invigilators", ["course_id", "staff_id", "added_by", "role"], coRows);
  bump("courses", courseRows.length);

  // ----- students ----------------------------------------------------------------------------
  // 5 per department, level 200, admitted 2025. They all take the
  // department's 4 courses, so each course has 5 students. In CSC and MST
  // two students have not completed payment (to test the fee and
  // course-registration flows).
  const students = [];
  const studentRows = [];
  const rosterRows = [];
  const regRows = [];
  const counters = [];
  const nowIso = day(0);
  for (const d of depts) d.studentNames = d.students;
  for (const d of depts) {
    const fee = SCHOOL_FEE[d.facultyCode];
    const list = [];
    d.studentNames.forEach((name, n) => {
      const seq = n + 1;
      const matric = `${INSTITUTION.shortName}/${d.code}/25/${String(seq).padStart(3, "0")}`;
      const s = { id: uuid(), idx: n, matric, name, email: mail(`${d.code.toLowerCase()}25${String(seq).padStart(3, "0")}`), dept: d, fee,
        // payment state this term: paid | awaiting | unpaid
        pay: (d.code === "CSC" || d.code === "MST") ? (n < 3 ? "paid" : n === 3 ? "awaiting" : "unpaid") : "paid" };
      list.push(s); students.push(s);
      studentRows.push([s.id, instId, matric, name, s.email, hash, d.id, d.progId, 200, "active"]);
    });
    d.studs = list;
    counters.push([instId, d.id, 2025, 6]);
    for (const s of list) for (const c of d.courseList) rosterRows.push([c.id, s.matric, s.name, s.email, 200, s.pay === "paid" ? day(-12) : null]);
    let ref = 0;
    for (const s of list) {
      ref++;
      const half = s.fee / 2;
      regRows.push([instId, s.id, s.matric, PAST, "First", "confirmed", false, `REG-25A-${d.code}${ref}`, accounts[ref % accounts.length].id, day(-380), half, 100, d.id, d.progId, false]);
      regRows.push([instId, s.id, s.matric, PAST, "Second", "confirmed", false, `REG-25B-${d.code}${ref}`, accounts[(ref + 1) % accounts.length].id, day(-250), half, 100, d.id, d.progId, false]);
      if (s.pay === "paid") regRows.push([instId, s.id, s.matric, CUR, "First", "confirmed", false, `REG-26A-${d.code}${ref}`, accounts[ref % accounts.length].id, day(-14), half, 200, d.id, d.progId, false]);
      else if (s.pay === "awaiting") regRows.push([instId, s.id, s.matric, CUR, "First", "pending_payment", false, `REG-26A-${d.code}${ref}`, null, null, null, null, null, null, false]);
      else regRows.push([instId, s.id, s.matric, CUR, "First", "pending_payment", false, null, null, null, null, null, null, null, false]);
    }
  }

  // The graduate.
  const grad = { id: uuid(), name: GRADUATE.name, matric: `${INSTITUTION.shortName}/${GRADUATE.deptCode}/${GRADUATE.year}/${String(GRADUATE.seq).padStart(3, "0")}`, idx: 0, dept: csc };
  grad.email = mail(`${GRADUATE.deptCode.toLowerCase()}${GRADUATE.year}${String(GRADUATE.seq).padStart(3, "0")}`);
  studentRows.push([grad.id, instId, grad.matric, grad.name, grad.email, hash, csc.id, csc.progId, 400, "graduated"]);
  counters.push([instId, csc.id, 2000 + GRADUATE.year, GRADUATE.seq + 1]);
  pastCourses.forEach((pc) => rosterRows.push([pc.id, grad.matric, grad.name, grad.email, pc.level, day(-900 + pc.level)]));
  pastCourses.forEach((pc, i) => {
    const half = SCHOOL_FEE.FST / 2;
    regRows.push([instId, grad.id, grad.matric, sess[pc.session], "First", "confirmed", false, `REG-G${i + 1}A`, accounts[0].id, day(-1100 + i * 365), half, pc.level, csc.id, csc.progId, false]);
    regRows.push([instId, grad.id, grad.matric, sess[pc.session], "Second", "confirmed", false, `REG-G${i + 1}B`, accounts[0].id, day(-950 + i * 365), half, pc.level, csc.id, csc.progId, false]);
  });
  await bulk(client, "students", ["id", "institution_id", "matric_number", "full_name", "email", "password_hash", "department_id", "programme_id", "current_level", "status"], studentRows);
  await bulk(client, "matric_number_counters", ["institution_id", "department_id", "admission_year", "next_seq"], counters);
  await bulk(client, "course_roster", ["course_id", "matric_number", "full_name", "email", "level", "registered_at"], rosterRows);
  await bulk(client, "semester_registrations", [
    "institution_id", "student_id", "matric_number", "academic_session_id", "term", "status", "exempted", "payment_reference", "confirmed_by", "confirmed_at", "amount_paid", "level_at_payment", "department_id_at_payment", "programme_id_at_payment", "from_admission",
  ], regRows);
  bump("students (incl. 1 graduated)", studentRows.length);
  bump("course roster entries", rosterRows.length);
  bump("semester registrations", regRows.length);

  // ----- exams, quizzes and results --------------------------------------------------------------
  const past30 = day(-30), past20 = day(-20), past25 = day(-25);
  // BUS 211: quiz + exam, fully marked and submitted to the HOD.
  {
    const c = courses["BUS 211"], q = QUIZ["BUS 211"];
    const ca = await makeExam(client, { instId, courseId: c.id, code: "BUS211-CA1", title: "BUS 211 - Quiz 1", kind: "ca", minutes: 20, starts: past30, ends: past20, finalized: day(-18), createdBy: c.coord.id, mcq: q.ca, pointsEach: 2 });
    const main = await makeExam(client, { instId, courseId: c.id, code: "BUS211-MAIN", title: "BUS 211 - First Semester Examination", kind: "main", minutes: 60, starts: past25, ends: past20, finalized: day(-18), createdBy: c.coord.id, mcq: q.main, pointsEach: 10 });
    for (const s of c.dept.studs) {
      await submitSession(client, ca, s, q.scores[s.idx][1], { at: past30, gradedBy: c.coord.id });
      await submitSession(client, main, s, q.scores[s.idx][0], { at: past25, gradedBy: c.coord.id });
    }
    await client.query("UPDATE courses SET result_status = 'submitted_to_hod', result_submitted_at = $2 WHERE id = $1", [c.id, day(-10)]);
    bump("exams graded and with the HOD (BUS 211)");
  }
  // ACF 211: exam submitted, essays waiting to be marked.
  {
    const c = courses["ACF 211"], q = QUIZ["ACF 211"];
    const main = await makeExam(client, { instId, courseId: c.id, code: "ACF211-MAIN", title: "ACF 211 - First Semester Examination", kind: "main", minutes: 90, starts: past25, ends: past20, createdBy: c.coord.id, mcq: q.main, pointsEach: 5, essays: q.essays, essayPoints: 35 });
    const right = [6, 5, 5, 4, 3];
    for (const s of c.dept.studs) await submitSession(client, main, s, right[s.idx], { at: past25, gradedBy: c.coord.id });
    bump("exams awaiting essay marking (ACF 211)");
  }
  // CSC 211, MST 212: an open quiz and a main exam scheduled later.
  for (const code of ["CSC 211", "MST 212"]) {
    const c = courses[code], q = QUIZ[code], tag = code.replace(" ", "");
    await makeExam(client, { instId, courseId: c.id, code: `${tag}-CA1`, title: `${code} - Quiz 1`, kind: "ca", minutes: 30, starts: day(-1), ends: day(45), createdBy: c.coord.id, mcq: q.ca, pointsEach: 2 });
    await makeExam(client, { instId, courseId: c.id, code: `${tag}-MAIN`, title: `${code} - First Semester Examination`, kind: "main", minutes: 90, starts: day(60), ends: day(67), createdBy: c.coord.id, mcq: q.main, pointsEach: 10 });
    bump("open quiz + scheduled exam (CSC 211, MST 212)", 0.5);
  }

  // The graduate's four completed courses, each approved.
  for (const pc of pastCourses) {
    const ex = await makeExam(client, { instId, courseId: pc.id, code: `${pc.code.replace(" ", "")}-MAIN`, title: `${pc.code} - Final Examination`, kind: "main", minutes: 120, starts: day(-1000 + pc.level), ends: day(-995 + pc.level), finalized: day(-990 + pc.level), createdBy: csc.lecs[0].id,
      mcq: [["Overall course performance (seeded for demonstration).", "Option A", "Option B", "Option C", "Option D"]], pointsEach: 100 });
    const sid = uuid();
    await client.query(
      `INSERT INTO exam_sessions (id, exam_id, student_id, status, device_check_passed, consent_given_at, started_at, submitted_at) VALUES ($1,$2,$3,'submitted',true,$4,$4,$4)`,
      [sid, ex.id, grad.id, day(-1000 + pc.level)]);
    await client.query(
      `INSERT INTO answers (session_id, question_id, mode, selected_option_id, submitted, score, graded_at, graded_by) VALUES ($1,$2,'mcq',$3,true,$4,$5,$6)`,
      [sid, ex.qs[0].id, ex.qs[0].opts[0].id, pc.score, day(-990 + pc.level), csc.lecs[0].id]);
    await client.query("UPDATE courses SET result_status = 'final_approved', result_submitted_at = $2, result_decided_at = $2 WHERE id = $1", [pc.id, day(-985 + pc.level)]);
  }
  // CGPA by the same formula the platform uses (5-point scale, credit-weighted). The
  // platform's own recompute reads committed data, so it is run again after saving (see main).
  const gp = (score) => (bands.find((b) => score >= b[1]) || bands[bands.length - 1])[3];
  const units = pastCourses.reduce((t, c) => t + c.units, 0);
  const points = pastCourses.reduce((t, c) => t + gp(c.score) * c.units, 0);
  await client.query("UPDATE students SET cgpa = $2, total_credit_units = $3 WHERE id = $1", [grad.id, points / units, units]);
  const g = { cgpa: points / units, total_credit_units: units };
  const gCgpa = Number(g.cgpa);
  await client.query(
    `INSERT INTO graduation_declarations (institution_id, student_id, matric_number, programme_id, status, cgpa_at_declaration, total_credit_units_at_declaration, classification_at_declaration, declared_by, declared_at, decided_by, decided_at)
     VALUES ($1,$2,$3,$4,'ratified',$5,$6,$7,$8,$9,$10,$11)`,
    [instId, grad.id, grad.matric, csc.progId, gCgpa, g.total_credit_units, classify(gCgpa), csc.lecs[0].id, day(-120), registrar.id, day(-100)]);
  bump("graduated student CGPA x100", Math.round(gCgpa * 100));

  // ----- lectures with notes ----------------------------------------------------------------------
  const lecRows = [];
  for (const [code, list] of Object.entries(LECTURES)) {
    const c = courses[code];
    for (const l of list) lecRows.push([instId, c.id, `CFU-${code.replace(" ", "")}-W${l.week}`, l.title, l.week, "live", "scheduled", l.notes, c.coord.id, "skipped"]);
  }
  await bulk(client, "lectures", ["institution_id", "course_id", "code", "title", "week_number", "kind", "status", "notes_text", "created_by", "auto_generate_status"], lecRows);
  bump("lectures (ready to go live, notes uploaded)", lecRows.length);

  // ----- announcements and messages -------------------------------------------------------------------
  const annRows = [];
  let n = 0;
  const when = () => day(-(10 + n++));
  for (const a of ANNOUNCEMENTS.institution) annRows.push([instId, null, byTag[a.by === "vc" ? "vc" : a.by === "accounts" ? "accounts" : "admissions"].id, a.title, a.body, "institution", null, null, a.audience, a.role, a.signature, when()]);
  for (const a of ANNOUNCEMENTS.faculty) annRows.push([instId, null, byTag[a.by].id, a.title, a.body, "faculty", null, facId[a.facultyCode], a.audience, "dean", `From Dean, ${allFaculties.find((f) => f.code === a.facultyCode).name}`, when()]);
  for (const a of ANNOUNCEMENTS.department) {
    const d = depts.find((x) => x.code === a.deptCode);
    annRows.push([instId, null, d.lecs[0].id, a.title, a.body, "department", d.id, null, "students", "hod", `From HOD, ${d.name}`, when()]);
  }
  for (const a of ANNOUNCEMENTS.course) {
    const c = courses[a.code];
    const sender = a.by === "coord" ? c.coord : c.co;
    annRows.push([instId, c.id, sender.id, a.title, a.body, "course", null, null, "students", a.by === "coord" ? "course_coordinator" : "lecturer", a.by === "coord" ? "From Course Coordinator" : "From Lecturer", when()]);
  }
  await bulk(client, "course_announcements", ["institution_id", "course_id", "staff_id", "title", "body", "scope", "department_id", "faculty_id", "audience", "sender_role", "signature", "created_at"], annRows);
  bump("announcements", annRows.length);

  const chatRows = [];
  for (const [code, msgs] of Object.entries(COURSE_CHAT)) for (const [by, body] of msgs) chatRows.push([courses[code].id, (by === "coord" ? courses[code].coord : courses[code].co).id, body]);
  await bulk(client, "course_chat_messages", ["course_id", "staff_id", "body"], chatRows);
  const msgRows = STUDENT_MESSAGES.map((m, i) => {
    const c = courses[m.course];
    return [instId, c.dept.studs[m.student].id, c.coord.id, m.from, m.body, day(-3 + i * 0.01)];
  });
  await bulk(client, "student_staff_messages", ["institution_id", "student_id", "staff_id", "sender_kind", "body", "created_at"], msgRows);
  bump("messages", chatRows.length + msgRows.length);

  // ----- applications: the live cycle (7 per undergraduate programme, 4 per postgraduate) ---------------------
  const applicantRows = [];
  const appRows = [];
  const states = ["Enugu", "Anambra", "Imo", "Abia", "Ebonyi", "Delta", "Lagos", "Kaduna", "Rivers", "Edo"];
  const wSubjects = ["English Language", "Mathematics", "Civic Education", "Biology", "Chemistry", "Physics", "Economics"];
  const grades = ["A1", "B2", "B3", "C4", "C5", "C6"];
  const stageNames = ["draft", "fee_unpaid", "fee_awaiting", "awaiting_test", "passed_awaiting_decision", "below_cutoff", "offered"];
  let appSeq = 0, pi = 0, nameN = 0;
  const applicantPerson = () => {
    const first = APPLICANT_FIRST[nameN % APPLICANT_FIRST.length];
    const last = APPLICANT_LAST[(nameN * 7 + Math.floor(nameN / 20)) % APPLICANT_LAST.length];
    nameN++;
    return { first, last, full: `${first} ${last}`, female: nameN % 2 === 0, email: `${slug(first)}.${slug(last)}${nameN}@example.com` };
  };
  const applyTargets = [...depts.map((d) => ({ dept: d, prog: { id: d.progId, prefix: d.programme.prefix }, pg: false })), ...cbs.programmes.map((p) => ({ dept: cbs, prog: p, pg: true }))];
  for (const t of applyTargets) {
    const count = t.pg ? 4 : 7;
    for (let i = 0; i < count; i++) {
      const stage = t.pg ? ["fee_awaiting", "awaiting_test", "passed_awaiting_decision", "offered"][i] : stageNames[i];
      const per = applicantPerson();
      const applicantId = uuid(), appId = uuid();
      const submitted = stage !== "draft";
      const num = submitted ? `${INSTITUTION.shortName}/APP/27/${String(++appSeq).padStart(4, "0")}` : null;
      const confirmed = ["awaiting_test", "passed_awaiting_decision", "below_cutoff", "offered"].includes(stage);
      let score = null;
      if (stage === "passed_awaiting_decision" || stage === "offered") score = between(t.pg ? 64 : 54, 88);
      if (stage === "below_cutoff") score = between(28, (t.pg ? 60 : 50) - 4);
      const jamb = t.pg ? [] : [{ subject: "Use of English", score: between(55, 82) }, { subject: "Mathematics", score: between(50, 85) }, { subject: "Physics", score: between(45, 80) }, { subject: "Chemistry", score: between(45, 80) }];
      const waec = t.pg ? [] : wSubjects.map((s) => ({ subject: s, grade: pick(grades), sitting: 1, optional: false }));
      appRows.push({ id: appId, applicant: applicantId, prog: t.prog.id, progPrefix: t.prog.prefix, status: submitted ? "submitted" : "draft", per, dept: t.dept, pg: t.pg, stage, num, confirmed, score, jamb, waec,
        payRef: stage === "fee_unpaid" || stage === "draft" ? null : `APPFEE-27-${String(appSeq).padStart(4, "0")}` });
      pi++;
    }
  }
  // Two applicants whose e-mails reach the tester's inbox: a draft, and an offered undergraduate.
  appRows[0].per.email = mail("applicant1");
  const firstOffered = appRows.find((a) => a.stage === "offered" && !a.pg);
  firstOffered.per.email = mail("applicant2");
  for (const a of appRows) applicantRows.push([a.applicant, instId, a.per.email, hash, day(-50)]);

  const offered = appRows.filter((a) => a.stage === "offered");
  const batchOf = {}; const batchRows = [];
  for (const a of offered) if (!batchOf[a.dept.code]) { batchOf[a.dept.code] = uuid(); batchRows.push([batchOf[a.dept.code], instId, a.dept.id, NEXT, admStaff[0].id, "approved", registrar.id, day(-6), 1, 1, day(-8)]); }
  const cand = [];
  let pos = 0, variantN = 0;
  for (const a of [...offered].sort((x, y) => x.pg - y.pg || x.dept.code.localeCompare(y.dept.code))) {
    const variant = variantN++ % 5; // 0 offered, 1 accepted, 2 acceptance paid, 3 fully paid, 4 with HOD
    pos++;
    const fee = a.pg ? SCHOOL_FEE_PG[a.progPrefix] : SCHOOL_FEE[a.dept.facultyCode];
    const c = { id: uuid(), batch: batchOf[a.dept.code], dept: a.dept.id, name: a.per.full, email: a.per.email, status: "offer_sent", offer_sent_at: day(-6), token: crypto.randomBytes(18).toString("hex"), prog: a.prog, application: a.id, list_position: pos };
    if (variant >= 1) { c.status = "accepted"; c.accepted_at = day(-4); c.payment_reference = `ACC-27-${String(pos).padStart(4, "0")}`; }
    if (variant >= 2) { c.payment_confirmed = true; c.payment_confirmed_by = accounts[variant % accounts.length].id; c.payment_confirmed_at = day(-3); }
    if (variant >= 3) { c.school_fees_confirmed = true; c.school_fees_reference = `SCH-27-${String(pos).padStart(4, "0")}`; c.school_fees_amount = fee; c.school_fees_confirmed_by = accounts[(variant + 1) % accounts.length].id; c.school_fees_confirmed_at = day(-2); }
    if (variant === 4) { c.status = "forwarded_to_hod"; c.forwarded_at = day(-1); c.forwarded_by = registrar.id; }
    a.candId = c.id; cand.push(c);
  }

  await bulk(client, "applicants", ["id", "institution_id", "email", "password_hash", "email_verified_at"], applicantRows);
  const appInsert = appRows.map((a, i) => {
    const gender = a.per.female ? "Female" : "Male";
    const phone = `0800000${String(1000 + i).slice(-4)}`;
    const decision = a.stage === "offered" ? "offered" : a.stage === "below_cutoff" && i % 2 === 0 ? "not_offered" : null;
    return [
      a.id, instId, a.applicant, NEXT, a.prog, a.status, a.per.first, a.per.last, a.per.full, "Nigeria", states[i % states.length], "Enugu", gender,
      a.pg ? `199${i % 10}-0${1 + (i % 9)}-1${i % 9}` : `200${3 + (i % 3)}-0${1 + (i % 9)}-1${i % 9}`, "Enugu, Nigeria", "Guardian Demo", phone, a.per.email, phone,
      a.pg ? null : `2027${String(10000000 + i).slice(0, 8)}AB`, JSON.stringify(a.jamb), a.pg ? null : `4${String(10000000 + i)}`, 1, JSON.stringify(a.waec),
      a.payRef, a.confirmed, a.confirmed ? accounts[i % accounts.length].id : null, a.confirmed ? day(-12) : null,
      decision, decision ? registrar.id : null, decision ? day(-7) : null, a.status === "submitted" ? day(-20 + (i % 10)) : null,
      a.score, a.score != null ? admStaff[i % admStaff.length].id : null, a.score != null ? day(-10) : null, a.num,
      a.pg ? "Business Administration" : null, a.pg ? "Demo University" : null, a.pg ? 2022 : null, a.pg ? "second_upper" : null, a.pg ? 3.8 : null, 5, a.status === "submitted" ? (a.pg ? FEES.applicationPg : FEES.applicationUg) : null,
    ];
  });
  await bulk(client, "applications", [
    "id", "institution_id", "applicant_id", "academic_session_id", "programme_id", "status", "first_name", "surname", "certificate_name", "country", "state_of_origin", "state_of_residence", "gender",
    "date_of_birth", "contact_address", "guardian_name", "guardian_phone", "email", "phone",
    "jamb_reg_number", "jamb_subjects", "waec_exam_number", "waec_sittings", "waec_results",
    "payment_reference", "payment_confirmed", "payment_confirmed_by", "payment_confirmed_at",
    "registrar_decision", "decided_by", "decided_at", "submitted_at",
    "entrance_exam_score", "entrance_exam_recorded_by", "entrance_exam_recorded_at", "application_number",
    "first_degree_title", "first_degree_institution", "first_degree_year", "first_degree_class", "first_degree_cgpa", "first_degree_cgpa_scale", "application_fee_amount",
  ], appInsert);
  await client.query("INSERT INTO application_number_counters (institution_id, academic_session_id, last_value) VALUES ($1,$2,$3)", [instId, NEXT, appSeq]);
  bump("applicants", applicantRows.length);
  bump("applications", appInsert.length);

  await bulk(client, "admission_batches", ["id", "institution_id", "department_id", "academic_session_id", "uploaded_by", "status", "decided_by", "decided_at", "release_no", "list_batch_no", "created_at"], batchRows);
  const candOut = cand.map((c) => [
    c.id, c.batch, instId, c.dept, NEXT, c.name, c.email, 100, c.status, c.token, c.offer_sent_at, c.accepted_at || null,
    !!c.payment_confirmed, c.payment_reference || null, c.payment_confirmed_by || null, c.payment_confirmed_at || null, !!c.school_fees_confirmed, c.school_fees_reference || null, c.school_fees_amount ?? null,
    c.school_fees_confirmed_by || null, c.school_fees_confirmed_at || null, c.forwarded_at || null, c.forwarded_by || null, c.prog, c.application, c.list_position,
  ]);
  await bulk(client, "admission_candidates", [
    "id", "batch_id", "institution_id", "department_id", "academic_session_id", "full_name", "email", "level", "status", "accept_token", "offer_sent_at", "accepted_at",
    "payment_confirmed", "payment_reference", "payment_confirmed_by", "payment_confirmed_at", "school_fees_confirmed", "school_fees_reference", "school_fees_amount",
    "school_fees_confirmed_by", "school_fees_confirmed_at", "forwarded_at", "forwarded_by", "programme_id", "application_id", "list_position",
  ], candOut);
  for (const a of appRows) if (a.candId) await client.query("UPDATE applications SET admission_candidate_id = $2 WHERE id = $1", [a.id, a.candId]);
  bump("admission candidates", candOut.length);

  return { counts, instId, grad, students, depts, staff, accounts, admStaff, examsStaff, bschoolHod, deanByFaculty, vc, registrar, coordinator, cbs, gCgpa };
}

// Uploads the letterhead, logo, stamp and signatures (after the data is saved).
async function uploadAssets(instId) {
  const { institutionAssets } = await import("../lib/storage.js");
  const slots = { logo: ["logo.png", "logo_key"], letterhead: ["letterhead.png", "letterhead_key"], stamp: ["stamp.png", "stamp_key"], vc: ["vc.png", "vc_signature_key"], registrar: ["registrar.png", "registrar_signature_key"], accounts: ["accounts.png", "accounts_signature_key"] };
  const done = [];
  for (const [slot, [file, column]] of Object.entries(slots)) {
    const buf = fs.readFileSync(path.join(HERE, "cfu-assets", file));
    const key = `${instId}/${slot}.png`;
    await institutionAssets.uploadBuffer(key, buf, "image/png");
    await pool.query(`UPDATE institutions SET ${column} = $2 WHERE id = $1`, [instId, key]);
    done.push(slot);
  }
  return done;
}

async function main() {
  const client = await pool.connect();
  let result;
  try {
    await client.query("BEGIN");
    result = await build(client);
    console.log("\nChristFord University - what this run " + (DRY ? "WOULD create:" : "created:"));
    for (const [k, v] of Object.entries(result.counts)) console.log(`  ${k}: ${v}`);
    if (DRY) {
      await client.query("ROLLBACK");
      console.log("\nDRY RUN - nothing was saved.");
      return;
    }
    await client.query("COMMIT");
    // Now that the data is committed, run the platform's own CGPA recompute for the graduate's courses.
    const cs = await pool.query("SELECT * FROM courses WHERE institution_id = $1 AND result_status = 'final_approved'", [result.instId]);
    for (const c of cs.rows) await recomputeCgpaForRoster(c);
    const chk = (await pool.query("SELECT cgpa, total_credit_units FROM students WHERE id = $1", [result.grad.id])).rows[0];
    console.log(`\nGraduate check: CGPA ${Number(chk.cgpa).toFixed(2)} over ${chk.total_credit_units} credit units.`);
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\nFAILED - nothing was saved.\n", err.message);
    process.exitCode = 1;
    return;
  } finally {
    client.release();
  }

  try {
    const done = await uploadAssets(result.instId);
    console.log(`\nUploaded the logo, letterhead, stamp and signatures (${done.join(", ")}).`);
  } catch (err) {
    console.warn(`\nWARNING: the data was saved, but the images were not uploaded (${err.message}).`);
    console.warn("You can upload them from Institution settings > Assets using the files in src/db/cfu-assets/.");
  }

  const r = result;
  console.log("\nSaved. Every account uses the demo password you set.");
  console.log("\nStaff (sign in with e-mail):");
  for (const s of r.staff) console.log(`  ${s.name.padEnd(26)} ${s.email}`);
  console.log("\nStudents (sign in with matric number, institution CFU):");
  for (const s of [...r.students, r.grad]) console.log(`  ${s.matric.padEnd(16)} ${s.name.padEnd(24)} ${s.email}`);
}
main().finally(() => pool.end());
