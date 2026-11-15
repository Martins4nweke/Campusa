// Meetings v2, stage B (2026-11-15): messages and voice notes that get through when the sound does not.
// People in a meeting type a message or record a voice note (up to 60 seconds). They go through the Varsitor server,
// not the sound connection, so they still arrive when the sound breaks up; a phone that is offline keeps them and
// sends them when it is back (the page sends each one with its own id, so a note sent twice is kept once).
// A meeting holds at most 20 MB of voice notes. Everything is deleted when the meeting ends (checked every minute,
// and nothing is ever kept longer than a day). Switched off with "Voice notes" in Platform admin > Meetings
// (the room then shows the old live-only messages).
// The room key proves who is asking, as for the field-test log, so guests can use it too. Mounted early in index.js.
import express, { Router } from "express";
import { TokenVerifier } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { rateLimit } from "../lib/security.js";
import { meetingConfig, ensureMeetingTables, openMeeting, meetingRoomName } from "./meetings.js";
import { meetingSettings } from "../lib/meetingRules.js";

export const meetingNotesRouter = Router();
// Counted per person (their room key), not per network: a whole campus can share one address.
const person = (r) => String(r.headers["x-room-token"] || "").slice(-40);

export const NOTE_MAX_MS = 60000;
export const NOTE_MAX_BYTES = 1536 * 1024; // a 60-second note at low quality is about 150 KB; this leaves room
export const MEETING_CAP_BYTES = 20 * 1024 * 1024;
export const TEXT_MAX = 500;

let ready = null;
export function ensureNotesTable() {
  if (!ready) {
    ready = (async () => {
      await ensureMeetingTables();
      await pool.query(`CREATE TABLE IF NOT EXISTS meeting_notes (
        id          BIGSERIAL PRIMARY KEY,
        meeting_id  UUID NOT NULL,
        client_id   TEXT NOT NULL,
        who         TEXT NOT NULL,
        name        TEXT,
        kind        TEXT NOT NULL,
        body        TEXT,
        audio       BYTEA,
        mime        TEXT,
        duration_ms INTEGER,
        bytes       INTEGER NOT NULL DEFAULT 0,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
        UNIQUE (meeting_id, client_id)
      )`);
      await pool.query("CREATE INDEX IF NOT EXISTS meeting_notes_meeting_idx ON meeting_notes (meeting_id, id)");
    })().catch((e) => {
      ready = null;
      throw e;
    });
  }
  return ready;
}

// Delete the notes of meetings that have ended, and anything older than a day.
export async function purgeMeetingNotes() {
  await ensureNotesTable();
  const a = await pool.query("DELETE FROM meeting_notes n USING staff_meetings m WHERE m.id = n.meeting_id AND m.ended_at IS NOT NULL");
  const b = await pool.query("DELETE FROM meeting_notes WHERE created_at < now() - interval '1 day'");
  return a.rowCount + b.rowCount;
}
if (process.env.NODE_ENV !== "test") {
  const t = setInterval(() => purgeMeetingNotes().catch(() => {}), 60000);
  t.unref?.();
}

// Who is asking: the room key of this meeting (header x-room-token).
async function inRoom(req, res) {
  const cfg = meetingConfig();
  const rt = req.headers["x-room-token"];
  if (!cfg || !rt) {
    res.status(401).json({ error: "Join the meeting first." });
    return null;
  }
  let claims;
  try {
    claims = await new TokenVerifier(cfg.key, cfg.secret).verify(String(rt));
  } catch {
    res.status(401).json({ error: "Your meeting session has expired. Open the meeting link again." });
    return null;
  }
  await ensureNotesTable();
  const m = await openMeeting(req.params.code);
  if (!m || claims.video?.room !== meetingRoomName(m.id)) {
    res.status(403).json({ error: "You are not in this meeting." });
    return null;
  }
  if (m.ended_at) {
    res.status(410).json({ error: "This meeting has ended." });
    return null;
  }
  let role = "";
  try {
    role = JSON.parse(claims.metadata || "{}").role || "";
  } catch {
    /* no role */
  }
  const on = (await meetingSettings(m.institution_id)).features.voiceNotes;
  return { m, who: String(claims.sub || "?"), name: claims.name || "Guest", host: role === "host" || role === "cohost", on };
}

const used = async (meetingId) => Number((await pool.query("SELECT COALESCE(sum(bytes), 0)::bigint AS b FROM meeting_notes WHERE meeting_id = $1", [meetingId])).rows[0].b);
const cleanId = (v) => String(v || "").replace(/[^A-Za-z0-9_-]/g, "").slice(0, 64);
const view = (n, me) => ({ id: Number(n.id), clientId: n.client_id, who: n.who, name: n.name, kind: n.kind, text: n.body || "", ms: n.duration_ms || 0, bytes: n.bytes, at: n.created_at, mine: n.who === me });

// The notes after a given id (the page asks every few seconds; usually the answer is empty).
meetingNotesRouter.get(
  "/meetings/:code/notes",
  rateLimit({ name: "meeting-notes-read", max: 900, who: person, minutes: 10 }),
  ah(async (req, res) => {
    const me = await inRoom(req, res);
    if (!me) return;
    if (!me.on) return res.json({ on: false, notes: [] });
    const after = Math.max(0, Number(req.query.after) || 0);
    const r = await pool.query(
      "SELECT id, client_id, who, name, kind, body, duration_ms, bytes, created_at FROM meeting_notes WHERE meeting_id = $1 AND id > $2 ORDER BY id DESC LIMIT 100",
      [me.m.id, after]
    );
    res.json({ on: true, notes: r.rows.reverse().map((n) => view(n, me.who)), used: await used(me.m.id), cap: MEETING_CAP_BYTES, maxMs: NOTE_MAX_MS });
  })
);

