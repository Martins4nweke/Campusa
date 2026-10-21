import bcrypt from "bcryptjs";
import { pool } from "./pool.js";

// SAFETY (2026-10-21): this creates logins whose passwords are written in this file (including a PLATFORM
// ADMIN), so it must never run against the live database. It refuses unless DATABASE_URL points at this
// computer, or VARSITOR_DEMO_DB=yes is set on purpose for a demo database kept online.
{
  const url = process.env.DATABASE_URL || "";
  const local = /@(localhost|127\.0\.0\.1)(:\d+)?\//.test(url) || /^postgres(ql)?:\/\/(localhost|127\.0\.0\.1)/.test(url);
  if (!local && process.env.VARSITOR_DEMO_DB !== "yes") {
    console.error("Not run: DATABASE_URL is not on this computer. The demo seed creates logins with publicly known passwords, so it is for a local demo copy only (set VARSITOR_DEMO_DB=yes only for a demo database kept online).");
    process.exit(1);
  }
}

const INSTITUTION_NAME = "David Umahi Federal University of Health Sciences";
const INSTITUTION_SHORT = "DUFUHS";
const DEMO_STAFF_EMAIL = "invigilator@dufuhs.edu.ng";
const DEMO_STAFF_PASSWORD = "varsitor-demo"; // dev-only demo credential — see README
// A second account so co-invigilation (course-scoped chat + shared
// monitoring — see DECISIONS.md) has someone to test it with out of the
// box. Same password as the coordinator, for the same dev-only reason.
const DEMO_CO_STAFF_EMAIL = "co-invigilator@dufuhs.edu.ng";
const DEMO_CO_STAFF_NAME = "Dr. Femi Okoro (Co-Invigilator)";
// Platform-admin account for institution billing (see DECISIONS.md
// "Institution billing"). Deliberately NOT the DUFUHS demo coordinator
// — conflating institution-level and platform-level roles on one
// account would be confusing for the demo. `staff.institution_id`
// is NOT NULL, so this row still has to belong to some institution;
// it's tied to DUFUHS's row purely for that FK reason. Its
// `is_platform_admin` powers are global, not scoped to DUFUHS — a
// platform admin sees and manages every institution, including ones
// it has no other relationship with.
const PLATFORM_ADMIN_EMAIL = "platformadmin@varsitor.app";
const PLATFORM_ADMIN_PASSWORD = "varsitor-platform-admin"; // dev-only demo credential — see README/DECISIONS.md
const PLATFORM_ADMIN_NAME = "Uchay (Platform Admin)";

