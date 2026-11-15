// Web push notifications (2026-10-06).
//
// Free: messages go through the push services built into Chrome, Edge,
// Firefox, Android and Apple. Nothing is stored except one small row per
// signed-in device. Needs VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY and
// VAPID_SUBJECT (a mailto: address) in the server's environment; without
// them every function here quietly does nothing, and the app works as before.
//
// Every notify* function is "fire and forget": it never throws and never
// delays the request that triggered it.
import { pool } from "../db/pool.js";
import { examRosterCourseIds } from "./subjectExam.js";

let webpush = null;
let triedLoad = false;
let tableReady = null;

async function loadWebPush() {
  if (triedLoad) return webpush;
  triedLoad = true;
  const pub = process.env.VAPID_PUBLIC_KEY;
  const priv = process.env.VAPID_PRIVATE_KEY;
  if (!pub || !priv) return null;
  try {
    const mod = await import("web-push");
    const wp = mod.default || mod;
    wp.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:info@divinetech.africa", pub, priv);
    webpush = wp;
  } catch (err) {
    console.error("Push notifications are off:", err.message);
  }
  return webpush;
}

export function publicKey() {
  return process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY ? process.env.VAPID_PUBLIC_KEY : null;
}

export function ensurePushTable() {
  if (!tableReady) {
    tableReady = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS push_subscriptions (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        user_kind      TEXT NOT NULL CHECK (user_kind IN ('staff', 'student')),
        user_id        UUID NOT NULL,
        institution_id UUID,
        endpoint       TEXT NOT NULL UNIQUE,
        p256dh         TEXT NOT NULL,
        auth           TEXT NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS push_subscriptions_user_idx ON push_subscriptions (user_kind, user_id)");
    })().catch((err) => { tableReady = null; throw err; });
  }
  return tableReady;
}

export async function saveSubscription({ kind, userId, institutionId, subscription }) {
  const endpoint = subscription?.endpoint;
  const p256dh = subscription?.keys?.p256dh;
  const auth = subscription?.keys?.auth;
  if (typeof endpoint !== "string" || !/^https:\/\//.test(endpoint) || endpoint.length > 1000 || !p256dh || !auth) {
    const err = new Error("That notification subscription is not valid.");
    err.status = 400;
    throw err;
  }
  await ensurePushTable();
  // One browser, one owner: signing in as someone else on the same browser moves it.
  await pool.query(
    `INSERT INTO push_subscriptions (user_kind, user_id, institution_id, endpoint, p256dh, auth)
     VALUES ($1, $2, $3, $4, $5, $6)
     ON CONFLICT (endpoint) DO UPDATE
       SET user_kind = EXCLUDED.user_kind, user_id = EXCLUDED.user_id, institution_id = EXCLUDED.institution_id,
           p256dh = EXCLUDED.p256dh, auth = EXCLUDED.auth`,
    [kind, userId, institutionId || null, endpoint, p256dh, auth]
  );
}

export async function removeSubscription(endpoint, kind, userId) {
  await ensurePushTable();
  await pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1 AND user_kind = $2 AND user_id = $3", [endpoint, kind, userId]);
}

const clip = (s, n) => {
  const t = String(s || "").replace(/\s+/g, " ").trim();
  return t.length > n ? t.slice(0, n - 1) + "…" : t;
};

// Sends one payload to a list of subscription rows. Dead subscriptions
// (the user removed the app or blocked notifications) are deleted.
async function deliver(rows, payload, { urgent = false } = {}) {
  if (!rows.length) return 0;
  const wp = await loadWebPush();
  if (!wp) return 0;
  const body = JSON.stringify({
    title: clip(payload.title, 80) || "Varsitor",
    body: clip(payload.body, 160),
    url: payload.url || "/",
    tag: payload.tag || undefined,
    alarm: !!payload.alarm, // reminders: stays on screen, vibrates, bell-style alert
    ring: payload.ring || undefined, // meetings v2 stage A2: an incoming call ({ code, decline })
  });
  let sent = 0;
  await Promise.all(
    rows.map(async (r) => {
      try {
        await wp.sendNotification(
          { endpoint: r.endpoint, keys: { p256dh: r.p256dh, auth: r.auth } },
          body,
          { TTL: 60 * 60 * 12, urgency: urgent ? "high" : "normal" }
        );
        sent += 1;
      } catch (err) {
        if (err.statusCode === 404 || err.statusCode === 410) {
          pool.query("DELETE FROM push_subscriptions WHERE endpoint = $1", [r.endpoint]).catch(() => {});
        } else {
          console.error("Push delivery failed:", err.statusCode || "", err.message);
        }
      }
    })
  );
  return sent;
}

