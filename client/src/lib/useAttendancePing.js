import { useEffect } from "react";
import { lectureApi } from "./lectureApi.js";

// While `active`, tells the server every 30s that this student is still in
// the lecture, so attendance reflects time actually spent (see
// server/src/lib/attendance.js). Stops when the tab closes or `active` goes false.
export function useAttendancePing(attendanceId, active) {
  useEffect(() => {
    if (!attendanceId || !active) return;
    lectureApi.ping(attendanceId);
    const id = setInterval(() => {
      lectureApi.ping(attendanceId); // background tabs still count: the student is still in the lecture
    }, 30000);
    return () => clearInterval(id);
  }, [attendanceId, active]);
}
