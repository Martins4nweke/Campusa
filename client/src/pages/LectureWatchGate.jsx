import { useEffect, useState } from "react";
import { Navigate, useParams } from "react-router-dom";
import LectureWatch from "./LectureWatch.jsx";
import { lectureApi } from "../lib/lectureApi.js";

// The student's "watch" link. While a live lecture is running it sends the
// student into the Meet-style room; for a recording, or a lecture that has
// ended, it shows the original watch page exactly as before. The original
// live watch room stays available at /lecture/:attendanceId/classic.
export default function LectureWatchGate() {
  const { attendanceId } = useParams();
  const [target, setTarget] = useState(null); // "meet" | "watch"

  useEffect(() => {
    let cancelled = false;
    lectureApi
      .getContext(attendanceId)
      .then(({ lecture }) => {
        if (cancelled) return;
        setTarget(lecture && lecture.kind === "live" && lecture.status === "live" ? "meet" : "watch");
      })
      .catch(() => {
        if (!cancelled) setTarget("watch");
      });
    return () => {
      cancelled = true;
    };
  }, [attendanceId]);

  if (target === null) return <div style={{ padding: 24 }}>Loading...</div>;
  if (target === "meet") return <Navigate to={`/lecture/${attendanceId}/meet`} replace />;
  return <LectureWatch />;
}