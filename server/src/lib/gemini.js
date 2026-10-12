// Thin wrapper around the Gemini REST API. Two jobs only:
//   1. generateQuestionsFromNotes — turn lecturer notes into draft MCQ/essay
//      questions for the question builder.
//   2. gradeEssay — suggest a score + rubric-coverage explanation for one
//      essay answer, for a staff member to accept or override.
//
// Called server-side only. GEMINI_API_KEY lives in server/.env and is
// never sent to the client — routes that need this module read the key
// from process.env at call time (not import time) so a key added after
// the server started (edit .env + restart) is picked up without any
// other code change, and a missing key produces one clear error instead
// of a confusing network failure.

const MODEL = process.env.GEMINI_MODEL || "gemini-3.6-flash";
// When the main model answers "high demand" (503), the next attempt goes
// straight to this second model instead of waiting and asking the same busy
// one again. Set GEMINI_FALLBACK_MODEL= (empty) to switch that off.
const FALLBACK_MODEL = process.env.GEMINI_FALLBACK_MODEL === undefined ? "gemini-3.8-flash" : process.env.GEMINI_FALLBACK_MODEL.trim();
// Set to true the first time the fallback model answers 400/404 (retired or
// not available to this key), so it is skipped from then on instead of
// failing every request that happens to hit a busy main model.
let fallbackBroken = false;
const API_ROOT = "https://generativelanguage.googleapis.com/v1beta/models";

class GeminiNotConfiguredError extends Error {
  constructor() {
    super(
      "The AI generator is not switched on for this platform yet. Please contact your platform administrator."
    );
    this.name = "GeminiNotConfiguredError";
    this.status = 503;
    console.error("AI features need GEMINI_API_KEY in server/.env (then restart the server).");
  }
}

function requireKey() {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !key.trim()) throw new GeminiNotConfiguredError();
  return key.trim();
}

// 503 ("model overloaded") is Google's own transient-load signal — it
// tends to clear within a second or two, so it's worth a couple of
// quick retries before bothering the staff with an error. Anything
// else (400/401/403/404/other) is not transient — a bad key or a
// malformed request will still be a bad key or a malformed request on
// the next attempt, so those fail immediately, same as before.
// Attempts: main model, fallback model (no wait), main (1 s), fallback (2 s).
const RETRY_DELAYS_MS = [0, 1000, 2000];

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// Plain-language pointers for the 400-type failures people actually hit,
// appended to Google's own message (which is kept, so nothing is hidden).
function hintFor(detail) {
  if (/API key not valid|API_KEY_INVALID/i.test(detail)) {
    return " — the API key was rejected: check GEMINI_API_KEY in server/.env (no quotes or spaces) and restart the server.";
  }
  if (/models\/.* is not found|not found for API version/i.test(detail)) {
    return " — that model name isn't available to this key: check GEMINI_MODEL in server/.env, or remove it to use the default.";
  }
  if (/no longer available/i.test(detail)) {
    return " — Google has retired this model for your account: set GEMINI_MODEL in server/.env to a current one (run the model check to list them).";
  }
  if (/location is not supported/i.test(detail)) {
    return " — Google doesn't offer this API from the server's location.";
  }
  return "";
}

