import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { examinerApi, setSession } from "../lib/examinerApi.js";
import "./Onboarding.css";

// Lecturer self-registration (see DECISIONS.md "Lecturer self-
// registration"). No admin-approval step — a successful signup logs the
// lecturer straight in, exactly like an existing seeded account.
export default function ExaminerRegister() {
  const navigate = useNavigate();
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { token, examiner } = await examinerApi.register(fullName, email, password);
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
        <span className="eyebrow">Lecturer registration</span>
        <h1 style={{ marginTop: 8 }}>Create your examiner account</h1>
        <p className="onboard-lede">
          Sign up with your institution email — you'll be matched to your institution automatically and can start
          right away, no approval step.
        </p>

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="fullName">Full name</label>
            <input
              id="fullName"
              type="text"
              value={fullName}
              onChange={(e) => setFullName(e.target.value)}
              autoComplete="name"
            />
          </div>
          <div className="field">
            <label htmlFor="email">Institution email</label>
            <input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="username"
              placeholder="you@dufuhs.edu.ng"
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Creating account…" : "Create account"}
            </button>
          </div>
        </form>

        <p className="onboard-lede" style={{ marginTop: 16 }}>
          Already have an account? <Link to="/examiner/login">Log in</Link>
        </p>
      </div>
    </div>
  );
}
