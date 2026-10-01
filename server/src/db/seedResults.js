// Stage 6 of the Kingsford staged demo — turns scores.csv into REAL
// graded exam data, run through the platform's actual grading/CGPA/
// graduation pipeline (server/src/lib/grading.js), not a shortcut
// table. This deliberately mirrors what a real exam produces:
//
//   for each course in scores.csv:
//     - one published 'main' exam, one 100-point MCQ question
//     - grades_finalized_at stamped (unlocks appeal-window logic,
//       same as a coordinator clicking "Finalize grades")
//     - course.result_status set to 'final_approved' (same end-state
//       as a course that walked HOD -> Dean -> Exams & Records ->
//       Registrar approval; this script skips stepping through each
//       office for demo speed, but leaves that same trail of a
//       'coordinator' role stamp so the state is indistinguishable
//       from one that did)
//   for each student in scores.csv:
//     - a submitted exam_session
//     - one graded, submitted answer carrying their target score
//     - course_roster.registered_at stamped (so the carry-over /
//       CGPA machinery, which only looks at *registered* roster rows,
//       actually sees this course)
//   then: institution_grade_bands.recomputeCgpaForRoster() is called
//     for every touched course — the SAME function a real grade
//     approval calls — so students.cgpa and students.total_credit_units
//     come out of the platform's own formula, not a hand-typed number.
//
// This is NOT part of onboardInstitution.js on purpose (see that
// file's header: it never touches exam/grade data) — scores are
// activity, not roster data, so they get their own script.
//
// SETUP: copy this file into server/src/db/seedResults.js — right next
// to onboardInstitution.js, whose pool/env setup it reuses. Then add a
// script to server/package.json next to the existing "onboard" one:
//   "seed-results": "node src/db/seedResults.js"
//
// Usage (same flag shape as `npm run onboard`):
//   npm run seed-results -- --institution KFU /path/to/stage-6-results
//
// (Point the folder argument at wherever you keep scores.csv — it does
// not need to live inside the server folder itself.)

import { readFileSync, existsSync } from "fs";
import { join } from "path";
import { parse } from "csv-parse/sync";
import { pool } from "./pool.js"; // same folder as onboardInstitution.js
import { recomputeCgpaForRoster } from "../lib/grading.js";

