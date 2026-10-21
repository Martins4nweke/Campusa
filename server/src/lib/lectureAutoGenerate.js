// Classroom's auto-generated CA quiz pipeline (see DECISIONS.md
// "Classroom auto-generated CA"). Fires once a live lecture ends or a
// recorded lecture's video finishes uploading (routes/lectures.js calls
// this — never fires on its own, there's no scheduler here): drafts a
// CA exam from the lecture's notes via the same Gemini call the manual
// question builder uses, and links it back onto the lecture row so the
// client can send the coordinator straight to reviewing it.
//
// This never publishes anything on its own — the created exam is a
// draft (is_published = false), same rule builder.js already enforces
// for every other authoring path. A human still has to open the Exam
// Builder, review what Gemini wrote, and click Publish.

import { pool } from "../db/pool.js";
import { generateQuestionsFromNotes, GeminiNotConfiguredError } from "./gemini.js";
import { withUsage } from "./usage.js";
import { appendQuestions } from "../routes/builder.js";

const MIN_NOTES_LENGTH = 40; // matches generateQuestionsFromNotes' own floor

// Optional (2026-10-21): the lecturer chooses whether a quiz is made when the lecture ends or its video is
// uploaded. lectures.auto_quiz is their choice when setting the lecture up (default: no); pressing "End lecture"
// asks again. "Generate CA quiz now" on the lecture page always works.
let quizSchemaReady = null;
export function ensureLectureQuizSchema() {
  if (!quizSchemaReady) {
    quizSchemaReady = pool.query("ALTER TABLE lectures ADD COLUMN IF NOT EXISTS auto_quiz BOOLEAN NOT NULL DEFAULT false").catch((err) => {
      quizSchemaReady = null;
      throw err;
    });
  }
  return quizSchemaReady;
}

/** "true"/"false"/booleans from a request (JSON or a form); anything else = not answered. */
export function parseQuizChoice(v) {
  if (v === true || v === "true" || v === "1" || v === "yes") return true;
  if (v === false || v === "false" || v === "0" || v === "no") return false;
  return undefined;
}

/** Makes the quiz only if the lecturer wants one: their answer now (choice), else the lecture's setting. */
export async function maybeLectureAutoGenerate(lecture, choice) {
  const wanted = choice !== undefined ? choice : !!lecture.auto_quiz;
  if (wanted) return runLectureAutoGenerate(lecture);
  await pool.query(
    `UPDATE lectures SET auto_generate_status = 'skipped', auto_generate_error = $2 WHERE id = $1`,
    [lecture.id, "You chose not to make a quiz from this lecture. Press \"Generate CA quiz now\" if you change your mind."]
  );
  return { status: "not_wanted" };
}

// A CA's total_marks is required (see schema.sql / builder.js) — with no
// question-by-question editorial pass yet at generation time, the
// straightforward default is "what the requested question mix would sum
// to if Gemini hits every default points value," which the coordinator
// can still edit afterward like any other CA.
function defaultTotalMarks(mcqCount, essayCount) {
  return mcqCount * 2 + essayCount * 10;
}

async function uniqueExamCode(courseCode) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const code = `${courseCode}-CA-${suffix}`;
    const existing = await pool.query("SELECT 1 FROM exams WHERE code = $1", [code]);
    if (existing.rowCount === 0) return code;
  }
  // Astronomically unlikely to ever reach this, but fail loudly rather
  // than silently colliding if it somehow does.
  throw new Error("Could not generate a unique exam code after several attempts.");
}

