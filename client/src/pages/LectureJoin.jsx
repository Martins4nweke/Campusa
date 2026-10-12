import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { lectureApi } from "../lib/lectureApi.js";
import "./Onboarding.css";

// Mirrors Join.jsx exactly, one level up for Classroom — a lecture code
// instead of an exam code, landing on the watch page instead of device
// check (a lecture has no proctoring/consent flow to walk through).
export default function LectureJoin() {
  const navigate = useNavigate();
  const { linkedCode } = useParams();
  const [code, setCode] = useState(linkedCode ? linkedCode.toUpperCase() : "");
  const [matricNumber, setMatricNumber] = useState("");
  const [where, setWhere] = useState("online"); // "online" | "in_room"
  const [error, setError] = useState(null);
  const [loading, setLoading] = useState(false);

  async function onSubmit(e) {
    e.preventDefault();
    if (!code.trim() || !matricNumber.trim()) return;
    setLoading(true);
    setError(null);
    try {
      const { attendance } = await lectureApi.join(code, matricNumber, where);
      navigate(`/lecture/${attendance.id}/watch`);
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
        <span className="eyebrow">{linkedCode ? "Join via lecturer link" : "Join a lecture"}</span>
        <h1 style={{ marginTop: 8 }}>
          {linkedCode ? "Enter your matric number to continue" : "Enter your lecture code"}
        </h1>
        <p className="onboard-lede">
          You must be on the course roster to join — your lecturer can check if your matric
          number isn't recognized.
        </p>

        {error && <div className="error-box">{error}</div>}

        <form onSubmit={onSubmit}>
          <div className="field">
            <label htmlFor="code">Lecture code</label>
            <input
              id="code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="e.g. PHY204-L-4F2A"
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
          <div className="field">
            <label>Where are you?</label>
            <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400 }}>
                <input type="radio" name="where" checked={where === "online"} onChange={() => setWhere("online")} style={{ width: "auto", minHeight: 0, marginTop: 3 }} />
                <span>I am joining online</span>
              </label>
              <label style={{ display: "flex", gap: 8, alignItems: "flex-start", fontWeight: 400 }}>
                <input type="radio" name="where" checked={where === "in_room"} onChange={() => setWhere("in_room")} style={{ width: "auto", minHeight: 0, marginTop: 3 }} />
                <span>I am in the classroom (sound stays off on my phone so there is no echo)</span>
              </label>
            </div>
          </div>
          <div className="actions">
            <button className="btn primary" type="submit" disabled={loading}>
              {loading ? "Joining…" : "Continue"}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
