import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { examinerApi, setSession } from "../lib/examinerApi.js";
import "./Onboarding.css";

export default function ExaminerLogin() {
  const navigate = useNavigate();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { token, examiner } = await examinerApi.login(email, password);
      setSession(token, examiner);
      navigate("/examiner");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="onboard-shell">
      <Brand size={26} />
      <div className="card onboard-card">
        <span className="eyebrow">Invigilator sign in</span>
        <h1 style={{ marginTop: 8 }}>Examiner dashboard</h1>
        <p className="onboard-lede">Sign in with your institution email to monitor a live exam.</p>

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
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </div>
        </form>

        <p className="onboard-lede" style={{ marginTop: 16 }}>
          New lecturer? <Link to="/examiner/register">Register</Link>
        </p>
      </div>
    </div>
  );
}
