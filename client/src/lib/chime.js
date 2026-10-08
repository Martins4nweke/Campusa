// A short bell sound for reminders while Varsitor is open. Browsers only allow
// sound after the person has clicked or tapped somewhere on the page; if not,
// this quietly does nothing (the on-screen alert and push notification still show).
export function playChime() {
  try {
    const Ctx = window.AudioContext || window.webkitAudioContext;
    if (!Ctx) return;
    const ctx = new Ctx();
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const now = ctx.currentTime;
    [[880, 0], [1320, 0.28], [880, 0.56]].forEach(([freq, at]) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      gain.gain.setValueAtTime(0.0001, now + at);
      gain.gain.exponentialRampToValueAtTime(0.35, now + at + 0.02);
      gain.gain.exponentialRampToValueAtTime(0.0001, now + at + 0.9);
      osc.connect(gain).connect(ctx.destination);
      osc.start(now + at);
      osc.stop(now + at + 1);
    });
    setTimeout(() => ctx.close().catch(() => {}), 2000);
  } catch {
    /* sound is a bonus, never an error */
  }
}
