// Staff audio meetings (2026-11-01): a department, faculty or whole-school meeting, audio only, on the same LiveKit
// account as the live lectures (rooms are named "meeting-<id>"). Staff of an institution with the Meetings feature
// (Suite) can start one and get a link; colleagues open it from the app, and guests join from the link with a name and
// e-mail. Everyone joins muted and can raise a hand. Cost control: one meeting runs at most MEETING_MAX_MINUTES
// (default 180) and stops by itself. The start and end times are kept, so the platform admin can trace minutes used.
import crypto from "node:crypto";
import { Router } from "express";
import { AccessToken, RoomServiceClient, TokenVerifier, TrackSource, TrackType } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { accessFor } from "../lib/entitlements.js";
import { enforcing, whoFromStaff } from "../lib/medvrAccess.js";
import { brandedInstitution, brandForMeeting, departmentForMeeting } from "./departmentBrand.js";
import { ensureMeetingV2Schema, featureOn, institutionLabel, meetingDisplayName, meetingSettings } from "../lib/meetingRules.js";
import { ringPeople } from "../lib/meetingRings.js";

export const meetingsRouter = Router();

const maxMin = () => {
  const n = Number(process.env.MEETING_MAX_MINUTES);
  return Number.isFinite(n) && n >= 15 ? Math.floor(n) : 180;
};
function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret, httpUrl: url.replace(/^wss:/, "https:").replace(/^ws:/, "http:") };
}
const roomName = (id) => `meeting-${id}`;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
const newCode = () => Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
const cleanCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);
// The host's identity in the room: "staff-<id>", or "student-<id>" for a student host (stage A1).
const hostIdentityOf = (m) => `${m.host_kind === "student" ? "student" : "staff"}-${m.host_id}`;

let ready = null;
function ensureTable() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS staff_meetings (
        id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code           TEXT NOT NULL UNIQUE,
        institution_id UUID NOT NULL,
        host_id        UUID NOT NULL,
        title          TEXT NOT NULL,
        guests_ok      BOOLEAN NOT NULL DEFAULT true,
        max_minutes    INTEGER NOT NULL,
        created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
        ended_at       TIMESTAMPTZ
      )`);
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS participant_minutes INTEGER NOT NULL DEFAULT 0");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS inst_only BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS approval BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS scheduled_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS begun_at TIMESTAMPTZ");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS music BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS floor_on BOOLEAN NOT NULL DEFAULT false");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS floor_allowed TEXT NOT NULL DEFAULT '[]'");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS cohosts TEXT NOT NULL DEFAULT '[]'");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS department_id UUID");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS jam TEXT");
      await pool.query("ALTER TABLE staff ADD COLUMN IF NOT EXISTS music_default TEXT");
      await pool.query("ALTER TABLE staff_meetings ADD COLUMN IF NOT EXISTS is_room BOOLEAN NOT NULL DEFAULT false");
      await pool.query(`CREATE TABLE IF NOT EXISTS staff_meeting_requests (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        meeting_id UUID NOT NULL,
        name       TEXT NOT NULL,
        email      TEXT NOT NULL,
        identity   TEXT NOT NULL,
        secret     TEXT NOT NULL,
        status     TEXT NOT NULL DEFAULT 'pending',
        created_at TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS staff_meeting_requests_idx ON staff_meeting_requests (meeting_id, status)");
      await pool.query("CREATE INDEX IF NOT EXISTS staff_meetings_inst_idx ON staff_meetings (institution_id, ended_at)");
      await ensureMeetingV2Schema(); // stage A1: student hosts, audience, open floor, invites (adds only)
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

async function endMeeting(m) {
  clearInterval(samplers.get(m.id));
  samplers.delete(m.id);
  await pool.query("UPDATE staff_meetings SET ended_at = COALESCE(ended_at, now()) WHERE id = $1", [m.id]);
  await pool.query("DELETE FROM staff_meeting_requests WHERE meeting_id = $1", [m.id]).catch(() => {}); // names and e-mails are not kept
  const cfg = config();
  // Not awaited: the meeting is already marked ended above, and waiting for LiveKit to answer made End slow (and unlimited in time).
  if (cfg) new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).deleteRoom(roomName(m.id)).catch(() => {});
}
// A scheduled meeting is "pending" until its host opens it; the 3-hour clock starts then. A pending one nobody opened lapses a day after its time.
const isPending = (m) => !!m.scheduled_at && !m.begun_at;
const t0 = (m) => new Date(m.begun_at || m.created_at).getTime();
const overdue = (m) => (isPending(m) ? Date.now() > new Date(m.scheduled_at).getTime() + 24 * 3600000 : Date.now() > t0(m) + m.max_minutes * 60000);
const timers = new Map();
const samplers = new Map();
const IDLE_MINUTES = 15;
// Once a minute, count who is in the room (LiveKit bills by participant-minute), so cost tracing can show it.
function sample(m) {
  if (samplers.has(m.id)) return;
  const cfg = config();
  if (!cfg) return;
  const client = new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret);
  let emptyMinutes = 0;
  const t = setInterval(async () => {
    let n = 0;
    try {
      const people = await client.listParticipants(roomName(m.id));
      n = people.length;
      if (n) await pool.query("UPDATE staff_meetings SET participant_minutes = participant_minutes + $2 WHERE id = $1", [m.id, n]);
    } catch {
      /* the room may not exist yet */
    }
    // A meeting nobody is in for 15 minutes in a row ends by itself.
    emptyMinutes = n ? 0 : emptyMinutes + 1;
    if (emptyMinutes >= IDLE_MINUTES) endMeeting(m).catch(() => {});
  }, 60000);
  t.unref?.();
  samplers.set(m.id, t);
}
function armStop(m) {
  sample(m);
  clearTimeout(timers.get(m.id));
  const left = t0(m) + m.max_minutes * 60000 - Date.now();
  const t = setTimeout(() => {
    timers.delete(m.id);
    endMeeting(m).catch(() => {});
  }, Math.max(1000, Math.min(left, 2 ** 31 - 1)));
  t.unref?.();
  timers.set(m.id, t);
}
async function openMeeting(code) {
  const m = (await pool.query("SELECT * FROM staff_meetings WHERE code = $1", [cleanCode(code)])).rows[0];
  if (m && m.department_id) m.brand = await brandForMeeting(m.department_id);
  if (m) m.inst = await institutionLabel(m.institution_id).catch(() => null);
  if (m && !m.ended_at && overdue(m)) {
    await endMeeting(m);
    m.ended_at = new Date();
  }
  return m;
}
// What the music is doing right now, so a person who joins later (or when the host is away) can carry on in step.
const jamOf = (m) => {
  try {
    const j = m.jam ? JSON.parse(m.jam) : null;
    if (!j || !j.id) return null;
    if (j.endAt && Date.now() >= j.endAt) return null;
    return { ...j, age: Math.max(0, (Date.now() - (j.at || Date.now())) / 1000) };
  } catch {
    return null;
  }
};
const view = (m, extra = {}) => ({ code: m.code, title: m.title, live: !m.ended_at, startedAt: m.begun_at || m.created_at, scheduledAt: m.scheduled_at || null, pending: isPending(m), maxMinutes: m.max_minutes, guests: !!m.guests_ok, instOnly: !!m.inst_only, approval: !!m.approval, music: !!m.music, floor: !!m.floor_on, brand: m.brand || null, jam: jamOf(m), room: !!m.is_room,
  // Stage A1: who hosts, who it is for, open floor, and the institution's name and logo ("DUFUHS Staff Meeting" / "DUFUHS Meeting").
  hostKind: m.host_kind || "staff", audience: m.audience || "staff", openFloor: !!m.open_floor, testLog: !!m.test_log, // testLog: stage A2
  displayName: m.brand ? null : meetingDisplayName(m.inst, m.audience || "staff"), institution: m.inst || null, ...extra });

