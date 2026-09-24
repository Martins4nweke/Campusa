import { useEffect, useState } from "react";
import { useParams, useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import "./Onboarding.css";
import "./Submitted.css";

const RETURN_DELAY_S = 90; // long enough to read the summary, short enough to free the workstation

export default function Submitted() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(RETURN_DELAY_S);

  useEffect(() => {
    api.summary(sessionId).then(setSummary).catch((err) => setError(err.message));
  }, [sessionId]);

  // Exam workstations are often shared between students, so this page
  // doesn't just sit there indefinitely — it hands the machine back to
  // the join screen on its own, same as the "return now" button.
  useEffect(() => {
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(id);
          navigate("/");
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [navigate]);

  const auto = summary?.session?.status === "auto_submitted";

  return (
    <div className="onboard-shell">
      <Brand size={26} />
      <div className="card onboard-card submitted-card">
        <div className="submitted-mark">✓</div>
        <h1 style={{ textAlign: "center" }}>
          {auto ? "Time's up — exam submitted" : "Exam submitted"}
        </h1>
        <p className="onboard-lede" style={{ textAlign: "center" }}>
          {auto
            ? "Your answers were locked in automatically when the timer reached zero."
            : "Your answers have been recorded. You can close this window."}
        </p>

        {error && <div className="error-box">{error}</div>}

        <p className="mono" style={{ textAlign: "center", fontSize: 11.5, color: "var(--ink-soft)", marginTop: -8, marginBottom: 8 }}>
          Returning to the join page in {secondsLeft}s
        </p>
        <div style={{ textAlign: "center", marginBottom: 20 }}>
          <button className="btn" onClick={() => navigate("/")}>Return now</button>
        </div>

        {summary && (
          <div className="summary-list">
            {summary.items.map((item) => (
              <div className="summary-row" key={item.position}>
                <span className="mono summary-num">Q{item.position}</span>
                <span className="summary-prompt">{item.prompt}</span>
                <span className="summary-mode">
                  {item.type === "mcq"
                    ? item.mode
                      ? "Answered"
                      : "Not answered"
                    : item.mode === "photo"
                    ? `${item.page_count} page${Number(item.page_count) === 1 ? "" : "s"} uploaded`
                    : item.mode === "typed"
                    ? `${item.word_count} words`
                    : "Not answered"}
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