async function main() {
  const args = process.argv.slice(2);
  const instFlagIdx = args.indexOf("--institution");
  const shortName = instFlagIdx >= 0 ? args[instFlagIdx + 1] : null;
  const folder = args.filter((a, i) => a !== "--institution" && i !== instFlagIdx + 1)[0];

  if (!shortName || !folder) {
    console.error("Usage: npm run seed-results -- --institution <SHORT_NAME> /path/to/stage-6-results");
    process.exit(1);
  }
  const scoresPath = join(folder, "scores.csv");
  if (!existsSync(scoresPath)) {
    console.error(`scores.csv not found in ${folder}`);
    process.exit(1);
  }

  const rows = parse(readFileSync(scoresPath), { columns: true, skip_empty_lines: true });

  const instRes = await pool.query("SELECT id FROM institutions WHERE short_name = $1", [shortName]);
  if (instRes.rowCount === 0) {
    console.error(`No institution "${shortName}" found — run the earlier onboarding stages first.`);
    process.exit(1);
  }
  const institutionId = instRes.rows[0].id;

  // Group score rows by course so we only build one exam per course.
  const byCourse = new Map();
  for (const r of rows) {
    const code = r.course_code.trim().toUpperCase();
    if (!byCourse.has(code)) byCourse.set(code, []);
    byCourse.get(code).push({ matric: r.matric_number.trim().toUpperCase(), score: Number(r.score) });
  }

  const touchedCourseIds = [];

  for (const [code, entries] of byCourse.entries()) {
    const courseRes = await pool.query(
      "SELECT id, coordinator_id FROM courses WHERE institution_id = $1 AND code = $2",
      [institutionId, code]
    );
    if (courseRes.rowCount === 0) {
      console.warn(`Skipping ${code} — course not found (run stage 4 first).`);
      continue;
    }
    const course = courseRes.rows[0];
    touchedCourseIds.push(course.id);

    // One main exam per course, created once (idempotent — safe to re-run).
    let examRes = await pool.query(
      "SELECT id FROM exams WHERE institution_id = $1 AND code = $2 AND kind = 'main'",
      [institutionId, `${code}-MAIN`]
    );
    let examId;
    let questionId;
    if (examRes.rowCount === 0) {
      const ins = await pool.query(
        `INSERT INTO exams (institution_id, course_id, code, title, kind, duration_minutes, is_published, created_by)
         VALUES ($1,$2,$3,$4,'main',60,true,$5) RETURNING id`,
        [institutionId, course.id, `${code}-MAIN`, `${code} — End of Semester Examination`, course.coordinator_id]
      );
      examId = ins.rows[0].id;
      const q = await pool.query(
        `INSERT INTO questions (exam_id, position, type, prompt, points, source)
         VALUES ($1,1,'mcq','Overall course performance (seeded for demo purposes).',100,'manual')
         RETURNING id`,
        [examId]
      );
      questionId = q.rows[0].id;
      const opts = ["Option A", "Option B", "Option C", "Option D"];
      for (let i = 0; i < opts.length; i++) {
        await pool.query(
          `INSERT INTO mcq_options (question_id, position, label, is_correct) VALUES ($1,$2,$3,$4)`,
          [questionId, i + 1, opts[i], i === 0]
        );
      }
    } else {
      examId = examRes.rows[0].id;
      // Repair pass: an earlier version of this script never set
      // course_id on creation, which silently zeroed every combined
      // score (courseGradesSummary can't find an exam for the course
      // at all). Safe to run every time — a no-op once already correct.
      await pool.query("UPDATE exams SET course_id = $1 WHERE id = $2", [course.id, examId]);
      const q = await pool.query("SELECT id FROM questions WHERE exam_id = $1 LIMIT 1", [examId]);
      questionId = q.rows[0].id;
    }
    const optRes = await pool.query(
      "SELECT id FROM mcq_options WHERE question_id = $1 ORDER BY position LIMIT 1",
      [questionId]
    );
    const optionId = optRes.rows[0].id;

    for (const { matric, score } of entries) {
      const studentRes = await pool.query(
        "SELECT id FROM students WHERE institution_id = $1 AND matric_number = $2",
        [institutionId, matric]
      );
      if (studentRes.rowCount === 0) {
        console.warn(`Skipping ${matric} on ${code} — student not found (run stage 5 first).`);
        continue;
      }
      const studentId = studentRes.rows[0].id;

      const sessRes = await pool.query(
        `INSERT INTO exam_sessions (exam_id, student_id, status, device_check_passed, consent_given_at, started_at, submitted_at)
         VALUES ($1,$2,'submitted',true,now(),now(),now())
         ON CONFLICT (exam_id, student_id) DO UPDATE SET status = 'submitted', submitted_at = now()
         RETURNING id`,
        [examId, studentId]
      );
      const sessionId = sessRes.rows[0].id;

      await pool.query(
        `INSERT INTO answers (session_id, question_id, mode, selected_option_id, submitted, score, graded_at, graded_by)
         VALUES ($1,$2,'mcq',$3,true,$4,now(),$5)
         ON CONFLICT (session_id, question_id) DO UPDATE SET score = EXCLUDED.score, graded_at = now(), graded_by = EXCLUDED.graded_by`,
        [sessionId, questionId, optionId, score, course.coordinator_id]
      );

      // Only a *registered* roster row counts toward carry-over/graduation
      // checks (see lib/grading.js outstandingCarryOvers) — stamp it now
      // that this student's result for the course actually exists.
      await pool.query(
        `UPDATE course_roster SET registered_at = COALESCE(registered_at, now())
         WHERE course_id = $1 AND matric_number = $2`,
        [course.id, matric]
      );
    }

    await pool.query(
      `UPDATE exams SET grades_finalized_at = now() WHERE id = $1`,
      [examId]
    );
    await pool.query(
      `UPDATE courses SET result_status = 'final_approved' WHERE id = $1`,
      [course.id]
    );
    console.log(`${code}: exam graded + finalized, ${entries.length} student result(s), course marked final_approved.`);
  }

  // Recompute CGPA/total_credit_units the same way a real approval does
  // — once per touched course is enough; recomputeCgpaForRoster loops
  // every student on that course's roster and re-derives their CGPA
  // from ALL of their now-final_approved courses.
  for (const courseId of touchedCourseIds) {
    const c = await pool.query("SELECT * FROM courses WHERE id = $1", [courseId]);
    await recomputeCgpaForRoster(c.rows[0]);
  }

  console.log("\nDone. Every course above is now gradable/approved and every listed student has a real, computed CGPA.");
  console.log("Try it: sign in as a Dean or the Registrar and open Graduation candidates for a 400-level department —");
  console.log("KFU/2022/CSC/001 should show eligible; KFU/2022/CSC/002 should show blocked on an outstanding carry-over (CSC301).");
}

main()
  .then(() => pool.end())
  .catch((err) => {
    console.error(err);
    pool.end();
    process.exit(1);
  });