// "Only chosen people speak": while the floor is restricted, only the host and the people the host allowed can use a microphone.
const allowedOf = (m) => {
  try {
    const a = JSON.parse(m.floor_allowed || "[]");
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};
// Co-hosts: people the host picked during the meeting (staff or guests). They can admit, allow speakers, mute and remove, but cannot end the meeting.
const cohostsOf = (m) => {
  try {
    const a = JSON.parse(m.cohosts || "[]");
    return Array.isArray(a) ? a : [];
  } catch {
    return [];
  }
};
// Screen share (2026-11-17): anyone in the meeting may share their screen (a picture of it, or live video), even while
// the floor keeps them muted; the host and co-hosts can stop anyone's share. Never a camera.
const sourcesFor = (speak) => [...(speak ? [TrackSource.MICROPHONE, TrackSource.SCREEN_SHARE_AUDIO] : []), TrackSource.SCREEN_SHARE];
const perm = (can) => ({ canSubscribe: true, canPublish: true, canPublishData: true, canPublishSources: sourcesFor(can), canUpdateMetadata: true });
async function mint(cfg, { meeting, identity, name, host, guest }) {
  const at = new AccessToken(cfg.key, cfg.secret, { identity, name, ttl: "4h", metadata: JSON.stringify({ role: host ? "host" : cohostsOf(meeting).includes(identity) ? "cohost" : guest ? "guest" : identity.startsWith("student-") ? "student" : "staff" }) });
  at.addGrant({
    room: roomName(meeting.id),
    roomJoin: true,
    canPublish: true, // the screen, always; the microphone only when allowed to speak (below)
    // voices (and the sound a host shares from a computer) when allowed to speak; a screen picture for everyone. Never a camera.
    canPublishSources: sourcesFor(!meeting.floor_on || !!host || allowedOf(meeting).includes(identity) || cohostsOf(meeting).includes(identity)),
    canSubscribe: true,
    canPublishData: true,
    canUpdateOwnMetadata: true, // needed for the raised-hand mark (a participant attribute)
    roomAdmin: !!host,
  });
  return at.toJwt();
}

// Coming back after a dropped connection (2026-11-04). Everyone who was let in gets a signed "rejoin" pass for the
// identity they had, so a guest whose phone lost signal comes back as the same person (no second copy of their name
// in the list) and does not wait for the host again. A person the host removed cannot use it.
const passFor = (cfg, meetingId, identity) => crypto.createHmac("sha256", cfg.secret).update(`rejoin|${meetingId}|${identity}`).digest("hex").slice(0, 40);
const rejoinPass = (cfg, meeting, identity) => ({ identity, sig: passFor(cfg, meeting.id, identity) });
async function validPass(cfg, meeting, pass) {
  const identity = String(pass?.identity || "").slice(0, 80);
  const sig = String(pass?.sig || "");
  if (!identity.startsWith("guest-")) return null; // signed-in staff and admitted requests already come back as themselves
  const want = passFor(cfg, meeting.id, identity);
  if (sig.length !== want.length || !crypto.timingSafeEqual(Buffer.from(sig), Buffer.from(want))) return null;
  const removed = (await pool.query("SELECT 1 FROM staff_meeting_requests WHERE meeting_id = $1 AND identity = $2 AND status = 'denied' LIMIT 1", [meeting.id, identity]).catch(() => ({ rowCount: 0 }))).rowCount;
  return removed ? null : identity;
}

async function meetingsAllowed(staff) {
  if (!enforcing()) return true; // safe by default: nothing is blocked until MEDVR_ENFORCE=yes
  try {
    return (await accessFor(await whoFromStaff(staff), "meetings")).allowed;
  } catch {
    return true; // a billing check must never stop a meeting
  }
}

// ---- Admission (waiting room), when the host asked for it ----
async function askToJoin(m, { name, email, identity }) {
  const pending = (await pool.query("SELECT count(*)::int AS n FROM staff_meeting_requests WHERE meeting_id = $1 AND status = 'pending'", [m.id])).rows[0].n;
  if (pending >= 300) throw Object.assign(new Error("Too many people are waiting. Please try again in a minute."), { status: 429 });
  const secret = crypto.randomBytes(18).toString("hex");
  const r = (await pool.query("INSERT INTO staff_meeting_requests (meeting_id, name, email, identity, secret) VALUES ($1,$2,$3,$4,$5) RETURNING id", [m.id, name, email, identity, secret])).rows[0];
  return { waiting: true, requestId: r.id, key: secret, meeting: view(m) };
}
// The person waiting asks again every few seconds; the answer carries the room key once the host lets them in.
meetingsRouter.get(
  "/meetings/:code/request/:id",
  rateLimit({ name: "meeting-wait", max: 900, minutes: 10, who: (r) => r.params.id }), // per person: a whole campus or phone network can share one address
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m || m.ended_at) return res.status(410).json({ error: "This meeting has ended." });
    const r = (await pool.query("SELECT * FROM staff_meeting_requests WHERE id = $1 AND meeting_id = $2", [String(req.params.id).slice(0, 40), m.id]).catch(() => ({ rows: [] }))).rows[0];
    if (!r || r.secret !== String(req.query.key || "")) return res.status(404).json({ error: "Your request was not found. Please join again." });
    if (r.status === "denied") return res.json({ status: "denied" });
    if (r.status !== "admitted") return res.json({ status: "pending" });
    const guest = r.identity.startsWith("guest-");
    const token = await mint(cfg, { meeting: m, identity: r.identity, name: r.name, guest });
    res.json({ status: "admitted", url: cfg.url, token, meeting: view(m), host: false, rejoin: rejoinPass(cfg, m, r.identity) });
  })
);

