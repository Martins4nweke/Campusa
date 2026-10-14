// Student <-> staff private messages, reports, and course announcements
// (added after r10; see lib/studentMessages.js for who may message whom).
//
// Auth is PATH-SCOPED on purpose — the same lesson recorded in
// routes/studentPortal.js: an unscoped router.use(requireX) would run for
// every /api request that reaches this router and 401 unrelated ones.

import { platformNoticesFor, mergeNewestFirst } from "../lib/platformNotices.js";
import { Router } from "express";
import { pool } from "../db/pool.js";
import { notifyStaffOfStudentMessage, notifyStudentOfStaffMessage } from "../lib/push.js";
import { requireStaff, requireStudent, requireInstitutionCoordinator } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { markThreadRead, getLastReadMap } from "../lib/chatReads.js";
import {
  UUID_RE,
  ANNOUNCE_READ_KEY,
  threadKey,
  listStudentContacts,
  staffCanMessageStudent,
  listMessageableStudents,
  allowSend,
  cleanBody,
} from "../lib/studentMessages.js";
import { STUDENT_FEED_SQL, senderOptions, insertAnnouncement, cleanAnnouncement } from "../lib/announcements.js";

export const studentMessagesRouter = Router();

// A student token also passes requireStaff (it only checks the signature
// and billing), so these routes insist on a real staff id themselves.
function needStaffId(req, res, next) {
  if (!req.staff || !req.staff.staffId) return res.status(401).json({ error: "Sign in required." });
  next();
}
studentMessagesRouter.use("/student/messages", requireStudent);
studentMessagesRouter.use("/staff/student-messages", requireStaff, needStaffId);

const bg = (promise) => promise.catch((err) => console.error("student messages background task failed:", err.message));
const badId = (res) => res.status(400).json({ error: "That link isn't valid." });

// ======================= STUDENT SIDE ================================

studentMessagesRouter.get("/student/messages/contacts", ah(async (req, res) => {
  const { institutionId, studentId } = req.student;
  const contacts = await listStudentContacts(req.student);
  const [latestQ, pastQ] = await Promise.all([
    pool.query(
      `SELECT DISTINCT ON (staff_id) staff_id, body, created_at, sender_kind
       FROM student_staff_messages WHERE institution_id = $1 AND student_id = $2
       ORDER BY staff_id, created_at DESC`,
      [institutionId, studentId]
    ),
    pool.query(
      `SELECT DISTINCT s.id, s.full_name, s.email
       FROM student_staff_messages m JOIN staff s ON s.id = m.staff_id
       WHERE m.institution_id = $1 AND m.student_id = $2`,
      [institutionId, studentId]
    ),
  ]);
  const current = new Set(contacts.map((c) => c.id));
  const all = [
    ...contacts.map((c) => ({ ...c, readOnly: false })),
    ...pastQ.rows
      .filter((r) => !current.has(r.id))
      .map((r) => ({ id: r.id, fullName: r.full_name, email: r.email, kind: "past", relationship: "Past conversation", courses: [], readOnly: true })),
  ];
  const lastRead = await getLastReadMap({ kind: "student", id: studentId }, all.map((c) => threadKey(studentId, c.id)));
  const latestBy = {};
  for (const r of latestQ.rows) latestBy[r.staff_id] = r;
  res.json({
    contacts: all.map((c) => {
      const m = latestBy[c.id];
      const lr = lastRead[threadKey(studentId, c.id)];
      return {
        ...c,
        lastMessage: m ? m.body : null,
        lastAt: m ? m.created_at : null,
        unread: !!(m && m.sender_kind === "staff" && (!lr || new Date(m.created_at) > new Date(lr))),
      };
    }),
  });
}));

