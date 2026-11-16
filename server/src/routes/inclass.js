// Lectures held in class (2026-11-16): start / check-in code / end, record one already held, tick list, Excel template
// and upload, and students checking in. Rules: lib/inclass.js. Mounted early in index.js (each route checks its own
// sign-in: staff or student).
import { Router } from "express";
import multer from "multer";
import * as XLSX from "xlsx";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { parseTableFile } from "../lib/parseTable.js";
import { loadCourseForContentCreation, loadOwnedOrCoordinatedLecture, loadAccessibleLecture } from "../lib/courseAccess.js";
import {
  ensureInclassSchema, codeAt, codeMatches, secondsLeft, newSecret, closeForgottenInclass, editable, rosterOf, normMatric,
  changeMarks, isPresentValue, CLASS_TYPES, EDIT_DAYS,
} from "../lib/inclass.js";
import { locationCheckOn, metresBetween, NEAR_METRES, LATE_MAX_DAYS } from "../lib/delivery.js";

export const inclassRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 5 * 1024 * 1024 } });

async function uniqueLectureCode(courseCode) {
  for (let i = 0; i < 8; i++) {
    const code = `${String(courseCode).replace(/\s+/g, "")}-C-${Math.random().toString(36).slice(2, 6).toUpperCase()}`;
    if (!(await pool.query("SELECT 1 FROM lectures WHERE code = $1", [code])).rowCount) return code;
  }
  throw Object.assign(new Error("Could not make a lecture code. Try again."), { status: 500 });
}
const cleanTitle = (t) => String(t || "").trim().slice(0, 200);
const cleanType = (t) => (CLASS_TYPES.includes(t) ? t : "lecture");
const cleanWeek = (w) => (Number.isInteger(Number(w)) && Number(w) > 0 && Number(w) < 60 ? Number(w) : null);
const cleanVenue = (v) => (String(v || "").trim().slice(0, 120) || null);

const lockedWhy = (l) =>
  l.approval === "pending" ? "This late lecture is waiting for your HOD's approval. You can mark attendance once it is approved."
  : l.approval === "rejected" ? "Your HOD did not approve this late lecture, so its attendance cannot be changed."
  : `This lecture ended more than ${EDIT_DAYS} days ago. Ask your HOD to reopen its attendance.`;

async function presentCount(lectureId) {
  return (await pool.query("SELECT count(*)::int AS n FROM lecture_marks WHERE lecture_id = $1", [lectureId])).rows[0].n;
}

// What the lecturer's page shows about one in-class lecture.
async function inclassView(lecture, staff, canManage) {
  const roster = await rosterOf(lecture.course_id);
  const live = lecture.status === "live";
  const out = {
    id: lecture.id,
    courseId: lecture.course_id,
    title: lecture.title,
    classType: lecture.class_type || "lecture",
    venue: lecture.venue,
    weekNumber: lecture.week_number,
    status: lecture.status,
    startedAt: lecture.started_at,
    endedAt: lecture.ended_at,
    minutes: lecture.started_at ? Math.round(((lecture.ended_at ? new Date(lecture.ended_at) : new Date()) - new Date(lecture.started_at)) / 60000) : 0,
    recordedAfter: !!lecture.recorded_after,
    autoEnded: !!lecture.auto_ended,
    approval: lecture.approval || null, // "pending" (late entry waiting for the HOD), "rejected", "approved" or null
    locationCheck: lecture.geo_lat != null,
    unlockedUntil: lecture.marks_unlocked_until && new Date(lecture.marks_unlocked_until) > new Date() ? lecture.marks_unlocked_until : null,
    present: await presentCount(lecture.id),
    students: roster.length,
    canManage,
    editable: canManage && editable(lecture),
    editDays: EDIT_DAYS,
    mine: String(lecture.created_by) === String(staff.staffId),
  };
  if (live && canManage) {
    out.code = codeAt(lecture.checkin_secret);
    out.secondsLeft = secondsLeft();
  }
  return out;
}

