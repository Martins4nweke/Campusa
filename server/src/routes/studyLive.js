// Ossevia Study live lectures (2026-11-01, step 1). A Study lecturer starts a lecture and gets a link; students open the
// link, type a name and join with no account. Uses the same LiveKit service as Varsitor (LIVEKIT_URL, LIVEKIT_API_KEY,
// LIVEKIT_API_SECRET) but its own rooms, named "study-<id>". Only the lecturer pays (a Study plan or the free trial).
import express, { Router } from "express";
import crypto from "node:crypto";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { requireStudyUser, ensureStudyTables } from "../lib/studyAuth.js";
import { medvrAccess } from "../lib/medvrAccess.js";
import { liveLimitsFor, LIVE_TRIAL } from "../lib/pricing.js";
import { allowed as voiceAllowed, sendVoiceSession, sendIntent } from "./medvrVoice.js";

export const studyLiveRouter = Router();

function config() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return { url, key, secret, httpUrl: url.replace(/^wss:/, "https:").replace(/^ws:/, "http:") };
}
const roomName = (id) => `study-${id}`;
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"; // no 0/O/1/I/L
const newCode = () => Array.from(crypto.randomBytes(8), (b) => ALPHABET[b % ALPHABET.length]).join("");
const cleanCode = (c) => String(c || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 12);