// Cheap badge for the student portal header (polled every ~45 s).
studentMessagesRouter.get("/student/messages/unread-count", ah(async (req, res) => {
  const { institutionId, studentId, matricNumber } = req.student;
  const reader = { kind: "student", id: studentId };
  let annReadAt = null;
  const [latestQ, annRead] = await Promise.all([
    pool.query(
      `SELECT DISTINCT ON (staff_id) staff_id, created_at
       FROM student_staff_messages
       WHERE institution_id = $1 AND student_id = $2 AND sender_kind = 'staff'
       ORDER BY staff_id, created_at DESC`,
      [institutionId, studentId]
    ),
    getLastReadMap(reader, [ANNOUNCE_READ_KEY]),
  ]);
  annReadAt = annRead[ANNOUNCE_READ_KEY] || null;
  const [lastRead, annQ] = await Promise.all([
    getLastReadMap(reader, latestQ.rows.map((r) => threadKey(studentId, r.staff_id))),
    // Course, department, faculty and university announcements
    // (lib/announcements.js).
    pool.query(
      `SELECT count(*)::int AS n FROM (${STUDENT_FEED_SQL}) feed
       WHERE feed.created_at > COALESCE($4::timestamptz, 'epoch'::timestamptz)`,
      [institutionId, matricNumber, studentId, annRead[ANNOUNCE_READ_KEY] || null]
    ),
  ]);
  const messages = latestQ.rows.filter((r) => {
    const lr = lastRead[threadKey(studentId, r.staff_id)];
    return !lr || new Date(r.created_at) > new Date(lr);
  }).length;
  // Platform-wide notices for everyone count too.
  const platform = await platformNoticesFor({ isAdmin: false, studentId }).catch(() => []);
  const readAfter = annReadAt ? new Date(annReadAt) : null;
  const platformNew = platform.filter((p) => !readAfter || new Date(p.created_at) > readAfter).length;
  res.json({ messages, announcements: annQ.rows[0].n + platformNew });
}));

studentMessagesRouter.get("/student/messages/announcements", ah(async (req, res) => {
  const { institutionId, studentId, matricNumber } = req.student;
  const reader = { kind: "student", id: studentId };
  const [listQ, readMap] = await Promise.all([
    pool.query(`${STUDENT_FEED_SQL} ORDER BY a.created_at DESC LIMIT 60`, [institutionId, matricNumber, studentId]),
    getLastReadMap(reader, [ANNOUNCE_READ_KEY]),
  ]);
  bg(markThreadRead(reader, ANNOUNCE_READ_KEY));
  const platform = await platformNoticesFor({ isAdmin: false, studentId }).catch(() => []);
  res.json({ announcements: mergeNewestFirst(listQ.rows, platform), lastReadAt: readMap[ANNOUNCE_READ_KEY] || null });
}));

studentMessagesRouter.get("/student/messages/thread/:staffId", ah(async (req, res) => {
  const { institutionId, studentId } = req.student;
  const { staffId } = req.params;
  if (!UUID_RE.test(staffId)) return badId(res);
  const [contacts, rowsQ, staffQ] = await Promise.all([
    listStudentContacts(req.student),
    pool.query(
      `SELECT id, sender_kind, body, created_at FROM student_staff_messages
       WHERE institution_id = $1 AND student_id = $2 AND staff_id = $3
       ORDER BY created_at DESC LIMIT 200`,
      [institutionId, studentId, staffId]
    ),
    pool.query("SELECT id, full_name FROM staff WHERE id = $1 AND institution_id = $2", [staffId, institutionId]),
  ]);
  const linked = contacts.some((c) => c.id === staffId);
  if (!staffQ.rowCount || (!linked && rowsQ.rowCount === 0)) {
    return res.status(404).json({ error: "You can't message this person." });
  }
  bg(markThreadRead({ kind: "student", id: studentId }, threadKey(studentId, staffId)));
  res.json({ messages: rowsQ.rows.reverse(), readOnly: !linked, contact: { id: staffId, fullName: staffQ.rows[0].full_name } });
}));

