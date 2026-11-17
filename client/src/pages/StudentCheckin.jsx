import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { getStoredStudent, getStudentToken } from "../lib/studentApi.js";
import { inclassApi } from "../lib/inclassApi.js";
import { locate, locationHelp } from "../lib/deliveryApi.js";
import Brand from "../components/Brand.jsx";
import StudentNav from "../components/StudentNav.jsx"; // student side menu (2026-11-17)
import "./StaffDashboard.css";
import "../components/InClass.css";

// Lectures held in class (2026-11-16): the student types the 6-digit code shown on the board, or scans the QR code
// (which opens this page with ?c=123456 and checks in straight away).
export default function StudentCheckin() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const fromQr = (params.get("c") || "").replace(/\D/g, "").slice(0, 6);
  const [code, setCode] = useState(fromQr);
  const [open, setOpen] = useState(null);
  const [busy, setBusy] = useState(false);
  const [locating, setLocating] = useState(false);
  const [err, setErr] = useState("");
  const [done, setDone] = useState(null);
  const tried = useRef(false);
  const student = getStoredStudent();

  useEffect(() => {
    if (!student || !getStudentToken()) {
      try {
        sessionStorage.setItem("vt_checkin_back", `/student/checkin${fromQr ? `?c=${fromQr}` : ""}`);
      } catch {
        /* storage blocked */
      }
      navigate("/student/login");
      return;
    }
    inclassApi.open().then((r) => setOpen(r.lectures || [])).catch(() => setOpen([]));
    if (fromQr.length === 6 && !tried.current) {
      tried.current = true;
      send(fromQr);
    }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function send(c) {
    setErr("");
    setBusy(true);
    try {
      // Location check (some departments): send where the phone is when the lecture asks for it.
      let pos = null;
      const findMe = async () => {
        setLocating(true);
        const got = await locate();
        setLocating(false);
        if (!got.pos) throw new Error(`This lecture checks that you are in the room. ${locationHelp(got.why, "student")}`);
        return got.pos;
      };
      if (open?.some((l) => l.needsLocation)) pos = await findMe();
      let r;
      try {
        r = await inclassApi.checkin(c, pos);
      } catch (e1) {
        if (!e1.data?.needLocation || pos) throw e1;
        pos = await findMe();
        r = await inclassApi.checkin(c, pos);
      }
      setDone(r);
    } catch (e) {
      setErr(e.message);
    } finally {
      setLocating(false);
      setBusy(false);
    }
  }

  if (!student) return null;
  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{student.institutionName}</span>
          <span className="dash-exam-name mono">Check in</span>
        </div>
        <StudentNav />
      </header>
    <div className="ic-checkin-page">
      <div className="card builder-card ic-checkin">
        <span className="eyebrow">Check in to a lecture in class</span>
        {done ? (
          <div className="ic-done" role="status">
            <div className="ic-tick" aria-hidden="true">✓</div>
            <strong>{done.already ? "You were already checked in" : "You are checked in"}</strong>
            <p className="dash-sub" style={{ margin: 0 }}>
              {done.lecture.course.code}: {done.lecture.title}
              <br />
              {new Date(done.at).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}. This counts on your attendance for the course.
            </p>
            <Link className="btn" to="/student" style={{ textDecoration: "none" }}>Back to my portal</Link>
          </div>
        ) : (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              send(code);
            }}
          >
            <p className="dash-sub">Type the 6-digit code your lecturer is showing on the board. It changes every minute, so use the one showing now.</p>
            <input
              className="ic-code-input"
              inputMode="numeric"
              autoComplete="one-time-code"
              maxLength={7}
              value={code}
              onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder="000000"
              aria-label="Check-in code"
              autoFocus={!fromQr}
            />
            {err && <div className="error-box" role="alert">{err}</div>}
            <button className="btn primary" style={{ width: "100%", justifyContent: "center", marginTop: 10 }} disabled={busy || code.length !== 6}>
              {locating ? "Finding your location..." : busy ? "Checking..." : "Check in"}
            </button>
            {open && open.length > 0 && (
              <p className="dash-sub" style={{ marginTop: 12 }}>
                Taking check-ins now: {open.map((l) => `${l.course.code} ${l.title}${l.checkedIn ? " (you're in)" : ""}`).join(", ")}
              </p>
            )}
            {open?.some((l) => l.needsLocation) && <p className="dash-sub" style={{ marginTop: 8 }}>This lecture checks that you are in the room, so your phone will ask to share its location.</p>}
            {open && open.length === 0 && <p className="dash-sub" style={{ marginTop: 12 }}>None of your courses has a lecture taking check-ins right now.</p>}
            <Link to="/student" className="dash-sub">Back to my portal</Link>
          </form>
        )}
      </div>
    </div>
    </div>
  );
}
