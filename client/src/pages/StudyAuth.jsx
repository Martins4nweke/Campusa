import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import PasswordInput from "../components/PasswordInput.jsx";
import { studyApi, setStudySession } from "../lib/studyApi.js";
import "./Onboarding.css";

// Ossevia Study: sign in, create an account (email confirmed with a 6-digit code), or reset a forgotten password.
// mode: login | signup | verify (enter the emailed code) | forgot (ask for a reset code) | reset (code + new password)
export default function StudyAuth() {
  const navigate = useNavigate();
  // The study page sends people here with ?next=/research (and may ask for the sign-up form with a lecturer account).
  const params = new URLSearchParams(window.location.search);
  const nextPath = ["/research", "/research/team"].includes(params.get("next")) ? params.get("next") : "/study";
  const [mode, setMode] = useState(params.get("mode") === "signup" ? "signup" : "login");
  const [fullName, setFullName] = useState("");
  const [country, setCountry] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState(params.get("role") === "lecturer" ? "lecturer" : "student");
  const [code, setCode] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);

  // The free server sleeps when idle. Knocking on it as the page opens wakes it while the person types.
  useEffect(() => {
    fetch(`${import.meta.env.VITE_API_URL || "/api"}/health`).catch(() => {});
  }, []);

  const go = (m) => {
    setMode(m);
    setError(null);
    setNotice(null);
    setCode("");
  };
  const finish = (r) => {
    setStudySession(r.token, r.user);
    navigate(nextPath);
  };

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      if (mode === "login") {
        finish(await studyApi.login(email, password));
      } else if (mode === "signup") {
        await studyApi.signup({ fullName, email, password, role, country: country.trim() });
        setNotice(`We sent a 6-digit code to ${email.trim().toLowerCase()}.`);
        setMode("verify");
      } else if (mode === "verify") {
        finish(await studyApi.verify(email, code));
      } else if (mode === "forgot") {
        await studyApi.forgot(email);
        setNotice("If that email has an account, we sent it a 6-digit code.");
        setPassword("");
        setMode("reset");
      } else if (mode === "reset") {
        finish(await studyApi.reset(email, code, password));
      }
    } catch (err) {
      if (err.needsCode) {
        setNotice(err.message);
        setMode("verify");
      } else setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function resend() {
    setBusy(true);
    setError(null);
    try {
      await (mode === "reset" ? studyApi.forgot(email) : studyApi.resend(email));
      setNotice("If that email can receive a code, a new one is on its way.");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const title = { login: "Sign in", signup: "Create account", verify: "Confirm", forgot: "Send code", reset: "Set new password" }[mode];
  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form className="card" onSubmit={submit} style={{ width: "100%", maxWidth: 400, padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "var(--serif)", fontSize: 26, margin: 0 }}>Ossevia</h1>
          <p className="dash-sub" style={{ margin: "4px 0 0" }}>Study with your own notes beside a 3D lab. 14 days free.</p>
        </div>

        {mode === "signup" && (
          <>
            <div className="field">
              <label htmlFor="sn">Full name</label>
              <input id="sn" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required />
            </div>
            <div className="field">
              <label htmlFor="sc">Country</label>
              <select id="sc" value={country} onChange={(e) => setCountry(e.target.value)} required>
                <option value="" disabled>
                  Choose your country
                </option>
                <option value="Nigeria">Nigeria</option>
                <option value="South Africa">South Africa</option>
              </select>
              <small className="dash-sub">Ossevia is available in Nigeria and South Africa for now. The team can see your name, email, country and when you last signed in. Your notes and what you study stay private.</small>
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className={"btn" + (role === "student" ? " primary" : "")} onClick={() => setRole("student")}>I am a student</button>
              <button type="button" className={"btn" + (role === "lecturer" ? " primary" : "")} onClick={() => setRole("lecturer")}>I am a lecturer</button>
            </div>
          </>
        )}

        <div className="field">
          <label htmlFor="se">Email</label>
          <input id="se" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required readOnly={mode === "verify"} />
        </div>

        {(mode === "verify" || mode === "reset") && (
          <div className="field">
            <label htmlFor="sc">6-digit code from your email</label>
            <input id="sc" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))} inputMode="numeric" autoComplete="one-time-code" required />
          </div>
        )}

        {(mode === "login" || mode === "signup" || mode === "reset") && (
          <div className="field">
            <label htmlFor="sp">{mode === "reset" ? "New password" : "Password"}</label>
            <PasswordInput id="sp" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "login" ? undefined : 8} />
          </div>
        )}

        {notice && <p className="dash-notice" style={{ margin: 0 }}>{notice}</p>}
        {error && <div className="error-box">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Please wait..." : title}</button>

        {(mode === "verify" || mode === "reset") && (
          <button type="button" className="btn" onClick={resend} disabled={busy}>Send a new code</button>
        )}
        {mode === "login" && (
          <>
            <button type="button" className="btn" onClick={() => go("signup")}>New here? Create an account</button>
            <button type="button" className="btn" onClick={() => go("forgot")}>Forgot password?</button>
          </>
        )}
        {mode !== "login" && (
          <button type="button" className="btn" onClick={() => go("login")}>Back to sign in</button>
        )}
      </form>
    </div>
  );
}