studentMessagesRouter.post("/student/messages/thread/:staffId", ah(async (req, res) => {
  const { institutionId, studentId } = req.student;
  const { staffId } = req.params;
  if (!UUID_RE.test(staffId)) return badId(res);
  const cleaned = cleanBody(req.body?.body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  const contacts = await listStudentContacts(req.student);
  if (!contacts.some((c) => c.id === staffId)) {
    return res.status(403).json({ error: "You can only message lecturers of your current courses, your HOD and the institution admin." });
  }
  if (!allowSend(`s:${studentId}`, 20, 10 * 60 * 1000)) {
    return res.status(429).json({ error: "You're sending messages very quickly — please wait a few minutes." });
  }
  const ins = await pool.query(
    `INSERT INTO student_staff_messages (institution_id, student_id, staff_id, sender_kind, body)
     VALUES ($1, $2, $3, 'student', $4) RETURNING id, sender_kind, body, created_at`,
    [institutionId, studentId, staffId, cleaned.body]
  );
  res.status(201).json({ message: ins.rows[0] });
  notifyStaffOfStudentMessage(staffId, studentId, cleaned.body);
}));

studentMessagesRouter.post("/student/messages/thread/:staffId/report", ah(async (req, res) => {
  const { institutionId, studentId } = req.student;
  const { staffId } = req.params;
  if (!UUID_RE.test(staffId)) return badId(res);
  const reason = String(req.body?.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 500) return res.status(400).json({ error: "Please say briefly what the problem is (3–500 characters)." });
  const has = await pool.query(
    "SELECT 1 FROM student_staff_messages WHERE institution_id = $1 AND student_id = $2 AND staff_id = $3 LIMIT 1",
    [institutionId, studentId, staffId]
  );
  if (!has.rowCount) return res.status(404).json({ error: "There is no conversation with this person to report." });
  await pool.query(
    `INSERT INTO student_staff_reports (institution_id, student_id, staff_id, reported_by, reason)
     VALUES ($1, $2, $3, 'student', $4)`,
    [institutionId, studentId, staffId, reason]
  );
  res.status(201).json({ ok: true });
}));

// ======================= STAFF SIDE ==================================

studentMessagesRouter.get("/staff/student-messages/inbox", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const q = await pool.query(
    `SELECT DISTINCT ON (m.student_id) m.student_id, m.body, m.created_at, m.sender_kind, st.full_name, st.matric_number
     FROM student_staff_messages m JOIN students st ON st.id = m.student_id
     WHERE m.institution_id = $1 AND m.staff_id = $2
     ORDER BY m.student_id, m.created_at DESC`,
    [institutionId, staffId]
  );
  const rows = q.rows.sort((a, b) => new Date(b.created_at) - new Date(a.created_at)).slice(0, 300);
  const lastRead = await getLastReadMap({ kind: "staff", id: staffId }, rows.map((r) => threadKey(r.student_id, staffId)));
  res.json({
    threads: rows.map((r) => {
      const lr = lastRead[threadKey(r.student_id, staffId)];
      return {
        studentId: r.student_id,
        fullName: r.full_name,
        matric: r.matric_number,
        lastMessage: r.body,
        lastAt: r.created_at,
        unread: r.sender_kind === "student" && (!lr || new Date(r.created_at) > new Date(lr)),
      };
    }),
  });
}));

studentMessagesRouter.get("/staff/student-messages/students", ah(async (req, res) => {
  const students = await listMessageableStudents(req.staff.institutionId, req.staff.staffId, req.query.q);
  res.json({ students });
}));

studentMessagesRouter.get("/staff/student-messages/my-courses", ah(async (req, res) => {
  const q = await pool.query(
    `SELECT c.id, c.code, c.title FROM courses c
     WHERE c.institution_id = $1 AND c.archived_at IS NULL
       AND (c.coordinator_id = $2 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2))
     ORDER BY c.code`,
    [req.staff.institutionId, req.staff.staffId]
  );
  res.json({ courses: q.rows });
}));

