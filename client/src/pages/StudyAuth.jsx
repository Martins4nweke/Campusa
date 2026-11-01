import { useState } from "react";
import { useNavigate } from "react-router-dom";
import PasswordInput from "../components/PasswordInput.jsx";
import { studyApi, setStudySession } from "../lib/studyApi.js";
import "./Onboarding.css";

// MedVR Study: sign in or create an account (email + password; choose student or lecturer).
export default function StudyAuth() {
  const navigate = useNavigate();
  const [mode, setMode] = useState("login"); // login | signup
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState("student");
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = mode === "login" ? await studyApi.login(email, password) : await studyApi.signup({ fullName, email, password, role });
      setStudySession(r.token, r.user);
      navigate("/study");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ minHeight: "100vh", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <form className="card" onSubmit={submit} style={{ width: "100%", maxWidth: 400, padding: 22, display: "flex", flexDirection: "column", gap: 12 }}>
        <div>
          <h1 style={{ fontFamily: "var(--serif)", fontSize: 26, margin: 0 }}>MedVR Study</h1>
          <p className="dash-sub" style={{ margin: "4px 0 0" }}>Study anatomy and physiotherapy with your own notes beside a 3D lab. 14 days free.</p>
        </div>
        {mode === "signup" && (
          <>
            <div className="field">
              <label htmlFor="sn">Full name</label>
              <input id="sn" value={fullName} onChange={(e) => setFullName(e.target.value)} autoComplete="name" required />
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <button type="button" className={"btn" + (role === "student" ? " primary" : "")} onClick={() => setRole("student")}>I am a student</button>
              <button type="button" className={"btn" + (role === "lecturer" ? " primary" : "")} onClick={() => setRole("lecturer")}>I am a lecturer</button>
            </div>
          </>
        )}
        <div className="field">
          <label htmlFor="se">Email</label>
          <input id="se" type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="username" required />
        </div>
        <div className="field">
          <label htmlFor="sp">Password</label>
          <PasswordInput id="sp" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} required minLength={mode === "signup" ? 8 : undefined} />
        </div>
        {error && <div className="error-box">{error}</div>}
        <button className="btn primary" type="submit" disabled={busy}>{busy ? "Please wait..." : mode === "login" ? "Sign in" : "Create account"}</button>
        <button type="button" className="btn" onClick={() => { setMode(mode === "login" ? "signup" : "login"); setError(null); }}>
          {mode === "login" ? "New here? Create an account" : "I already have an account"}
        </button>
      </form>
    </div>
  );
}