// ---------- lecturer ----------
// Does this course's department check that students are in the room? (Shown on the Start form.)
inclassRouter.get("/staff/courses/:courseId/inclass/settings", requireStaff, ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found, or you do not teach it." });
  res.json({ locationCheck: await locationCheckOn(course.department_id), metres: NEAR_METRES });
}));

// Start an in-class lecture now: the check-in code appears.
inclassRouter.post("/staff/courses/:courseId/inclass/start", requireStaff, ah(async (req, res) => {
  await closeForgottenInclass();
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found, or you do not teach it." });
  const title = cleanTitle(req.body?.title);
  if (!title) return res.status(400).json({ error: "Type the topic of the lecture." });
  const running = (await pool.query(
    `SELECT l.id, l.title, s.full_name FROM lectures l LEFT JOIN staff s ON s.id = l.created_by
      WHERE l.course_id = $1 AND l.kind = 'inclass' AND l.status = 'live' LIMIT 1`, [course.id])).rows[0];
  if (running) return res.status(409).json({ error: `${running.full_name || "Another lecturer"} is already running an in-class lecture on this course ("${running.title}"). End it first.`, lectureId: running.id });
  // Location check (department setting, on unless the HOD turns it off; the lecturer can skip it for one lecture,
  // e.g. a basement lab where phones get no location): the lecturer's phone gives where the class is.
  let geo = [null, null];
  if (req.body?.checkLocation !== false && (await locationCheckOn(course.department_id))) {
    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return res.status(400).json({ error: "Your department checks that students are in the room. Allow location on this device, then start again.", needLocation: true });
    }
    geo = [lat, lng];
  }
  const r = await pool.query(
    `INSERT INTO lectures (institution_id, course_id, code, title, week_number, kind, status, started_at, created_by,
                           auto_generate_status, class_type, venue, checkin_secret, geo_lat, geo_lng)
     VALUES ($1,$2,$3,$4,$5,'inclass','live',now(),$6,'skipped',$7,$8,$9,$10,$11) RETURNING *`,
    [req.staff.institutionId, course.id, await uniqueLectureCode(course.code), title, cleanWeek(req.body?.weekNumber), req.staff.staffId,
     cleanType(req.body?.classType), cleanVenue(req.body?.venue), newSecret(), geo[0], geo[1]]
  );
  res.status(201).json({ inclass: await inclassView(r.rows[0], req.staff, true) });
}));

// Record an in-class lecture already held (up to 7 days back): then tick names or upload the Excel template.
inclassRouter.post("/staff/courses/:courseId/inclass/past", requireStaff, ah(async (req, res) => {
  await ensureInclassSchema();
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found, or you do not teach it." });
  const title = cleanTitle(req.body?.title);
  if (!title) return res.status(400).json({ error: "Type the topic of the lecture." });
  const start = new Date(req.body?.startAt);
  const end = new Date(req.body?.endAt);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return res.status(400).json({ error: "Give the date, start time and end time." });
  const mins = (end - start) / 60000;
  if (mins < 10) return res.status(400).json({ error: "The end time must be at least 10 minutes after the start time." });
  if (mins > 6 * 60) return res.status(400).json({ error: "A lecture can be at most 6 hours. Record a longer day as separate lectures." });
  if (end.getTime() > Date.now() + 5 * 60000) return res.status(400).json({ error: "That time has not happened yet. Use Start in-class lecture during the lecture." });
  // Older than 7 days: sent to the HOD with a reason; it counts only once approved (part 2).
  const late = Date.now() - end.getTime() > EDIT_DAYS * 86400000;
  const reason = String(req.body?.reason || "").trim().slice(0, 1000);
  if (late && Date.now() - end.getTime() > LATE_MAX_DAYS * 86400000) {
    return res.status(400).json({ error: `That is more than ${LATE_MAX_DAYS} days ago. Speak to your HOD.` });
  }
  if (late && reason.length < 5) {
    return res.status(403).json({ error: `That lecture is more than ${EDIT_DAYS} days ago. Lectures older than ${EDIT_DAYS} days need your HOD's approval: say why it is late and send it.`, needsHod: true });
  }
  const r = await pool.query(
    `INSERT INTO lectures (institution_id, course_id, code, title, week_number, kind, status, started_at, ended_at, created_by,
                           auto_generate_status, class_type, venue, checkin_secret, recorded_after, approval)
     VALUES ($1,$2,$3,$4,$5,'inclass','ended',$6,$7,$8,'skipped',$9,$10,$11,true,$12) RETURNING *`,
    [req.staff.institutionId, course.id, await uniqueLectureCode(course.code), title, cleanWeek(req.body?.weekNumber), start.toISOString(), end.toISOString(),
     req.staff.staffId, cleanType(req.body?.classType), cleanVenue(req.body?.venue), newSecret(), late ? "pending" : null]
  );
  if (late) await pool.query("INSERT INTO inclass_late_requests (lecture_id, reason, requested_by) VALUES ($1,$2,$3)", [r.rows[0].id, reason, req.staff.staffId]);
  res.status(201).json({ inclass: await inclassView(r.rows[0], req.staff, true), pending: late });
}));