async function callGemini(key, { contents, responseSchema }) {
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
    const useFallback = !fallbackBroken && attempt % 2 === 1 && FALLBACK_MODEL && FALLBACK_MODEL !== MODEL;
    const model = useFallback ? FALLBACK_MODEL : MODEL;
    const url = `${API_ROOT}/${model}:generateContent?key=${encodeURIComponent(key)}`;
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
      console.error(`Could not reach the AI service: ${err.message}`);
      lastErr = new Error("The AI generator could not be reached right now. Please try again in a moment.");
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
        // "high demand" text to the staff on the first failure.
        console.error(`Gemini 503 from ${model} (attempt ${attempt + 1}/${RETRY_DELAYS_MS.length + 1}): ${detail}`);
        if (attempt < RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[attempt]);
          continue;
        }
        const wrapped = new Error("The AI generator is busy right now — please try again in a moment.");
        wrapped.status = 503;
        throw wrapped;
      }

      if (res.status === 429) {
        // Usage limit. Each model has its own allowance, so switch to the
        // other model first; otherwise wait if Google says it is only a
        // second or two; otherwise stop with a plain explanation.
        const m = /retry in ([\d.]+)\s*s/i.exec(detail);
        const waitSec = m ? Math.ceil(Number(m[1])) : null;
        console.error(`Gemini 429 from ${model} (usage limit): ${String(detail).split("\n")[0]}`);
        const otherModelUsable = !fallbackBroken && FALLBACK_MODEL && FALLBACK_MODEL !== MODEL;
        if (otherModelUsable && attempt < RETRY_DELAYS_MS.length) {
          await sleep(RETRY_DELAYS_MS[attempt]);
          continue;
        }
        if (waitSec !== null && waitSec <= 8 && attempt < RETRY_DELAYS_MS.length) {
          await sleep((waitSec + 0.5) * 1000);
          continue;
        }
        const limited = new Error(
          `The AI generator's usage limit was reached${waitSec ? ` — please try again in about ${waitSec} seconds` : ""}. ` +
            "If this keeps happening, ask your platform administrator to raise the plan limit."
        );
        limited.status = 429;
        throw limited;
      }

      if (useFallback && (res.status === 400 || res.status === 404)) {
        console.error(`Gemini fallback model ${model} is unusable (${res.status}): ${detail} — skipping it from now on. Set GEMINI_FALLBACK_MODEL in server/.env to a current model.`);
        fallbackBroken = true;
        if (attempt < RETRY_DELAYS_MS.length) continue;
        const busy = new Error("The AI generator is busy right now — please try again in a moment.");
        busy.status = 503;
        throw busy;
      }

      // Non-503 errors (bad key, quota exhausted, malformed request, …)
      // are not transient — fail immediately with the real detail, same
      // as before, so a coordinator can actually fix the problem.
      console.error(`Gemini request failed (${res.status}): ${detail}${hintFor(detail)}`);
      const wrapped = new Error("The AI generator could not complete this request. Please try again, and contact your platform administrator if it keeps happening.");
      wrapped.status = res.status === 400 ? 502 : res.status; // a bad-key/quota error isn't the caller's bad request
      throw wrapped;
    }

    if (useFallback) console.log(`Gemini: answered by fallback model ${model}`);
    const data = await res.json();
    recordAiCall(data?.usageMetadata, model); // usage record for the platform admin; never throws
    const text = data?.candidates?.[0]?.content?.parts?.[0]?.text;
    if (!text) {
      const wrapped = new Error("The AI generator returned an empty response. Please try again.");
      wrapped.status = 502;
      throw wrapped;
    }
    try {
      return JSON.parse(text);
    } catch {
      const wrapped = new Error("The AI generator returned a response that could not be read. Please try again.");
      wrapped.status = 502;
      throw wrapped;
    }
  }
  // Unreachable in practice (every branch above returns or throws), but
  // keep a fallback throw so the function always settles.
  throw lastErr || new Error("The AI generator could not complete this request.");
}

import { BLOOM_GUIDE, cleanLevel, levelsForCount } from "./bloom.js";
import { recordAiCall } from "./usage.js";

// Prompt text for the lecturer's chosen Bloom's mix. Without a mix the
// generator still tags every question with the level it actually tests.
function bloomInstruction(levels, mcqCount) {
  const tagging = "Set bloomLevel on every question to the Bloom's taxonomy level it genuinely tests (remember, understand, apply, analyse, evaluate or create). For essay questions, favour apply, analyse, evaluate or create.";
  if (!levels || levels.length === 0 || mcqCount <= 0) return tagging;
  const counts = {};
  levels.forEach((l) => { counts[l] = (counts[l] || 0) + 1; });
  const lines = Object.keys(counts).map((l) => `- ${counts[l]} MCQ(s) at the "${l}" level: the student must ${BLOOM_GUIDE[l]}.`);
  return `The ${mcqCount} multiple-choice questions must follow this Bloom's taxonomy mix exactly:
${lines.join("\n")}
Write each MCQ so it really demands that level of thinking (for higher levels use short scenarios, data or cases and plausible distractors that reflect common reasoning errors — not just recall of a fact). ${tagging}`;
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
          bloomLevel: { type: "string", enum: ["remember", "understand", "apply", "analyse", "evaluate", "create"] },
        },
        required: ["type", "prompt", "points", "bloomLevel"],
      },
    },
  },
  required: ["questions"],
};

