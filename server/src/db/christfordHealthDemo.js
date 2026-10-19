// ChristFord University (CFU) - DEMO health-sciences structure for testing the
// professional-programmes (MBBS / DPT) assessment design. Fictitious people only.
//
//   CFU_DEMO_PASSWORD='...' node src/db/christfordHealthDemo.js
//
// Adds, to the existing CFU demo institution:
//   Faculty of Basic Medical Sciences  : Anatomy, Physiology   (servicing departments, each also runs its own programme)
//   Faculty of Health Sciences         : Physiotherapy (DPT), Medicine and Surgery (MBBS)
// plus HODs, Deans, lecturers, students, shared courses, and a ready-made
// "Anatomy" subject for the current session. Safe to run twice: it stops if
// the demo faculties already exist. Nothing existing is changed.

import bcrypt from "bcryptjs";
import { pool } from "./pool.js";
import { ensureProfSchema } from "../lib/profProgrammes.js";

const PASSWORD = process.env.CFU_DEMO_PASSWORD || "";
if (PASSWORD.length < 8) {
  console.error("Set CFU_DEMO_PASSWORD to a demo password of at least 8 characters.");
  process.exit(1);
}
const mail = (tag) => `martins.nweke+cfu.${tag}@gmail.com`;

async function main() {
  await ensureProfSchema();
  const client = await pool.connect();
  try {
    const inst = (await client.query("SELECT id FROM institutions WHERE short_name = 'CFU'")).rows[0];
    if (!inst) throw new Error("ChristFord University (CFU) was not found. Seed it first.");
    const instId = inst.id;
    if ((await client.query("SELECT 1 FROM faculties WHERE institution_id = $1 AND short_code = 'FBMS'", [instId])).rowCount) {
      console.log("The health demo already exists - nothing changed.");
      return;
    }
    const session = (await client.query("SELECT id FROM academic_sessions WHERE institution_id = $1 AND is_current", [instId])).rows[0];
    if (!session) throw new Error("CFU has no current academic session.");
    const hash = await bcrypt.hash(PASSWORD, 10);

    await client.query("BEGIN");
    const faculty = async (code, name) =>
      (await client.query("INSERT INTO faculties (institution_id, name, short_code) VALUES ($1,$2,$3) RETURNING id", [instId, name, code])).rows[0].id;
    const dept = async (facultyId, code, name) =>
      (await client.query("INSERT INTO departments (institution_id, faculty_id, name, short_code) VALUES ($1,$2,$3,$4) RETURNING id", [instId, facultyId, name, code])).rows[0].id;
    const person = async (tag, name, deptId) =>
      (await client.query("INSERT INTO staff (institution_id, email, password_hash, full_name, department_id) VALUES ($1,$2,$3,$4,$5) RETURNING id", [instId, mail(tag), hash, name, deptId])).rows[0].id;
    const programme = async (deptId, name, years) =>
      (await client.query("INSERT INTO programmes (institution_id, department_id, name, duration_years) VALUES ($1,$2,$3,$4) RETURNING id", [instId, deptId, name, years])).rows[0].id;

    const fbms = await faculty("FBMS", "Faculty of Basic Medical Sciences");
    const fhs = await faculty("FHS", "Faculty of Health Sciences");
    const ana = await dept(fbms, "ANA", "Department of Anatomy");
    const phy = await dept(fbms, "PHY", "Department of Physiology");
    const pht = await dept(fhs, "PHT", "Department of Physiotherapy");
    const med = await dept(fhs, "MED", "Department of Medicine and Surgery");

    const deanB = await person("dean.fbms", "Prof. Ifeoma Nwosu", null);
    const deanH = await person("dean.fhs", "Prof. Chidiebere Anyanwu", null);
    await client.query("UPDATE faculties SET dean_staff_id = $2 WHERE id = $1", [fbms, deanB]);
    await client.query("UPDATE faculties SET dean_staff_id = $2 WHERE id = $1", [fhs, deanH]);

    const hods = {
      ana: await person("ana.hod", "Dr. Obiora Eneh", ana),
      phy: await person("phy.hod", "Dr. Nneka Ibekwe", phy),
      pht: await person("pht.hod", "Dr. Chisom Agu", pht),
      med: await person("med.hod", "Dr. Kelechi Ogbu", med),
    };
    await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [ana, hods.ana]);
    await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [phy, hods.phy]);
    await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [pht, hods.pht]);
    await client.query("UPDATE departments SET head_staff_id = $2 WHERE id = $1", [med, hods.med]);

    const lec = {
      ana1: await person("ana.lecturer1", "Dr. Ugochukwu Madu", ana),
      ana2: await person("ana.lecturer2", "Dr. Adaeze Okeke", ana),
      ana3: await person("ana.lecturer3", "Mr. Tobenna Ejike", ana),
      phy1: await person("phy.lecturer1", "Dr. Chinwe Ani", phy),
      phy2: await person("phy.lecturer2", "Mr. Ikechukwu Dike", phy),
      pht1: await person("pht.lecturer1", "Dr. Amarachi Uba", pht),
      med1: await person("med.lecturer1", "Dr. Somto Okafor", med),
    };

    const pDpt = await programme(pht, "Doctor of Physiotherapy (DPT)", 5);
    const pMbbs = await programme(med, "Bachelor of Medicine, Bachelor of Surgery (MBBS)", 6);
    const pAna = await programme(ana, "B.Sc. Anatomy", 4);

    // Shared servicing courses (no single programme): taught by Anatomy / Physiology for several programmes.
    const course = async (code, title, deptId, coordinator, programmeId, cu) =>
      (await client.query(
        `INSERT INTO courses (institution_id, code, title, coordinator_id, department_id, academic_session_id, programme_id, level, term, credit_units, ca_weight_percent)
         VALUES ($1,$2,$3,$4,$5,$6,$7,200,'First',$8,30) RETURNING id`,
        [instId, code, title, coordinator, deptId, session.id, programmeId, cu])).rows[0].id;
    const cAna1 = await course("ANA 201", "Gross Anatomy of the Limbs", ana, lec.ana1, null, 3);
    const cAna2 = await course("ANA 202", "Histology", ana, lec.ana2, null, 2);
    const cAna3 = await course("ANA 203", "Embryology", ana, lec.ana3, null, 4);
    const cPhy1 = await course("PHY 201", "General Physiology", phy, lec.phy1, null, 3);
    const cPhy2 = await course("PHY 202", "Neurophysiology", phy, lec.phy2, null, 3);
    const cPht = await course("PHT 201", "Introduction to Physiotherapy Practice", pht, lec.pht1, pDpt, 2);
    const cMed = await course("MED 201", "Introduction to Clinical Medicine", med, lec.med1, pMbbs, 2);

    const studentsSpec = [
      ["DPT", pDpt, pht, ["Chiamaka Obi", "Ebube Nwankwo", "Kamsiyochukwu Eze"]],
      ["MBBS", pMbbs, med, ["Oluchi Ibe", "Tochukwu Aneke", "Ifeanyi Nnaji"]],
      ["ANA", pAna, ana, ["Ngozika Ude", "Chigozie Onu"]],
    ];
    const rosterFor = (progCode) => {
      const base = [cAna1, cAna2, cAna3, cPhy1, cPhy2];
      return progCode === "DPT" ? [...base, cPht] : progCode === "MBBS" ? [...base, cMed] : base;
    };
    let n = 0;
    for (const [code, progId, deptId, names] of studentsSpec) {
      for (const name of names) {
        n += 1;
        const matric = `CFU/${code}/2025/${String(n).padStart(3, "0")}`;
        const email = mail(`${code.toLowerCase()}.student${n}`);
        const s = await client.query(
          `INSERT INTO students (institution_id, matric_number, full_name, email, password_hash, department_id, programme_id, current_level, status)
           VALUES ($1,$2,$3,$4,$5,$6,$7,200,'active') RETURNING id`,
          [instId, matric, name, email, hash, deptId, progId]);
        for (const cid of rosterFor(code)) {
          await client.query(
            "INSERT INTO course_roster (course_id, matric_number, full_name, email, level, registered_at) VALUES ($1,$2,$3,$4,200, now())",
            [cid, matric, name, email]);
        }
        void s;
      }
    }

    // Professional scheme for DPT and MBBS (Anatomy's own B.Sc. stays standard).
    for (const pid of [pDpt, pMbbs]) {
      await client.query("UPDATE programmes SET assessment_scheme = 'professional' WHERE id = $1", [pid]);
      await client.query("INSERT INTO programme_assessment_settings (programme_id, cat_weight, subject_pass_mark, course_floor, distinction_mark) VALUES ($1,30,50,50,70)", [pid]);
    }

    // The Anatomy subject, owned by the Anatomy department, for the current session.
    const sub = (await client.query(
      "INSERT INTO subjects (institution_id, department_id, code, name, created_by) VALUES ($1,$2,'ANA','Anatomy',$3) RETURNING id", [instId, ana, hods.ana])).rows[0].id;
    const off = (await client.query(
      "INSERT INTO subject_offerings (subject_id, institution_id, academic_session_id, term, exam_mode, created_by) VALUES ($1,$2,$3,'First','manual',$4) RETURNING id",
      [sub, instId, session.id, hods.ana])).rows[0].id;
    await client.query("INSERT INTO subject_exam_parts (offering_id, position, name, mode, max_score, weight_percent) VALUES ($1,1,'Main exam','manual',100,100)", [off]);
    await client.query("INSERT INTO subject_exam_parts (offering_id, position, name, mode, max_score, weight_percent, component) VALUES ($1,1,'CAT','manual',100,100,'cat')", [off]);
    for (const cid of [cAna1, cAna2, cAna3]) await client.query("INSERT INTO subject_offering_courses (offering_id, course_id) VALUES ($1,$2)", [off, cid]);

    await client.query("COMMIT");
    console.log("Health demo added to CFU: 2 faculties, 4 departments, 3 programmes, 7 courses, " + n + " students, Anatomy subject.");
    console.log("Sign in as e.g. " + mail("ana.hod") + " (Anatomy HOD) or " + mail("pht.hod") + " (Physiotherapy HOD), with your demo password.");
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {});
    throw err;
  } finally {
    client.release();
    await pool.end();
  }
}
main().catch((err) => { console.error(err.message); process.exit(1); });