async function lectureFor(req, res, { manage = false } = {}) {
  await closeForgottenInclass();
  const own = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  const lecture = own || (manage ? null : await loadAccessibleLecture(req.params.id, req.staff));
  if (!lecture || lecture.kind !== "inclass") {
    res.status(manage && (await loadAccessibleLecture(req.params.id, req.staff)) ? 403 : 404).json({ error: manage ? "Only the lecturer who held it, or the course coordinator, can change this." : "Lecture not found." });
    return null;
  }
  return { lecture, canManage: !!own };
}

inclassRouter.get("/staff/lectures/:id/inclass", requireStaff, ah(async (req, res) => {
  const x = await lectureFor(req, res);
  if (!x) return;
  res.json({ inclass: await inclassView(x.lecture, req.staff, x.canManage) });
}));

inclassRouter.post("/staff/lectures/:id/inclass/end", requireStaff, ah(async (req, res) => {
  const x = await lectureFor(req, res, { manage: true });
  if (!x) return;
  if (x.lecture.status === "live") {
    await pool.query("UPDATE lectures SET status = 'ended', ended_at = now() WHERE id = $1", [x.lecture.id]);
  }
  const l = (await pool.query("SELECT * FROM lectures WHERE id = $1", [x.lecture.id])).rows[0];
  res.json({ inclass: await inclassView(l, req.staff, true) });
}));

// The course's students, ticked when present.
inclassRouter.get("/staff/lectures/:id/marks", requireStaff, ah(async (req, res) => {
  const x = await lectureFor(req, res);
  if (!x) return;
  const roster = await rosterOf(x.lecture.course_id);
  const marks = new Map((await pool.query("SELECT matric_number, source FROM lecture_marks WHERE lecture_id = $1", [x.lecture.id])).rows.map((m) => [m.matric_number, m.source]));
  const known = new Set(roster.map((s) => s.matric_number));
  res.json({
    students: roster.map((s) => ({ matricNumber: s.matric_number, fullName: s.full_name, present: marks.has(s.matric_number), source: marks.get(s.matric_number) || null })),
    others: [...marks.keys()].filter((m) => !known.has(m)), // checked in, then removed from the course list
    editable: x.canManage && editable(x.lecture),
  });
}));

// Tick list: the full list of who was present.
inclassRouter.put("/staff/lectures/:id/marks", requireStaff, ah(async (req, res) => {
  const x = await lectureFor(req, res, { manage: true });
  if (!x) return;
  if (!editable(x.lecture)) return res.status(403).json({ error: lockedWhy(x.lecture) });
  const roster = new Set((await rosterOf(x.lecture.course_id)).map((s) => s.matric_number));
  const want = new Set((Array.isArray(req.body?.present) ? req.body.present : []).map(String).filter((m) => roster.has(m)));
  const have = new Set((await pool.query("SELECT matric_number FROM lecture_marks WHERE lecture_id = $1", [x.lecture.id])).rows.map((m) => m.matric_number));
  const r = await changeMarks(x.lecture.id, { add: [...want].filter((m) => !have.has(m)), remove: [...have].filter((m) => roster.has(m) && !want.has(m)) }, "tick", req.staff.staffId);
  res.json({ ...r, present: await presentCount(x.lecture.id) });
}));