// Draft questions from lecturer notes. Always returns `source: 'ai_generated'`
// on each question so the builder UI can flag them for review before
// they're saved — nothing from this function is written straight to the
// exam without a human step in between.
async function generateQuestionBatch({ notesText, mcqCount = 4, essayCount = 2, subject, mcqLevels = null, avoid = [] }) {
  const key = requireKey();
  if (!notesText || notesText.trim().length < 40) {
    const err = new Error("Notes are too short to generate meaningful questions from (need at least a few sentences).");
    err.status = 400;
    throw err;
  }

  const prompt = `You are writing exam questions for a university course${subject ? ` in ${subject}` : ""}, from the lecturer's notes below.

Generate exactly ${mcqCount} multiple-choice questions and ${essayCount} essay questions, based only on material actually present in the notes — do not invent facts not supported by the notes.

${bloomInstruction(mcqLevels, mcqCount)}
${avoid.length ? "Do not repeat or rephrase any of these questions that were already written:\n" + avoid.map((a) => "- " + a).join("\n") + "\n" : ""}For each MCQ: exactly 4 options, exactly one marked correct:true, the rest correct:false. Points default to 2 unless the material suggests otherwise.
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
    bloomLevel: cleanLevel(q.bloomLevel),
    source: "ai_generated",
  })).filter((q) => q.prompt);
}


// ---------------------------------------------------------------------
// Speed: ONE call that writes 20+ questions with rubrics means one very
// long generation, and the staff member waits for all of it. So a larger
// request is split into up to 4 smaller calls that run AT THE SAME TIME,
// each given its own slice of the notes (so the batches cover different
// material and don't repeat each other), then merged. Small requests, or
// short notes, still use a single call exactly as before.
// ---------------------------------------------------------------------
const QUESTIONS_PER_CALL = 6;
// 2 by default: a free API key only allows about 5 requests per MINUTE, and every retry
// counts. With a paid key set GEMINI_MAX_PARALLEL=4 in server/.env for the fastest result.
const MAX_PARALLEL_CALLS = Math.max(1, Math.min(6, Number(process.env.GEMINI_MAX_PARALLEL) || 2));
const MIN_CHARS_TO_SPLIT = 2500;

function splitNotes(text, parts) {
  const clean = text.trim();
  if (parts <= 1) return [clean];
  const target = Math.ceil(clean.length / parts);
  const paras = clean.split(/\n\s*\n/);
  const chunks = [];
  if (paras.length >= parts * 2) {
    let cur = "";
    for (const p of paras) {
      if (cur && cur.length + p.length > target && chunks.length < parts - 1) {
        chunks.push(cur);
        cur = "";
      }
      cur += (cur ? "\n\n" : "") + p;
    }
    if (cur) chunks.push(cur);
  } else {
    // No useful paragraph breaks — cut at the nearest sentence end.
    let start = 0;
    for (let i = 1; i < parts; i++) {
      const rough = start + target;
      const cut = clean.indexOf(". ", rough);
      const end = cut === -1 || cut > rough + 400 ? rough : cut + 1;
      chunks.push(clean.slice(start, end));
      start = end;
    }
    chunks.push(clean.slice(start));
  }
  return chunks.filter((c) => c.trim().length > 0);
}

const share = (n, parts, i) => Math.floor(n / parts) + (i < n % parts ? 1 : 0);

async function generateQuestionsOnce({ notesText, mcqCount = 4, essayCount = 2, subject, bloomMix = null }) {
  const started = Date.now();
  const notes = String(notesText || "");
  const total = mcqCount + essayCount;
  let calls = Math.min(MAX_PARALLEL_CALLS, Math.ceil(total / QUESTIONS_PER_CALL));
  if (notes.trim().length < MIN_CHARS_TO_SPLIT) calls = 1;
  const allLevels = levelsForCount(bloomMix, mcqCount);
  if (calls <= 1) return generateQuestionBatch({ notesText: notes, mcqCount, essayCount, subject, mcqLevels: allLevels });

  const chunks = splitNotes(notes.slice(0, 20000), calls);
  const jobs = chunks
    .map((chunk, i) => ({ notesText: chunk, mcqCount: share(mcqCount, chunks.length, i), essayCount: share(essayCount, chunks.length, i), subject, mcqLevels: [] }))
    .filter((j) => j.mcqCount + j.essayCount > 0);
  // Deal the requested levels out across the parallel calls so that, taken
  // together, they still match the lecturer's mix exactly.
  allLevels.forEach((lvl) => {
    const target = jobs.filter((j) => j.mcqLevels.length < j.mcqCount).sort((a, b) => (a.mcqLevels.length / a.mcqCount) - (b.mcqLevels.length / b.mcqCount))[0];
    if (target) target.mcqLevels.push(lvl);
  });

  const settled = await Promise.allSettled(jobs.map((j) => generateQuestionBatch(j)));
  const ok = settled.filter((s) => s.status === "fulfilled");
  if (ok.length === 0) throw settled[0].reason; // every call failed: surface Google's real message
  settled.forEach((s, i) => {
    if (s.status === "rejected") console.error(`Gemini batch ${i + 1}/${jobs.length} failed: ${s.reason?.message}`);
  });
  const questions = ok.flatMap((s) => s.value);
  const failed = settled.find((s) => s.status === "rejected");
  if (failed) questions.warning = `Only ${questions.length} of ${total} questions were generated — ${failed.reason?.message || "part of the request failed"}`;
  console.log(`Gemini: ${questions.length} questions in ${Date.now() - started} ms (${jobs.length} parallel calls, ${ok.length} succeeded)`);
  return questions;
}

// The model sometimes returns one question fewer (or more) than asked, even
// when told "exactly N". Top up any shortfall with one extra call and trim
// any excess, so the lecturer gets the numbers they typed in.
export async function generateQuestionsFromNotes({ notesText, mcqCount = 4, essayCount = 2, subject, bloomMix = null }) {
  const first = await generateQuestionsOnce({ notesText, mcqCount, essayCount, subject, bloomMix });
  const warning = first.warning;
  let mcqs = first.filter((q) => q.type === "mcq");
  let essays = first.filter((q) => q.type === "essay");
  const missingMcq = Math.max(0, mcqCount - mcqs.length);
  const missingEssay = Math.max(0, essayCount - essays.length);
  if (missingMcq + missingEssay > 0 && String(notesText || "").trim().length >= 40) {
    try {
      const wanted = levelsForCount(bloomMix, mcqCount);
      mcqs.forEach((q) => { const i = wanted.indexOf(q.bloomLevel); if (i >= 0) wanted.splice(i, 1); });
      const extra = await generateQuestionBatch({
        notesText: String(notesText).slice(0, 20000),
        mcqCount: missingMcq,
        essayCount: missingEssay,
        subject,
        mcqLevels: wanted.slice(0, missingMcq),
        avoid: first.map((q) => q.prompt),
      });
      mcqs = mcqs.concat(extra.filter((q) => q.type === "mcq"));
      essays = essays.concat(extra.filter((q) => q.type === "essay"));
    } catch (err) {
      console.error(`Gemini top-up call failed: ${err.message}`);
    }
  }
  const out = mcqs.slice(0, mcqCount).concat(essays.slice(0, essayCount));
  if (out.length < mcqCount + essayCount && !warning) {
    out.warning = `The AI generator returned ${out.length} of the ${mcqCount + essayCount} questions you asked for. You can click Generate again to get more.`;
  } else if (warning) {
    out.warning = warning;
  }
  return out;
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
// and leave the authoritative `score` column null until a staff member
// accepts or overrides it (see routes/grading.js).
//
// pageImages: photos of a handwritten answer script ([{ mimeType, base64 }]).
// Gemini reads the handwriting itself; when the writing is hard to read the
// confidence comes back low, which is the signal to mark that one by hand.
export async function gradeEssay({ questionPrompt, rubric, studentText, maxPoints, pageImages = [] }) {
  const key = requireKey();
  const hasText = !!(studentText && studentText.trim());
  if (!hasText && pageImages.length === 0) {
    return { score: 0, confidence: 1, feedback: "No answer was submitted." };
  }

  const prompt = `Grade this student's essay answer out of ${maxPoints} points, strictly against the rubric given. Be consistent and fair — do not reward length or confident tone over rubric coverage.

Question:
${questionPrompt}

Rubric:
${rubric || "(no rubric provided — grade for correctness, clarity, and completeness relative to the question)"}

Student's answer:
${hasText ? `"""\n${studentText.slice(0, 8000)}\n"""` : "(no typed text)"}
${pageImages.length ? `\nThe student also wrote part or all of the answer by hand. ${pageImages.length} photo(s) of the answer script are attached, in page order. Read the handwriting carefully and grade what is written there together with any typed text. If some of it is illegible, say so in the feedback and lower your confidence.\n` : ""}
Return:
- score: a number from 0 to ${maxPoints}
- confidence: your confidence in this score, from 0 (guessing) to 1 (very confident) — lower it if the answer is ambiguous, partially off-topic, or the rubric doesn't clearly cover what's written
- feedback: 2-4 sentences citing specifically which rubric points were and weren't met`;

  const result = await callGemini(key, {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          ...pageImages.map((p) => ({ inline_data: { mime_type: p.mimeType || "image/jpeg", data: p.base64 } })),
        ],
      },
    ],
    responseSchema: GRADE_SCHEMA,
  });

  const score = Math.max(0, Math.min(maxPoints, Number(result.score) || 0));
  const confidence = Math.max(0, Math.min(1, Number(result.confidence) || 0));
  return { score, confidence, feedback: String(result.feedback || "").trim() };
}