let ready = null;
function ensureLiveTable() {
  if (!ready) {
    ready = (async () => {
      await ensureStudyTables();
      await pool.query(`CREATE TABLE IF NOT EXISTS study_lectures (
        id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
        code       TEXT NOT NULL UNIQUE,
        host_id    UUID NOT NULL,
        title      TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        ended_at   TIMESTAMPTZ
      )`);
      await pool.query("ALTER TABLE study_lectures ADD COLUMN IF NOT EXISTS max_minutes INTEGER");
      await pool.query("ALTER TABLE study_lectures ADD COLUMN IF NOT EXISTS participant_minutes INTEGER NOT NULL DEFAULT 0");
      await pool.query("CREATE INDEX IF NOT EXISTS study_lectures_host_idx ON study_lectures (host_id, ended_at)");
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

async function mint(cfg, { lecture, identity, name, role }) {
  const at = new AccessToken(cfg.key, cfg.secret, { identity, name, ttl: "8h", metadata: JSON.stringify({ role }) });
  at.addGrant({
    room: roomName(lecture.id),
    roomJoin: true,
    canPublish: role === "lecturer", // students watch and listen; the lecturer can let them speak later
    canPublishSources: [TrackSource.CAMERA, TrackSource.MICROPHONE], // no screen sharing (the 3D lab and notes are shared in step 2)
    canSubscribe: true,
    canPublishData: true,
    roomAdmin: role === "lecturer",
  });
  return at.toJwt();
}

// ---- Hours cap (protects the LiveKit bill) ----
// Each lecturer gets LIVE hours a calendar month (UTC): STUDY_LIVE_HOURS_PER_MONTH, default 12 on a paid plan (was 20 before
// stage 87) and
// STUDY_LIVE_TRIAL_HOURS, default 2 on the free trial. One lecture never counts or runs for more than 4 hours.
// A lecture stops by itself when its time is up, and a forgotten open lecture is closed the same way.
const MAX_LECTURE_MIN = 240;

// Stage 88: what a lecturer may do comes from the plan they pay for (lib/pricing.js): students per lecture and live hours a
// month. The best of their running paid plans counts. On the free trial it is LIVE_TRIAL (STUDY_LIVE_TRIAL_HOURS can
// change the trial hours).
async function limitsFor(hostId) {
  const r = await pool.query(
    `SELECT plan_key FROM entitlements WHERE scope = 'person' AND holder_id = $1 AND source IN ('paid','granted')
       AND clock_started_at IS NOT NULL AND clock_started_at + (remaining_sec * interval '1 second') > now()`,
    [hostId]
  );
  if (!r.rows.length) return { paid: false, students: LIVE_TRIAL.students, hoursPerMonth: hoursEnv("STUDY_LIVE_TRIAL_HOURS", LIVE_TRIAL.hoursPerMonth) };
  let best = { students: 0, hoursPerMonth: 0 };
  for (const row of r.rows) {
    const l = liveLimitsFor(row.plan_key);
    if (l.students * l.hoursPerMonth > best.students * best.hoursPerMonth) best = l;
  }
  return { paid: true, ...best };
}
const hoursEnv = (name, dflt) => {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n >= 0 ? n : dflt;
};
async function usedMinutes(hostId) {
  const r = await pool.query(
    `SELECT COALESCE(SUM(LEAST(EXTRACT(EPOCH FROM (COALESCE(ended_at, now()) - created_at)) / 60, COALESCE(max_minutes, $2))), 0) AS m
       FROM study_lectures WHERE host_id = $1 AND created_at >= date_trunc('month', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'`,
    [hostId, MAX_LECTURE_MIN]
  );
  return Math.round(Number(r.rows[0].m) || 0);
}
async function liveBudget(hostId) {
  const lim = await limitsFor(hostId).catch(() => ({ paid: false, students: LIVE_TRIAL.students, hoursPerMonth: LIVE_TRIAL.hoursPerMonth }));
  const capMin = Math.round(lim.hoursPerMonth * 60);
  const used = await usedMinutes(hostId);
  return { paid: lim.paid, capMin, usedMin: used, leftMin: Math.max(0, capMin - used), maxStudents: lim.students, hasLive: lim.hoursPerMonth > 0 };
}
const samplers = new Map();
// Once a minute, count who is in the room (LiveKit bills by participant-minute), so cost tracing can show it.
function sample(l) {
  if (samplers.has(l.id)) return;
  const cfg = config();
  if (!cfg) return;
  const client = new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret);
  const t = setInterval(async () => {
    try {
      const people = await client.listParticipants(roomName(l.id));
      if (people.length) await pool.query("UPDATE study_lectures SET participant_minutes = participant_minutes + $2 WHERE id = $1", [l.id, people.length]);
    } catch {
      /* the room may not exist yet */
    }
  }, 60000);
  t.unref?.();
  samplers.set(l.id, t);
}
async function endLecture(l) {
  clearInterval(samplers.get(l.id));
  samplers.delete(l.id);
  await pool.query("UPDATE study_lectures SET ended_at = COALESCE(ended_at, now()) WHERE id = $1", [l.id]);
  await ensureNotesTable().then(() => pool.query("DELETE FROM study_lecture_notes WHERE lecture_id = $1", [l.id])).catch(() => {});
  const cfg = config();
  if (cfg) await new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).deleteRoom(roomName(l.id)).catch(() => {});
}
const timers = new Map();
function armStop(l) {
  sample(l);
  clearTimeout(timers.get(l.id));
  const left = new Date(l.created_at).getTime() + (l.max_minutes || MAX_LECTURE_MIN) * 60000 - Date.now();
  const t = setTimeout(() => {
    timers.delete(l.id);
    endLecture(l).catch(() => {});
  }, Math.max(1000, Math.min(left, 2 ** 31 - 1)));
  t.unref?.();
  timers.set(l.id, t);
}
// Returns the lecture, or ends it (and returns it ended) when its time is up.
async function open(code) {
  const l = (await pool.query("SELECT * FROM study_lectures WHERE code = $1", [cleanCode(code)])).rows[0];
  if (l && !l.ended_at && Date.now() > new Date(l.created_at).getTime() + (l.max_minutes || MAX_LECTURE_MIN) * 60000) {
    await endLecture(l);
    l.ended_at = new Date();
  }
  return l;
}
const view = (l) => ({ code: l.code, title: l.title, live: !l.ended_at });
const budgetView = (b) => ({ paid: b.paid, hasLive: b.hasLive, maxStudents: b.maxStudents, hoursCap: +(b.capMin / 60).toFixed(1), hoursUsed: +(b.usedMin / 60).toFixed(1), hoursLeft: +(b.leftMin / 60).toFixed(1) });

// The lecturer starts a lecture (or gets back the one still open). Needs a lecturer account with an active plan or trial.
studyLiveRouter.post(
  "/study/live",
  requireStudyUser,
  ah(async (req, res) => {
    if (req.study.role !== "lecturer") return res.status(403).json({ error: "Only lecturers can start a live lecture." });
    if (!config()) return res.status(503).json({ error: "Live lectures are not set up on the server yet." });
    await ensureLiveTable();
    const who = { kind: "staff", id: req.study.studyUserId, institutionId: null, departmentId: null, email: req.study.email, planKey: "lecturer", study: true };
    const acc = await medvrAccess(who);
    if (!acc.allowed) return res.status(402).json({ error: "Your free trial has ended. Please subscribe to start a live lecture." });
    const mine = (await pool.query("SELECT * FROM study_lectures WHERE host_id = $1 AND ended_at IS NULL ORDER BY created_at DESC LIMIT 1", [who.id])).rows[0];
    if (mine) {
      const still = await open(mine.code);
      if (!still.ended_at) {
        armStop(still);
        return res.json(view(still));
      }
    }
    const budget = await liveBudget(who.id);
    if (!budget.hasLive) {
      return res.status(402).json({ needsLivePlan: true, error: "Your plan does not include live lectures. Choose a Live plan on the Plan and billing page to give live lectures." });
    }
    if (budget.leftMin < 5) {
      return res.status(402).json({
        error: budget.paid
          ? `You have used your ${budgetView(budget).hoursCap} live-lecture hours for this month. They start again on the 1st. Please write to info@divinetech.Africa if you need more.`
          : `Your free trial includes ${budgetView(budget).hoursCap} hours of live lectures and you have used them. Subscribe to get more.`,
      });
    }
    const maxMin = Math.min(MAX_LECTURE_MIN, budget.leftMin);
    const title = String(req.body?.title || "").trim().slice(0, 120) || "Live lecture";
    for (let i = 0; i < 5; i++) {
      try {
        const l = (await pool.query("INSERT INTO study_lectures (code, host_id, title, max_minutes) VALUES ($1,$2,$3,$4) RETURNING *", [newCode(), who.id, title, maxMin])).rows[0];
        armStop(l);
        return res.json({ ...view(l), minutesAllowed: maxMin });
      } catch (e) {
        if (e.code !== "23505") throw e; // a code clash: try another
      }
    }
    res.status(500).json({ error: "Could not start the lecture. Please try again." });
  })
);

// Anyone with the link can see the title and whether it is still live.
studyLiveRouter.get(
  "/study/live/:code",
  rateLimit({ name: "study-live-info", max: 120, minutes: 10 }),
  ah(async (req, res) => {
    await ensureLiveTable();
    const l = await open(req.params.code);
    if (!l) return res.status(404).json({ error: "This lecture link is not right. Please check it with your lecturer." });
    res.json(view(l));
  })
);

// The lecturer's own token (publishes camera and voice).
studyLiveRouter.post(
  "/study/live/:code/host",
  requireStudyUser,
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Live lectures are not set up on the server yet." });
    await ensureLiveTable();
    const l = await open(req.params.code);
    if (!l || l.host_id !== req.study.studyUserId) return res.status(403).json({ error: "This is not your lecture." });
    if (l.ended_at) return res.status(410).json({ error: "This lecture has ended." });
    const full = (await pool.query("SELECT full_name FROM study_users WHERE id = $1", [req.study.studyUserId])).rows[0]?.full_name || "Lecturer";
    const token = await mint(cfg, { lecture: l, identity: `host-${l.host_id}`, name: full, role: "lecturer" });
    armStop(l);
    const minutesLeft = Math.max(0, Math.round((new Date(l.created_at).getTime() + (l.max_minutes || MAX_LECTURE_MIN) * 60000 - Date.now()) / 60000));
    res.json({ url: cfg.url, token, lecture: view(l), minutesLeft });
  })
);

