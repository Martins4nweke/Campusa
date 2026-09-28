// Client-side speech-CONTENT detection (decided 2026-09-25, see
// DECISIONS.md "Voice content matching: transcribing exam-relevant
// speech"). This is deliberately a second, independent layer on top of
// voiceTracker.js's Silero VAD, not a replacement for it:
//
//   - voiceTracker.js (VAD) answers "was that sound speech?" — acoustic
//     shape only, no idea what was said. Still runs exactly as before,
//     still the thing that (optionally) records a downloadable clip.
//   - This file answers "what did they actually say, and does it sound
//     like they're feeding/reading out an exam answer?" — real
//     transcription, via the browser's built-in Web Speech API
//     (SpeechRecognition). A transcript match becomes a SECOND, more
//     specific flag alongside whatever voiceTracker.js already logged —
//     see the wiring in ProctorRuntime.jsx.
//
// Real, accepted tradeoff (confirmed with the user, see DECISIONS.md):
// unlike the fully-local VAD/gaze/device models, Web Speech API sends
// the raw microphone audio to the browser vendor's servers (Google's,
// in Chrome/Edge) to transcribe it. This is a genuine, disclosed change
// from "nothing leaves the browser" — same disclosure treatment as the
// TURN relay and the MediaPipe/vad-web CDN dependencies elsewhere in
// this codebase, just for a different vendor. No new npm dependency and
// no CDN load either way — SpeechRecognition is a browser-native API,
// not a library.
//
// Support is inconsistent outside Chromium browsers (Chrome, Edge) —
// Firefox and Safari either lack it or ship a much weaker version. This
// fails open exactly like every other detector here: unsupported means
// this layer simply never activates for that session, nothing else
// about the exam is affected, and the existing VAD-based voice_detected
// flag (which needs no browser support beyond WASM) is unaffected.

export function isSpeechRecognitionSupported() {
  return typeof window !== "undefined" && !!(window.SpeechRecognition || window.webkitSpeechRecognition);
}

// `callbacks.onMatch(matchedText, fullTranscript)` fires once per final
// transcript segment that matches EXAM_CONTENT_PATTERN below. Continuous
// mode with interimResults off — only committed (final) transcript
// segments are checked, so a word still being revised mid-sentence by
// the recognizer's own logic can't cause a premature/wrong match.
//
// Does NOT take a stream argument: SpeechRecognition always captures
// from the browser's own default audio input, it can't be pointed at a
// specific MediaStream object the way vad-web can. In practice this
// doesn't prompt a second mic permission dialog — mic permission is
// granted per-origin, not per API, and ExamRoom's beginMonitoring
// already obtained it via getUserMedia before this ever starts.
export function createSpeechContentDetector(callbacks) {
  const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
  const recognizer = new SpeechRecognition();
  recognizer.continuous = true;
  recognizer.interimResults = false;
  recognizer.lang = "en-US";

  recognizer.onresult = (event) => {
    for (let i = event.resultIndex; i < event.results.length; i++) {
      const result = event.results[i];
      if (!result.isFinal) continue;
      const transcript = result[0]?.transcript || "";
      const match = matchExamContent(transcript);
      if (match) callbacks.onMatch?.(match, transcript);
    }
  };

  // Chrome auto-stops recognition after a period of silence or a fixed
  // max duration — restart it transparently so this behaves like an
  // always-on listener for the whole exam, same as vad-web's own
  // continuous operation. Not restarted after an explicit stop() (exam
  // ended / component unmounting) or after 'aborted'/'not-allowed'
  // (mic permission pulled mid-exam — fail open, same as everywhere
  // else, rather than retry-looping against a permission the student
  // just revoked).
  let stoppedDeliberately = false;
  recognizer.onend = () => {
    if (!stoppedDeliberately) {
      try {
        recognizer.start();
      } catch {
        // already starting/started — benign race, next onend retries
      }
    }
  };
  recognizer.onerror = (event) => {
    if (event.error === "not-allowed" || event.error === "aborted") stoppedDeliberately = true;
    callbacks.onError?.(event.error);
  };

  return {
    start() {
      stoppedDeliberately = false;
      try {
        recognizer.start();
      } catch {
        // ignore — already running
      }
    },
    stop() {
      stoppedDeliberately = true;
      try {
        recognizer.stop();
      } catch {
        // ignore
      }
    },
  };
}

