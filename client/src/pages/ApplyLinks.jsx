import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import { applicantApi, setApplicantSession } from "../lib/applicantApi.js";
import "./Onboarding.css";
import PasswordInput from "../components/PasswordInput.jsx";

// Email-link landing pages for the admission portal (2026-09-29):
// /apply/verify/:token (confirm email) and /apply/reset/:token (new
// password). Both send the applicant back to their university's portal.

export function ApplyVerifyEmail() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [state, setState] = useState({ status: "working" });

  useEffect(() => {
    applicantApi
      .verifyEmail(token)
      .then((res) => setState({ status: "done", short: res.institutionShort }))
      .catch((err) => setState({ status: "error", message: err.message }));
  }, [token]);

  return (
    <div className="onboard-shell">
      <div className="card onboard-card">
        <span className="eyebrow">Admission portal</span>
        <h1 style={{ marginTop: 8 }}>
          {state.status === "working" ? "Confirming your email…" : state.status === "done" ? "Email confirmed" : "Link not valid"}
        </h1>
        {state.status === "done" && (
          <>
            <p className="onboard-lede">Thank you — you can now submit your application.</p>
            {state.short && (
              <button className="btn primary" onClick={() => navigate(`/apply/${state.short}`)}>Go to my application</button>
            )}
          </>
        )}
        {state.status === "error" && <div className="error-box">{state.message}</div>}
      </div>
    </div>
  );
}

export function ApplyResetPassword() {
  const { token } = useParams();
  const navigate = useNavigate();
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await applicantApi.resetPassword(token, password);
      setApplicantSession(res.token, res.institutionShort);
      navigate(`/apply/${res.institutionShort}`);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="onboard-shell">
      <div className="card onboard-card">
        <span className="eyebrow">Admission portal</span>
        <h1 style={{ marginTop: 8 }}>Choose a new password</h1>
        {error && <div className="error-box">{error}</div>}
        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="np">New password (at least 8 characters)</label>
            <PasswordInput id="np" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required />
          </div>
          <button className="btn primary" type="submit" disabled={busy}>{busy ? "Saving…" : "Save and sign in"}</button>
        </form>
      </div>
    </div>
  );
}