// How many live hours the lecturer has left this month.
studyLiveRouter.get(
  "/study/live-usage",
  requireStudyUser,
  ah(async (req, res) => {
    if (req.study.role !== "lecturer") return res.status(403).json({ error: "Only lecturers give live lectures." });
    await ensureLiveTable();
    res.json(budgetView(await liveBudget(req.study.studyUserId)));
  })
);

// ---- Voice in the live lab (lecturer only) ----
// Same speech service and interpreter as Varsitor's lab (OPENAI_API_KEY on this service), for the host of an open lecture.
async function ownOpenLecture(req, res) {
  const l = await open(req.params.code);
  if (!l || l.host_id !== req.study.studyUserId) {
    res.status(403).json({ error: "This is not your lecture." });
    return null;
  }
  if (l.ended_at) {
    res.status(410).json({ error: "This lecture has ended." });
    return null;
  }
  return l;
}
studyLiveRouter.post(
  "/study/live/:code/voice-session",
  requireStudyUser,
  ah(async (req, res) => {
    await ensureLiveTable();
    if (!(await ownOpenLecture(req, res))) return;
    if (!voiceAllowed(`study-${req.study.studyUserId}`)) return res.status(429).json({ error: "Too many voice sessions this hour. Try again later or type a phrase." });
    return sendVoiceSession(req, res, `study ${req.study.studyUserId}`);
  })
);
studyLiveRouter.post(
  "/study/live/:code/intent",
  requireStudyUser,
  ah(async (req, res) => {
    await ensureLiveTable();
    if (!(await ownOpenLecture(req, res))) return;
    if (!voiceAllowed(`study-${req.study.studyUserId}`, "intent", 900)) return res.status(429).json({ error: "Too many requests this hour." });
    return sendIntent(req, res);
  })
);

