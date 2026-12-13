// Home screens (look and feel stage 2, 2026-11-23): one call each for the staff overview and the student home,
// built only from what Varsitor already records: exams and their sittings, proctoring alerts, lectures and
// attendance, scheduled meetings. Lectures have no clock time in Varsitor, so "next up" and "this week" use
// exams' start times and scheduled meetings; lectures appear when they are live now.
// Some tables (meetings) are created the first time their feature is used, so each part fails soft to "none".
import { Router } from "express";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";

export const homeRouter = Router();
homeRouter.use("/staff/home", requireStaff);
homeRouter.use("/student/home", requireStudent);

const soft = (p) => p.then((r) => r.rows).catch(() => []);
const firstName = (n) => String(n || "").replace(/^(dr|prof|mr|mrs|ms|miss|engr|rev)\.?\s+/i, "").split(/\s+/)[0] || "";

// courses this staff member teaches or invigilates (same scope as their exam list)
const MY_COURSES = `SELECT c.id FROM courses c WHERE c.institution_id = $1 AND (c.coordinator_id = $2
  OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2))`;

homeRouter.get(
  "/staff/home",
  ah(async (req, res) => {
    const inst = req.staff.institutionId, me = req.staff.staffId;
    const [who] = await soft(pool.query("SELECT full_name FROM staff WHERE id = $1", [me]));

    // exams open now (or with someone still writing)
    const live = await soft(
      pool.query(
        `SELECT e.id, e.title, c.code AS course_code,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.status = 'in_progress') AS writing,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.status = 'in_progress'
                   AND s.connection_status = 'connected' AND s.last_heartbeat_at > now() - interval '90 seconds') AS connected,
                (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.status = 'submitted') AS submitted,
                (SELECT count(*)::int FROM course_roster r WHERE r.course_id = e.course_id AND r.archived_at IS NULL) AS roster
         FROM exams e JOIN courses c ON c.id = e.course_id
         WHERE e.course_id IN (${MY_COURSES}) AND e.is_published
           AND ((e.starts_at <= now() AND (e.ends_at > now() OR e.available_until > now()))
                OR EXISTS (SELECT 1 FROM exam_sessions s WHERE s.exam_id = e.id AND s.status = 'in_progress'))
         ORDER BY e.starts_at DESC LIMIT 8`,
        [inst, me]
      )
    );
    const writing = live.reduce((a, e) => a + e.writing, 0);
    const connected = live.reduce((a, e) => a + e.connected, 0);

    // alerts still to review (flags not yet resolved), newest first
    const alerts = await soft(
      pool.query(
        `SELECT pe.id, pe.event_type, pe.detail, pe.status, pe.occurred_at, e.id AS exam_id, e.title AS exam_title, st.full_name AS student
         FROM proctor_events pe JOIN exam_sessions s ON s.id = pe.session_id JOIN exams e ON e.id = s.exam_id
         JOIN students st ON st.id = s.student_id
         WHERE e.course_id IN (${MY_COURSES}) AND pe.severity = 'flag' AND pe.status IN ('open', 'contested')
           AND pe.occurred_at > now() - interval '14 days'
         ORDER BY (pe.status = 'contested') DESC, pe.occurred_at DESC LIMIT 50`,
        [inst, me]
      )
    );

    // classes today: lectures live now in my courses, and meetings I host scheduled for today
    const lecturesLive = await soft(
      pool.query(
        `SELECT l.id, l.title, c.code AS course_code, l.course_id FROM lectures l JOIN courses c ON c.id = l.course_id
         WHERE l.course_id IN (${MY_COURSES}) AND l.status = 'live' ORDER BY l.started_at DESC`,
        [inst, me]
      )
    );
    const meetingsToday = await soft(
      pool.query(
        `SELECT code, title, scheduled_at FROM staff_meetings
         WHERE host_id = $1 AND ended_at IS NULL AND scheduled_at::date = (now() AT TIME ZONE 'Africa/Lagos')::date
         ORDER BY scheduled_at`,
        [me]
      )
    );

    // next up: the soonest scheduled meeting (hosting or invited) or exam that hasn't started
    const nextMeeting = await soft(
      pool.query(
        `SELECT m.code, m.title, m.scheduled_at FROM staff_meetings m
         WHERE m.ended_at IS NULL AND m.begun_at IS NULL AND m.scheduled_at > now()
           AND (m.host_id = $1 OR EXISTS (SELECT 1 FROM meeting_invites i WHERE i.meeting_id = m.id AND i.user_kind = 'staff' AND i.user_id = $1))
         ORDER BY m.scheduled_at LIMIT 1`,
        [me]
      )
    );
    const nextExam = await soft(
      pool.query(
        `SELECT e.id, e.title, e.starts_at, c.code AS course_code FROM exams e JOIN courses c ON c.id = e.course_id
         WHERE e.course_id IN (${MY_COURSES}) AND e.is_published AND e.starts_at > now() ORDER BY e.starts_at LIMIT 1`,
        [inst, me]
      )
    );
    // my coming lectures made from the department timetable (they have a date and time): the next few
    const nextLectures = await soft(
      pool.query(
        `SELECT l.id, l.title, l.scheduled_at, c.code AS course_code FROM lectures l JOIN courses c ON c.id = l.course_id
         WHERE l.institution_id = $1 AND l.created_by = $2 AND l.scheduled_at > now() AND l.status NOT IN ('live', 'ended', 'ready')
           AND NOT EXISTS (SELECT 1 FROM tt_lectures tl JOIN tt_timetables t ON t.id = tl.timetable_id, jsonb_array_elements(t.items) x
                           WHERE tl.lecture_id = l.id AND x->>'key' = tl.item_key AND coalesce((x->>'external')::boolean, false))
         ORDER BY l.scheduled_at LIMIT 6`,
        [inst, me]
      )
    );
    const cands = [
      nextLectures[0] && { kind: "lecture", title: `${nextLectures[0].course_code} · ${nextLectures[0].title}`, at: nextLectures[0].scheduled_at, link: "/staff/timetable", action: "My timetable" },
      nextMeeting[0] && { kind: "meeting", title: nextMeeting[0].title, at: nextMeeting[0].scheduled_at, link: `/meet/${nextMeeting[0].code}`, action: "Open meeting" },
      nextExam[0] && { kind: "exam", title: `${nextExam[0].course_code} · ${nextExam[0].title}`, at: nextExam[0].starts_at, link: `/staff?exam=${nextExam[0].id}`, action: "Prepare monitoring" },
    ].filter(Boolean);
    cands.sort((a, b) => new Date(a.at) - new Date(b.at));

    res.json({
      name: who?.full_name || "",
      firstName: firstName(who?.full_name),
      stats: {
        liveExams: live.length,
        alerts: alerts.length,
        classesToday: lecturesLive.length + meetingsToday.length,
        connection: writing ? Math.round((100 * connected) / writing) : null,
        writing,
      },
      live: live.map((e) => ({ id: e.id, title: e.title, course: e.course_code, writing: e.writing, submitted: e.submitted, roster: e.roster })),
      alerts: alerts.slice(0, 4).map((a) => ({ id: a.id, type: a.event_type, detail: a.detail, contested: a.status === "contested", at: a.occurred_at, examId: a.exam_id, exam: a.exam_title, student: a.student })),
      classes: [
        ...lecturesLive.map((l) => ({ kind: "lecture", title: `${l.course_code} · ${l.title}`, live: true, link: "/staff/classroom" })),
        ...meetingsToday.map((m) => ({ kind: "meeting", title: m.title, at: m.scheduled_at, link: `/meet/${m.code}` })),
      ],
      lectures: nextLectures.map((l) => ({ title: `${l.course_code} · ${l.title}`, at: l.scheduled_at, link: "/staff/timetable" })),
      next: cands[0] || null,
    });
  })
);

