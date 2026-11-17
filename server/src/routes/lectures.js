// Classroom: lectures (live or pre-recorded) under a course, their
// notes, and the pipeline that turns those notes into a draft CA quiz
// once a lecture is done (see DECISIONS.md "Classroom" and
// "Co-teaching"). A coordinator or co_lecturer can create a lecture and
// fully manage it; edit/delete/notes/video/start/end/generate-ca are
// all gated to "coordinator, or the lecturer who created this specific
// lecture" (loadOwnedOrCoordinatedLecture) rather than coordinator-only
// — that's the whole point of co-teaching. A plain invigilator can see
// the list and join a live session to help moderate chat, same as
// before.
//
// NOTE: this file previously defined its own loadOwnedLecture/
// loadAccessibleLecture locally — loadOwnedLecture was actually
// coordinator-only despite the name (a naming trap this refactor
// removes). Both are now the shared, correctly-named helpers from
// courseAccess.js: loadOwnedOrCoordinatedLecture (coordinator OR the
// lecture's own creator) and loadAccessibleLecture (anyone with any
// access to the course, for read-only routes).

import { Router } from "express";
import multer from "multer";
import JSZip from "jszip";
import { pool } from "../db/pool.js";
import { notifyLectureLive } from "../lib/push.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadCourseForContentCreation, loadAccessibleCourse, loadOwnedOrCoordinatedLecture, loadOwnLecture, loadAccessibleLecture } from "../lib/courseAccess.js";
import { lectureMedia } from "../lib/storage.js";
import { runLectureAutoGenerate, maybeLectureAutoGenerate, ensureLectureQuizSchema, parseQuizChoice } from "../lib/lectureAutoGenerate.js";
import { courseAttendance } from "../lib/attendance.js";
import { listReminders, listTargets, createReminder, deleteReminder, ensureReminderSchema, getPrefs, setPrefs, MAX_REMINDERS, OFFSETS } from "../lib/reminders.js";
import { extractNotesText, UnsupportedNotesFileTypeError } from "../lib/extractNotesText.js";
import { ensureNoteFilesSchema, listNoteFiles, sendNoteFile, MIME_BY_EXT } from "../lib/noteFiles.js";
import { endLectureRoom } from "../ws/signaling.js";
import { markThreadRead, lectureChatThreadKey } from "../lib/chatReads.js";
import { markStaffSeen } from "../lib/lectureWatchdog.js";

export const lecturesRouter = Router();
lecturesRouter.use(requireStaff);

// Every response that carries a lecture also carries the lecturer's name.
// Edits (notes, video, start, end) return the plain lecture row, which has
// no name, so the page header fell back to "Unknown lecturer" after a save.
lecturesRouter.use("/staff", (req, res, next) => {
  const send = res.json.bind(res);
  res.json = (body) => {
    const l = body && body.lecture;
    if (l && l.created_by && !l.lecturer_name) {
      pool.query("SELECT full_name FROM staff WHERE id = $1", [l.created_by])
        .then((r) => { l.lecturer_name = r.rows[0]?.full_name || null; })
        .catch(() => {})
        .finally(() => send(body));
      return res;
    }
    return send(body);
  };
  next();
});

// Notes files (plain text, mirroring the question builder's own
// restriction) are tiny; video is the one genuinely large upload in
// this app — 300MB covers a real lecture recording without inviting an
// unbounded request body. Buffered in memory like every other upload
// this codebase does (see routes/proctor.js, routes/answers.js) rather
// than streamed — fine at this app's scale, worth revisiting if
// lecture videos regularly approach the limit.
// 25 MB: lecture slides with pictures routinely exceed the old 5 MB cap.
const uploadNotes = multer({ storage: multer.memoryStorage(), limits: { fileSize: 25 * 1024 * 1024 } });
const uploadVideo = multer({ storage: multer.memoryStorage(), limits: { fileSize: 300 * 1024 * 1024 } });
// Whiteboard snapshots are a single PNG frame of a canvas, not a photo —
// a few hundred KB at most even at HD resolution, so a small cap is
// plenty and catches anything that isn't really a canvas grab.
const uploadSnapshot = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * 1024 * 1024 } });

async function uniqueLectureCode(courseCode) {
  for (let attempt = 0; attempt < 8; attempt++) {
    const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
    const code = `${String(courseCode).replace(/\s+/g, "")}-L-${suffix}`;
    const existing = await pool.query("SELECT 1 FROM lectures WHERE code = $1", [code]);
    if (existing.rowCount === 0) return code;
  }
  const err = new Error("Could not generate a unique lecture code after several attempts.");
  err.status = 500;
  throw err;
}

// ---- Lectures ------------------------------------------------------------

