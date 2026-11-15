// Meetings v2, stage A2 (2026-11-15): ringing (Accept / Decline / missed / busy / Ring again), invite reminders,
// quiet hours for student-to-staff calls, and the field-test log (platform admin only). Rules: lib/meetingRings.js.
// Mounted early in index.js (two routes here are reached without a Varsitor sign-in: the Decline button on a phone
// notification, and the test log, which a meeting's own room key proves).
import express, { Router } from "express";
import { TokenVerifier } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { requireStaff, requireStudent, requirePlatformAdmin } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { meetingConfig, ensureMeetingTables, openMeeting, meetingView, meetingRoomName } from "./meetings.js";
import { meetingSettings } from "../lib/meetingRules.js";
import { ringPeople, ringsFor, setBusy, answerRing, declineSig, testLog, settleRings, startMeetingSweep, TEST_LOG_DAYS } from "../lib/meetingRings.js";

export const meetingsA2Router = Router();
startMeetingSweep();

const UUID = /^[0-9a-f-]{36}$/i;
const meOf = (req) => (req.staff ? { kind: "staff", id: req.staff.staffId, institutionId: req.staff.institutionId } : { kind: "student", id: req.student.studentId, institutionId: req.student.institutionId });
const isHost = (m, me) => m && (m.host_kind || "staff") === me.kind && String(m.host_id) === String(me.id);

for (const who of ["staff", "student"]) {
  const auth = who === "staff" ? requireStaff : requireStudent;

  // Asked every few seconds by an open Varsitor page (and at once when a call notification arrives).
  // busy=1: this page is in a lecture, an exam or a meeting, so the person is not rung.
  meetingsA2Router.get(`/${who}/meeting-rings`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const me = meOf(req);
    await setBusy(me.kind, me.id, req.query.busy === "1");
    res.json(await ringsFor(me.kind, me.id));
  }));

  meetingsA2Router.post(`/${who}/meeting-rings/:code/answer`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const me = meOf(req);
    const m = await openMeeting(req.params.code);
    if (!m) return res.status(404).json({ error: "This meeting link is not right." });
    const answer = String(req.body?.answer || "");
    if (!["accept", "decline", "busy", "seen"].includes(answer)) return res.status(400).json({ error: "Choose accept or decline." });
    if (answer === "accept" && m.ended_at) {
      await answerRing(m, me.kind, me.id, "seen");
      return res.status(410).json({ error: "This meeting has ended." });
    }
    const ok = await answerRing(m, me.kind, me.id, answer);
    if (!ok && answer !== "busy") return res.status(404).json({ error: "You were not invited to this meeting." });
    res.json({ ok: true, code: m.code });
  }));

  // The host rings again: one person ({kind, id}) or everyone who has not joined.
  meetingsA2Router.post(`/${who}/meetings/:code/ring`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const me = meOf(req);
    const m = await openMeeting(req.params.code);
    if (!isHost(m, me)) return res.status(403).json({ error: "Only the person who started the meeting can ring people." });
    if (m.ended_at) return res.status(410).json({ error: "This meeting has ended." });
    if (m.scheduled_at && !m.begun_at) return res.status(409).json({ error: "Start the meeting first. Invited people are rung when it starts." });
    if (!(await meetingSettings(m.institution_id)).features.ringing) return res.status(403).json({ error: "Ringing is switched off at your institution." });
    const one = ["staff", "student"].includes(req.body?.kind) && UUID.test(String(req.body?.id)) ? [{ kind: req.body.kind, id: String(req.body.id) }] : null;
    res.json(await ringPeople(m, one, { again: true }));
  }));

  // The host switches the field-test log on or off for this meeting.
  meetingsA2Router.post(`/${who}/meetings/:code/test-log`, auth, ah(async (req, res) => {
    await ensureMeetingTables();
    const me = meOf(req);
    const m = await openMeeting(req.params.code);
    if (!isHost(m, me)) return res.status(403).json({ error: "Only the person who started the meeting can change this." });
    const on = req.body?.on === true && (await meetingSettings(m.institution_id)).features.testLog;
    await pool.query("UPDATE staff_meetings SET test_log = $2 WHERE id = $1", [m.id, on]);
    res.json(meetingView(await openMeeting(m.code)));
  }));
}

// Decline straight from the phone notification (no page is opened). The link is signed for one person and meeting.
meetingsA2Router.post(
  "/meeting-rings/decline",
  rateLimit({ name: "meeting-decline", max: 120, minutes: 10 }),
  ah(async (req, res) => {
    const { m: mid, k, u, s } = req.query;
    if (!UUID.test(String(mid)) || !["staff", "student"].includes(k) || !UUID.test(String(u)) || String(s) !== declineSig(mid, k, u)) return res.status(403).json({ error: "This link is not right." });
    await ensureMeetingTables();
    const m = (await pool.query("SELECT * FROM staff_meetings WHERE id = $1", [mid])).rows[0];
    if (m) await answerRing(m, k, u, "decline");
    res.json({ ok: true });
  })
);

