// Document share in meetings (2026-11-17). Anyone in a meeting can share a PDF, a Word file, pictures, a text file, or
// a PowerPoint that their own browser has turned into slide pictures. The file is stored once (lecture media storage,
// under meetings/<meeting id>/docs) and each device downloads it once and draws it itself, so it is sharp and
// following page turns costs only tiny data messages, never a LiveKit screen-share video. Who is sharing, and the page,
// travel as data messages in the room (topic "doc"); this route only stores and hands out the files.
//
// Callers prove they are in the meeting with their room key (header x-room-token), as for meeting messages.
import { Router } from "express";
import multer from "multer";
import mammoth from "mammoth";
import { randomUUID } from "crypto";
import { TokenVerifier } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { lectureMedia } from "../lib/storage.js";
import { sniffKind } from "../lib/uploadRules.js";
import { rateLimit } from "../lib/security.js";
import { meetingConfig, ensureMeetingTables, openMeeting, meetingRoomName } from "./meetings.js";
import { notesToHtml } from "./lectureDocuments.js";

export const meetingDocumentsRouter = Router();

const MB = 1024 * 1024;
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 40 * MB, files: 120 } });
const URL_SECONDS = 4 * 60 * 60;
const MAX_DOCS = 40; // per meeting

let ready = null;
function ensureTable() {
  if (!ready) {
    ready = pool
      .query(`
        CREATE TABLE IF NOT EXISTS meeting_documents (
          id          UUID PRIMARY KEY,
          meeting_id  UUID NOT NULL,
          name        TEXT NOT NULL,
          kind        TEXT NOT NULL CHECK (kind IN ('pdf', 'html', 'images')),
          keys        JSONB NOT NULL,
          slides      BOOLEAN NOT NULL DEFAULT false,
          shared_by   TEXT NOT NULL,
          shared_name TEXT,
          created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
        );
        CREATE INDEX IF NOT EXISTS meeting_documents_meeting_idx ON meeting_documents (meeting_id, created_at);
      `)
      .catch((e) => {
        ready = null;
        throw e;
      });
  }
  return ready;
}

// Who is calling, from their room key: { meeting, identity, name, canControl }.
async function caller(req) {
  const cfg = meetingConfig();
  const rt = req.headers["x-room-token"];
  if (!cfg || !rt) throw Object.assign(new Error("Not in this meeting."), { status: 401 });
  let claims;
  try {
    claims = await new TokenVerifier(cfg.key, cfg.secret).verify(String(rt));
  } catch {
    throw Object.assign(new Error("Your meeting session has expired. Rejoin the meeting."), { status: 401 });
  }
  await ensureMeetingTables();
  const meeting = await openMeeting(req.params.code);
  if (!meeting || claims.video?.room !== meetingRoomName(meeting.id)) throw Object.assign(new Error("Not in this meeting."), { status: 403 });
  let role = "";
  try {
    role = JSON.parse(claims.metadata || "{}").role || "";
  } catch {
    /* no role */
  }
  await ensureTable();
  return { meeting, identity: String(claims.sub || ""), name: claims.name || null, canControl: role === "host" || role === "cohost" };
}
const fail = (res, e) => res.status(e.status || 500).json({ error: e.message });

const titleFrom = (name, fallback) => (String(name || "").replace(/\.[a-z0-9]+$/i, "").replace(/[_]+/g, " ").trim() || fallback).slice(0, 120);

async function signed(row) {
  const keys = row.keys;
  const base = { id: row.id, name: row.name, kind: row.kind, slides: row.slides, sharedBy: row.shared_by, sharedName: row.shared_name };
  if (row.kind === "images") {
    const map = await lectureMedia.signedUrls(keys, URL_SECONDS);
    return { ...base, urls: keys.map((k) => map[k] || null), pages: keys.length };
  }
  return { ...base, url: await lectureMedia.signedUrl(keys[0], URL_SECONDS) };
}

