import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import { studentApi } from "../lib/studentApi.js";

// Each person's own choice, per course, of how reminders reach them. The alert
// in the app, the bell and the reminders list always show every reminder.
export default function ReminderPrefs({ kind, courseId }) {
  const api = kind === "staff" ? staffApi : studentApi;
  const [prefs, setPrefs] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    if (!courseId) return;
    setPrefs(null);
    setError(null);
    api.getReminderPrefs(courseId).then(setPrefs).catch((e) => setError(e.message));
  }, [courseId, kind]); // eslint-disable-line react-hooks/exhaustive-deps

  async function change(patch) {
    const before = prefs;
    setPrefs({ ...prefs, ...patch });
    try {
      setPrefs(await api.setReminderPrefs(courseId, patch));
    } catch (e) {
      setPrefs(before);
      setError(e.message);
    }
  }

  if (!prefs && !error) return null;
  return (
    <div className="card builder-card">
      <span className="eyebrow">How reminders reach me — this course</span>
      {error && <div className="error-box">{error}</div>}
      {prefs && (
        <>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, marginTop: 6 }}>
            <input type="checkbox" checked={prefs.push} onChange={(e) => change({ push: e.target.checked })} />
            Pop-up notification on my phone or laptop
          </label>
          <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13.5, marginTop: 6 }}>
            <input type="checkbox" checked={prefs.email} onChange={(e) => change({ email: e.target.checked })} />
            Email, when the lecturer sends the reminder by email
          </label>
          <p className="dash-sub" style={{ margin: "8px 0 0" }}>
            Reminders always show in the app, in the bell and in the list on this page, whatever you choose here.
          </p>
        </>
      )}
    </div>
  );
}
