// Editing a student's name or e-mail from a course roster (2026-11-02). The change goes everywhere it matters in this
// institution: the student's own record (so sign-in codes, password resets and the portal use it), every course roster
// they are on, and every exam roster. Same cascade the Institution admin's "change e-mail" uses.
import { pool } from "../db/pool.js";
import { recordActivity } from "./auditLog.js";

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export async function updateStudentContact({ institutionId, matric, fullName, email, actor }) {
  const name = fullName === undefined ? undefined : String(fullName).replace(/\s+/g, " ").trim();
  const mail = email === undefined ? undefined : String(email).trim().toLowerCase();
  if (name !== undefined && (name.length < 2 || name.length > 120)) throw Object.assign(new Error("Type the student's full name."), { status: 400 });
  if (mail !== undefined && mail !== "" && (!EMAIL.test(mail) || mail.length > 120)) throw Object.assign(new Error("Enter a valid email address."), { status: 400 });
  if (name === undefined && mail === undefined) throw Object.assign(new Error("Nothing to change."), { status: 400 });

  const student = (await pool.query("SELECT id, full_name, email FROM students WHERE institution_id = $1 AND matric_number = $2", [institutionId, matric])).rows[0];
  if (student && mail) {
    const clash = await pool.query("SELECT 1 FROM students WHERE institution_id = $1 AND lower(email) = $2 AND id <> $3 LIMIT 1", [institutionId, mail, student.id]);
    if (clash.rowCount > 0) throw Object.assign(new Error("That email already belongs to another student."), { status: 409 });
  }
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS surname TEXT");
  await pool.query("ALTER TABLE students ADD COLUMN IF NOT EXISTS other_names TEXT");
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    if (student) {
      if (name !== undefined) await client.query("UPDATE students SET full_name = $2, surname = NULL, other_names = NULL WHERE id = $1", [student.id, name]);
      if (mail !== undefined) await client.query("UPDATE students SET email = $2 WHERE id = $1", [student.id, mail || null]);
    }
    const sets = [];
    const p = [institutionId, matric];
    if (name !== undefined) {
      p.push(name);
      sets.push(`full_name = $${p.length}`);
    }
    if (mail !== undefined) {
      p.push(mail || null);
      sets.push(`email = $${p.length}`);
    }
    await client.query(`UPDATE course_roster r SET ${sets.join(", ")} FROM courses c WHERE c.id = r.course_id AND c.institution_id = $1 AND r.matric_number = $2`, p);
    await client.query(`UPDATE exam_roster r SET ${sets.join(", ")} FROM exams e WHERE e.id = r.exam_id AND e.institution_id = $1 AND r.matric_number = $2`, p);
    await client.query("COMMIT");
  } catch (err) {
    await client.query("ROLLBACK");
    throw err;
  } finally {
    client.release();
  }
  await recordActivity({
    institutionId, actorStaffId: actor.staffId, actorRole: actor.role, action: "student.contact_change", entityType: "student", entityId: student?.id || null, matricNumber: matric,
    before: { fullName: student?.full_name ?? null, email: student?.email ?? null }, after: { fullName: name ?? null, email: mail ?? null },
  });
  return { ok: true };
}