// Word-to-digit map so both "3" and "three" match — a spoken transcript
// virtually always comes back as words for small numbers, digits for
// larger/ambiguous ones, and this needs to catch either.
const NUMBER_WORDS = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16,
  seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
};

// Deliberately pattern-based, not a fixed phrase list — see DECISIONS.md
// for the full reasoning. Matches:
//   - "number"/"no"/"question" + a digit or number word ("number 4",
//     "no. 12", "question three")
//   - "option"/"answer" + a letter A-E, or "the answer is <A-E>"
//   - a bare single letter A-E spoken as its own utterance (the exact
//     "say a lone letter" pattern DECISIONS.md's earlier VAD-sensitivity
//     entry could only catch acoustically, not by content, until now)
//   - "help me" (the literal phrase the user asked to catch)
// Case-insensitive; SpeechRecognition already returns lowercase text
// for en-US in every tested browser, but this doesn't rely on that.
const NUMBER_WORD_ALT = Object.keys(NUMBER_WORDS).join("|");
// "no" is deliberately kept separate from "number"/"question" below —
// found by testing (2026-09-25): allowing "no" + a spelled-out number
// WORD matched the ordinary English phrase "no one" ("no one is here"),
// since "one" is also a number word. "no"/"no." followed by a DIGIT
// ("no 1", "no. 12") has no such collision — nobody says "no. twelve"
// the way they say "no one" — so only "number"/"question" (which don't
// collide with common phrases) accept spelled-out number words; bare
// "no"/"no." requires an actual digit.
const EXAM_CONTENT_PATTERN = new RegExp(
  `\\b(?:` +
    `(?:number|question)\\s*(?:\\d{1,2}|${NUMBER_WORD_ALT})` + // "number 4", "question three"
    `|no\\.?\\s*\\d{1,2}\\b` + // "no 1", "no. 12" — digit only, see note above
    `|(?:option|answer)\\s*(?:is\\s*)?(?:[a-e]|\\d{1,2}|${NUMBER_WORD_ALT})\\b` + // "option A", "answer is C", "option 1"
    `|the\\s+answer\\s+is\\b` + // "the answer is" (even with no letter caught yet — still worth flagging)
    `|help\\s+me\\b` + // literal phrase requested
    `|tell\\s+me\\b` + // literal phrase requested
    `|what\\s+is\\b` + // literal phrase requested
    `)`,
  "i"
);
// A bare single letter A-E, or a bare number, as the WHOLE utterance —
// checked separately (not folded into the regex above) because "a" and
// "I" are also common English words ("a book", "I think"), and a lone
// number said in passing ("I have 3 dogs") isn't inherently suspicious
// EITHER — but a short, isolated utterance that is JUST "3" or JUST "A"
// and nothing else is exactly the "break the answer into fragments to
// dodge detection" pattern this was asked to catch (see DECISIONS.md
// "Voice rule: single-letter/short-answer speech").
const BARE_LETTER_PATTERN = /^\s*[a-e]\s*[.,]?\s*$/i;
const BARE_NUMBER_PATTERN = new RegExp(`^\\s*(?:\\d{1,2}|${NUMBER_WORD_ALT})\\s*[.,]?\\s*$`, "i");

// Returns the matched substring (for the flag's detail text) or null.
export function matchExamContent(transcript) {
  const text = (transcript || "").trim();
  if (!text) return null;
  if (BARE_LETTER_PATTERN.test(text) || BARE_NUMBER_PATTERN.test(text)) return text;
  const m = text.match(EXAM_CONTENT_PATTERN);
  return m ? m[0] : null;
}
