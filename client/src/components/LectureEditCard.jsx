import { useState } from "react";
import { staffApi } from "../lib/staffApi.js";

const local = (iso) => {
  if (!iso) return "";
  const d = new Date(iso);
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
};

// A lecture that has not started yet can be changed: title, week and date/time.
export default function LectureEditCard({ lecture, onSaved }) {
  const [open, setOpen] = useState(false);
  const [f, setF] = useState({ title: lecture.title, week: lecture.week_number || "", when: local(lecture.scheduled_at) });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function save() {
    setBusy(true); setErr("");
    try {
      const body = { title: f.title, weekNumber: f.week ? Number(f.week) : null, scheduledAt: f.when ? new Date(f.when).toISOString() : null };
      const { lecture: u } = await staffApi.updateLecture(lecture.id, body);
      onSaved?.(u);
      setOpen(false);
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  if (!open) return <button className="btn tiny" style={{ marginTop: 12 }} onClick={() => setOpen(true)}>Edit lecture details</button>;
  return (
    <div className="card new-exam-form" style={{ marginTop: 12, padding: 14 }}>
      <label className="mini-label">Title<input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></label>
      <label className="mini-label">Week<input type="number" min="1" value={f.week} onChange={(e) => setF({ ...f, week: e.target.value })} /></label>
      <label className="mini-label">Date and time<input type="datetime-local" value={f.when} onChange={(e) => setF({ ...f, when: e.target.value })} /></label>
      <div className="row" style={{ gap: 8 }}>
        <button className="btn primary" disabled={busy || !f.title.trim()} onClick={save}>Save</button>
        <button className="btn" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <p className="error-box">{err}</p>}
    </div>
  );
}