// Meetings v2, stage A1 (2026-11-15). Students can start meetings; hosts invite people (one by one or as a group)
// within one institution; staff choose whether students may call them; anyone can block a caller; the platform admin
// switches each part on or off (off = meetings as before). Rules are in lib/meetingRules.js.
import { Router } from "express";
import { RoomServiceClient } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import {
  meetingConfig, ensureMeetingTables, openMeeting, mintMeetingKey, meetingView, armMeetingStop, meetingIsPending, meetingOverdue,
  endMeeting, newMeetingCode, meetingRoomName, hostIdentityOf,
} from "./meetings.js";
import {
  FEATURES, meetingSettings, featureOn, setPlatformMeetingSettings, setInstitutionMeetingFeatures, institutionLabel,
  personOf, inviteProblem, searchDirectory, groupsFor, expandGroup, invitesToday, staffPrefFromStudents,
} from "../lib/meetingRules.js";
import { ringPeople, settleRings } from "../lib/meetingRings.js";

export const meetingsV2Router = Router();
const MAX_INVITES = 2000;

const callerFrom = async (req) => (req.staff ? personOf("staff", req.staff.staffId) : personOf("student", req.student.studentId));
const isHost = (m, caller) => m && (m.host_kind || "staff") === caller.kind && String(m.host_id) === String(caller.id);

// ---------- students start and join meetings ----------
meetingsV2Router.post("/student/meetings", requireStudent, ah(async (req, res) => {
  const cfg = meetingConfig();
  if (!cfg) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
  await ensureMeetingTables();
  const { features, limits } = await meetingSettings(req.student.institutionId);
  if (!features.studentMeetings) return res.status(403).json({ error: "Student meetings are not open at your institution yet." });
  const me = await personOf("student", req.student.studentId);
  if (!me || ["graduated", "suspended", "withdrawn", "applicant"].includes(me.status)) return res.status(403).json({ error: "Your account can't start meetings." });
  const when = req.body?.scheduledAt ? new Date(req.body.scheduledAt) : null;
  if (req.body?.scheduledAt && (!when || Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 5 * 60000 || when.getTime() > Date.now() + 90 * 86400000))
    return res.status(400).json({ error: "Please choose a date and time in the future (within 90 days)." });
  if (!when) {
    const open = (await pool.query("SELECT code FROM staff_meetings WHERE host_kind = 'student' AND host_id = $1 AND ended_at IS NULL AND (scheduled_at IS NULL OR begun_at IS NOT NULL) ORDER BY created_at DESC LIMIT 1", [me.id])).rows[0];
    if (open) {
      const still = await openMeeting(open.code);
      if (still && !still.ended_at) { armMeetingStop(still); return res.json(meetingView(still)); }
    }
  } else {
    const n = Number((await pool.query("SELECT count(*) FROM staff_meetings WHERE host_kind = 'student' AND host_id = $1 AND ended_at IS NULL AND scheduled_at IS NOT NULL AND begun_at IS NULL", [me.id])).rows[0].count);
    if (n >= 5) return res.status(400).json({ error: "You already have 5 planned meetings. Cancel one first." });
  }
  const title = String(req.body?.title || "").replace(/\s+/g, " ").trim().slice(0, 120) || "Meeting";
  const openFloor = false; // everyone joins muted (owner's choice, 2026-11-15: open floor removed)
  const testLog = req.body?.testLog === true && features.testLog; // stage A2
  for (let i = 0; i < 5; i++) {
    try {
      const m = (await pool.query(
        `INSERT INTO staff_meetings (code, institution_id, host_id, host_kind, audience, title, guests_ok, max_minutes, inst_only, approval, scheduled_at, open_floor, test_log)
         VALUES ($1,$2,$3,'student','mixed',$4,false,$5,true,false,$6,$7,$8) RETURNING *`,
        [newMeetingCode(), me.institutionId, me.id, title, limits.studentMeetingMinutes, when, openFloor, testLog])).rows[0];
      // The room holds at most the student limit (staff meetings have no such cap).
      await new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).createRoom({ name: meetingRoomName(m.id), maxParticipants: limits.studentMeetingPeople, emptyTimeout: 900 }).catch(() => {});
      m.inst = await institutionLabel(m.institution_id).catch(() => null);
      if (!when) armMeetingStop(m);
      return res.json(meetingView(m));
    } catch (e) {
      if (e.code !== "23505") throw e;
    }
  }
  res.status(500).json({ error: "Could not start the meeting. Please try again." });
}));

