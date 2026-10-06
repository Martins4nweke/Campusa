import { useState } from "react";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import LoginBackdrop from "../components/LoginBackdrop.jsx";
import LoginLogo, { universityFromLink } from "../components/LoginLogo.jsx";
import { studentApi, setStudentSession } from "../lib/studentApi.js";
import "./Onboarding.css";

// "Remember me" (see DECISIONS.md "Remember me: identifiers only, never
// the password") — deliberately stores only the non-secret identifiers
// (institution + matric number), never the password itself. The
// password is left to the BROWSER's own native password manager
// (autoComplete="username"/"current-password" below is what lets that
// offer work correctly), rather than us keeping a second, plaintext
// copy of it in localStorage where any script on the page — or anyone
// at a shared computer opening dev tools — could read it straight out.
const REMEMBER_KEY = "varsitor_student_remember";

function loadRemembered() {
  try {
    const raw = localStorage.getItem(REMEMBER_KEY);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

// Student portal login/register — separate from the code+matric "join a
// specific exam/lecture" flow (Join.jsx / LectureJoin.jsx), which stays
// exactly as it was for anyone who doesn't want an account. Registering
// here only works for a matric number that already appears on a course
// roster at the named institution (see routes/studentAuth.js) — this
// isn't a general signup, it's claiming the student record that
// already describes you.
export default function StudentLogin() {
  const navigate = useNavigate();
  const remembered = loadRemembered();
  const [mode, setMode] = useState("login"); // login | register
  const [institutionShortName, setInstitutionShortName] = useState(remembered?.institutionShortName || universityFromLink());
  const [matricNumber, setMatricNumber] = useState(remembered?.matricNumber || "");
  const [password, setPassword] = useState("");
  const [rememberMe, setRememberMe] = useState(!!remembered);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!institutionShortName.trim() || !matricNumber.trim() || !password) return;
    setLoading(true);
    setError(null);
    try {
      const fn = mode === "login" ? studentApi.login : studentApi.register;
      const { token, student } = await fn(institutionShortName, matricNumber, password);
      setStudentSession(token, student);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, JSON.stringify({ institutionShortName, matricNumber }));
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
      navigate("/student");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="onboard-shell login-shell">
      <LoginBackdrop />
      <Brand size={22} />
      <div className="card onboard-card login-card">
        <LoginLogo short={institutionShortName} />
        <h1>{mode === "login" ? "Student sign in" : "Student sign up"}</h1>
        {mode === "register" && (
          <p className="login-note">You must already be on a course roster at your institution to sign up.</p>
        )}

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="inst">Institution short name</label>
            <input id="inst" value={institutionShortName} onChange={(e) => setInstitutionShortName(e.target.value.toUpperCase())} placeholder="e.g. DUFUHS" autoComplete="organization" />
          </div>
          <div className="field">
            <label htmlFor="matric">Matric number</label>
            <input id="matric" value={matricNumber} onChange={(e) => setMatricNumber(e.target.value.toUpperCase())} placeholder="e.g. DUFUHS/MED/21/0142" autoComplete="username" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </div>
          {mode === "login" && (
            <div className="login-row">
              <label className="login-remember">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                Remember me
              </label>
              <Link to="/student/forgot-password">Forgot password?</Link>
            </div>
          )}
          <button className="btn primary login-submit" type="submit" disabled={loading}>
            {loading ? "Please wait…" : mode === "login" ? "Sign in" : "Sign up"}
          </button>
        </form>

        <p className="login-alt">
          {mode === "login" ? (
            <>Not registered yet? <button className="login-link" type="button" onClick={() => setMode("register")}>Sign up</button></>
          ) : (
            <>Already have an account? <button className="login-link" type="button" onClick={() => setMode("login")}>Sign in</button></>
          )}
        </p>
      </div>
    </div>
  );
}
