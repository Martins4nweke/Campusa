// MedVR 3D lab voice suggestions: a short-lived key for live speech-to-text.
//
// The lecturer's browser sends its microphone straight to the speech service (OpenAI realtime
// transcription over WebRTC), so no audio passes through this server. This route only hands out a
// client secret that expires in minutes; OPENAI_API_KEY never leaves the server.
//
// Who: only the lecturer who owns the lecture, only while it is live (students are never transcribed).
// Cost control: at most 20 keys per lecturer per hour (each key opens one session; the browser asks for a
// new one only when a session ends).
//
// Env: OPENAI_API_KEY (required), MEDVR_TRANSCRIBE_MODEL (optional, default gpt-4o-transcribe).

import { Router } from "express";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadOwnLecture } from "../lib/courseAccess.js";

export const medvrVoiceRouter = Router();

const PER_HOUR = 20;
const recent = new Map(); // staffId -> timestamps of keys issued in the last hour

function allowed(staffId) {
  const now = Date.now();
  const list = (recent.get(staffId) || []).filter((t) => now - t < 3600_000);
  if (list.length >= PER_HOUR) {
    recent.set(staffId, list);
    return false;
  }
  list.push(now);
  recent.set(staffId, list);
  return true;
}

// Vocabulary hints from the concept pack (e.g. "supraspinatus", "glenohumeral"): short, plain words only.
function cleanTerms(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const s = t.replace(/[^\p{L}\p{N} '\-]/gu, "").trim();
    if (s.length >= 3 && s.length <= 40 && !out.includes(s)) out.push(s);
    if (out.length >= 60) break;
  }
  return out;
}

medvrVoiceRouter.post(
  "/staff/lectures/:id/medvr-voice-session",
  requireStaff,
  ah(async (req, res) => {
    const key = process.env.OPENAI_API_KEY;
    if (!key) return res.status(503).json({ error: "The speech service isn't set up on the server." });

    const lecture = await loadOwnLecture(req.params.id, req.staff);
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    if (lecture.kind !== "live" || lecture.status !== "live") {
      return res.status(409).json({ error: "Voice works only during a live lecture." });
    }
    if (!allowed(req.staff.staffId)) {
      return res.status(429).json({ error: "Too many voice sessions this hour. Try again later or type a phrase." });
    }

    const terms = cleanTerms(req.body?.terms);
    const prompt =
      "A university lecture in physiotherapy, anatomy and neurology, spoken in English (possibly Nigerian or South African English)." +
      (terms.length ? ` Terms that may be said: ${terms.join(", ")}.` : "");

    const r = await fetch("https://api.openai.com/v1/realtime/client_secrets", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        session: {
          type: "transcription",
          audio: {
            input: {
              noise_reduction: { type: "near_field" },
              transcription: {
                model: process.env.MEDVR_TRANSCRIBE_MODEL || "gpt-4o-transcribe",
                language: "en",
                prompt: prompt.slice(0, 1000),
              },
              turn_detection: { type: "server_vad", prefix_padding_ms: 300, silence_duration_ms: 600, threshold: 0.5 },
            },
          },
        },
      }),
    });
    const data = await r.json().catch(() => ({}));
    if (!r.ok || !data.value) {
      console.error("[medvr-voice] speech service refused:", r.status, data?.error?.message || data);
      return res.status(502).json({ error: "The speech service didn't respond. Voice will use the browser instead." });
    }
    res.json({ secret: data.value, expiresAt: data.expires_at || null });
  })
);
