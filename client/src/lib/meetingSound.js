import { useEffect, useRef, useState } from "react";
import { RoomEvent, Track } from "livekit-client";

// Meeting sound fix (16 Nov 2026), from the field test of a call between South Africa and Nigeria.
// 1. Smoother playback: each device keeps about 0.2 s of incoming sound in reserve, so the short stalls that mobile
//    networks have (seen in the log) no longer break speech. Costs about 0.2 s of extra delay.
// 2. Krisp noise removal (LiveKit Cloud; included in the Ship plan): an AI filter on this device's microphone that
//    removes background noise before the voice is sent. About 2 MB, downloaded the first time a person unmutes (never
//    for people who only listen) and then kept by the browser. Not on Safari (iPhones): there the browser's own noise
//    removal stays. Off for music meetings. Each person can switch it off; it starts off on phones set to save data.

export const PLAYOUT_MS = 200;
// What the field-test log records about this device's sound (read by the log every 20 s).
export const soundStatus = { noise: "", playoutMs: PLAYOUT_MS };

function cushion(track, ms = PLAYOUT_MS) {
  try {
    const rx = track?.receiver;
    if (!rx) return;
    if ("jitterBufferTarget" in rx) rx.jitterBufferTarget = ms; // milliseconds (current browsers)
    else if ("playoutDelayHint" in rx) rx.playoutDelayHint = ms / 1000; // seconds (older Chrome)
  } catch {
    /* this browser plays as soon as sound arrives */
  }
}

// A larger cushion for very uneven connections (2026-11-17, from field log E39SRSHT: one listener's sound arrived up
// to 0.9 s late on 3G). samples: how unevenly sound arrived (jitter, ms), one every 5 s, newest last. Raise to
// PLAYOUT_HIGH_MS when 2 of the last 6 (30 s) were over 150 ms; back to PLAYOUT_MS when the last 12 (60 s) were all
// under 80 ms. Only this listener's own playback changes: a little later, fewer breaks.
export const PLAYOUT_HIGH_MS = 400;
export function chooseCushion(samples, current = PLAYOUT_MS) {
  const last6 = samples.slice(-6);
  if (current < PLAYOUT_HIGH_MS && last6.filter((j) => j > 150).length >= 2) return PLAYOUT_HIGH_MS;
  const last12 = samples.slice(-12);
  if (current > PLAYOUT_MS && last12.length >= 12 && last12.every((j) => j < 80)) return PLAYOUT_MS;
  return current;
}

// Applies the playback cushion to everyone's sound, now and whenever someone new is heard.
export function useSmoothPlayback(room) {
  useEffect(() => {
    if (!room) return undefined;
    let target = PLAYOUT_MS;
    const samples = [];
    const tracks = () => {
      const out = [];
      for (const p of room.remoteParticipants?.values?.() || []) {
        for (const pub of p.audioTrackPublications?.values?.() || []) if (pub.track) out.push(pub.track);
      }
      return out;
    };
    const onSub = (track) => {
      if (track?.kind === Track.Kind.Audio) cushion(track, target);
    };
    for (const t of tracks()) cushion(t, target);
    soundStatus.playoutMs = target;
    room.on(RoomEvent.TrackSubscribed, onSub);
    // Every 5 s: how unevenly sound is arriving (the worst of everyone heard); adjust the cushion if needed.
    const timer = setInterval(async () => {
      if (document.visibilityState !== "visible") return;
      let jitter = 0;
      for (const t of tracks()) {
        try {
          const rs = t.getReceiverStats ? await t.getReceiverStats() : null;
          if (rs?.jitter) jitter = Math.max(jitter, rs.jitter * 1000);
        } catch {
          /* no reading from this one */
        }
      }
      samples.push(jitter);
      if (samples.length > 24) samples.shift();
      const next = chooseCushion(samples, target);
      if (next !== target) {
        target = next;
        soundStatus.playoutMs = target;
        for (const t of tracks()) cushion(t, target);
      }
    }, 5000);
    return () => {
      clearInterval(timer);
      room.off(RoomEvent.TrackSubscribed, onSub);
    };
  }, [room]);
}

const PREF = "varsitor:noise-filter";
const readPref = () => {
  try {
    const v = localStorage.getItem(PREF);
    return v === null ? null : v === "1";
  } catch {
    return null;
  }
};
const lowEndDevice = () => (navigator.deviceMemory && navigator.deviceMemory <= 2) || (navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4);

// state: "off" (switched off) | "waiting" (will start when you unmute) | "loading" | "on" | "unavailable"
export function useNoiseFilter({ room, lp, music, lowData, allowed }) {
  const [wanted, setWanted] = useState(() => {
    const v = readPref();
    if (v !== null) return v;
    // On by default, low-data mode included (2026-11-17): the filter adds nothing to the call's data, only a one-time
    // download of about 2 MB, and phones are where background noise is worst. Off only if the browser itself is set
    // to save data; anyone can still switch it.
    return !navigator.connection?.saveData;
  });
  const [state, setState] = useState("waiting");
  const proc = useRef(null);
  const running = useRef(false);
  const on = !!allowed && !music && wanted;
  soundStatus.noise = state;

  useEffect(() => {
    if (!room || !lp) return undefined;
    let dead = false;
    const micTrack = () => lp.getTrackPublication(Track.Source.Microphone)?.track;
    const apply = async () => {
      if (dead || running.current) return;
      const track = micTrack();
      if (!on) {
        if (track && proc.current && track.getProcessor?.()) {
          running.current = true;
          try {
            await track.stopProcessor();
          } catch {
            /* already stopped */
          }
          running.current = false;
        }
        if (!dead) setState(allowed && !music ? "off" : "unavailable");
        return;
      }
      if (!track) {
        setState("waiting"); // starts the first time you unmute: listeners never download it
        return;
      }
      if (track.getProcessor?.()) {
        setState("on");
        return;
      }
      running.current = true;
      setState("loading");
      try {
        // A slow network used to leave this waiting for ever (6 MB to fetch) and a failed start could leave the voice silent:
        // after 12 seconds it gives up, takes the filter off the microphone and keeps the browser's own noise removal.
        const lim = (p) => Promise.race([p, new Promise((_, no) => setTimeout(() => no(new Error("slow")), 12000))]);
        const { KrispNoiseFilter, isKrispNoiseFilterSupported } = await lim(import("./krispFilter.js"));
        if (!isKrispNoiseFilterSupported()) throw new Error("unsupported");
        proc.current = proc.current || KrispNoiseFilter({ quality: lowEndDevice() ? "low" : "medium" });
        await lim(track.setProcessor(proc.current));
        if (!dead) setState("on");
      } catch {
        try {
          micTrack()?.stopProcessor?.().catch(() => {});
        } catch {
          /* nothing to remove */
        }
        proc.current = null;
        if (!dead) setState("unavailable"); // the browser's own noise removal stays on
      }
      running.current = false;
    };
    apply();
    const onPub = (pub) => {
      if (pub?.source === Track.Source.Microphone) setTimeout(apply, 300);
    };
    room.on(RoomEvent.LocalTrackPublished, onPub);
    return () => {
      dead = true;
      room.off(RoomEvent.LocalTrackPublished, onPub);
    };
  }, [room, lp, on]); // eslint-disable-line react-hooks/exhaustive-deps

  const toggle = () => {
    const next = !wanted;
    setWanted(next);
    try {
      localStorage.setItem(PREF, next ? "1" : "0");
    } catch {
      /* remembered for this meeting only */
    }
  };
  return { state, wanted, toggle, possible: !!allowed && !music };
}
