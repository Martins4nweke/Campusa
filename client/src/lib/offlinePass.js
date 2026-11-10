// Stage 84: the offline pass. Ossevia works without internet for 7 days after the last time this device was online and
// checked in (so the plan and the account's devices are tracked); after that the person is asked to connect.
// The pass belongs to this device (its own id), to one kind of sign-in (study, staff, student) and never outlives
// the plan. Nothing here can be copied to another device: it is a few numbers in this browser's own storage.
import { getDeviceId } from "./sessionToken.js";

const KEY = "ossevia_pass_v1";
export const PASS_DAYS = 7;
const DAY = 86_400_000;

function read() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || "{}") || {};
  } catch {
    return {};
  }
}
function write(all) {
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
  } catch {
    /* storage blocked: the pass then lasts only while this page stays open */
  }
}

// The server accepted this device just now: the 7 days start again. `planDays`: days left on the plan, when known.
export function markOnline(mode, planDays) {
  const all = read();
  const now = Date.now();
  all[mode] = {
    device: getDeviceId(),
    at: now,
    last: now,
    until: now + PASS_DAYS * DAY,
    ...(Number.isFinite(planDays) ? { planUntil: now + Math.max(0, planDays) * DAY } : {}),
  };
  write(all);
}

// A plan can be shorter than the 7 days: the pass stops with it.
export function limitToPlan(mode, planDays) {
  const all = read();
  const p = all[mode];
  if (!p || !Number.isFinite(planDays)) return;
  p.planUntil = Date.now() + Math.max(0, planDays) * DAY;
  write(all);
}

// -> { state: 'none' | 'ok' | 'expired', daysLeft, until }
export function passInfo(mode) {
  const all = read();
  const p = all[mode];
  const now = Date.now();
  if (!p || p.device !== getDeviceId() || !p.at) return { state: "none", daysLeft: 0, until: null };
  // the clock was put back to stretch the pass: it counts as ended until the device is online again
  if (now < (p.last || 0) - DAY) return { state: "expired", daysLeft: 0, until: new Date(p.until), reason: "clock" };
  if (now > (p.last || 0)) {
    p.last = now;
    write(all);
  }
  const end = Math.min(p.until, p.planUntil ?? Infinity);
  const left = end - now;
  if (left <= 0) return { state: "expired", daysLeft: 0, until: new Date(end), reason: p.planUntil !== undefined && p.planUntil <= p.until ? "plan" : "time" };
  return { state: "ok", daysLeft: Math.ceil(left / DAY), until: new Date(end) };
}

// Was this failure "no internet" (as opposed to the server answering with an error)?
export function isOfflineError(e) {
  return !!e && (e.offline === true || (e.name === "TypeError" && typeof navigator !== "undefined" && navigator.onLine === false));
}

// What the lab's gate answers when the plan check could not reach the server because there is no internet.
export function offlineGate(mode) {
  const p = passInfo(mode);
  if (p.state === "ok") return { allowed: true, offline: true, pass: p };
  return { allowed: false, reason: "connect_needed", offline: true, pass: p };
}
