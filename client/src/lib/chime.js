// A short, clearly audible alert (bell-like tones) for the notification bell and for chat messages that arrive
// while a lecturer or invigilator is watching an exam. Browsers only allow sound after the person has clicked
// something on the page, which is always true by the time they are using a dashboard.
//
// Loud (2026-10-21): each note is a bright triangle tone plus a softer overtone an octave up, boosted and then
// passed through a limiter, so it is as loud as the speakers allow without crackling. The three-note pattern
// plays twice.
let ctx = null;
let bus = null;

const BOOST = 3; // volume boost before the limiter (1 = the old level)

function outBus(c) {
  if (bus && bus.ctx === c) return bus.input;
  try {
    const boost = c.createGain();
    boost.gain.value = BOOST;
    const limiter = c.createDynamicsCompressor();
    limiter.threshold.value = -6;
    limiter.knee.value = 2;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.002;
    limiter.release.value = 0.12;
    boost.connect(limiter);
    limiter.connect(c.destination);
    bus = { ctx: c, input: boost };
    return boost;
  } catch {
    return c.destination;
  }
}

function bell(c, freq, t, length) {
  for (const [mult, type, peak] of [[1, "triangle", 0.9], [2, "sine", 0.35]]) {
    const osc = c.createOscillator();
    const gain = c.createGain();
    osc.type = type;
    osc.frequency.value = freq * mult;
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(peak, t + 0.015);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + length);
    osc.connect(gain);
    gain.connect(outBus(c));
    osc.start(t);
    osc.stop(t + length + 0.05);
  }
}

export function playChime() {
  try {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    if (!ctx) ctx = new AC();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const start = ctx.currentTime + 0.02;
    [0, 0.85].forEach((offset) => {
      [880, 1175, 880].forEach((freq, i) => bell(ctx, freq, start + offset + i * 0.2, 0.45));
    });
  } catch {
    // Sound is a convenience; never let it break the page.
  }
}
