// Timetable (2026-11-25), student view: the week's timetable for the student's registered courses, and for each
// course its lecturers, the next lecture and every scheduled lecture (topic, date and time, lecturer).
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StudentNav from "../components/StudentNav.jsx";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { ttApi, DAYS, hhmm, toMin, when } from "../lib/timetableApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";
import "./Thesis.css";
import "./Timetable.css";

const COLORS = ["#dcefe5", "#fbefd5", "#e3ecfa", "#f6e1e7", "#e9e4f7", "#e0f2f1", "#fde8d8", "#eef3d6"];

export default function StudentTimetable() {
  const navigate = useNavigate();
  const who = getStoredStudent();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [open, setOpen] = useState(null);
  const [outOpen, setOutOpen] = useState(null); // course whose weekly outline is showing
  useEffect(() => {
    if (!who) navigate("/student/login");
    else ttApi.student().then(setD).catch((e) => setErr(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!who) return null;
  const g = d?.grid;
  const start = g ? toMin(g.dayStart) : 480, end = g ? toMin(g.dayEnd) : 1080;
  const H = 50;
  const days = g?.days || [1, 2, 3, 4, 5];
  const hasSlots = d?.courses?.some((c) => c.slots.length);
  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{who.institutionName}</span>
          <span className="dash-exam-name mono">{who.fullName}</span>
        </div>
        <StudentNav />
        <div className="dash-header-right">
          <button className="btn" onClick={() => (clearStudentSession(), navigate("/student/login"))}>
            Sign out
          </button>
        </div>
      </header>
      <div className="subx thx tt-wide">
        <span className="subx-kicker">
          <Link to="/student/tools">Tools</Link> › Timetable
        </span>
        <h1 className="thx-h">My timetable</h1>
        <p className="thx-small">
          Your registered courses: when they meet, who teaches them, and every scheduled lecture.{" "}
          {hasSlots && (
            <button className="linkish" onClick={() => ttApi.studentPdf().catch((e) => setErr(e.message))}>
              Download as PDF
            </button>
          )}
        </p>
        {err && <p className="thx-err">{err}</p>}
        {d && !d.courses.length && <p className="thx-small">No registered courses yet.</p>}
        {hasSlots && (
          <section className="thx-card">
            <strong>Weekly timetable</strong>
            <div className="tt-grid" style={{ gridTemplateColumns: `56px repeat(${days.length}, minmax(110px, 1fr))` }}>
              <div />
              {days.map((x) => (
                <div key={x} className="tt-dayh">
                  {DAYS[x]}
                </div>
              ))}
              <div className="tt-times" style={{ height: ((end - start) / 60) * H }}>
                {Array.from({ length: Math.ceil((end - start) / 60) }, (_, k) => start + k * 60).map((m) => (
                  <span key={m} style={{ top: ((m - start) / 60) * H }}>
                    {hhmm(m)}
                  </span>
                ))}
              </div>
              {days.map((x) => (
                <div key={x} className="tt-col" style={{ height: ((end - start) / 60) * H }}>
                  {d.courses.flatMap((c, k) =>
                    c.slots
                      .filter((s) => s.day === x)
                      .map((s, j) => (
                        <button key={`${k}-${j}`} className="tt-block" style={{ top: ((s.start - start) / 60) * H, height: (s.len / 60) * H - 3, background: COLORS[k % COLORS.length] }} onClick={() => setOpen(c.id)}>
                          <b>{c.code}</b>
                          <span>
                            {hhmm(s.start)}–{hhmm(s.start + s.len)}
                            {s.venue ? ` · ${s.venue}` : ""}
                          </span>
                        </button>
                      ))
                  )}
                </div>
              ))}
            </div>
          </section>
        )}
        {d?.courses?.map((c) => {
          const now = Date.now();
          const shown = open === c.id ? c.lectures : c.lectures.filter((l) => new Date(l.at) > now - 3600e3).slice(0, 4);
          return (
            <section key={c.id} className="thx-card tt-scourse">
              <h3>
                {c.code} · {c.title}
              </h3>
              <p className="thx-small">
                {c.lecturers.length ? `Lecturer${c.lecturers.length > 1 ? "s" : ""}: ${c.lecturers.join(", ")}` : "Lecturer not yet allocated"}
                {c.slots.length ? ` · ${c.slots.map((s) => `${DAYS[s.day].slice(0, 3)} ${hhmm(s.start)}${s.venue ? ` (${s.venue})` : ""}`).join(", ")}` : ""}
              </p>
              {c.next && (
                <p>
                  <b>{c.next.live ? "Live now: " : "Next: "}</b>
                  {c.next.title} · {when(c.next.at, g?.timezone)}
                  {c.next.lecturer ? ` · ${c.next.lecturer}` : ""}
                  {c.next.live && (
                    <>
                      {" "}
                      <Link className="hm-link" to="/student?tab=Lectures">
                        Join →
                      </Link>
                    </>
                  )}
                </p>
              )}
              {c.lectures.length > 0 && (
                <>
                  <table className="tt-lect">
                    <tbody>
                      {shown.map((l) => (
                        <tr key={l.id} className={new Date(l.at) < now - 3600e3 ? "past" : c.next?.id === l.id ? "next" : ""}>
                          <td>{when(l.at, g?.timezone)}</td>
                          <td>{l.title}</td>
                          <td>{l.lecturer || "—"}</td>
                          <td>{l.status === "live" ? "Live" : l.status === "scheduled" ? (new Date(l.at) < now - 3600e3 ? "Not held" : "") : "Held"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  <button className="btn small" onClick={() => setOpen(open === c.id ? null : c.id)}>
                    {open === c.id ? "Show fewer" : `All ${c.lectures.length} lectures`}
                  </button>
                </>
              )}
              {!c.lectures.length && <p className="thx-small">No lectures scheduled yet.</p>}
              <div className="tt-outrow">
                {c.outline?.length ? (
                  <>
                    <button className="btn small" onClick={() => setOutOpen(outOpen === c.id ? null : c.id)} aria-expanded={outOpen === c.id}>
                      {outOpen === c.id ? "Hide course outline" : "Course outline"}
                    </button>{" "}
                    <button className="btn small" onClick={() => ttApi.studentOutlinePdf(c.id).catch((e) => setErr(e.message))}>
                      Download outline (PDF)
                    </button>
                    {c.outlineFile && (
                      <>
                        {" "}
                        <button className="btn small" onClick={() => ttApi.studentOutlineFile(c.id).catch((e) => setErr(e.message))}>
                          Download original (Word)
                        </button>
                      </>
                    )}
                  </>
                ) : (
                  <span className="thx-small">Course outline: not added yet by your lecturers.</span>
                )}
              </div>
              {outOpen === c.id && c.outline?.length > 0 && (
                <table className="tt-lect tt-outline">
                  <thead>
                    <tr>
                      <th>Week</th>
                      <th>Topic</th>
                      <th>Lecturer</th>
                      <th>When</th>
                    </tr>
                  </thead>
                  <tbody>
                    {c.outline.map((w) => {
                      // the date and time of the week's lecture(s) in Classroom; a holiday make-up is marked
                      const ls = c.lectures.filter((l) => l.week === w.week);
                      return (
                        <tr key={w.week}>
                          <td>{w.week}</td>
                          <td>{w.topic}</td>
                          <td>{w.lecturer || "—"}</td>
                          <td>
                            {ls.length
                              ? ls.map((l) => (
                                  <div key={l.id}>
                                    {when(l.at, g?.timezone)}
                                    {/make-up/i.test(l.title || "") ? <span className="thx-small"> · make-up for a holiday</span> : null}
                                  </div>
                                ))
                              : <span className="thx-small">Time to be confirmed</span>}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              )}
            </section>
          );
        })}
      </div>
    </div>
  );
}
