// Staff audio meetings (2026-11-01): a department, faculty or whole-school meeting, audio only, on the same LiveKit
// account as the live lectures (rooms are named "meeting-<id>"). Staff of an institution with the Meetings feature
// (Suite) can start one and get a link; colleagues open it from the app, and guests join from the link with a name and
// e-mail. Everyone joins muted and can raise a hand. Cost control: one meeting runs at most MEETING_MAX_MINUTES
// (default 180) and stops by itself. The start and end times are kept, so the platform admin can trace minutes used.
import crypto from "node:crypto";
import { Router } from "express";
import { AccessToken, RoomServiceClient, TrackSource, TrackType } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { accessFor } from "../lib/entitlements.js";
import { enforcing, whoFromStaff } from "../lib/medvrAccess.js";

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
  if (cfg) await new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).deleteRoom(roomName(m.id)).catch(() => {});
}
const timers = new Map();
const samplers = new Map();
// Once a minute, count who is in the room (LiveKit bills by participant-minute), so cost tracing can show it.
function sample(m) {
  if (samplers.has(m.id)) return;
  const cfg = config();
  if (!cfg) return;
  const client = new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret);
  const t = setInterval(async () => {
    try {
      const people = await client.listParticipants(roomName(m.id));
      if (people.length) await pool.query("UPDATE staff_meetings SET participant_minutes = participant_minutes + $2 WHERE id = $1", [m.id, people.length]);
    } catch {
      /* the room may not exist yet */
    }
  }, 60000);
  t.unref?.();
  samplers.set(m.id, t);
}
function armStop(m) {
  sample(m);
  clearTimeout(timers.get(m.id));
  const left = new Date(m.created_at).getTime() + m.max_minutes * 60000 - Date.now();
  const t = setTimeout(() => {
    timers.delete(m.id);
    endMeeting(m).catch(() => {});
  }, Math.max(1000, Math.min(left, 2 ** 31 - 1)));
  t.unref?.();
  timers.set(m.id, t);
}
async function openMeeting(code) {
  const m = (await pool.query("SELECT * FROM staff_meetings WHERE code = $1", [cleanCode(code)])).rows[0];
  if (m && !m.ended_at && Date.now() > new Date(m.created_at).getTime() + m.max_minutes * 60000) {
    await endMeeting(m);
    m.ended_at = new Date();
  }
  return m;
}
const view = (m, extra = {}) => ({ code: m.code, title: m.title, live: !m.ended_at, startedAt: m.created_at, maxMinutes: m.max_minutes, guests: !!m.guests_ok, instOnly: !!m.inst_only, approval: !!m.approval, ...extra });

async function mint(cfg, { meeting, identity, name, host, guest }) {
  const at = new AccessToken(cfg.key, cfg.secret, { identity, name, ttl: "4h", metadata: JSON.stringify({ role: host ? "host" : guest ? "guest" : "staff" }) });
  at.addGrant({
    room: roomName(meeting.id),
    roomJoin: true,
    canPublish: true,
    canPublishSources: [TrackSource.MICROPHONE], // audio only: no camera, no screen
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: !!host,
  });
  return at.toJwt();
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
  rateLimit({ name: "meeting-wait", max: 900, minutes: 10 }),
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
    res.json({ status: "admitted", url: cfg.url, token, meeting: view(m), host: false });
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
    const mine = (await pool.query("SELECT * FROM staff_meetings WHERE host_id = $1 AND ended_at IS NULL ORDER BY created_at DESC LIMIT 1", [req.staff.staffId])).rows[0];
    if (mine) {
      const still = await openMeeting(mine.code);
      if (!still.ended_at) {
        armStop(still);
        return res.json(view(still));
      }
    }
    const title = String(req.body?.title || "").replace(/\s+/g, " ").trim().slice(0, 120) || "Staff meeting";
    for (let i = 0; i < 5; i++) {
      try {
        const m = (await pool.query("INSERT INTO staff_meetings (code, institution_id, host_id, title, guests_ok, max_minutes, inst_only, approval) VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *", [newCode(), req.staff.institutionId, req.staff.staffId, title, req.body?.guests !== false, maxMin(), req.body?.instOnly === true, req.body?.approval === true])).rows[0];
        armStop(m);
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
    const r = await pool.query(
      `SELECT m.*, s.full_name AS host_name FROM staff_meetings m JOIN staff s ON s.id = m.host_id
       WHERE m.institution_id = $1 AND m.ended_at IS NULL ORDER BY m.created_at DESC LIMIT 50`,
      [req.staff.institutionId]
    );
    const out = [];
    for (const m of r.rows) {
      if (Date.now() > new Date(m.created_at).getTime() + m.max_minutes * 60000) {
        await endMeeting(m);
        continue;
      }
      out.push(view(m, { host: m.host_name, mine: m.host_id === req.staff.staffId }));
    }
    res.json({ meetings: out, allowed: await meetingsAllowed(req.staff) });
  })
);

