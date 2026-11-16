// Meetings v2, stage A1 (2026-11-15): student meetings, who may invite whom, institution branding, open floor,
// and the safeguards for calls from students. See DECISIONS.md "Meetings v2 stage A1".
//
// Everything here can be switched off by the platform admin (Platform admin > Meetings), for every institution or for
// one: off means meetings behave exactly as before stage A1. Database changes only ADD tables and columns.
import { pool } from "../db/pool.js";

export const FEATURES = {
  studentMeetings: "Students can start meetings",
  invites: "Invite people (directory and groups)",
  studentSafeguards: "Safeguards for calls from students",
  // Later stages (switches exist now so they can be turned off the day they arrive).
  ringing: "Ringing, invite reminders and quiet hours (stage A2)",
  voiceNotes: "Messages and voice notes that get through when the sound breaks up (off = the old live-only messages)",
  smartLowData: "Automatic low-data switching from measured loss and delay (off = only the Low-data button)",
  noiseFilter: "Krisp noise removal on microphones (LiveKit Cloud; off = the browser's own noise removal)",
  testLog: "Field-test log (hosts can switch it on per meeting; kept 14 days)",
};
const DEFAULTS = { studentMeetings: true, invites: true, openFloor: true, studentSafeguards: true, ringing: true, voiceNotes: true, smartLowData: true, testLog: true, noiseFilter: true };

// Limits the owner accepted on 15 Nov 2026 (the platform admin can change them).
export const LIMIT_DEFAULTS = { studentMeetingMinutes: 60, studentMeetingPeople: 50, studentDailyInvites: 20, openFloorUpTo: 15, quietStart: 7, quietEnd: 20 };