// Share: one PDF / Word / text file, or pictures (several = one per page; a converted PowerPoint is sent as pictures
// with slides=1 and the presentation's name).
meetingDocumentsRouter.post(
  "/meetings/:code/documents",
  rateLimit({ name: "meeting-doc", max: 30, minutes: 10, who: (req) => `${req.params.code}:${req.ip}`, message: "Too many documents shared at once. Wait a few minutes." }),
  upload.array("files", 120),
  ah(async (req, res) => {
    let me;
    try {
      me = await caller(req);
    } catch (e) {
      return fail(res, e);
    }
    const count = (await pool.query("SELECT count(*)::int AS n FROM meeting_documents WHERE meeting_id = $1", [me.meeting.id])).rows[0].n;
    if (count >= MAX_DOCS) return res.status(400).json({ error: `This meeting already has ${MAX_DOCS} shared documents.` });
    const files = req.files || [];
    if (!files.length) return res.status(400).json({ error: "Choose a file to share." });
    const id = randomUUID();
    const base = `meetings/${me.meeting.id}/docs/${id}`;
    const kinds = files.map((f) => sniffKind(f.buffer, String(f.mimetype || "").toLowerCase()).kind);
    const isImage = (k) => k === "jpeg" || k === "png" || k === "webp";
    let kind;
    let keys = [];
    let name;
    const slides = req.body?.slides === "1";
    if (kinds.every(isImage)) {
      const ordered = files.map((f, i) => ({ f, k: kinds[i] })).sort((a, b) => a.f.originalname.localeCompare(b.f.originalname, undefined, { numeric: true }));
      for (let i = 0; i < ordered.length; i++) {
        const ext = { jpeg: "jpg", png: "png", webp: "webp" }[ordered[i].k];
        const key = `${base}-${String(i + 1).padStart(3, "0")}.${ext}`;
        await lectureMedia.uploadBuffer(key, ordered[i].f.buffer, ordered[i].f.mimetype);
        keys.push(key);
      }
      kind = "images";
      name = titleFrom(req.body?.name || (files.length === 1 ? files[0].originalname : ""), slides ? "Slides" : "Pictures");
    } else if (files.length !== 1) {
      return res.status(400).json({ error: "Share one PDF or Word file at a time (several files at once must all be pictures)." });
    } else if (kinds[0] === "pdf") {
      keys = [`${base}.pdf`];
      await lectureMedia.uploadBuffer(keys[0], files[0].buffer, "application/pdf");
      kind = "pdf";
      name = titleFrom(req.body?.name || files[0].originalname, "Document");
    } else if (/\.docx$/i.test(files[0].originalname) && (kinds[0] === "ooxml" || kinds[0] === "zip")) {
      const { value } = await mammoth.convertToHtml({ buffer: files[0].buffer });
      keys = [`${base}.html`];
      await lectureMedia.uploadBuffer(keys[0], Buffer.from(value || "<p>(This Word file has no text.)</p>"), "text/plain");
      kind = "html";
      name = titleFrom(req.body?.name || files[0].originalname, "Document");
    } else if (/\.pptx?$/i.test(files[0].originalname)) {
      return res.status(400).json({ error: "Reload the meeting page and share the PowerPoint again (your browser turns it into slides first)." });
    } else if (kinds[0] === "text") {
      keys = [`${base}.html`];
      await lectureMedia.uploadBuffer(keys[0], Buffer.from(notesToHtml(files[0].buffer.toString("utf8").slice(0, 400000))), "text/plain");
      kind = "html";
      name = titleFrom(req.body?.name || files[0].originalname, "Notes");
    } else {
      return res.status(400).json({ error: "Share a PDF, a Word file (.docx), a PowerPoint (.pptx), pictures (JPG, PNG, WebP) or a text file." });
    }
    const row = (await pool.query(
      `INSERT INTO meeting_documents (id, meeting_id, name, kind, keys, slides, shared_by, shared_name)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8) RETURNING *`,
      [id, me.meeting.id, name, kind, JSON.stringify(keys), slides, me.identity, me.name]
    )).rows[0];
    res.status(201).json({ document: await signed(row) });
  })
);

// One shared document, with fresh download links (everyone in the meeting).
meetingDocumentsRouter.get(
  "/meetings/:code/documents/:id",
  ah(async (req, res) => {
    let me;
    try {
      me = await caller(req);
    } catch (e) {
      return fail(res, e);
    }
    const row = (await pool.query("SELECT * FROM meeting_documents WHERE id = $1 AND meeting_id = $2", [req.params.id, me.meeting.id])).rows[0];
    if (!row) return res.status(404).json({ error: "Document not found." });
    res.json({ document: await signed(row) });
  })
);