meetingsRouter.get(
  "/meetings/:code",
  rateLimit({ name: "meeting-info", max: 120, minutes: 10 }),
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m) return res.status(404).json({ error: "This meeting link is not right. Please check it with the person who sent it." });
    res.json(view(m));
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
    if (m.ended_at) return res.status(410).json({ error: "This meeting has ended." });
    const me = (await pool.query("SELECT full_name FROM staff WHERE id = $1", [req.staff.staffId])).rows[0];
    const host = m.host_id === req.staff.staffId;
    const sameInst = String(m.institution_id) === String(req.staff.institutionId);
    if (!host && m.inst_only && !sameInst) return res.status(403).json({ error: "This meeting is only for staff of the host's institution." });
    // Colleagues of the host's institution walk in; staff from elsewhere wait to be admitted when the host asked for that.
    if (!host && m.approval && !sameInst) {
      return res.json(await askToJoin(m, { name: me?.full_name || "Staff", email: req.staff.email || "", identity: `staff-${req.staff.staffId}` }));
    }
    const token = await mint(cfg, { meeting: m, identity: `staff-${req.staff.staffId}`, name: me?.full_name || "Staff", host });
    if (host) armStop(m);
    res.json({ url: cfg.url, token, meeting: view(m), host });
  })
);

// A guest with the link: name and e-mail (kept in the room's name only, nothing is stored).
meetingsRouter.post(
  "/meetings/:code/join-guest",
  rateLimit({ name: "meeting-guest", max: 60, minutes: 10 }),
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Live audio isn't set up on the server yet." });
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m) return res.status(404).json({ error: "This meeting link is not right." });
    if (m.ended_at) return res.status(410).json({ error: "This meeting has ended." });
    if (!m.guests_ok) return res.status(403).json({ error: "This meeting is for staff who are signed in." });
    const name = String(req.body?.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
    const email = String(req.body?.email || "").trim().toLowerCase();
    if (name.length < 2) return res.status(400).json({ error: "Please type your name." });
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || email.length > 120) return res.status(400).json({ error: "Please type a valid e-mail address." });
    const identity = `guest-${crypto.randomUUID()}`;
    if (m.approval) return res.json(await askToJoin(m, { name, email, identity }));
    const token = await mint(cfg, { meeting: m, identity, name, guest: true });
    res.json({ url: cfg.url, token, meeting: view(m), host: false });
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
  if (!m || m.host_id !== req.staff.staffId) {
    res.status(403).json({ error: "Only the person who started the meeting can do this." });
    return null;
  }
  if (m.ended_at) {
    res.status(410).json({ error: "This meeting has ended." });
    return null;
  }
  return { client: new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret), room: roomName(m.id), hostIdentity: `staff-${m.host_id}` };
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
  requireStaff,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const people = await h.client.listParticipants(h.room).catch(() => []);
    let muted = 0;
    for (const p of people) if (p.identity !== h.hostIdentity) muted += await muteOne(h.client, h.room, p);
    res.json({ muted });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/mute",
  requireStaff,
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
  requireStaff,
  ah(async (req, res) => {
    const h = await hostRoom(req, res);
    if (!h) return;
    const identity = String(req.body?.identity || "").slice(0, 80);
    if (!identity || identity === h.hostIdentity) return res.status(400).json({ error: "Choose someone else." });
    await h.client.removeParticipant(h.room, identity).catch(() => {});
    res.json({ ok: true });
  })
);

meetingsRouter.get(
  "/staff/meetings/:code/waiting",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m || m.host_id !== req.staff.staffId) return res.status(403).json({ error: "Only the person who started the meeting can do this." });
    const r = await pool.query("SELECT id, name, email, created_at FROM staff_meeting_requests WHERE meeting_id = $1 AND status = 'pending' ORDER BY created_at LIMIT 300", [m.id]);
    res.json({ waiting: r.rows });
  })
);
meetingsRouter.post(
  "/staff/meetings/:code/admit",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m || m.host_id !== req.staff.staffId) return res.status(403).json({ error: "Only the person who started the meeting can do this." });
    const status = req.body?.allow === false ? "denied" : "admitted";
    if (req.body?.all === true) {
      await pool.query("UPDATE staff_meeting_requests SET status = $2 WHERE meeting_id = $1 AND status = 'pending'", [m.id, status]);
    } else {
      await pool.query("UPDATE staff_meeting_requests SET status = $3 WHERE id = $2 AND meeting_id = $1 AND status = 'pending'", [m.id, String(req.body?.id || "").slice(0, 40), status]).catch(() => {});
    }
    res.json({ ok: true });
  })
);

meetingsRouter.post(
  "/staff/meetings/:code/end",
  requireStaff,
  ah(async (req, res) => {
    await ensureTable();
    const m = await openMeeting(req.params.code);
    if (!m || m.host_id !== req.staff.staffId) return res.status(403).json({ error: "Only the person who started the meeting can end it." });
    clearTimeout(timers.get(m.id));
    timers.delete(m.id);
    await endMeeting(m);
    res.json({ ok: true });
  })
);
