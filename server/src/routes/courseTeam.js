// Course team changes (2026-11-02): a lecturer leaves a course on their own, and the HOD removes a lecturer from a course
// (a coordinator can only be removed when someone else takes the course over). Per-route auth, so it is safe to mount early.
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { isNonAcademicOfficer, NON_ACADEMIC_OFFICER_BLOCK_MESSAGE } from "../lib/staffGuard.js";
import { recordActivity } from "../lib/auditLog.js";

export const courseTeamRouter = Router();

// A co-lecturer or invigilator leaves a course. The coordinator must hand it over first.
courseTeamRouter.post("/staff/courses/:courseId/leave", requireStaff, ah(async (req, res) => {
  const course = (await pool.query("SELECT id, code, coordinator_id FROM courses WHERE id = $1 AND institution_id = $2", [req.params.courseId, req.staff.institutionId])).rows[0];
  if (!course) return res.status(404).json({ error: "Course not found." });
  if (course.coordinator_id === req.staff.staffId) {
    return res.status(400).json({ error: "You are the coordinator of this course. Use Transfer coordinator first (tick \"remove me from the course\"), then you are out." });
  }
  const r = await pool.query("DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2", [course.id, req.staff.staffId]);
  if (r.rowCount === 0) return res.status(404).json({ error: "You are not on this course." });
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "lecturer", action: "course.leave", entityType: "course", entityId: course.id, before: null, after: { staff_id: req.staff.staffId } }).catch(() => {});
  res.json({ ok: true });
}));

async function hodCourse(req, res) {
  const dep = (await pool.query("SELECT id, head_staff_id FROM departments WHERE id = $1 AND institution_id = $2", [req.params.id, req.staff.institutionId])).rows[0];
  if (!dep) { res.status(404).json({ error: "Department not found." }); return null; }
  if (dep.head_staff_id !== req.staff.staffId) { res.status(403).json({ error: "You're not the head of this department." }); return null; }
  const course = (await pool.query("SELECT id, code, coordinator_id FROM courses WHERE id = $1 AND department_id = $2 AND institution_id = $3", [req.params.courseId, dep.id, req.staff.institutionId])).rows[0];
  if (!course) { res.status(404).json({ error: "Course not found in this department." }); return null; }
  return course;
}

courseTeamRouter.get("/staff/hod/departments/:id/courses/:courseId/team", requireStaff, ah(async (req, res) => {
  const course = await hodCourse(req, res);
  if (!course) return;
  const coord = course.coordinator_id ? (await pool.query("SELECT id, full_name, email FROM staff WHERE id = $1", [course.coordinator_id])).rows[0] : null;
  const members = (await pool.query(
    `SELECT s.id, s.full_name, s.email, ci.role FROM course_invigilators ci JOIN staff s ON s.id = ci.staff_id WHERE ci.course_id = $1 ORDER BY s.full_name`,
    [course.id]
  )).rows;
  res.json({
    code: course.code,
    members: [
      ...(coord ? [{ id: coord.id, fullName: coord.full_name, email: coord.email, role: "coordinator" }] : []),
      ...members.map((m) => ({ id: m.id, fullName: m.full_name, email: m.email, role: m.role })),
    ],
  });
}));

// Remove a lecturer from the course. If it is the coordinator, say who takes the course over (replacementEmail).
courseTeamRouter.delete("/staff/hod/departments/:id/courses/:courseId/team/:staffId", requireStaff, ah(async (req, res) => {
  const course = await hodCourse(req, res);
  if (!course) return;
  const staffId = req.params.staffId;
  if (course.coordinator_id === staffId) {
    const email = String(req.body?.replacementEmail || "").trim().toLowerCase();
    if (!email) return res.status(400).json({ error: "This lecturer is the coordinator. Type the email of the lecturer who takes the course over." });
    const rep = (await pool.query("SELECT id, full_name, email FROM staff WHERE institution_id = $1 AND lower(email) = $2", [req.staff.institutionId, email])).rows[0];
    if (!rep) return res.status(404).json({ error: "No staff account with that email at your institution." });
    if (rep.id === staffId) return res.status(400).json({ error: "Choose a different lecturer to take over." });
    if (await isNonAcademicOfficer(req.staff.institutionId, rep.id)) return res.status(400).json({ error: NON_ACADEMIC_OFFICER_BLOCK_MESSAGE });
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query("UPDATE courses SET coordinator_id = $1 WHERE id = $2", [rep.id, course.id]);
      await client.query("DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = ANY($2::uuid[])", [course.id, [rep.id, staffId]]);
      await client.query("COMMIT");
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
    await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "course.hod_remove_coordinator", entityType: "course", entityId: course.id, before: { coordinator_id: staffId }, after: { coordinator_id: rep.id } }).catch(() => {});
    return res.json({ ok: true, newCoordinator: { id: rep.id, fullName: rep.full_name } });
  }
  const r = await pool.query("DELETE FROM course_invigilators WHERE course_id = $1 AND staff_id = $2", [course.id, staffId]);
  if (r.rowCount === 0) return res.status(404).json({ error: "That lecturer is not on this course." });
  await recordActivity({ institutionId: req.staff.institutionId, actorStaffId: req.staff.staffId, actorRole: "hod", action: "course.hod_remove_member", entityType: "course", entityId: course.id, before: { staff_id: staffId }, after: null }).catch(() => {});
  res.json({ ok: true });
}));