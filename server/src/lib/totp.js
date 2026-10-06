// Time-based one-time codes (RFC 6238) - the 6-digit codes that Google
// Authenticator, Microsoft Authenticator, Authy and similar apps show.
// Written with Node's built-in crypto, so no extra package is needed.
import crypto from "crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

export function base32Encode(buf) {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of buf) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += B32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(str) {
  const clean = String(str).toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch);
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

export function newSecret() {
  return base32Encode(crypto.randomBytes(20)); // 160 bits, 32 characters
}

function hotp(key, counter) {
  const msg = Buffer.alloc(8);
  msg.writeBigUInt64BE(BigInt(counter));
  const h = crypto.createHmac("sha1", key).update(msg).digest();
  const o = h[h.length - 1] & 0x0f;
  const n = ((h[o] & 0x7f) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 1_000_000).padStart(6, "0");
}

export const STEP_SECONDS = 30;

export function codeAt(secret, time = Date.now()) {
  return hotp(base32Decode(secret), Math.floor(time / 1000 / STEP_SECONDS));
}

function same(a, b) {
  const x = Buffer.from(a);
  const y = Buffer.from(b);
  return x.length === y.length && crypto.timingSafeEqual(x, y);
}

// Returns the time-step the code belongs to, or null when it is wrong.
// A code is accepted up to one step (30 s) early or late, to allow for
// slightly wrong phone clocks, and never twice: a step at or below
// `lastStep` (the last one already used) is refused.
export function verifyCode(secret, code, { time = Date.now(), lastStep = 0 } = {}) {
  const digits = String(code || "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(digits)) return null;
  const key = base32Decode(secret);
  const now = Math.floor(time / 1000 / STEP_SECONDS);
  let hit = null;
  for (let step = now - 1; step <= now + 1; step += 1) {
    if (same(hotp(key, step), digits) && step > lastStep) hit = step;
  }
  return hit;
}

export function otpauthUri({ secret, account, issuer = "Varsitor" }) {
  const label = encodeURIComponent(`${issuer}:${account}`);
  return `otpauth://totp/${label}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
}