// Excel template: the course's students with a Present column (Y / N), already filled in with who is marked so far.
inclassRouter.get("/staff/lectures/:id/marks.xlsx", requireStaff, ah(async (req, res) => {
  const x = await lectureFor(req, res);
  if (!x) return;
  const roster = await rosterOf(x.lecture.course_id);
  const marks = new Set((await pool.query("SELECT matric_number FROM lecture_marks WHERE lecture_id = $1", [x.lecture.id])).rows.map((m) => m.matric_number));
  const course = (await pool.query("SELECT code FROM courses WHERE id = $1", [x.lecture.course_id])).rows[0];
  const when = x.lecture.started_at ? new Date(x.lecture.started_at).toISOString().slice(0, 10) : "";
  const rows = [
    ["Matric number", "Name", "Present (Y/N)"],
    ...roster.map((s) => [s.matric_number, s.full_name, marks.has(s.matric_number) ? "Y" : ""]),
  ];
  const wb = XLSX.utils.book_new();
  const ws = XLSX.utils.aoa_to_sheet(rows);
  ws["!cols"] = [{ wch: 18 }, { wch: 36 }, { wch: 14 }];
  XLSX.utils.book_append_sheet(wb, ws, "Attendance");
  const help = XLSX.utils.aoa_to_sheet([
    [`${course?.code || ""}: ${x.lecture.title}${when ? ` (${when})` : ""}`],
    ["Type Y in the Present column for each student who was there, and leave it empty (or N) for those who were not."],
    ["Do not change the matric numbers. Save the file and upload it on the lecture's page in Varsitor."],
  ]);
  XLSX.utils.book_append_sheet(wb, help, "How to fill it");
  const buf = XLSX.write(wb, { type: "buffer", bookType: "xlsx" });
  const name = `${String(course?.code || "course").replace(/[^A-Za-z0-9]+/g, "")}-attendance-${when || "lecture"}.xlsx`;
  res.set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
  res.set("Content-Disposition", `attachment; filename="${name}"`);
  res.send(buf);
}));

// Upload the filled template. Each row: Y = present, N or empty = absent. Rows that cannot be matched are reported.
inclassRouter.post("/staff/lectures/:id/marks/upload", requireStaff, upload.single("file"), ah(async (req, res) => {
  const x = await lectureFor(req, res, { manage: true });
  if (!x) return;
  if (!editable(x.lecture)) return res.status(403).json({ error: lockedWhy(x.lecture) });
  if (!req.file) return res.status(400).json({ error: "Choose the filled Excel file first." });
  let rows;
  try {
    rows = parseTableFile(req.file.buffer, req.file.originalname);
  } catch (e) {
    return res.status(400).json({ error: e.message || "That file could not be read. Use the Excel template." });
  }
  if (!rows.length) return res.status(400).json({ error: "The file has no rows." });
  const headers = Object.keys(rows[0]);
  const mCol = headers.find((h) => /matric|reg(istration)?\s*(no|number)/i.test(h));
  const pCol = headers.find((h) => /present|attend/i.test(h));
  if (!mCol || !pCol) return res.status(400).json({ error: 'The file needs a "Matric number" column and a "Present (Y/N)" column. Download the template and fill that in.' });
  const roster = new Map((await rosterOf(x.lecture.course_id)).map((s) => [normMatric(s.matric_number), s.matric_number]));
  const add = [];
  const remove = [];
  const problems = [];
  rows.forEach((row, i) => {
    const typed = String(row[mCol] ?? "").trim();
    if (!typed) return;
    const m = roster.get(normMatric(typed));
    if (!m) {
      problems.push({ row: i + 2, matric: typed, why: "not on this course's list" });
      return;
    }
    (isPresentValue(row[pCol]) ? add : remove).push(m);
  });
  const r = await changeMarks(x.lecture.id, { add, remove }, "excel", req.staff.staffId);
  res.json({ ...r, present: await presentCount(x.lecture.id), problems: problems.slice(0, 200), problemCount: problems.length });
}));

