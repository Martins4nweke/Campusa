import { useState } from "react";
import { useNavigate, Link, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import LoginLogo from "../components/LoginLogo.jsx";
import { staffApi, setSession } from "../lib/staffApi.js";
import "./Onboarding.css";
import PasswordInput from "../components/PasswordInput.jsx";

// Lecturer self-registration (see DECISIONS.md "Lecturer self-
// registration"). No admin-approval step — a successful signup logs the
// lecturer straight in, exactly like an existing seeded account.
export default function StaffRegister() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const departmentCode = params.get("d") || "";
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
      const { token, staff } = await staffApi.register(fullName, email, password, departmentCode);
      setSession(token, staff);
      navigate("/staff/courses");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="onboard-shell login-shell">
      <Brand size={22} />
      <div className="card onboard-card login-card">
        <LoginLogo email={email} />
        <h1>Staff sign up</h1>
        <p className="login-note">Use your institution email — you're matched to your university automatically.</p>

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
            <PasswordInput
              id="password"
             
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="new-password"
              minLength={8}
            />
          </div>
          <button className="btn primary login-submit" type="submit" disabled={loading}>
            {loading ? "Signing up…" : "Sign up"}
          </button>
        </form>

        <p className="login-alt">
          Already have an account? <Link to="/staff/login">Sign in</Link>
        </p>
      </div>
    </div>
  );
}