// Runs the pipeline for one lecture row (already loaded by the caller —
// this function trusts it, same as builder.js trusts an exam it already
// loaded via loadCoordinatedExam). Always resolves; failure is recorded
// on the lecture row (auto_generate_status/'failed' + the error message)
// rather than thrown, so a Gemini hiccup never loses the lecture's
// video/notes that were already saved successfully.
export async function runLectureAutoGenerate(lecture) {
  const notesText = (lecture.notes_text || "").trim();
  if (notesText.length < MIN_NOTES_LENGTH) {
    await pool.query(
      `UPDATE lectures SET auto_generate_status = 'skipped', auto_generate_error = $2 WHERE id = $1`,
      [lecture.id, "No lecture notes (or too short) to generate a quiz from — add notes and use \"Generate CA quiz\" to try again."]
    );
    return { status: "skipped" };
  }

  await pool.query(
    `UPDATE lectures SET auto_generate_status = 'running', auto_generate_error = NULL, auto_generate_started_at = now() WHERE id = $1`,
    [lecture.id]
  );

  try {
    const courseRes = await pool.query("SELECT * FROM courses WHERE id = $1", [lecture.course_id]);
    const course = courseRes.rows[0];
    if (!course) throw new Error("This lecture's course no longer exists.");

    const mcqCount = lecture.generate_mcq_count ?? 4;
    const essayCount = lecture.generate_essay_count ?? 2;

    // Cap the auto-generated CA at the course's actual enrolled roster
    // size rather than a made-up number — nothing about "200" was ever
    // this course's real class size. Fall back to 200 only if the
    // roster hasn't been set up yet (rosterSize === 0), so an
    // institution still mid-onboarding doesn't end up with a
    // zero-seat quiz; the coordinator can always adjust it in the
    // Exam Builder before publishing either way.
    // archived_at IS NULL — see DECISIONS.md "Course roster: removing a
    // student": count only currently-active students toward class size,
    // not everyone who has ever been on this roster.
    const rosterRes = await pool.query(
      "SELECT COUNT(*)::int AS n FROM course_roster WHERE course_id = $1 AND archived_at IS NULL",
      [lecture.course_id]
    );
    const rosterSize = rosterRes.rows[0].n;
    const maxStudents = rosterSize > 0 ? rosterSize : 200;

    const questions = await withUsage({ institutionId: lecture.institution_id, kind: "question_generation" }, () =>
      generateQuestionsFromNotes({
        notesText,
        mcqCount,
        essayCount,
        subject: course.title,
      })
    );

    if (questions.length === 0) {
      await pool.query(
        `UPDATE lectures SET auto_generate_status = 'failed', auto_generate_error = $2 WHERE id = $1`,
        [lecture.id, "The AI generator didn't return any usable questions from these notes — try adding more detail, or generate manually from the Exam Builder."]
      );
      return { status: "failed" };
    }

    const code = await uniqueExamCode(course.code);
    const examRes = await pool.query(
      `INSERT INTO exams
         (institution_id, code, title, subject, duration_minutes, proctoring_level,
          max_students, is_published, created_by, course_id, module_id, kind, total_marks,
          default_availability_hours)
       VALUES ($1,$2,$3,$4,$5,'standard',$6,false,$7,$8,$9,'ca',$10,$11)
       RETURNING *`,
      [
        lecture.institution_id,
        code,
        `CA — ${lecture.title}`,
        course.title,
        20, // minutes — a short post-lecture check, coordinator can change before publishing
        maxStudents,
        lecture.created_by,
        lecture.course_id,
        lecture.module_id,
        defaultTotalMarks(mcqCount, essayCount),
        lecture.generate_availability_hours ?? 2,
      ]
    );
    const exam = examRes.rows[0];

    await appendQuestions(exam.id, questions);

    await pool.query(
      `UPDATE lectures SET auto_generate_status = 'done', auto_ca_exam_id = $2, auto_generate_error = NULL WHERE id = $1`,
      [lecture.id, exam.id]
    );
    return { status: "done", examId: exam.id };
  } catch (err) {
    const message = err instanceof GeminiNotConfiguredError ? err.message : err.message || "Question generation failed.";
    await pool.query(
      `UPDATE lectures SET auto_generate_status = 'failed', auto_generate_error = $2 WHERE id = $1`,
      [lecture.id, message]
    );
    return { status: "failed", error: message };
  }
}
