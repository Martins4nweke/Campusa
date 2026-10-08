import { Router } from "express";
import multer from "multer";
import path from "path";
import { pool } from "../db/pool.js";
import { uploadBuffer, removeObject, signedUrl, signedUrls } from "../lib/storage.js";
import { ah } from "../lib/asyncRoute.js";
import { ensureExamModeSchema } from "../lib/examModes.js";

export const answersRouter = Router();

// memoryStorage, not diskStorage — same reasoning and convention as
// routes/proctor.js's snapshot upload and routes/courses.js's roster
// import: the buffer goes straight to Supabase Storage, not local disk.
const upload = multer({ storage: multer.memoryStorage(), limits: { fileSize: 8 * 1024 * 1024 } });

async function getOrCreateAnswer(sessionId, questionId) {
  const existing = await pool.query(
    "SELECT * FROM answers WHERE session_id = $1 AND question_id = $2",
    [sessionId, questionId]
  );
  if (existing.rowCount) return existing.rows[0];
  const inserted = await pool.query(
    "INSERT INTO answers (session_id, question_id) VALUES ($1,$2) RETURNING *",
    [sessionId, questionId]
  );
  return inserted.rows[0];
}

async function assertNotLocked(sessionId, res) {
  const sess = await pool.query("SELECT status FROM exam_sessions WHERE id = $1", [sessionId]);
  const status = sess.rows[0]?.status;
  if (status === "submitted" || status === "auto_submitted") {
    res.status(409).json({ error: "This exam has already been submitted." });
    return false;
  }
  return true;
}

// Pen-and-paper photos get their own gate: allowed while the exam runs, and
// for the lecturer-set scan window (exams.scratch_scan_minutes) after submit.
// Returns null (reply already sent) or { late } — late = after submission.
async function photoGate(sessionId, res) {
  await ensureExamModeSchema();
  const r = await pool.query(
    `SELECT s.status, s.submitted_at, e.scratch_allowed, e.scratch_scan_minutes
       FROM exam_sessions s JOIN exams e ON e.id = s.exam_id WHERE s.id = $1`,
    [sessionId]
  );
  const s = r.rows[0];
  if (!s) {
    res.status(404).json({ error: "Session not found." });
    return null;
  }
  if (s.status !== "submitted" && s.status !== "auto_submitted") return { late: false };
  const minutes = s.scratch_allowed ? Number(s.scratch_scan_minutes) || 0 : 0;
  const until = s.submitted_at ? new Date(s.submitted_at).getTime() + minutes * 60_000 : 0;
  if (minutes > 0 && Date.now() <= until + 5_000) return { late: true };
  res.status(409).json({ error: minutes > 0 ? "The time to scan your pages has ended." : "This exam has already been submitted." });
  return null;
}

// Autosave a typed essay answer. Called on a debounce from the client —
// every call just overwrites typed_text and bumps last_saved_at.
answersRouter.put("/answer/:sessionId/:questionId/typed", async (req, res) => {
  if (!(await assertNotLocked(req.params.sessionId, res))) return;
  const { text } = req.body;
  const wordCount = (text || "").trim().split(/\s+/).filter(Boolean).length;
  const answer = await getOrCreateAnswer(req.params.sessionId, req.params.questionId);
  const updated = await pool.query(
    `UPDATE answers SET mode = 'typed', typed_text = $1, word_count = $2, last_saved_at = now()
     WHERE id = $3 RETURNING *`,
    [text || "", wordCount, answer.id]
  );
  res.json({ answer: updated.rows[0] });
});

// Record an MCQ selection.
answersRouter.put("/answer/:sessionId/:questionId/mcq", async (req, res) => {
  if (!(await assertNotLocked(req.params.sessionId, res))) return;
  const { optionId } = req.body;
  const answer = await getOrCreateAnswer(req.params.sessionId, req.params.questionId);
  const updated = await pool.query(
    `UPDATE answers SET mode = 'mcq', selected_option_id = $1, last_saved_at = now()
     WHERE id = $2 RETURNING *`,
    [optionId, answer.id]
  );
  res.json({ answer: updated.rows[0] });
});

