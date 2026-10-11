// Exam session access tokens (2026-10-11).
//
// An exam session used to be identified by its ID alone. Now, when a student
// joins (or starts from the portal / admission portal), the server hands the
// browser a secret token for THAT session and every later exam call
// (heartbeat, answers, proctor events, submit, the live-view socket) must carry
// it in the "X-Session-Token" header. A leaked or guessed session ID is then not
// enough to act as that student.
//
//  - Only a one-way hash of each token is stored (table exam_session_tokens).
//  - Joining again (new browser, restarted phone) issues one more token; the
//    newest 5 stay valid, so a second device never knocks the first one out.
//  - Sessions that have no token yet (created before this change) keep working
//    exactly as before until the student next joins - nothing in progress breaks.
//
// SESSION_TOKEN_MODE (environment variable on Render):
//   enforce (default)  refuse calls without a valid token
//   log                let every call through, but log the ones that would be refused
//   off                switch the whole check off
import crypto from "crypto";
import { pool } from "../db/pool.js";

const MAX_TOKENS_PER_SESSION = 5;
const CACHE_MS = 10_000;
export const SESSION_TOKEN_HEADER = "x-session-token";
export const SESSION_TOKEN_MESSAGE =
  "This exam session needs you to sign in again on this device. Open the exam link (or the student portal) and enter your details to continue - your answers are safe.";

const mode = () => {
  const m = String(process.env.SESSION_TOKEN_MODE || "enforce").trim().toLowerCase();
  return m === "log" || m === "off" ? m : "enforce";
};

const hashToken = (raw) => crypto.createHash("sha256").update(String(raw)).digest("hex");

let ready = null;
export function ensureSessionTokenSchema() {
  if (!ready) {
    ready = (async () => {
      await pool.query(`CREATE TABLE IF NOT EXISTS exam_session_tokens (
        id          BIGSERIAL PRIMARY KEY,
        session_id  UUID NOT NULL REFERENCES exam_sessions(id) ON DELETE CASCADE,
        token_hash  TEXT NOT NULL,
        created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
      )`);
      await pool.query("ALTER TABLE exam_session_tokens ADD COLUMN IF NOT EXISTS device_id TEXT");
      await pool.query("CREATE INDEX IF NOT EXISTS idx_exam_session_tokens_session ON exam_session_tokens(session_id)");
    })().catch((e) => { ready = null; throw e; });
  }
  return ready;
}

const cache = new Map(); // sessionId -> { hashes: string[], until }

async function loadHashes(sessionId) {
  await ensureSessionTokenSchema();
  const r = await pool.query("SELECT token_hash FROM exam_session_tokens WHERE session_id = $1", [sessionId]);
  const hashes = r.rows.map((x) => x.token_hash);
  cache.set(sessionId, { hashes, until: Date.now() + CACHE_MS });
  return hashes;
}

async function hashesFor(sessionId, { fresh = false } = {}) {
  const c = cache.get(sessionId);
  if (!fresh && c && c.until > Date.now()) return c.hashes;
  return loadHashes(sessionId);
}

// Called when a student joins / starts. Returns the secret token for the browser.
export async function issueSessionToken(sessionId, deviceId = null) {
  await ensureSessionTokenSchema();
  const raw = crypto.randomBytes(24).toString("hex");
  await pool.query("INSERT INTO exam_session_tokens (session_id, token_hash, device_id) VALUES ($1, $2, $3)", [sessionId, hashToken(raw), cleanDeviceId(deviceId)]);
  await pool.query(
    `DELETE FROM exam_session_tokens WHERE session_id = $1
       AND id NOT IN (SELECT id FROM exam_session_tokens WHERE session_id = $1 ORDER BY id DESC LIMIT $2)`,
    [sessionId, MAX_TOKENS_PER_SESSION]
  );
  cache.delete(sessionId);
  return raw;
}

// ---- One live device per exam (2026-10-11) ----------------------------------
// While a session is in progress and its device has sent a heartbeat in the last
// LIVE_SECONDS seconds, a join from a DIFFERENT device is refused. Each browser has
// a random device id (client lib/sessionToken.js) that is stored beside the tokens it
// was given, so the same browser refreshing, reopening the tab or rejoining is never
// refused. When the first device goes quiet for LIVE_SECONDS (crash, closed laptop)
// or the session is ended (submitted by the student or by staff), a new device can join.
// Sessions whose tokens carry no device id yet (created before this change, or by an
// older cached page) are not blocked. Fails open on any internal error.
//
// SECOND_DEVICE_MODE (environment variable on Render): enforce (default) | log | off
const LIVE_SECONDS = 60;
export const SECOND_DEVICE_MESSAGE =
  "This exam is already open on another device. Close it there (or wait about a minute after it goes quiet), then try again here. If you have lost that device, ask your invigilator to end that session.";

