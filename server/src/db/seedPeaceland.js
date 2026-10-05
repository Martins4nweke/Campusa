// Peaceland University, Enugu - DEMO data seeder (2026-10-05).
//
//   PLU_DEMO_PASSWORD='...' node src/db/seedPeaceland.js [--dry-run]
//
// Creates a complete, fictitious university for demonstrations and
// testing: faculties, departments, programmes, staff in every role,
// courses with a coordinator and co-lecturers, students, and live
// admissions / fees activity for the Registrar, Accounts and Admissions
// screens. Everything is written in ONE transaction: if anything fails,
// nothing is kept. --dry-run does the whole run and then rolls back.
//
// It refuses to run if "PLU" already exists. To start over (or to remove
// the demo for good) run clearPeaceland.js first.
//
// The demo password (PLU_DEMO_PASSWORD, at least 8 characters) is only
// ever held in memory: it is hashed with bcrypt and never written to a
// file or printed.

import crypto from "crypto";
import bcrypt from "bcryptjs";
import { pool } from "./pool.js";
import {
  INSTITUTION, FACULTIES, ADMIN_FACULTY, ADMISSIONS_DEPT, SCHOOL_FEE_BY_FACULTY, SCHOOL_FEE_PG, FEES,
  FIRST_M, FIRST_F, SURNAMES,
} from "./peacelandData.js";

const DRY = process.argv.includes("--dry-run");
const PASSWORD = process.env.PLU_DEMO_PASSWORD || "";
if (PASSWORD.length < 8) {
  console.error("Set PLU_DEMO_PASSWORD to a demo password of at least 8 characters.");
  process.exit(1);
}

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
const rand = rng(20261005);
const pick = (arr) => arr[Math.floor(rand() * arr.length)];
const between = (a, b) => a + Math.floor(rand() * (b - a + 1));
const letters = (s) => s.toLowerCase().replace(/[^a-z]/g, "");
const day = (offsetDays) => new Date(Date.UTC(2026, 9, 5, 9, 0, 0) + offsetDays * 86400000).toISOString();

const usedEmails = new Set();
const usedNames = new Set();
function person(domain, female = rand() < 0.45) {
  for (let i = 0; i < 200; i++) {
    const first = pick(female ? FIRST_F : FIRST_M);
    const last = pick(SURNAMES);
    const full = `${first} ${last}`;
    if (usedNames.has(full)) continue;
    usedNames.add(full);
    let local = `${letters(first)}.${letters(last)}`;
    let email = `${local}@${domain}`;
    let n = 2;
    while (usedEmails.has(email)) email = `${local}${n++}@${domain}`;
    usedEmails.add(email);
    return { first, last, full, email, female };
  }
  throw new Error("Ran out of unique names");
}

async function bulk(client, table, cols, rows, tail = "") {
  const CHUNK = 400;
  for (let i = 0; i < rows.length; i += CHUNK) {
    const part = rows.slice(i, i + CHUNK);
    const params = [];
    const values = part.map((r) => `(${r.map((v) => { params.push(v); return `$${params.length}`; }).join(",")})`);
    await client.query(`INSERT INTO ${table} (${cols.join(",")}) VALUES ${values.join(",")} ${tail}`, params);
  }
}

