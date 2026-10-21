// Tutorial videos (routes). Platform admin manages them; staff, students and applicants each see
// only the ones for their role; a few can be public (shown before sign-in on the apply page).
import { Router } from "express";
import multer from "multer";
import { pool } from "../db/pool.js";
import { ah } from "../lib/asyncRoute.js";
import { requireStaff, requireStudent, requireApplicant, requirePlatformAdmin } from "../lib/auth.js";
import { lectureMedia } from "../lib/storage.js";
import { ensureTutorialSchema, staffAudiences, listFor, present, TUTORIAL_AUDIENCES, AUDIENCE_KEYS } from "../lib/tutorials.js";

export const tutorialsRouter = Router();
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 200 * 1024 * 1024 } });

// ---- Viewers ----
tutorialsRouter.get("/staff/tutorials", requireStaff, ah(async (req, res) => {
  const audiences = await staffAudiences(req.staff);
  res.json({ tutorials: await listFor(audiences) });
}));
tutorialsRouter.get("/student/tutorials", requireStudent, ah(async (req, res) => {
  res.json({ tutorials: await listFor(["student"]) });
}));
tutorialsRouter.get("/applicant/tutorials", requireApplicant, ah(async (req, res) => {
  res.json({ tutorials: await listFor(["applicant"]) });
}));
// The videos chosen for the home page ("Show on the home page"), seen by visitors before sign-in.
tutorialsRouter.get("/public/home-videos", ah(async (req, res) => {
  res.json({ tutorials: await listFor([], { home: true }) });
}));
tutorialsRouter.get("/public/tutorials", ah(async (req, res) => {
  res.json({ tutorials: await listFor([], { isPublic: true }) });
}));

// ---- Platform admin ----
const admin = [requireStaff, requirePlatformAdmin];

function cleanFields(b, { partial }) {
  const out = {};
  const fail = (error) => ({ error });
  if (!partial || b.title !== undefined) {
    const title = String(b.title ?? "").trim();
    if (title.length < 2 || title.length > 120) return fail("Give the tutorial a title (2-120 characters).");
    out.title = title;
  }
  if (b.description !== undefined) {
    const d = String(b.description || "").trim();
    if (d.length > 500) return fail("The description is too long (500 characters max).");
    out.description = d;
  }
  if (b.topic !== undefined) {
    const t = String(b.topic || "").trim() || "General";
    if (t.length > 40) return fail("The topic is too long (40 characters max).");
    out.topic = t;
  }
  if (b.audiences !== undefined) {
    const list = Array.isArray(b.audiences) ? b.audiences : String(b.audiences || "").split(",");
    const aud = [...new Set(list.map((x) => String(x).trim()).filter(Boolean))];
    if (aud.some((x) => !AUDIENCE_KEYS.includes(x))) return fail("Unknown audience.");
    out.audiences = aud;
  }
  if (b.isPublic !== undefined) out.is_public = b.isPublic === true || b.isPublic === "true";
  if (b.showOnHome !== undefined) out.show_on_home = b.showOnHome === true || b.showOnHome === "true";
  if (b.hidden !== undefined) out.hidden = b.hidden === true || b.hidden === "true";
  if (b.sortOrder !== undefined && Number.isFinite(Number(b.sortOrder))) out.sort_order = Math.trunc(Number(b.sortOrder));
  if (b.linkUrl !== undefined && String(b.linkUrl).trim()) {
    let u;
    try { u = new URL(String(b.linkUrl).trim()); } catch { return fail("That video link is not a valid web address."); }
    if (u.protocol !== "https:") return fail("The video link must start with https://");
    out.video_url = u.toString();
  }
  return out;
}

tutorialsRouter.get("/platform-admin/tutorials", ...admin, ah(async (req, res) => {
  await ensureTutorialSchema();
  const r = await pool.query("SELECT * FROM tutorials ORDER BY sort_order, created_at");
  res.json({ tutorials: await Promise.all(r.rows.map((x) => present(x, { admin: true }))), audiences: TUTORIAL_AUDIENCES });
}));

tutorialsRouter.post("/platform-admin/tutorials", ...admin, upload.single("video"), ah(async (req, res) => {
  await ensureTutorialSchema();
  const f = cleanFields(req.body || {}, { partial: false });
  if (f.error) return res.status(400).json({ error: f.error });
  if (!f.audiences) f.audiences = [];
  if (!f.audiences.length && !f.is_public && !f.show_on_home) return res.status(400).json({ error: "Choose who the tutorial is for (or make it public, or show it on the home page)." });
  if (!req.file && !f.video_url) return res.status(400).json({ error: "Upload a video file or paste a video link." });
  if (req.file && f.video_url) return res.status(400).json({ error: "Use either a file or a link, not both." });
  let path = null;
  if (req.file) {
    const ext = (req.file.originalname.match(/\.[a-z0-9]+$/i) || [".mp4"])[0];
    path = `tutorials/${Date.now()}-${Math.random().toString(36).slice(2, 8)}${ext}`;
    await lectureMedia.uploadBuffer(path, req.file.buffer, req.file.mimetype);
  }
  const next = (await pool.query("SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tutorials")).rows[0].n;
  const r = await pool.query(
    `INSERT INTO tutorials (title, description, topic, audiences, is_public, video_path, video_url, sort_order, created_by, show_on_home)
     VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING *`,
    [f.title, f.description || "", f.topic || "General", f.audiences, !!f.is_public, path, f.video_url || null, f.sort_order ?? next, req.staff.staffId, !!f.show_on_home]
  );
  res.status(201).json({ tutorial: await present(r.rows[0], { admin: true }) });
}));

tutorialsRouter.patch("/platform-admin/tutorials/:id", ...admin, ah(async (req, res) => {
  await ensureTutorialSchema();
  const f = cleanFields(req.body || {}, { partial: true });
  if (f.error) return res.status(400).json({ error: f.error });
  const cols = Object.keys(f);
  if (!cols.length) return res.status(400).json({ error: "Nothing to change." });
  const cur = (await pool.query("SELECT * FROM tutorials WHERE id = $1", [req.params.id])).rows[0];
  if (!cur) return res.status(404).json({ error: "Tutorial not found." });
  if (f.video_url && cur.video_path) return res.status(400).json({ error: "This tutorial is an uploaded file. Delete it and add a new one to use a link." });
  const sets = cols.map((c, i) => `${c} = $${i + 2}`).join(", ");
  const r = await pool.query(`UPDATE tutorials SET ${sets}, updated_at = now() WHERE id = $1 RETURNING *`, [req.params.id, ...cols.map((c) => f[c])]);
  res.json({ tutorial: await present(r.rows[0], { admin: true }) });
}));

tutorialsRouter.delete("/platform-admin/tutorials/:id", ...admin, ah(async (req, res) => {
  await ensureTutorialSchema();
  const r = await pool.query("DELETE FROM tutorials WHERE id = $1 RETURNING video_path", [req.params.id]);
  if (!r.rowCount) return res.status(404).json({ error: "Tutorial not found." });
  if (r.rows[0].video_path) await lectureMedia.removeObject(r.rows[0].video_path).catch(() => {});
  res.json({ ok: true });
}));