async function seed() {
  await pool.query("BEGIN");
  try {
    await pool.query("DELETE FROM institutions WHERE short_name = $1", [INSTITUTION_SHORT]);

    // is_exempt = true: DUFUHS is the pilot institution and is exempt
    // from the billing paywall permanently (see DECISIONS.md
    // "Institution billing"). Set explicitly here, not just relied on
    // via schema.sql's backfill UPDATE — this seed DELETEs and
    // re-INSERTs the DUFUHS row every run, which would otherwise wipe
    // that backfill back to the column default (false) on every reseed.
    const instRes = await pool.query(
      `INSERT INTO institutions (name, short_name, snapshot_retention_days, flagged_hold_buffer_days, email_domain, is_exempt)
       VALUES ($1,$2,$3,$4,$5,true) RETURNING id`,
      [INSTITUTION_NAME, INSTITUTION_SHORT, 45, 14, "dufuhs.edu.ng"]
    );
    const institutionId = instRes.rows[0].id;

    const passwordHash = await bcrypt.hash(DEMO_STAFF_PASSWORD, 10);
    const staffRes = await pool.query(
      `INSERT INTO staff (institution_id, email, password_hash, full_name)
       VALUES ($1,$2,$3,$4) RETURNING id`,
      [institutionId, DEMO_STAFF_EMAIL, passwordHash, "Dr. Ngozi Eze (Invigilator)"]
    );
    const staffId = staffRes.rows[0].id;

    const coStaffRes = await pool.query(
      `INSERT INTO staff (institution_id, email, password_hash, full_name)
       VALUES ($1,$2,$3,$4) RETURNING id`,
      [institutionId, DEMO_CO_STAFF_EMAIL, passwordHash, DEMO_CO_STAFF_NAME]
    );
    const coStaffId = coStaffRes.rows[0].id;

    const platformAdminHash = await bcrypt.hash(PLATFORM_ADMIN_PASSWORD, 10);
    await pool.query(
      `INSERT INTO staff (institution_id, email, password_hash, full_name, is_platform_admin)
       VALUES ($1,$2,$3,$4,true)`,
      [institutionId, PLATFORM_ADMIN_EMAIL, platformAdminHash, PLATFORM_ADMIN_NAME]
    );

    // Course/module hierarchy (see DECISIONS.md). Dr. Eze coordinates
    // this course and is the only one who could have added Dr. Okoro as
    // a co-invigilator — that invite is seeded here so the demo shows
    // co-invigilation working immediately rather than requiring the
    // staff to set it up by hand first.
    const courseRes = await pool.query(
      `INSERT INTO courses (institution_id, code, title, coordinator_id)
       VALUES ($1,$2,$3,$4) RETURNING id`,
      [institutionId, "PHY204", "Physics 204", staffId]
    );
    const courseId = courseRes.rows[0].id;

    const moduleRes = await pool.query(
      `INSERT INTO modules (course_id, title) VALUES ($1,$2) RETURNING id`,
      [courseId, "Thermodynamics"]
    );
    const moduleId = moduleRes.rows[0].id;

    await pool.query(
      `INSERT INTO course_invigilators (course_id, staff_id, added_by) VALUES ($1,$2,$3)`,
      [courseId, coStaffId, staffId]
    );

    const examRes = await pool.query(
      `INSERT INTO exams
         (institution_id, code, title, subject, duration_minutes, proctoring_level,
          submit_warning_seconds, max_students, starts_at, ends_at, course_id, module_id, created_by)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8, now(), now() + interval '3 hours', $9, $10, $11)
       RETURNING id`,
      [
        institutionId,
        "PHY204",
        "Midterm — Thermodynamics",
        "PHY 204",
        12,
        "standard",
        300,
        150, // cohort target — institutions can set this lower per exam
        courseId,
        moduleId,
        staffId,
      ]
    );
    const examId = examRes.rows[0].id;

    const questions = [
      {
        type: "mcq",
        prompt:
          "Which law explains why gas pressure rises when volume is reduced at constant temperature?",
        points: 2,
        source: "ai_generated",
        options: [
          { label: "Charles's Law", correct: false },
          { label: "Boyle's Law", correct: true },
          { label: "Gay-Lussac's Law", correct: false },
          { label: "Avogadro's Law", correct: false },
        ],
      },
      {
        type: "mcq",
        prompt: "The first law of thermodynamics is a statement of conservation of:",
        points: 2,
        source: "manual",
        options: [
          { label: "Momentum", correct: false },
          { label: "Entropy", correct: false },
          { label: "Energy", correct: true },
          { label: "Mass only", correct: false },
        ],
      },
      {
        type: "mcq",
        prompt: "In an adiabatic process, which quantity is held at zero?",
        points: 2,
        source: "ai_generated",
        options: [
          { label: "Heat transfer (Q)", correct: true },
          { label: "Work done (W)", correct: false },
          { label: "Change in internal energy (ΔU)", correct: false },
          { label: "Temperature", correct: false },
        ],
      },
      {
        type: "essay",
        prompt:
          "Explain, with reference to enthalpy, why bond-breaking is endothermic and bond-forming is exothermic.",
        points: 10,
        source: "manual",
        rubric:
          "Award credit for: (1) bond-breaking requires energy input, (2) bond-forming releases energy as a more stable arrangement is reached, (3) correct link to overall reaction enthalpy as the balance of the two.",
      },
      {
        type: "essay",
        prompt:
          "Derive the ideal gas law from kinetic theory and state two limiting assumptions of the model.",
        points: 10,
        source: "manual",
        rubric:
          "Award credit for: (1) correct derivation steps from kinetic theory, (2) correct final form PV = nRT, (3) two valid limiting assumptions (e.g. point particles, no intermolecular forces).",
      },
      {
        type: "essay",
        prompt:
          "A 2 kg block of ice at 0°C is heated until it becomes steam at 100°C. Describe, stage by stage, what happens to the energy supplied.",
        points: 10,
        source: "ai_generated",
        rubric:
          "Award credit for: (1) latent heat of fusion stage, (2) sensible heating of liquid water, (3) latent heat of vaporization stage, with correct ordering.",
      },
    ];

    let pos = 1;
    for (const q of questions) {
      const qRes = await pool.query(
        `INSERT INTO questions (exam_id, position, type, prompt, points, source, rubric)
         VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING id`,
        [examId, pos, q.type, q.prompt, q.points, q.source, q.rubric || null]
      );
      const questionId = qRes.rows[0].id;
      if (q.options) {
        let opos = 1;
        for (const opt of q.options) {
          await pool.query(
            `INSERT INTO mcq_options (question_id, position, label, is_correct)
             VALUES ($1,$2,$3,$4)`,
            [questionId, opos, opt.label, opt.correct]
          );
          opos++;
        }
      }
      pos++;
    }

    // A small demo roster — per-course now (see DECISIONS.md "Continuous
    // assessment"), shared automatically by every CA and the main exam
    // under PHY204. Real cohorts load via
    // `npm run import-roster -- <course_code> <csv|xlsx>`.
    const roster = [
      { matric: "DUFUHS/MED/21/0142", name: "Ada Fajemisin", email: "a.fajemisin@dufuhs.edu.ng", extra: 0 },
      { matric: "DUFUHS/MED/21/0158", name: "Chidera Nwosu", email: "c.nwosu@dufuhs.edu.ng", extra: 0 },
      { matric: "DUFUHS/MED/21/0163", name: "Tobi Adeyemi", email: "t.adeyemi@dufuhs.edu.ng", extra: 15 }, // extended-time accommodation
    ];
    for (const r of roster) {
      await pool.query(
        `INSERT INTO course_roster (course_id, matric_number, full_name, email, extra_minutes)
         VALUES ($1,$2,$3,$4,$5)`,
        [courseId, r.matric, r.name, r.email, r.extra]
      );
    }

    await pool.query("COMMIT");
    console.log(
      `Seeded ${INSTITUTION_SHORT} / exam PHY204 (${examId}) with ${questions.length} questions and ${roster.length} rostered students.`
    );
    console.log(`Try joining with matric number: ${roster[0].matric}`);
    console.log(`Coordinator login: ${DEMO_STAFF_EMAIL} / ${DEMO_STAFF_PASSWORD}`);
    console.log(`Co-invigilator login: ${DEMO_CO_STAFF_EMAIL} / ${DEMO_STAFF_PASSWORD} (already invited to PHY204)`);
    console.log(`Platform admin login: ${PLATFORM_ADMIN_EMAIL} / ${PLATFORM_ADMIN_PASSWORD} (global — see DECISIONS.md)`);
  } catch (err) {
    await pool.query("ROLLBACK");
    throw err;
  } finally {
    await pool.end();
  }
}

seed().catch((err) => {
  console.error(err);
  process.exit(1);
});
