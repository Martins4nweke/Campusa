import { useState } from "react";
import { inclassApi, CLASS_TYPES } from "../lib/inclassApi.js";
import "./InClass.css";

// Lectures held in class (2026-11-16): the card on the lecturer's Classroom page to start one now (the check-in code
// appears) or record one already held (up to 7 days back). If one is running on this course, it says so instead.
const pad = (n) => String(n).padStart(2, "0");
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

export default function InClassStart({ courseId, canCreate, lectures, onOpen, onCreated }) {
  const [mode, setMode] = useState(""); // "" | "now" | "past"
  const [title, setTitle] = useState("");
  const [classType, setClassType] = useState("lecture");
  const [week, setWeek] = useState("");
  const [venue, setVenue] = useState("");
  const [date, setDate] = useState(today());
  const [from, setFrom] = useState("08:00");
  const [to, setTo] = useState("10:00");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const running = (lectures || []).find((l) => l.kind === "inclass" && l.status === "live");

  async function go(e) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const body = { title: title.trim(), classType, weekNumber: week || null, venue: venue.trim() || null };
      const r =
        mode === "now"
          ? await inclassApi.start(courseId, body)
          : await inclassApi.past(courseId, { ...body, startAt: new Date(`${date}T${from}`).toISOString(), endAt: new Date(`${date}T${to}`).toISOString() });
      setMode("");
      setTitle("");
      setWeek("");
      setVenue("");
      onCreated?.(r.inclass.id);
    } catch (e2) {
      setErr(e2.message);
      if (e2.data?.lectureId) onOpen?.(e2.data.lectureId);
    } finally {
      setBusy(false);
    }
  }

  if (running) {
    return (
      <div className="ic-card ic-live">
        <strong>In class now: {running.title}</strong>
        <span className="dash-sub" style={{ margin: 0 }}>{running.lecturer_name || ""}</span>
        <button className="btn primary" type="button" onClick={() => onOpen?.(running.id)}>Show the check-in code</button>
      </div>
    );
  }
  if (!canCreate) return null;
  return (
    <div className="ic-card">
      <span className="eyebrow">Held in class</span>
      {!mode && (
        <div className="ic-actions">
          <button className="btn primary" type="button" onClick={() => setMode("now")}>Start in-class lecture</button>
          <button className="ic-link" type="button" onClick={() => setMode("past")}>Record a lecture already held</button>
        </div>
      )}
      {mode && (
        <form onSubmit={go} className="ic-form">
          <strong style={{ fontSize: 14 }}>{mode === "now" ? "Start in-class lecture" : "Record a lecture already held"}</strong>
          <input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Topic, for example Gait analysis" maxLength={200} aria-label="Topic" required />
          <div className="ic-chips" role="group" aria-label="Type">
            {CLASS_TYPES.map(([k, label]) => (
              <button key={k} type="button" className={"ic-chip" + (classType === k ? " on" : "")} aria-pressed={classType === k} onClick={() => setClassType(k)}>{label}</button>
            ))}
          </div>
          {mode === "past" && (
            <div className="ic-when">
              <label>Date<input type="date" value={date} max={today()} onChange={(e) => setDate(e.target.value)} required /></label>
              <label>From<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
              <label>To<input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
            </div>
          )}
          <div className="ic-when">
            <label>Week (optional)<input type="number" min="1" max="52" value={week} onChange={(e) => setWeek(e.target.value)} /></label>
            <label style={{ flex: 2 }}>Venue (optional)<input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={120} placeholder="Lecture hall 2" /></label>
          </div>
          {mode === "past" && <p className="dash-sub" style={{ margin: 0 }}>Up to 7 days back. Next you tick who was there, or upload the Excel template.</p>}
          {err && <div className="error-box" role="alert">{err}</div>}
          <div className="ic-actions">
            <button className="btn primary" disabled={busy || !title.trim()}>{busy ? "Please wait..." : mode === "now" ? "Start and show the code" : "Save the lecture"}</button>
            <button className="btn" type="button" onClick={() => { setMode(""); setErr(""); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
