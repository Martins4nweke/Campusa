import { useState } from "react";
import { useNavigate, useParams, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { studentApi, setStudentSession } from "../lib/studentApi.js";
import "./Onboarding.css";
import PasswordInput from "../components/PasswordInput.jsx";

const MIN_PASSWORD_LENGTH = 8;

// See DECISIONS.md "Forgot password: staff + student portal" — mirrors
// StaffResetPassword.jsx exactly, on the student token/session instead.
export default function StudentResetPassword() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!password || !confirm) return;
    if (password !== confirm) {
      setError("Passwords don't match.");
      return;
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      setError(`Password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { token: sessionToken, student } = await studentApi.resetPassword(token, password);
      setStudentSession(sessionToken, student);
      navigate("/student");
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
        <h1 style={{ marginTop: 8 }}>Set a new password</h1>
        <p className="onboard-lede">Choose a new password for your student portal account.</p>

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="password">New password</label>
            <PasswordInput
              id="password"
             
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div className="field">
            <label htmlFor="confirm">Confirm password</label>
            <PasswordInput
              id="confirm"
             
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              autoComplete="new-password"
            />
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Saving…" : "Set new password"}
            </button>
          </div>
        </form>

        <p className="onboard-lede" style={{ marginTop: 16 }}>
          <Link to="/student/login">Back to sign in</Link>
        </p>
      </div>
    </div>
  );
}
