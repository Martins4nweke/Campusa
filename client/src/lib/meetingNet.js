// Meetings v2 stage C (2026-11-15): automatic low-data switching from measured loss and delay.
// The meeting room measures each person's connection every 5 seconds and lowers how much data their voice uses when the
// connection is weak, in steps: normal (24 kbps) -> low (12 kbps) -> extra-low (8 kbps). It goes back up one step at a
// time once the connection has been good for about 30 seconds (longer if it keeps going up and down). The rate is
// changed in place, so there is no gap in the sound. The person's own Low-data button sets the lowest it may go back up
// to ("floor"). Kept free of React so the rules can be tested on their own.

export const LEVEL_NAMES = ["normal", "low", "extra-low"];
// Sound fix (16 Nov 2026, from the field test with a call SA-Nigeria): voices squeezed to 8-12 kbps sounded rough and
// noisy, so the steps are now 32 / 24 / 16 kbps for speech, never lower (music 48 / 32 / 24).
export const RATES = { speech: [32000, 24000, 16000], music: [48000, 32000, 24000] };
export const SAMPLE_MS = 5000;

// Only sound that is really lost counts. Short delay spikes (1-6 s stalls on mobile networks) do not: lowering the data
// does not help a stall, it only made the voice worse for a minute afterwards (field test, 16 Nov). LiveKit's own score
// is not used either.
const BAD_LOSS = 8; // % of sound packets lost on the way TO this person (what they actually hear)
const VERY_BAD_LOSS = 20;
// Sound lost on the way UP to the meeting server is mostly repaired there (each packet carries a spare copy of the one
// before): in both field tests up to 36% (once 66%) was lost going up while the listener lost 0%. Only loss that heavy
// counts, since below it the spare copies still get the voice through.
const BAD_SEND_LOSS = 40;
const VERY_BAD_SEND_LOSS = 60;
const GOOD_LOSS = 3;
const BAD_TO_DROP = 3; // bad readings in a row (15 s) to step down
const VERY_BAD_TO_DROP = 2; // very bad readings in a row (10 s) to step down
const DOWN_GAP_MS = 15000; // at least 15 s between two steps down (a step up that was too early is undone at once)
const UP_GAP_MS = 20000; // at least 20 s after any change before a step up
const GOOD_TO_RISE = 6; // good readings in a row (30 s) to step up
const MAX_GOOD_TO_RISE = 24; // after going up and straight back down, wait longer (up to 2 minutes)
const BOUNCE_MS = 60000;

export function newNetState(floor = 0) {
  return { level: floor, floor, bad: 0, good: 0, lastChange: 0, lastUp: 0, lastDown: 0, needGood: GOOD_TO_RISE };
}

// One reading: { lossPct (heard), sendLossPct (going up) } (rttMs and quality are accepted but not used).
export function grade({ lossPct = null, sendLossPct = null } = {}) {
  const loss = Number.isFinite(lossPct) ? lossPct : 0;
  const up = Number.isFinite(sendLossPct) ? sendLossPct : 0;
  if (loss >= VERY_BAD_LOSS || up >= VERY_BAD_SEND_LOSS) return "very-bad";
  if (loss >= BAD_LOSS || up >= BAD_SEND_LOSS) return "bad";
  if (loss < GOOD_LOSS && up < BAD_SEND_LOSS / 2) return "good";
  return "fair";
}