studentMessagesRouter.get("/staff/student-messages/thread/:studentId", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const { studentId } = req.params;
  if (!UUID_RE.test(studentId)) return badId(res);
  const [rowsQ, stQ, linked] = await Promise.all([
    pool.query(
      `SELECT id, sender_kind, body, created_at FROM student_staff_messages
       WHERE institution_id = $1 AND student_id = $2 AND staff_id = $3
       ORDER BY created_at DESC LIMIT 200`,
      [institutionId, studentId, staffId]
    ),
    pool.query("SELECT id, full_name, matric_number FROM students WHERE id = $1 AND institution_id = $2", [studentId, institutionId]),
    staffCanMessageStudent(institutionId, staffId, studentId),
  ]);
  if (!stQ.rowCount || (!linked && rowsQ.rowCount === 0)) {
    return res.status(404).json({ error: "You can't message this student." });
  }
  bg(markThreadRead({ kind: "staff", id: staffId }, threadKey(studentId, staffId)));
  res.json({
    messages: rowsQ.rows.reverse(),
    readOnly: !linked,
    student: { id: studentId, fullName: stQ.rows[0].full_name, matric: stQ.rows[0].matric_number },
  });
}));

studentMessagesRouter.post("/staff/student-messages/thread/:studentId", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const { studentId } = req.params;
  if (!UUID_RE.test(studentId)) return badId(res);
  const cleaned = cleanBody(req.body?.body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  if (!(await staffCanMessageStudent(institutionId, staffId, studentId))) {
    return res.status(403).json({ error: "You can only message students on your courses' rosters (or your department, if you are its HOD, or any student if you are the institution admin)." });
  }
  if (!allowSend(`t:${staffId}`, 60, 10 * 60 * 1000)) {
    return res.status(429).json({ error: "You're sending messages very quickly — please wait a few minutes." });
  }
  const ins = await pool.query(
    `INSERT INTO student_staff_messages (institution_id, student_id, staff_id, sender_kind, body)
     VALUES ($1, $2, $3, 'staff', $4) RETURNING id, sender_kind, body, created_at`,
    [institutionId, studentId, staffId, cleaned.body]
  );
  res.status(201).json({ message: ins.rows[0] });
  notifyStudentOfStaffMessage(studentId, staffId, cleaned.body);
}));

studentMessagesRouter.post("/staff/student-messages/thread/:studentId/report", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const { studentId } = req.params;
  if (!UUID_RE.test(studentId)) return badId(res);
  const reason = String(req.body?.reason ?? "").trim();
  if (reason.length < 3 || reason.length > 500) return res.status(400).json({ error: "Please say briefly what the problem is (3–500 characters)." });
  const has = await pool.query(
    "SELECT 1 FROM student_staff_messages WHERE institution_id = $1 AND student_id = $2 AND staff_id = $3 LIMIT 1",
    [institutionId, studentId, staffId]
  );
  if (!has.rowCount) return res.status(404).json({ error: "There is no conversation with this student to report." });
  await pool.query(
    `INSERT INTO student_staff_reports (institution_id, student_id, staff_id, reported_by, reason)
     VALUES ($1, $2, $3, 'staff', $4)`,
    [institutionId, studentId, staffId, reason]
  );
  res.status(201).json({ ok: true });
}));

// ---- Announcements (one-way, lecturer -> every student on the roster) ----

const TEACHES_SQL = `
  SELECT 1 FROM courses c
  WHERE c.id = $3 AND c.institution_id = $1 AND c.archived_at IS NULL
    AND (c.coordinator_id = $2 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2))`;

studentMessagesRouter.post("/staff/student-messages/announcements", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const courseId = String(req.body?.courseId ?? "");
  const title = String(req.body?.title ?? "").trim();
  const body = String(req.body?.body ?? "").trim();
  if (!UUID_RE.test(courseId)) return res.status(400).json({ error: "Choose a course." });
  if (title.length < 2 || title.length > 120) return res.status(400).json({ error: "Give the announcement a short title (2–120 characters)." });
  if (body.length < 2 || body.length > 4000) return res.status(400).json({ error: "The announcement text must be 2–4000 characters." });
  // Only the coordinator or a co-lecturer (not someone added only as an
  // invigilator), signed with their role - same rules as the
  // Announcements page (lib/announcements.js).
  const option = (await senderOptions(institutionId, staffId)).find((o) => o.key === `course:${courseId}`);
  if (!option) return res.status(403).json({ error: "Only the course coordinator or a co-lecturer can post announcements for this course." });
  const cleaned = cleanAnnouncement(title, body);
  if (cleaned.error) return res.status(400).json({ error: cleaned.error });
  if (!allowSend(`a:${staffId}`, 20, 60 * 60 * 1000)) return res.status(429).json({ error: "Too many announcements in a short time — please wait." });
  const announcement = await insertAnnouncement(institutionId, staffId, option, "students", cleaned.title, cleaned.body);
  res.status(201).json({ announcement });
}));