// A typed message: JSON { clientId, text }.
// A voice note: the recording itself as the body (Content-Type audio/...), with x-note-id and x-note-ms headers.
meetingNotesRouter.post(
  "/meetings/:code/notes",
  rateLimit({ name: "meeting-notes-send", max: 120, who: person, minutes: 10 }),
  express.raw({ type: ["audio/*", "video/webm", "application/octet-stream"], limit: NOTE_MAX_BYTES + 1024 }),
  ah(async (req, res) => {
    const me = await inRoom(req, res);
    if (!me) return;
    if (!me.on) return res.status(403).json({ error: "Voice notes and messages are switched off for this meeting." });
    const voice = Buffer.isBuffer(req.body);
    const clientId = cleanId(voice ? req.headers["x-note-id"] : req.body?.clientId);
    if (!clientId) return res.status(400).json({ error: "Missing note id." });
    const existing = (await pool.query("SELECT id, client_id, who, name, kind, body, duration_ms, bytes, created_at FROM meeting_notes WHERE meeting_id = $1 AND client_id = $2", [me.m.id, clientId])).rows[0];
    if (existing) return res.json({ note: view(existing, me.who), again: true }); // sent before (the page did not hear back)
    let row;
    if (voice) {
      const ms = Math.round(Number(req.headers["x-note-ms"]) || 0);
      const mime = String(req.headers["content-type"] || "audio/webm").split(";")[0].slice(0, 40);
      if (!req.body.length) return res.status(400).json({ error: "The recording is empty." });
      if (req.body.length > NOTE_MAX_BYTES) return res.status(413).json({ error: "This voice note is too big." });
      if (ms > NOTE_MAX_MS + 2000) return res.status(413).json({ error: "A voice note can be up to 60 seconds." });
      if ((await used(me.m.id)) + req.body.length > MEETING_CAP_BYTES) return res.status(413).json({ error: "This meeting's space for voice notes is full (20 MB). Type a message instead.", full: true });
      row = (
        await pool.query(
          `INSERT INTO meeting_notes (meeting_id, client_id, who, name, kind, audio, mime, duration_ms, bytes)
           VALUES ($1,$2,$3,$4,'voice',$5,$6,$7,$8) ON CONFLICT (meeting_id, client_id) DO NOTHING
           RETURNING id, client_id, who, name, kind, body, duration_ms, bytes, created_at`,
          [me.m.id, clientId, me.who, me.name, req.body, mime, Math.max(0, ms), req.body.length]
        )
      ).rows[0];
    } else {
      const text = String(req.body?.text || "").trim().slice(0, TEXT_MAX);
      if (!text) return res.status(400).json({ error: "Type a message first." });
      row = (
        await pool.query(
          `INSERT INTO meeting_notes (meeting_id, client_id, who, name, kind, body, bytes)
           VALUES ($1,$2,$3,$4,'text',$5,0) ON CONFLICT (meeting_id, client_id) DO NOTHING
           RETURNING id, client_id, who, name, kind, body, duration_ms, bytes, created_at`,
          [me.m.id, clientId, me.who, me.name, text]
        )
      ).rows[0];
    }
    if (!row) row = (await pool.query("SELECT id, client_id, who, name, kind, body, duration_ms, bytes, created_at FROM meeting_notes WHERE meeting_id = $1 AND client_id = $2", [me.m.id, clientId])).rows[0];
    res.json({ note: view(row, me.who) });
  })
);

// Play a voice note.
meetingNotesRouter.get(
  "/meetings/:code/notes/:id/audio",
  rateLimit({ name: "meeting-notes-audio", max: 600, who: person, minutes: 10 }),
  ah(async (req, res) => {
    const me = await inRoom(req, res);
    if (!me) return;
    if (!me.on) return res.status(403).json({ error: "Voice notes are switched off." });
    const n = (await pool.query("SELECT audio, mime FROM meeting_notes WHERE meeting_id = $1 AND id = $2 AND kind = 'voice'", [me.m.id, Number(req.params.id) || 0])).rows[0];
    if (!n) return res.status(404).json({ error: "This voice note is no longer here." });
    res.set("Content-Type", n.mime || "audio/webm");
    res.set("Cache-Control", "private, max-age=3600");
    res.send(n.audio);
  })
);

// Delete a note: the person who sent it, or the host / a co-host.
meetingNotesRouter.delete(
  "/meetings/:code/notes/:id",
  ah(async (req, res) => {
    const me = await inRoom(req, res);
    if (!me) return;
    const r = await pool.query("DELETE FROM meeting_notes WHERE meeting_id = $1 AND id = $2 AND ($3 OR who = $4)", [me.m.id, Number(req.params.id) || 0, me.host, me.who]);
    if (!r.rowCount) return res.status(403).json({ error: "Only the person who sent it, or the host, can delete this." });
    res.json({ ok: true });
  })
);
