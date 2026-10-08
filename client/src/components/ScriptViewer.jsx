import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Full-screen viewer for a student's handwritten answer, with manual scoring
// beside it, exactly like marking a typed essay: read the pages (zoom, rotate,
// next/previous page), type a score and optional note, save. After saving it
// moves on to the next handwritten answer that still has no score.
export default function ScriptViewer({ answers, startId, onClose, onSaved, onError }) {
  const [id, setId] = useState(startId);
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [score, setScore] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);

  const idx = Math.max(0, answers.findIndex((a) => a.id === id));
  const a = answers[idx];
  const pages = a?.pages || [];
  const page = pages[pageIdx];

  useEffect(() => {
    setPageIdx(0);
    setZoom(1);
    setRot(0);
    setScore("");
    setNote("");
    setErr(null);
  }, [id]);

  useEffect(() => {
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (!a) return null;

  function go(delta) {
    const n = answers[idx + delta];
    if (n) setId(n.id);
  }

  async function save() {
    if (score === "") return;
    setSaving(true);
    try {
      await staffApi.overrideGrade(a.id, Number(score), note);
      onSaved?.();
      // Jump to the next answer still waiting for a score, if any.
      const next = answers.find((x, i) => i > idx && x.score === null) || answers.find((x) => x.id !== a.id && x.score === null);
      if (next) setId(next.id);
    } catch (error) {
      setErr(error.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div role="dialog" aria-modal="true" style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(10,12,16,.82)", display: "flex", flexDirection: "column" }}>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "8px 12px", background: "var(--surface, #fff)", borderBottom: "1px solid var(--border, #ddd)" }}>
        <strong style={{ flex: 1, minWidth: 180 }}>
          {a.full_name} <span className="mono dash-sub">{a.matric_number}</span>
        </strong>
        <button className="btn tiny" onClick={() => go(-1)} disabled={idx === 0}>← Previous answer</button>
        <span className="dash-sub">{idx + 1} of {answers.length}</span>
        <button className="btn tiny" onClick={() => go(1)} disabled={idx === answers.length - 1}>Next answer →</button>
        <button className="btn" onClick={onClose}>Close</button>
      </div>

      <div style={{ flex: 1, display: "flex", minHeight: 0, flexWrap: "wrap" }}>
        <div style={{ flex: "1 1 480px", minWidth: 0, display: "flex", flexDirection: "column" }}>
          <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap", padding: 8, background: "var(--surface, #fff)" }}>
            <button className="btn tiny" onClick={() => setPageIdx((p) => Math.max(0, p - 1))} disabled={pageIdx === 0}>‹ Page</button>
            <span className="dash-sub">Page {pageIdx + 1} of {pages.length}</span>
            <button className="btn tiny" onClick={() => setPageIdx((p) => Math.min(pages.length - 1, p + 1))} disabled={pageIdx >= pages.length - 1}>Page ›</button>
            <span style={{ width: 12 }} />
            <button className="btn tiny" onClick={() => setZoom((z) => Math.max(0.5, +(z - 0.25).toFixed(2)))}>−</button>
            <span className="dash-sub">{Math.round(zoom * 100)}%</span>
            <button className="btn tiny" onClick={() => setZoom((z) => Math.min(4, +(z + 0.25).toFixed(2)))}>+</button>
            <button className="btn tiny" onClick={() => setRot((r) => (r + 90) % 360)}>Rotate</button>
            <button className="btn tiny" onClick={() => { setZoom(1); setRot(0); }}>Reset</button>
          </div>
          <div style={{ flex: 1, overflow: "auto", padding: 12, textAlign: "center" }}>
            {page?.url ? (
              <img
                src={page.url}
                alt={`Page ${page.page_number}`}
                style={{ width: `${zoom * 100}%`, maxWidth: zoom <= 1 ? "100%" : "none", transform: `rotate(${rot}deg)`, transformOrigin: "center", background: "#fff", borderRadius: 4 }}
              />
            ) : (
              <p style={{ color: "#fff" }}>This page is unavailable.</p>
            )}
            {page?.quality_flag && <p style={{ color: "#f5c26b", fontSize: 12.5 }}>The student kept this page despite a quality warning ({page.quality_flag.replace("_", " ")}).</p>}
          </div>
        </div>

        <div style={{ flex: "0 0 320px", maxWidth: "100%", overflow: "auto", padding: 14, background: "var(--surface, #fff)", borderLeft: "1px solid var(--border, #ddd)" }}>
          <p style={{ fontWeight: 600 }}>{a.prompt} <span className="chip-plain">{a.points} pt</span></p>
          {a.rubric && <p className="dash-sub">Rubric: {a.rubric}</p>}
          {a.typed_text && (
            <p style={{ background: "var(--surface-2, #f4f4f4)", padding: 8, borderRadius: 6, fontSize: 13 }}>
              <strong>Typed part:</strong> {a.typed_text}
            </p>
          )}
          {a.score !== null ? (
            <p className="chip ok">Final score: {a.score}/{a.points}</p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8, marginTop: 8 }}>
              <label style={{ fontSize: 13 }}>
                Score out of {a.points}
                <input type="number" min="0" max={a.points} step="0.5" className="input" style={{ width: 100, marginLeft: 8 }} value={score} onChange={(e) => setScore(e.target.value)} autoFocus />
              </label>
              <input className="input" placeholder="Note to the student (optional)" value={note} onChange={(e) => setNote(e.target.value)} />
              {err && <div className="error-box">{err}</div>}
              <button className="btn primary" onClick={save} disabled={saving || score === ""}>{saving ? "Saving…" : "Save score and go to next"}</button>
            </div>
          )}
          {a.ai_score !== null && a.score === null && (
            <p className="dash-sub" style={{ marginTop: 10 }}>AI suggested {a.ai_score}/{a.points}. You can ignore it and enter your own score.</p>
          )}
        </div>
      </div>
    </div>
  );
}
