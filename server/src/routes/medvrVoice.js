// Ossevia 3D lab voice suggestions: a short-lived key for live speech-to-text.
//
// The lecturer's browser sends its microphone straight to the speech service (OpenAI realtime
// transcription over WebRTC), so no audio passes through this server. This route only hands out a
// client secret that expires in minutes; OPENAI_API_KEY never leaves the server.
//
// Who: only the lecturer who owns the lecture, only while it is live (students are never transcribed).
// Cost control: at most 20 keys per lecturer per hour (each key opens one session; the browser asks for a
// new one only when a session ends).
//
// Also: POST /staff/lectures/:id/medvr-intent, the speech interpreter. It reads the lecturer's latest sentence
// with the sentences before it and what is on screen, and answers with ONE suggested change (or none).
// The browser checks every id it returns against the concept pack and the lecturer still taps Show.
//
// Env: OPENAI_API_KEY (required), MEDVR_TRANSCRIBE_MODEL (optional, default gpt-4o-transcribe),
// MEDVR_INTENT_MODEL (optional, default gpt-4o-mini).

import { Router } from "express";
import { requireStaff } from "../lib/auth.js";
import { ah } from "../lib/asyncRoute.js";
import { loadOwnLecture } from "../lib/courseAccess.js";
import { medvrAllowedForStaff } from "../lib/medvrAccess.js";
import { recordUsage } from "../lib/usage.js";

export const medvrVoiceRouter = Router();

const PER_HOUR = 60; // speech sessions per lecturer per hour (each Voice on, refresh or reconnection starts one)
const INTENTS_PER_HOUR = 900; // about one sentence every 4 seconds for a whole hour
const recent = new Map(); // "kind:staffId" -> timestamps in the last hour

export function allowed(staffId, kind = "key", max = PER_HOUR) {
  const now = Date.now();
  const id = `${kind}:${staffId}`;
  const list = (recent.get(id) || []).filter((t) => now - t < 3600_000);
  if (list.length >= max) {
    recent.set(id, list);
    return false;
  }
  list.push(now);
  recent.set(id, list);
  return true;
}

const LAYERS = ["anatomy", "physiology", "biochemistry", "medicine", "physiotherapy"];
const str = (v, max) => (typeof v === "string" ? v.replace(/\s+/g, " ").slice(0, max) : "");

// Vocabulary hints from the concept pack (e.g. "supraspinatus", "glenohumeral"): short, plain words only.
function cleanTerms(raw) {
  if (!Array.isArray(raw)) return [];
  const out = [];
  for (const t of raw) {
    if (typeof t !== "string") continue;
    const s = t.replace(/[^\p{L}\p{N} '\-]/gu, "").trim();
    if (s.length >= 3 && s.length <= 40 && !out.includes(s)) out.push(s);
    if (out.length >= 160) break; // anatomy words the recogniser could mishear (sent as hints)
  }
  return out;
}

medvrVoiceRouter.post(
  "/staff/lectures/:id/medvr-voice-session",
  requireStaff,
  ah(async (req, res) => {
    if (!(await medvrAllowedForStaff(req.staff))) return res.status(402).json({ error: "Ossevia needs a plan. Open Subscription to start or renew one." });
    const key = process.env.OPENAI_API_KEY;
    if (!key) {
      console.error("[medvr-voice] no OPENAI_API_KEY on the server");
      return res.status(503).json({ error: "The speech service isn't set up on the server." });
    }

    const lecture = await loadOwnLecture(req.params.id, req.staff);
    if (!lecture) {
      console.error("[medvr-voice] lecture not found for this staff member:", req.params.id);
      return res.status(404).json({ error: "Lecture not found." });
    }
    if (lecture.kind !== "live" || lecture.status !== "live") {
      console.error("[medvr-voice] lecture is not live:", req.params.id, lecture.kind, lecture.status);
      return res.status(409).json({ error: "Voice works only during a live lecture." });
    }
    if (!allowed(req.staff.staffId)) {
      console.error("[medvr-voice] hourly limit reached for staff", req.staff.staffId);
      return res.status(429).json({ error: "Too many voice sessions this hour. Try again later or type a phrase." });
    }

    return sendVoiceSession(req, res, req.staff.staffId);
  })
);

// Shared by the Varsitor lecture route above and the Study live-lecture route (routes/studyLive.js).
export async function sendVoiceSession(req, res, who) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: "The speech service isn't set up on the server." });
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
      // The status says why (401: the key is wrong or revoked; 429: no credit or rate limit; 5xx: OpenAI is down).
      const why = r.status === 401 ? "the key was refused (check OPENAI_API_KEY on Render)" : r.status === 429 ? "no credit left or too many requests (check the OpenAI account's billing)" : `it answered ${r.status}`;
      return res.status(502).json({ error: `The speech service didn't start: ${why}. Voice uses the browser for now.` });
    }
    recordUsage({ institutionId: req.staff?.institutionId, kind: "voice_session", model: process.env.MEDVR_TRANSCRIBE_MODEL || "gpt-4o-transcribe" });
    console.log("[medvr-voice] speech session started for staff", who);
    res.json({ secret: data.value, expiresAt: data.expires_at || null });
}


// ---- Speech interpreter ----------------------------------------------------------------------------

