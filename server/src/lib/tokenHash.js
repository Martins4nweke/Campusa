// Password-reset links (2026-10-11): the database keeps only a one-way hash of
// the secret in the emailed link, so a leaked database copy cannot be used to
// reset anyone's password.
//
//   storedResetToken(raw)   what to save in the reset_token column ("h1:" + sha256)
//   resetTokenLookup(raw)   the values to match against reset_token when someone
//                           opens a link: the hash, plus the raw value ONLY for
//                           links emailed before this change (they were saved
//                           as-is, are 48 hex characters and expire within 1 hour).
//                           A value starting with "h1:" is never matched as-is, so a
//                           stolen stored hash cannot be replayed as a link.
import crypto from "crypto";

const PREFIX = "h1:";

export function storedResetToken(raw) {
  return PREFIX + crypto.createHash("sha256").update(String(raw)).digest("hex");
}

export function resetTokenLookup(raw) {
  const s = String(raw ?? "");
  const out = [storedResetToken(s)];
  if (!s.startsWith(PREFIX)) out.push(s);
  return out;
}
