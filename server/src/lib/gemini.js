// Thin wrapper around the Gemini REST API. Two jobs only:
//   1. generateQuestionsFromNotes — turn lecturer notes into draft MCQ/essay
//      questions for the question builder.
//   2. gradeEssay — suggest a score + rubric-coverage explanation for one
//      essay answer, for an examiner to accept or override.
//
// Called server-side only. GEMINI_API_KEY lives in server/.env and is
// never sent to the client — routes that need this module read the key
// from process.env at call time (not import time) so a key added after
// the server started (edit .env + restart) is picked up without any
// other code change, and a missing key produces one clear error instead
// of a confusing network failure.

const MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";

class GeminiNotConfiguredError extends Error {
  constructor() {
    super(
      "AI features need a Gemini API key. Add GEMINI_API_KEY=... to server/.env and restart the server."
    );
    this.name = "GeminiNotConfiguredError";
    this.status = 503;
  }
}

function requireKey() {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !key.trim()) throw new GeminiNotConfiguredError();
  return key.trim();
}

// 503 ("model overloaded") is Google's own transient-load signal — it
// tends to clear within a second or two, so it's worth a couple of
// quick retries before bothering the examiner with an error. Anything
// else (400/401/403/404/other) is not transient — a bad key or a
// malformed request will still be a bad key or a malformed request on
// the next attempt, so those fail immediately, same as before.
const RETRY_DELAYS_MS = [1000, 2000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function callGemini(key, { contents, responseSchema }) {
  const url = `${API_ROOT}/${MODEL}:generateContent?key=${encodeURIComponent(key)}`;
  const body = {
    contents,
    generationConfig: {
      responseMimeType: "application/json",
      responseSchema,
      temperature: 0.4,
    },
  };

  let lastErr;
  // One initial attempt plus RETRY_DELAYS_MS.length retries.
  for (let attempt = 0; attempt <= RETRY_DELAYS_MS.length; attempt++) {
    let res;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
    } catch (err) {
      // Network-level failure (DNS, connection reset, etc.) — retry the
      // same as a 503, since it's plausibly transient too.
      lastErr = new Error(`Could not reach Gemini: ${err.message}`);
      lastErr.status = 502;
      if (attempt < RETRY_DELAYS_MS.length) {
        console.error(`Gemini call failed (network error), retrying in ${RETRY_DELAYS_MS[attempt]}ms:`, err.message);
        await sleep(RETRY_DELAYS_MS[attempt]);
        continue;
      }
      throw lastErr;
    }

    if (!res.ok) {
      // Read the body as text first — Google's error responses are JSON, but
      // a network intermediary blocking this host (a firewall/proxy egress
      // policy) returns a plain-text page that LOOKS like a generic 403 if
      // you only ever show res.statusText, and gets misread as "bad API
      // key." Surfacing the raw body distinguishes "Google said no" from
      // "this host couldn't be reached at all."
      const rawBody = await res.text();
      let detail = rawBody || res.statusText;
      try {
        const errBody = JSON.parse(rawBody);
        detail = errBody?.error?.message || detail;
      } catch {
        /* not JSON — keep the raw text, it's informative on its own */
      }

      if (res.status === 503) {
        // Transient overload — log the real detail server-side for
        // debugging, but keep retrying rather than surfacing the raw
        // "high demand" text to the examiner on the first failure.
        console.error(`Gemini 503 (attempt ${attempt + 1}/${RETRY_DELAYS_MS.length + 1}): ${detail}`);
        if (attempt < RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[attempt]);
          continue;
        }
        const wrapped = new Error("Gemini is busy right now — try again in a moment.");
        wrapped.status = 503;
        throw wrapped;
      }

      // Non-503 errors (bad key, quota exhausted, malformed request, …)
      // are not transient — fail immediately with the real detail, same
      // as before, so a coordinator can actually fix the problem.
      const wrapped = new Error(`Gemini request failed (${res.status}): ${detail}`);
      wrapped.status = res.status === 400 ? 502 : res.status; // a bad-key/quota error isn't the caller's bad request
      throw wrapped;
    }

    const data = await res.json();
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      const wrapped = new Error("Gemini returned an empty response.");
      wrapped.status = 502;
      throw wrapped;
    }
    try {
      return JSON.parse(text);
    } catch {
      const wrapped = new Error("Gemini returned a response that wasn't valid JSON.");
      wrapped.status = 502;
      throw wrapped;
    }
  }
  // Unreachable in practice (every branch above returns or throws), but
  // keep a fallback throw so the function always settles.
  throw lastErr || new Error("Gemini request failed.");
}

