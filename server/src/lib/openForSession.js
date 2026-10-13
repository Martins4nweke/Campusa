// "Open for new session": copy a course forward into another academic
// session so nobody has to retype it. Copies the course's setup (code,
// title, credit units, level, term, department, programme, coordinator,
// grade weights, co-lecturers). Does NOT copy the roster, exams, lectures,
// marks or results: those start empty. The original course is untouched.

import { ensureCourseWeightSchema } from "./courseWeights.js";

const COPY_COLUMNS = [
  "code", "title", "coordinator_id", "ca_weight_percent", "assignment_weight_percent",
  "department_id", "level", "term", "credit_units", "programme_id", "approval_status",
  "bloom_default", "result_entry_mode", "raw_ca_max_score", "raw_main_max_score",
];

// db: the pool or a client inside a transaction.
// Returns { status: "created" | "exists" | "same_session" | "missing", courseId }.
export async function cloneCourseToSession(db, sourceCourseId, toSessionId) {
  await ensureCourseWeightSchema();
  const srcRes = await db.query("SELECT * FROM courses WHERE id = $1", [sourceCourseId]);
  const src = srcRes.rows[0];
  if (!src) return { status: "missing" };
  if (src.academic_session_id === toSessionId) return { status: "same_session", courseId: src.id };
  const existing = await db.query(
    "SELECT id FROM courses WHERE institution_id = $1 AND code = $2 AND academic_session_id = $3",
    [src.institution_id, src.code, toSessionId]
  );
  if (existing.rowCount > 0) return { status: "exists", courseId: existing.rows[0].id };

  const cols = COPY_COLUMNS.filter((c) => c in src);
  const values = cols.map((c) => {
    const v = src[c];
    return v !== null && typeof v === "object" && !(v instanceof Date) ? JSON.stringify(v) : v;
  });
  const insert = await db.query(
    `INSERT INTO courses (institution_id, academic_session_id, ${cols.join(", ")})
     VALUES ($1, $2, ${cols.map((_, i) => `$${i + 3}`).join(", ")})
     RETURNING id`,
    [src.institution_id, toSessionId, ...values]
  );
  const newId = insert.rows[0].id;
  await db.query(
    `INSERT INTO course_invigilators (course_id, staff_id, role, added_by)
     SELECT $1, staff_id, role, added_by FROM course_invigilators WHERE course_id = $2`,
    [newId, src.id]
  );
  return { status: "created", courseId: newId };
}
