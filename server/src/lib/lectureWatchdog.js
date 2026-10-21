// Ends live lectures that were left running with no lecturer in them.
//
// A lecture stays "live" until the lecturer presses End. If they close the tab,
// lose power, or simply walk away, students stay connected and LiveKit keeps
// billing their minutes. When no staff member (lecturer or moderator) has been
// seen for AWAY_LIMIT_MIN minutes, the lecture is ended exactly like the End
// button does (status, chat cleared, room closed, quiz only if the lecturer chose
// one), but there is no recording because the recorder runs in the lecturer's
// browser.
//
// "Seen" (2026-10-21) is kept in the database, lectures.staff_seen_at, so it
// survives the server restarting or sleeping (Render's free plan sleeps after
// ~15 quiet minutes, which used to reset an in-memory countdown forever). It is
// refreshed by:
//   - the lecturer's live page, every minute (POST /staff/lectures/:id/heartbeat);
//   - this sweep, whenever LiveKit lists a staff member in the room.
// A room LiveKit no longer has (it deletes empty rooms) counts as "nobody here".
// The sweep runs every minute and once as soon as the server starts, so a
// lecture abandoned while the server slept is ended the moment it wakes.
//
// While the lecturer is away, students are told how long is left (data message
// on topic "away"). Everything is wrapped so a failure here can only mean
// "nothing happened this minute" - it can never stop the server or end a
// lecture whose lecturer is present.
import { RoomServiceClient, DataPacket_Kind } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { maybeLectureAutoGenerate } from "./lectureAutoGenerate.js";

export const AWAY_LIMIT_MIN = 15;
const CHECK_MS = 60_000;
let busy = false;

function client() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return new RoomServiceClient(url.replace(/^wss:/, "https:").replace(/^ws:/, "http:"), key, secret);
}

let schemaReady = null;
export function ensureWatchdogSchema() {
  if (!schemaReady) {
    schemaReady = pool.query("ALTER TABLE lectures ADD COLUMN IF NOT EXISTS staff_seen_at TIMESTAMPTZ").catch((err) => {
      schemaReady = null;
      throw err;
    });
  }
  return schemaReady;
}

/** The lecturer (or a moderator) is in the lecture right now. */
export async function markStaffSeen(lectureId) {
  await ensureWatchdogSchema();
  await pool.query("UPDATE lectures SET staff_seen_at = now() WHERE id = $1 AND status = 'live'", [lectureId]);
}

// LiveKit answers "not found" for a room it has already deleted (it removes empty rooms).
function roomGone(err) {
  const text = `${err?.code || ""} ${err?.status || ""} ${err?.message || ""}`.toLowerCase();
  return text.includes("not_found") || text.includes("not found") || text.includes("404") || text.includes("does not exist");
}

async function endAbandoned(svc, lecture) {
  const room = `lecture-${lecture.id}`;
  // Only if it is still live (the lecturer may have ended it in the meantime).
  const upd = await pool.query(
    `UPDATE lectures SET status = 'ended', ended_at = now() WHERE id = $1 AND status = 'live' RETURNING *`,
    [lecture.id]
  );
  if (!upd.rows[0]) return;
  if (svc) {
    try {
      await svc.sendData(room, new TextEncoder().encode(JSON.stringify({ ended: true })), DataPacket_Kind.RELIABLE, { topic: "away" });
    } catch {
      /* nobody to tell */
    }
    try {
      await svc.deleteRoom(room);
    } catch {
      /* already closed */
    }
  }
  try {
    // The original peer-to-peer classroom (no LiveKit): tell anyone still connected.
    const { endLectureRoom } = await import("../ws/signaling.js");
    endLectureRoom(lecture.id, "lecture-ended");
  } catch {
    /* not in use */
  }
  try {
    await pool.query("DELETE FROM lecture_chat_messages WHERE lecture_id = $1", [lecture.id]);
  } catch (err) {
    console.error("[watchdog] could not clear chat:", err.message);
  }
  try {
    await maybeLectureAutoGenerate(upd.rows[0]); // only if the lecturer chose an automatic quiz for this lecture
  } catch (err) {
    console.error("[watchdog] auto-generate failed:", err.message);
  }
  console.log(`[watchdog] ended abandoned lecture ${lecture.id}`);
}

export async function sweepAbandonedLectures() {
  if (busy) return;
  busy = true;
  try {
    await ensureWatchdogSchema();
    const svc = client();
    const live = await pool.query(
      `SELECT id, EXTRACT(EPOCH FROM (now() - COALESCE(staff_seen_at, started_at, created_at))) / 60 AS away_min
       FROM lectures WHERE kind = 'live' AND status = 'live'`
    );
    for (const lecture of live.rows) {
      let awayMin = Number(lecture.away_min) || 0;
      let participants = null;
      if (svc) {
        try {
          participants = await svc.listParticipants(`lecture-${lecture.id}`);
        } catch (err) {
          // A deleted room means nobody is in it. Any other error (LiveKit unreachable): rely on the
          // lecturer's own heartbeat alone.
          participants = roomGone(err) ? [] : null;
        }
        if (participants && participants.some((p) => String(p.identity).startsWith("staff-"))) {
          await markStaffSeen(lecture.id);
          continue;
        }
      }
      if (awayMin >= AWAY_LIMIT_MIN) {
        await endAbandoned(svc, lecture);
        continue;
      }
      // Lecturer missing for over a minute: tell the students how long is left.
      if (svc && participants && participants.length > 0 && awayMin >= 1) {
        const left = Math.max(1, Math.ceil(AWAY_LIMIT_MIN - awayMin));
        try {
          await svc.sendData(`lecture-${lecture.id}`, new TextEncoder().encode(JSON.stringify({ minutesLeft: left })), DataPacket_Kind.RELIABLE, { topic: "away" });
        } catch {
          /* ignore */
        }
      }
    }
  } catch (err) {
    console.error("[watchdog] sweep failed:", err.message);
  } finally {
    busy = false;
  }
}

export function startLectureWatchdog() {
  // Once right away (a lecture abandoned while the server slept ends as soon as it wakes), then every minute.
  setTimeout(() => sweepAbandonedLectures().catch(() => {}), 5000);
  setInterval(() => {
    sweepAbandonedLectures().catch(() => {});
  }, CHECK_MS);
}
