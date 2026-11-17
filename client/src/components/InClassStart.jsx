import { useEffect, useState } from "react";
import { inclassApi, CLASS_TYPES } from "../lib/inclassApi.js";
import { locate, locationHelp } from "../lib/deliveryApi.js";
import { staffApi } from "../lib/staffApi.js";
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
  const [needReason, setNeedReason] = useState(false); // older than 7 days: goes to the HOD (part 2)
  const [reason, setReason] = useState("");
  const [deptCheck, setDeptCheck] = useState(false); // the department checks students are in the room (on by default)
  const [checkLoc, setCheckLoc] = useState(true); // ... and this lecture uses it
  const [locating, setLocating] = useState(false);
  const [notesFile, setNotesFile] = useState(null); // optional notes, uploaded as the lecture is created (2026-11-17)
  useEffect(() => {
    if (mode !== "now" || !courseId) return;
    setCheckLoc(true);
    inclassApi.settings(courseId).then((r) => setDeptCheck(!!r.locationCheck)).catch(() => setDeptCheck(false));
  }, [mode, courseId]);
  const running = (lectures || []).find((l) => l.kind === "inclass" && l.status === "live");

  async function go(e) {
    e.preventDefault();
    setErr("");
    setBusy(true);
    try {
      const body = { title: title.trim(), classType, weekNumber: week || null, venue: venue.trim() || null };
      let r;
      if (mode === "now") {
        try {
          let pos = null;
          if (deptCheck && checkLoc) {
            setLocating(true);
            const got = await locate();
            setLocating(false);
            if (!got.pos) throw new Error(locationHelp(got.why, "lecturer"));
            pos = got.pos;
          }
          r = await inclassApi.start(courseId, { ...body, checkLocation: deptCheck ? checkLoc : undefined, ...(pos ? { lat: pos.lat, lng: pos.lng } : {}) });
        } catch (e1) {
          if (!e1.data?.needLocation) throw e1;
          // The department checks students are in the room: this phone's location marks where the class is.
          setLocating(true);
          const got = await locate();
          setLocating(false);
          if (!got.pos) throw new Error(locationHelp(got.why, "lecturer"));
          r = await inclassApi.start(courseId, { ...body, lat: got.pos.lat, lng: got.pos.lng });
        }
      } else {
        r = await inclassApi.past(courseId, { ...body, startAt: new Date(`${date}T${from}`).toISOString(), endAt: new Date(`${date}T${to}`).toISOString(), reason: needReason ? reason.trim() : undefined });
      }
      // Notes chosen on the form go up straight after the lecture is created; a problem here never undoes the lecture.
      let notesWarning = "";
      if (notesFile && r?.inclass?.id) {
        try {
          const n = await staffApi.saveLectureNotes(r.inclass.id, "", notesFile);
          if (n.warning) notesWarning = n.warning;
        } catch (e3) {
          notesWarning = `The notes didn't upload (${e3.message}). Add them on the lecture's page.`;
        }
      }
      if (notesWarning) window.alert(`The lecture is saved. About the notes: ${notesWarning}`);
      setNotesFile(null);
      setNeedReason(false);
      setReason("");
      setMode("");
      setTitle("");
      setWeek("");
      setVenue("");
      onCreated?.(r.inclass.id);
    } catch (e2) {
      if (e2.data?.needsHod) {
        setNeedReason(true);
        setErr("");
      } else setErr(e2.message);
      if (e2.data?.lectureId) onOpen?.(e2.data.lectureId);
    } finally {
      setLocating(false);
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
              <label>Date<input type="date" value={date} max={today()} onChange={(e) => { setDate(e.target.value); setNeedReason(false); }} required /></label>
              <label>From<input type="time" value={from} onChange={(e) => setFrom(e.target.value)} required /></label>
              <label>To<input type="time" value={to} onChange={(e) => setTo(e.target.value)} required /></label>
            </div>
          )}
          <div className="ic-when">
            <label>Week (optional)<input type="number" min="1" max="52" value={week} onChange={(e) => setWeek(e.target.value)} /></label>
            <label style={{ flex: 2 }}>Venue (optional)<input value={venue} onChange={(e) => setVenue(e.target.value)} maxLength={120} placeholder="Lecture hall 2" /></label>
          </div>
          <label className="ic-notes-pick">
            <span>Lecture notes (optional): Word, PDF or PowerPoint. Students get the file as it is. You can also add them later.</span>
            <input type="file" accept=".txt,.md,.pdf,.docx,.pptx" onChange={(e) => setNotesFile(e.target.files[0] || null)} />
          </label>
          {mode === "now" && deptCheck && (
            <label className="ic-check">
              <input type="checkbox" checked={checkLoc} onChange={(e) => setCheckLoc(e.target.checked)} />
              <span>
                Check students are in the room
                <span className="dash-sub" style={{ display: "block", margin: 0 }}>Your phone shares where the class is; students must be within about 200 m to check in. Untick for a room where phones get no location.</span>
              </span>
            </label>
          )}
          {mode === "past" && !needReason && <p className="dash-sub" style={{ margin: 0 }}>Up to 7 days back without approval. Next you tick who was there, or upload the Excel template.</p>}
          {mode === "past" && needReason && (
            <div className="ic-late">
              <strong>This lecture is more than 7 days ago, so your HOD must approve it.</strong>
              <span className="dash-sub" style={{ margin: 0 }}>Say why it is being recorded late. It counts, and you can mark attendance, once approved.</span>
              <textarea rows={3} value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Network was down all week; the paper attendance sheet is with me." aria-label="Why it is late" maxLength={1000} />
            </div>
          )}
          {err && <div className="error-box" role="alert">{err}</div>}
          <div className="ic-actions">
            <button className="btn primary" disabled={busy || !title.trim() || (needReason && reason.trim().length < 5)}>{locating ? "Finding your location..." : busy ? "Please wait..." : mode === "now" ? "Start and show the code" : needReason ? "Send to HOD for approval" : "Save the lecture"}</button>
            <button className="btn" type="button" onClick={() => { setMode(""); setErr(""); setNeedReason(false); }}>Cancel</button>
          </div>
        </form>
      )}
    </div>
  );
}
