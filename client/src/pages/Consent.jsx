import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import "./Onboarding.css";

export default function Consent() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [context, setContext] = useState(null);
  const [agreed, setAgreed] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.getContext(sessionId).then(setContext).catch((err) => setError(err.message));
  }, [sessionId]);

  async function onContinue() {
    setSaving(true);
    setError(null);
    try {
      await api.consent(sessionId);
      const { session } = await api.start(sessionId);
      navigate(`/session/${session.id}/exam`);
    } catch (err) {
      setError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const retentionDays = context?.exam?.snapshot_retention_days;
  const appealDays = context?.exam?.appeal_window_days;
  const voiceEvidenceMode = context?.exam?.voice_evidence_mode;

  const points = [
    "Your face camera records continuously and is visible to your staff as still frames, refreshed every few seconds.",
    "Your screen is captured on the same schedule, and can be viewed live if your staff escalates your tile.",
    "Keep your head facing the camera — if it's turned away for a sustained stretch, it's logged, and repeated occurrences temporarily lock your exam screen (your timer keeps running).",
    voiceEvidenceMode === "record_clip"
      ? "Your microphone is monitored for sustained speech (not keyboard sounds) — if detected, it's logged with a short audio clip your staff can review."
      : "Your microphone is monitored for sustained speech (not keyboard sounds) — if detected, it's logged with a timestamp for your staff to review; no audio is recorded.",
    "Tab switches, window changes, copy/paste, and exiting fullscreen are logged with a timestamp.",
    retentionDays
      ? `Camera and screen snapshots are deleted automatically ${retentionDays} days after your grade is finalized and the ${appealDays}-day appeal window closes. Your written answers themselves follow ${context.exam.institution_short}'s normal exam-record policy, not this shorter window.`
      : "Camera and screen snapshots are deleted automatically after a fixed window once your grade is finalized — your written answers follow your institution's normal exam-record policy.",
    "You can write essay answers on paper and upload photos of each page instead of typing, if your exam allows it.",
    "If a flag looks wrong to you, you can contest it with a short note once the exam is underway.",
  ];

  return (
    <div className="onboard-shell">
      <Brand size={26} />
      <div className="card onboard-card">
        <div className="step-progress">
          <span className="done" />
          <span className="done" />
          <span className="now" />
          <span />
        </div>
        <span className="eyebrow">
          Step 2 of 3{context?.exam?.institution_name ? ` · ${context.exam.institution_name}` : ""}
        </span>
        <h1 style={{ marginTop: 8 }}>Before you begin</h1>
        <p className="onboard-lede">Here's exactly what's captured during this exam.</p>

        {error && <div className="error-box">{error}</div>}

        <div className="consent-list">
          {points.map((p) => (
            <div className="consent-item" key={p}>
              <span className="dot" />
              <span>{p}</span>
            </div>
          ))}
        </div>

        <label className="consent-check">
          <input
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
          />
          <span>
            I understand and consent to my camera, microphone, screen, and activity being
            monitored for the duration of this exam. Starting the exam begins the timer
            immediately — it cannot be paused.
          </span>
        </label>

        <div className="actions">
          <button className="btn primary" onClick={onContinue} disabled={!agreed || saving}>
            {saving ? "Starting…" : "Start exam"}
          </button>
        </div>
      </div>
    </div>
  );
}