// Joined to the creator's name so the list is legible on a co-taught
// course — several lecturers adding topics to the same course needs
// "who put this here" visible at a glance, same reasoning as the
// livestream badge (see DECISIONS.md). Ordered by week first (NULLs —
// no week assigned — sort last, after every numbered week) so the list
// reads in teaching order rather than creation order, falling back to
// newest-first within a week/no-week group.
lecturesRouter.get("/staff/courses/:courseId/lectures", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  // board_snapshot_count (see DECISIONS.md "Whiteboard snapshots:
  // surfaced automatically in the lecture list, not just the detail
  // view") lets the sidebar list itself show a "N whiteboard" badge
  // without a second request per lecture — the full images (signed
  // URLs) still only load when a lecture is actually opened.
  const rows = await pool.query(
    `SELECT l.*, ex.full_name AS lecturer_name,
       (SELECT COUNT(*) FROM lecture_board_snapshots b WHERE b.lecture_id = l.id) AS board_snapshot_count
     FROM lectures l
     LEFT JOIN staff ex ON ex.id = l.created_by
     WHERE l.course_id = $1
     ORDER BY l.week_number ASC NULLS LAST, l.created_at DESC`,
    [course.id]
  );
  res.json({ course, lectures: rows.rows });
}));

lecturesRouter.post("/staff/courses/:courseId/lectures", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });

  const { title, kind, moduleId, weekNumber, generateMcqCount, generateEssayCount, generateAvailabilityHours, scheduledAt } = req.body;
  if (!title || !title.trim()) return res.status(400).json({ error: "title is required." });
  const autoQuiz = parseQuizChoice(req.body.autoQuiz) === true; // make a quiz automatically? default: no
  if (!["live", "recorded"].includes(kind)) return res.status(400).json({ error: "kind must be 'live' or 'recorded'." });

  let resolvedModuleId = null;
  if (moduleId) {
    const moduleRes = await pool.query("SELECT id FROM modules WHERE id = $1 AND course_id = $2", [moduleId, course.id]);
    if (moduleRes.rowCount === 0) return res.status(404).json({ error: "Module not found on that course." });
    resolvedModuleId = moduleRes.rows[0].id;
  }

  // Purely organizational — no validation beyond "a positive whole
  // number, or leave it blank." Blank/invalid input is NULL, same as
  // never setting it, rather than a 400 over a non-essential field.
  const resolvedWeekNumber = Number.isInteger(Number(weekNumber)) && Number(weekNumber) > 0 ? Number(weekNumber) : null;

  const code = await uniqueLectureCode(course.code);
  const mcqCount = Math.max(0, Math.min(20, Number(generateMcqCount) || 4));
  const essayCount = Math.max(0, Math.min(10, Number(generateEssayCount) || 2));
  const availabilityHours = Number(generateAvailabilityHours) > 0 ? Number(generateAvailabilityHours) : 2;

  await ensureReminderSchema(); // adds lectures.scheduled_at
  const schedDate = scheduledAt ? new Date(scheduledAt) : null;
  const resolvedScheduled = schedDate && !Number.isNaN(schedDate.getTime()) ? schedDate.toISOString() : null;
  const result = await pool.query(
    `INSERT INTO lectures
       (institution_id, course_id, module_id, code, title, week_number, kind, generate_mcq_count, generate_essay_count, generate_availability_hours, created_by, scheduled_at)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12) RETURNING *,
       (SELECT full_name FROM staff WHERE id = $11) AS lecturer_name`,
    [req.staff.institutionId, course.id, resolvedModuleId, code, title.trim(), resolvedWeekNumber, kind, mcqCount, essayCount, availabilityHours, req.staff.staffId, resolvedScheduled]
  );
  await ensureLectureQuizSchema();
  if (autoQuiz) await pool.query("UPDATE lectures SET auto_quiz = true WHERE id = $1", [result.rows[0].id]);
  res.status(201).json({ lecture: { ...result.rows[0], auto_quiz: autoQuiz } });
}));

lecturesRouter.get("/staff/lectures/:id", ah(async (req, res) => {
  const lecture = await loadAccessibleLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (lecture.created_by) {
    const creatorRes = await pool.query("SELECT full_name FROM staff WHERE id = $1", [lecture.created_by]);
    lecture.lecturer_name = creatorRes.rows[0]?.full_name || null;
  }
  // video_path is populated the same way whether this lecture is
  // 'recorded' (a manual upload) or 'live' (the browser-recorded
  // broadcast uploaded via /live-recording below) — see schema.sql's
  // comment on lectures.kind — so this signed-URL lookup doesn't need to
  // branch on kind at all.
  const videoUrl = lecture.video_path ? await lectureMedia.signedUrl(lecture.video_path, 60 * 60) : null;
  let linkedExam = null;
  if (lecture.auto_ca_exam_id) {
    const examRes = await pool.query("SELECT id, code, title, is_published FROM exams WHERE id = $1", [lecture.auto_ca_exam_id]);
    linkedExam = examRes.rows[0] || null;
  }
  const snapshotRows = await pool.query(
    "SELECT * FROM lecture_board_snapshots WHERE lecture_id = $1 ORDER BY captured_at_seconds ASC",
    [lecture.id]
  );
  const snapshotKeys = snapshotRows.rows.map((s) => s.image_path);
  const signedMap = await lectureMedia.signedUrls(snapshotKeys, 60 * 60);
  const boardSnapshots = snapshotRows.rows.map((s) => ({ ...s, imageUrl: signedMap[s.image_path] || null }));
  res.json({ lecture, videoUrl, linkedExam, boardSnapshots, noteFiles: await listNoteFiles(lecture.id) });
}));

