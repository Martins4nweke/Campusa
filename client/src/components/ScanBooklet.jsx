import { useEffect, useState } from "react";
import { api } from "../lib/api.js";
import PhotoCapture from "./PhotoCapture.jsx";

// Shown on the "Exam submitted" page to students who used Scratch (pen and
// paper). The lecturer sets how many extra minutes there are; answers cannot
// be changed here, only the photos of the handwritten pages.
export default function ScanBooklet({ sessionId, onOpenChange, onDone }) {
  const [scan, setScan] = useState(null);
  const [left, setLeft] = useState(0);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.getScan(sessionId).then((d) => {
      setScan(d);
      setLeft(d.secondsLeft);
    }).catch((e) => setError(e.message));
  }, [sessionId]);

  const open = !!scan?.eligible && left > 0;
  useEffect(() => {
    onOpenChange?.(open);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (!scan?.eligible) return undefined;
    const id = setInterval(() => setLeft((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(id);
  }, [scan]);

  function setPages(qid, pages) {
    setScan((prev) => ({ ...prev, questions: prev.questions.map((q) => (q.id === qid ? { ...q, pages } : q)) }));
  }

  if (error) return <div className="error-box">{error}</div>;
  if (!scan || !scan.eligible) return null;
  const mm = String(Math.floor(left / 60)).padStart(2, "0");
  const ss = String(left % 60).padStart(2, "0");

  return (
    <div className="card" style={{ margin: "12px 0", padding: 14, textAlign: "left" }}>
      <div style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", alignItems: "center" }}>
        <strong>{open ? "Photograph your written pages" : "Scan time is over"}</strong>
        {open && <span className="mono" style={{ fontSize: 15 }}>{mm}:{ss} left</span>}
      </div>
      {open ? (
        <p className="dash-sub">
          Your answers are locked. Hold each handwritten page up to your webcam, one question at a time. Write your matric number at the top of every page. If a photo is blurry you can retake it, or keep it anyway.
        </p>
      ) : (
        <p className="dash-sub">The time for photographing your pages has ended. Whatever you uploaded has been saved for your lecturer.</p>
      )}
      {scan.questions.map((q) => {
        const used = q.pages.length > 0;
        if (!open && !used) return null;
        return (
          <div key={q.id} style={{ borderTop: "1px solid var(--border)", paddingTop: 8, marginTop: 8 }}>
            <p style={{ fontWeight: 600, fontSize: 13.5 }}>Q{q.position}. {q.prompt.length > 140 ? q.prompt.slice(0, 140) + "…" : q.prompt}</p>
            {open ? (
              <PhotoCapture sessionId={sessionId} questionId={q.id} pages={q.pages} onPagesChange={(pg) => setPages(q.id, pg)} />
            ) : (
              <span className="chip-plain">{q.pages.length} page{q.pages.length === 1 ? "" : "s"} saved</span>
            )}
          </div>
        );
      })}
      {open && (
        <div style={{ marginTop: 12 }}>
          <button className="btn primary" onClick={() => onDone?.()}>I'm finished, return to portal</button>
        </div>
      )}
    </div>
  );
}
