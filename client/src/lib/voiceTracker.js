// Client-side voice/speech detection (see DECISIONS.md "Proctoring: gaze
// + voice monitoring", Stage 3). Wraps @ricky0123/vad-web's MicVAD, which
// itself wraps Silero VAD (a small neural net trained to recognize human
// speech) running via ONNX Runtime Web/WASM entirely in the browser — no
// audio is streamed to the server for this specific check. A short clip
// is uploaded separately, and only when the exam's voiceEvidenceMode is
// 'record_clip' — see uploadVoiceClip below.
//
// Why VAD and not a simple volume/decibel threshold: a decibel meter
// can't tell a loud sneeze, a chair scrape, or a burst of keyboard clicks
// apart from someone talking — it only knows "loud" vs "quiet". Silero
// VAD is trained specifically on the acoustic shape of speech, and
// vad-web layers its own "misfire" rejection on top of that: a sound
// that briefly looks speech-like but doesn't sustain long enough (a
// cough, one loud keystroke, a door closing) fires onVADMisfire instead
// of onSpeechEnd. That built-in rejection is the actual mechanism that
// tells keyboard noise apart from talking here — nothing in this file
// inspects "is this specifically a keyboard sound"; the model has
// already learned "is this specifically speech."
//
// Explicit scope, confirmed with the user (AskUserQuestion: "Log + let a
// human judge"): this detects that sustained speech happened and logs it
// with a timestamp, optionally with a short clip. It does NOT judge
// intent, filter by loudness or distance, or try to identify who's
// speaking — a neighbour walking past and talking to a roommate is
// explicitly a case a human invigilator resolves via the same
// appeal/resolve flow every other flag already uses, not something this
// code tries to rule out automatically.
//
// External CDN dependency, disclosed the same way as MediaPipe in
// gazeTracker.js: both vad-web's own worklet/model assets and
// onnxruntime-web's WASM binary load from jsDelivr, pinned to the exact
// versions installed in package.json (never @latest), so an upstream CDN
// change can't silently change behavior here without a deliberate
// version bump. Fails open exactly like gaze detection — if the CDN is
// unreachable, voice detection simply never activates for that session;
// nothing else about the exam is affected.
const VAD_BASE = "https://cdn.jsdelivr.net/npm/@ricky0123/vad-web@0.0.31/dist/";
const ORT_WASM_BASE = "https://cdn.jsdelivr.net/npm/onnxruntime-web@1.30.0/dist/";

// `stream` is the SAME getUserMedia stream ProctorRuntime already holds
// for the face camera (ExamRoom.jsx's beginMonitoring already requests
// audio: true alongside video) — deliberately not a second, independent
// getUserMedia() call, which would prompt the student for mic access
// twice and open a redundant audio track.
//
// vad-web's default pauseStream() calls stream.getTracks().forEach(t =>
// t.stop()) — safe for a mic-only stream it opened itself, but it would
// also stop the shared stream's VIDEO track if handed that stream
// directly. So this wraps just the audio track into its own MediaStream
// up front, and overrides pause/resume to disable/enable that track
// rather than stop it — the shared face stream (and its video track) is
// never touched by anything in this file.
export async function createVoiceDetector(stream, callbacks) {
  const { MicVAD } = await import("@ricky0123/vad-web");
  const audioOnly = new MediaStream(stream.getAudioTracks());
  return MicVAD.new({
    baseAssetPath: VAD_BASE,
    onnxWASMBasePath: ORT_WASM_BASE,
    startOnLoad: false,
    // Pushed to near-maximum sensitivity (2026-09-25, see DECISIONS.md
    // "Voice rule: single-letter/short-answer speech") — first loosened
    // from vad-web's defaults (0.5 / 3 frames) to 0.4 / 2 after real
    // speech went undetected, then pushed further on explicit request to
    // also catch a single spoken letter ("A", "B"...) used to give a
    // one-word answer without triggering what "sustained speech" used to
    // mean. minSpeechFrames: 1 means almost any sound the model itself
    // classifies as speech (not just loud/short vs quiet/long — Silero
    // is trained on the acoustic shape of speech, not volume or duration)
    // counts, rather than being discarded as a misfire. This intentionally
    // trades precision for recall: coughs, a sharp exhale, or a very
    // short exclamation are now more likely to also register as
    // voice_detected. That's an accepted tradeoff under the existing "log
    // + let a human judge" model (see Stage 3) — nothing here auto-
    // penalizes a student, every detection still just becomes one flag an
    // invigilator reviews. It still cannot tell WHAT was said (see
    // DECISIONS.md for why recognizing specifically "a letter A-Z was
    // spoken" needs real speech-to-text, a separate, bigger feature).
    positiveSpeechThreshold: 0.3,
    minSpeechFrames: 1,
    getStream: async () => audioOnly,
    pauseStream: async (s) => {
      s.getAudioTracks().forEach((t) => (t.enabled = false));
    },
    resumeStream: async (s) => {
      s.getAudioTracks().forEach((t) => (t.enabled = true));
      return s;
    },
    ...callbacks,
  });
}

// A muted or disabled microphone (or one that stopped delivering real
// samples for some other reason) produces an exactly flat, zero-variance
// signal — physically different from even a silent room's noise floor (a
// live mic always picks up faint self-noise, AC hum, etc.). Same idea as
// ProctorRuntime's checkPresenceHeuristic for "no face": a cheap,
// model-free check for "is this input real," run on the raw frames
// vad-web already hands back via onFrameProcessed. This is a separate
// signal from VAD's own speech/no-speech judgment — VAD staying quiet
// just means nobody is currently talking; this means the mic itself may
// not be delivering real audio at all (a way to notice "reduce volume to
// zero" being confused for "mute the mic," or an actually-muted/disabled
// input device).
export function isFlatSilence(frame) {
  if (!frame || frame.length === 0) return false;
  let sum = 0,
    sumSq = 0;
  for (let i = 0; i < frame.length; i++) {
    sum += frame[i];
    sumSq += frame[i] * frame[i];
  }
  const mean = sum / frame.length;
  const variance = sumSq / frame.length - mean * mean;
  return variance < 1e-9;
}

// Encodes a Float32Array of mono samples (as vad-web's onSpeechEnd hands
// back, sample rate fixed at 16000 by the library) into a 16-bit PCM WAV
// Blob — the simplest format every OS media player and browser <audio>
// tag opens with zero extra work for whoever reviews it later, and no
// extra encoding dependency (WAV is just a header plus raw samples).
export function encodeWav(float32, sampleRate = 16000) {
  const buffer = new ArrayBuffer(44 + float32.length * 2);
  const view = new DataView(buffer);
  function writeString(offset, str) {
    for (let i = 0; i < str.length; i++) view.setUint8(offset + i, str.charCodeAt(i));
  }
  writeString(0, "RIFF");
  view.setUint32(4, 36 + float32.length * 2, true);
  writeString(8, "WAVE");
  writeString(12, "fmt ");
  view.setUint32(16, 16, true); // fmt chunk size
  view.setUint16(20, 1, true); // PCM
  view.setUint16(22, 1, true); // mono
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * 2, true); // byte rate
  view.setUint16(32, 2, true); // block align
  view.setUint16(34, 16, true); // bits per sample
  writeString(36, "data");
  view.setUint32(40, float32.length * 2, true);
  let offset = 44;
  for (let i = 0; i < float32.length; i++, offset += 2) {
    const s = Math.max(-1, Math.min(1, float32[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
  }
  return new Blob([buffer], { type: "audio/wav" });
}
