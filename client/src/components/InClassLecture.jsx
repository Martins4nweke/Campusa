import { useCallback, useEffect, useRef, useState } from "react";
import { inclassApi, CLASS_TYPES } from "../lib/inclassApi.js";
import "./InClass.css";
import { staffApi } from "../lib/staffApi.js";
import LectureNotes from "./LectureNotes.jsx"; // notes for in-class lectures (2026-11-17)

// Lectures held in class (2026-11-16): the lecturer's panel for one in-class lecture.
// While it runs: the check-in code (changes every minute) with a QR code, how many have checked in, and End lecture.
// Afterwards: the summary, a tick list of the course's students, and the Excel template to download and upload.
const typeLabel = (k) => (CLASS_TYPES.find((t) => t[0] === k) || [k, "Lecture"])[1];
const when = (iso) => (iso ? new Date(iso).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }) : "");
const clock = (iso) => (iso ? new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "");
const mins = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${m} min`);

function useQr(text) {
  const [src, setSrc] = useState("");
  useEffect(() => {
    let dead = false;
    if (!text) return undefined;
    import("qrcode")
      .then((m) => (m.default || m).toDataURL(text, { margin: 1, width: 220 }))
      .then((u) => !dead && setSrc(u))
      .catch(() => setSrc(""));
    return () => {
      dead = true;
    };
  }, [text]);
  return src;
}

export default function InClassLecture({ lectureId, onChanged, onDeleted }) {
  const [ic, setIc] = useState(null);
  const [err, setErr] = useState("");
  const [big, setBig] = useState(false);
  const [left, setLeft] = useState(60);
  const [list, setList] = useState(null);
  const [ticked, setTicked] = useState(new Set());
  const [find, setFind] = useState("");
  const [note, setNote] = useState("");
  const [result, setResult] = useState(null);
  const [busy, setBusy] = useState(false);
  const fileRef = useRef(null);

  const load = useCallback(async () => {
    try {
      const r = await inclassApi.get(lectureId);
      setIc(r.inclass);
      if (r.inclass.secondsLeft) setLeft(r.inclass.secondsLeft);
      setErr("");
      return r.inclass;
    } catch (e) {
      setErr(e.message);
      return null;
    }
  }, [lectureId]);
  const loadList = useCallback(async () => {
    try {
      const r = await inclassApi.marks(lectureId);
      setList(r);
      setTicked(new Set(r.students.filter((s) => s.present).map((s) => s.matricNumber)));
    } catch (e) {
      setErr(e.message);
    }
  }, [lectureId]);

  useEffect(() => {
    setIc(null);
    setList(null);
    setResult(null);
    setNote("");
    load();
  }, [lectureId, load]);
  const live = ic?.status === "live";
  useEffect(() => {
    if (!ic) return;
    if (!live) loadList();
  }, [ic?.status]); // eslint-disable-line react-hooks/exhaustive-deps
  // While it runs: refresh the code and the count every 3 seconds, and count down to the next code.
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, 3000);
    const s = setInterval(() => setLeft((x) => (x <= 1 ? 60 : x - 1)), 1000);
    return () => {
      clearInterval(t);
      clearInterval(s);
    };
  }, [live, load]);

  const qr = useQr(live && ic?.code ? `${window.location.origin}/student/checkin?c=${ic.code}` : "");

  async function end() {
    if (!window.confirm("End this lecture? Students can no longer check in, and the time so far counts as delivered.")) return;
    setBusy(true);
    try {
      const r = await inclassApi.end(lectureId);
      setIc(r.inclass);
      setBig(false);
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function saveTicks() {
    setBusy(true);
    setNote("");
    try {
      const r = await inclassApi.setMarks(lectureId, [...ticked]);
      setNote(`Saved: ${r.present} present${r.added || r.removed ? ` (${r.added} added, ${r.removed} removed)` : ""}.`);
      await load();
      await loadList();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function uploadFile(file) {
    if (!file) return;
    setBusy(true);
    setNote("");
    setResult(null);
    try {
      const r = await inclassApi.upload(lectureId, file);
      setResult(r);
      await load();
      await loadList();
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
      if (fileRef.current) fileRef.current.value = "";
    }
  }
  async function remove() {
    if (!window.confirm("Delete this lecture and its attendance? This cannot be undone.")) return;
    try {
      await staffApi.deleteLecture(lectureId);
      onDeleted?.();
    } catch (e) {
      setErr(e.message);
    }
  }

  if (!ic) return <div className="card builder-card">{err ? <div className="error-box">{err}</div> : <p className="dash-sub">Loading...</p>}</div>;

  const head = (
    <div>
      <span className="eyebrow">Held in class · {typeLabel(ic.classType)}{ic.weekNumber ? ` · Week ${ic.weekNumber}` : ""}{ic.venue ? ` · ${ic.venue}` : ""}</span>
      <h1 style={{ margin: "4px 0" }}>{ic.title}</h1>
    </div>
  );

  if (live) {
    return (
      <div className="card builder-card ic-panel">
        {head}
        {err && <div className="error-box">{err}</div>}
        {ic.canManage ? (
          <div className={"ic-code-box" + (big ? " big" : "")}>
            <div className="dash-sub" style={{ margin: 0 }}>Students: portal, then <strong>Check in</strong>, and type</div>
            <div className="ic-code" aria-live="polite">{ic.code.slice(0, 3)} {ic.code.slice(3)}</div>
            {qr && <img className="ic-qr" src={qr} alt="QR code to check in" />}
            <div className="dash-sub" style={{ margin: 0 }}>New code in 0:{String(left).padStart(2, "0")} · started {clock(ic.startedAt)}{ic.locationCheck ? " · location check on" : ""}</div>
            <div className="ic-count"><strong>{ic.present}</strong> of {ic.students} checked in</div>
            <div className="ic-actions" style={{ justifyContent: "center" }}>
              <button className="btn" type="button" onClick={() => setBig((v) => !v)}>{big ? "Smaller" : "Show bigger"}</button>
              <button className="btn danger" type="button" disabled={busy} onClick={end}>End lecture</button>
            </div>
          </div>
        ) : (
          <p className="dash-sub">This lecture is running now. {ic.present} of {ic.students} students have checked in. Only the lecturer holding it, or the course coordinator, sees the code.</p>
        )}
        {!big && <LectureNotes lectureId={lectureId} canManage={ic.canManage} compact />}
      </div>
    );
  }

  const shown = (list?.students || []).filter((s) => !find || `${s.fullName} ${s.matricNumber}`.toLowerCase().includes(find.toLowerCase()));
  return (
    <div className="card builder-card ic-panel">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
        {head}
        {ic.canManage && <button className="btn tiny" type="button" onClick={remove}>Delete</button>}
      </div>
      {err && <div className="error-box">{err}</div>}
      <div className="ic-summary">
        <div><span className="dash-sub">When</span><strong>{when(ic.startedAt)} to {clock(ic.endedAt)}</strong></div>
        <div><span className="dash-sub">Counted</span><strong>{mins(ic.minutes)}</strong></div>
        <div><span className="dash-sub">Present</span><strong>{ic.present} of {ic.students}</strong></div>
      </div>
      {ic.approval === "pending" && <p className="ic-flag">Late entry: waiting for your HOD's approval. It counts, and attendance can be marked, once approved.</p>}
      {ic.approval === "rejected" && <p className="ic-flag">Your HOD did not approve this late entry, so it does not count. See the note under Lecture delivery.</p>}
      {ic.unlockedUntil && <p className="ic-flag ic-ok">Attendance open until {when(ic.unlockedUntil)}{ic.approval === "approved" ? " (late entry approved by your HOD)" : " (reopened by your HOD)"}.</p>}
      {(ic.recordedAfter || ic.autoEnded) && (
        <p className="ic-flag">{ic.recordedAfter ? "Recorded after the lecture (no check-in code)." : ""} {ic.autoEnded ? "Nobody pressed End, so it ended by itself after 4 hours and counts 2 hours." : ""}</p>
      )}

      {list && (
        <>
          <h3 style={{ margin: "14px 0 6px" }}>Who was there</h3>
          {!list.editable && <p className="dash-sub">{!ic.canManage ? "Only the lecturer who held it, or the course coordinator, can change this." : ic.approval === "pending" ? "Attendance opens once your HOD approves this late entry." : ic.approval === "rejected" ? "This late entry was not approved." : `This lecture ended more than ${ic.editDays} days ago, so its attendance is locked. Ask your HOD to reopen it.`}</p>}
          {list.editable && (
            <div className="ic-excel">
              <button className="btn" type="button" onClick={() => inclassApi.template(lectureId).catch((e) => setErr(e.message))}>Download Excel template</button>
              <button className="btn" type="button" disabled={busy} onClick={() => fileRef.current?.click()}>Upload filled template</button>
              <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" style={{ display: "none" }} onChange={(e) => uploadFile(e.target.files?.[0])} />
              <span className="dash-sub" style={{ margin: 0 }}>The template lists the course's students. Type Y for each one present, then upload it. Or tick names below.</span>
            </div>
          )}
          {result && (
            <div className="notice-box" role="status">
              Uploaded: {result.added} added, {result.removed} removed. {result.present} present now.
              {result.problemCount > 0 && (
                <>
                  <br />
                  <strong>{result.problemCount} row{result.problemCount === 1 ? "" : "s"} not used:</strong>{" "}
                  {result.problems.map((p) => `row ${p.row} (${p.matric}, ${p.why})`).join("; ")}
                </>
              )}
            </div>
          )}
          {note && <p className="dash-notice">{note}</p>}
          {list.students.length > 12 && <input className="ic-find" value={find} onChange={(e) => setFind(e.target.value)} placeholder="Find a student by name or matric number" aria-label="Find a student" />}
          <ul className="ic-ticks">
            {shown.map((s) => (
              <li key={s.matricNumber}>
                <label>
                  <input
                    type="checkbox"
                    disabled={!list.editable}
                    checked={ticked.has(s.matricNumber)}
                    onChange={(e) => {
                      const n = new Set(ticked);
                      if (e.target.checked) n.add(s.matricNumber);
                      else n.delete(s.matricNumber);
                      setTicked(n);
                    }}
                  />
                  <span className="ic-name">{s.fullName}</span>
                  <span className="mono dash-sub" style={{ margin: 0 }}>{s.matricNumber}</span>
                  {s.source === "code" && <span className="ic-src">checked in</span>}
                </label>
              </li>
            ))}
          </ul>
          {list.editable && (
            <div className="ic-actions">
              <button className="btn primary" type="button" disabled={busy} onClick={saveTicks}>Save who was there ({ticked.size})</button>
              <button className="btn" type="button" onClick={() => setTicked(new Set(list.students.map((s) => s.matricNumber)))}>Tick everyone</button>
              <button className="btn" type="button" onClick={() => setTicked(new Set())}>Clear</button>
            </div>
          )}
        </>
      )}
      <LectureNotes lectureId={lectureId} canManage={ic.canManage} />
    </div>
  );
}