let ready = null;
export function ensureMeetingV2Schema() {
  if (!ready) {
    ready = (async () => {
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS host_kind TEXT NOT NULL DEFAULT 'staff'");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS audience TEXT NOT NULL DEFAULT 'staff'");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS open_floor BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE institutions ADD COLUMN IF NOT EXISTS meetings_features JSONB");
      await pool.query(`CREATE TABLE IF NOT EXISTS meeting_invites (
        meeting_id   UUID NOT NULL,
        user_kind    TEXT NOT NULL CHECK (user_kind IN ('staff', 'student')),
        user_id      UUID NOT NULL,
        invited_by_kind TEXT NOT NULL,
        invited_by_id   UUID NOT NULL,
        status       TEXT NOT NULL DEFAULT 'invited',
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (meeting_id, user_kind, user_id)
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS meeting_invites_user_idx ON meeting_invites (user_kind, user_id, created_at DESC)");
      await pool.query("CREATE INDEX IF NOT EXISTS meeting_invites_by_idx ON meeting_invites (invited_by_kind, invited_by_id, created_at DESC)");
      await pool.query(`CREATE TABLE IF NOT EXISTS meeting_call_prefs (
        staff_id      UUID PRIMARY KEY,
        from_students TEXT NOT NULL DEFAULT 'courses' CHECK (from_students IN ('on', 'courses', 'off')),
        updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS meeting_blocks (
        blocker_kind TEXT NOT NULL,
        blocker_id   UUID NOT NULL,
        blocked_kind TEXT NOT NULL,
        blocked_id   UUID NOT NULL,
        created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (blocker_kind, blocker_id, blocked_kind, blocked_id)
      )`);
      await pool.query("CREATE TABLE IF NOT EXISTS platform_settings (key TEXT PRIMARY KEY, value JSONB NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT now())");
      // Stage A2 (2026-11-15): ringing, reminders, "busy" and the field-test log. Only new columns and tables.
      await pool.query("ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS ring_status TEXT");
      await pool.query("ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS ring_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS ring_count INTEGER NOT NULL DEFAULT 0");
      await pool.query("ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS answered_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS reminded_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE meeting_invites ADD COLUMN IF NOT EXISTS ring_seen BOOLEAN NOT NULL DEFAULT false");
      await pool.query("CREATE INDEX IF NOT EXISTS meeting_invites_ringing_idx ON meeting_invites (ring_status, ring_at) WHERE ring_status = 'ringing'");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS test_log BOOLEAN NOT NULL DEFAULT false");
      await pool.query(`CREATE TABLE IF NOT EXISTS meeting_presence (
        user_kind  TEXT NOT NULL,
        user_id    UUID NOT NULL,
        busy_until TIMESTAMPTZ NOT NULL,
        PRIMARY KEY (user_kind, user_id)
      )`);
      await pool.query(`CREATE TABLE IF NOT EXISTS meeting_test_log (
        id         BIGSERIAL PRIMARY KEY,
        meeting_id UUID NOT NULL,
        at         TIMESTAMPTZ NOT NULL DEFAULT now(),
        who        TEXT NOT NULL,
        name       TEXT,
        kind       TEXT NOT NULL,
        data       JSONB
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS meeting_test_log_meeting_idx ON meeting_test_log (meeting_id, at)");
      await pool.query("CREATE INDEX IF NOT EXISTS meeting_test_log_at_idx ON meeting_test_log (at)");
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

async function platformValue(key) {
  return (await pool.query("SELECT value FROM platform_settings WHERE key = $1", [key])).rows[0]?.value || null;
}

// Platform-wide switches and limits, then one institution's own switches on top.
export async function meetingSettings(institutionId) {
  await ensureMeetingV2Schema();
  const g = (await platformValue("meetings_features")) || {};
  const limits = { ...LIMIT_DEFAULTS, ...((await platformValue("meetings_limits")) || {}) };
  const features = { ...DEFAULTS };
  for (const k of Object.keys(DEFAULTS)) if (typeof g[k] === "boolean") features[k] = g[k];
  if (institutionId) {
    const own = (await pool.query("SELECT meetings_features FROM institutions WHERE id = $1", [institutionId])).rows[0]?.meetings_features || {};
    for (const k of Object.keys(DEFAULTS)) if (typeof own[k] === "boolean") features[k] = features[k] && own[k]; // an institution can only turn things off
  }
  return { features, limits };
}
export async function featureOn(institutionId, key) {
  return (await meetingSettings(institutionId)).features[key] !== false;
}

export async function setPlatformMeetingSettings({ features, limits }) {
  await ensureMeetingV2Schema();
  if (features) {
    const clean = {};
    for (const k of Object.keys(DEFAULTS)) if (typeof features[k] === "boolean") clean[k] = features[k];
    await pool.query(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES ('meetings_features', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(clean)]);
  }
  if (limits) {
    const n = (v, lo, hi, d) => (Number.isInteger(Number(v)) && Number(v) >= lo && Number(v) <= hi ? Number(v) : d);
    const clean = {
      studentMeetingMinutes: n(limits.studentMeetingMinutes, 15, 180, LIMIT_DEFAULTS.studentMeetingMinutes),
      studentMeetingPeople: n(limits.studentMeetingPeople, 2, 500, LIMIT_DEFAULTS.studentMeetingPeople),
      studentDailyInvites: n(limits.studentDailyInvites, 1, 500, LIMIT_DEFAULTS.studentDailyInvites),
      openFloorUpTo: n(limits.openFloorUpTo, 2, 100, LIMIT_DEFAULTS.openFloorUpTo),
      quietStart: n(limits.quietStart, 0, 23, LIMIT_DEFAULTS.quietStart),
      quietEnd: n(limits.quietEnd, 1, 24, LIMIT_DEFAULTS.quietEnd),
    };
    await pool.query(
      `INSERT INTO platform_settings (key, value, updated_at) VALUES ('meetings_limits', $1, now())
       ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()`, [JSON.stringify(clean)]);
  }
}
export async function setInstitutionMeetingFeatures(institutionId, features) {
  await ensureMeetingV2Schema();
  const clean = {};
  for (const k of Object.keys(DEFAULTS)) if (typeof features?.[k] === "boolean") clean[k] = features[k];
  await pool.query("UPDATE institutions SET meetings_features = $2 WHERE id = $1", [institutionId, Object.keys(clean).length ? JSON.stringify(clean) : null]);
}

// "DUFUHS Staff Meeting" (a staff host, staff only) or "DUFUHS Meeting" (any student involved).
export async function institutionLabel(institutionId) {
  const i = (await pool.query("SELECT id, name, short_name, logo_key FROM institutions WHERE id = $1", [institutionId])).rows[0];
  if (!i) return null;
  return { id: i.id, name: i.name, shortName: i.short_name || "", logoPath: i.logo_key ? `/logo/${i.id}` : null };
}
export function meetingDisplayName(inst, audience) {
  const base = inst ? (inst.shortName || inst.name) : "Varsitor";
  return `${base} ${audience === "staff" ? "Staff Meeting" : "Meeting"}`;
}

// ---------- who is the person ----------
export async function personOf(kind, id) {
  if (kind === "staff") {
    const r = (await pool.query("SELECT id, institution_id, department_id, full_name FROM staff WHERE id = $1", [id])).rows[0];
    return r ? { kind, id: r.id, institutionId: r.institution_id, departmentId: r.department_id, name: r.full_name } : null;
  }
  const r = (await pool.query("SELECT id, institution_id, department_id, full_name, matric_number, current_level, status FROM students WHERE id = $1", [id])).rows[0];
  return r ? { kind, id: r.id, institutionId: r.institution_id, departmentId: r.department_id, name: r.full_name, matric: r.matric_number, level: r.current_level, status: r.status } : null;
}

const INACTIVE_STUDENT = ["graduated", "suspended", "withdrawn", "applicant"];

// Does this staff member teach (coordinate or invigilate) a course this student is on?
export async function teachesStudent(staffId, student) {
  const r = await pool.query(
    `SELECT 1 FROM course_roster cr JOIN courses c ON c.id = cr.course_id
      WHERE c.institution_id = $1 AND cr.matric_number = $2
        AND (c.coordinator_id = $3 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $3))
      LIMIT 1`, [student.institutionId, student.matric, staffId]);
  return r.rowCount > 0;
}

export async function isBlocked(a, b) {
  // either side blocked the other
  const r = await pool.query(
    `SELECT 1 FROM meeting_blocks WHERE (blocker_kind = $1 AND blocker_id = $2 AND blocked_kind = $3 AND blocked_id = $4)
        OR (blocker_kind = $3 AND blocker_id = $4 AND blocked_kind = $1 AND blocked_id = $2) LIMIT 1`, [a.kind, a.id, b.kind, b.id]);
  return r.rowCount > 0;
}

export async function staffPrefFromStudents(staffId) {
  return (await pool.query("SELECT from_students FROM meeting_call_prefs WHERE staff_id = $1", [staffId])).rows[0]?.from_students || "courses";
}

// May `caller` invite `target` (one person)? Returns null when yes, or the reason in plain words.
export async function inviteProblem(caller, target, { safeguards = true } = {}) {
  if (!target) return "Not found.";
  if (String(target.institutionId) !== String(caller.institutionId)) return "Only people of your own institution can be invited.";
  if (target.kind === caller.kind && String(target.id) === String(caller.id)) return "That is you.";
  if (target.kind === "student" && INACTIVE_STUDENT.includes(target.status)) return "This student's account is not active.";
  if (safeguards && (await isBlocked(caller, target))) return "This person can't be invited.";
  if (safeguards && caller.kind === "student" && target.kind === "staff") {
    const pref = await staffPrefFromStudents(target.id);
    if (pref === "off") return `${target.name} does not take calls from students.`;
    if (pref === "courses" && !(await teachesStudent(target.id, caller))) return `${target.name} only takes calls from students on their courses.`;
  }
  return null;
}

// ---------- the directory and groups each person may pick from ----------
// Staff: any staff or student of their institution. Students: any student, and staff one at a time.
export async function searchDirectory(caller, q, kind) {
  const like = `%${String(q || "").trim().replace(/[%_]/g, "")}%`;
  if (String(q || "").trim().length < 2) return [];
  const out = [];
  if (!kind || kind === "staff") {
    const r = await pool.query(
      `SELECT s.id, s.full_name, d.name AS department FROM staff s LEFT JOIN departments d ON d.id = s.department_id
        WHERE s.institution_id = $1 AND (s.full_name ILIKE $2 OR s.email ILIKE $2) ORDER BY s.full_name LIMIT 20`, [caller.institutionId, like]);
    out.push(...r.rows.map((x) => ({ kind: "staff", id: x.id, name: x.full_name, detail: x.department || "Staff" })));
  }
  if (!kind || kind === "student") {
    const r = await pool.query(
      `SELECT s.id, s.full_name, s.matric_number, s.current_level, d.name AS department FROM students s LEFT JOIN departments d ON d.id = s.department_id
        WHERE s.institution_id = $1 AND (s.full_name ILIKE $2 OR s.matric_number ILIKE $2) AND COALESCE(s.status, 'active') <> ALL($3::text[])
        ORDER BY s.full_name LIMIT 20`, [caller.institutionId, like, INACTIVE_STUDENT]);
    out.push(...r.rows.map((x) => ({ kind: "student", id: x.id, name: x.full_name, detail: [x.matric_number, x.department, x.current_level ? `${x.current_level}L` : ""].filter(Boolean).join(" · ") })));
  }
  return out.filter((p) => !(p.kind === caller.kind && String(p.id) === String(caller.id)));
}

// The groups this person may invite at once (students cannot invite staff as a group).
export async function groupsFor(caller) {
  const groups = [];
  if (caller.kind === "staff") {
    if (caller.departmentId) groups.push({ type: "dept_staff", label: "Staff of my department" });
    groups.push({ type: "inst_staff", label: "All staff of my institution", big: true });
    const courses = await pool.query(
      `SELECT c.id, c.code, c.title FROM courses c WHERE c.institution_id = $1 AND (c.coordinator_id = $2
         OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $2)
         OR ($3::uuid IS NOT NULL AND c.department_id = $3)) ORDER BY c.code LIMIT 200`, [caller.institutionId, caller.id, caller.departmentId || null]);
    for (const c of courses.rows) groups.push({ type: "course", courseId: c.id, label: `Students on ${c.code}${c.title ? ` (${c.title})` : ""}` });
    if (caller.departmentId) {
      groups.push({ type: "dept_students", label: "Students of my department (all levels)" });
      const lv = await pool.query("SELECT DISTINCT current_level FROM students WHERE department_id = $1 AND current_level IS NOT NULL ORDER BY 1", [caller.departmentId]);
      for (const l of lv.rows) groups.push({ type: "dept_students", level: l.current_level, label: `Students of my department, ${l.current_level} level` });
    }
    groups.push({ type: "inst_students", label: "All students of my institution", big: true });
  } else {
    const courses = await pool.query(
      `SELECT DISTINCT c.id, c.code, c.title FROM course_roster cr JOIN courses c ON c.id = cr.course_id
        WHERE c.institution_id = $1 AND cr.matric_number = $2 ORDER BY c.code LIMIT 100`, [caller.institutionId, caller.matric]);
    for (const c of courses.rows) groups.push({ type: "course", courseId: c.id, label: `Classmates on ${c.code}${c.title ? ` (${c.title})` : ""}` });
    if (caller.departmentId) {
      groups.push({ type: "dept_students", label: "Students of my department (all levels)" });
      if (caller.level) groups.push({ type: "dept_students", level: caller.level, label: `Students of my department, ${caller.level} level` });
    }
  }
  return groups;
}

// Everyone in a group, as [{kind, id}], checked against what this caller may pick.
export async function expandGroup(caller, g) {
  const t = g?.type;
  const inst = caller.institutionId;
  if (caller.kind === "staff") {
    if (t === "dept_staff" && caller.departmentId) return (await pool.query("SELECT id FROM staff WHERE department_id = $1 AND institution_id = $2", [caller.departmentId, inst])).rows.map((r) => ({ kind: "staff", id: r.id }));
    if (t === "inst_staff") return (await pool.query("SELECT id FROM staff WHERE institution_id = $1", [inst])).rows.map((r) => ({ kind: "staff", id: r.id }));
    if (t === "inst_students") return (await pool.query("SELECT id FROM students WHERE institution_id = $1 AND COALESCE(status, 'active') <> ALL($2::text[])", [inst, INACTIVE_STUDENT])).rows.map((r) => ({ kind: "student", id: r.id }));
  }
  if (t === "dept_students" && caller.departmentId) {
    const r = await pool.query(
      `SELECT id FROM students WHERE department_id = $1 AND institution_id = $2 AND COALESCE(status, 'active') <> ALL($3::text[])
         AND ($4::int IS NULL OR current_level = $4)`, [caller.departmentId, inst, INACTIVE_STUDENT, g.level ? Number(g.level) : null]);
    return r.rows.map((x) => ({ kind: "student", id: x.id }));
  }
  if (t === "course" && g.courseId) {
    const allowed = (await groupsFor(caller)).some((x) => x.type === "course" && String(x.courseId) === String(g.courseId));
    if (!allowed) return [];
    const r = await pool.query(
      `SELECT s.id FROM course_roster cr JOIN courses c ON c.id = cr.course_id
         JOIN students s ON s.institution_id = c.institution_id AND s.matric_number = cr.matric_number
        WHERE cr.course_id = $1 AND c.institution_id = $2 AND COALESCE(s.status, 'active') <> ALL($3::text[])`, [g.courseId, inst, INACTIVE_STUDENT]);
    return r.rows.map((x) => ({ kind: "student", id: x.id }));
  }
  return [];
}

// How many people a student has invited today (the daily limit).
export async function invitesToday(caller) {
  return Number((await pool.query(
    "SELECT count(*)::int AS n FROM meeting_invites WHERE invited_by_kind = $1 AND invited_by_id = $2 AND created_at > now() - interval '1 day'",
    [caller.kind, caller.id])).rows[0].n);
}