// Start a meeting (or get back the one you still have open).
meetingsRouter.post(
  "/staff/meetings",
  requireStaff,
  ah(async (req, res) => {
    if (!config()) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    await ensureTable();
    if (!(await meetingsAllowed(req.staff))) return res.status(402).json({ error: "Staff meetings are part of the Suite. Ask your institution to include it, or open Subscription." });
    const when = req.body?.scheduledAt ? new Date(req.body.scheduledAt) : null;
    if (req.body?.scheduledAt && (!when || Number.isNaN(when.getTime()) || when.getTime() < Date.now() - 5 * 60000 || when.getTime() > Date.now() + 366 * 86400000))
      return res.status(400).json({ error: "Please choose a date and time in the future." });
    if (when) {
      const n = Number((await pool.query("SELECT count(*) FROM staff_meetings WHERE host_id = $1 AND host_kind = 'staff' AND ended_at IS NULL AND scheduled_at IS NOT NULL AND begun_at IS NULL", [req.staff.staffId])).rows[0].count);
      if (n >= 20) return res.status(400).json({ error: "You already have 20 scheduled meetings. Cancel one first." });
    }
    const mine = when ? null : (await pool.query("SELECT * FROM staff_meetings WHERE host_id = $1 AND host_kind = 'staff' AND ended_at IS NULL AND (scheduled_at IS NULL OR begun_at IS NOT NULL) ORDER BY created_at DESC LIMIT 1", [req.staff.staffId])).rows[0];
    if (mine) {
      const still = await openMeeting(mine.code);
      if (!still.ended_at) {
        armStop(still);
        return res.json(view(still));
      }
    }
    const typedTitle = String(req.body?.title || "").replace(/\s+/g, " ").trim().slice(0, 120);
    const deptId = await departmentForMeeting(req.staff, req.body?.departmentId);
    const title = typedTitle || ((deptId || (await brandedInstitution(req.staff.institutionId))) ? "Meeting" : "Staff meeting");
    for (let i = 0; i < 5; i++) {
      try {
        const openFloor = false; // everyone joins muted (owner's choice, 2026-11-15: open floor removed)
        const testLog = req.body?.testLog === true && (await featureOn(req.staff.institutionId, "testLog")); // stage A2: field-test log, ticked by the host
        const m = (await pool.query("INSERT INTO staff_meetings (code, institution_id, host_id, title, guests_ok, max_minutes, inst_only, approval, scheduled_at, music, department_id, open_floor, test_log) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13) RETURNING *", [newCode(), req.staff.institutionId, req.staff.staffId, title, req.body?.guests !== false, maxMin(), req.body?.instOnly === true, req.body?.approval === true, when, req.body?.music === true, deptId, openFloor, testLog])).rows[0];
        m.inst = await institutionLabel(m.institution_id).catch(() => null);
        if (!when) armStop(m);
        return res.json(view(m));
      } catch (e) {
        if (e.code !== "23505") throw e;
      }
    }
    res.status(500).json({ error: "Could not start the meeting. Please try again." });
  })
);

