import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { staffApi, setSession } from "../lib/staffApi.js";
import "./Onboarding.css";

// "Remember me" (see DECISIONS.md "Remember me: identifiers only, never
// the password") — same reasoning as StudentLogin.jsx's version: only
// the email is kept, never the password, which is left to the
// browser's own native password manager instead.
const REMEMBER_KEY = "varsitor_staff_remember";

function loadRemembered() {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

export default function StaffLogin() {
  const navigate = useNavigate();
  const remembered = loadRemembered();
  const [email, setEmail] = useState(remembered?.email || "");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(!!remembered);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { token, staff } = await staffApi.login(email, password);
      setSession(token, staff);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, JSON.stringify({ email }));
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
      // Platform Admin is an independent, cross-institution business
      // role (see DECISIONS.md "Platform admin login redirect") — it
      // should never land on one institution's monitoring dashboard,
      // even though staff.institution_id being NOT NULL means the
      // account row itself is technically tied to one institution's FK.
      // PlatformAdmin.jsx is already built with its own header and no
      // StaffNav for exactly this reason; this is the missing other
      // half — routing straight there instead of through /staff.
      navigate(staff.isPlatformAdmin ? "/platform-admin" : "/staff");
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
        <span className="eyebrow">Invigilator sign in</span>
        <h1 style={{ marginTop: 8 }}>Staff dashboard</h1>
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
          <label style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, color: "var(--ink-soft)", marginBottom: 16 }}>
            <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
            Remember my email on this device
          </label>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Signing in…" : "Sign in"}
            </button>
          </div>
        </form>

        <p className="onboard-lede" style={{ marginTop: 16 }}>
          <Link to="/staff/forgot-password">Forgot password?</Link>
        </p>
        <p className="onboard-lede">
          New lecturer? <Link to="/staff/register">Register</Link>
        </p>
      </div>
    </div>
  );
}