lecturesRouter.patch("/staff/lectures/:id", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });

  const { title, notesText, weekNumber, generateMcqCount, generateEssayCount, generateAvailabilityHours } = req.body;
  // scheduledAt: set or clear (null) the lecture's planned start; reminders linked to it follow.
  if (Object.prototype.hasOwnProperty.call(req.body, "scheduledAt")) {
    await ensureReminderSchema();
    const d = req.body.scheduledAt ? new Date(req.body.scheduledAt) : null;
    if (d && Number.isNaN(d.getTime())) return res.status(400).json({ error: "Choose a valid date and time." });
    if (lecture.status !== "scheduled") return res.status(409).json({ error: "This lecture has already started, so its time can no longer be changed." });
    await pool.query(`UPDATE lectures SET scheduled_at = $1 WHERE id = $2`, [d ? d.toISOString() : null, lecture.id]);
  }
  // autoQuiz: whether a quiz is made automatically when the lecture ends / its video is uploaded.
  const autoQuizChoice = parseQuizChoice(req.body.autoQuiz);
  if (autoQuizChoice !== undefined) {
    await ensureLectureQuizSchema();
    await pool.query("UPDATE lectures SET auto_quiz = $1 WHERE id = $2", [autoQuizChoice, lecture.id]);
  }
  // weekNumber follows the same "clear it by sending null" convention as
  // moduleId elsewhere — coalesce can't tell "leave alone" from "clear
  // to NULL" on its own, so only touch the column when the field was
  // actually present in the request body.
  const weekNumberProvided = Object.prototype.hasOwnProperty.call(req.body, "weekNumber");
  const resolvedWeekNumber = Number.isInteger(Number(weekNumber)) && Number(weekNumber) > 0 ? Number(weekNumber) : null;
  const result = await pool.query(
    `UPDATE lectures SET
       title = coalesce($1, title),
       notes_text = coalesce($2, notes_text),
       week_number = CASE WHEN $3 THEN $4 ELSE week_number END,
       generate_mcq_count = coalesce($5, generate_mcq_count),
       generate_essay_count = coalesce($6, generate_essay_count),
       generate_availability_hours = coalesce($7, generate_availability_hours)
     WHERE id = $8 RETURNING *`,
    [
      title?.trim() || null,
      notesText !== undefined ? notesText : null,
      weekNumberProvided,
      resolvedWeekNumber,
      generateMcqCount !== undefined ? Math.max(0, Math.min(20, Number(generateMcqCount) || 0)) : null,
      generateEssayCount !== undefined ? Math.max(0, Math.min(10, Number(generateEssayCount) || 0)) : null,
      generateAvailabilityHours !== undefined && Number(generateAvailabilityHours) > 0 ? Number(generateAvailabilityHours) : null,
      lecture.id,
    ]
  );
  res.json({ lecture: result.rows[0] });
}));

// Attendance for a course: one row per rostered student with their
// percentage, plus a present/absent cell for each lecture that took place.
lecturesRouter.get("/staff/courses/:courseId/attendance", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  res.json({ course: { id: course.id, code: course.code, title: course.title }, ...(await courseAttendance(course.id)) });
}));

// Course reminders (lib/reminders.js). Anyone on the course can see them;
// only the coordinator or a co-lecturer sets or removes them. Max 3.
lecturesRouter.get("/staff/courses/:courseId/reminders", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const canEdit = !!(await loadCourseForContentCreation(course.id, req.staff));
  res.json({ course: { id: course.id, code: course.code, title: course.title }, reminders: await listReminders(course.id), targets: await listTargets(course.id), offsets: OFFSETS, max: MAX_REMINDERS, canEdit });
}));

lecturesRouter.post("/staff/courses/:courseId/reminders", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found, or you are not a lecturer on it." });
  const out = await createReminder(course.id, req.staff.staffId, req.body || {});
  if (out.error) return res.status(400).json({ error: out.error });
  res.json({ reminder: out.reminder });
}));