// ---------- the build -------------------------------------------------------
async function build(client) {
  const exists = await client.query("SELECT 1 FROM institutions WHERE short_name = $1", [INSTITUTION.shortName]);
  if (exists.rowCount) {
    throw new Error(`"${INSTITUTION.shortName}" already exists. Run clearPeaceland.js first if you want to start again.`);
  }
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
       admission_bank_name = 'Demo Bank Plc', admission_bank_account_name = 'Peaceland University Demo Account', admission_bank_account_number = '0000000001',
       application_fee_amount = $4, application_fee_pg_amount = $5, applications_open = true, application_close_date = '2027-03-31',
       admission_min_waec_grade = 'C6', admission_jamb_cutoff = 180, admission_max_waec_sittings = 2, entrance_exam_max_score = 100,
       admission_contact_phone = '+234 800 000 0000', admission_contact_email = $6, admission_contact_address = 'Admissions Office, Peaceland University, Enugu, Nigeria'
     WHERE id = $1`,
    [instId, INSTITUTION.shortName, FEES.acceptance, FEES.applicationUg, FEES.applicationPg, `admissions@${INSTITUTION.emailDomain}`]
  );

  // Nigerian 5-point scale and degree classes.
  const bands = [["A", 70, 100, 5], ["B", 60, 69.99, 4], ["C", 50, 59.99, 3], ["D", 45, 49.99, 2], ["E", 40, 44.99, 1], ["F", 0, 39.99, 0]];
  await bulk(client, "institution_grade_bands", ["institution_id", "letter_grade", "min_score", "max_score", "grade_point"], bands.map((b) => [instId, ...b]));
  const classes = [["First Class", 4.5, null], ["Second Class Upper", 3.5, 4.49], ["Second Class Lower", 2.4, 3.49], ["Third Class", 1.5, 2.39], ["Pass", 1.0, 1.49]];
  await bulk(client, "institution_degree_classifications", ["institution_id", "label", "min_cgpa", "max_cgpa"], classes.map((c) => [instId, ...c]));

  // ----- sessions ---------------------------------------------------------------
  const sess = { past: uuid(), current: uuid(), next: uuid() };
  await bulk(client, "academic_sessions", ["id", "institution_id", "name", "is_current", "current_term"], [
    [sess.past, instId, "2025/2026", false, "Second"],
    [sess.current, instId, "2026/2027", true, "First"],
    [sess.next, instId, "2027/2028", false, null],
  ]);
  await client.query("UPDATE institutions SET application_session_id = $2 WHERE id = $1", [instId, sess.next]);

  // ----- faculties + departments + programmes ---------------------------------
  const faculties = [...FACULTIES.map((f) => ({ ...f })), { code: ADMIN_FACULTY.code, name: ADMIN_FACULTY.name, departments: [] }];
  const facId = {};
  for (const f of faculties) facId[f.code] = uuid();
  await bulk(client, "faculties", ["id", "institution_id", "name", "short_code"], faculties.map((f) => [facId[f.code], instId, f.name, f.code]));
  bump("faculties", faculties.length);

  const depts = []; // { id, code, name, facultyCode, programmes: [...] }
  for (const f of FACULTIES) for (const d of f.departments) depts.push({ id: uuid(), code: d.code, name: d.name, facultyCode: f.code, programmes: d.programmes.map((p) => ({ ...p, id: uuid() })) });
  const admDept = { id: uuid(), code: ADMISSIONS_DEPT.code, name: ADMISSIONS_DEPT.name, facultyCode: ADMIN_FACULTY.code, programmes: [] };
  const allDepts = [...depts, admDept];
  await bulk(client, "departments", ["id", "institution_id", "faculty_id", "name", "short_code"], allDepts.map((d) => [d.id, instId, facId[d.facultyCode], d.name, d.code]));
  await client.query("UPDATE departments SET is_admissions = true WHERE id = $1", [admDept.id]);
  bump("departments", allDepts.length);

  const progRows = [];
  for (const d of depts) for (const p of d.programmes) {
    const pg = p.level === "postgraduate";
    progRows.push([p.id, instId, d.id, p.name, p.years, pg ? "postgraduate" : "undergraduate", true, pg ? null : 180, pg ? 60 : 50, pg ? "second_lower" : null, pg ? 3.0 : null]);
  }
  await bulk(client, "programmes", ["id", "institution_id", "department_id", "name", "duration_years", "level", "accepting_applications", "jamb_cutoff", "entrance_exam_cutoff", "min_degree_class", "min_cgpa"], progRows);
  bump("programmes", progRows.length);

  // School fee schedule: levels 100 and 200 for every academic department.
  const feeFor = (d, p) => (p.level === "postgraduate" ? SCHOOL_FEE_PG[p.prefix] : SCHOOL_FEE_BY_FACULTY[d.facultyCode]);
  const feeRows = [];
  for (const d of depts) {
    const base = d.code === "SLB" ? 2000000 : SCHOOL_FEE_BY_FACULTY[d.facultyCode];
    for (const lvl of [100, 200]) feeRows.push([instId, d.id, lvl, base]);
  }
  await bulk(client, "school_fee_schedule", ["institution_id", "department_id", "level", "amount"], feeRows);

  // ----- staff ----------------------------------------------------------------------
  const staff = []; // { id, name, email, deptId, flags }
  const addStaff = (p, title, deptId, flags = {}) => {
    const s = { id: uuid(), name: `${title} ${p.full}`.trim(), email: p.email, deptId, flags };
    staff.push(s);
    return s;
  };
  const dom = INSTITUTION.emailDomain;
  const vc = addStaff(person(dom, false), "Prof.", null, { is_vc: true, is_institution_coordinator: true });
  const registrar = addStaff(person(dom, true), "Dr.", null, { is_registrar: true, is_institution_coordinator: true });
  // A dedicated Institution Coordinator (fixed name, so it never shifts the generated names).
  usedNames.add("Ngozi Eneh");
  usedEmails.add(`coordinator@${dom}`);
  const coordinator = addStaff({ full: "Ngozi Eneh", email: `coordinator@${dom}` }, "Mrs.", null, { is_institution_coordinator: true });

  // Admissions Office: HOD + 4.
  const admHod = addStaff(person(dom), "Dr.", admDept.id);
  const admStaff = [admHod];
  for (let i = 0; i < 4; i++) admStaff.push(addStaff(person(dom), pick(["Mr.", "Mrs.", "Ms."]), admDept.id));
  // Accounts: 5, head first.
  const accounts = [];
  for (let i = 0; i < 5; i++) accounts.push(addStaff(person(dom), i === 0 ? "Mr." : pick(["Mr.", "Mrs.", "Ms."]), null, { is_accounts: true }));
  const accountsHead = accounts[0];

  const TITLE = ["Prof.", "Prof.", "Dr.", "Dr.", "Dr.", "Dr.", "Mr.", "Mrs.", "Ms.", "Mr."];
  const lecturersByDept = {};
  const hodByDept = {};
  const deanByFaculty = {};
  for (const f of FACULTIES) {
    for (const d of depts.filter((x) => x.facultyCode === f.code)) {
      const list = [];
      for (let i = 0; i < 10; i++) {
        let title = TITLE[i];
        if (title === "Mr." || title === "Mrs." || title === "Ms.") {
          if (f.code === "FEN") title = "Engr.";
          else if (f.code === "FLW") title = "Barr.";
        }
        list.push(addStaff(person(dom), title, d.id));
      }
      lecturersByDept[d.code] = list;
      hodByDept[d.code] = list[0];
      if (!deanByFaculty[f.code]) deanByFaculty[f.code] = list[1]; // dean = 2nd lecturer of the faculty's first department
    }
  }
  await bulk(
    client, "staff",
    ["id", "institution_id", "email", "password_hash", "full_name", "department_id", "is_vc", "is_registrar", "is_accounts", "is_institution_coordinator"],
    staff.map((s) => [s.id, instId, s.email, hash, s.name, s.deptId, !!s.flags.is_vc, !!s.flags.is_registrar, !!s.flags.is_accounts, !!s.flags.is_institution_coordinator])
  );
  bump("staff", staff.length);
  await client.query("UPDATE institutions SET accounts_head_staff_id = $2 WHERE id = $1", [instId, accountsHead.id]);
  for (const d of depts) await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [d.id, hodByDept[d.code].id]);
  await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [admDept.id, admHod.id]);
  for (const f of FACULTIES) await client.query("UPDATE faculties SET dean_staff_id = $2 WHERE id = $1", [facId[f.code], deanByFaculty[f.code].id]);

  // Adverts on the application portal: the three St Luke Business School programmes.
  const slb = depts.find((x) => x.code === "SLB");
  const ADV = {
    MBA: ["MBA", "Master of Business Administration", "Applications open", "A two-year programme for ambitious managers and entrepreneurs.", ["2 years", "Evening and weekend classes", "Case-method teaching", "Enugu campus"]],
    EMB: ["EMB", "Executive MBA", "For senior leaders", "Designed for working executives who want to lead at scale.", ["2 years", "Weekend modules", "Senior-leader cohort", "Capstone with a live company"]],
    DBA: ["DBA", "Doctor of Business Administration", "Research doctorate", "A three-year applied doctorate for practitioners and scholars.", ["3 years", "Applied research", "Doctoral supervision", "Enugu campus"]],
  };
  const advRows = slb.programmes.map((p, i) => { const a = ADV[p.prefix]; return [instId, p.id, i + 1, a[0], a[1], a[2], a[3], JSON.stringify(a[4]), "2027-03-31", "Apply now", admHod.id]; });
  await bulk(client, "programme_adverts", ["institution_id", "programme_id", "position", "mark", "headline", "ribbon", "description", "facts", "apply_by", "button_text", "created_by"], advRows);
  bump("portal adverts", advRows.length);

  // ----- courses, coordinators, co-lecturers -----------------------------------------------
  const courseRows = [];
  const inviteRows = [];
  const courses = []; // { id, deptCode, prog, level, term, code }
  for (const d of depts) {
    const lecs = lecturersByDept[d.code];
    let k = 0;
    for (const p of d.programmes) {
      const titles = p.c.split("|");
      if (titles.length !== 20) throw new Error(`${p.name}: expected 20 course titles, got ${titles.length}`);
      let t = 0;
      for (const level of [100, 200]) for (const term of ["First", "Second"]) {
        for (let i = 1; i <= 5; i++) {
          const code = `${p.prefix} ${level / 100}${term === "First" ? 1 : 2}${i}`;
          const coord = lecs[k % lecs.length];
          const co1 = lecs[(k + 3) % lecs.length];
          const co2 = lecs[(k + 6) % lecs.length];
          const id = uuid();
          courseRows.push([id, instId, code, titles[t++], coord.id, d.id, sess.current, p.id, level, term, i % 4 === 0 ? 2 : 3, 30]);
          inviteRows.push([id, co1.id, coord.id, "co_lecturer"], [id, co2.id, coord.id, "co_lecturer"]);
          courses.push({ id, deptCode: d.code, prog: p, level, term, code });
          k++;
        }
      }
    }
  }
  await bulk(client, "courses", ["id", "institution_id", "code", "title", "coordinator_id", "department_id", "academic_session_id", "programme_id", "level", "term", "credit_units", "ca_weight_percent"], courseRows);
  await bulk(client, "course_invigilators", ["course_id", "staff_id", "added_by", "role"], inviteRows);
  bump("courses", courseRows.length);
  bump("co-lecturer assignments", inviteRows.length);

  // ----- students (10 per programme: 5 at 100L admitted in 2026, 5 at 200L from 2025) ---------
  const studentRows = [];
  const studentsByProg = {};
  const regRows = [];
  const rosterRows = [];
  const admissionBatchRows = [];
  const candidateRows = [];
  const counters = [];
  const students = [];
  let releaseNo = 0;
  const batchByDept = {};

  for (const d of depts) {
    const seqNext = { 26: 1, 25: 1 }; // matric numbers run per department and year
    for (const p of d.programmes) {
      const fee = feeFor(d, p) ?? SCHOOL_FEE_BY_FACULTY[d.facultyCode];
      const yearFee = d.code === "SLB" ? 2000000 : fee;
      const list = [];
      for (let n = 1; n <= 10; n++) {
        const lvl = n <= 5 ? 100 : 200;
        const yr = lvl === 100 ? 26 : 25;
        const seq = seqNext[yr]++;
        const per = person(`students.${dom}`);
        const matric = `${INSTITUTION.shortName}/${d.code}/${yr}/${String(seq).padStart(3, "0")}`;
        const id = uuid();
        const s = { id, matric, name: per.full, email: per.email, lvl, deptId: d.id, progId: p.id, prog: p, dept: d, yearFee };
        students.push(s);
        list.push(s);
        studentRows.push([id, instId, matric, per.full, per.email, hash, d.id, p.id, lvl, "active"]);
      }
      studentsByProg[p.id] = list;

      // Course roster: every course of the student's level in their programme.
      for (const s of list) {
        for (const c of courses.filter((x) => x.prog.id === p.id && x.level === s.lvl)) rosterRows.push([c.id, s.matric, s.name, s.email]);
      }
    }
    counters.push([instId, d.id, 2026, seqNext[26]], [instId, d.id, 2025, seqNext[25]]);
  }
  await bulk(client, "students", ["id", "institution_id", "matric_number", "full_name", "email", "password_hash", "department_id", "programme_id", "current_level", "status"], studentRows);
  await bulk(client, "matric_number_counters", ["institution_id", "department_id", "admission_year", "next_seq"], counters);
  await bulk(client, "course_roster", ["course_id", "matric_number", "full_name", "email"], rosterRows);
  bump("students", studentRows.length);
  bump("course roster entries", rosterRows.length);

  // Admitted 2026 intake (100L): approved batches, candidates admitted with fees paid.
  // Departments are released in two rounds: Batch A (first half), Batch B (second half).
  const half = Math.ceil(depts.length / 2);
  const batchNoOfDept = {};
  depts.forEach((d, i) => { batchNoOfDept[d.code] = i < half ? 1 : 2; });
  const admitBatchId = {};
  for (const d of depts) {
    admitBatchId[d.code] = uuid();
    admissionBatchRows.push([admitBatchId[d.code], instId, d.id, sess.current, admHod.id, "approved", registrar.id, day(-60 + batchNoOfDept[d.code] * 10), batchNoOfDept[d.code], batchNoOfDept[d.code], day(-62)]);
  }
  let position = 0;
  const admitOrdered = students.filter((s) => s.lvl === 100).sort((a, b) => batchNoOfDept[a.dept.code] - batchNoOfDept[b.dept.code] || a.prog.name.localeCompare(b.prog.name) || a.name.localeCompare(b.name));
  for (const s of admitOrdered) {
    position++;
    const b = batchNoOfDept[s.dept.code];
    candidateRows.push({
      id: uuid(), batch: admitBatchId[s.dept.code], dept: s.deptId, session: sess.current, name: s.name, email: s.email, level: 100, status: "admitted",
      offer_sent_at: day(-58 + b), accepted_at: day(-50 + b), payment_confirmed: true, payment_reference: `ACC-26-${position.toString().padStart(4, "0")}`,
      payment_confirmed_by: accounts[position % 5].id, payment_confirmed_at: day(-48 + b),
      school_fees_confirmed: true, school_fees_reference: `SCH-26-${position.toString().padStart(4, "0")}`, school_fees_amount: s.yearFee, school_fees_confirmed_by: accounts[(position + 1) % 5].id, school_fees_confirmed_at: day(-45 + b),
      admitted_at: day(-40 + b), admitted_by: hodByDept[s.dept.code].id, matric: s.matric, student: s.id, prog: s.progId, list_position: position,
    });
    regRows.push([instId, s.id, s.matric, sess.current, "First", "confirmed", false, `SCH-26-${position.toString().padStart(4, "0")}`, accounts[position % 5].id, day(-40 + b), null, 100, s.deptId, s.progId, true]);
  }

  // 200L students: 2025/2026 first + second semester paid; 2026/2027 first semester mostly paid.
  const second = students.filter((s) => s.lvl === 200);
  let ref = 0;
  for (const s of second) {
    const half = s.yearFee / 2;
    ref++;
    regRows.push([instId, s.id, s.matric, sess.past, "First", "confirmed", false, `REG-25A-${ref}`, accounts[ref % 5].id, day(-380), half, 100, s.deptId, s.progId, false]);
    regRows.push([instId, s.id, s.matric, sess.past, "Second", "confirmed", false, `REG-25B-${ref}`, accounts[(ref + 2) % 5].id, day(-250), half, 100, s.deptId, s.progId, false]);
    const k = ref % 5; // 0,1,2 paid; 3 awaiting Accounts; 4 not paid yet
    if (k <= 2) regRows.push([instId, s.id, s.matric, sess.current, "First", "confirmed", false, `REG-26A-${ref}`, accounts[ref % 5].id, day(-20 - k), half, 200, s.deptId, s.progId, false]);
    else if (k === 3) regRows.push([instId, s.id, s.matric, sess.current, "First", "pending_payment", false, `REG-26A-${ref}`, null, null, null, null, null, null, false]);
    else regRows.push([instId, s.id, s.matric, sess.current, "First", "pending_payment", false, null, null, null, null, null, null, null, false]);
  }

  // ----- applications: the live 2027/2028 cycle (7 per undergraduate programme, 4 per postgraduate) ----
  const applicantRows = [];
  const appRows = [];
  const batch2 = {}; // dept code -> batch id (offers for the live cycle)
  const batch2Rows = [];
  const cand2 = [];
  const states = ["Enugu", "Anambra", "Imo", "Abia", "Ebonyi", "Delta", "Lagos", "Kaduna", "Rivers", "Edo"];
  const wSubjects = ["English Language", "Mathematics", "Civic Education", "Biology", "Chemistry", "Physics", "Economics", "Government", "Literature in English"];
  const grades = ["A1", "B2", "B3", "C4", "C5", "C6"];
  let appSeq = 0;
  let progIdx = 0;
  const cutoffUg = 50, cutoffPg = 60;
  const stageNames = ["draft", "fee_unpaid", "fee_awaiting", "awaiting_test", "passed_awaiting_decision", "below_cutoff", "offered"];
  for (const d of depts) {
    for (const p of d.programmes) {
      const pg = p.level === "postgraduate";
      const n = pg ? 4 : 7;
      for (let i = 0; i < n; i++) {
        const stage = pg ? ["fee_awaiting", "awaiting_test", "passed_awaiting_decision", "offered"][i] : stageNames[i];
        const per = person("example.com");
        const applicantId = uuid();
        const appId = uuid();
        applicantRows.push([applicantId, instId, per.email, hash, day(-50)]);
        const submitted = stage !== "draft";
        const num = submitted ? `${INSTITUTION.shortName}/APP/27/${String(++appSeq).padStart(4, "0")}` : null;
        const confirmed = ["awaiting_test", "passed_awaiting_decision", "below_cutoff", "offered"].includes(stage);
        let score = null;
        if (stage === "passed_awaiting_decision" || stage === "offered") score = between(pg ? 64 : 54, 88);
        if (stage === "below_cutoff") score = between(28, (pg ? cutoffPg : cutoffUg) - 4);
        const jamb = pg ? [] : [{ subject: "Use of English", score: between(55, 82) }, { subject: "Mathematics", score: between(50, 85) }, { subject: "Physics", score: between(45, 80) }, { subject: "Chemistry", score: between(45, 80) }];
        const waec = pg ? [] : wSubjects.slice(0, 7).map((s) => ({ subject: s, grade: pick(grades), sitting: 1, optional: false }));
        appRows.push({
          id: appId, applicant: applicantId, prog: p.id, status: submitted ? "submitted" : "draft", per, dept: d, pg, stage, num, confirmed, score, jamb, waec,
          payRef: stage === "fee_unpaid" || stage === "draft" ? null : `APPFEE-27-${String(appSeq).padStart(4, "0")}`,
        });
      }
    }
  }

  // Offers for the live cycle: one batch per department, candidates in varied stages.
  const offered = appRows.filter((a) => a.stage === "offered");
  releaseNo = 3;
  let cIdx = 0;
  const live2Position = { n: 0 };
  const offeredByDept = {};
  for (const a of offered) (offeredByDept[a.dept.code] ||= []).push(a);
  const deptCodes = Object.keys(offeredByDept);
  deptCodes.forEach((code, i) => {
    const d = depts.find((x) => x.code === code);
    batch2[code] = uuid();
    batch2Rows.push([batch2[code], instId, d.id, sess.next, admHod.id, "approved", registrar.id, day(-6), 3, 1, day(-8)]);
  });
  const offeredOrdered = [...offered].sort((a, b) => a.pg - b.pg || a.dept.code.localeCompare(b.dept.code) || a.per.last.localeCompare(b.per.last));
  for (const a of offeredOrdered) {
    const variant = cIdx++ % 5; // 0 offered, 1 accepted (fee awaiting Accounts), 2 acceptance paid, 3 fully paid, 4 with HOD
    live2Position.n++;
    const pfee = a.pg ? SCHOOL_FEE_PG[a.dept.programmes.find((x) => x.id === a.prog).prefix] : SCHOOL_FEE_BY_FACULTY[a.dept.facultyCode];
    const candId = uuid();
    a.candId = candId;
    const c = {
      id: candId, batch: batch2[a.dept.code], dept: a.dept.id, session: sess.next, name: a.per.full, email: a.per.email, level: 100, status: "offer_sent",
      offer_sent_at: day(-6), token: crypto.randomBytes(18).toString("hex"), prog: a.prog, application: a.id, list_position: live2Position.n,
    };
    if (variant >= 1) { c.status = "accepted"; c.accepted_at = day(-4); c.payment_reference = `ACC-27-${String(live2Position.n).padStart(4, "0")}`; }
    if (variant >= 2) { c.payment_confirmed = true; c.payment_confirmed_by = accounts[variant].id; c.payment_confirmed_at = day(-3); }
    if (variant >= 3) { c.school_fees_confirmed = true; c.school_fees_reference = `SCH-27-${String(live2Position.n).padStart(4, "0")}`; c.school_fees_amount = pfee; c.school_fees_confirmed_by = accounts[(variant + 1) % 5].id; c.school_fees_confirmed_at = day(-2); }
    if (variant === 4) { c.status = "forwarded_to_hod"; c.forwarded_at = day(-1); c.forwarded_by = registrar.id; }
    cand2.push(c);
  }

  // ----- write applicants / applications -----------------------------------------------------------------
  await bulk(client, "applicants", ["id", "institution_id", "email", "password_hash", "email_verified_at"], applicantRows);
  const appInsert = appRows.map((a, i) => {
    const gender = a.per.female ? "Female" : "Male";
    const state = states[i % states.length];
    const phone = `0800000${String(1000 + i).slice(-4)}`;
    const pg = a.pg;
    const decision = a.stage === "offered" ? "offered" : a.stage === "below_cutoff" && i % 2 === 0 ? "not_offered" : null;
    return [
      a.id, instId, a.applicant, sess.next, a.prog, a.status, a.per.first, a.per.last, `${a.per.first} ${a.per.last}`, "Nigeria", state, "Enugu", gender,
      pg ? `199${i % 10}-0${1 + (i % 9)}-1${i % 9}` : `200${3 + (i % 3)}-0${1 + (i % 9)}-1${i % 9}`, "Enugu, Nigeria", "Guardian Demo", phone, a.per.email, phone,
      pg ? null : `2027${String(10000000 + i).slice(0, 8)}AB`, JSON.stringify(a.jamb), pg ? null : `4${String(10000000 + i)}`, 1, JSON.stringify(a.waec),
      a.payRef, a.confirmed, a.confirmed ? accounts[i % 5].id : null, a.confirmed ? day(-12) : null,
      decision, decision ? registrar.id : null, decision ? day(-7) : null, a.status === "submitted" ? day(-20 + (i % 10)) : null,
      a.score, a.score != null ? admStaff[1 + (i % 4)].id : null, a.score != null ? day(-10) : null, a.num,
      pg ? "Business Administration" : null, pg ? "Demo University" : null, pg ? 2022 : null, pg ? "second_upper" : null, pg ? 3.8 : null, 5, a.status === "submitted" ? (pg ? FEES.applicationPg : FEES.applicationUg) : null,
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
  await client.query("INSERT INTO application_number_counters (institution_id, academic_session_id, last_value) VALUES ($1,$2,$3)", [instId, sess.next, appSeq]);
  bump("applicants", applicantRows.length);
  bump("applications", appInsert.length);

  // ----- write batches + candidates -------------------------------------------------------------------------
  await bulk(client, "admission_batches", ["id", "institution_id", "department_id", "academic_session_id", "uploaded_by", "status", "decided_by", "decided_at", "release_no", "list_batch_no", "created_at"], [...admissionBatchRows, ...batch2Rows]);
  const candCols = [
    "id", "batch_id", "institution_id", "department_id", "academic_session_id", "full_name", "email", "level", "status", "accept_token", "offer_sent_at", "accepted_at",
    "payment_confirmed", "payment_reference", "payment_confirmed_by", "payment_confirmed_at", "school_fees_confirmed", "school_fees_reference", "school_fees_amount",
    "school_fees_confirmed_by", "school_fees_confirmed_at", "forwarded_at", "forwarded_by", "admitted_at", "admitted_by", "matric_number", "student_id", "programme_id", "application_id", "list_position",
  ];
  const candOut = [...candidateRows, ...cand2].map((c) => [
    c.id, c.batch, instId, c.dept, c.session, c.name, c.email, c.level, c.status, c.token || null, c.offer_sent_at || null, c.accepted_at || null,
    !!c.payment_confirmed, c.payment_reference || null, c.payment_confirmed_by || null, c.payment_confirmed_at || null, !!c.school_fees_confirmed, c.school_fees_reference || null, c.school_fees_amount ?? null,
    c.school_fees_confirmed_by || null, c.school_fees_confirmed_at || null, c.forwarded_at || null, c.forwarded_by || null, c.admitted_at || null, c.admitted_by || null, c.matric || null, c.student || null, c.prog, c.application || null, c.list_position,
  ]);
  await bulk(client, "admission_candidates", candCols, candOut);
  for (const a of appRows) if (a.candId) await client.query("UPDATE applications SET admission_candidate_id = $2 WHERE id = $1", [a.id, a.candId]);
  bump("admission candidates", candOut.length);

  await bulk(client, "semester_registrations", [
    "institution_id", "student_id", "matric_number", "academic_session_id", "term", "status", "exempted", "payment_reference", "confirmed_by", "confirmed_at", "amount_paid", "level_at_payment", "department_id_at_payment", "programme_id_at_payment", "from_admission",
  ], regRows);
  bump("semester registrations", regRows.length);

  return {
    counts,
    summary: {
      instId,
      accounts: accounts.map((a) => a.email),
      admissions: admStaff.map((a) => a.email),
      vc: vc.email, registrar: registrar.email, coordinator: coordinator.email,
      sampleDean: deanByFaculty.FSC.email, sampleHod: hodByDept.CSC.email, sampleLecturer: lecturersByDept.CSC[4].email,
      sampleStudent100: studentsByProg[depts[0].programmes[0].id][0].matric, sampleStudent200: studentsByProg[depts[0].programmes[0].id][5].matric,
    },
  };
}

async function main() {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const { counts, summary } = await build(client);
    console.log("\nPeaceland University, Enugu - what this run " + (DRY ? "WOULD create:" : "created:"));
    for (const [k, v] of Object.entries(counts)) console.log(`  ${k}: ${v}`);
    if (DRY) {
      await client.query("ROLLBACK");
      console.log("\nDRY RUN - nothing was saved.");
    } else {
      await client.query("COMMIT");
      console.log("\nSaved. Sign in with these accounts (the demo password you set):");
      console.log(`  VC (also institution coordinator): ${summary.vc}`);
      console.log(`  Registrar (also institution coordinator): ${summary.registrar}`);
      console.log(`  Institution Coordinator (separate account): ${summary.coordinator}`);
      console.log(`  Admissions HOD: ${summary.admissions[0]}`);
      console.log(`  Accounts head: ${summary.accounts[0]}`);
      console.log(`  A Dean (Science): ${summary.sampleDean}`);
      console.log(`  An HOD (Computer Science): ${summary.sampleHod}`);
      console.log(`  A lecturer (Computer Science): ${summary.sampleLecturer}`);
      console.log(`  Students sign in with matric number: ${summary.sampleStudent100} (100L), ${summary.sampleStudent200} (200L), institution PLU`);
    }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    console.error("\nFAILED - nothing was saved.\n", err.message);
    process.exitCode = 1;
  } finally {
    client.release();
    await pool.end();
  }
}
main();