// ---------- students ----------
// In-class lectures taking check-ins now, for the courses this student is on.
async function openForStudent(student) {
  await closeForgottenInclass();
  const r = await pool.query(
    `SELECT DISTINCT l.id, l.title, l.class_type, l.started_at, l.checkin_secret, l.geo_lat, l.geo_lng, c.id AS course_id, c.code, c.title AS course_title
       FROM lectures l
       JOIN courses c ON c.id = l.course_id
       JOIN course_roster r ON r.course_id = c.id AND r.archived_at IS NULL AND r.matric_number = $2
      WHERE l.kind = 'inclass' AND l.status = 'live' AND c.institution_id = $1`,
    [student.institutionId, student.matricNumber]
  );
  return r.rows;
}

inclassRouter.get("/student/checkin/open", requireStudent, ah(async (req, res) => {
  const open = await openForStudent(req.student);
  const mine = new Set((await pool.query("SELECT lecture_id FROM lecture_marks WHERE matric_number = $1 AND lecture_id = ANY($2::uuid[])", [req.student.matricNumber, open.map((l) => l.id)])).rows.map((x) => x.lecture_id));
  res.json({ lectures: open.map((l) => ({ id: l.id, title: l.title, classType: l.class_type, startedAt: l.started_at, course: { id: l.course_id, code: l.code, title: l.course_title }, checkedIn: mine.has(l.id), needsLocation: l.geo_lat != null })) });
}));

inclassRouter.post(
  "/student/checkin",
  requireStudent,
  rateLimit({ name: "inclass-checkin", max: 20, minutes: 5, who: (r) => r.student?.studentId || "" }),
  ah(async (req, res) => {
    const typed = String(req.body?.code || "").replace(/\D/g, "");
    if (typed.length !== 6) return res.status(400).json({ error: "The code has 6 numbers. Type all six." });
    const open = await openForStudent(req.student);
    if (!open.length) return res.status(404).json({ error: "None of your courses has a lecture taking check-ins right now." });
    const hit = open.find((l) => codeMatches(l.checkin_secret, typed));
    if (!hit) return res.status(400).json({ error: "That code has changed or is not right. Ask for the code on the board now." });
    // Location check: within 150 m of where the lecturer started it (plus the phone's own accuracy, up to 100 m).
    if (hit.geo_lat != null) {
      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return res.status(400).json({ error: "This lecture checks that you are in the room. Allow location on your phone and try again, or ask your lecturer to tick you.", needLocation: true });
      }
      const acc = Math.min(100, Math.max(0, Number(req.body?.accuracy) || 0));
      const m = Math.round(metresBetween({ lat, lng }, { lat: hit.geo_lat, lng: hit.geo_lng }));
      if (m > NEAR_METRES + acc) {
        return res.status(403).json({ error: `Your phone says you are about ${m} m from the lecture. If you are in the room, ask your lecturer to tick you.`, tooFar: true });
      }
    }
    const r = await pool.query(
      "INSERT INTO lecture_marks (lecture_id, matric_number, source) VALUES ($1,$2,'code') ON CONFLICT DO NOTHING",
      [hit.id, req.student.matricNumber]
    );
    if (r.rowCount) await pool.query("INSERT INTO lecture_mark_log (lecture_id, matric_number, action, source) VALUES ($1,$2,'added','code')", [hit.id, req.student.matricNumber]);
    res.json({ ok: true, already: !r.rowCount, lecture: { title: hit.title, course: { code: hit.code, title: hit.course_title } }, at: new Date().toISOString() });
  })
);