// A student joins with just a name.
studyLiveRouter.post(
  "/study/live/:code/join",
  rateLimit({ name: "study-live-join", max: 60, minutes: 10 }),
  ah(async (req, res) => {
    const cfg = config();
    if (!cfg) return res.status(503).json({ error: "Live lectures are not set up on the server yet." });
    await ensureLiveTable();
    const l = await open(req.params.code);
    if (!l) return res.status(404).json({ error: "This lecture link is not right. Please check it with your lecturer." });
    if (l.ended_at) return res.status(410).json({ error: "This lecture has ended." });
    const name = String(req.body?.name || "").replace(/\s+/g, " ").trim().slice(0, 60);
    if (name.length < 2) return res.status(400).json({ error: "Please type your name." });
    // stage 87: a full lecture does not take more students (people already inside are counted; the lecturer is not)
    const lim = await limitsFor(l.host_id).catch(() => ({ students: LIVE_TRIAL.students }));
    try {
      const people = await new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).listParticipants(roomName(l.id));
      if (people.filter((p) => String(p.identity).startsWith("s-")).length >= lim.students) {
        return res.status(409).json({ error: `This lecture is full (${lim.students} students). Please ask your lecturer.` });
      }
    } catch {
      /* the room does not exist yet: nobody is in it */
    }
    const token = await mint(cfg, { lecture: l, identity: `s-${crypto.randomUUID()}`, name, role: "student" });
    res.json({ url: cfg.url, token, lecture: view(l) });
  })
);

// The lecturer ends the lecture; everyone is disconnected.
studyLiveRouter.post(
  "/study/live/:code/end",
  requireStudyUser,
  ah(async (req, res) => {
    await ensureLiveTable();
    const l = await open(req.params.code);
    if (!l || l.host_id !== req.study.studyUserId) return res.status(403).json({ error: "This is not your lecture." });
    clearTimeout(timers.get(l.id));
    timers.delete(l.id);
    await endLecture(l);
    res.json({ ok: true });
  })
);