// Add a captured handwritten page. The client has already burned a
// session-id + timestamp watermark into the image pixels before upload —
// `watermarkText` here is the same string, stored as a searchable record
// of what that watermark says, for the audit trail.
answersRouter.post(
  "/answer/:sessionId/:questionId/photo",
  upload.single("page"),
  ah(async (req, res) => {
    const gate = await photoGate(req.params.sessionId, res);
    if (!gate) return;
    if (!req.file) return res.status(400).json({ error: "No image uploaded" });

    const answer = await getOrCreateAnswer(req.params.sessionId, req.params.questionId);
    const countRes = await pool.query(
      "SELECT coalesce(max(page_number),0) AS max_page FROM answer_pages WHERE answer_id = $1",
      [answer.id]
    );
    const nextPage = countRes.rows[0].max_page + 1;

    const ext = path.extname(req.file.originalname) || ".jpg";
    const storageKey = `${req.params.sessionId}/pages/${req.params.questionId}-${Date.now()}${ext}`;
    try {
      await uploadBuffer(storageKey, req.file.buffer, req.file.mimetype);
    } catch (err) {
      // Same reasoning as proctor.js's snapshot upload — answer here
      // directly so the real (actionable) message survives the global
      // error middleware's >=500 masking.
      return res.status(err.status || 500).json({ error: err.message });
    }
    const relPath = storageKey;

    // Quality flag comes from the client's own blur/cutoff heuristic (run
    // at capture time, before the student is even offered an upload) —
    // stored here so a grader can see a page was flagged and kept anyway.
    const qualityFlag = ["blurry", "cutoff", "blurry_cutoff"].includes(req.body.qualityFlag)
      ? req.body.qualityFlag
      : null;
    const qualityOverridden = req.body.qualityOverridden === "true";

    const pageRes = await pool.query(
      `INSERT INTO answer_pages (answer_id, page_number, image_path, watermark_text, quality_flag, quality_overridden)
       VALUES ($1,$2,$3,$4,$5,$6) RETURNING *`,
      [answer.id, nextPage, relPath, req.body.watermarkText || "", qualityFlag, qualityOverridden]
    );

    await pool.query(
      `UPDATE answers SET mode = 'photo', last_saved_at = now(), submitted = (submitted OR $2) WHERE id = $1`,
      [answer.id, gate.late]
    );

    // Hand back a signed URL for this exact page too, so the student's
    // own post-capture review thumbnail (PhotoCapture.jsx) has something
    // to render immediately without a second round trip.
    let url = null;
    try {
      url = await signedUrl(storageKey);
    } catch (err) {
      console.error("Failed to sign newly-uploaded page URL:", err.message);
    }
    res.json({ page: { ...pageRes.rows[0], url } });
  })
);

// Retake: remove one captured page (e.g. blurry shot) before submission.
answersRouter.delete("/answer/:sessionId/:questionId/photo/:pageId", ah(async (req, res) => {
  if (!(await photoGate(req.params.sessionId, res))) return;
  const pageRes = await pool.query("SELECT * FROM answer_pages WHERE id = $1", [
    req.params.pageId,
  ]);
  if (pageRes.rowCount === 0) return res.status(404).json({ error: "Page not found" });
  const page = pageRes.rows[0];
  try {
    await removeObject(page.image_path);
  } catch (err) {
    // Non-fatal for the same reason as the old fs.unlink(..., () => {})
    // fire-and-forget call it replaces: a storage hiccup shouldn't block
    // the student from retaking the page in the DB's eyes.
    console.error("Failed to remove storage object for deleted page:", err.message);
  }
  await pool.query("DELETE FROM answer_pages WHERE id = $1", [req.params.pageId]);
  res.json({ ok: true });
}));

// What the post-submit "scan your pages" panel needs: whether the window is
// open, how long is left, and each essay question with its current pages.
answersRouter.get("/session/:sessionId/scan", ah(async (req, res) => {
  await ensureExamModeSchema();
  const r = await pool.query(
    `SELECT s.id, s.exam_id, s.status, s.submitted_at, s.work_mode, e.scratch_allowed, e.scratch_scan_minutes
       FROM exam_sessions s JOIN exams e ON e.id = s.exam_id WHERE s.id = $1`,
    [req.params.sessionId]
  );
  const s = r.rows[0];
  if (!s) return res.status(404).json({ error: "Session not found." });
  const submitted = s.status === "submitted" || s.status === "auto_submitted";
  const minutes = s.scratch_allowed ? Number(s.scratch_scan_minutes) || 0 : 0;
  const until = submitted && s.submitted_at ? new Date(s.submitted_at).getTime() + minutes * 60_000 : 0;
  const secondsLeft = Math.max(0, Math.floor((until - Date.now()) / 1000));

  const qs = await pool.query(
    `SELECT q.id, q.position, q.prompt, a.id AS answer_id
       FROM questions q LEFT JOIN answers a ON a.question_id = q.id AND a.session_id = $2
      WHERE q.exam_id = $1 AND q.type = 'essay' ORDER BY q.position`,
    [s.exam_id, s.id]
  );
  const answerIds = qs.rows.map((q) => q.answer_id).filter(Boolean);
  const pagesByAnswer = {};
  let usedPhotos = false;
  if (answerIds.length) {
    const pr = await pool.query(
      `SELECT id, answer_id, page_number, image_path, quality_flag FROM answer_pages
        WHERE answer_id = ANY($1) AND image_path <> '' ORDER BY page_number`,
      [answerIds]
    );
    usedPhotos = pr.rowCount > 0;
    let urlMap = {};
    try {
      urlMap = await signedUrls(pr.rows.map((p) => p.image_path));
    } catch (err) {
      console.error("Could not sign scan page URLs:", err.message);
    }
    for (const p of pr.rows) (pagesByAnswer[p.answer_id] ??= []).push({ ...p, url: urlMap[p.image_path] || null });
  }
  res.json({
    eligible: submitted && minutes > 0 && (s.work_mode === "scratch" || usedPhotos),
    open: secondsLeft > 0,
    secondsLeft,
    minutes,
    questions: qs.rows.map((q) => ({ id: q.id, position: q.position, prompt: q.prompt, pages: pagesByAnswer[q.answer_id] || [] })),
  });
}));