// Suggest a mark for one assignment submission. Advisory only: the route stores
// it in the ai_* columns and leaves the real `score` empty until a lecturer
// approves it. `files` are inline attachments the model can read directly
// ([{ mimeType, base64 }]): images, or a PDF that has no selectable text.
export async function gradeAssignment({ title, instructions, rubric, maxPoints, studentText, studentNote, files = [] }) {
  const key = requireKey();
  const hasText = !!(studentText && studentText.trim());
  if (!hasText && files.length === 0) {
    return { score: 0, confidence: 1, feedback: "The submitted file had no readable content." };
  }
  const prompt = `Mark this student's assignment submission out of ${maxPoints} marks. Be consistent and fair: do not reward length or confident tone over what the brief and rubric ask for.

Assignment title: ${title}

Assignment instructions:
${instructions || "(none given beyond the title)"}

Marking rubric:
${rubric || "(no rubric provided. Mark for how fully and correctly the work answers the instructions, and for clarity and evidence of understanding.)"}
${studentNote ? `\nNote from the student: ${String(studentNote).slice(0, 500)}\n` : ""}
Student's submission:
${hasText ? `"""\n${studentText.slice(0, 20000)}\n"""` : "(see the attached file)"}
${files.length ? `\n${files.length} attached file(s) hold the submission or part of it. Read them carefully, including handwriting. If something is illegible, say so and lower your confidence.\n` : ""}
Return:
- score: a number from 0 to ${maxPoints}
- confidence: from 0 (guessing) to 1 (very confident). Lower it if the work is ambiguous, off-topic, hard to read, or the rubric does not clearly cover what was written.
- feedback: 3-5 sentences written to the student, saying what earned marks and what was missing.`;
  const result = await callGemini(key, {
    contents: [
      {
        role: "user",
        parts: [
          { text: prompt },
          ...files.map((f) => ({ inline_data: { mime_type: f.mimeType, data: f.base64 } })),
        ],
      },
    ],
    responseSchema: GRADE_SCHEMA,
  });
  const score = Math.max(0, Math.min(maxPoints, Number(result.score) || 0));
  const confidence = Math.max(0, Math.min(1, Number(result.confidence) || 0));
  return { score: Math.round(score * 100) / 100, confidence, feedback: String(result.feedback || "").trim() };
}

export { GeminiNotConfiguredError };
