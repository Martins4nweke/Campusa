import { useState } from "react";
import { Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { staffApi } from "../lib/staffApi.js";
import "./Onboarding.css";

// See DECISIONS.md "Forgot password: staff + student portal". The
// server always responds with the same generic message whether or not
// the email matched an account (so this page can't reveal which staff
// emails exist either) — `sent` just switches the form for a
// confirmation message, it isn't "email definitely went out."
export default function StaffForgotPassword() {
  const [email, setEmail] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!email.trim()) return;
    setLoading(true);
    setError(null);
    try {
      await staffApi.forgotPassword(email.trim());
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
        <span className="eyebrow">Staff sign in</span>
        <h1 style={{ marginTop: 8 }}>Reset your password</h1>

        {sent ? (
          <>
            <p className="onboard-lede" style={{ marginTop: 14 }}>
              If that email has a Varsitor staff account, we've sent a password reset link to it.
              Check your inbox (and spam folder) — the link expires in 1 hour.
            </p>
            <p className="onboard-lede">
              <Link to="/staff/login">Back to sign in</Link>
            </p>
          </>
        ) : (
          <>
            <p className="onboard-lede">Enter your institution email and we'll send you a reset link.</p>

            {error && <div className="error-box">{error}</div>}

            <form onSubmit={onSubmit}>
              <div className="field">
                <label htmlFor="email">Email</label>
                <input
                  id="email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  autoComplete="username"
                />
              </div>
              <div className="actions">
                <button className="btn primary" type="submit" disabled={loading}>
                  {loading ? "Sending…" : "Send reset link"}
                </button>
              </div>
            </form>

            <p className="onboard-lede" style={{ marginTop: 16 }}>
              <Link to="/staff/login">Back to sign in</Link>
            </p>
          </>
        )}
      </div>
    </div>
  );
}
