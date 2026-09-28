import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import "./Onboarding.css";

export default function Join() {
  const navigate = useNavigate();
  // /j/:linkedCode is the link a staff member copies or emails to their
  // roster (see ExamBuilder's "Share with students" card) — it locks
  // the exam code so the student only has to type their matric number,
  // instead of also having to get the code right by hand. The plain
  // /join route (no code in the URL — see DECISIONS.md "Varsitor rename
  // + homepage", this used to live at "/" before there was a real
  // homepage) still takes a typed code, as a fallback for when the link
  // wasn't received.
  const { linkedCode } = useParams();
  const [code, setCode] = useState(linkedCode ? linkedCode.toUpperCase() : "");
  const [matricNumber, setMatricNumber] = useState("");
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!code.trim() || !matricNumber.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { session } = await api.join(code, matricNumber);
      // Rejoining after already finishing goes straight to the summary,
      // not back through camera/screen checks and consent for an exam
      // that's already over.
      if (session.status === "submitted" || session.status === "auto_submitted") {
        navigate(`/session/${session.id}/submitted`);
      } else if (session.started_at) {
        navigate(`/session/${session.id}/exam`);
      } else {
        navigate(`/session/${session.id}/device-check`);
      }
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
        <span className="eyebrow">{linkedCode ? "Join via staff link" : "Join an exam"}</span>
        <h1 style={{ marginTop: 8 }}>
          {linkedCode ? "Enter your matric number to continue" : "Enter your exam code"}
        </h1>
        <p className="onboard-lede">
          You must be on the exam roster to join — your invigilator can check if your matric
          number isn't recognized.
        </p>

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="code">Exam code</label>
            <input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. PHY204"
              autoComplete="off"
              readOnly={!!linkedCode}
              style={linkedCode ? { background: "var(--surface-2)", color: "var(--ink-soft)" } : undefined}
            />
          </div>
          <div className="field">
            <label htmlFor="matric">Matric number</label>
            <input
              id="matric"
              value={matricNumber}
              onChange={(e) => setMatricNumber(e.target.value.toUpperCase())}
              placeholder="e.g. DUFUHS/MED/21/0142"
              autoComplete="off"
            />
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Joining…" : "Continue"}
            </button>
          </div>
        </form>

        <p className="onboard-lede" style={{ marginTop: 14 }}>
          Want to see your grades or past lecture notes? <a href="/student/login">Sign in to the student portal</a>.
        </p>
      </div>
    </div>
  );
}
