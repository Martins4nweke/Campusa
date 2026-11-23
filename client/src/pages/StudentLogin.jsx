import { useState } from "react";
import StandingFields from "../components/StandingFields.jsx";
import { useNavigate, Link } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import LoginBackdrop from "../components/LoginBackdrop.jsx";
import LoginLogo, { universityFromLink } from "../components/LoginLogo.jsx";
import { studentApi, setStudentSession } from "../lib/studentApi.js";
import "./Onboarding.css";
import PasswordInput from "../components/PasswordInput.jsx";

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
  // Sign-up is two steps: 1) matric number -> we email a one-time code,
  // 2) code + chosen password.
  const [signupStep, setSignupStep] = useState("start"); // start | details
  const [needsCode, setNeedsCode] = useState(true);
  const [emailHint, setEmailHint] = useState("");
  const [code, setCode] = useState("");
  const [surname, setSurname] = useState("");
  const [otherNames, setOtherNames] = useState("");
  const [level, setLevel] = useState("");
  const [stage, setStage] = useState("");
  const [programmeId, setProgrammeId] = useState("");
  const [standing, setStanding] = useState(null); // what the server already knows: { staffSet, examName, examFirst, examLast }
  const [rememberMe, setRememberMe] = useState(!!remembered);
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function sendCode() {
    setLoading(true);
    setError(null);
    try {
      const r = await studentApi.sendSignupCode(institutionShortName, matricNumber);
      setNeedsCode(!!r.needsCode);
      setEmailHint(r.emailHint || "");
      setStanding(r.standing || null);
      if (r.standing?.programmes?.length === 1) setProgrammeId(r.standing.programmes[0].id);
      setSignupStep("details");
    } catch (err) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function switchMode(next) {
    setMode(next);
    setSignupStep("start");
    setCode("");
    setPassword("");
    setError(null);
  }

  async function onSubmit(e) {
    e.preventDefault();
    if (!institutionShortName.trim() || !matricNumber.trim()) return;
    if (mode === "register" && signupStep === "start") {
      await sendCode();
      return;
    }
    if (!password) return;
    if (mode === "register" && (surname.trim().length < 2 || otherNames.trim().length < 2)) {
      setError("Type your surname, then your other names.");
      return;
    }
    if (mode === "register" && !level) {
      setError("Choose your level of study.");
      return;
    }
    // Compulsory: the programme decides the department, courses and exam numbers.
    if (mode === "register" && (standing?.programmes?.length || 0) > 0 && !programmeId) {
      setError("Choose your programme.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const { token, student } = mode === "login"
        ? await studentApi.login(institutionShortName, matricNumber, password)
        : await studentApi.register(institutionShortName, matricNumber, password, needsCode ? code : undefined, Number(level), stage ? Number(stage) : undefined, surname, otherNames, programmeId);
      setStudentSession(token, student);
      if (rememberMe) {
        localStorage.setItem(REMEMBER_KEY, JSON.stringify({ institutionShortName, matricNumber }));
      } else {
        localStorage.removeItem(REMEMBER_KEY);
      }
      // A student who scanned a check-in QR code while signed out goes back to check in (lectures held in class).
      let back = null;
      try {
        back = sessionStorage.getItem("vt_checkin_back");
        sessionStorage.removeItem("vt_checkin_back");
      } catch {
        /* storage blocked */
      }
      navigate(back && back.startsWith("/student/checkin") ? back : "/student/home");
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
          <p className="login-note">
            {signupStep === "start"
              ? "Enter your institution and matric number. We'll email a one-time code to the address your institution has on file."
              : needsCode
              ? `We sent a 6-digit code to ${emailHint}. Enter it and choose a password. It expires in 15 minutes.`
              : "Choose a password to finish creating your account."}
          </p>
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
          {mode === "register" && signupStep === "details" && needsCode && (
            <div className="field">
              <label htmlFor="code">One-time code</label>
              <input id="code" inputMode="numeric" maxLength={6} value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} placeholder="6 digits" autoComplete="one-time-code" />
            </div>
          )}
          {(mode === "login" || signupStep === "details") && (
            <div className="field">
              <label htmlFor="password">{mode === "login" ? "Password" : "Choose a password"}</label>
              <PasswordInput id="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete={mode === "login" ? "current-password" : "new-password"} />
            </div>
          )}
          {mode === "register" && signupStep === "details" && (
            <>
              <div className="field">
                <label htmlFor="surname">Surname</label>
                <input id="surname" value={surname} onChange={(e) => setSurname(e.target.value)} autoComplete="family-name" />
              </div>
              <div className="field">
                <label htmlFor="othernames">Other names</label>
                <input id="othernames" value={otherNames} onChange={(e) => setOtherNames(e.target.value)} autoComplete="given-name" />
              </div>
            </>
          )}
          {mode === "register" && signupStep === "details" && (
            <StandingFields level={level} stage={stage} onLevel={setLevel} onStage={setStage} idPrefix="reg"
              programmes={standing?.programmes || []} programmeId={programmeId} onProgramme={(id) => { setProgrammeId(id); setStage(""); }}
              range={(() => { const p = (standing?.programmes || []).find((x) => x.id === programmeId); return p ? { first: p.examFirst, last: p.examLast, examName: p.examName } : { first: standing?.examFirst, last: standing?.examLast, examName: standing?.examName }; })()} />
          )}
          {mode === "login" && (
            <div className="login-row">
              <label className="login-remember">
                <input type="checkbox" checked={rememberMe} onChange={(e) => setRememberMe(e.target.checked)} />
                Remember me
              </label>
              <Link to="/student/forgot-password">Forgot password?</Link>
            </div>
          )}
          <button className="btn primary login-submit" type="submit" disabled={loading || (mode === "register" && signupStep === "details" && (standing?.programmes?.length || 0) > 0 && !programmeId)}>
            {loading ? "Please wait…" : mode === "login" ? "Sign in" : signupStep === "start" ? "Email me a code" : "Create account"}
          </button>
          {mode === "register" && signupStep === "details" && (
            <p className="login-alt" style={{ marginTop: 8 }}>
              <button className="login-link" type="button" onClick={sendCode} disabled={loading}>Resend code</button>
              {" · "}
              <button className="login-link" type="button" onClick={() => { setSignupStep("start"); setCode(""); setError(null); }}>Change matric number</button>
            </p>
          )}
        </form>

        <p className="login-alt">
          {mode === "login" ? (
            <>Not registered yet? <button className="login-link" type="button" onClick={() => switchMode("register")}>Sign up</button></>
          ) : (
            <>Already have an account? <button className="login-link" type="button" onClick={() => switchMode("login")}>Sign in</button></>
          )}
        </p>
      </div>
    </div>
  );
}