// Wraps a notify function so it can never throw into a request.
const safe = (fn) => (...args) => {
  Promise.resolve()
    .then(async () => {
      if (!publicKey()) return;
      await ensurePushTable();
      await fn(...args);
    })
    .catch((err) => console.error("Push notification skipped:", err.message));
};

const subsFor = async (kind, idSql, params) =>
  (await pool.query(`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE user_kind = '${kind}' AND user_id IN (${idSql})`, params)).rows;

const rosterStudentsSql = (courseParam) =>
  `SELECT st.id FROM course_roster r
     JOIN courses c ON c.id = r.course_id
     JOIN students st ON st.institution_id = c.institution_id AND st.matric_number = r.matric_number
    WHERE r.course_id = ${courseParam} AND r.archived_at IS NULL`;

export const sendTestPush = (kind, userId) =>
  safe(async () => {
    const rows = await subsFor(kind, "$1::uuid", [userId]);
    await deliver(rows, { title: "Varsitor notifications are on", body: "You will get alerts here.", url: kind === "student" ? "/student" : "/staff", tag: "test" });
  })();

// A lecturer started a live lecture: tell everyone on that course's roster.
export const notifyLectureLive = safe(async (lecture) => {
  if (!lecture?.course_id) return;
  const c = await pool.query("SELECT code FROM courses WHERE id = $1", [lecture.course_id]);
  const rows = await subsFor("student", rosterStudentsSql("$1"), [lecture.course_id]);
  await deliver(rows, { title: `${c.rows[0]?.code || "Lecture"} is live now`, body: lecture.title || "Tap to join the lecture.", url: "/student", tag: `lecture-${lecture.id}` }, { urgent: true });
});

// A course reminder came due: students on the course and its lecturers.
export const notifyReminder = safe(async (r) => {
  const alarm = { alarm: true, tag: `reminder-${r.id}` };
  const title = `Reminder: ${r.code}`;
  // People who switched push off for this course (reminder_prefs) are skipped.
  const studentRows = await subsFor(
    "student",
    `SELECT x.id FROM (${rosterStudentsSql("$1")}) x
      WHERE NOT EXISTS (SELECT 1 FROM reminder_prefs p WHERE p.user_kind = 'student' AND p.user_id = x.id AND p.course_id = $1 AND p.push = false)`,
    [r.course_id]
  );
  await deliver(studentRows, { title, body: r.message, url: "/student", ...alarm }, { urgent: true });
  const staffRows = await subsFor(
    "staff",
    `SELECT s.id FROM staff s
      WHERE (s.id = $2 OR s.id IN (SELECT staff_id FROM course_invigilators WHERE course_id = $1 AND role = 'co_lecturer'))
        AND NOT EXISTS (SELECT 1 FROM reminder_prefs p WHERE p.user_kind = 'staff' AND p.user_id = s.id AND p.course_id = $1 AND p.push = false)`,
    [r.course_id, r.coordinator_id]
  );
  await deliver(staffRows, { title, body: r.message, url: "/staff/classroom", ...alarm }, { urgent: true });
});

// An exam or quiz was published.
export const notifyExamPublished = safe(async (exam) => {
  if (!exam?.course_id) return;
  const rows = await subsFor("student", rosterStudentsSql("ANY($1::uuid[])"), [await examRosterCourseIds(exam.course_id)]);
  await deliver(rows, { title: exam.kind === "ca" ? "A new quiz is available" : "An exam is available", body: exam.title || "Open Varsitor to see it.", url: "/student", tag: `exam-${exam.id}` }, { urgent: true });
});