// A lecturer's own choice of how reminders reach them for this course.
lecturesRouter.get("/staff/courses/:courseId/reminder-prefs", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  res.json(await getPrefs("staff", req.staff.staffId, course.id));
}));
lecturesRouter.put("/staff/courses/:courseId/reminder-prefs", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  res.json(await setPrefs("staff", req.staff.staffId, course.id, req.body || {}));
}));

lecturesRouter.delete("/staff/courses/:courseId/reminders/:id", ah(async (req, res) => {
  const course = await loadCourseForContentCreation(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found, or you are not a lecturer on it." });
  await deleteReminder(course.id, req.params.id);
  res.json({ ok: true });
}));

lecturesRouter.delete("/staff/lectures/:id", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (lecture.video_path) await lectureMedia.removeObject(lecture.video_path);
  // Board snapshots (see schema.sql's lecture_board_snapshots) — the DB
  // rows cascade away with the lecture automatically (ON DELETE CASCADE),
  // but the underlying Storage objects don't clean themselves up, same
  // reasoning as the video_path removal just above.
  const snapshotRows = await pool.query("SELECT image_path FROM lecture_board_snapshots WHERE lecture_id = $1", [lecture.id]);
  for (const row of snapshotRows.rows) await lectureMedia.removeObject(row.image_path);
  await pool.query("DELETE FROM lectures WHERE id = $1", [lecture.id]);
  res.json({ ok: true });
}));

// Notes, either typed or a small file upload appended to what's typed —
// .txt/.md go through as-is, .pdf/.docx/.pptx are text-extracted first
// (see lib/extractNotesText.js), same restriction and reasoning as
// builder.js's questions/generate endpoint.
lecturesRouter.post("/staff/lectures/:id/notes", uploadNotes.single("notesFile"), ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });

  let notesText = req.body.notesText ?? lecture.notes_text ?? "";
  let warning = null;
  if (req.file) {
    // Read the file's text for the AI quiz. If it can't be read (a password-protected or damaged PDF, a scanned PDF
    // with no text), the file is still kept for students and the lecturer is told why the quiz has no text from it
    // (2026-11-17: a password-protected PDF used to stop the whole save with "No password given").
    let extracted = "";
    try {
      extracted = await extractNotesText(req.file.buffer, req.file.originalname);
    } catch (err) {
      if (err instanceof UnsupportedNotesFileTypeError) return res.status(err.status || 400).json({ error: err.message });
      const pw = /password/i.test(err.message || "") || err.name === "PasswordException";
      warning = pw
        ? "This PDF is password-protected. It is saved for students, but they will need the password to open it, and the AI quiz can't use its text. To avoid both, save a copy without a password and upload that instead."
        : "Varsitor couldn't read the text of this file (it may be damaged or a scanned picture). It is saved for students as it is, but the AI quiz can't use its text.";
    }
    if (extracted && !extracted.trim()) warning = warning || "This file has no readable text (it may be a scanned picture). It is saved for students as it is, but the AI quiz can't use it.";
    if (extracted) notesText = `${notesText}\n${extracted}`.trim();
    // Keep the original file too, so students get exactly what was uploaded (2026-11-17). Its text above still
    // feeds the AI quiz.
    await ensureNoteFilesSchema();
    const name = String(req.file.originalname || "notes").slice(0, 200);
    const ext = (name.match(/\.[a-z0-9]+$/i) || [""])[0].toLowerCase();
    const key = `${lecture.institution_id}/${lecture.id}/notes-${Date.now()}${ext}`;
    const type = MIME_BY_EXT[ext] || req.file.mimetype || "application/octet-stream";
    await lectureMedia.uploadBuffer(key, req.file.buffer, type);
    await pool.query(
      "INSERT INTO lecture_note_files (lecture_id, storage_key, file_name, mime_type, size_bytes, uploaded_by) VALUES ($1,$2,$3,$4,$5,$6)",
      [lecture.id, key, name, type, req.file.size, req.staff.staffId]
    );
  }
  const result = await pool.query("UPDATE lectures SET notes_text = $1 WHERE id = $2 RETURNING *", [notesText, lecture.id]);
  res.json({ lecture: result.rows[0], noteFiles: await listNoteFiles(lecture.id), warning });
}));

// Delete a lecture's notes in one step (2026-11-17): the typed / extracted text and every uploaded file, so students
// no longer see any notes for it. A CA quiz already made from the notes is not touched.
lecturesRouter.delete("/staff/lectures/:id/notes", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  await ensureNoteFilesSchema();
  const gone = await pool.query("DELETE FROM lecture_note_files WHERE lecture_id = $1 RETURNING storage_key", [lecture.id]);
  for (const g of gone.rows) lectureMedia.removeObject(g.storage_key).catch(() => {});
  const result = await pool.query("UPDATE lectures SET notes_text = NULL WHERE id = $1 RETURNING *", [lecture.id]);
  res.json({ lecture: result.rows[0], noteFiles: [], removedFiles: gone.rowCount });
}));