// Meetings open now in my institution (so colleagues can join from the app).
meetingsRouter.get(
  "/staff/meetings",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    // Staff-hosted meetings of my institution (as before), plus student-hosted ones I was invited to (stage A1).
    const r = await pool.query(
      `SELECT m.*, COALESCE(s.full_name, st.full_name) AS host_name,
              EXISTS (SELECT 1 FROM meeting_invites i WHERE i.meeting_id = m.id AND i.user_kind = 'staff' AND i.user_id = $2) AS invited
         FROM staff_meetings m
         LEFT JOIN staff s ON m.host_kind = 'staff' AND s.id = m.host_id
         LEFT JOIN students st ON m.host_kind = 'student' AND st.id = m.host_id
       WHERE m.institution_id = $1 AND m.ended_at IS NULL
         AND (m.host_kind = 'staff' OR EXISTS (SELECT 1 FROM meeting_invites i WHERE i.meeting_id = m.id AND i.user_kind = 'staff' AND i.user_id = $2))
       ORDER BY m.created_at DESC LIMIT 50`,
      [req.staff.institutionId, req.staff.staffId]
    );
    const inst = await institutionLabel(req.staff.institutionId).catch(() => null);
    const out = [];
    const upcoming = [];
    for (const m of r.rows) {
      if (overdue(m)) {
        await endMeeting(m);
        continue;
      }
      m.inst = inst;
      (isPending(m) ? upcoming : out).push(view(m, { host: m.host_name, mine: m.host_kind !== "student" && m.host_id === req.staff.staffId, invited: !!m.invited }));
    }
    upcoming.sort((a, b) => new Date(a.scheduledAt) - new Date(b.scheduledAt));
    res.json({ meetings: out, upcoming, allowed: await meetingsAllowed(req.staff) });
  })
);

meetingsRouter.get(
  "/meetings/:code",
  // Generous and per meeting (2026-11-04): hundreds of people on one campus Wi-Fi or one mobile network share an
  // address, and the old limit (120 in 10 minutes for everyone on that address) locked them out of the meeting.
  rateLimit({ name: "meeting-info", max: 3000, minutes: 10, who: (r) => r.params.code }),
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m) return res.status(404).json({ error: "This meeting link is not right. Please check it with the person who sent it." });
    // Stage C: whether the room may lower and raise each person's sending rate by itself from measured loss and delay.
    const feats = await meetingSettings(m.institution_id).then((s) => s.features).catch(() => ({}));
    // Stage C: automatic low-data switching; sound fix (16 Nov): Krisp noise removal. Both on unless switched off.
    res.json({ ...view(m), smartLowData: feats.smartLowData !== false, noiseFilter: feats.noiseFilter !== false });
  })
);