// ---------- field-test log ----------
// Sent by people in the meeting every 20 seconds (and once more when they leave, as plain text so the browser
// can send it while the page closes). The room key proves who they are.
meetingsA2Router.post(
  "/meetings/:code/test-log",
  rateLimit({ name: "meeting-testlog", max: 1200, minutes: 10, who: (r) => r.params.code }),
  express.text({ type: "text/plain", limit: "64kb" }),
  ah(async (req, res) => {
    let body = req.body;
    if (typeof body === "string") {
      try { body = JSON.parse(body); } catch { body = {}; }
    }
    const cfg = meetingConfig();
    const rt = req.headers["x-room-token"] || body?.token;
    if (!cfg || !rt) return res.status(401).json({ error: "Not in this meeting." });
    let claims;
    try {
      claims = await new TokenVerifier(cfg.key, cfg.secret).verify(String(rt));
    } catch {
      return res.status(401).json({ error: "Your meeting session has expired." });
    }
    await ensureMeetingTables();
    const m = await openMeeting(req.params.code);
    if (!m || claims.video?.room !== meetingRoomName(m.id)) return res.status(403).json({ error: "Not in this meeting." });
    if (!m.test_log) return res.json({ ok: true, off: true });
    const events = Array.isArray(body?.events) ? body.events.slice(0, 40) : [];
    for (const e of events) {
      const kind = String(e?.kind || "").replace(/[^a-z_]/g, "").slice(0, 30);
      if (!kind) continue;
      await testLog(m, String(claims.sub || "?"), claims.name || null, kind, e.data && typeof e.data === "object" ? e.data : null, Number(e.at) || null);
    }
    res.json({ ok: true });
  })
);

// Platform admin: meetings with a test log in the last 14 days, and one meeting's rows.
meetingsA2Router.get("/platform-admin/meetings-test-log", requireStaff, requirePlatformAdmin, ah(async (_req, res) => {
  await ensureMeetingTables();
  const r = await pool.query(
    `SELECT m.code, m.title, m.host_kind, i.short_name, i.name AS institution, COALESCE(s.full_name, st.full_name) AS host,
            count(l.id)::int AS rows, count(DISTINCT l.who)::int AS people, min(l.at) AS first, max(l.at) AS last
       FROM meeting_test_log l
       JOIN staff_meetings m ON m.id = l.meeting_id
       LEFT JOIN institutions i ON i.id = m.institution_id
       LEFT JOIN staff s ON m.host_kind = 'staff' AND s.id = m.host_id
       LEFT JOIN students st ON m.host_kind = 'student' AND st.id = m.host_id
      WHERE l.at > now() - make_interval(days => $1)
      GROUP BY m.id, i.id, s.full_name, st.full_name ORDER BY max(l.at) DESC LIMIT 200`,
    [TEST_LOG_DAYS]
  );
  res.json({ days: TEST_LOG_DAYS, meetings: r.rows });
}));
meetingsA2Router.get("/platform-admin/meetings-test-log/:code", requireStaff, requirePlatformAdmin, ah(async (req, res) => {
  await ensureMeetingTables();
  const m = await openMeeting(req.params.code);
  if (!m) return res.status(404).json({ error: "Meeting not found." });
  await settleRings({ meetingId: m.id });
  const r = await pool.query("SELECT at, who, name, kind, data FROM meeting_test_log WHERE meeting_id = $1 ORDER BY at, id LIMIT 5000", [m.id]);
  // A short summary per person: worst round trip, most packets lost, how often they reconnected.
  const per = new Map();
  for (const x of r.rows) {
    const p = per.get(x.who) || { who: x.who, name: x.name, events: 0, reconnects: 0, maxRttMs: 0, maxLossPct: 0, worstQuality: "", switches: 0, routes: [] };
    if (x.name) p.name = x.name;
    p.events += 1;
    if (x.kind === "reconnecting") p.reconnects += 1;
    if (x.kind === "net_mode") p.switches += 1; // stage C: automatic low-data switches
    const d = x.data || {};
    if (d.route && !p.routes.includes(d.route)) p.routes.push(d.route);
    if (Number(d.rttMs) > p.maxRttMs) p.maxRttMs = Number(d.rttMs);
    if (Number(d.lossPct) > p.maxLossPct) p.maxLossPct = Number(d.lossPct);
    const rank = { lost: 0, poor: 1, good: 2, excellent: 3 };
    if (d.quality in rank && (!(p.worstQuality in rank) || rank[d.quality] < rank[p.worstQuality])) p.worstQuality = d.quality;
    per.set(x.who, p);
  }
  res.json({ meeting: { code: m.code, title: m.title, startedAt: m.begun_at || m.created_at, endedAt: m.ended_at }, people: [...per.values()], rows: r.rows });
}));
