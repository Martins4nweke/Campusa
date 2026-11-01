// MedVR Study live lectures (2026-11-01, step 1). A Study lecturer starts a lecture and gets a link; students open the
// link, type a name and join with no account. Uses the same LiveKit service as Varsitor (LIVEKIT_URL, LIVEKIT_API_KEY,
// LIVEKIT_API_SECRET) but its own rooms, named "study-<id>". Only the lecturer pays (a Study plan or the free trial).
import { Router } from "express";
import crypto from "node:crypto";
import { AccessToken, RoomServiceClient, TrackSource } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { requireStudyUser, ensureStudyTables } from "../lib/studyAuth.js";
import { medvrAccess } from "../lib/medvrAccess.js";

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

const open = async (code) => (await pool.query("SELECT * FROM study_lectures WHERE code = $1", [cleanCode(code)])).rows[0];
const view = (l) => ({ code: l.code, title: l.title, live: !l.ended_at });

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
    if (mine) return res.json(view(mine));
    const title = String(req.body?.title || "").trim().slice(0, 120) || "Live lecture";
    for (let i = 0; i < 5; i++) {
      try {
        const l = (await pool.query("INSERT INTO study_lectures (code, host_id, title) VALUES ($1,$2,$3) RETURNING *", [newCode(), who.id, title])).rows[0];
        return res.json(view(l));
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
    res.json({ url: cfg.url, token, lecture: view(l) });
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
    await pool.query("UPDATE study_lectures SET ended_at = COALESCE(ended_at, now()) WHERE id = $1", [l.id]);
    const cfg = config();
    if (cfg) await new RoomServiceClient(cfg.httpUrl, cfg.key, cfg.secret).deleteRoom(roomName(l.id)).catch(() => {});
    res.json({ ok: true });
  })
);