homeRouter.get(
  "/student/home",
  ah(async (req, res) => {
    const inst = req.student.institutionId, sid = req.student.studentId, matric = req.student.matricNumber;
    const [who] = await soft(pool.query("SELECT full_name FROM students WHERE id = $1", [sid]));
    const courses = await soft(
      pool.query(
        `SELECT c.id, c.code, c.title, st.full_name AS lecturer,
                (SELECT count(*)::int FROM lectures l WHERE l.course_id = c.id AND l.status IN ('live', 'ended', 'ready')) AS lectures,
                (SELECT count(*)::int FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id WHERE l.course_id = c.id AND a.student_id = $3) AS attended,
                (SELECT max(a.joined_at) FROM lecture_attendance a JOIN lectures l ON l.id = a.lecture_id WHERE l.course_id = c.id AND a.student_id = $3) AS last_seen,
                (SELECT l.title FROM lectures l WHERE l.course_id = c.id AND l.status IN ('live', 'ended', 'ready') ORDER BY coalesce(l.started_at, l.created_at) DESC LIMIT 1) AS latest_lecture,
                (SELECT l.week_number FROM lectures l WHERE l.course_id = c.id AND l.status IN ('live', 'ended', 'ready') ORDER BY coalesce(l.started_at, l.created_at) DESC LIMIT 1) AS latest_week,
                EXISTS (SELECT 1 FROM lectures l WHERE l.course_id = c.id AND l.status = 'live') AS live_now
         FROM courses c JOIN course_roster r ON r.course_id = c.id LEFT JOIN staff st ON st.id = c.coordinator_id
         WHERE c.institution_id = $1 AND r.matric_number = $2 AND r.archived_at IS NULL AND c.archived_at IS NULL
           AND (c.approval_status = 'approved' OR r.registered_at IS NOT NULL)
         ORDER BY c.code`,
        [inst, matric, sid]
      )
    );
    const ids = courses.map((c) => c.id);
    const exams = ids.length
      ? await soft(
          pool.query(
            `SELECT e.id, e.title, e.kind, e.starts_at, e.ends_at, c.code AS course_code,
                    (SELECT s.status FROM exam_sessions s WHERE s.exam_id = e.id AND s.student_id = $2) AS my_status
             FROM exams e JOIN courses c ON c.id = e.course_id
             WHERE e.course_id = ANY($1) AND e.is_published
               AND e.starts_at < now() + interval '7 days' AND coalesce(e.available_until, e.ends_at) > now()
             ORDER BY e.starts_at LIMIT 8`,
            [ids, sid]
          )
        )
      : [];
    const meetings = await soft(
      pool.query(
        `SELECT m.code, m.title, m.scheduled_at FROM staff_meetings m JOIN meeting_invites i ON i.meeting_id = m.id
         WHERE i.user_kind = 'student' AND i.user_id = $1 AND m.ended_at IS NULL AND m.scheduled_at > now() - interval '1 hour'
           AND m.scheduled_at < now() + interval '7 days'
         ORDER BY m.scheduled_at LIMIT 6`,
        [sid]
      )
    );
    const week = [
      ...courses.filter((c) => c.live_now).map((c) => ({ kind: "lecture", title: `${c.code} · ${c.latest_lecture || "Lecture"}`, live: true, link: "/student?tab=Lectures" })),
      ...exams
        .filter((e) => e.my_status !== "submitted")
        .map((e) => ({ kind: "exam", title: `${e.course_code} · ${e.title}`, at: e.starts_at, open: new Date(e.starts_at) <= new Date(), link: "/student?tab=Exams%20%2F%20CA" })),
      ...meetings.map((m) => ({ kind: "meeting", title: m.title, at: m.scheduled_at, link: `/meet/${m.code}` })),
    ].sort((a, b) => (a.live ? -1 : b.live ? 1 : new Date(a.at) - new Date(b.at)));
    const recent = [...courses].filter((c) => c.last_seen).sort((a, b) => new Date(b.last_seen) - new Date(a.last_seen))[0] || courses.find((c) => c.lectures) || courses[0] || null;
    res.json({
      name: who?.full_name || "",
      firstName: firstName(who?.full_name),
      continue: recent
        ? { id: recent.id, code: recent.code, title: recent.title, lecture: recent.latest_lecture, week: recent.latest_week, lecturer: recent.lecturer, live: recent.live_now }
        : null,
      week: week.slice(0, 6),
      courses: courses.map((c) => ({
        id: c.id,
        code: c.code,
        title: c.title,
        lecturer: c.lecturer,
        latest: c.latest_lecture,
        lectures: c.lectures,
        attended: Math.min(c.attended, c.lectures),
        progress: c.lectures ? Math.round((100 * Math.min(c.attended, c.lectures)) / c.lectures) : null,
        live: c.live_now,
      })),
    });
  })
);

// Badges on the Exams tabs (2026-11-23): "LIVE" on Monitor while anyone is writing, and on Grade the number of
// students with answers still to mark.
homeRouter.get(
  "/staff/home/exam-badges/:examId",
  ah(async (req, res) => {
    const id = String(req.params.examId || "");
    if (!/^[0-9a-f-]{36}$/i.test(id)) return res.json({ live: false, toGrade: 0 });
    const r = await pool.query(
      `SELECT (SELECT count(*)::int FROM exam_sessions s WHERE s.exam_id = e.id AND s.status = 'in_progress') AS writing,
              (SELECT count(DISTINCT s.id)::int FROM exam_sessions s JOIN answers a ON a.session_id = s.id
                 WHERE s.exam_id = e.id AND a.submitted = true AND a.score IS NULL) AS to_grade
       FROM exams e WHERE e.id = $3 AND e.course_id IN (${MY_COURSES})`,
      [req.staff.institutionId, req.staff.staffId, id]
    );
    const x = r.rows[0];
    res.json({ live: !!x && x.writing > 0, toGrade: x ? x.to_grade : 0 });
  })
);
