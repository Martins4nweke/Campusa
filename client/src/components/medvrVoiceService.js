import { getToken } from "../lib/staffApi.js";
import { getStudyToken } from "../lib/studyApi.js";
import { getStudyLiveCode } from "../lib/studyVoice.js";

// Inside an Ossevia Study live lecture the host uses the Study endpoints and sign-in; elsewhere, Varsitor's.
const route = (lectureId, kind) => {
  const c = getStudyLiveCode();
  return c
    ? { url: `/study/live/${encodeURIComponent(c)}/${kind === "voice" ? "voice-session" : "intent"}`, token: getStudyToken() }
    : { url: `/staff/lectures/${lectureId}/${kind === "voice" ? "medvr-voice-session" : "medvr-intent"}`, token: getToken() };
};

// Live speech-to-text for the Ossevia 3D lab through Varsitor's speech service (OpenAI realtime transcription).
// The server hands out a short-lived key (routes/medvrVoice.js); this browser then sends the lecturer's
// microphone straight to the service over WebRTC and receives finished sentences as text.
// Only the lecturer's own microphone is used. Returns a stop() function.

const BASE = import.meta.env.VITE_API_URL || "/api";
const DONE = "conversation.item.input_audio_transcription.completed";

export async function startServiceVoice({ lectureId, terms, onPhrase, onEnded }) {
  const r0 = route(lectureId, "voice");
  const res = await fetch(`${BASE}${r0.url}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${r0.token}` },
    body: JSON.stringify({ terms }),
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || !data.secret) throw new Error(data.error || "The speech service isn't available.");

  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
  });
  const pc = new RTCPeerConnection();
  stream.getTracks().forEach((t) => pc.addTrack(t, stream));
  const events = pc.createDataChannel("oai-events");

  let ended = false;
  const stop = () => {
    if (ended) return;
    ended = true;
    try {
      events.close();
    } catch {
      /* already closed */
    }
    pc.close();
    stream.getTracks().forEach((t) => t.stop());
  };
  const lost = () => {
    if (ended) return;
    stop();
    onEnded?.();
  };

  events.onmessage = (e) => {
    try {
      const ev = JSON.parse(e.data);
      if (ev.type === DONE && typeof ev.transcript === "string" && ev.transcript.trim()) onPhrase(ev.transcript);
    } catch {
      /* not an event we use */
    }
  };
  events.onclose = lost;
  pc.onconnectionstatechange = () => {
    if (pc.connectionState === "failed" || pc.connectionState === "closed") lost();
  };

  try {
    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    const answer = await fetch("https://api.openai.com/v1/realtime/calls", {
      method: "POST",
      body: offer.sdp,
      headers: { Authorization: `Bearer ${data.secret}`, "Content-Type": "application/sdp" },
    });
    if (!answer.ok) throw new Error("The speech service refused the connection.");
    await pc.setRemoteDescription({ type: "answer", sdp: await answer.text() });
  } catch (err) {
    stop();
    throw err;
  }
  return stop;
}

// The speech interpreter: what the lecturer said (with the sentences before it and what is on screen) in,
// one suggested change out. Returns the intent, or null when the interpreter is slow or unavailable
// (the caller then uses the simple word rules). `unavailable` is set when the server has no interpreter.
export async function interpretSpeech({ lectureId, said, recent, current, concepts, timeoutMs = 3500 }) {
  if (!lectureId) return { intent: null, unavailable: true };
  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), timeoutMs);
  try {
    const r1 = route(lectureId, "intent");
    const res = await fetch(`${BASE}${r1.url}`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${r1.token}` },
      body: JSON.stringify({ said, recent, current, concepts }),
      signal: ctl.signal,
    });
    if (res.status === 503 || res.status === 404) return { intent: null, unavailable: true };
    if (!res.ok) return { intent: null };
    const data = await res.json().catch(() => ({}));
    return { intent: data.intent || null };
  } catch {
    return { intent: null };
  } finally {
    clearTimeout(timer);
  }
}