// A permanent room: one link a host keeps and reuses. Closed between sessions; it opens again when the host starts it.
const ROOM_NAME_RE = /^[A-Za-z0-9]{4,12}$/;
const ROOM_RESERVED = new Set(["ADMIN", "LOGIN", "STAFF", "VARSITOR", "MEETING", "MEET", "ROOM", "TEST"]);
const roomRow = async (staffId) => (await pool.query("SELECT * FROM staff_meetings WHERE host_id = $1 AND is_room ORDER BY created_at LIMIT 1", [staffId])).rows[0];
async function roomSettings(req) {
  const b = req.body || {};
  const out = {};
  const title = String(b.title || "").replace(/\s+/g, " ").trim().slice(0, 120);
  if (title) out.title = title;
  if (b.guests !== undefined) out.guests_ok = b.guests !== false;
  if (b.instOnly !== undefined) out.inst_only = b.instOnly === true;
  if (b.approval !== undefined) out.approval = b.approval === true;
  if (b.music !== undefined) out.music = b.music === true;
  if (b.departmentId !== undefined) out.department_id = await departmentForMeeting(req.staff, b.departmentId);
  return out;
}
async function makeRoom(req, code) {
  const deptId = await departmentForMeeting(req.staff, req.body?.departmentId);
  const typed = String(req.body?.title || "").replace(/\s+/g, " ").trim().slice(0, 120);
  const title = typed || ((deptId || (await brandedInstitution(req.staff.institutionId))) ? "Meeting" : "Staff meeting");
  for (let i = 0; i < 5; i++) {
    try {
      return (await pool.query(
        "INSERT INTO staff_meetings (code, institution_id, host_id, title, guests_ok, max_minutes, inst_only, approval, music, department_id, is_room, ended_at) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,true,now()) RETURNING *",
        [code || newCode(), req.staff.institutionId, req.staff.staffId, title, req.body?.guests !== false, maxMin(), req.body?.instOnly === true, req.body?.approval === true, req.body?.music === true, deptId]
      )).rows[0];
    } catch (e) {
      if (e.code !== "23505") throw e;
      if (code) return null; // the chosen name is taken
    }
  }
  return null;
}
meetingsRouter.get(
  "/staff/room",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const r = await roomRow(req.staff.staffId);
    res.json({ room: r ? view(await openMeeting(r.code)) : null });
  })
);
// Create or change my room: an optional short name and the usual settings. The default link is a random code.
meetingsRouter.post(
  "/staff/room",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    if (!(await meetingsAllowed(req.staff))) return res.status(402).json({ error: "Staff meetings are part of the Suite. Ask your institution to include it, or open Subscription." });
    const name = String(req.body?.name || "").trim();
    let code = null;
    if (name) {
      if (!ROOM_NAME_RE.test(name)) return res.status(400).json({ error: "Use 4 to 12 letters or numbers, with no spaces." });
      code = name.toUpperCase();
      if (ROOM_RESERVED.has(code)) return res.status(400).json({ error: "That name is not available. Please choose another." });
    }
    const existing = await roomRow(req.staff.staffId);
    if (!existing) {
      const m = await makeRoom(req, code);
      if (!m) return res.status(409).json({ error: "That name is already taken. Please choose another." });
      return res.json({ room: view(await openMeeting(m.code)) });
    }
    if (code && code !== existing.code) {
      if (!existing.ended_at) return res.status(409).json({ error: "End your meeting first, then change the name of your room." });
      if ((await pool.query("SELECT 1 FROM staff_meetings WHERE code = $1", [code])).rowCount) return res.status(409).json({ error: "That name is already taken. Please choose another." });
      await pool.query("UPDATE staff_meetings SET code = $2 WHERE id = $1", [existing.id, code]);
    }
    const set = await roomSettings(req);
    const keys = Object.keys(set);
    if (keys.length) {
      await pool.query(`UPDATE staff_meetings SET ${keys.map((k, i) => `${k} = $${i + 2}`).join(", ")} WHERE id = $1`, [existing.id, ...keys.map((k) => set[k])]);
    }
    const r = await roomRow(req.staff.staffId);
    res.json({ room: view(await openMeeting(r.code)) });
  })
);
// Open my room for a session. The same link works again.
meetingsRouter.post(
  "/staff/room/start",
  requireStaff,
  ah(async (req, res) => {
    if (!config()) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    await ensureTable();
    if (!(await meetingsAllowed(req.staff))) return res.status(402).json({ error: "Staff meetings are part of the Suite. Ask your institution to include it, or open Subscription." });
    let r = await roomRow(req.staff.staffId);
    if (!r) r = await makeRoom(req, null);
    if (!r) return res.status(500).json({ error: "Could not open your room. Please try again." });
    const now = await openMeeting(r.code);
    if (!now.ended_at) {
      armStop(now);
      return res.json({ room: view(now) });
    }
    const other = (await pool.query("SELECT 1 FROM staff_meetings WHERE host_id = $1 AND id <> $2 AND ended_at IS NULL AND (scheduled_at IS NULL OR begun_at IS NOT NULL)", [req.staff.staffId, r.id])).rowCount;
    if (other) return res.status(409).json({ error: "You already have a meeting open. End it first, then open your room." });
    const m = (await pool.query(
      "UPDATE staff_meetings SET ended_at = NULL, begun_at = now(), created_at = now(), scheduled_at = NULL, floor_on = false, floor_allowed = '[]', cohosts = '[]', jam = NULL, participant_minutes = 0 WHERE id = $1 RETURNING *",
      [r.id]
    )).rows[0];
    await pool.query("DELETE FROM staff_meeting_requests WHERE meeting_id = $1", [m.id]).catch(() => {});
    const fresh = await openMeeting(m.code);
    armStop(fresh);
    res.json({ room: view(fresh) });
  })
);
// A colleague from the same institution, signed in.
meetingsRouter.post(
  "/staff/meetings/:code/join",
  requireStaff,
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m) return res.status(404).json({ error: "This meeting link is not right." });
    if (m.ended_at) return m.is_room ? res.status(409).json({ error: "The host has not started this room yet. Please wait a moment and try again." }) : res.status(410).json({ error: "This meeting has ended." });
    const me = (await pool.query("SELECT full_name FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
    const host = m.host_kind !== "student" && m.host_id === req.staff.staffId;
    const sameInst = String(m.institution_id) === String(req.staff.institutionId);
    if (isPending(m)) {
      if (!host) return res.status(409).json({ error: `The host has not started this meeting yet. It is planned for ${new Date(m.scheduled_at).toUTCString()}. Please try again then.` });
      m.begun_at = (await pool.query("UPDATE staff_meetings SET begun_at = now() WHERE id = $1 RETURNING begun_at", [m.id])).rows[0].begun_at;
      ringPeople(m).catch((e) => console.error("Meeting ring:", e.message)); // stage A2: the host started a planned meeting, so the invited people's phones ring
    }
    if (!host && m.inst_only && !sameInst) return res.status(403).json({ error: "This meeting is only for staff of the host's institution." });
    if (!host && (await pool.query("SELECT 1 FROM staff_meeting_requests WHERE meeting_id = $1 AND identity = $2 AND status = 'denied' LIMIT 1", [m.id, `staff-${req.staff.staffId}`]).catch(() => ({ rowCount: 0 }))).rowCount)
      return res.status(403).json({ error: "The host removed you from this meeting." });
    // Colleagues of the host's institution walk in; staff from elsewhere wait to be admitted when the host asked for that.
    if (!host && m.approval && !sameInst) {
      return res.json(await askToJoin(m, { name: me?.full_name || "Staff", email: req.staff.email || "", identity: `staff-${req.staff.staffId}` }));
    }
    const token = await mint(cfg, { meeting: m, identity: `staff-${req.staff.staffId}`, name: me?.full_name || "Staff", host });
    if (!host) await pool.query("UPDATE meeting_invites SET status = 'joined', ring_status = CASE WHEN ring_status = 'ringing' THEN 'accepted' ELSE ring_status END WHERE meeting_id = $1 AND user_kind = 'staff' AND user_id = $2", [m.id, req.staff.staffId]).catch(() => {}); // stage A2
    if (host) armStop(m);
    res.json({ url: cfg.url, token, meeting: view(m), host });
  })
);

