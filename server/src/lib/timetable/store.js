// Timetable (2026-11-25): tables, created the first time the feature is used (no migration step).
//  tt_timetables  a department's timetable for a session and term: settings, the courses on it (items, with their
//                 weekly slots), draft or added to the department (published)
//  tt_outlines    a course's outline: weekly topics and the lecturer for each week (made in Varsitor or uploaded)
//  tt_lectures    the Classroom lectures a published timetable created, so publishing again updates them instead of
//                 adding duplicates (only lectures that haven't started are ever changed or removed)
//  tt_reminders   the course reminders the timetable created for its lectures (topped up a week ahead)
import { pool } from "../../db/pool.js";
import { ensureReminderSchema } from "../reminders.js";

let ready = null;
export function ensureTimetable() {
  if (!ready)
    ready = (async () => {
      await ensureReminderSchema(); // lectures.scheduled_at
      await pool.query("ALTER TABLE departments ADD COLUMN IF NOT EXISTS timetable_coordinator_staff_id UUID REFERENCES staff(id) ON DELETE SET NULL"); // named by the HOD
      await pool.query(`
        CREATE TABLE IF NOT EXISTS tt_timetables (
          id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
          department_id  UUID NOT NULL REFERENCES departments(id) ON DELETE CASCADE,
          session_id     UUID REFERENCES academic_sessions(id) ON DELETE SET NULL,
          term           TEXT NOT NULL DEFAULT '',
          title          TEXT NOT NULL,
          status         TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'published')),
          settings       JSONB NOT NULL DEFAULT '{}'::jsonb,
          items          JSONB NOT NULL DEFAULT '[]'::jsonb,
          created_by     UUID REFERENCES staff(id) ON DELETE SET NULL,
          created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
          updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
          published_at   TIMESTAMPTZ,
          published_by   UUID REFERENCES staff(id) ON DELETE SET NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tt_timetables_dept ON tt_timetables (department_id);
        ALTER TABLE tt_timetables ADD COLUMN IF NOT EXISTS programme_id UUID REFERENCES programmes(id) ON DELETE SET NULL;
        CREATE TABLE IF NOT EXISTS tt_outlines (
          course_id      UUID PRIMARY KEY REFERENCES courses(id) ON DELETE CASCADE,
          institution_id UUID NOT NULL REFERENCES institutions(id) ON DELETE CASCADE,
          weeks          JSONB NOT NULL DEFAULT '[]'::jsonb,
          source         TEXT NOT NULL DEFAULT 'made',
          file_name      TEXT,
          updated_by     UUID REFERENCES staff(id) ON DELETE SET NULL,
          updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        -- the Word file an outline was uploaded from, kept so lecturers on the course and its students can download it (2026-12)
        ALTER TABLE tt_outlines ADD COLUMN IF NOT EXISTS file_data BYTEA;
        ALTER TABLE tt_outlines ADD COLUMN IF NOT EXISTS file_mime TEXT;
        CREATE TABLE IF NOT EXISTS tt_lectures (
          lecture_id     UUID PRIMARY KEY REFERENCES lectures(id) ON DELETE CASCADE,
          timetable_id   UUID NOT NULL REFERENCES tt_timetables(id) ON DELETE CASCADE,
          course_id      UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          item_key       TEXT NOT NULL,
          week           INTEGER NOT NULL,
          slot           INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS idx_tt_lectures_tt ON tt_lectures (timetable_id);
        -- reminders the timetable made (in the existing course_reminders), so it can top them up and tidy them
        CREATE TABLE IF NOT EXISTS tt_reminders (
          reminder_id    UUID PRIMARY KEY REFERENCES course_reminders(id) ON DELETE CASCADE,
          timetable_id   UUID NOT NULL REFERENCES tt_timetables(id) ON DELETE CASCADE
        );
      `);
    })().catch((e) => {
      ready = null;
      throw e;
    });
  return ready;
}