// Remove: the person who shared it, or the host / a co-host.
meetingDocumentsRouter.delete(
  "/meetings/:code/documents/:id",
  ah(async (req, res) => {
    let me;
    try {
      me = await caller(req);
    } catch (e) {
      return fail(res, e);
    }
    const row = (await pool.query("SELECT * FROM meeting_documents WHERE id = $1 AND meeting_id = $2", [req.params.id, me.meeting.id])).rows[0];
    if (!row) return res.status(404).json({ error: "Document not found." });
    if (row.shared_by !== me.identity && !me.canControl) return res.status(403).json({ error: "Only the person who shared it, or the host, can remove it." });
    await pool.query("DELETE FROM meeting_documents WHERE id = $1", [row.id]);
    for (const k of row.keys) lectureMedia.removeObject(k).catch(() => {});
    res.json({ ok: true });
  })
);

// Screen share, picture mode (2026-11-17). The sharer's browser sends a picture of the screen whenever it changes (at
// most about every 2 s), in two sizes: s (small, ~480 px wide, for a quick first look on weak connections) and l (sharp).
// Each picture is stored once and everyone downloads it like a shared document: no LiveKit video. Only the last 3 of
// each sharer are kept; the sharer's device removes them when the share stops.
const shotUpload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 4 * MB, files: 2 } });
const kept = new Map(); // `${meetingId}:${identity}` -> { last: ms, keys: [[s, l], ...] }
const SHOT_GAP_MS = 1200;
const shotDir = (meetingId, identity) => `meetings/${meetingId}/screen/${Buffer.from(identity).toString("base64url").slice(0, 60)}`;

meetingDocumentsRouter.post(
  "/meetings/:code/screen-shots",
  shotUpload.fields([{ name: "s", maxCount: 1 }, { name: "l", maxCount: 1 }]),
  ah(async (req, res) => {
    let me;
    try {
      me = await caller(req);
    } catch (e) {
      return fail(res, e);
    }
    const s = req.files?.s?.[0];
    const l = req.files?.l?.[0];
    if (!s || !l) return res.status(400).json({ error: "Send both sizes of the picture." });
    const kinds = [s, l].map((f) => sniffKind(f.buffer, String(f.mimetype || "").toLowerCase()).kind);
    if (!kinds.every((k) => k === "jpeg" || k === "png" || k === "webp")) return res.status(400).json({ error: "Screen pictures must be JPEG, PNG or WebP." });
    const slot = `${me.meeting.id}:${me.identity}`;
    const mine = kept.get(slot) || { last: 0, keys: [] };
    if (Date.now() - mine.last < SHOT_GAP_MS) return res.status(429).json({ error: "Too fast." });
    mine.last = Date.now();
    const n = Date.now().toString(36);
    const ext = (k) => ({ jpeg: "jpg", png: "png", webp: "webp" })[k];
    const base = `${shotDir(me.meeting.id, me.identity)}/${n}`;
    const keys = [`${base}-s.${ext(kinds[0])}`, `${base}-l.${ext(kinds[1])}`];
    await lectureMedia.uploadBuffer(keys[0], s.buffer, s.mimetype);
    await lectureMedia.uploadBuffer(keys[1], l.buffer, l.mimetype);
    mine.keys.push(keys);
    while (mine.keys.length > 3) for (const k of mine.keys.shift()) lectureMedia.removeObject(k).catch(() => {});
    kept.set(slot, mine);
    const urls = await lectureMedia.signedUrls(keys, URL_SECONDS);
    res.status(201).json({ n, s: urls[keys[0]], l: urls[keys[1]] });
  })
);

meetingDocumentsRouter.delete(
  "/meetings/:code/screen-shots",
  ah(async (req, res) => {
    let me;
    try {
      me = await caller(req);
    } catch (e) {
      return fail(res, e);
    }
    const slot = `${me.meeting.id}:${me.identity}`;
    const mine = kept.get(slot);
    kept.delete(slot);
    for (const pair of mine?.keys || []) for (const k of pair) lectureMedia.removeObject(k).catch(() => {});
    res.json({ ok: true });
  })
);
