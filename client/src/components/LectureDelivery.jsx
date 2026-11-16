import { useCallback, useEffect, useState } from "react";
import { deliveryApi, hrs, STATUS, shortDate } from "../lib/deliveryApi.js";
import SemesterDates from "./SemesterDates.jsx";
import "./InClass.css";
import "./Delivery.css";

// Lecture delivery (2026-11-16, part 2). The HOD / Dean page: every course of the department this semester with hours
// delivered (online and in class) against hours expected so far, green / amber / red, late entries to approve, and
// each course's lectures. CourseDeliveryBox: the same for one course, on the coordinator's Classroom page.
function Bar({ pct, status }) {
  return (
    <div className="dl-bar" aria-hidden="true">
      <div className={`dl-fill ${STATUS[status]?.cls || ""}`} style={{ width: `${Math.max(0, Math.min(100, pct ?? 0))}%` }} />
    </div>
  );
}
function Pill({ c }) {
  return <span className={`dl-pill ${STATUS[c.status].cls}`}>{c.percent === null ? "—" : `${c.percent}%`}</span>;
}

// One course's lectures (and, for the HOD, hours and reopening attendance).
function CourseLectures({ courseId, canManage, onChanged }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [hours, setHours] = useState("");
  const load = useCallback(() => deliveryApi.course(courseId).then((r) => { setD(r); setHours(r.course.hoursRaised ? String(r.course.hoursPerWeek) : ""); }).catch((e) => setErr(e.message)), [courseId]);
  useEffect(() => {
    load();
  }, [load]);
  if (err) return <div className="error-box">{err}</div>;
  if (!d) return <p className="dash-sub">Loading...</p>;
  const editDays = d.rules.editDays;
  async function saveHours() {
    try {
      await deliveryApi.setHours(courseId, hours === "" ? null : Number(hours));
      await load();
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    }
  }
  async function unlock(id) {
    try {
      await deliveryApi.unlock(id);
      window.alert(`Attendance for that lecture is open again for ${editDays} days. Tell the lecturer.`);
    } catch (e) {
      setErr(e.message);
    }
  }
  return (
    <div className="dl-detail">
      {canManage && (
        <div className="dl-hours">
          <span>Hours a week: <strong>{d.course.hoursPerWeek}</strong> {d.course.hoursRaised ? "(raised by HOD)" : `(from ${d.course.creditUnits ?? "?"} credit units, at least ${d.rules.minHours})`}</span>
          <input type="number" step="0.5" min={d.rules.minHours} max="30" value={hours} placeholder="Raise to..." aria-label="Hours a week" onChange={(e) => setHours(e.target.value)} />
          <button className="btn tiny" type="button" onClick={saveHours}>{hours === "" && d.course.hoursRaised ? "Back to credit units" : "Save"}</button>
        </div>
      )}
      {d.lectures.length === 0 && <p className="dash-sub">No lecture held in this semester yet.</p>}
      {d.lectures.length > 0 && (
        <table className="dl-table">
          <thead>
            <tr><th>Date</th><th>Lecture</th><th>Lecturer</th><th>How</th><th>Time</th><th>Present</th></tr>
          </thead>
          <tbody>
            {d.lectures.map((l) => {
              const old = l.held === "in class" && Date.now() - new Date(l.endedAt).getTime() > editDays * 86400000;
              return (
                <tr key={l.id}>
                  <td>{shortDate(l.startedAt)}</td>
                  <td>
                    {l.title}
                    {(l.recordedAfter || l.autoEnded) && <div className="dash-sub" style={{ margin: 0 }}>{[l.recordedAfter && "recorded after", l.autoEnded && "ended automatically"].filter(Boolean).join(" · ")}</div>}
                  </td>
                  <td>{l.lecturer || "—"}</td>
                  <td>{l.held === "in class" ? `in class${l.classType && l.classType !== "lecture" ? ` (${l.classType})` : ""}` : "online"}</td>
                  <td>{hrs(l.minutes)}</td>
                  <td>
                    {l.present}
                    {canManage && old && <button className="ic-link" type="button" onClick={() => unlock(l.id)}>reopen attendance</button>}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
      {d.notCounted.length > 0 && (
        <div className="dl-notcounted">
          <strong>Not counted</strong>
          {d.notCounted.map((n) => (
            <div key={n.id} className="dash-sub" style={{ margin: 0 }}>
              {shortDate(n.startedAt)} · {n.title} · {n.status === "pending" ? "late entry waiting for the HOD" : `not approved${n.note ? `: "${n.note}"` : ""}`}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function LateRequest({ q, onDone }) {
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  async function decide(decision) {
    let note = "";
    if (decision === "reject") {
      note = window.prompt("Why is it not approved? The lecturer will see this.") || "";
      if (!note.trim()) return;
    }
    setBusy(true);
    try {
      await deliveryApi.decide(q.id, decision, note);
      onDone();
    } catch (e) {
      setErr(e.message);
      setBusy(false);
    }
  }
  const days = Math.round((new Date(q.askedAt) - new Date(q.lecture.endedAt)) / 86400000);
  return (
    <div className="dl-request">
      <div><strong>{q.lecturer || "A lecturer"}</strong> · {q.course.code} · {q.lecture.title} ({q.lecture.classType})</div>
      <div className="dash-sub" style={{ margin: 0 }}>
        Held {shortDate(q.lecture.startedAt)}, {new Date(q.lecture.startedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}–{new Date(q.lecture.endedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}{q.lecture.venue ? `, ${q.lecture.venue}` : ""} · sent {days} day{days === 1 ? "" : "s"} later
      </div>
      <div className="dl-reason">"{q.reason}"</div>
      {err && <div className="error-box">{err}</div>}
      <div className="ic-actions">
        <button className="btn dl-approve" type="button" disabled={busy} onClick={() => decide("approve")}>Approve</button>
        <button className="btn" type="button" disabled={busy} onClick={() => decide("reject")}>Reject with a note</button>
      </div>
      <div className="dash-sub" style={{ margin: 0 }}>Approving adds {hrs(q.lecture.minutes)} and opens its attendance for 7 days.</div>
    </div>
  );
}

export default function LectureDelivery({ departmentId: fixedDept }) {
  const [depts, setDepts] = useState(null);
  const [deptId, setDeptId] = useState(fixedDept || "");
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);
  const [showDates, setShowDates] = useState(false);

  useEffect(() => {
    if (fixedDept) return;
    deliveryApi.departments().then((r) => {
      setDepts(r.departments || []);
      if (!deptId && r.departments?.[0]) setDeptId(r.departments[0].id);
    }).catch((e) => setErr(e.message));
  }, [fixedDept]); // eslint-disable-line react-hooks/exhaustive-deps
  const load = useCallback(() => {
    if (!deptId) return;
    deliveryApi.department(deptId).then((r) => { setD(r); setErr(""); }).catch((e) => setErr(e.message));
  }, [deptId]);
  useEffect(() => {
    setD(null);
    setOpen(null);
    load();
  }, [load]);

  if (!deptId) return <div className="card builder-card">{err ? <div className="error-box">{err}</div> : <p className="dash-sub">{depts && !depts.length ? "You are not HOD or Dean of any department." : "Loading..."}</p>}</div>;
  return (
    <div className="card builder-card dl-page">
      <div className="dl-head">
        <div>
          <span className="eyebrow">{d ? `${d.department.name} · ${d.session?.name || ""} ${d.term || ""}` : "Lecture delivery"}</span>
          <h2 style={{ margin: "2px 0" }}>Lecture delivery</h2>
          {d?.weeks && (
            <span className="dash-sub" style={{ margin: 0 }}>
              {d.weeks.current ? `Week ${d.weeks.current} of ${d.weeks.total}${d.weeks.isBreak ? " (break week)" : ""}` : d.weeks.done >= d.weeks.total ? "Semester over" : "Semester not started"} · {d.weeks.doneTeaching} of {d.weeks.teaching} teaching weeks passed
            </span>
          )}
        </div>
        <div className="ic-actions">
          {depts && depts.length > 1 && (
            <select value={deptId} onChange={(e) => setDeptId(e.target.value)} aria-label="Department">
              {depts.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          )}
          <button className="btn" type="button" onClick={() => setShowDates((v) => !v)}>{showDates ? "Hide semester dates" : "Semester dates"}</button>
          <button className="btn" type="button" onClick={() => deliveryApi.exportXlsx(deptId).catch((e) => setErr(e.message))}>Download Excel</button>
        </div>
      </div>
      {err && <div className="error-box">{err}</div>}
      {showDates && <SemesterDates scope="department" departmentId={deptId} onSaved={load} />}
      {!d && !err && <p className="dash-sub">Loading...</p>}
      {d && !d.calendar && (
        <div className="notice-box">Semester dates are not set for {d.session?.name || "this session"} {d.term}. Without them the expected hours can't be worked out. {d.canManage ? "Press Semester dates to set them for your department, or ask the institution admin." : "Ask the HOD or institution admin."}</div>
      )}
      {d && (
        <>
          <div className="dl-tiles">
            <div className="dl-tile dl-green"><span>On track ({d.rules.green}%+)</span><strong>{d.counts.green} course{d.counts.green === 1 ? "" : "s"}</strong></div>
            <div className="dl-tile dl-amber"><span>Behind ({d.rules.amber}–{d.rules.green - 1}%)</span><strong>{d.counts.amber} course{d.counts.amber === 1 ? "" : "s"}</strong></div>
            <div className="dl-tile dl-red"><span>Far behind (&lt;{d.rules.amber}%)</span><strong>{d.counts.red} course{d.counts.red === 1 ? "" : "s"}</strong></div>
            <div className="dl-tile"><span>Late entries to approve</span><strong>{d.requests.length}</strong></div>
          </div>

          {d.requests.length > 0 && (
            <div className="dl-requests">
              {d.requests.map((q) => (d.canManage ? <LateRequest key={q.id} q={q} onDone={load} /> : (
                <div key={q.id} className="dl-request">{q.lecturer} · {q.course.code} · {q.lecture.title}: waiting for the HOD</div>
              )))}
            </div>
          )}

          {d.courses.length === 0 && <p className="dash-sub">No courses in this department for {d.session?.name} {d.term}.</p>}
          {d.courses.length > 0 && (
            <div className="dl-list">
              <div className="dl-row dl-row-head"><span>Course · lecturers</span><span>Hours so far / expected so far</span><span>%</span><span>Last lecture</span></div>
              {d.courses.map((c) => (
                <div key={c.id}>
                  <button type="button" className={`dl-row${open === c.id ? " open" : ""}`} aria-expanded={open === c.id} onClick={() => setOpen(open === c.id ? null : c.id)}>
                    <span>
                      <strong>{c.code} {c.title}</strong>
                      <span className="dash-sub dl-who">{[c.coordinator && `${c.coordinator} (coord)`, ...c.lecturers].filter(Boolean).join(", ") || "No lecturer"}</span>
                    </span>
                    <span>
                      <Bar pct={c.percent} status={c.status} />
                      <span className="dash-sub dl-who">
                        {hrs(c.deliveredMinutes)} / {c.expectedHours === null ? "—" : `${c.expectedHours} h`} · {c.hoursPerWeek} h a week · online {hrs(c.onlineMinutes)}, class {hrs(c.inclassMinutes)}
                      </span>
                    </span>
                    <span><Pill c={c} /></span>
                    <span className="dash-sub dl-who">{c.lastLecture ? `${shortDate(c.lastLecture.at)} · ${c.lastLecture.held}` : "none yet"}</span>
                  </button>
                  {open === c.id && <CourseLectures courseId={c.id} canManage={d.canManage} onChanged={load} />}
                </div>
              ))}
            </div>
          )}
          <p className="dash-sub" style={{ marginTop: 8 }}>
            Expected so far = hours a week (credit units, at least {d.rules.minHours}; the HOD can raise it) × teaching weeks that have passed. Online and in-class lectures count together; each lecture counts at most 6 hours; late entries count once approved.
          </p>
        </>
      )}
    </div>
  );
}

// The coordinator's view of one course (Classroom page).
export function CourseDeliveryBox({ courseId }) {
  const [d, setD] = useState(null);
  const [show, setShow] = useState(false);
  useEffect(() => {
    setD(null);
    if (courseId) deliveryApi.course(courseId).then(setD).catch(() => setD(null));
  }, [courseId]);
  if (!d) return null;
  const c = d.course;
  return (
    <div className="card builder-card dl-box">
      <div className="dl-head">
        <span className="eyebrow">Lecture delivery this semester</span>
        <Pill c={c} />
      </div>
      {!d.calendar ? (
        <p className="dash-sub" style={{ margin: 0 }}>Semester dates are not set yet, so expected hours can't be worked out. {hrs(c.deliveredMinutes)} delivered so far.</p>
      ) : (
        <>
          <Bar pct={c.percent} status={c.status} />
          <p className="dash-sub" style={{ margin: "4px 0 0" }}>
            {hrs(c.deliveredMinutes)} delivered of {c.expectedHours} h expected by now ({c.hoursPerWeek} h a week; {c.expectedTotalHours} h for the semester). Online {hrs(c.onlineMinutes)}, in class {hrs(c.inclassMinutes)}. Your HOD sees this too.
          </p>
        </>
      )}
      <button className="ic-link" type="button" onClick={() => setShow((v) => !v)}>{show ? "Hide lectures" : `Show lectures (${d.lectures.length})`}</button>
      {show && <CourseLectures courseId={courseId} canManage={false} />}
    </div>
  );
}
