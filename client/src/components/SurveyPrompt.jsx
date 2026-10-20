import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { getToken } from "../lib/staffApi.js";
import { getStudentToken } from "../lib/studentApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(kind, method, path, body) {
  const token = kind === "staff" ? getToken() : getStudentToken();
  const res = await fetch(`${BASE}/surveys/${kind}${path}`, {
    method,
    headers: { Authorization: `Bearer ${token}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

// The feedback survey card shown first after sign-in. Anonymous and optional: answer it,
// "Not now" (comes back at the next sign-in, a few times at most), or "Don't ask me again".
export default function SurveyPrompt({ kind }) {
  const [survey, setSurvey] = useState(null);
  const [step, setStep] = useState("intro"); // intro | form | thanks
  const [answers, setAnswers] = useState({});
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    const token = kind === "staff" ? getToken() : getStudentToken();
    if (!token) return undefined;
    call(kind, "GET", "/active")
      .then((d) => {
        if (!alive || !d.survey) return;
        let hidden = false;
        try {
          hidden = sessionStorage.getItem(`survey_hidden_${d.survey.id}`) === "1";
        } catch {
          // storage unavailable: just show it
        }
        if (!hidden) setSurvey(d.survey);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [kind]);

  if (!survey) return null;

  function notNow() {
    try {
      sessionStorage.setItem(`survey_hidden_${survey.id}`, "1");
    } catch {
      // ignore
    }
    setSurvey(null);
  }
  async function never() {
    call(kind, "POST", `/${survey.id}/decline`, {}).catch(() => {});
    setSurvey(null);
  }
  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await call(kind, "POST", `/${survey.id}/respond`, { answers });
      setStep("thanks");
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  const set = (id, v) => setAnswers((a) => ({ ...a, [id]: v }));

  // Drawn straight onto the page body so a sidebar or header can never clip or move it.
  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 9999, background: "rgba(16,23,32,0.55)", display: "flex", alignItems: "center", justifyContent: "center", padding: 16 }}>
      <div className="card" style={{ background: "var(--surface, #fff)", maxWidth: 560, width: "100%", maxHeight: "90vh", overflowY: "auto", padding: 20, borderRadius: 12 }} role="dialog" aria-modal="true">
        {step === "intro" && (
          <>
            <span className="eyebrow">Help us improve Varsitor</span>
            <h2 style={{ margin: "6px 0" }}>{survey.title}</h2>
            <p className="dash-sub">{survey.intro || "A short survey about how Varsitor is working for you."}</p>
            <p className="dash-sub">It takes 2-3 minutes. Your answers are anonymous: we never see your name, only that you are staff or a student at your institution. It is completely optional.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button type="button" className="btn primary" onClick={() => setStep("form")}>Take the survey</button>
              <button type="button" className="btn" onClick={notNow}>Not now</button>
              <button type="button" className="btn tiny" onClick={never}>Don't ask me again</button>
            </div>
          </>
        )}
        {step === "form" && (
          <form onSubmit={submit} style={{ display: "flex", flexDirection: "column", gap: 14 }}>
            <h2 style={{ margin: 0, fontSize: 18 }}>{survey.title}</h2>
            <p className="dash-sub" style={{ margin: 0 }}>Please don't include your name or details that could identify you.</p>
            {survey.questions.map((q, i) => (
              <div key={q.id}>
                <div style={{ fontWeight: 600, marginBottom: 6 }}>{i + 1}. {q.prompt}{q.required ? " *" : ""}</div>
                {q.type === "rating" && (
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <span className="dash-sub" style={{ margin: 0 }}>Poor</span>
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button key={n} type="button" className={answers[q.id] === n ? "btn primary tiny" : "btn tiny"} onClick={() => set(q.id, n)}>{n}</button>
                    ))}
                    <span className="dash-sub" style={{ margin: 0 }}>Excellent</span>
                  </div>
                )}
                {q.type === "choice" && q.options.map((o) => (
                  <label key={o} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
                    <input type="radio" name={q.id} checked={answers[q.id] === o} onChange={() => set(q.id, o)} /> {o}
                  </label>
                ))}
                {q.type === "multi" && q.options.map((o) => {
                  const cur = answers[q.id] || [];
                  return (
                    <label key={o} style={{ display: "flex", gap: 6, alignItems: "center", fontSize: 14 }}>
                      <input type="checkbox" checked={cur.includes(o)} onChange={(e) => set(q.id, e.target.checked ? [...cur, o] : cur.filter((x) => x !== o))} /> {o}
                    </label>
                  );
                })}
                {q.type === "text" && (
                  <textarea rows={3} maxLength={1000} style={{ width: "100%" }} value={answers[q.id] || ""} onChange={(e) => set(q.id, e.target.value)} />
                )}
              </div>
            ))}
            {error && <div className="error-box">{error}</div>}
            <div style={{ display: "flex", gap: 8 }}>
              <button type="submit" className="btn primary" disabled={busy}>{busy ? "Sending..." : "Submit"}</button>
              <button type="button" className="btn" onClick={notNow}>Not now</button>
            </div>
          </form>
        )}
        {step === "thanks" && (
          <>
            <h2 style={{ marginTop: 0 }}>Thank you!</h2>
            <p className="dash-sub">Your feedback helps us make Varsitor better.</p>
            <button type="button" className="btn primary" onClick={() => setSurvey(null)}>Continue</button>
          </>
        )}
      </div>
    </div>,
    document.body
  );
}