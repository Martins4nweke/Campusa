// Meet-style live lectures on LiveKit (two-way audio, self mute, mute-all,
// remove, end, chat; raise hand and data saver live in the client page). This is a NEW mode that sits beside the
// original peer-to-peer lecture room; nothing here changes that room.
//
// Everyone sends ONE stream to LiveKit's media server, which forwards it
// to the others - so the lecturer's connection is no longer shared across
// every student. Chat travels over LiveKit's own data channel, which is
// never stored anywhere, so it disappears when the lecture ends.
//
// Needs LIVEKIT_URL, LIVEKIT_API_KEY and LIVEKIT_API_SECRET in the
// server's environment (read at request time, never sent to the browser).

import { Router } from "express";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadOwnLecture, loadAccessibleLecture } from "../lib/courseAccess.js";

export const livekitRouter = Router();

function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret, httpUrl: url.replace(/^wss:/, "https:").replace(/^ws:/, "http:") };
}

const roomName = (lectureId) => `lecture-${lectureId}`;

function notConfigured(res) {
  return res.status(503).json({ error: "Live video isn't set up on the server yet." });
}

// role: "lecturer" (can speak, can manage the room), "moderator" (a staff
// member who can see/hear and chat, but not speak), "student" (can speak
// when they unmute themselves).
async function mintToken(cfg, { identity, name, lectureId, role }) {
  const at = new AccessToken(cfg.key, cfg.secret, {
    identity,
    name,
    ttl: "8h",
    metadata: JSON.stringify({ role }),
  });
  at.addGrant({
    room: roomName(lectureId),
    roomJoin: true,
    canPublish: role !== "moderator",
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: role === "lecturer",
  });
  return at.toJwt(); // a string in older SDK versions, a promise in newer ones - awaited by callers
}

function lectureSummary(lecture) {
  return { id: lecture.id, title: lecture.title, code: lecture.code };
}

// Staff: the lecturer who created the lecture joins as "lecturer"; any
// other staff member with access to the course joins as "moderator".
livekitRouter.post(
  "/staff/lectures/:id/livekit-token",
  requireStaff,
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return notConfigured(res);

    let lecture = await loadOwnLecture(req.params.id, req.staff);
    let role = "lecturer";
    if (!lecture) {
      lecture = await loadAccessibleLecture(req.params.id, req.staff);
      role = "moderator";
    }
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    if (lecture.kind !== "live" || lecture.status !== "live") {
      return res.status(409).json({ error: "This lecture isn't live right now." });
    }

    const who = await pool.query("SELECT full_name FROM staff WHERE id = $1", [req.staff.staffId]);
    const name = who.rows[0]?.full_name || "Lecturer";
    const token = await mintToken(cfg, {
      identity: `staff-${req.staff.staffId}`,
      name,
      lectureId: lecture.id,
      role,
    });
    res.json({ url: cfg.url, token, role, lecture: lectureSummary(lecture) });
  })
);

// Student: same trust model as the rest of the student lecture routes -
// the attendance id handed out by /lectures/join is the ticket.
livekitRouter.post(
  "/lectures/attendance/:attendanceId/livekit-token",
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return notConfigured(res);

    const att = await pool.query(
      `SELECT a.student_id, a.lecture_id, s.full_name
       FROM lecture_attendance a JOIN students s ON s.id = a.student_id
       WHERE a.id = $1`,
      [req.params.attendanceId]
    );
    if (att.rowCount === 0) return res.status(404).json({ error: "Not found." });

    const lectureRes = await pool.query(
      "SELECT id, title, code, kind, status FROM lectures WHERE id = $1",
      [att.rows[0].lecture_id]
    );
    const lecture = lectureRes.rows[0];
    if (!lecture || lecture.kind !== "live" || lecture.status !== "live") {
      return res.status(409).json({ error: "This lecture isn't live right now." });
    }

    // Coming (back) into the room means present again - same as /lectures/join.
    await pool.query(
      "UPDATE lecture_attendance SET left_at = NULL WHERE id = $1 AND left_at IS NOT NULL",
      [req.params.attendanceId]
    );

    const token = await mintToken(cfg, {
      identity: `student-${att.rows[0].student_id}`,
      name: att.rows[0].full_name || "Student",
      lectureId: lecture.id,
      role: "student",
    });
    res.json({ url: cfg.url, token, role: "student", lecture: lectureSummary(lecture) });
  })
);

// --- Lecturer-only room controls ---------------------------------------

async function ownLecturerRoom(req, res) {
  const cfg = config();
  if (!cfg) {
    notConfigured(res);
    return null;
  }
  const lecture = await loadOwnLecture(req.params.id, req.staff);
  if (!lecture) {
    res.status(403).json({ error: "Only the lecturer who created this lecture can do that." });
    return null;
  }
  return {
    cfg,
    lecture,
    room: roomName(lecture.id),
    svc: new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret),
  };
}

// Mutes every student's microphone. Students can unmute themselves again,
// exactly like a host muting everyone in Google Meet.
livekitRouter.post(
  "/staff/lectures/:id/livekit/mute-all",
  requireStaff,
  ah(async (req, res) => {
    const ctx = await ownLecturerRoom(req, res);
    if (!ctx) return;
    let muted = 0;
    let participants = [];
    try {
      participants = await ctx.svc.listParticipants(ctx.room);
    } catch {
      return res.json({ muted: 0 });
    }
    for (const p of participants) {
      if (!String(p.identity).startsWith("student-")) continue;
      for (const t of p.tracks || []) {
        const isAudio = t.type === 0 || t.type === "AUDIO";
        if (isAudio && !t.muted) {
          await ctx.svc.mutePublishedTrack(ctx.room, p.identity, t.sid, true);
          muted += 1;
        }
      }
    }
    res.json({ muted });
  })
);

// Removes one student from the room (they can rejoin from their link).
livekitRouter.post(
  "/staff/lectures/:id/livekit/remove",
  requireStaff,
  ah(async (req, res) => {
    const ctx = await ownLecturerRoom(req, res);
    if (!ctx) return;
    const identity = String((req.body || {}).identity || "");
    if (!identity.startsWith("student-")) {
      return res.status(400).json({ error: "Only a student can be removed this way." });
    }
    try {
      await ctx.svc.removeParticipant(ctx.room, identity);
    } catch {
      // Already gone - same outcome the lecturer wanted.
    }
    res.json({ ok: true });
  })
);

// Closes the room for everyone. The page then calls the existing
// "end lecture" route, which saves the lecture as ended, deletes the old
// chat table rows and starts the quiz generation.
livekitRouter.post(
  "/staff/lectures/:id/livekit/end",
  requireStaff,
  ah(async (req, res) => {
    const ctx = await ownLecturerRoom(req, res);
    if (!ctx) return;
    try {
      await ctx.svc.deleteRoom(ctx.room);
    } catch {
      // The room may already be empty/closed.
    }
    res.json({ ok: true });
  })
);