// My meetings (I host) and meetings I'm invited to.
meetingsV2Router.get("/student/meetings", requireStudent, ah(async (req, res) => {
  await ensureMeetingTables();
  const { features } = await meetingSettings(req.student.institutionId);
  const r = await pool.query(
    `SELECT m.*, COALESCE(s.full_name, st.full_name) AS host_name,
            (m.host_kind = 'student' AND m.host_id = $2) AS mine
       FROM staff_meetings m
       LEFT JOIN staff s ON m.host_kind = 'staff' AND s.id = m.host_id
       LEFT JOIN students st ON m.host_kind = 'student' AND st.id = m.host_id
      WHERE m.institution_id = $1 AND m.ended_at IS NULL
        AND ((m.host_kind = 'student' AND m.host_id = $2)
             OR EXISTS (SELECT 1 FROM meeting_invites i WHERE i.meeting_id = m.id AND i.user_kind = 'student' AND i.user_id = $2))
      ORDER BY m.created_at DESC LIMIT 50`, [req.student.institutionId, req.student.studentId]);
  const inst = await institutionLabel(req.student.institutionId).catch(() => null);
  const live = [];
  const upcoming = [];
  for (const m of r.rows) {
    if (meetingOverdue(m)) { await endMeeting(m).catch(() => {}); continue; }
    m.inst = inst;
    (meetingIsPending(m) ? upcoming : live).push(meetingView(m, { host: m.host_name, mine: !!m.mine }));
  }
  upcoming.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
  res.json({ meetings: live, upcoming, canStart: features.studentMeetings, invites: features.invites, ringing: features.ringing, testLog: features.testLog });
}));

meetingsV2Router.post("/student/meetings/:code/join", requireStudent, ah(async (req, res) => {
  const cfg = meetingConfig();
  if (!cfg) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
  await ensureMeetingTables();
  const m = await openMeeting(req.params.code);
  if (!m) return res.status(404).json({ error: "This meeting link is not right." });
  if (m.ended_at) return res.status(410).json({ error: "This meeting has ended." });
  if (String(m.institution_id) !== String(req.student.institutionId)) return res.status(403).json({ error: "This meeting is for another institution." });
  const me = await personOf("student", req.student.studentId);
  const host = m.host_kind === "student" && String(m.host_id) === String(me.id);
  const invited = (await pool.query("SELECT 1 FROM meeting_invites WHERE meeting_id = $1 AND user_kind = 'student' AND user_id = $2", [m.id, me.id])).rowCount > 0;
  if (!host && !invited && m.audience === "staff") return res.status(403).json({ error: "This is a staff meeting." });
  if (!host && !invited) return res.status(403).json({ error: "You were not invited to this meeting." });
  const identity = `student-${me.id}`;
  if (!host && (await pool.query("SELECT 1 FROM staff_meeting_requests WHERE meeting_id = $1 AND identity = $2 AND status = 'denied' LIMIT 1", [m.id, identity]).catch(() => ({ rowCount: 0 }))).rowCount)
    return res.status(403).json({ error: "The host removed you from this meeting." });
  if (meetingIsPending(m)) {
    if (!host) return res.status(409).json({ error: `The host has not started this meeting yet. It is planned for ${new Date(m.scheduled_at).toUTCString()}. Please try again then.` });
    m.begun_at = (await pool.query("UPDATE staff_meetings SET begun_at = now() WHERE id = $1 RETURNING begun_at", [m.id])).rows[0].begun_at;
    ringPeople(m).catch((e) => console.error("Meeting ring:", e.message)); // stage A2: a planned meeting started, so invited people are rung
  }
  if (invited) await pool.query("UPDATE meeting_invites SET status = 'joined', ring_status = CASE WHEN ring_status = 'ringing' THEN 'accepted' ELSE ring_status END WHERE meeting_id = $1 AND user_kind = 'student' AND user_id = $2", [m.id, me.id]).catch(() => {});
  const token = await mintMeetingKey(cfg, { meeting: m, identity, name: me.name || "Student", host });
  if (host) armMeetingStop(m);
  res.json({ url: cfg.url, token, meeting: meetingView(m), host });
}));

// Cancel a meeting I planned (or end one I started) as a student host, from my meetings list.
meetingsV2Router.post("/student/meetings/:code/cancel", requireStudent, ah(async (req, res) => {
  await ensureMeetingTables();
  const m = await openMeeting(req.params.code);
  if (!m || m.host_kind !== "student" || String(m.host_id) !== String(req.student.studentId)) return res.status(403).json({ error: "Only the student who started the meeting can cancel it." });
  if (!m.ended_at) await endMeeting(m);
  res.json({ ok: true });
}));

