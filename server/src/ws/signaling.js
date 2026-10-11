import { WebSocketServer } from "ws";
import { randomUUID } from "crypto";
import jwt from "jsonwebtoken";
import { pool } from "../db/pool.js";
import { sessionRevoked } from "../lib/sessions.js";
import { socketMayRegister } from "../lib/sessionAccess.js";
import { markThreadRead, lectureChatThreadKey } from "../lib/chatReads.js";

const SECRET = process.env.JWT_SECRET || "varsitor-dev-secret-change-me";

// WebRTC signaling relay — this server never sees or touches media
// itself, only the SDP offer/answer and ICE candidates two browsers need
// to find a peer-to-peer path to each other. The actual face/screen
// video goes student → staff directly once connected, and the actual
// lecture audio/video/screen-share goes lecturer → each student directly
// too (see the "Classroom" section below).
//
// This is deliberately plain relay, not an SFU, for both jobs it does:
//   - the proctoring "escalate one tile to live" flow, where at most a
//     handful of students are being watched live at once, not all 150
//     simultaneously (see DECISIONS.md for why that's the right shape at
//     this cohort size);
//   - Classroom's live lecture broadcast, where whoever currently holds
//     the floor (the lecturer, or a student the lecturer has granted
//     presenting rights to — see "floor control" below) opens one peer
//     connection per other participant (a "star" topology centered on
//     the presenter, not a mesh, and never more than one presenter at a
//     time). That means the presenter's own upload bandwidth is shared
//     across every other participant — genuinely fine for a class of
//     tens, degrading for a very large one — the honest tradeoff of not
//     standing up a real SFU media server, called out here rather than
//     pretended away, same as the proctoring relay's own note above it.
export function attachSignaling(httpServer) {
  const wss = new WebSocketServer({ noServer: true });

  const studentSockets = new Map(); // sessionId -> ws (proctoring)
  const watches = new Map(); // watchId -> { sessionId, kind, staffWs, studentWs } (proctoring)

  // lectureId -> { lecturerWs, staffId, presenterId, lecturerWantsVideo,
  //   viewers: Map<viewerId, { ws, studentId, studentName, wantsVideo }> }
  //
  // presenterId is "lecturer" or a viewerId — whoever currently holds the
  // floor and is the one browser sending live video/audio/screen-share.
  // Everyone else is a receiver with exactly one RTCPeerConnection, to
  // the presenter. This is still the same star topology as before (one
  // sender, many one-to-one connections), it's just that who sits at the
  // center of the star can now change hands — the lecturer hands a
  // student the floor to present, then can take it back. See
  // DECISIONS.md "Classroom: presenter handoff" for why this shape
  // (lecturer-granted, one presenter at a time) was chosen over letting
  // any student share whenever they want.
  const lectureRooms = new Map();

  httpServer.on("upgrade", (req, socket, head) => {
    // Only accept browser connections from our own website (CORS_ORIGIN, comma-separated). Unset = no restriction (local dev).
    const allowedOrigins = (process.env.CORS_ORIGIN || "").split(",").map((o) => o.trim()).filter(Boolean);
    if (allowedOrigins.length && req.headers.origin && !allowedOrigins.includes(req.headers.origin)) {
      socket.destroy();
      return;
    }
    if (!req.url.startsWith("/ws")) {
      socket.destroy();
      return;
    }
    wss.handleUpgrade(req, socket, head, (ws) => {
      wss.emit("connection", ws, req);
    });
  });

  function send(ws, msg) {
    if (ws && ws.readyState === ws.OPEN) ws.send(JSON.stringify(msg));
  }

  function cleanupWatch(watchId, reason) {
    const w = watches.get(watchId);
    if (!w) return;
    send(w.staffWs, { type: "stop-watch", watchId, reason });
    send(w.studentWs, { type: "stop-watch", watchId, reason });
    watches.delete(watchId);
  }

  // ---- Classroom helpers --------------------------------------------

  function getRoom(lectureId) {
    let room = lectureRooms.get(lectureId);
    if (!room) {
      room = { lecturerWs: null, staffId: null, presenterId: "lecturer", lecturerWantsVideo: true, viewers: new Map() };
      lectureRooms.set(lectureId, room);
    }
    return room;
  }

  // "lecturer" or a viewerId -> that participant's live socket.
  function wsById(room, id) {
    return id === "lecturer" ? room.lecturerWs : room.viewers.get(id)?.ws;
  }
  function nameById(room, id) {
    return id === "lecturer" ? room.lecturerName || "Lecturer" : room.viewers.get(id)?.studentName || "Student";
  }
  // A connected socket's own participant id — "lecturer" for the
  // lecturer's own connection, its viewerId otherwise.
  function pid(ws) {
    return ws.role === "lecturer" ? "lecturer" : ws.viewerId;
  }
  // Every other participant the current presenter needs a peer
  // connection to (everyone in the room except the presenter itself).
  function otherParticipants(room) {
    const ids = ["lecturer", ...room.viewers.keys()];
    return ids.filter((id) => id !== room.presenterId);
  }

  function broadcastParticipants(lectureId) {
    const room = lectureRooms.get(lectureId);
    if (!room) return;
    const participants = [...room.viewers.values()].map((v) => ({
      viewerId: v.viewerId,
      name: v.studentName,
      presenting: v.viewerId === room.presenterId,
      handRaised: !!v.handRaised,
    }));
    const msg = {
      type: "lecture-participants",
      lectureId,
      count: participants.length,
      presenterId: room.presenterId,
      presenterName: nameById(room, room.presenterId),
      participants,
    };
    send(room.lecturerWs, msg);
    for (const v of room.viewers.values()) send(v.ws, msg);
  }

  // Removes one viewer from a room's roster — shared by both the normal
  // disconnect path (ws.on("close")) and register-viewer's own dedupe
  // step below (a fresh registration replacing a stale one for the same
  // student, e.g. after a refresh/reconnect the server hasn't yet
  // noticed is dead). If that viewer currently holds the floor, hand it
  // back to the lecturer rather than leaving the class on a dead
  // presenter; otherwise just tell the current presenter to tear down
  // its now-unneeded peer connection to them.
  //
  // Also always tells the LECTURER specifically, by name, that this
  // student left (see DECISIONS.md "Live lecture: leave button +
  // lecturer notification") — separate from the `participant-left`
  // message below, which only goes to whoever currently holds the
  // floor (for tearing down a peer connection) and is silent if that
  // happens to be a presenting student rather than the lecturer.
  // `skipReconnect` callers (the register-viewer dedupe path) pass
  // false — that's the same student reconnecting, not actually leaving,
  // so it shouldn't produce a "so-and-so left" notice.
  function removeViewer(room, lectureId, viewerId, { notifyLecturer = true } = {}) {
    const leavingName = room.viewers.get(viewerId)?.studentName;
    if (notifyLecturer && room.lecturerWs) {
      send(room.lecturerWs, { type: "viewer-left", lectureId, viewerId, name: leavingName || "A student" });
    }
    const wasPresenter = room.presenterId === viewerId;
    room.viewers.delete(viewerId);
    if (wasPresenter) {
      setPresenter(room, lectureId, "lecturer"); // re-broadcasts the roster itself
    } else {
      send(wsById(room, room.presenterId), { type: "participant-left", id: viewerId });
      broadcastParticipants(lectureId);
    }
  }

  // Hand the floor to `nextPresenterId` ("lecturer" or a viewerId).
  // Tells the outgoing presenter to stop broadcasting, tells the new one
  // to start (with the current roster so it knows who to open peer
  // connections to), and tells everyone else a new offer is coming.
  function setPresenter(room, lectureId, nextPresenterId) {
    const prevPresenterId = room.presenterId;
    if (prevPresenterId === nextPresenterId) return;
    room.presenterId = nextPresenterId;
    // Can't have a hand up while holding the floor — lower it
    // automatically rather than leaving a stale "raised" indicator
    // sitting in the participant list for whoever just started
    // presenting (broadcastParticipants below picks this up).
    if (nextPresenterId !== "lecturer" && room.viewers.has(nextPresenterId)) {
      room.viewers.get(nextPresenterId).handRaised = false;
    }

    const nextName = nameById(room, nextPresenterId);
    send(wsById(room, prevPresenterId), { type: "floor-revoked", presenterId: nextPresenterId, presenterName: nextName });

    const roster = otherParticipants(room).map((id) => ({
      id,
      name: nameById(room, id),
      wantsVideo: id === "lecturer" ? room.lecturerWantsVideo : (room.viewers.get(id)?.wantsVideo ?? true),
    }));
    send(wsById(room, nextPresenterId), { type: "floor-granted", presenterId: nextPresenterId, participants: roster });

    for (const id of otherParticipants(room)) {
      if (id === prevPresenterId) continue; // already told above
      send(wsById(room, id), { type: "presenter-changed", presenterId: nextPresenterId, presenterName: nextName });
    }
    broadcastParticipants(lectureId);
  }

  wss.on("connection", (ws) => {
    ws.role = null;

    ws.on("message", async (raw) => {
      let msg;
      try {
        msg = JSON.parse(raw.toString());
      } catch {
        return;
      }

      switch (msg.type) {
        // ---- Proctoring (unchanged) ---------------------------------

        case "register-student": {
          // Same session token as the exam calls: a stranger can't claim someone else's live-view socket.
          if (!(await socketMayRegister(msg.sessionId, msg.token))) {
            send(ws, { type: "auth-error" });
            ws.close();
            break;
          }
          ws.role = "student";
          ws.sessionId = msg.sessionId;
          studentSockets.set(msg.sessionId, ws);
          break;
        }

        case "register-staff": {
          try {
            const payload = jwt.verify(msg.token, SECRET);
            // "Sign out everywhere": a revoked sign-in cannot open a live connection either.
            if (await sessionRevoked(payload)) throw new Error("revoked");
            ws.role = "staff";
            ws.staffId = payload.staffId;
            ws.institutionId = payload.institutionId;
            send(ws, { type: "registered" });
          } catch {
            send(ws, { type: "auth-error" });
            ws.close();
          }
          break;
        }

        case "watch": {
          if (ws.role !== "staff") return;
          const check = await pool.query(
            `SELECT s.id FROM exam_sessions s
             JOIN exams e ON e.id = s.exam_id
             WHERE s.id = $1 AND e.institution_id = $2`,
            [msg.sessionId, ws.institutionId]
          );
          if (check.rowCount === 0) {
            send(ws, { type: "watch-error", message: "Not authorized for this session." });
            return;
          }
          const studentWs = studentSockets.get(msg.sessionId);
          if (!studentWs) {
            send(ws, { type: "watch-error", message: "Student isn't connected right now." });
            return;
          }
          const watchId = randomUUID();
          watches.set(watchId, { sessionId: msg.sessionId, kind: msg.kind, staffWs: ws, studentWs });
          send(studentWs, { type: "watch-request", watchId, kind: msg.kind });
          break;
        }

        case "offer": {
          const w = watches.get(msg.watchId);
          if (w) send(w.staffWs, { type: "offer", watchId: msg.watchId, sdp: msg.sdp });
          break;
        }

        case "answer": {
          const w = watches.get(msg.watchId);
          if (w) send(w.studentWs, { type: "answer", watchId: msg.watchId, sdp: msg.sdp });
          break;
        }

        case "ice": {
          const w = watches.get(msg.watchId);
          if (!w) return;
          const target = ws.role === "staff" ? w.studentWs : w.staffWs;
          send(target, { type: "ice", watchId: msg.watchId, candidate: msg.candidate });
          break;
        }

        case "stop-watch": {
          cleanupWatch(msg.watchId, "closed");
          break;
        }

        // ---- Classroom: live lecture broadcast ----------------------
        // Star topology: the lecturer's browser opens one RTCPeerConnection
        // per viewer; this relay only ever forwards SDP/ICE between the
        // lecturer and exactly one viewer at a time, keyed by viewerId —
        // it never needs to understand the media itself, same as the
        // proctoring relay above.

        case "register-lecturer": {
          try {
            const payload = jwt.verify(msg.token, SECRET);
            if (await sessionRevoked(payload)) throw new Error("revoked");
            const check = await pool.query(
              `SELECT l.id, l.status, ex.full_name FROM lectures l
               JOIN courses c ON c.id = l.course_id
               JOIN staff ex ON ex.id = $3
               WHERE l.id = $1 AND l.institution_id = $2
                 AND (c.coordinator_id = $3 OR EXISTS (SELECT 1 FROM course_invigilators ci WHERE ci.course_id = c.id AND ci.staff_id = $3))`,
              [msg.lectureId, payload.institutionId, payload.staffId]
            );
            if (check.rowCount === 0) {
              send(ws, { type: "lecture-auth-error", message: "Not authorized for this lecture." });
              ws.close();
              return;
            }
            // Authorized for the course, but this lecture isn't actually
            // broadcasting right now (never started, or already ended).
            // Without this check, landing back on this page after the
            // lecture ended (a refresh, browser back, a stale tab) would
            // silently open a brand-new, empty broadcast room with full
            // presenting controls — looking live with no real students
            // in it, and no way to genuinely "End" something that, as
            // far as the database is concerned, already ended.
            if (check.rows[0].status !== "live") {
              send(ws, { type: "lecture-not-live", message: "This lecture isn't live right now — start it from Classroom first." });
              return;
            }
            ws.role = "lecturer";
            ws.lectureId = msg.lectureId;
            ws.staffId = payload.staffId;
            const room = getRoom(msg.lectureId);
            room.lecturerWs = ws;
            room.staffId = payload.staffId;
            // Cached here (rather than looked up fresh on every nameById
            // call) so the badge shown to students — "Dr Martins Nweke —
            // Neuroplasticity" — shows the real presenter, not a generic
            // "Lecturer" label; matters even more once co-teaching lets
            // more than one named lecturer run lectures on the same course.
            room.lecturerName = check.rows[0].full_name;
            // Reconnecting mid-lecture (dropped wifi, refreshed tab) must
            // not silently reclaim the floor from a student who's mid-
            // presentation — tell this socket who the presenter actually
            // is right now so its client goes into the right mode
            // (broadcasting vs. receiving) instead of assuming it's live.
            send(ws, {
              type: "lecturer-registered",
              presenterId: room.presenterId,
              presenterName: nameById(room, room.presenterId),
              participants: otherParticipants(room).map((id) => ({
                id,
                name: nameById(room, id),
                wantsVideo: id === "lecturer" ? room.lecturerWantsVideo : (room.viewers.get(id)?.wantsVideo ?? true),
              })),
            });
            broadcastParticipants(msg.lectureId);
          } catch {
            send(ws, { type: "lecture-auth-error", message: "Invalid session — sign in again." });
            ws.close();
          }
          break;
        }

        case "register-viewer": {
          const check = await pool.query(
            `SELECT a.id AS attendance_id, a.student_id, s.full_name, l.kind, l.status
             FROM lecture_attendance a
             JOIN students s ON s.id = a.student_id
             JOIN lectures l ON l.id = a.lecture_id
             WHERE a.id = $1 AND a.lecture_id = $2`,
            [msg.attendanceId, msg.lectureId]
          );
          if (check.rowCount === 0 || check.rows[0].kind !== "live") {
            send(ws, { type: "lecture-auth-error", message: "Not authorized for this lecture." });
            return;
          }
          // `kind` (checked above) is the lecture's fixed TYPE ("live" vs
          // "recorded") — separate from `status`, its current STATE
          // ("scheduled"/"live"/"ended"). Without this second check, a
          // student landing back on this page after the lecture ended
          // (a refresh, browser back, a stale tab) would silently join a
          // brand-new, empty broadcast room instead of being told the
          // lecture isn't running — looking "connected" with no
          // lecturer actually reachable in it.
          if (check.rows[0].status !== "live") {
            send(ws, { type: "lecture-not-live", message: "This lecture isn't live right now." });
            return;
          }
          const row = check.rows[0];
          ws.role = "viewer";
          ws.lectureId = msg.lectureId;
          ws.viewerId = randomUUID();
          ws.studentId = row.student_id;

          const room = getRoom(msg.lectureId);

          // This student may already have a viewer entry from an earlier
          // connection the server hasn't detected as dead yet (a page
          // refresh, a dev-mode double-mount, a flaky reconnect) — without
          // this check that old entry lingers as a duplicate participant
          // until its socket's close event eventually fires. Replace it
          // outright: close the stale socket (marking it first so its own
          // close handler below doesn't try to clean up a viewerId this
          // new connection is about to reuse the identity of) and remove
          // it from the roster before adding the new one.
          const stale = [...room.viewers.values()].find((v) => v.studentId === row.student_id);
          if (stale) {
            stale.ws.replacedByReconnect = true;
            try {
              stale.ws.close();
            } catch {
              /* already closed — fine */
            }
            removeViewer(room, msg.lectureId, stale.viewerId, { notifyLecturer: false });
          }

          room.viewers.set(ws.viewerId, { ws, viewerId: ws.viewerId, studentId: row.student_id, studentName: row.full_name, wantsVideo: msg.wantsVideo !== false, handRaised: false });
          send(ws, { type: "viewer-registered", viewerId: ws.viewerId, presenterId: room.presenterId, presenterName: nameById(room, room.presenterId) });
          // Whoever currently holds the floor needs a new peer connection
          // to this just-joined viewer — that's the presenter, which is
          // usually the lecturer but may be a student mid-presentation.
          send(wsById(room, room.presenterId), { type: "participant-joined", id: ws.viewerId, name: row.full_name, wantsVideo: room.viewers.get(ws.viewerId).wantsVideo });
          broadcastParticipants(msg.lectureId);
          break;
        }

        // ---- Classroom: floor control --------------------------------
        // Only the lecturer can grant or take back the floor — see
        // DECISIONS.md. `grant-floor` hands it to a specific viewer;
        // `revoke-floor` always returns it to the lecturer.

        case "grant-floor": {
          if (ws.role !== "lecturer") return;
          const room = lectureRooms.get(ws.lectureId);
          if (!room || !room.viewers.has(msg.viewerId)) return;
          setPresenter(room, ws.lectureId, msg.viewerId);
          break;
        }

        case "revoke-floor": {
          if (ws.role !== "lecturer") return;
          const room = lectureRooms.get(ws.lectureId);
          if (!room) return;
          setPresenter(room, ws.lectureId, "lecturer");
          break;
        }

        // A presenting student choosing to hand the floor back themselves
        // (e.g. finished their part) — doesn't need the lecturer to do
        // it for them, but only works for whoever actually holds the
        // floor right now.
        case "release-floor": {
          if (ws.role !== "viewer") return;
          const room = lectureRooms.get(ws.lectureId);
          if (!room || room.presenterId !== ws.viewerId) return;
          setPresenter(room, ws.lectureId, "lecturer");
          break;
        }

        // ---- Classroom: generalized presenter <-> receiver relay -----
        // Same star-topology relay as before, just no longer hard-coded
        // to "lecturer sends, viewer receives" — the presenter (whoever
        // currently holds the floor) opens one connection per other
        // participant, keyed by that participant's id ("lecturer" or a
        // viewerId).

        case "presenter-offer": {
          // presenter -> one specific other participant
          const room = lectureRooms.get(ws.lectureId || msg.lectureId);
          if (!room || pid(ws) !== room.presenterId) return;
          const target = wsById(room, msg.targetId);
          if (target) send(target, { type: "presenter-offer", fromId: room.presenterId, sdp: msg.sdp });
          break;
        }

        case "presenter-answer": {
          // a receiver answering back to the current presenter
          const room = lectureRooms.get(ws.lectureId);
          if (!room) return;
          const presenterWs = wsById(room, room.presenterId);
          if (presenterWs) send(presenterWs, { type: "presenter-answer", fromId: pid(ws), sdp: msg.sdp });
          break;
        }

        case "presenter-ice": {
          const room = lectureRooms.get(ws.lectureId);
          if (!room) return;
          if (pid(ws) === room.presenterId) {
            const target = wsById(room, msg.targetId);
            if (target) send(target, { type: "presenter-ice", fromId: room.presenterId, candidate: msg.candidate });
          } else {
            const presenterWs = wsById(room, room.presenterId);
            if (presenterWs) send(presenterWs, { type: "presenter-ice", fromId: pid(ws), candidate: msg.candidate });
          }
          break;
        }

        // A receiver toggling their own "audio only" preference — data-
        // friendly viewing (see DECISIONS.md). Forwarded to whoever is
        // currently presenting so it can stop sending that one receiver
        // video frames (via replaceTrack(null) on that specific peer
        // connection) without a full renegotiation.
        case "set-video-pref": {
          const room = lectureRooms.get(ws.lectureId);
          if (!room) return;
          const wantsVideo = msg.wantsVideo !== false;
          if (ws.role === "lecturer") room.lecturerWantsVideo = wantsVideo;
          else if (ws.role === "viewer" && room.viewers.has(ws.viewerId)) room.viewers.get(ws.viewerId).wantsVideo = wantsVideo;
          else return;
          const presenterWs = wsById(room, room.presenterId);
          if (presenterWs) send(presenterWs, { type: "peer-video-pref", id: pid(ws), wantsVideo });
          break;
        }

        // A viewer raising or lowering their own hand — Meet-style,
        // purely a visibility signal for the lecturer, not tied to floor
        // control at all (a raised hand doesn't request the floor by
        // itself; the lecturer still has to `grant-floor` separately).
        // Broadcast via the same roster used for names/presenting state
        // so every client (lecturer included) sees it update live.
        case "raise-hand": {
          if (ws.role !== "viewer") return;
          const room = lectureRooms.get(ws.lectureId);
          if (!room || !room.viewers.has(ws.viewerId)) return;
          room.viewers.get(ws.viewerId).handRaised = !!msg.raised;
          broadcastParticipants(ws.lectureId);
          break;
        }

        // The lecturer dismissing/acknowledging a raised hand from
        // their side (clicking the hand icon in the participant list),
        // as opposed to the student lowering it themselves above.
        case "lower-hand": {
          if (ws.role !== "lecturer") return;
          const room = lectureRooms.get(ws.lectureId);
          if (!room || !room.viewers.has(msg.viewerId)) return;
          room.viewers.get(msg.viewerId).handRaised = false;
          broadcastParticipants(ws.lectureId);
          break;
        }

        // A one-off emoji reaction (👍 ❤️ etc.) from anyone in the room —
        // deliberately NOT persisted anywhere (unlike lecture-chat),
        // same as Meet/Zoom reactions: it's a momentary visual, not part
        // of the lecture record. Broadcast to everyone including the
        // sender, same round-trip pattern lecture-chat already uses, so
        // the client doesn't need any separate optimistic-local-add path.
        case "lecture-reaction": {
          if (ws.role !== "lecturer" && ws.role !== "viewer") return;
          const room = lectureRooms.get(ws.lectureId);
          if (!room) return;
          // Cap to a handful of characters — this only ever needs to
          // carry a single emoji (which can be a multi-codepoint
          // sequence, e.g. some skin-tone variants), never free text.
          const emoji = String(msg.emoji || "").trim().slice(0, 8);
          if (!emoji) return;
          const out = { type: "lecture-reaction", id: pid(ws), name: nameById(room, pid(ws)), emoji };
          send(room.lecturerWs, out);
          for (const v of room.viewers.values()) send(v.ws, out);
          break;
        }

        case "lecture-chat": {
          if (ws.role !== "lecturer" && ws.role !== "viewer") return;
          const lectureId = ws.lectureId;
          const room = lectureRooms.get(lectureId);
          if (!room) return;
          const body = String(msg.body || "").trim().slice(0, 2000);
          if (!body) return;

          let senderKind, senderName, staffId = null, studentId = null;
          if (ws.role === "lecturer") {
            senderKind = "staff";
            staffId = ws.staffId;
            const nameRes = await pool.query("SELECT full_name FROM staff WHERE id = $1", [staffId]);
            senderName = nameRes.rows[0]?.full_name || "Lecturer";
          } else {
            senderKind = "student";
            studentId = ws.studentId;
            const viewer = room.viewers.get(ws.viewerId);
            senderName = viewer?.studentName || "Student";
          }

          let saved;
          try {
            const inserted = await pool.query(
              `INSERT INTO lecture_chat_messages (lecture_id, sender_kind, sender_name, staff_id, student_id, body)
               VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
              [lectureId, senderKind, senderName, staffId, studentId, body]
            );
            saved = inserted.rows[0];
          } catch (err) {
            console.error("Failed to persist lecture chat message:", err.message);
            saved = { id: randomUUID(), lecture_id: lectureId, sender_kind: senderKind, sender_name: senderName, body, created_at: new Date().toISOString() };
          }

          // Sending is also viewing, up to this point (see DECISIONS.md
          // "Notifications: mark-read on send") — lecture chat is the one
          // surface where sending happens over the WS relay rather than a
          // REST POST, so this is the only place that needs it.
          if (senderKind === "staff" && staffId) {
            markThreadRead({ kind: "staff", id: staffId }, lectureChatThreadKey(lectureId)).catch(() => {});
          }

          const out = { type: "lecture-chat", message: saved };
          send(room.lecturerWs, out);
          for (const v of room.viewers.values()) send(v.ws, out);
          break;
        }

        default:
          break;
      }
    });

    ws.on("close", () => {
      if (ws.role === "student" && ws.sessionId) {
        studentSockets.delete(ws.sessionId);
        for (const [watchId, w] of watches) {
          if (w.studentWs === ws) cleanupWatch(watchId, "student-disconnected");
        }
      }
      if (ws.role === "staff") {
        for (const [watchId, w] of watches) {
          if (w.staffWs === ws) cleanupWatch(watchId, "staff-disconnected");
        }
      }
      if (ws.role === "lecturer" && ws.lectureId) {
        const room = lectureRooms.get(ws.lectureId);
        if (room && room.lecturerWs === ws) {
          room.lecturerWs = null;
          const msg = { type: "lecturer-disconnected" };
          for (const v of room.viewers.values()) send(v.ws, msg);
        }
      }
      if (ws.role === "viewer" && ws.lectureId && !ws.replacedByReconnect) {
        const room = lectureRooms.get(ws.lectureId);
        // The extra `room.viewers.get(ws.viewerId)?.ws === ws` check
        // guards against a very unlikely race: this socket's close event
        // firing after a reconnect already replaced+deleted its roster
        // entry via register-viewer's own dedupe step above, but before
        // `replacedByReconnect` got set on it — without this check that
        // sequence would incorrectly delete the *new* connection's entry.
        if (room && room.viewers.get(ws.viewerId)?.ws === ws) {
          removeViewer(room, ws.lectureId, ws.viewerId);
        }
      }
    });
  });

  // Called by routes/lectures.js right after it marks a lecture 'ended'
  // in the DB, so every connected browser hears about it over the same
  // socket it's already using rather than having to poll. Stashed onto
  // the module-level reference below so routes/lectures.js can `import {
  // endLectureRoom }` without holding onto the wss instance itself —
  // there's only ever one signaling server per process, created once at
  // boot by index.js.
  function endLectureRoomImpl(lectureId, reason) {
    const room = lectureRooms.get(lectureId);
    if (!room) return;
    const msg = { type: "lecture-ended", reason: reason || "ended" };
    send(room.lecturerWs, msg);
    for (const v of room.viewers.values()) send(v.ws, msg);
    lectureRooms.delete(lectureId);
  }
  liveEndLectureRoom = endLectureRoomImpl;

  return wss;
}

let liveEndLectureRoom = null;
export function endLectureRoom(lectureId, reason) {
  if (liveEndLectureRoom) liveEndLectureRoom(lectureId, reason);
}
