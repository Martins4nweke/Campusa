import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "./Brand.jsx";
import { setRememberedStaffUniversity } from "./LoginLogo.jsx";
import { setSession } from "../lib/staffApi.js";
import { twoStepApi } from "../lib/twoStepApi.js";
import "../pages/Onboarding.css";

// Second half of staff sign-in, shown by StaffLogin.jsx once the password
// was right and the account has two-step sign-in turned on.
const REMEMBER_KEY = "varsitor_staff_remember";

export default function TwoStepLogin({ mfaToken, email, rememberMe, onBack }) {
  const navigate = useNavigate();
  const [code, setCode] = useState("");
  const [useRecovery, setUseRecovery] = useState(false);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    try {
      const { token, staff } = await twoStepApi.loginMfa(mfaToken, code);
      setSession(token, staff);
      if (rememberMe) localStorage.setItem(REMEMBER_KEY, JSON.stringify({ email }));
      else localStorage.removeItem(REMEMBER_KEY);
      setRememberedStaffUniversity(rememberMe && !staff.isPlatformAdmin ? staff.institutionShort || "" : "");
      navigate(staff.isPlatformAdmin ? "/platform-admin" : "/staff/courses");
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
        <h1>Two-step sign-in</h1>
        <p className="onboard-lede">
          {useRecovery
            ? "Enter one of your recovery codes. Each code works once."
            : "Open your authenticator app and enter the 6-digit code shown for Varsitor."}
        </p>

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="mfa-code">{useRecovery ? "Recovery code" : "6-digit code"}</label>
            <input
              id="mfa-code"
              value={code}
              onChange={(e) => setCode(e.target.value)}
              autoFocus
              autoComplete="one-time-code"
              inputMode={useRecovery ? "text" : "numeric"}
              placeholder={useRecovery ? "xxxxx-xxxxx" : "123456"}
              maxLength={useRecovery ? 16 : 7}
            />
          </div>
          <button className="btn primary login-submit" type="submit" disabled={loading || !code.trim()}>
            {loading ? "Checking…" : "Sign in"}
          </button>
        </form>

        <p className="login-alt">
          <button type="button" className="btn" onClick={() => { setUseRecovery(!useRecovery); setCode(""); setError(null); }}>
            {useRecovery ? "Use my authenticator app" : "Use a recovery code"}
          </button>{" "}
          <button type="button" className="btn" onClick={onBack}>Back</button>
        </p>
      </div>
    </div>
  );
}
