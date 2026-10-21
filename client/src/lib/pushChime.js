// Varsitor's own notification chime (2026-10-11).
//
// Browsers do not let a website choose the sound of a system notification, so
// when a push arrives while Varsitor is open (any tab or the installed app, in
// front or in the background) the service worker (public/push-sw.js) tells the
// page, and the page plays this short chime itself. It is made with the Web
// Audio API, so there is no sound file to load or cache.
//
//  - A browser only lets a page make sound after the person has tapped, clicked
//    or pressed a key on it once. We prepare the audio on that first touch.
//    If it never happened, the chime is simply skipped: the system
//    notification is unaffected.
//  - Never on exam pages (a speaker sound could be picked up by the exam's
//    microphone check) or live-lecture pages.
//  - A person can switch it off: localStorage "varsitor-chime" = "off".
//  - Everything here is wrapped so a problem can only mean "no chime".

const OFF_ON = [/^\/session\//, /^\/lecture/, /^\/l\//, /^\/staff\/classroom\/(live|classic|meet)\//];
const MIN_GAP_MS = 2500;

let ctx = null;
let lastAt = 0;

function chimeAllowedHere() {
  try {
    if (localStorage.getItem("varsitor-chime") === "off") return false;
  } catch {
    /* storage unavailable: chime stays on */
  }
  const path = typeof location !== "undefined" ? location.pathname : "/";
  return !OFF_ON.some((rx) => rx.test(path));
}

function getContext() {
  if (ctx) return ctx;
  const AC = typeof window !== "undefined" && (window.AudioContext || window.webkitAudioContext);
  if (!AC) return null;
  ctx = new AC();
  return ctx;
}

// Called on a tap / click / key press: this is what makes sound allowed.
// Phones only count the END of a touch (touchend / click) as permission, and
// iPhones also want a silent sound played inside that gesture. Resolves true
// once the audio is running (or if there is no audio to prepare).
export function prepareChime() {
  try {
    const c = getContext();
    if (!c) return Promise.resolve(true);
    if (c.state === "running") return Promise.resolve(true);
    const p = c.state === "suspended" || c.state === "interrupted" ? c.resume() : Promise.resolve();
    try {
      const src = c.createBufferSource();
      src.buffer = c.createBuffer(1, 1, 22050);
      src.connect(c.destination);
      src.start(0);
    } catch {
      /* silent warm-up is optional */
    }
    return Promise.resolve(p).then(() => c.state === "running").catch(() => false);
  } catch {
    return Promise.resolve(true);
  }
}

// Loudness: every note goes through a limiter, so overlapping notes can be loud without distorting. (varsitor-loud2)
let bus = null;
function outBus(c) {
  try {
    if (bus && bus.ctx === c) return bus.node;
    // Louder (2026-10-21): boosted before the limiter, so it plays as loud as the speakers allow without crackling.
    const boost = c.createGain();
    boost.gain.value = 3;
    const comp = c.createDynamicsCompressor();
    comp.threshold.value = -6;
    comp.knee.value = 2;
    comp.ratio.value = 20;
    comp.attack.value = 0.002;
    comp.release.value = 0.12;
    boost.connect(comp);
    comp.connect(c.destination);
    bus = { ctx: c, node: boost };
    return boost;
  } catch {
    return c.destination;
  }
}

// One soft bell-like note.
function note(c, freq, start, length, peak) {
  const osc = c.createOscillator();
  const gain = c.createGain();
  osc.type = "triangle";
  osc.frequency.setValueAtTime(freq, start);
  gain.gain.setValueAtTime(0.0001, start);
  gain.gain.exponentialRampToValueAtTime(peak, start + 0.02);
  gain.gain.exponentialRampToValueAtTime(0.0001, start + length);
  osc.connect(gain);
  gain.connect(outBus(c));
  osc.start(start);
  osc.stop(start + length + 0.05);
}

// Ordinary messages: two rising notes, twice. Reminders (alarm): three notes, twice, so they stand out.
export function playChime({ alarm = false } = {}) {
  try {
    if (!chimeAllowedHere()) return false;
    const now = Date.now();
    if (now - lastAt < MIN_GAP_MS) return false;
    const c = getContext();
    if (!c) return false;
    if (c.state === "suspended" || c.state === "interrupted") c.resume().catch(() => {});
    if (c.state !== "running") return false; // the person has not touched the page yet
    lastAt = now;
    const t = c.currentTime + 0.02;
    if (alarm) {
      [0, 0.9].forEach((offset) => {
        note(c, 784, t + offset, 0.35, 0.9); // G5
        note(c, 988, t + offset + 0.2, 0.35, 0.9); // B5
        note(c, 1319, t + offset + 0.4, 0.6, 0.9); // E6
      });
    } else {
      [0, 0.7].forEach((offset) => {
        note(c, 880, t + offset, 0.3, 0.9); // A5
        note(c, 1175, t + offset + 0.17, 0.5, 0.9); // D6
      });
    }
    return true;
  } catch {
    return false;
  }
}
