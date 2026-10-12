// Classroom, student side — same BASE/handle pattern as api.js, kept in
// its own file since a student's lecture "session" (a lecture_attendance
// row) is a completely separate ticket from an exam_sessions one, not
// something to interleave into api.js's exam-specific calls.
const BASE = import.meta.env.VITE_API_URL || "/api";

async function handle(res) {
  if (!res.ok) {
    let detail;
    try {
      detail = (await res.json()).error;
    } catch {
      detail = res.statusText;
    }
    throw new Error(detail || `Request failed (${res.status})`);
  }
  return res.json();
}

export const lectureApi = {
  // mode (optional): "in_room" when the student is sitting in the classroom, "online" otherwise.
  join: (code, matricNumber, mode) =>
    fetch(`${BASE}/lectures/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(mode ? { code, matricNumber, mode } : { code, matricNumber }),
    }).then(handle),

  listForCourse: (courseId, matricNumber) =>
    fetch(`${BASE}/courses/${courseId}/lectures/list`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ matricNumber }),
    }).then(handle),

  getContext: (attendanceId) => fetch(`${BASE}/lectures/attendance/${attendanceId}`).then(handle),

  getChat: (attendanceId) => fetch(`${BASE}/lectures/attendance/${attendanceId}/chat`).then(handle),

  // Heartbeat that lets the server measure how long the student stayed.
  ping: (attendanceId) =>
    fetch(`${BASE}/lectures/attendance/${attendanceId}/ping`, { method: "POST" }).catch(() => {}),

  leave: (attendanceId) =>
    fetch(`${BASE}/lectures/attendance/${attendanceId}/leave`, { method: "POST" }).then(handle),
};
