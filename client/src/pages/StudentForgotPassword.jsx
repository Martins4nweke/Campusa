import { useState } from "react";
import { Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { studentApi } from "../lib/studentApi.js";
import "./Onboarding.css";

// See DECISIONS.md "Forgot password: staff + student portal". Same
// institutionShortName + matricNumber identity as login (students don't
// use email to sign in) — the email, if any, only matters as the
// delivery address for the reset link itself.
export default function StudentForgotPassword() {
  const [institutionShortName, setInstitutionShortName] = useState("");
  const [matricNumber, setMatricNumber] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!institutionShortName.trim() || !matricNumber.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await studentApi.forgotPassword(institutionShortName.trim(), matricNumber.trim());
      setSent(true);
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="onboard-shell">
      <Brand size={26} showLastLogo />
      <div className="card onboard-card">
        <span className="eyebrow">Student portal</span>
        <h1 style={{ marginTop: 8 }}>Reset your password</h1>

        {sent ? (
          <>
            <p className="onboard-lede" style={{ marginTop: 14 }}>
              If we have an email on file for that matric number, we've sent a password reset link
              to it. Check your inbox (and spam folder) — the link expires in 1 hour. No email on
              file, or never registered a portal password? Contact your lecturer.
            </p>
            <p className="onboard-lede">
              <Link to="/student/login">Back to sign in</Link>
            </p>
          </>
        ) : (
          <>
            <p className="onboard-lede">
              Enter your institution and matric number and, if you have an email on file, we'll
              send you a reset link.
            </p>

            {error && <div className="error-box">{error}</div>}

            <form onSubmit={onSubmit}>
              <div className="field">
                <label htmlFor="inst">Institution short name</label>
                <input
                  id="inst"
                  value={institutionShortName}
                  onChange={(e) => setInstitutionShortName(e.target.value.toUpperCase())}
                  placeholder="e.g. DUFUHS"
                  autoComplete="off"
                />
              </div>
              <div className="field">
                <label htmlFor="matric">Matric number</label>
                <input
                  id="matric"
                  value={matricNumber}
                  onChange={(e) => setMatricNumber(e.target.value.toUpperCase())}
                  placeholder="e.g. DUFUHS/MED/21/0142"
                  autoComplete="off"
                />
              </div>
              <div className="actions">
                <button className="btn primary" type="submit" disabled={loading}>
                  {loading ? "Sending…" : "Send reset link"}
                </button>
              </div>
            </form>

            <p className="onboard-lede" style={{ marginTop: 16 }}>
              <Link to="/student/login">Back to sign in</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
