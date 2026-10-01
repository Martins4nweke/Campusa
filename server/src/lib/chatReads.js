// Chat unread indicators (see DECISIONS.md "Chat unread indicators") —
// cheap by design: a `chat_reads` row holds only a last-read timestamp
// per (reader, thread), never one row per message, and it's the same
// table for every chat type in the app (exam chat, per-session chat,
// and whatever department/institution channels come later) — callers
// just pick a thread_key namespace ("exam:<id>", "session:<id>", …).
//
// `reader` is always { kind: 'staff' | 'student', id }.

import { pool } from "../db/pool.js";

export function examChatThreadKey(examId) {
  return `exam:${examId}`;
}
export function courseChatThreadKey(courseId) {
  return `course:${courseId}`;
}
export function sessionChatThreadKey(sessionId) {
  return `session:${sessionId}`;
}
export function lectureChatThreadKey(lectureId) {
  return `lecture:${lectureId}`;
}
// Not a real chat thread — reused for the Official transcript request
// notification (see routes/officialTranscript.js) purely for its
// "has this staff member seen it yet" bookkeeping, same table, same
// mark-read-on-view convention as every thread key above.
export function officialTranscriptThreadKey(requestId) {
  return `official-transcript:${requestId}`;
}
// Same reuse, for the Verification of Academic Records notification
// (see routes/academicVerification.js).
export function academicVerificationThreadKey(requestId) {
  return `academic-verification:${requestId}`;
}

// Marks one thread read for one reader, right now. Call this from
// inside a chat's own GET route — fetching a thread's messages IS
// viewing it, so there's no separate "mark as read" round trip from the
// client, and no extra poll either.
export async function markThreadRead(reader, threadKey) {
  if (reader.kind === "staff") {
    await pool.query(
      `INSERT INTO chat_reads (reader_kind, staff_id, thread_key, last_read_at)
       VALUES ('staff', $1, $2, now())
       ON CONFLICT (staff_id, thread_key) WHERE staff_id IS NOT NULL
       DO UPDATE SET last_read_at = now()`,
      [reader.id, threadKey]
    );
  } else {
    await pool.query(
      `INSERT INTO chat_reads (reader_kind, student_id, thread_key, last_read_at)
       VALUES ('student', $1, $2, now())
       ON CONFLICT (student_id, thread_key) WHERE student_id IS NOT NULL
       DO UPDATE SET last_read_at = now()`,
      [reader.id, threadKey]
    );
  }
}

// Batch lookup — { threadKey -> last_read_at | null } for one reader
// across many threads in a single round trip, so a list view (an exams
// list, a roster) can compute every row's unread state without N+1
// queries. A thread_key absent from the result was simply never read.
export async function getLastReadMap(reader, threadKeys) {
  const keys = [...new Set((threadKeys || []).filter(Boolean))];
  if (!keys.length) return {};
  const col = reader.kind === "staff" ? "staff_id" : "student_id";
  const res = await pool.query(
    `SELECT thread_key, last_read_at FROM chat_reads WHERE ${col} = $1 AND thread_key = ANY($2)`,
    [reader.id, keys]
  );
  const map = {};
  for (const row of res.rows) map[row.thread_key] = row.last_read_at;
  return map;
}