// A guest with the link: name and e-mail (kept in the room's name only, nothing is stored).
meetingsRouter.post(
  "/meetings/:code/join-guest",
  rateLimit({ name: "meeting-guest", max: 600, minutes: 10, who: (r) => r.params.code }), // per meeting, for the same reason as above
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m) return res.status(404).json({ error: "This meeting link is not right." });
    if (m.ended_at) return m.is_room ? res.status(409).json({ error: "The host has not started this room yet. Please wait a moment and try again." }) : res.status(410).json({ error: "This meeting has ended." });
    if (!m.guests_ok) return res.status(403).json({ error: "This meeting is for staff who are signed in." });
    if (isPending(m)) return res.status(409).json({ error: `The host has not started this meeting yet. It is planned for ${new Date(m.scheduled_at).toUTCString()}. Please try again then.` });
    const name = String(req.body?.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (name.length < 2) return res.status(400).json({ error: "Please type your name." });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return res.status(400).json({ error: "Please type a valid e-mail address." });
    // Someone who was already in (their connection dropped, or the phone closed the page) comes back as the same person.
    const back = req.body?.rejoin ? await validPass(cfg, m, req.body.rejoin) : null;
    if (back) {
      const token = await mint(cfg, { meeting: m, identity: back, name, guest: back.startsWith("guest-") });
      return res.json({ url: cfg.url, token, meeting: view(m), host: false, rejoin: rejoinPass(cfg, m, back) });
    }
    const identity = `guest-${crypto.randomUUID()}`;
    if (m.approval) return res.json(await askToJoin(m, { name, email, identity }));
    const token = await mint(cfg, { meeting: m, identity, name, guest: true });
    res.json({ url: cfg.url, token, meeting: view(m), host: false, rejoin: rejoinPass(cfg, m, identity) });
  })
);

// Host controls: mute everyone (people can unmute themselves again, as in other meeting apps), mute or remove one person.
async function hostRoom(req, res) {
  const cfg = config();
  if (!cfg) {
    res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    return null;
  }
  await ensureTable();
  const m = await openMeeting(req.params.code);
  // The caller is the host or a co-host. Signed-in staff prove who they are with their staff token;
  // guests (and anyone else in the room) with the room key they joined with.
  const caller = req.room ? req.room.identity : `staff-${req.staff.staffId}`;
  const sameRoom = !req.room || (m && req.room.name === roomName(m.id));
  if (!m || !sameRoom || (caller !== hostIdentityOf(m) && !cohostsOf(m).includes(caller))) {
    res.status(403).json({ error: "Only the host or a co-host can do this." });
    return null;
  }
  if (m.ended_at) {
    res.status(410).json({ error: "This meeting has ended." });
    return null;
  }
  return { client: new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret), room: roomName(m.id), hostIdentity: hostIdentityOf(m), caller, meeting: m };
}
// Host controls accept either a staff token or, for guests who were made co-host, the room key they joined with (header x-room-token).
async function controlAuth(req, res, next) {
  const rt = req.headers["x-room-token"];
  if (!rt) return requireStaff(req, res, next);
  try {
    const cfg = config();
    const claims = await new TokenVerifier(cfg.key, cfg.secret).verify(String(rt));
    req.room = { identity: String(claims.sub || ""), name: claims.video?.room };
    return next();
  } catch {
    return res.status(401).json({ error: "Your meeting session has expired. Please rejoin." });
  }
}
async function muteOne(client, room, p) {
  let n = 0;
  for (const t of p.tracks || []) {
    if (t.type === TrackType.AUDIO && !t.muted) {
      await client.mutePublishedTrack(room, p.identity, t.sid, true).catch(() => {});
      n += 1;
    }
  }
  return n;
}
meetingsRouter.post(
  "/staff/meetings/:code/mute-all",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const people = await h.client.listParticipants(h.room).catch(() => []);
    let muted = 0;
    for (const p of people) if (p.identity !== h.hostIdentity && p.identity !== h.caller) muted += await muteOne(h.client, h.room, p);
    res.json({ muted });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/mute",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const identity = String(req.body?.identity || "").slice(0, 80);
    if (!identity || identity === h.hostIdentity) return res.status(400).json({ error: "Choose someone else." });
    const people = await h.client.listParticipants(h.room).catch(() => []);
    const p = people.find((x) => x.identity === identity);
    res.json({ muted: p ? await muteOne(h.client, h.room, p) : 0 });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/remove",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const identity = String(req.body?.identity || "").slice(0, 80);
    if (!identity || identity === h.hostIdentity) return res.status(400).json({ error: "Choose someone else." });
    await h.client.removeParticipant(h.room, identity).catch(() => {});
    // Remember the removal, so the person's rejoin pass (and an admitted request) no longer lets them back in.
    await pool.query("UPDATE staff_meeting_requests SET status = 'denied' WHERE meeting_id = $1 AND identity = $2", [h.meeting.id, identity]).catch(() => {});
    await pool.query("INSERT INTO staff_meeting_requests (meeting_id, name, email, identity, secret, status) VALUES ($1, '', '', $2, '', 'denied')", [h.meeting.id, identity]).catch(() => {});
    if (cohostsOf(h.meeting).includes(identity)) await pool.query("UPDATE staff_meetings SET cohosts = $2 WHERE id = $1", [h.meeting.id, JSON.stringify(cohostsOf(h.meeting).filter((x) => x !== identity))]);
    res.json({ ok: true });
  })
);