const deviceMode = () => {
  const m = String(process.env.SECOND_DEVICE_MODE || "enforce").trim().toLowerCase();
  return m === "log" || m === "off" ? m : "enforce";
};
function cleanDeviceId(v) {
  const t = typeof v === "string" ? v.trim() : "";
  return /^[A-Za-z0-9_-]{8,80}$/.test(t) ? t : null;
}

// Returns { message, code } when this join must be refused, otherwise null.
export async function secondDeviceBlock(session, deviceId) {
  try {
    const m = deviceMode();
    if (m === "off" || !session || session.status !== "in_progress" || !session.last_heartbeat_at) return null;
    const ageSec = (Date.now() - new Date(session.last_heartbeat_at).getTime()) / 1000;
    if (!(ageSec < LIVE_SECONDS)) return null;
    await ensureSessionTokenSchema();
    const r = await pool.query("SELECT DISTINCT device_id FROM exam_session_tokens WHERE session_id = $1 AND device_id IS NOT NULL", [session.id]);
    const known = r.rows.map((x) => x.device_id);
    if (known.length === 0) return null; // nothing to compare with (legacy)
    const mine = cleanDeviceId(deviceId);
    if (mine && known.includes(mine)) return null; // the same browser coming back
    // Leave a note for staff (at most one per 5 minutes per session; 'info' never counts toward integrity).
    try {
      await pool.query(
        `INSERT INTO proctor_events (session_id, event_type, severity, detail)
         SELECT $1, 'second_device_blocked', 'info', 'Another device tried to join this live exam and was refused.'
         WHERE NOT EXISTS (SELECT 1 FROM proctor_events WHERE session_id = $1 AND event_type = 'second_device_blocked' AND occurred_at > now() - interval '5 minutes')`,
        [session.id]
      );
    } catch { /* the note is a courtesy */ }
    if (m === "log") {
      console.warn(`[second-device] would refuse a join for session ${session.id}`);
      return null;
    }
    return { message: SECOND_DEVICE_MESSAGE, code: "session_in_use" };
  } catch (err) {
    console.error("[second-device] check skipped:", err.message);
    return null;
  }
}

// { ok, legacy }: ok = the call may go ahead.
export async function checkSessionToken(sessionId, given) {
  const hashes = await hashesFor(sessionId);
  if (hashes.length === 0) return { ok: true, legacy: true };
  const h = given ? hashToken(given) : null;
  if (h && hashes.includes(h)) return { ok: true, legacy: false };
  // The list may have just changed (another device joined): look once more at the database.
  const again = await hashesFor(sessionId, { fresh: true });
  if (again.length === 0) return { ok: true, legacy: true };
  return { ok: !!h && again.includes(h), legacy: false };
}

const SESSION_PATH = /^\/(?:session|answer|proctor)\/([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})(?:\/|$)/i;

// Mounted once in index.js as app.use("/api", sessionAccessGuard), above the exam routers.
export async function sessionAccessGuard(req, res, next) {
  try {
    const m = mode();
    if (m === "off") return next();
    const hit = SESSION_PATH.exec(req.path);
    if (!hit) return next();
    const sessionId = hit[1].toLowerCase();
    const verdict = await checkSessionToken(sessionId, req.get(SESSION_TOKEN_HEADER));
    if (verdict.ok) return next();
    if (m === "log") {
      console.warn(`[session-token] would refuse ${req.method} ${req.path} (no valid token)`);
      return next();
    }
    return res.status(403).json({ error: SESSION_TOKEN_MESSAGE, code: "session_token_required" });
  } catch (err) {
    // Never let a hiccup in this check stop a student mid-exam.
    console.error("[session-token] check skipped:", err.message);
    return next();
  }
}

// For the live-view WebSocket ("register-student"): true when the socket may register.
export async function socketMayRegister(sessionId, given) {
  try {
    const m = mode();
    if (m === "off") return true;
    const verdict = await checkSessionToken(String(sessionId || "").toLowerCase(), given);
    if (verdict.ok) return true;
    if (m === "log") {
      console.warn(`[session-token] would refuse live-view registration for ${sessionId}`);
      return true;
    }
    return false;
  } catch (err) {
    console.error("[session-token] socket check skipped:", err.message);
    return true;
  }
}