// The notes files of a lecture, as uploaded (2026-11-17): download (or open, for PDFs) and remove.
lecturesRouter.get("/staff/lectures/:id/note-files/:fileId", ah(async (req, res) => {
  const lecture = await loadAccessibleLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  await ensureNoteFilesSchema();
  const row = (await pool.query("SELECT * FROM lecture_note_files WHERE id = $1 AND lecture_id = $2", [req.params.fileId, lecture.id])).rows[0];
  if (!row) return res.status(404).json({ error: "File not found." });
  await sendNoteFile(res, lectureMedia, row, { inline: req.query.open === "1" });
}));
lecturesRouter.delete("/staff/lectures/:id/note-files/:fileId", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  await ensureNoteFilesSchema();
  const row = (await pool.query("DELETE FROM lecture_note_files WHERE id = $1 AND lecture_id = $2 RETURNING storage_key", [req.params.fileId, lecture.id])).rows[0];
  if (!row) return res.status(404).json({ error: "File not found." });
  lectureMedia.removeObject(row.storage_key).catch(() => {});
  res.json({ ok: true, noteFiles: await listNoteFiles(lecture.id) });
}));

// Pre-recorded video upload. Marks the lecture ready immediately and —
// per DECISIONS.md "Classroom auto-generated CA" — fires the
// auto-generate pipeline (only if the lecturer wants a quiz, see
// maybeLectureAutoGenerate) right away against whatever notes are attached
// at that point, same trigger moment as a live lecture ending.
lecturesRouter.post("/staff/lectures/:id/video", uploadVideo.single("video"), ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (lecture.kind !== "recorded") return res.status(400).json({ error: "Only a 'recorded' lecture accepts a video upload — this one is 'live'." });
  if (!req.file) return res.status(400).json({ error: "Attach a video file as 'video'." });

  const ext = (req.file.originalname.match(/\.[a-z0-9]+$/i) || [".mp4"])[0];
  const key = `${lecture.institution_id}/${lecture.id}/video-${Date.now()}${ext}`;
  await lectureMedia.uploadBuffer(key, req.file.buffer, req.file.mimetype);

  const updated = await pool.query(
    `UPDATE lectures SET video_path = $1, status = 'ready' WHERE id = $2 RETURNING *`,
    [key, lecture.id]
  );
  let lecture2 = updated.rows[0];

  // Only when the lecturer wants a quiz: ticked on the upload form (makeQuiz), else the lecture's setting.
  const genResult = await maybeLectureAutoGenerate(lecture2, parseQuizChoice(req.body?.makeQuiz));
  const refreshed = await pool.query("SELECT * FROM lectures WHERE id = $1", [lecture2.id]);
  res.status(201).json({ lecture: refreshed.rows[0], autoGenerate: genResult });
}));

// Uploads the browser-recorded broadcast of a 'live' lecture, once it's
// over (see DECISIONS.md "Live lecture recording + whiteboard") — the
// lecturer's own browser ran a MediaRecorder against the same composited
// video (camera/screen-share/whiteboard, whichever was on screen at each
// moment) + mic audio that viewers were seeing/hearing live, for the
// whole session, and posts the resulting file here right after /end
// returns. Reuses the exact same video_path column and playback path a
// 'recorded' lecture's manual upload uses (see the GET /:id route above)
// — a student or the lecturer opening this lecture afterward can't tell
// the difference from a manually-uploaded video.
//
// Deliberately NOT required for /end to succeed — the recording is
// assembled and uploaded client-side after the lecture already ended, so
// a failure here (upload error, browser crash) shouldn't be able to
// retroactively fail an /end call that already tore down the room.
lecturesRouter.post("/staff/lectures/:id/live-recording", uploadVideo.single("video"), ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (lecture.kind !== "live") return res.status(400).json({ error: "Only a 'live' lecture accepts a recording upload." });
  if (lecture.status !== "ended") return res.status(400).json({ error: "This lecture hasn't ended yet." });
  if (!req.file) return res.status(400).json({ error: "Attach a video file as 'video'." });

  const ext = (req.file.originalname.match(/\.[a-z0-9]+$/i) || [".webm"])[0];
  const key = `${lecture.institution_id}/${lecture.id}/recording-${Date.now()}${ext}`;
  await lectureMedia.uploadBuffer(key, req.file.buffer, req.file.mimetype);

  const updated = await pool.query(`UPDATE lectures SET video_path = $1 WHERE id = $2 RETURNING *`, [key, lecture.id]);
  res.status(201).json({ lecture: updated.rows[0] });
}));