// Change the title or the planned time of a scheduled meeting the host has not opened yet.
meetingsRouter.patch(
  "/staff/meetings/:code",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m || m.ended_at) return res.status(404).json({ error: "Meeting not found." });
    if (m.host_kind === "student" || m.host_id !== req.staff.staffId) return res.status(403).json({ error: "Only the person who scheduled the meeting can change it." });
    if (!isPending(m)) return res.status(409).json({ error: "This meeting has already started, so it can no longer be changed." });
    const title = req.body?.title === undefined ? m.title : String(req.body.title || "").trim().slice(0, 120) || m.title;
    let when = m.scheduled_at;
    if (req.body?.scheduledAt) {
      const d = new Date(req.body.scheduledAt);
      if (Number.isNaN(d.getTime())) return res.status(400).json({ error: "Choose a valid date and time." });
      if (d.getTime() < Date.now() - 5 * 60000) return res.status(400).json({ error: "Choose a time that has not passed." });
      when = d.toISOString();
    }
    const u = (await pool.query("UPDATE staff_meetings SET title = $2, scheduled_at = $3 WHERE id = $1 RETURNING *", [m.id, title, when])).rows[0];
    res.json({ meeting: view(u) });
  })
);

// "Only chosen people speak": the host restricts the floor and allows one or several people at a time. Everyone else stays muted.
// A host's saved music list. It starts by itself whenever that person starts a meeting.
const MUSIC_MINUTES = [0, 15, 30, 60, 120, 240];
meetingsRouter.get(
  "/staff/music-default",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const r = await pool.query("SELECT music_default FROM staff WHERE id = $1", [req.staff.staffId]);
    let d = null;
    try {
      d = r.rows[0]?.music_default ? JSON.parse(r.rows[0].music_default) : null;
    } catch {
      d = null;
    }
    res.json(d && Array.isArray(d.items) && d.items.length ? d : { items: [], repeat: true, minutes: 0 });
  })
);
meetingsRouter.put(
  "/staff/music-default",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const b = req.body || {};
    const items = Array.isArray(b.items) ? b.items.map((x) => String(x)).filter((x) => /^[\w-]{11}$/.test(x)).slice(0, 50) : [];
    const clean = items.length ? { items, repeat: b.repeat !== false, minutes: MUSIC_MINUTES.includes(Number(b.minutes)) ? Number(b.minutes) : 0 } : null;
    await pool.query("UPDATE staff SET music_default = $2 WHERE id = $1", [req.staff.staffId, clean ? JSON.stringify(clean) : null]);
    res.json(clean || { items: [], repeat: true, minutes: 0 });
  })
);
// The host or a co-host saves what the music is doing. Send null to clear it.
meetingsRouter.post(
  "/staff/meetings/:code/music",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const b = req.body || {};
    let clean = null;
    const items = Array.isArray(b.items) ? b.items.map((x) => String(x)).filter((x) => /^[\w-]{11}$/.test(x)).slice(0, 50) : [];
    if (b.id && /^[\w-]{11}$/.test(String(b.id))) {
      clean = {
        id: String(b.id),
        playing: !!b.playing,
        pos: Math.max(0, Number(b.pos) || 0),
        items,
        index: Math.max(0, Math.min(items.length ? items.length - 1 : 0, Number(b.index) || 0)),
        repeat: !!b.repeat,
        follow: !!b.follow,
        endAt: Number(b.endAt) > 0 ? Number(b.endAt) : null,
        at: Date.now(),
      };
    }
    await pool.query("UPDATE staff_meetings SET jam = $2 WHERE id = $1", [h.meeting.id, clean ? JSON.stringify(clean) : null]);
    res.json({ ok: true });
  })
);
// Spotlight: the host or a co-host puts someone at the top of everyone's list. It is kept on the person, so late joiners see it too.
meetingsRouter.post(
  "/staff/meetings/:code/spotlight",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const identity = String(req.body?.identity || "").slice(0, 80);
    if (!identity) return res.status(400).json({ error: "Choose someone." });
    const people = await h.client.listParticipants(h.room).catch(() => []);
    const on = req.body?.on === true;
    if (on && people.filter((p) => p.attributes && p.attributes.spot).length >= 4) return res.status(400).json({ error: "Up to 4 people can be in the spotlight." });
    await h.client.updateParticipant(h.room, identity, { attributes: { spot: on ? "1" : "" } });
    res.json({ ok: true });
  })
);
meetingsRouter.get(
  "/staff/meetings/:code/floor",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    res.json({ on: !!h.meeting.floor_on, allowed: allowedOf(h.meeting) });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/floor",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const on = req.body?.on === true;
    await pool.query("UPDATE staff_meetings SET floor_on = $2, floor_allowed = '[]' WHERE id = $1", [h.meeting.id, on]);
    const people = await h.client.listParticipants(h.room).catch(() => []);
    for (const p of people) {
      if (p.identity === h.hostIdentity || p.identity === h.caller || cohostsOf(h.meeting).includes(p.identity)) continue;
      if (on) await muteOne(h.client, h.room, p);
      await h.client.updateParticipant(h.room, p.identity, { permission: perm(!on) }).catch(() => {});
    }
    res.json({ on, allowed: [] });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/floor/allow",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    if (!h.meeting.floor_on) return res.status(409).json({ error: "Turn on \"Let only chosen people speak\" first." });
    const identity = String(req.body?.identity || "").slice(0, 80);
    if (!identity || identity === h.hostIdentity) return res.status(400).json({ error: "Choose someone else." });
    const yes = req.body?.allow === true;
    const now = new Set(allowedOf(h.meeting));
    if (yes) now.add(identity);
    else now.delete(identity);
    await pool.query("UPDATE staff_meetings SET floor_allowed = $2 WHERE id = $1", [h.meeting.id, JSON.stringify([...now])]);
    await h.client.updateParticipant(h.room, identity, { permission: perm(yes) }).catch(() => {});
    if (!yes) {
      const people = await h.client.listParticipants(h.room).catch(() => []);
      const p = people.find((x) => x.identity === identity);
      if (p) await muteOne(h.client, h.room, p);
    }
    res.json({ on: true, allowed: [...now] });
  })
);

