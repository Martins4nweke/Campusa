import { pool } from "../db/pool.js";

// HOD "not a carry-over" ruling, stored on the course. Created on first
// use so no separate migration step is needed (also in schema.sql for
// fresh databases).
let ensured = null;
export function ensureCarryoverSchema() {
  if (!ensured) {
    ensured = pool
      .query("ALTER TABLE courses ADD COLUMN IF NOT EXISTS not_carryover BOOLEAN NOT NULL DEFAULT false")
      .catch((err) => { ensured = null; throw err; });
  }
  return ensured;
}
