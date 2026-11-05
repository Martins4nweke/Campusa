import { pool } from "../db/pool.js";

// HOD "not a carry-over" ruling, stored on the course. Created on first
// use so no separate migration step is needed (also in schema.sql for
// fresh databases).
let ensured = null;
export function ensureCarryoverSchema() {
  if (!ensured) {
    ensured = pool
      .query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS not_carryover BOOLEAN NOT NULL DEFAULT false")
      // Compulsory (C) or Elective (E), set by the HOD (2026-11-05). Every course starts as C.
      .then(() => pool.query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS course_status TEXT NOT NULL DEFAULT 'C' CHECK (course_status IN ('C', 'E'))"))
      .catch((err) => { ensured = null; throw err; });
  }
  return ensured;
}