// Applies one reading to the state. Returns { state, changed, from, to, why }.
export function step(state, reading, now = Date.now()) {
  const s = { ...state };
  const g = grade(reading);
  const from = s.level;
  let why = "";
  if (g === "bad" || g === "very-bad") {
    s.bad += 1;
    s.veryBad = g === "very-bad" ? (s.veryBad || 0) + 1 : 0;
    s.good = 0;
  } else {
    s.veryBad = 0;
    s.bad = 0;
    s.good = g === "good" ? s.good + 1 : 0;
  }
  const canDown = s.level < LEVEL_NAMES.length - 1 && now - (s.lastDown || 0) >= DOWN_GAP_MS;
  if (canDown && (s.bad >= BAD_TO_DROP || s.veryBad >= VERY_BAD_TO_DROP)) {
    // Went up and had to come straight back down: be slower to go up next time.
    s.needGood = s.lastUp && now - s.lastUp < BOUNCE_MS ? Math.min(s.needGood * 2, MAX_GOOD_TO_RISE) : s.needGood;
    s.level += 1;
    s.lastChange = now;
    s.lastDown = now;
    s.bad = 0;
    s.veryBad = 0;
    why = g;
  } else if (s.level > s.floor && s.good >= s.needGood && now - s.lastChange >= UP_GAP_MS) {
    s.level -= 1;
    s.lastChange = now;
    s.lastUp = now;
    s.good = 0;
    why = "recovered";
  }
  if (s.lastUp && now - s.lastUp > 5 * BOUNCE_MS) s.needGood = GOOD_TO_RISE; // calm for 5 minutes: back to normal pace
  return { state: s, changed: s.level !== from, from, to: s.level, why };
}

// The person pressed the Low-data button: on keeps at least "low"; off goes straight back to normal.
export function setFloor(state, floor, now = Date.now()) {
  return { ...state, floor, level: floor ? Math.max(state.level, floor) : 0, bad: 0, good: 0, lastChange: now };
}

// ---------- measuring ----------
// Packets lost since the last reading, as a percentage (null when too few packets to tell).
export function lossSince(prev, nowCounts) {
  const got = (nowCounts.got || 0) - (prev?.got || 0);
  const lost = (nowCounts.lost || 0) - (prev?.lost || 0);
  if (got < 0 || lost < 0 || got + lost < 20) return null;
  return Math.round((100 * lost) / (got + lost));
}

// How this device is connected, from a WebRTC stats report: direct (UDP / TCP) or through a relay (TURN), and over
// what. "relay/tls" is the one that works on networks that only allow web traffic (port 443).
export function routeOf(report) {
  if (!report || typeof report.forEach !== "function") return null;
  const byId = new Map();
  report.forEach((r) => byId.set(r.id, r));
  let pair = null;
  report.forEach((r) => {
    if (r.type === "transport" && r.selectedCandidatePairId) pair = byId.get(r.selectedCandidatePairId) || pair;
  });
  if (!pair) {
    report.forEach((r) => {
      if (r.type === "candidate-pair" && (r.selected || (r.nominated && r.state === "succeeded"))) pair = pair || r;
    });
  }
  if (!pair) return null;
  const local = byId.get(pair.localCandidateId) || {};
  const type = local.candidateType || "";
  const proto = local.protocol || "";
  const route = type === "relay" ? `relay/${local.relayProtocol || proto || "?"}` : `${type === "host" ? "direct" : type === "srflx" || type === "prflx" ? "direct" : type || "?"}/${proto || "?"}`;
  return { route, rttMs: Number.isFinite(pair.currentRoundTripTime) ? Math.round(pair.currentRoundTripTime * 1000) : null };
}

export function describeRoute(route) {
  if (!route) return "";
  if (route.startsWith("relay/tls")) return "relayed over the web port (TLS 443)";
  if (route.startsWith("relay/tcp")) return "relayed over TCP";
  if (route.startsWith("relay/")) return "relayed (UDP)";
  if (route.endsWith("/tcp")) return "direct (TCP)";
  if (route.endsWith("/udp")) return "direct (UDP)";
  return route;
}

// A connection that is up but carries nothing (2026-11-17): over the last windowMs the local quality was never better
// than "poor", "lost" came at least once, and quality has been watched for at least windowMs. log: [[time, quality]]
// in time order ("excellent" | "good" | "poor" | "lost" | "unknown"); current: the quality now.
export function connectionStuck(log, now, current, windowMs = 30000) {
  if (!log.length || now - log[0][0] < windowMs) return false;
  const inWindow = log.filter(([at]) => now - at < windowMs).map(([, q]) => q);
  let before = null;
  for (const [at, q] of log) if (now - at >= windowMs) before = q; // what it was as the window began
  const states = [...inWindow, ...(before ? [before] : []), ...(current ? [current] : [])];
  return states.length > 0 && states.every((q) => q === "poor" || q === "lost") && states.includes("lost");
}