// Deletes a lecture's video — whichever kind it is: a manually-uploaded
// 'recorded' lecture's video, or a 'live' lecture's own browser-recorded
// broadcast (see DECISIONS.md "Live lecture recording + whiteboard:
// recording made optional, delete + download for snapshots"). Both live
// in the same video_path column (see the GET /:id route's own comment),
// so one route covers both — this just clears that column and removes
// the underlying object, same pattern as the lecture-delete route above.
// Coordinator-or-creator, same tier as every other content-changing
// route here; 400s rather than silently succeeding if there's nothing
// to delete, so a stale double-click is obvious.
lecturesRouter.delete("/staff/lectures/:id/video", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (!lecture.video_path) return res.status(400).json({ error: "There's no video to delete." });
  await lectureMedia.removeObject(lecture.video_path);
  const result = await pool.query("UPDATE lectures SET video_path = NULL WHERE id = $1 RETURNING *", [lecture.id]);
  res.json({ lecture: result.rows[0] });
}));

// Whiteboard snapshot capture — one PNG per "close the whiteboard"
// during a live lecture (see Whiteboard.jsx client-side). capturedAtSeconds
// is seconds since the lecture's started_at, computed client-side, so the
// eventual recording playback can offer a "jump to this point" link
// without the server needing to know anything about video encoding.
lecturesRouter.post("/staff/lectures/:id/board-snapshot", uploadSnapshot.single("image"), ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (lecture.kind !== "live") return res.status(400).json({ error: "Whiteboard snapshots only apply to a 'live' lecture." });
  if (!req.file) return res.status(400).json({ error: "Attach an image file as 'image'." });

  const capturedAtSeconds = Math.max(0, Math.round(Number(req.body.capturedAtSeconds)) || 0);
  const key = `${lecture.institution_id}/${lecture.id}/board/${Date.now()}.png`;
  await lectureMedia.uploadBuffer(key, req.file.buffer, req.file.mimetype);

  const inserted = await pool.query(
    `INSERT INTO lecture_board_snapshots (lecture_id, image_path, captured_at_seconds) VALUES ($1,$2,$3) RETURNING *`,
    [lecture.id, key, capturedAtSeconds]
  );
  res.status(201).json({ snapshot: inserted.rows[0] });
}));

// Deletes one whiteboard snapshot (see DECISIONS.md "Live lecture
// recording + whiteboard: recording made optional, delete + download
// for snapshots") — a lecturer discarding a rough-work page that isn't
// worth keeping around for students. Coordinator-or-creator, same as
// every other content-changing route here.
lecturesRouter.delete("/staff/lectures/:id/board-snapshot/:snapshotId", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const snapshotRes = await pool.query(
    "SELECT * FROM lecture_board_snapshots WHERE id = $1 AND lecture_id = $2",
    [req.params.snapshotId, lecture.id]
  );
  const snapshot = snapshotRes.rows[0];
  if (!snapshot) return res.status(404).json({ error: "Snapshot not found." });
  await lectureMedia.removeObject(snapshot.image_path);
  await pool.query("DELETE FROM lecture_board_snapshots WHERE id = $1", [snapshot.id]);
  res.json({ ok: true });
}));

// Force-downloads one whiteboard snapshot as an attachment (rather than
// handing back a signed URL for the browser to just open inline) — a
// signed URL from Storage doesn't carry a Content-Disposition telling
// the browser to save it, so a plain <a href> click just opens the PNG
// in a new tab instead of downloading it. Proxying the bytes through
// here with our own header is what actually triggers a save. Read
// access (loadAccessibleLecture), not management — same as viewing the
// snapshot strip itself, which is already visible to anyone who can see
// the lecture (see the GET /:id route's own comment).
lecturesRouter.get("/staff/lectures/:id/board-snapshot/:snapshotId/download", ah(async (req, res) => {
  const lecture = await loadAccessibleLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const snapshotRes = await pool.query(
    "SELECT * FROM lecture_board_snapshots WHERE id = $1 AND lecture_id = $2",
    [req.params.snapshotId, lecture.id]
  );
  const snapshot = snapshotRes.rows[0];
  if (!snapshot) return res.status(404).json({ error: "Snapshot not found." });
  const buffer = await lectureMedia.downloadObject(snapshot.image_path);
  res.setHeader("Content-Type", "image/png");
  res.setHeader("Content-Disposition", `attachment; filename="${lecture.code}-board-${snapshot.captured_at_seconds}s.png"`);
  res.send(buffer);
}));

