// Student home (look and feel stage 2, 2026-11-23): the first page after signing in. Continue learning (the course
// last attended), this week (live lectures, exams opening within 7 days, scheduled meetings), the student's courses
// with lecture attendance as progress, Ossevia, and quick links to registration, grades and the academic record.
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StudentNav from "../components/StudentNav.jsx";
import OsseviaMark from "../components/OsseviaMark.jsx";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { homeApi, greeting, whenLabel } from "../lib/homeApi.js";
import LectureWeekCard from "../components/LectureWeekCard.jsx"; // timetable (2026-11-25)
import "./StaffDashboard.css";
import "./Overview.css";

const initials = (code) => String(code || "").replace(/[^A-Za-z]/g, "").slice(0, 3).toUpperCase();

export default function StudentHome() {
  const navigate = useNavigate();
  const me = getStoredStudent();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!me) {
      navigate("/student/login");
      return;
    }
    homeApi
      .student()
      .then(setD)
      .catch((e) => setErr(e.message));
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!me) return null;
  const c = d?.continue;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{me.institutionName}</span>
          <span className="dash-exam-name mono">{me.fullName}</span>
        </div>
        <StudentNav />
        <div className="dash-header-right">
          <button
            className="btn"
            onClick={() => {
              clearStudentSession();
              navigate("/student/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="hm">
        <div>
          <div className="hm-date">Student portal · Home</div>
          <h1 className="hm-h">
            {greeting()}, {d?.firstName || (me.fullName || "").split(" ")[0]}
          </h1>
          <p className="hm-sub">Here's what's coming up in your studies.</p>
        </div>
        {err && <p className="hm-err">{err}</p>}

        <div className="hm-hero">
          <section className="hm-continue">
            <small>{c?.live ? "LIVE NOW" : "CONTINUE LEARNING"}</small>
            {c ? (
              <>
                <h2>{c.title}</h2>
                <p>{[c.lecture, c.week ? `Week ${c.week}` : null, c.lecturer].filter(Boolean).join(" · ") || c.code}</p>
                <Link className="btn" to={c.live ? "/student?tab=Lectures" : "/student?tab=Lectures"}>
                  {c.live ? "Join the lecture →" : "Open course →"}
                </Link>
              </>
            ) : (
              <>
                <h2>{d ? "No courses yet" : "…"}</h2>
                {d && (
                  <>
                    <p>Register your courses for this semester to see them here.</p>
                    <Link className="btn" to="/student?tab=Courses">
                      Register for courses →
                    </Link>
                  </>
                )}
              </>
            )}
          </section>
          <section className="hm-card">
            <h2>This week</h2>
            {d && !d.week.length && <p className="hm-empty">Nothing scheduled this week.</p>}
            <ul className="hm-list">
              {(d?.week || []).map((w, k) => (
                <li key={k}>
                  <Link to={w.link}>
                    {w.title}
                    {w.live && <span className="hm-live">LIVE</span>}
                  </Link>
                  <span>
                    {w.live
                      ? "Lecture happening now"
                      : w.kind === "exam"
                        ? w.open
                          ? "Open now"
                          : `Opens ${whenLabel(w.at)}`
                        : whenLabel(w.at)}
                  </span>
                </li>
              ))}
            </ul>
          </section>
        </div>

        <LectureWeekCard mode="student" />
        {d?.courses?.length > 0 && (
          <>
            <div className="hm-top">
              <h2 style={{ margin: 0, fontSize: 19 }}>Your courses</h2>
              <Link className="hm-link" to="/student">
                View all →
              </Link>
            </div>
            <div className="hm-courses">
              {d.courses.slice(0, 5).map((x) => (
                <Link key={x.id} className="hm-course" to="/student" style={{ textDecoration: "none", color: "inherit" }}>
                  <div className="hm-course-top">
                    <span className="hm-course-badge">{initials(x.code)}</span>
                    <div>
                      <b>{x.title}</b>
                      <span>
                        {x.code}
                        {x.lecturer ? ` · ${x.lecturer}` : ""}
                      </span>
                    </div>
                  </div>
                  <div className="hm-course-body">
                    <span className="hm-sub">{x.live ? "Lecture live now" : x.latest ? `Latest: ${x.latest}` : "No lectures yet"}</span>
                    {x.progress != null && (
                      <>
                        <div className="hm-bar">
                          <i style={{ width: `${x.progress}%` }} />
                        </div>
                        <span className="hm-sub">
                          {x.attended} of {x.lectures} lectures attended
                        </span>
                      </>
                    )}
                    <b className="hm-link">Open course →</b>
                  </div>
                </Link>
              ))}
              <Link className="hm-ossevia" to="/student/lab">
                <OsseviaMark size={54} className="hm-ossevia-mark" style={{ borderRadius: 12 }} />
                <b style={{ fontSize: 18 }}>Ossevia 3D lab</b>
                <span>Explore structures and study with your notes.</span>
                <b className="hm-link">Open 3D lab →</b>
              </Link>
            </div>
          </>
        )}

        <h2 style={{ margin: "6px 0 0", fontSize: 19 }}>Quick access</h2>
        <div className="hm-quick">
          <Link to="/student?tab=Courses">
            Register for courses<span>Choose this semester's courses</span>
          </Link>
          <Link to="/student?tab=Grades">
            Check grades<span>Scores for each course</span>
          </Link>
          <Link to="/student?tab=Academic%20record">
            View academic record<span>CGPA and results so far</span>
          </Link>
          <Link to="/student/tools">
            Tools<span>Thesis checker, PDF editor</span>
          </Link>
        </div>
      </main>
    </div>
  );
}