// A dean declared results for a department.
export const notifyResultsDeclared = safe(async (institutionId, departmentId) => {
  const rows = await subsFor("student", "SELECT id FROM students WHERE institution_id = $1 AND department_id = $2", [institutionId, departmentId]);
  await deliver(rows, { title: "Results have been declared", body: "Open Varsitor to see your results.", url: "/student", tag: `results-${departmentId}` });
});

// Messages between people go out at high priority (urgent), like reminders, so a phone
// that is dozing still receives them promptly instead of in a delayed batch.
// A staff-to-staff direct message.
export const notifyStaffDm = safe(async (toStaffId, fromName, body) => {
  const rows = await subsFor("staff", "$1::uuid", [toStaffId]);
  await deliver(rows, { title: fromName ? `Message from ${fromName}` : "New message", body, url: "/staff/messages", tag: `dm-${toStaffId}` }, { urgent: true });
});

// A student wrote to a lecturer / HOD.
export const notifyStaffOfStudentMessage = safe(async (staffId, studentId, body) => {
  const s = await pool.query("SELECT full_name FROM students WHERE id = $1", [studentId]);
  const rows = await subsFor("staff", "$1::uuid", [staffId]);
  await deliver(rows, { title: s.rows[0]?.full_name ? `Message from ${s.rows[0].full_name}` : "New student message", body, url: "/staff/student-messages", tag: `sm-${studentId}` }, { urgent: true });
});

// A student messaged, or asked for a break, during an exam: everyone who runs that exam is told
// (the course's lead lecturer, co-lecturers and invigilators).
export async function examStaffRecipients(sessionId, db = pool) {
  const r = await db.query(
    `SELECT e.id AS exam_id, e.code AS exam_code, c.id AS course_id, c.coordinator_id, st.full_name AS student_name
     FROM exam_sessions s
     JOIN exams e ON e.id = s.exam_id
     JOIN courses c ON c.id = e.course_id
     JOIN students st ON st.id = s.student_id
     WHERE s.id = $1`,
    [sessionId]
  );
  const row = r.rows[0];
  if (!row) return null;
  const inv = await db.query("SELECT staff_id FROM course_invigilators WHERE course_id = $1", [row.course_id]);
  const ids = [...new Set([row.coordinator_id, ...inv.rows.map((x) => x.staff_id)].filter(Boolean))];
  return { ...row, staffIds: ids };
}

export const notifyExamStaffOfSession = safe(async (sessionId, kind, text) => {
  const info = await examStaffRecipients(sessionId);
  if (!info || !info.staffIds.length) return;
  const rows = await subsFor("staff", "SELECT unnest($1::uuid[])", [info.staffIds]);
  const isBreak = kind === "break";
  await deliver(
    rows,
    {
      title: isBreak ? `${info.exam_code}: break request` : `${info.exam_code} - ${info.student_name}`,
      body: isBreak ? `${info.student_name} is asking for a ${text}-minute break` : text,
      url: `/staff?examChat=${info.exam_id}&sessionChat=${sessionId}`,
      tag: `exam-${kind}-${sessionId}`,
      alarm: isBreak,
    },
    { urgent: true }
  );
});

// A lecturer wrote in a course's chat: tell the rest of that course's teaching team by phone.
export const notifyCourseChat = safe(async (courseId, senderId, body) => {
  const r = await pool.query(
    `SELECT c.code, c.coordinator_id, (SELECT full_name FROM staff WHERE id = $2) AS sender FROM courses c WHERE c.id = $1`,
    [courseId, senderId]
  );
  const row = r.rows[0];
  if (!row) return;
  const inv = await pool.query("SELECT staff_id FROM course_invigilators WHERE course_id = $1", [courseId]);
  const ids = [...new Set([row.coordinator_id, ...inv.rows.map((x) => x.staff_id)].filter((id) => id && id !== senderId))];
  if (!ids.length) return;
  const rows = await subsFor("staff", "SELECT unnest($1::uuid[])", [ids]);
  await deliver(
    rows,
    { title: `${row.code} course chat - ${row.sender || "A colleague"}`, body, url: `/staff/courses?courseChat=${courseId}`, tag: `course-chat-${courseId}`, alarm: true },
    { urgent: true }
  );
});

