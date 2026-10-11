import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import { downloadReminderIcs, whenLabel } from "../lib/ics.js";
import ReminderPrefs from "./ReminderPrefs.jsx";

// Lecturer's reminders for one course. Two kinds:
//  * Linked: tied to a lecture, an exam/quiz or an assignment deadline, fires a set time before it starts,
//    and moves if that lecture or exam is rescheduled.
//  * Custom: free text at an exact date and time (up to 3 per course).
// Each is shown in the app, sent as a push notification to devices that allowed
// it, and emailed if "Email it" is ticked. A calendar file can be downloaded.
const LOCAL_TZ = (() => {
  try {
    const off = -new Date().getTimezoneOffset() / 60;
    return `${Intl.DateTimeFormat().resolvedOptions().timeZone} (UTC${off >= 0 ? "+" : ""}${off})`;
  } catch {
    return "your local time";
  }
})();

const OFFSET_LABEL = { 0: "At the start", 15: "15 minutes before", 60: "1 hour before", 180: "3 hours before", 1440: "1 day before", 2880: "2 days before" };

export default function CourseReminders({ courseId }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [kind, setKind] = useState("exam"); // 'exam' | 'lecture' | 'assignment' | 'custom'
  const [targetId, setTargetId] = useState("");
  const [offset, setOffset] = useState(1440);
  const [message, setMessage] = useState("");
  const [when, setWhen] = useState("");
  const [lectureStart, setLectureStart] = useState("");
  const [sendEmail, setSendEmail] = useState(false); // off by default: email costs sending volume
  const [busy, setBusy] = useState(false);

  function load() {
    staffApi.getReminders(courseId).then(setData).catch((e) => setError(e.message));
  }
  useEffect(() => {
    if (!courseId) return;
    setData(null);
    setError(null);
    setTargetId("");
    load();
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  const targets = kind === "exam" ? data?.targets?.exams || [] : kind === "lecture" ? data?.targets?.lectures || [] : kind === "assignment" ? data?.targets?.assignments || [] : [];
  const chosenLecture = kind === "lecture" ? targets.find((t) => t.id === targetId) : null;
  const needsLectureTime = !!chosenLecture && !chosenLecture.scheduled_at;
  const customUsed = data ? data.reminders.filter((r) => r.target_type === "custom").length : 0;
  const customFull = data && customUsed >= data.max;

  async function saveLectureStart() {
    setBusy(true);
    setError(null);
    try {
      const d = new Date(lectureStart);
      if (Number.isNaN(d.getTime())) throw new Error("Choose a date and time for the lecture.");
      await staffApi.updateLecture(targetId, { scheduledAt: d.toISOString() });
      setLectureStart("");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (kind === "custom") {
        const d = new Date(when);
        if (Number.isNaN(d.getTime())) throw new Error("Choose a date and time.");
        await staffApi.addReminder(courseId, { targetType: "custom", message, remindAt: d.toISOString(), sendEmail });
      } else {
        if (!targetId) throw new Error(kind === "exam" ? "Choose the exam or quiz." : kind === "assignment" ? "Choose the assignment." : "Choose the lecture.");
        await staffApi.addReminder(courseId, { targetType: kind, targetId, offsetMinutes: Number(offset), message, sendEmail });
      }
      setMessage("");
      setWhen("");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(id) {
    try {
      await staffApi.deleteReminder(courseId, id);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <>
    <div className="card builder-card">
      <span className="eyebrow">Reminders</span>
      <p className="dash-sub">
        Remind students registered on this course and the course lecturers about a lecture, an exam or quiz, an assignment deadline, or anything else.
        When one comes due it shows in the app with a bell, pops up as a notification on phones and laptops that allowed
        notifications, and is emailed only if you tick "Also email it". A calendar file can be added to Google, Outlook or Apple Calendar.
      </p>
      {error && <div className="error-box">{error}</div>}
      {!data && !error && <p className="dash-sub">Loading…</p>}
      {data && data.reminders.length === 0 && <p className="dash-sub">No reminders yet.</p>}
      {data && data.reminders.map((r) => (
        <div key={r.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "6px 0", borderTop: "1px solid var(--border)" }}>
          <span style={{ flex: 1, minWidth: 180 }}>
            <strong>{whenLabel(r.remind_at)}</strong> — {r.message}{" "}
            {r.target_type !== "custom" && <span className="chip-plain">{OFFSET_LABEL[r.offset_minutes] || ""} · linked to {r.target_type}</span>}{" "}
            {!r.send_email && <span className="chip-plain">no email</span>} {r.sent && <span className="chip-plain">sent</span>}
          </span>
          <button className="btn tiny" onClick={() => downloadReminderIcs({ id: r.id, courseCode: data.course.code, courseTitle: data.course.title, message: r.message, remindAt: r.remind_at })}>
            Add to calendar
          </button>
          {data.canEdit && <button className="btn tiny" onClick={() => remove(r.id)}>Delete</button>}
        </div>
      ))}
      {data?.canEdit && (
        <form onSubmit={add} style={{ display: "grid", gap: 8, marginTop: 10 }}>
          <label className="mini-label">
            Remind about
            <select value={kind} onChange={(e) => { setKind(e.target.value); setTargetId(""); }}>
              <option value="exam">An exam or quiz</option>
              <option value="assignment">An assignment (before its due date)</option>
              <option value="lecture">A lecture</option>
              <option value="custom">Something else (exact date and time)</option>
            </select>
          </label>

          {kind !== "custom" && (
            <>
              <label className="mini-label">
                {kind === "exam" ? "Exam or quiz" : kind === "assignment" ? "Assignment" : "Lecture"}
                <select value={targetId} onChange={(e) => setTargetId(e.target.value)}>
                  <option value="">{targets.length ? "Choose…" : kind === "exam" ? "No upcoming exams or quizzes on this course" : kind === "assignment" ? "No assignments with a due date — post one in Assignments above, with a due date" : "No scheduled live lectures — give a lecture a start time when you create it"}</option>
                  {targets.map((t) => (
                    <option key={t.id} value={t.id}>
                      {t.title} {t.starts_at ? `— ${whenLabel(t.starts_at)}` : t.due_at ? `— due ${whenLabel(t.due_at)}` : t.scheduled_at ? `— ${whenLabel(t.scheduled_at)}` : "— no start time yet"}
                    </option>
                  ))}
                </select>
              </label>
              {needsLectureTime && (
                <div style={{ display: "flex", gap: 8, alignItems: "end", flexWrap: "wrap" }}>
                  <label className="mini-label" style={{ flex: 1, minWidth: 200 }}>
                    This lecture has no start time yet — set one
                    <input type="datetime-local" value={lectureStart} onChange={(e) => setLectureStart(e.target.value)} />
                  </label>
                  <button type="button" className="btn" disabled={busy || !lectureStart} onClick={saveLectureStart}>Save start time</button>
                </div>
              )}
              <label className="mini-label">
                When
                <select value={offset} onChange={(e) => setOffset(e.target.value)}>
                  {(data?.offsets || [0, 15, 60, 180, 1440, 2880]).map((o) => (
                    <option key={o} value={o}>{o === 0 && kind === "assignment" ? "At the deadline" : OFFSET_LABEL[o]}</option>
                  ))}
                </select>
              </label>
              <input placeholder="Message (optional — filled in for you)" value={message} maxLength={300} onChange={(e) => setMessage(e.target.value)} />
            </>
          )}

          {kind === "custom" && (
            <>
              <input
                placeholder={customFull ? `You have used all ${data.max} custom reminders — delete one, or link to a lecture or exam` : "e.g. Assignment 1 is due, submit to your HOD"}
                value={message}
                maxLength={300}
                onChange={(e) => setMessage(e.target.value)}
                disabled={customFull || busy}
                required
              />
              <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} disabled={customFull || busy} required />
              <p className="dash-sub" style={{ margin: 0 }}>Up to {data?.max ?? 3} of these per course, each at a different date and time. Linked reminders don't count toward the limit.</p>
            </>
          )}

          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
            <input type="checkbox" checked={sendEmail} onChange={(e) => setSendEmail(e.target.checked)} />
            Also email it (off by default — the app alert and push notification are always sent)
          </label>
          <p className="dash-sub" style={{ margin: 0 }}>Times are in {LOCAL_TZ}; everyone sees their own local time.</p>
          <button className="btn primary" type="submit" disabled={busy || (kind === "custom" && customFull) || needsLectureTime}>Add reminder</button>
        </form>
      )}
    </div>
    <ReminderPrefs kind="staff" courseId={courseId} />
    </>
  );
}
