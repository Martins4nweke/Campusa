import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import LoginBackdrop from "../components/LoginBackdrop.jsx";
import LoginLogo, { universityFromLink, departmentFromLink, rememberedStaffUniversity, setRememberedStaffUniversity } from "../components/LoginLogo.jsx";
import { staffApi, setSession } from "../lib/staffApi.js";
import TwoStepLogin from "../components/TwoStepLogin.jsx";
import "./Onboarding.css";
import PasswordInput from "../components/PasswordInput.jsx";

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
  // Two-step sign-in: after the password, the code step (components/TwoStepLogin.jsx).
  const [mfaToken, setMfaToken] = useState(null);
  // Whose logo to show: the university's own login link (?u=), else the
  // university remembered with "Remember my email" on this device.
  const university = universityFromLink() || (remembered ? rememberedStaffUniversity() : "");

  async function onSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const res = await staffApi.login(email, password);
      if (res.mfaRequired) { setMfaToken(res.mfaToken); return; }
      const { token, staff } = res;
      setSession(token, staff);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, JSON.stringify({ email }));
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
      // The platform admin belongs to no university: never remember one.
      setRememberedStaffUniversity(rememberMe && !staff.isPlatformAdmin ? staff.institutionShort || "" : "");
      // Platform Admin is an independent, cross-institution business
      // role (see DECISIONS.md "Platform admin login redirect") — it
      // should never land on one institution's monitoring dashboard,
      // even though staff.institution_id being NOT NULL means the
      // account row itself is technically tied to one institution's FK.
      // PlatformAdmin.jsx is already built with its own header and no
      // StaffNav for exactly this reason; this is the missing other
      // half — routing straight there instead of through /staff.
      navigate(staff.isPlatformAdmin ? "/platform-admin" : "/staff/overview");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  if (mfaToken) {
    return <TwoStepLogin mfaToken={mfaToken} email={email} rememberMe={rememberMe} onBack={() => { setMfaToken(null); setPassword(""); }} />;
  }

  return (
    <div className="onboard-shell login-shell">
      <LoginBackdrop />
      <Brand size={22} />
      <div className="card onboard-card login-card login-card-match">
        {/* University logo: from the link, the remembered university, or
            the email domain as it is typed (LoginLogo.jsx). */}
        <LoginLogo short={university} email={email} dept={departmentFromLink()} />
        <h1>Staff sign in</h1>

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
              placeholder="you@university.edu.ng"
            />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <PasswordInput
              id="password"
             
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="current-password"
            />
          </div>
          <div className="login-row">
            <label className="login-remember">
              <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
              Remember me
            </label>
            <Link to="/staff/forgot-password">Forgot password?</Link>
          </div>
          <button className="btn primary login-submit" type="submit" disabled={loading}>
            {loading ? "Signing in…" : "Sign in"}
          </button>
        </form>

        <p className="login-alt">
          New lecturer? <Link to="/staff/register">Sign up</Link>
        </p>
      </div>
    </div>
  );
}