// ---- Notes shown to students (step 2) ----
// The lecturer's notes live in their own browser, so the one the lecturer shows is copied here for the length of the
// lecture, so students can open it. Typed and Word notes (HTML) and PDFs. Deleted when the lecture ends.
// Mounted in study.js BEFORE the small JSON reader, because a note can be several MB.
export const studyLiveNotesRouter = Router();
const MAX_NOTE_BYTES = 12 * 1024 * 1024;
const MAX_LECTURE_BYTES = 40 * 1024 * 1024;
let notesReady = null;
function ensureNotesTable() {
  if (!notesReady) {
    notesReady = (async () => {
      await ensureLiveTable();
      await pool.query(`CREATE TABLE IF NOT EXISTS study_lecture_notes (
        lecture_id UUID NOT NULL,
        note_id    TEXT NOT NULL,
        name       TEXT NOT NULL,
        kind       TEXT NOT NULL CHECK (kind IN ('html','pdf')),
        body       BYTEA NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
        PRIMARY KEY (lecture_id, note_id)
      )`);
    })().catch((e) => {
      notesReady = null;
      throw e;
    });
  }
  return notesReady;
}
const cleanId = (v) => String(v || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);

studyLiveNotesRouter.put(
  "/study/live/:code/note/:noteId",
  requireStudyUser,
  express.raw({ type: "*/*", limit: MAX_NOTE_BYTES }),
  ah(async (req, res) => {
    await ensureNotesTable();
    const l = await open(req.params.code);
    if (!l || l.host_id !== req.study.studyUserId) return res.status(403).json({ error: "This is not your lecture." });
    if (l.ended_at) return res.status(410).json({ error: "This lecture has ended." });
    const id = cleanId(req.params.noteId);
    const kind = req.query.kind === "pdf" ? "pdf" : req.query.kind === "html" ? "html" : null;
    const body = Buffer.isBuffer(req.body) ? req.body : null;
    if (!id || !kind || !body || !body.length) return res.status(400).json({ error: "That note could not be shared." });
    if (kind === "pdf" && body.subarray(0, 5).toString("latin1") !== "%PDF-") return res.status(400).json({ error: "That is not a PDF file." });
    const used = Number((await pool.query("SELECT COALESCE(SUM(octet_length(body)),0) AS n FROM study_lecture_notes WHERE lecture_id = $1 AND note_id <> $2", [l.id, id])).rows[0].n);
    if (used + body.length > MAX_LECTURE_BYTES) return res.status(413).json({ error: "Too much has been shared in this lecture." });
    const name = String(req.query.name || "Notes").slice(0, 120);
    await pool.query(
      `INSERT INTO study_lecture_notes (lecture_id, note_id, name, kind, body) VALUES ($1,$2,$3,$4,$5)
       ON CONFLICT (lecture_id, note_id) DO UPDATE SET name = $3, kind = $4, body = $5`,
      [l.id, id, name, kind, body]
    );
    res.json({ ok: true });
  })
);

// Anyone in the lecture (they have the link) reads the note.
studyLiveNotesRouter.get(
  "/study/live/:code/note/:noteId",
  rateLimit({ name: "study-live-note", max: 240, minutes: 10 }),
  ah(async (req, res) => {
    await ensureNotesTable();
    const l = await open(req.params.code);
    if (!l || l.ended_at) return res.status(404).json({ error: "Not found." });
    const n = (await pool.query("SELECT name, kind, body FROM study_lecture_notes WHERE lecture_id = $1 AND note_id = $2", [l.id, cleanId(req.params.noteId)])).rows[0];
    if (!n) return res.status(404).json({ error: "The lecturer has not shared this note yet." });
    if (req.query.file === "1" && n.kind === "pdf") {
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Cache-Control", "private, max-age=600");
      return res.end(n.body);
    }
    res.json({ id: cleanId(req.params.noteId), name: n.name, kind: n.kind, html: n.kind === "html" ? n.body.toString("utf8") : undefined });
  })
);
