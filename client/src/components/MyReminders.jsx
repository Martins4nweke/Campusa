import { useEffect, useState } from "react";
import { studentApi } from "../lib/studentApi.js";
import { downloadReminderIcs, whenLabel } from "../lib/ics.js";

// Reminders the lecturer set for this course. Upcoming first; ones from the
// last week stay visible, greyed out.
export default function MyReminders({ courseId }) {
  const [data, setData] = useState(null);

  useEffect(() => {
    if (!courseId) return;
    setData(null);
    studentApi.getReminders(courseId).then(setData).catch(() => setData({ reminders: [], course: null }));
  }, [courseId]);

  if (!data || !data.course) return null;
  const now = Date.now();
  const shown = data.reminders.filter((r) => new Date(r.remind_at).getTime() > now - 7 * 86400000);
  if (shown.length === 0) return null;
  return (
    <div className="card builder-card">
      <span className="eyebrow">Reminders — {data.course.code}</span>
      {shown.map((r) => {
        const past = new Date(r.remind_at).getTime() <= now;
        return (
          <div key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 0", opacity: past ? 0.55 : 1 }}>
            <span style={{ flex: 1, minWidth: 180 }}>
              <strong>{whenLabel(r.remind_at)}</strong> — {r.message}
            </span>
            {!past && (
              <button className="btn tiny" onClick={() => downloadReminderIcs({ id: r.id, courseCode: data.course.code, courseTitle: data.course.title, message: r.message, remindAt: r.remind_at })}>
                Add to calendar
              </button>
            )}
          </div>
        );
      })}
    </div>
  );
}