// All of a lecture's whiteboard snapshots bundled into one .zip — the
// "download everything at once" counterpart to the single-snapshot
// route above, for a lecture with several rough-work pages. Built
// in-memory with jszip (already a dependency — see extractNotesText.js's
// .pptx handling) rather than a streaming zip library; lecture
// snapshots are small (a few hundred KB each, see uploadSnapshot's own
// size cap) and a lecture realistically has a handful of them, so
// buffering the whole zip is simpler and in no danger of being a memory
// problem at this scale.
lecturesRouter.get("/staff/lectures/:id/board-snapshots.zip", ah(async (req, res) => {
  const lecture = await loadAccessibleLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const snapshotRows = await pool.query(
    "SELECT * FROM lecture_board_snapshots WHERE lecture_id = $1 ORDER BY captured_at_seconds ASC",
    [lecture.id]
  );
  if (snapshotRows.rowCount === 0) return res.status(404).json({ error: "This lecture has no whiteboard snapshots." });

  const zip = new JSZip();
  for (const [i, snapshot] of snapshotRows.rows.entries()) {
    const buffer = await lectureMedia.downloadObject(snapshot.image_path);
    const ordinal = String(i + 1).padStart(2, "0");
    zip.file(`board-${ordinal}-${snapshot.captured_at_seconds}s.png`, buffer);
  }
  const zipBuffer = await zip.generateAsync({ type: "nodebuffer" });
  res.setHeader("Content-Type", "application/zip");
  res.setHeader("Content-Disposition", `attachment; filename="${lecture.code}-whiteboard-snapshots.zip"`);
  res.send(zipBuffer);
}));

// Starts a live lecture's broadcast lifecycle — the actual video/audio
// never touches this server (see ws/signaling.js), this just flips
// status so the join/list endpoints know it's joinable right now.
//
// Creator-only, deliberately NOT coordinator-overridable (see
// loadOwnLecture's own comment, and DECISIONS.md "Co-teaching: start/end
// is creator-only") — the coordinator's override lets them edit/delete
// anyone's content, but starting a broadcast means going live in person
// as that lecture, which only the lecturer who scheduled it should be
// able to do.
//
// Co-teaching adds a real constraint here too: at most one live lecture
// per COURSE at a time (see DECISIONS.md "Co-teaching") — two
// co-lecturers shouldn't both be able to go live simultaneously on the
// same course. That's enforced by a partial unique index (schema.sql,
// idx_one_live_lecture_per_course), not by checking-then-acting here —
// a plain "is anything live? then insert" has a race window between two
// requests that hit this route at the same instant; the DB constraint
// closes that window for free. This route just turns the resulting
// unique-violation (23505) into a friendly, specific error instead of a
// 500, including who's currently live and since when so the blocked
// lecturer knows what they're waiting on.
lecturesRouter.post("/staff/lectures/:id/start", ah(async (req, res) => {
  const lecture = await loadOwnLecture(req.params.id, req.staff);
  if (!lecture) {
    // Distinguish "doesn't exist/no course access at all" (404, same as
    // every other route here) from "it's real and you can see it, but
    // it's someone else's to present" (403) — unlike edit/delete, this
    // one is a legitimate, expected-to-happen case for a coordinator
    // browsing a co-lecturer's course, not someone probing for IDs that
    // don't belong to them, so a plain 404 would just be confusing here.
    const visible = await loadAccessibleLecture(req.params.id, req.staff);
    if (!visible) return res.status(404).json({ error: "Lecture not found." });
    return res.status(403).json({ error: "Only the lecturer who created this lecture can start it." });
  }
  if (lecture.kind !== "live") return res.status(400).json({ error: "Only a 'live' lecture can be started." });
  if (lecture.status === "ended") return res.status(400).json({ error: "This lecture has already ended." });
  try {
    const result = await pool.query(
      `UPDATE lectures SET status = 'live', started_at = coalesce(started_at, now()) WHERE id = $1 RETURNING *`,
      [lecture.id]
    );
    await markStaffSeen(lecture.id).catch(() => {}); // the 15-minute away timer starts from now (lib/lectureWatchdog.js)
    res.json({ lecture: result.rows[0] });
    notifyLectureLive(result.rows[0]);
  } catch (err) {
    if (err.code !== "23505") throw err;
    const liveRes = await pool.query(
      `SELECT l.id, l.title, l.started_at, ex.full_name AS lecturer_name
       FROM lectures l LEFT JOIN staff ex ON ex.id = l.created_by
       WHERE l.course_id = $1 AND l.status = 'live'`,
      [lecture.course_id]
    );
    const live = liveRes.rows[0];
    res.status(409).json({
      error: live
        ? `${live.lecturer_name || "Another lecturer"} is already live with "${live.title}" on this course.`
        : "Another lecture on this course just went live — try again in a moment.",
      liveLecture: live || null,
    });
  }
}));

