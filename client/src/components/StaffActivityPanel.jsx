import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Staff activity (2026-10-21): who is doing what, and when, in one department — lectures, exams and quizzes,
// marking, results and announcements. HOD: their own department(s). Dean: any department in the faculty, one at a
// time. Read-only; see server routes/staffActivity.js. A bell notification links here with ?activity=<department>.

const TYPES = [
  ["", "Everything"],
  ["lecture", "Lectures"],
  ["exam", "Exams & quizzes"],
  ["grading", "Marking"],
  ["results", "Results"],
  ["announcement", "Announcements"],
];
const TYPE_LABEL = { lecture: "Lecture", exam: "Exam / quiz", grading: "Marking", results: "Results", announcement: "Announcement" };
const TYPE_COLOUR = { lecture: "#2f6db5", exam: "#8a4fbf", grading: "#b7791f", results: "#2f7d4f", announcement: "#6b7280" };

const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const daysAgo = (n) => {
  const d = new Date();
  d.setDate(d.getDate() - n);
  return ymd(d);
};
const time = (t) => new Date(t).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
const dayLabel = (t) => new Date(t).toLocaleDateString([], { weekday: "long", day: "numeric", month: "long", year: "numeric" });
const ago = (t) => {
  if (!t) return "No activity in this period";
  const mins = Math.round((Date.now() - new Date(t)) / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins} min ago`;
  if (mins < 24 * 60) return `${Math.round(mins / 60)} h ago`;
  return new Date(t).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
};
const hours = (m) => (m >= 60 ? `${Math.floor(m / 60)} h ${m % 60 ? `${m % 60} min` : ""}`.trim() : `${m} min`);

/** departmentIds: the departments this page may show (HOD page: the one selected). asDean: only departments in
 * the person's faculties (Dean page), with a department picker. */
export default function StaffActivityPanel({ departmentIds = null, asDean = false, title = "Staff activity", defaultOpen = false }) {
  const [params] = useSearchParams();
  const linked = params.get("activity");
  const [all, setAll] = useState(null);
  const [departmentId, setDepartmentId] = useState("");
  const [range, setRange] = useState({ from: daysAgo(6), to: ymd(new Date()), preset: "7" });
  const [staffId, setStaffId] = useState("");
  const [type, setType] = useState("");
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const boxRef = useRef(null);

  const idsKey = (departmentIds || []).join(",");
  const depts = useMemo(
    () => (all || []).filter((d) => (!departmentIds || departmentIds.includes(d.id)) && (!asDean || d.asDean)),
    [all, idsKey, asDean] // eslint-disable-line react-hooks/exhaustive-deps
  );

  useEffect(() => {
    staffApi.staffActivityDepartments().then((r) => setAll(r.departments)).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    if (!depts.length) return;
    if (linked && depts.some((d) => d.id === linked)) setDepartmentId(linked);
    else if (asDean && depts.length > 1 && departmentId === "") setDepartmentId("all"); // Dean: every department at once
    else if (departmentId !== "all" && !depts.some((d) => d.id === departmentId)) setDepartmentId(depts[0].id);
  }, [depts, linked]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (linked && boxRef.current) boxRef.current.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [linked, depts.length]);

  const load = useCallback(async () => {
    if (!departmentId) return;
    setBusy(true);
    setError(null);
    try {
      setData(await staffApi.staffActivity(departmentId, { from: range.from, to: range.to, staffId, type }));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }, [departmentId, range.from, range.to, staffId, type]);
  useEffect(() => {
    load();
    const id = setInterval(load, 120000); // keeps "Happening now" fresh while the page is open
    return () => clearInterval(id);
  }, [load]);

  const preset = (key, days) => setRange({ from: days === 0 ? ymd(new Date()) : daysAgo(days), to: ymd(new Date()), preset: key });

  const byDay = useMemo(() => {
    const groups = [];
    for (const e of data?.events || []) {
      const label = dayLabel(e.at);
      if (!groups.length || groups[groups.length - 1].label !== label) groups.push({ label, items: [] });
      groups[groups.length - 1].items.push(e);
    }
    return groups;
  }, [data]);

  if (all && depts.length === 0) return null; // not an HOD or Dean of anything shown on this page
  const now = data?.now;
  const nowCount = (now?.lectures.length || 0) + (now?.exams.length || 0);

  return (
    <div ref={boxRef}>
      <CollapsibleSection
        key={linked || "activity"}
        title={`${title}${data ? ` — ${data.department.name}` : ""}${nowCount ? ` (${nowCount} happening now)` : ""}`}
        subtitle="Who is doing what, and when: lectures (scheduled, live and ended, with how long they lasted), exams and quizzes (scheduled, open and closed), marking, results and announcements. For a lecture or an exam, the person shown is the lecturer who created it."
        defaultOpen={defaultOpen || !!linked}
      >
        {error && <p className="dash-error">{error}</p>}
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 10 }}>
          {depts.length > 1 && (
            <select value={departmentId} onChange={(e) => { setDepartmentId(e.target.value); setStaffId(""); }} aria-label="Department">
              {asDean && <option value="all">All departments</option>}
              {depts.map((d) => (
                <option key={d.id} value={d.id}>{d.name}{asDean ? ` — ${d.facultyName}` : ""}</option>
              ))}
            </select>
          )}
          {[["0", "Today", 0], ["7", "Last 7 days", 6], ["30", "Last 30 days", 29]].map(([k, label, n]) => (
            <button key={k} type="button" className={`btn tiny${range.preset === k ? " primary" : ""}`} onClick={() => preset(k, n)}>{label}</button>
          ))}
          <label className="dash-sub" style={{ margin: 0, display: "flex", gap: 4, alignItems: "center" }}>
            From <input type="date" value={range.from} max={range.to} onChange={(e) => setRange({ ...range, from: e.target.value, preset: "" })} />
          </label>
          <label className="dash-sub" style={{ margin: 0, display: "flex", gap: 4, alignItems: "center" }}>
            to <input type="date" value={range.to} min={range.from} onChange={(e) => setRange({ ...range, to: e.target.value, preset: "" })} />
          </label>
          <button type="button" className="btn tiny" onClick={load} disabled={busy}>{busy ? "Loading…" : "Refresh"}</button>
        </div>

        {now && nowCount > 0 && (
          <div style={{ border: "1px solid #c9e3d2", background: "#f1f8f3", borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
            <strong>Happening now</strong>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {now.lectures.map((l) => (
                <li key={l.id}>
                  {data.multiple && l.department ? <span className="dash-sub">[{l.department}] </span> : null}
                  <strong>{l.staffName}</strong> is teaching {l.courseCode}: {l.title} — live since {time(l.startedAt)}, {l.present} student{l.present === 1 ? "" : "s"} in the class
                </li>
              ))}
              {now.exams.map((e) => (
                <li key={e.id}>
                  {data.multiple && e.department ? <span className="dash-sub">[{e.department}] </span> : null}
                  {e.kind === "ca" ? "Quiz / test" : "Exam"} open: {e.courseCode} {e.title} (set by <strong>{e.staffName}</strong>) — {e.writing} writing now, {e.submitted} submitted, closes {time(e.endsAt)}
                </li>
              ))}
            </ul>
          </div>
        )}

        {data && data.upcoming?.length > 0 && (
          <div style={{ border: "1px solid #cfdcef", background: "#f3f7fc", borderRadius: 8, padding: "8px 12px", marginBottom: 12 }}>
            <strong>Coming up (next 14 days)</strong>
            <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
              {data.upcoming.slice(0, 30).map((u, i) => (
                <li key={`${u.type}-${u.at}-${i}`}>
                  {new Date(u.at).toLocaleString([], { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                  {u.endAt ? `–${time(u.endAt)}` : ""} · {data.multiple && u.department ? `[${u.department}] ` : ""}
                  {u.what} ({u.course.code}) — <strong>{u.staffName}</strong>
                  {u.detail ? <span className="dash-sub"> · {u.detail}</span> : null}
                </li>
              ))}
            </ul>
            {data.upcoming.length > 30 && <p className="dash-sub" style={{ margin: "4px 0 0" }}>And {data.upcoming.length - 30} more.</p>}
          </div>
        )}
        {data && data.upcoming?.length === 0 && (
          <p className="dash-sub" style={{ margin: "0 0 10px" }}>Coming up: no lectures or exams scheduled in the next 14 days.</p>
        )}

        {data && (
          <>
            <div style={{ overflowX: "auto" }}>
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Lecturer</th>
                    <th>Lectures held</th>
                    <th>Recorded uploaded</th>
                    <th>Exams / quizzes set</th>
                    <th>Answers marked</th>
                    <th>Results submitted</th>
                    <th>Last active</th>
                  </tr>
                </thead>
                <tbody>
                  {data.people.map((p) => (
                    <tr key={p.staffId} style={{ cursor: "pointer", background: staffId === p.staffId ? "var(--soft, #f3f4f6)" : undefined }} onClick={() => setStaffId(staffId === p.staffId ? "" : p.staffId)} title="Show only this person's activity">
                      <td>
                        {p.name}
                        <div className="dash-sub" style={{ margin: 0 }}>
                          {data.multiple && p.department ? `${p.department} · ` : ""}
                          {p.courses.length ? p.courses.join(", ") : p.inDepartment ? "No course assigned" : "Outside this department"}
                        </div>
                      </td>
                      <td>{p.lecturesHeld}{p.minutesTaught ? <span className="dash-sub"> ({hours(p.minutesTaught)})</span> : null}</td>
                      <td>{p.recordedUploaded}</td>
                      <td>{p.examsCreated}</td>
                      <td>{p.answersMarked}</td>
                      <td>{p.resultsSubmitted}</td>
                      <td style={{ color: p.lastActiveAt ? undefined : "#b0413e" }}>{ago(p.lastActiveAt)}</td>
                    </tr>
                  ))}
                  {data.people.length === 0 && <tr><td colSpan={7} className="data-table-empty">No lecturers in this department yet.</td></tr>}
                </tbody>
              </table>
            </div>

            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", margin: "14px 0 6px" }}>
              <strong style={{ fontSize: 14 }}>Timeline</strong>
              <select value={staffId} onChange={(e) => setStaffId(e.target.value)} aria-label="Lecturer">
                <option value="">Everyone</option>
                {data.people.map((p) => <option key={p.staffId} value={p.staffId}>{p.name}</option>)}
              </select>
              <select value={type} onChange={(e) => setType(e.target.value)} aria-label="Activity type">
                {TYPES.map(([k, label]) => <option key={k} value={k}>{label}</option>)}
              </select>
            </div>
            {byDay.length === 0 && <p className="dash-sub">Nothing in this period{staffId || type ? " for this choice" : ""}.</p>}
            {byDay.map((g) => (
              <div key={g.label} style={{ marginBottom: 10 }}>
                <div className="dash-sub" style={{ fontWeight: 600, margin: "8px 0 4px" }}>{g.label}</div>
                {g.items.map((e, i) => (
                  <div key={`${e.type}-${e.at}-${i}`} style={{ display: "grid", gridTemplateColumns: "92px 1fr", gap: 10, padding: "6px 0", borderTop: "1px solid var(--border, #e5e7eb)" }}>
                    <div style={{ fontVariantNumeric: "tabular-nums" }}>
                      {time(e.at)}
                      {e.endAt && <span className="dash-sub" style={{ display: "block", margin: 0 }}>to {time(e.endAt)}</span>}
                    </div>
                    <div>
                      <span style={{ fontSize: 11, fontWeight: 600, color: TYPE_COLOUR[e.type], textTransform: "uppercase", letterSpacing: 0.4 }}>{TYPE_LABEL[e.type]}</span>{" "}
                      <strong>{e.staffName}</strong> — {e.what}
                      <div className="dash-sub" style={{ margin: 0 }}>
                        {data.multiple && e.department ? `${e.department} · ` : ""}
                        {e.course?.code}{e.course?.title ? ` ${e.course.title}` : ""}
                        {e.opensAt ? ` · opens ${new Date(e.opensAt).toLocaleString([], { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}` : e.detail ? ` · ${e.detail}` : ""}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ))}
            {data.truncated && <p className="dash-sub">Showing the latest 600 items. Choose a shorter period, a lecturer or a type to see the rest.</p>}
          </>
        )}
      </CollapsibleSection>
    </div>
  );
}
