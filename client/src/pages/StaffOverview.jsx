// Staff overview (look and feel stage 2, 2026-11-23): the first page after signing in. Live exams, alerts still to
// review, classes today, how many writing students are connected, the live monitoring table, the newest alerts and
// what's next. Refreshes every 30 seconds while the tab is open.
import { useEffect, useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession } from "../lib/staffApi.js";
import { homeApi, greeting, longDate, whenLabel } from "../lib/homeApi.js";
import LectureWeekCard from "../components/LectureWeekCard.jsx"; // timetable (2026-11-25)
import "./StaffDashboard.css";
import "./Overview.css";

const ALERT_WORDS = {
  gaze_away: "Looked away from the screen",
  no_face: "No face seen",
  multiple_faces: "More than one face",
  tab_switch: "Left the exam tab",
  visibility_hidden: "Left the exam tab",
  window_blur: "Left the exam window",
  voice_detected: "Talking detected",
  phone_detected: "Phone seen",
  copy_paste: "Copy or paste",
  fullscreen_exit: "Left full screen",
};
const alertWord = (t) => ALERT_WORDS[t] || String(t || "Alert").replace(/_/g, " ").replace(/^./, (c) => c.toUpperCase());

export default function StaffOverview() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    if (staff.isPlatformAdmin) {
      navigate("/platform-admin");
      return;
    }
    let stop = false;
    const load = () => {
      if (document.hidden) return;
      homeApi
        .staff()
        .then((x) => !stop && (setD(x), setErr("")))
        .catch((e) => !stop && setErr(e.message));
    };
    load();
    const t = setInterval(load, 30000);
    return () => {
      stop = true;
      clearInterval(t);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  if (!staff) return null;
  const s = d?.stats;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
          <span className="dash-exam-name mono">{staff.fullName}</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <button
            className="btn"
            onClick={() => {
              clearSession();
              navigate("/staff/login");
            }}
          >
            Sign out
          </button>
        </div>
      </header>

      <main className="hm">
        <div className="hm-top">
          <div>
            <div className="hm-date">{longDate()}</div>
            <h1 className="hm-h">
              {greeting()}, {d?.name || staff.fullName}
            </h1>
            <p className="hm-sub">Here's your teaching and monitoring activity for today.</p>
          </div>
          <Link className="btn primary" to="/staff/builder">
            + Create an exam
          </Link>
        </div>
        {err && <p className="hm-err">{err}</p>}

        <div className="hm-stats">
          <Link className="hm-stat" to="/staff">
            <span>Live exams</span>
            <b>{s ? s.liveExams : "–"}</b>
            <em>{s?.writing ? `${s.writing} writing now` : "None running"}</em>
          </Link>
          <Link className={"hm-stat" + (s?.alerts ? " warn" : "")} to="/staff">
            <span>Alerts to review</span>
            <b>{s ? s.alerts : "–"}</b>
            <em>last 14 days</em>
          </Link>
          <Link className="hm-stat" to="/staff/classroom">
            <span>Classes today</span>
            <b>{s ? s.classesToday : "–"}</b>
            <em>live lectures and meetings</em>
          </Link>
          <div className="hm-stat">
            <span>Student connection</span>
            <b className="small">{s?.connection == null ? "No one writing" : `${s.connection}% connected`}</b>
            <em>{s?.writing ? `of ${s.writing} writing now` : "shows during an exam"}</em>
          </div>
        </div>

        <LectureWeekCard mode="staff" />
        <div className="hm-grid">
          <section className="hm-card">
            <h2>Live exam monitoring</h2>
            <p className="hm-sub">Current sessions · updates every 30 seconds</p>
            {d && !d.live.length ? (
              <p className="hm-empty">No exam is running right now. Exams you teach or invigilate appear here while they're open.</p>
            ) : (
              <table className="hm-table">
                <thead>
                  <tr>
                    <th>Exam</th>
                    <th>Candidates</th>
                    <th>Status</th>
                    <th>Action</th>
                  </tr>
                </thead>
                <tbody>
                  {(d?.live || []).map((e) => (
                    <tr key={e.id}>
                      <td>
                        <b>
                          {e.course} · {e.title}
                        </b>
                      </td>
                      <td>
                        {e.writing + e.submitted} / {e.roster}
                      </td>
                      <td>
                        <span className={"hm-dot" + (e.writing ? "" : " amber")} />
                        {e.writing ? "In progress" : "Open"}
                      </td>
                      <td>
                        <Link className="hm-link" to={`/staff?exam=${e.id}`}>
                          Monitor →
                        </Link>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
            {s?.writing > 0 && (
              <div className="hm-snap">
                <b>Monitoring snapshot</b>
                <span className="hm-sub">
                  {(() => {
                    const lost = s.writing - Math.round((s.writing * s.connection) / 100);
                    return lost <= 0 || s.connection >= 90 ? "No serious connection problems" : `${lost} ${lost === 1 ? "student has" : "students have"} lost connection`;
                  })()}
                </span>
                <div className="hm-bar">
                  <i style={{ width: `${s.connection}%` }} />
                </div>
                <span className="hm-sub">{s.connection}% of candidates are connected</span>
              </div>
            )}
          </section>

          <div className="hm-col">
            <section className="hm-card">
              <h2>Needs your review</h2>
              <p className="hm-sub">Newest alerts first; challenged ones on top</p>
              {d && !d.alerts.length && <p className="hm-empty">Nothing to review.</p>}
              {(d?.alerts || []).slice(0, 3).map((a) => (
                <Link key={a.id} className={"hm-alert" + (a.contested ? " contested" : "")} to={`/staff?exam=${a.examId}`}>
                  <i />
                  <div>
                    <b>{a.contested ? `Challenged: ${alertWord(a.type).toLowerCase()}` : alertWord(a.type)}</b>
                    <span>
                      {a.exam} · {a.student}
                    </span>
                  </div>
                </Link>
              ))}
              {d?.alerts?.length > 0 && (
                <Link className="hm-link" to="/staff">
                  Review all alerts →
                </Link>
              )}
            </section>

            <section className="hm-card hm-next">
              <h2>Next up</h2>
              {d?.next ? (
                <>
                  <div>
                    <b>{d.next.title}</b>
                    <div className="hm-when">{whenLabel(d.next.at)}</div>
                  </div>
                  <Link className="hm-link" to={d.next.link}>
                    {d.next.action} →
                  </Link>
                </>
              ) : (
                <p className="hm-empty">Nothing scheduled yet. Scheduled meetings and upcoming exams show here.</p>
              )}
              {d?.classes?.length > 0 && (
                <ul className="hm-list">
                  {d.classes.map((c, k) => (
                    <li key={k}>
                      <Link to={c.link}>
                        {c.title}
                        {c.live && <span className="hm-live">LIVE</span>}
                      </Link>
                      {c.at && <span>{whenLabel(c.at)}</span>}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>
        </div>
      </main>
    </div>
  );
}
