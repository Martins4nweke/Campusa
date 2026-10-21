// Ends live lectures that were left running with no lecturer in the room.
//
// A lecture stays "live" until the lecturer presses End. If they close the tab,
// lose power, or simply walk away, students stay connected and LiveKit keeps
// billing their minutes. Every minute this looks at each live lecture's video
// room. When no staff member (lecturer or moderator) has been in it for
// AWAY_LIMIT_MIN minutes in a row, the lecture is ended exactly like the End
// button does (status, chat cleared, room closed, quiz generated from the notes),
// but there is no recording because the recorder runs in the lecturer's browser.
//
// While the lecturer is away, students are told how long is left (data message
// on topic "away"). Everything is wrapped so a failure here can only mean
// "nothing happened this minute" - it can never stop the server or end a
// lecture that has its lecturer in it.
import { RoomServiceClient, DataPacket_Kind } from "livekit-server-sdk";
import { pool } from "../db/pool.js";
import { maybeLectureAutoGenerate } from "./lectureAutoGenerate.js";

export const AWAY_LIMIT_MIN = 15;
const CHECK_MS = 60_000;

const awaySince = new Map(); // lectureId -> ms when the room was first seen without staff
let busy = false;

function client() {
  const url = process.env.LIVEKIT_URL;
  const key = process.env.LIVEKIT_API_KEY;
  const secret = process.env.LIVEKIT_API_SECRET;
  if (!url || !key || !secret) return null;
  return new RoomServiceClient(url.replace(/^wss:/, "https:").replace(/^ws:/, "http:"), key, secret);
}

async function endAbandoned(svc, lecture) {
  const room = `lecture-${lecture.id}`;
  // Only if it is still live (the lecturer may have ended it in the meantime).
  const upd = await pool.query(
    `UPDATE lectures SET status = 'ended', ended_at = now() WHERE id = $1 AND status = 'live' RETURNING *`,
    [lecture.id]
  );
  if (!upd.rows[0]) return;
  try {
    await svc.sendData(
      room,
      new TextEncoder().encode(JSON.stringify({ ended: true })),
      DataPacket_Kind.RELIABLE,
      { topic: "away" }
    );
  } catch {
    /* nobody to tell */
  }
  try {
    await svc.deleteRoom(room);
  } catch {
    /* already closed */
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
  const svc = client();
  if (!svc) return;
  busy = true;
  try {
    const live = await pool.query(`SELECT id FROM lectures WHERE kind = 'live' AND status = 'live'`);
    const liveIds = new Set(live.rows.map((r) => String(r.id)));
    for (const id of [...awaySince.keys()]) if (!liveIds.has(id)) awaySince.delete(id);

    for (const lecture of live.rows) {
      const id = String(lecture.id);
      let participants;
      try {
        participants = await svc.listParticipants(`lecture-${lecture.id}`);
      } catch {
        continue; // video service unreachable or room not created yet: do not count it as absence
      }
      const staffHere = participants.some((p) => String(p.identity).startsWith("staff-"));
      if (staffHere) {
        awaySince.delete(id);
        continue;
      }
      if (!awaySince.has(id)) awaySince.set(id, Date.now());
      const awayMin = (Date.now() - awaySince.get(id)) / 60_000;
      if (awayMin >= AWAY_LIMIT_MIN) {
        awaySince.delete(id);
        await endAbandoned(svc, lecture);
        continue;
      }
      if (participants.length > 0) {
        const left = Math.max(1, Math.ceil(AWAY_LIMIT_MIN - awayMin));
        try {
          await svc.sendData(
            `lecture-${lecture.id}`,
            new TextEncoder().encode(JSON.stringify({ minutesLeft: left })),
            DataPacket_Kind.RELIABLE,
            { topic: "away" }
          );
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
  setInterval(() => {
    sweepAbandonedLectures().catch(() => {});
  }, CHECK_MS);
}