// ---------- invites (host only) ----------
async function hostMeeting(req, res) {
  await ensureMeetingTables();
  const caller = await callerFrom(req);
  const m = await openMeeting(req.params.code);
  if (!m || !caller || !isHost(m, caller)) { res.status(403).json({ error: "Only the person who started the meeting can invite people." }); return null; }
  if (m.ended_at && !m.is_room) { res.status(410).json({ error: "This meeting has ended." }); return null; }
  return { m, caller };
}

async function listInvites(m) {
  await settleRings({ meetingId: m.id }); // stage A2: unanswered rings become "missed"
  const r = await pool.query(
    `SELECT i.user_kind, i.user_id, i.status, i.ring_status, i.created_at, COALESCE(s.full_name, st.full_name) AS name,
            COALESCE(d1.name, d2.name) AS department, st.matric_number
       FROM meeting_invites i
       LEFT JOIN staff s ON i.user_kind = 'staff' AND s.id = i.user_id
       LEFT JOIN students st ON i.user_kind = 'student' AND st.id = i.user_id
       LEFT JOIN departments d1 ON d1.id = s.department_id
       LEFT JOIN departments d2 ON d2.id = st.department_id
      WHERE i.meeting_id = $1 ORDER BY i.created_at, name LIMIT 3000`, [m.id]);
  return r.rows.map((x) => ({ kind: x.user_kind, id: x.user_id, name: x.name || "-", detail: [x.matric_number, x.department].filter(Boolean).join(" · "), status: x.status, ring: x.ring_status || null }));
}