const INTENT_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["action", "conceptId", "layersOn", "layersOff", "play"],
  properties: {
    action: { type: "string", enum: ["none", "concept", "layers", "play"] },
    conceptId: { type: "string" },
    layersOn: { type: "array", items: { type: "string", enum: LAYERS } },
    layersOff: { type: "array", items: { type: "string", enum: LAYERS } },
    play: { type: "boolean" },
  },
};

const INTENT_RULES = `You help a lecturer drive a 3D anatomy lab during a live university lecture (physiotherapy, anatomy, neurology).
You get the lecturer's latest sentence (speech-to-text, may contain recognition mistakes), up to three sentences before it, what the screen shows now, and the views available.
Decide whether the lecturer is now teaching something the screen should show differently. Answer with ONE change, or action "none".
- action "concept": switch to another view (conceptId = its id). Add layersOn for the layers that fit what was said.
- action "layers": stay on the current view and switch layers on (layersOn) or off (layersOff).
- action "play": play the movement (needs the physiology layer).
- "none" when the sentence is small talk, an aside, a question to students, or already matches the screen. Prefer "none" when unsure.
Meanings: comparing two things ("versus", "vs", "compare", "difference between", "normal and ...", "side by side") means the view whose "compares" lists them.
Disease, damage or what goes wrong (clot, blocked, subluxed, flaccid, after the stroke, hemiplegic) means layer medicine on.
Forces, loads, weight of the arm, support, sling, positioning, treatment means layer physiotherapy on.
Nerves, muscle activity, blood flow, how it works means layer physiology; energy, ATP, cell metabolism means biochemistry.
A passing mention of a general word (for example "stroke" while teaching the stroke shoulder) is not a reason to switch views.
Use only the ids and layers given. Never invent ids.`;

medvrVoiceRouter.post(
  "/staff/lectures/:id/medvr-intent",
  requireStaff,
  ah(async (req, res) => {
    if (!(await medvrAllowedForStaff(req.staff))) return res.status(402).json({ error: "Ossevia needs a plan. Open Subscription to start or renew one." });
    const key = process.env.OPENAI_API_KEY;
    if (!key) return res.status(503).json({ error: "The speech interpreter isn't set up on the server." });
    const lecture = await loadOwnLecture(req.params.id, req.staff);
    if (!lecture) return res.status(404).json({ error: "Lecture not found." });
    if (!allowed(req.staff.staffId, "intent", INTENTS_PER_HOUR)) {
      return res.status(429).json({ error: "Too many requests this hour." });
    }

    return sendIntent(req, res);
  })
);

export async function sendIntent(req, res) {
  const key = process.env.OPENAI_API_KEY;
  if (!key) return res.status(503).json({ error: "The speech interpreter isn't set up on the server." });
    const b = req.body || {};
    const said = str(b.said, 500).trim();
    if (said.length < 3) return res.json({ intent: { action: "none" } });
    const before = (Array.isArray(b.recent) ? b.recent : []).slice(-3).map((t) => str(t, 300)).filter(Boolean);
    const views = (Array.isArray(b.concepts) ? b.concepts : []).slice(0, 40).map((c) => ({
      id: str(c?.id, 60),
      title: str(c?.title, 120),
      words: (Array.isArray(c?.words) ? c.words : []).slice(0, 15).map((w) => str(w, 50)),
      compares: (Array.isArray(c?.compares) ? c.compares : []).slice(0, 4).map((w) => str(w, 60)),
      layers: (Array.isArray(c?.layers) ? c.layers : [])
        .filter((l) => LAYERS.includes(l?.layer))
        .map((l) => ({ layer: l.layer, shows: str(l.shows, 200) })),
    }));
    const cur = b.current && typeof b.current === "object" ? b.current : null;
    const screen = cur
      ? {
          view: str(cur.conceptId, 60),
          layersOn: LAYERS.filter((k) => cur.layers && cur.layers[k] === true),
          moving: cur.playing === true,
        }
      : null;

    const r = await fetch("https://api.openai.com/v1/chat/completions", {
      method: "POST",
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: process.env.MEDVR_INTENT_MODEL || "gpt-4o-mini",
        temperature: 0,
        max_tokens: 150,
        response_format: { type: "json_schema", json_schema: { name: "lab_change", strict: true, schema: INTENT_SCHEMA } },
        messages: [
          { role: "system", content: INTENT_RULES },
          { role: "user", content: JSON.stringify({ views, screen, sentencesBefore: before, latestSentence: said }) },
        ],
      }),
    }).catch(() => null);
    const data = r ? await r.json().catch(() => ({})) : {};
    const text = data?.choices?.[0]?.message?.content;
    if (!r || !r.ok || typeof text !== "string") {
      console.error("[medvr-intent] interpreter failed:", r?.status, data?.error?.message || "");
      return res.status(502).json({ error: "The speech interpreter didn't respond." });
    }
    recordUsage({ institutionId: req.staff?.institutionId, kind: "voice_intent", model: process.env.MEDVR_INTENT_MODEL || "gpt-4o-mini", input: data?.usage?.prompt_tokens, output: data?.usage?.completion_tokens });
    try {
      res.json({ intent: JSON.parse(text) });
    } catch {
      res.status(502).json({ error: "The speech interpreter gave an unreadable answer." });
    }
}