// A lecturer or invigilator wrote in an exam's co-invigilator chat: tell everyone else who runs that
// exam (the lead lecturer, co-lecturers and invigilators) by phone.
export const notifyExamChat = safe(async (examId, senderId, body) => {
  const r = await pool.query(
    `SELECT e.code, c.id AS course_id, c.coordinator_id, (SELECT full_name FROM staff WHERE id = $2) AS sender
     FROM exams e JOIN courses c ON c.id = e.course_id WHERE e.id = $1`,
    [examId, senderId]
  );
  const row = r.rows[0];
  if (!row) return;
  const inv = await pool.query("SELECT staff_id FROM course_invigilators WHERE course_id = $1", [row.course_id]);
  const ids = [...new Set([row.coordinator_id, ...inv.rows.map((x) => x.staff_id)].filter((id) => id && id !== senderId))];
  if (!ids.length) return;
  const rows = await subsFor("staff", "SELECT unnest($1::uuid[])", [ids]);
  await deliver(
    rows,
    { title: `${row.code} chat - ${row.sender || "A colleague"}`, body, url: `/staff?examChat=${examId}`, tag: `exam-chat-${examId}`, alarm: true },
    { urgent: true }
  );
});

// A lecturer wrote to a student.
export const notifyStudentOfStaffMessage = safe(async (studentId, staffId, body) => {
  const s = await pool.query("SELECT full_name FROM staff WHERE id = $1", [staffId]);
  const rows = await subsFor("student", "$1::uuid", [studentId]);
  await deliver(rows, { title: s.rows[0]?.full_name ? `Message from ${s.rows[0].full_name}` : "New message", body, url: "/student/messages", tag: `sm-${staffId}` }, { urgent: true });
});

// A staff member uploaded a file to the department's shared documents: tell the
// rest of the department's staff (not the uploader). For a restricted folder,
// onlyStaffIds lists the people who may open it, and only they are told.
export const notifyDepartmentDocument = safe(async (institutionId, departmentId, departmentName, uploaderId, docId, fileName, onlyStaffIds = null) => {
  const u = await pool.query("SELECT full_name FROM staff WHERE id = $1", [uploaderId]);
  const who = u.rows[0]?.full_name || "A colleague";
  const rows = Array.isArray(onlyStaffIds)
    ? await subsFor(
        "staff",
        "SELECT id FROM staff WHERE institution_id = $1 AND department_id = $2 AND id <> $3 AND id = ANY($4::uuid[])",
        [institutionId, departmentId, uploaderId, onlyStaffIds]
      )
    : await subsFor(
        "staff",
        "SELECT id FROM staff WHERE institution_id = $1 AND department_id = $2 AND id <> $3",
        [institutionId, departmentId, uploaderId]
      );
  await deliver(rows, {
    title: departmentName ? `New file in ${departmentName}` : "New department file",
    body: `${who} uploaded ${fileName}`,
    url: "/staff/department-documents",
    tag: `deptdoc-${docId}`,
  });
});

// Tell every platform admin something needs their attention (an upgrade request, a payment receipt).
export const notifyPlatformAdmins = safe(async (title, body, tag) => {
  const rows = await subsFor("staff", "SELECT id FROM staff WHERE is_platform_admin = true", []);
  await deliver(rows, { title, body, url: "/platform-admin", tag: tag || "platform-admin" });
});

const CURRENT = ["active", "on_probation", "suspended"];