for (const who of ["staff", "student"]) {
  const auth = who === "staff" ? requireStaff : requireStudent;

  meetingsV2Router.get(`/${who}/meetings/:code/invites`, auth, ah(async (req, res) => {
    const h = await hostMeeting(req, res);
    if (!h) return;
    res.json({ invites: await listInvites(h.m), groups: await groupsFor(h.caller) });
  }));

  // Body: { people: [{kind, id}], groups: [{type, courseId?, level?}], dryRun }. dryRun answers how many would be invited.
  meetingsV2Router.post(`/${who}/meetings/:code/invites`, auth, ah(async (req, res) => {
    const h = await hostMeeting(req, res);
    if (!h) return;
    const { m, caller } = h;
    const { features, limits } = await meetingSettings(caller.institutionId);
    if (!features.invites) return res.status(403).json({ error: "Inviting people is switched off at your institution." });
    const safeguards = features.studentSafeguards;
    const people = Array.isArray(req.body?.people) ? req.body.people.slice(0, 200) : [];
    const groups = Array.isArray(req.body?.groups) ? req.body.groups.slice(0, 20) : [];
    if (caller.kind === "student" && people.filter((p) => p?.kind === "staff").length > 1) return res.status(400).json({ error: "Invite staff one at a time." });
    if (caller.kind === "student" && groups.some((g) => !["course", "dept_students"].includes(g?.type))) return res.status(400).json({ error: "Students can invite classmates and department groups only." });

    const wanted = new Map();
    for (const p of people) if (["staff", "student"].includes(p?.kind) && /^[0-9a-f-]{36}$/i.test(String(p.id))) wanted.set(`${p.kind}:${p.id}`, { kind: p.kind, id: String(p.id) });
    for (const g of groups) for (const p of await expandGroup(caller, g)) wanted.set(`${p.kind}:${p.id}`, p);
    wanted.delete(`${caller.kind}:${caller.id}`);
    const already = new Set((await pool.query("SELECT user_kind || ':' || user_id AS k FROM meeting_invites WHERE meeting_id = $1", [m.id])).rows.map((r) => r.k));
    for (const k of already) wanted.delete(k);
    if (wanted.size > MAX_INVITES) return res.status(400).json({ error: `That is ${wanted.size} people. Invite at most ${MAX_INVITES} at a time.` });

    // Blocks (either way) apply to everyone, checked in one query; each single person is also checked against the rules
    // (groups are already limited to what the caller may pick).
    const problems = [];
    if (safeguards && wanted.size) {
      const blocked = await pool.query(
        `SELECT blocked_kind AS k, blocked_id AS id FROM meeting_blocks WHERE blocker_kind = $1 AND blocker_id = $2
         UNION SELECT blocker_kind, blocker_id FROM meeting_blocks WHERE blocked_kind = $1 AND blocked_id = $2`, [caller.kind, caller.id]);
      for (const b of blocked.rows) if (wanted.delete(`${b.k}:${b.id}`)) problems.push({ name: "Someone", reason: "This person can't be invited." });
    }
    const singles = new Set(people.map((p) => `${p?.kind}:${p?.id}`));
    for (const [k, p] of [...wanted]) {
      if (!singles.has(k)) continue;
      const target = await personOf(p.kind, p.id);
      const why = await inviteProblem(caller, target, { safeguards });
      if (why) { problems.push({ name: target?.name || "Someone", reason: why }); wanted.delete(k); }
    }
    if (m.host_kind === "student") {
      const room = limits.studentMeetingPeople - 1 - already.size;
      if (wanted.size > room) return res.status(400).json({ error: `A student meeting holds up to ${limits.studentMeetingPeople} people. You can invite ${Math.max(0, room)} more.` });
    }
    if (caller.kind === "student" && safeguards) {
      const left = limits.studentDailyInvites - (await invitesToday(caller));
      if (wanted.size > left) return res.status(400).json({ error: `You can invite up to ${limits.studentDailyInvites} people a day. You have ${Math.max(0, left)} left today.` });
    }
    if (req.body?.dryRun) return res.json({ count: wanted.size, problems });
    for (const p of wanted.values()) {
      await pool.query(
        `INSERT INTO meeting_invites (meeting_id, user_kind, user_id, invited_by_kind, invited_by_id) VALUES ($1,$2,$3,$4,$5) ON CONFLICT DO NOTHING`,
        [m.id, p.kind, p.id, caller.kind, caller.id]);
    }
    // Any student invited: it becomes a "Meeting" rather than a "Staff Meeting", and stays so.
    if ([...wanted.values()].some((p) => p.kind === "student") && m.audience !== "mixed") await pool.query("UPDATE staff_meetings SET audience = 'mixed' WHERE id = $1", [m.id]);
    const fresh = await openMeeting(m.code);
    // Stage A2: if the meeting is already running, the people just invited are rung now (planned meetings ring at the start).
    const rung = await ringPeople(fresh, [...wanted.values()]).catch((e) => { console.error("Meeting ring:", e.message); return null; });
    res.json({ added: wanted.size, problems, rung, invites: await listInvites(m), meeting: meetingView(fresh) });
  }));

  meetingsV2Router.delete(`/${who}/meetings/:code/invites/:kind/:id`, auth, ah(async (req, res) => {
    const h = await hostMeeting(req, res);
    if (!h) return;
    await pool.query("DELETE FROM meeting_invites WHERE meeting_id = $1 AND user_kind = $2 AND user_id = $3", [h.m.id, String(req.params.kind), String(req.params.id)]).catch(() => {});
    res.json({ invites: await listInvites(h.m) });
  }));

  // People this person may invite, by name, email or matric number.
  meetingsV2Router.get(`/${who}/meetings-directory`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const caller = await callerFrom(req);
    if (!caller) return res.json({ people: [] });
    const kind = ["staff", "student"].includes(req.query.kind) ? req.query.kind : null;
    res.json({ people: await searchDirectory(caller, req.query.q, kind) });
  }));

  // Blocking: the other person can no longer invite me (and I can't invite them).
  meetingsV2Router.get(`/${who}/meeting-blocks`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const caller = await callerFrom(req);
    const r = await pool.query(
      `SELECT b.blocked_kind, b.blocked_id, b.created_at, COALESCE(s.full_name, st.full_name) AS name FROM meeting_blocks b
         LEFT JOIN staff s ON b.blocked_kind = 'staff' AND s.id = b.blocked_id
         LEFT JOIN students st ON b.blocked_kind = 'student' AND st.id = b.blocked_id
        WHERE b.blocker_kind = $1 AND b.blocker_id = $2 ORDER BY b.created_at DESC`, [caller.kind, caller.id]);
    res.json({ blocks: r.rows.map((x) => ({ kind: x.blocked_kind, id: x.blocked_id, name: x.name || "-", at: x.created_at })) });
  }));
  meetingsV2Router.post(`/${who}/meeting-blocks`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const caller = await callerFrom(req);
    const target = ["staff", "student"].includes(req.body?.kind) && /^[0-9a-f-]{36}$/i.test(String(req.body?.id)) ? await personOf(req.body.kind, req.body.id) : null;
    if (!target || String(target.institutionId) !== String(caller.institutionId)) return res.status(404).json({ error: "Person not found." });
    const on = req.body?.block !== false;
    if (on) await pool.query("INSERT INTO meeting_blocks (blocker_kind, blocker_id, blocked_kind, blocked_id) VALUES ($1,$2,$3,$4) ON CONFLICT DO NOTHING", [caller.kind, caller.id, target.kind, target.id]);
    else await pool.query("DELETE FROM meeting_blocks WHERE blocker_kind = $1 AND blocker_id = $2 AND blocked_kind = $3 AND blocked_id = $4", [caller.kind, caller.id, target.kind, target.id]);
    res.json({ ok: true, blocked: on });
  }));
}