// Lightweight poll target for a lecturer blocked by the one-live-per-
// course lock above — the client polls this while showing "someone
// else is live" so it can flip to "go live" the moment the course frees
// up, without needing real push infrastructure for what's a rare,
// short-lived wait.
lecturesRouter.get("/staff/courses/:courseId/live-lecture", ah(async (req, res) => {
  const course = await loadAccessibleCourse(req.params.courseId, req.staff);
  if (!course) return res.status(404).json({ error: "Course not found." });
  const liveRes = await pool.query(
    `SELECT l.id, l.title, l.started_at, ex.full_name AS lecturer_name
     FROM lectures l LEFT JOIN staff ex ON ex.id = l.created_by
     WHERE l.course_id = $1 AND l.status = 'live'`,
    [course.id]
  );
  res.json({ liveLecture: liveRes.rows[0] || null });
}));

// The lecturer's (or a moderator's) live page says "still here" every minute. A lecture with no staff seen for
// 15 minutes is ended automatically (lib/lectureWatchdog.js), like Google Meet.
lecturesRouter.post("/staff/lectures/:id/heartbeat", ah(async (req, res) => {
  const lecture = await loadAccessibleLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  if (lecture.status !== "live") return res.json({ live: false });
  await markStaffSeen(lecture.id);
  res.json({ live: true });
}));

// Ends a live lecture and immediately runs the auto-generate pipeline
// against whatever notes were typed/attached during the session — the
// "once lecture is finished, Gemini generates the quiz" behavior. The
// connected WS room is torn down in the same call so students watching
// see it end right away rather than staring at a frozen video tile.
//
// Creator-only, same as /start above — see loadOwnLecture's comment.
lecturesRouter.post("/staff/lectures/:id/end", ah(async (req, res) => {
  const lecture = await loadOwnLecture(req.params.id, req.staff);
  if (!lecture) {
    const visible = await loadAccessibleLecture(req.params.id, req.staff);
    if (!visible) return res.status(404).json({ error: "Lecture not found." });
    return res.status(403).json({ error: "Only the lecturer who created this lecture can end it." });
  }
  if (lecture.kind !== "live") return res.status(400).json({ error: "Only a 'live' lecture can be ended." });
  if (lecture.status !== "live") return res.status(400).json({ error: "This lecture isn't currently live." });

  const updated = await pool.query(
    `UPDATE lectures SET status = 'ended', ended_at = now() WHERE id = $1 RETURNING *`,
    [lecture.id]
  );
  let lecture2 = updated.rows[0];
  endLectureRoom(lecture.id, "lecture-ended");
  // Lecture chat is only for the live session: wipe it the moment the
  // lecture ends. A failure here must never stop the lecture from ending
  // or the quiz from being generated, so it is logged, not thrown.
  try {
    await pool.query("DELETE FROM lecture_chat_messages WHERE lecture_id = $1", [lecture.id]);
  } catch (err) {
    console.error("Failed to clear lecture chat after end:", err.message);
  }

  // The lecturer answers "Make a quiz from this lecture?" when pressing End (makeQuiz); no answer = the
  // lecture's own setting.
  // Fast End (2026-11-17): the quiz is made in the background, so the lecturer is not kept waiting for the AI.
  // Classroom shows "generating" and refreshes until it is done (it always ends as done, failed or skipped).
  const choice = parseQuizChoice(req.body?.makeQuiz);
  maybeLectureAutoGenerate(lecture2, choice).catch((err) => console.error("[end] quiz generation failed:", err.message));
  res.json({ lecture: lecture2, autoGenerate: { status: "started_in_background" } });
}));

// Manual (re)trigger — for a recorded lecture whose notes weren't ready
// at upload time, or to retry after a failure (see auto_generate_status
// on the lecture row). Safe to call again after 'done' too; it will
// simply create another CA exam rather than touching the first one, so
// the client should generally only show this when status isn't 'done'.
lecturesRouter.post("/staff/lectures/:id/generate-ca", ah(async (req, res) => {
  const lecture = await loadOwnedOrCoordinatedLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const genResult = await runLectureAutoGenerate(lecture);
  const refreshed = await pool.query("SELECT * FROM lectures WHERE id = $1", [lecture.id]);
  res.json({ lecture: refreshed.rows[0], autoGenerate: genResult });
}));

lecturesRouter.get("/staff/lectures/:id/chat", ah(async (req, res) => {
  const lecture = await loadAccessibleLecture(req.params.id, req.staff);
  if (!lecture) return res.status(404).json({ error: "Lecture not found." });
  const rows = await pool.query("SELECT * FROM lecture_chat_messages WHERE lecture_id = $1 ORDER BY created_at", [lecture.id]);
  // Fetching this thread IS viewing it (see lib/chatReads.js) — lecture
  // chat previously had a thread-key helper defined but never actually
  // wired up to chat_reads; this is the first read-side hookup for it
  // (see DECISIONS.md "Notifications: cross-app unread bell").
  await markThreadRead({ kind: "staff", id: req.staff.staffId }, lectureChatThreadKey(lecture.id));
  res.json({ messages: rows.rows });
}));