studentMessagesRouter.get("/staff/student-messages/announcements", ah(async (req, res) => {
  const { institutionId, staffId } = req.staff;
  const courseId = String(req.query.courseId ?? "");
  if (!UUID_RE.test(courseId)) return badId(res);
  const ok = await pool.query(TEACHES_SQL, [institutionId, staffId, courseId]);
  if (!ok.rowCount) return res.status(403).json({ error: "You can only see announcements for courses you teach." });
  const q = await pool.query(
    `SELECT a.id, a.title, a.body, a.created_at, s.full_name AS posted_by,
            COALESCE(a.signature, 'From Lecturer') AS signature
     FROM course_announcements a LEFT JOIN staff s ON s.id = a.staff_id
     WHERE a.institution_id = $1 AND a.scope = 'course' AND a.course_id = $2 ORDER BY a.created_at DESC LIMIT 30`,
    [institutionId, courseId]
  );
  res.json({ announcements: q.rows });
}));

// ---- Reported conversations (Institution admin / coordinator only) ----

studentMessagesRouter.get("/staff/student-messages/reports", requireInstitutionCoordinator, ah(async (req, res) => {
  const q = await pool.query(
    `SELECT r.id, r.reported_by, r.reason, r.created_at, r.student_id, r.staff_id,
            st.full_name AS student_name, st.matric_number, s.full_name AS staff_name
     FROM student_staff_reports r
     JOIN students st ON st.id = r.student_id
     JOIN staff s ON s.id = r.staff_id
     WHERE r.institution_id = $1 AND r.resolved_at IS NULL
     ORDER BY r.created_at DESC LIMIT 100`,
    [req.staff.institutionId]
  );
  res.json({ reports: q.rows });
}));

studentMessagesRouter.get("/staff/student-messages/reports/:id/thread", requireInstitutionCoordinator, ah(async (req, res) => {
  const { id } = req.params;
  if (!UUID_RE.test(id)) return badId(res);
  const rep = await pool.query(
    `SELECT r.student_id, r.staff_id, st.full_name AS student_name, s.full_name AS staff_name
     FROM student_staff_reports r JOIN students st ON st.id = r.student_id JOIN staff s ON s.id = r.staff_id
     WHERE r.id = $1 AND r.institution_id = $2`,
    [id, req.staff.institutionId]
  );
  if (!rep.rowCount) return res.status(404).json({ error: "Report not found." });
  const r = rep.rows[0];
  const msgs = await pool.query(
    `SELECT id, sender_kind, body, created_at FROM student_staff_messages
     WHERE institution_id = $1 AND student_id = $2 AND staff_id = $3
     ORDER BY created_at DESC LIMIT 500`,
    [req.staff.institutionId, r.student_id, r.staff_id]
  );
  res.json({ messages: msgs.rows.reverse(), readOnly: true, studentName: r.student_name, staffName: r.staff_name });
}));

studentMessagesRouter.post("/staff/student-messages/reports/:id/resolve", requireInstitutionCoordinator, ah(async (req, res) => {
  const { id } = req.params;
  if (!UUID_RE.test(id)) return badId(res);
  const u = await pool.query(
    "UPDATE student_staff_reports SET resolved_at = now(), resolved_by = $3 WHERE id = $1 AND institution_id = $2 AND resolved_at IS NULL",
    [id, req.staff.institutionId, req.staff.staffId]
  );
  if (!u.rowCount) return res.status(404).json({ error: "Report not found or already resolved." });
  res.json({ ok: true });
}));