const QUESTION_SCHEMA = {
  type: "object",
  properties: {
    questions: {
      type: "array",
      items: {
        type: "object",
        properties: {
          type: { type: "string", enum: ["mcq", "essay"] },
          prompt: { type: "string" },
          points: { type: "number" },
          options: {
            type: "array",
            items: {
              type: "object",
              properties: {
                label: { type: "string" },
                correct: { type: "boolean" },
              },
              required: ["label", "correct"],
            },
          },
          rubric: { type: "string" },
        },
        required: ["type", "prompt", "points"],
      },
    },
  },
  required: ["questions"],
};

// Draft questions from lecturer notes. Always returns `source: 'ai_generated'`
// on each question so the builder UI can flag them for review before
// they're saved — nothing from this function is written straight to the
// exam without a human step in between.
export async function generateQuestionsFromNotes({ notesText, mcqCount = 4, essayCount = 2, subject }) {
  const key = requireKey();
  if (!notesText || notesText.trim().length < 40) {
    const err = new Error("Notes are too short to generate meaningful questions from (need at least a few sentences).");
    err.status = 400;
    throw err;
  }

  const prompt = `You are writing exam questions for a university course${subject ? ` in ${subject}` : ""}, from the lecturer's notes below.

Generate exactly ${mcqCount} multiple-choice questions and ${essayCount} essay questions, based only on material actually present in the notes — do not invent facts not supported by the notes.

For each MCQ: exactly 4 options, exactly one marked correct:true, the rest correct:false. Points default to 2 unless the material suggests otherwise.
For each essay question: include a "rubric" string describing 2-4 concrete things a correct answer should cover, so a grader (human or AI) can score against it consistently. Points default to 10 unless the material suggests otherwise.

Notes:
"""
${notesText.slice(0, 20000)}
"""`;

  const result = await callGemini(key, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    responseSchema: QUESTION_SCHEMA,
  });

  const questions = Array.isArray(result.questions) ? result.questions : [];
  return questions.map((q) => ({
    type: q.type === "essay" ? "essay" : "mcq",
    prompt: String(q.prompt || "").trim(),
    points: Number(q.points) > 0 ? Number(q.points) : q.type === "essay" ? 10 : 2,
    options: q.type === "mcq" ? (q.options || []).map((o) => ({ label: String(o.label || "").trim(), correct: !!o.correct })) : undefined,
    rubric: q.type === "essay" ? String(q.rubric || "").trim() || null : undefined,
    source: "ai_generated",
  })).filter((q) => q.prompt);
}

const GRADE_SCHEMA = {
  type: "object",
  properties: {
    score: { type: "number" },
    confidence: { type: "number" },
    feedback: { type: "string" },
  },
  required: ["score", "confidence", "feedback"],
};

// Suggest a score for one essay answer against its rubric. This is
// advisory only — callers store it in ai_score/ai_confidence/ai_feedback
// and leave the authoritative `score` column null until an examiner
// accepts or overrides it (see routes/grading.js).
export async function gradeEssay({ questionPrompt, rubric, studentText, maxPoints }) {
  const key = requireKey();
  if (!studentText || !studentText.trim()) {
    return { score: 0, confidence: 1, feedback: "No answer was submitted." };
  }

  const prompt = `Grade this student's essay answer out of ${maxPoints} points, strictly against the rubric given. Be consistent and fair — do not reward length or confident tone over rubric coverage.

Question:
${questionPrompt}

Rubric:
${rubric || "(no rubric provided — grade for correctness, clarity, and completeness relative to the question)"}

Student's answer:
"""
${studentText.slice(0, 8000)}
"""

Return:
- score: a number from 0 to ${maxPoints}
- confidence: your confidence in this score, from 0 (guessing) to 1 (very confident) — lower it if the answer is ambiguous, partially off-topic, or the rubric doesn't clearly cover what's written
- feedback: 2-4 sentences citing specifically which rubric points were and weren't met`;

  const result = await callGemini(key, {
    contents: [{ role: "user", parts: [{ text: prompt }] }],
    responseSchema: GRADE_SCHEMA,
  });

  const score = Math.max(0, Math.min(maxPoints, Number(result.score) || 0));
  const confidence = Math.max(0, Math.min(1, Number(result.confidence) || 0));
  return { score, confidence, feedback: String(result.feedback || "").trim() };
}

export { GeminiNotConfiguredError };
