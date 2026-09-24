import { useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { studentApi, setStudentSession } from "../lib/studentApi.js";
import "./Onboarding.css";

// Student portal login/register — separate from the code+matric "join a
// specific exam/lecture" flow (Join.jsx / LectureJoin.jsx), which stays
// exactly as it was for anyone who doesn't want an account. Registering
// here only works for a matric number that already appears on a course
// roster at the named institution (see routes/studentAuth.js) — this
// isn't a general signup, it's claiming the student record that
// already describes you.
export default function StudentLogin() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login"); // login | register
  const [institutionShortName, setInstitutionShortName] = useState("");
  const [matricNumber, setMatricNumber] = useState("");
  const [password, setPassword] = useState("");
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
      navigate("/student");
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
        <span className="eyebrow">Student portal</span>
        <h1 style={{ marginTop: 8 }}>{mode === "login" ? "Sign in" : "Create your account"}</h1>
        <p className="onboard-lede">
          {mode === "login"
            ? "See your courses, lecture notes, open CA/exams, and grades."
            : "You must already be on a course roster at your institution to register."}
        </p>

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="inst">Institution short name</label>
            <input id="inst" value={institutionShortName} onChange={(e) => setInstitutionShortName(e.target.value.toUpperCase())} placeholder="e.g. DUFUHS" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="matric">Matric number</label>
            <input id="matric" value={matricNumber} onChange={(e) => setMatricNumber(e.target.value.toUpperCase())} placeholder="e.g. DUFUHS/MED/21/0142" autoComplete="off" />
          </div>
          <div className="field">
            <label htmlFor="password">Password</label>
            <input id="password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Please wait…" : mode === "login" ? "Sign in" : "Register"}
            </button>
          </div>
        </form>

        <p className="onboard-lede" style={{ marginTop: 14 }}>
          {mode === "login" ? (
            <>Not registered yet? <button className="btn" type="button" onClick={() => setMode("register")}>Create an account</button></>
          ) : (
            <>Already registered? <button className="btn" type="button" onClick={() => setMode("login")}>Sign in</button></>
          )}
        </p>
      </div>
    </div>
  );
}
