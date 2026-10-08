import { useEffect, useState } from "react";
import { useParams, useNavigate, useLocation } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { api } from "../lib/api.js";
import ScanBooklet from "../components/ScanBooklet.jsx";
import "./Onboarding.css";
import "./Submitted.css";

const RETURN_DELAY_S = 90; // long enough to read the summary, short enough to free the workstation

export default function Submitted() {
  const { sessionId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [summary, setSummary] = useState(null);
  const [error, setError] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(RETURN_DELAY_S);
  const [scanOpen, setScanOpen] = useState(false); // Scratch students: pause the auto-return while they photograph pages

  // Where "return" should go (see DECISIONS.md "Submitted page returns to
  // the right place"): this same page is reached two different ways — a
  // student who just finished an exam (came from ExamRoom, no state, an
  // exam workstation that should hand itself back to the join screen,
  // /join — not the marketing homepage at "/" now that one exists, see
  // DECISIONS.md "Varsitor rename + homepage") vs. one who clicked "View
  // result" on an already-submitted exam from their own Student Portal
  // (StudentPortal.jsx passes { from: "portal" } — they're signed in and
  // mid-session there, and landing on the join/landing page instead of
  // back where they came from was the actual bug reported). Router state
  // only, so it doesn't leak into the URL and doesn't survive a manual
  // refresh/reshare.
  const fromPortal = location.state?.from === "portal";
  const returnTo = fromPortal ? "/student" : "/join";
  const returnLabel = fromPortal ? "Return to student portal" : "Return now";

  useEffect(() => {
    api.summary(sessionId).then(setSummary).catch((err) => setError(err.message));
  }, [sessionId]);

  // Exam workstations are often shared between students, so this page
  // doesn't just sit there indefinitely — it hands the machine back to
  // the join screen (or, arriving from the portal, back to the portal)
  // on its own, same as the "return now"/"return to student portal"
  // button.
  useEffect(() => {
    if (scanOpen) {
      setSecondsLeft(RETURN_DELAY_S);
      return undefined;
    }
    const id = setInterval(() => {
      setSecondsLeft((s) => {
        if (s <= 1) {
          clearInterval(id);
          navigate(returnTo);
          return 0;
        }
        return s - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [navigate, returnTo, scanOpen]);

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

        <ScanBooklet sessionId={sessionId} onOpenChange={setScanOpen} onDone={() => navigate(returnTo)} />

        {!scanOpen && (
          <p className="mono" style={{ textAlign: "center", fontSize: 11.5, color: "var(--ink-soft)", marginTop: -8, marginBottom: 8 }}>
            {fromPortal ? "Returning to your student portal" : "Returning to the join page"} in {secondsLeft}s
          </p>
        )}
        <div style={{ textAlign: "center", marginBottom: 20, display: "flex", gap: 8, justifyContent: "center", flexWrap: "wrap" }}>
          {!fromPortal && (
            // Joined the exam with a matric number: offer the way back to the
            // portal (it asks them to sign in if they are not already).
            <button className="btn primary" onClick={() => navigate("/student")}>Go to my student portal</button>
          )}
          <button className="btn" onClick={() => navigate(returnTo)}>{returnLabel}</button>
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