// A new announcement: same audience rules as countRecipients() in lib/announcements.js.
export const notifyAnnouncement = safe(async (institutionId, option, audience, title, body) => {
  const wantStudents = audience === "students" || audience === "both";
  const wantStaff = audience === "staff" || audience === "both";
  const payloadBase = { title: title || "New announcement", body, tag: "announcement", alarm: true };
  if (wantStudents) {
    let rows;
    if (option.scope === "course") rows = await subsFor("student", rosterStudentsSql("$1"), [option.courseId]);
    else if (option.scope === "department") rows = await subsFor("student", "SELECT id FROM students WHERE institution_id = $1 AND department_id = $2 AND status = ANY($3)", [institutionId, option.departmentId, CURRENT]);
    else if (option.scope === "faculty") rows = await subsFor("student", "SELECT st.id FROM students st JOIN departments d ON d.id = st.department_id WHERE st.institution_id = $1 AND d.faculty_id = $2 AND st.status = ANY($3)", [institutionId, option.facultyId, CURRENT]);
    else rows = await subsFor("student", "SELECT id FROM students WHERE institution_id = $1 AND status = ANY($2)", [institutionId, CURRENT]);
    await deliver(rows, { ...payloadBase, url: "/student" }, { urgent: true });
  }
  if (wantStaff) {
    let rows;
    if (option.scope === "faculty") {
      rows = await subsFor(
        "staff",
        `SELECT DISTINCT s.id FROM staff s LEFT JOIN departments home ON home.id = s.department_id
          WHERE s.institution_id = $1 AND (home.faculty_id = $2
            OR s.id IN (SELECT dean_staff_id FROM faculties WHERE id = $2)
            OR s.id IN (SELECT head_staff_id FROM departments WHERE faculty_id = $2))`,
        [institutionId, option.facultyId]
      );
    } else rows = await subsFor("staff", "SELECT id FROM staff WHERE institution_id = $1", [institutionId]);
    await deliver(rows, { ...payloadBase, url: "/staff/announcements" }, { urgent: true });
  }
});

// Platform admin announcements: a loud, stay-on-screen alert (same "alarm" style as
// reminders) to every signed-in device of the audience. 'all' = staff and students,
// 'admins' = institution admins only.
export const notifyPlatformAnnouncement = safe(async (audience, title, body) => {
  const payload = { title: title || "Varsitor announcement", body, tag: "platform-announcement", alarm: true };
  if (audience === "all") {
    const students = await subsFor("student", "SELECT id FROM students WHERE status = ANY($1)", [CURRENT]);
    await deliver(students, { ...payload, url: "/student" }, { urgent: true });
    const staff = await subsFor("staff", "SELECT id FROM staff", []);
    await deliver(staff, { ...payload, url: "/staff/announcements" }, { urgent: true });
  } else {
    const admins = await subsFor("staff", "SELECT id FROM staff WHERE is_institution_coordinator = true", []);
    await deliver(admins, { ...payload, url: "/staff/announcements" }, { urgent: true });
  }
});

// Meetings v2 stage A2 (2026-11-15): a meeting rings people, reminds them, or leaves a missed-call note.
// people = [{ kind: "staff" | "student", id }]. Sent in batches so a big group does not open thousands of
// connections at once.
// payload may be a function of the person (a call carries each person's own Decline key): then each person's
// devices are looked up and sent to in turn.
export const notifyMeetingPeople = safe(async (people, payload, { urgent = true } = {}) => {
  if (typeof payload === "function") {
    for (const p of people) {
      const rows = await subsFor(p.kind === "student" ? "student" : "staff", "$1::uuid", [p.id]);
      if (rows.length) await deliver(rows, payload(p), { urgent });
    }
    return;
  }
  for (const kind of ["staff", "student"]) {
    const ids = people.filter((p) => p.kind === kind).map((p) => p.id);
    for (let i = 0; i < ids.length; i += 200) {
      const rows = await subsFor(kind, "SELECT unnest($1::uuid[])", [ids.slice(i, i + 200)]);
      for (let j = 0; j < rows.length; j += 100) await deliver(rows.slice(j, j + 100), payload, { urgent });
    }
  }
});
