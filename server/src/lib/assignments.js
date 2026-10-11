// Course-level assignments: created by the coordinator or any co-lecturer,
// visible to all of them, shown to registered students beside the lectures.
import { pool } from "../db/pool.js";

let ensured = null;
export function ensureAssignmentSchema() {
  if (!ensured) {
    ensured = (async () => {
      await pool.query(`
        CREATE TABLE IF NOT EXISTS assignments (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          course_id UUID NOT NULL REFERENCES courses(id) ON DELETE CASCADE,
          title TEXT NOT NULL,
          instructions TEXT,
          due_at TIMESTAMPTZ,
          max_score NUMERIC,
          allow_late BOOLEAN NOT NULL DEFAULT true,
          attachment_path TEXT,
          attachment_name TEXT,
          created_by UUID,
          created_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )`);
      await pool.query(`CREATE INDEX IF NOT EXISTS assignments_course_idx ON assignments (course_id)`);
      await pool.query(`
        CREATE TABLE IF NOT EXISTS assignment_submissions (
          id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
          assignment_id UUID NOT NULL REFERENCES assignments(id) ON DELETE CASCADE,
          student_id UUID NOT NULL,
          matric_number TEXT NOT NULL,
          file_path TEXT NOT NULL,
          file_name TEXT NOT NULL,
          note TEXT,
          submitted_at TIMESTAMPTZ NOT NULL DEFAULT now(),
          is_late BOOLEAN NOT NULL DEFAULT false,
          score NUMERIC,
          feedback TEXT,
          graded_by UUID,
          graded_at TIMESTAMPTZ,
          UNIQUE (assignment_id, matric_number)
        )`);
      await pool.query(`ALTER TABLE assignments ADD COLUMN IF NOT EXISTS rubric TEXT`);
      await pool.query(`ALTER TABLE assignment_submissions ADD COLUMN IF NOT EXISTS ai_score NUMERIC`);
      await pool.query(`ALTER TABLE assignment_submissions ADD COLUMN IF NOT EXISTS ai_confidence NUMERIC`);
      await pool.query(`ALTER TABLE assignment_submissions ADD COLUMN IF NOT EXISTS ai_feedback TEXT`);
      await pool.query(`ALTER TABLE assignment_submissions ADD COLUMN IF NOT EXISTS ai_at TIMESTAMPTZ`);
    })().catch((e) => { ensured = null; throw e; });
  }
  return ensured;
}

export const MAX_FILE_BYTES = 15 * 1024 * 1024;
export const ALLOWED_EXT = /\.(pdf|docx?|pptx?|xlsx?|txt|md|csv|zip|png|jpe?g|webp|heic)$/i;

export function safeName(name) {
  return String(name || "file").replace(/[^\w.\- ]+/g, "_").slice(0, 120);
}
