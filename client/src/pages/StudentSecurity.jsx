import { useEffect, useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import PasswordInput from "../components/PasswordInput.jsx";
import { getStoredStudent, getStudentToken, setStudentSession, clearStudentSession } from "../lib/studentApi.js";
import { studentSecurityApi } from "../lib/studentSecurityApi.js";
import "./StaffDashboard.css";

// Student account security: change password, and sign out every other device.
export default function StudentSecurity() {
  const navigate = useNavigate();
  const student = getStoredStudent();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  useEffect(() => {
    if (!student || !getStudentToken()) navigate("/student/login");
  }, [student, navigate]);

  async function run(fn) {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      await fn();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const changePassword = (e) => {
    e.preventDefault();
    if (next !== again) return setError("The two new passwords do not match.");
    run(async () => {
      const { token } = await studentSecurityApi.changePassword(current, next);
      setStudentSession(token, student); // this device stays signed in
      setCurrent("");
      setNext("");
      setAgain("");
      setNotice("Your password was changed. Every other phone and computer signed in to your account has been signed out.");
    });
  };

  const signOutOthers = () =>
    run(async () => {
      const { token } = await studentSecurityApi.signOutEverywhere();
      setStudentSession(token, student);
      setNotice("Done. Every other phone and computer signed in to your account has been signed out. This device stays signed in.");
    });

  function signOut() {
    clearStudentSession();
    navigate("/student/login");
  }

  if (!student) return null;

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{student.institutionName}</span>
          <span className="dash-exam-name mono">{student.fullName} · {student.matricNumber}</span>
        </div>
        <div className="dash-header-right">
          <Link className="btn" to="/student" style={{ marginRight: 8, textDecoration: "none" }}>Back</Link>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <div style={{ maxWidth: 680, margin: "0 auto", padding: "20px 16px 60px", display: "flex", flexDirection: "column", gap: 14 }}>
        <span className="eyebrow">Account security</span>
        {error && <div className="error-box">{error}</div>}
        {notice && <p className="dash-notice">{notice}</p>}

        <form className="card builder-card" onSubmit={changePassword}>
          <h2 style={{ fontSize: 18 }}>Change password</h2>
          <p className="dash-sub">Use at least 8 characters. Changing it signs you out on your other devices.</p>
          <div className="field">
            <label htmlFor="cur-pw">Current password</label>
            <PasswordInput id="cur-pw" value={current} onChange={(e) => setCurrent(e.target.value)} autoComplete="current-password" />
          </div>
          <div className="field">
            <label htmlFor="new-pw">New password</label>
            <PasswordInput id="new-pw" value={next} onChange={(e) => setNext(e.target.value)} autoComplete="new-password" />
          </div>
          <div className="field">
            <label htmlFor="again-pw">New password again</label>
            <PasswordInput id="again-pw" value={again} onChange={(e) => setAgain(e.target.value)} autoComplete="new-password" />
          </div>
          <button className="btn primary" type="submit" disabled={busy || !current || next.length < 8 || !again}>
            {busy ? "Working…" : "Change password"}
          </button>
        </form>

        <div className="card builder-card">
          <h2 style={{ fontSize: 18 }}>Sign out everywhere</h2>
          <p className="dash-sub">
            Used a shared phone or computer, or lost a device? This signs your account out on every other device. You stay signed in here.
          </p>
          <button className="btn" onClick={signOutOthers} disabled={busy}>{busy ? "Working…" : "Sign out all other devices"}</button>
        </div>
      </div>
    </div>
  );
}