// ---------- staff: calls from students ----------
meetingsV2Router.get("/staff/meeting-prefs", requireStaff, ah(async (req, res) => {
  await ensureMeetingTables();
  const { features } = await meetingSettings(req.staff.institutionId);
  res.json({ fromStudents: await staffPrefFromStudents(req.staff.staffId), safeguards: features.studentSafeguards, studentMeetings: features.studentMeetings, invites: features.invites, openFloor: features.openFloor, ringing: features.ringing, testLog: features.testLog });
}));
meetingsV2Router.put("/staff/meeting-prefs", requireStaff, ah(async (req, res) => {
  await ensureMeetingTables();
  const v = ["on", "courses", "off"].includes(req.body?.fromStudents) ? req.body.fromStudents : null;
  if (!v) return res.status(400).json({ error: "Choose on, courses or off." });
  await pool.query(
    `INSERT INTO meeting_call_prefs (staff_id, from_students, updated_at) VALUES ($1,$2,now())
     ON CONFLICT (staff_id) DO UPDATE SET from_students = EXCLUDED.from_students, updated_at = now()`, [req.staff.staffId, v]);
  res.json({ fromStudents: v });
}));

// HOD: blocks involving staff or students of my department.
meetingsV2Router.get("/staff/meeting-blocks/department", requireStaff, ah(async (req, res) => {
  await ensureMeetingTables();
  const d = (await pool.query("SELECT id, name FROM departments WHERE head_staff_id = $1 AND institution_id = $2", [req.staff.staffId, req.staff.institutionId])).rows[0];
  if (!d) return res.status(403).json({ error: "Only an HOD can see this." });
  const r = await pool.query(
    `SELECT b.*, COALESCE(s1.full_name, t1.full_name) AS blocker_name, COALESCE(s2.full_name, t2.full_name) AS blocked_name
       FROM meeting_blocks b
       LEFT JOIN staff s1 ON b.blocker_kind = 'staff' AND s1.id = b.blocker_id
       LEFT JOIN students t1 ON b.blocker_kind = 'student' AND t1.id = b.blocker_id
       LEFT JOIN staff s2 ON b.blocked_kind = 'staff' AND s2.id = b.blocked_id
       LEFT JOIN students t2 ON b.blocked_kind = 'student' AND t2.id = b.blocked_id
      WHERE COALESCE(s1.department_id, t1.department_id) = $1 OR COALESCE(s2.department_id, t2.department_id) = $1
      ORDER BY b.created_at DESC LIMIT 500`, [d.id]);
  res.json({ department: d.name, blocks: r.rows.map((x) => ({ blocker: x.blocker_name, blockerKind: x.blocker_kind, blocked: x.blocked_name, blockedKind: x.blocked_kind, at: x.created_at })) });
}));

// ---------- platform admin: switches and limits ----------
meetingsV2Router.get("/platform-admin/meetings-settings", requireStaff, requirePlatformAdmin, ah(async (_req, res) => {
  await ensureMeetingTables();
  const g = await meetingSettings(null);
  const inst = (await pool.query("SELECT id, name, short_name, meetings_features FROM institutions ORDER BY name")).rows;
  res.json({ labels: FEATURES, features: g.features, limits: g.limits, institutions: inst.map((i) => ({ id: i.id, name: i.name, shortName: i.short_name || "", own: i.meetings_features || {} })) });
}));
meetingsV2Router.put("/platform-admin/meetings-settings", requireStaff, requirePlatformAdmin, ah(async (req, res) => {
  await setPlatformMeetingSettings({ features: req.body?.features, limits: req.body?.limits });
  const g = await meetingSettings(null);
  res.json({ features: g.features, limits: g.limits });
}));
meetingsV2Router.put("/platform-admin/meetings-settings/:iid", requireStaff, requirePlatformAdmin, ah(async (req, res) => {
  if (!/^[0-9a-f-]{36}$/i.test(req.params.iid)) return res.status(404).json({ error: "Institution not found." });
  await setInstitutionMeetingFeatures(req.params.iid, req.body?.features || {});
  res.json({ ok: true, effective: (await meetingSettings(req.params.iid)).features });
}));

export { hostIdentityOf };