meetingsRouter.get(
  "/staff/meetings/:code/waiting",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const m = h.meeting;
    const r = await pool.query("SELECT id, name, email, created_at FROM staff_meeting_requests WHERE meeting_id = $1 AND status = 'pending' ORDER BY created_at LIMIT 300", [m.id]);
    res.json({ waiting: r.rows });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/admit",
  controlAuth,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const m = h.meeting;
    const status = req.body?.allow === false ? "denied" : "admitted";
    if (req.body?.all === true) {
      await pool.query("UPDATE staff_meeting_requests SET status = $2 WHERE meeting_id = $1 AND status = 'pending'", [m.id, status]);
    } else {
      await pool.query("UPDATE staff_meeting_requests SET status = $3 WHERE id = $2 AND meeting_id = $1 AND status = 'pending'", [m.id, String(req.body?.id || "").slice(0, 40), status]).catch(() => {});
    }
    res.json({ ok: true });
  })
);

// Only the host chooses co-hosts, while the meeting is running. A co-host can be anyone in the room, staff or guest.
meetingsRouter.post(
  "/staff/meetings/:code/cohost",
  controlAuth,
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    const caller = req.room ? req.room.identity : `staff-${req.staff.staffId}`;
    if (!m || caller !== hostIdentityOf(m) || (req.room && req.room.name !== roomName(m.id))) return res.status(403).json({ error: "Only the person who started the meeting can choose co-hosts." });
    if (m.ended_at) return res.status(410).json({ error: "This meeting has ended." });
    const identity = String(req.body?.identity || "").slice(0, 80);
    if (!identity || identity === hostIdentityOf(m)) return res.status(400).json({ error: "Choose someone else." });
    const on = req.body?.on === true;
    const now = new Set(cohostsOf(m));
    if (on) now.add(identity);
    else now.delete(identity);
    if (now.size > 5) return res.status(400).json({ error: "You can have up to 5 co-hosts." });
    await pool.query("UPDATE staff_meetings SET cohosts = $2 WHERE id = $1", [m.id, JSON.stringify([...now])]);
    const cfg = config();
    if (cfg) {
      const update = { metadata: JSON.stringify({ role: on ? "cohost" : identity.startsWith("guest-") ? "guest" : identity.startsWith("student-") ? "student" : "staff" }) };
      if (m.floor_on) update.permission = perm(on || allowedOf(m).includes(identity));
      await new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).updateParticipant(roomName(m.id), identity, update).catch(() => {});
    }
    res.json({ cohosts: [...now] });
  })
);

meetingsRouter.post(
  "/staff/meetings/:code/end",
  controlAuth,
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    const caller = req.room ? req.room.identity : `staff-${req.staff.staffId}`;
    if (!m || caller !== hostIdentityOf(m) || (req.room && req.room.name !== roomName(m.id))) return res.status(403).json({ error: "Only the person who started the meeting can end it." });
    clearTimeout(timers.get(m.id));
    timers.delete(m.id);
    await endMeeting(m);
    res.json({ ok: true });
  })
);

// For the stage A1 routes (routes/meetingsV2.js): the same room, keys, timers and view as staff meetings.
export { config as meetingConfig, ensureTable as ensureMeetingTables, openMeeting, mint as mintMeetingKey, view as meetingView, armStop as armMeetingStop, isPending as meetingIsPending, overdue as meetingOverdue, endMeeting, newCode as newMeetingCode, roomName as meetingRoomName, hostIdentityOf };