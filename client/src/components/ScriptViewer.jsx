import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Full-screen viewer for a student's handwritten answer, with manual scoring
// beside it, exactly like marking a typed essay: read the pages (zoom, rotate,
// next/previous page), type a score and optional note, save. After saving it
// moves on to the next handwritten answer that still has no score.
// Also here: download this student's script as a PDF, and ask the AI to
// suggest a score for just this answer.
export default function ScriptViewer({ answers, startId, examId, examCode, onClose, onSaved, onAiGrade, aiBusy }) {
  const [id, setId] = useState(startId);
  const [pageIdx, setPageIdx] = useState(0);
  const [zoom, setZoom] = useState(1);
  const [rot, setRot] = useState(0);
  const [score, setScore] = useState("");
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState(null);
  const [info, setInfo] = useState(null);
  const [downloading, setDownloading] = useState(false);
  const [accepting, setAccepting] = useState(false);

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
    setInfo(null);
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
    if (score === "" || saving) return;
    // Lock onto the answer on screen NOW, so nothing that changes while the
    // request is in flight can send this score to a different student.
    const target = a;
    setSaving(true);
    setErr(null);
    try {
      await staffApi.overrideGrade(target.id, Number(score), note, target.matric_number);
      await onSaved?.();
      // Jump to the next answer still waiting for a score, if any (the saved
      // one is skipped even if the list has not refreshed yet).
      const next = answers.find((x, i) => i > idx && x.id !== target.id && x.score === null) || answers.find((x) => x.id !== target.id && x.score === null);
      setScore("");
      setNote("");
      if (next) setId(next.id);
    } catch (error) {
      setErr(error.message);
    } finally {
      setSaving(false);
    }
  }

  async function downloadPdf() {
    if (!examId) return;
    setDownloading(true);
    setErr(null);
    try {
      await staffApi.downloadScript(examId, a.session_id, `${examCode || "exam"}-${a.matric_number || "student"}.pdf`);
    } catch (error) {
      setErr(error.message);
    } finally {
      setDownloading(false);
    }
  }

  async function aiGrade() {
    if (!onAiGrade) return;
    setErr(null);
    setInfo(null);
    try {
      const r = await onAiGrade(a);
      if (r?.errors?.length) setErr(r.errors[0].error);
      else if (!r?.graded) setInfo("The AI had nothing to grade for this answer.");
      else setInfo("The AI suggestion is ready below.");
    } catch (error) {
      setErr(error.message);
    }
  }

  async function acceptAi() {
    setAccepting(true);
    setErr(null);
    try {
      await staffApi.acceptAiGrade(a.id);
      await onSaved?.();
    } catch (error) {
      setErr(error.message);
    } finally {
      setAccepting(false);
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
        <button className="btn" onClick={downloadPdf} disabled={downloading || !examId}>{downloading ? "Preparing PDF…" : "Download PDF"}</button>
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

        <div key={a.id} style={{ flex: "0 0 320px", maxWidth: "100%", overflow: "auto", padding: 14, background: "var(--surface, #fff)", borderLeft: "1px solid var(--border, #ddd)" }}>
          <p className="dash-sub" style={{ marginTop: 0 }}>Scoring <strong>{a.full_name}</strong> <span className="mono">{a.matric_number}</span></p>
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
              <button className="btn primary" onClick={save} disabled={saving || score === ""}>{saving ? "Saving…" : "Save score and go to next"}</button>
            </div>
          )}
          {err && <div className="error-box" style={{ marginTop: 8 }}>{err}</div>}
          {info && <p className="dash-sub" style={{ marginTop: 8 }}>{info}</p>}
          {a.score === null && onAiGrade && (
            <button className="btn" style={{ marginTop: 10 }} onClick={aiGrade} disabled={aiBusy}>{aiBusy ? "AI is reading…" : a.ai_score !== null ? "Ask the AI again for this answer" : "Grade this answer with AI"}</button>
          )}
          {a.ai_score !== null && a.score === null && (
            <div style={{ marginTop: 10 }}>
              <p className="dash-sub" style={{ margin: 0 }}>AI suggested {a.ai_score}/{a.points}. You can ignore it and enter your own score.</p>
              {a.ai_feedback && <p className="dash-sub" style={{ fontSize: 12 }}>{a.ai_feedback}</p>}
              <button className="btn tiny primary" onClick={acceptAi} disabled={accepting}>{accepting ? "Accepting…" : `Accept ${a.ai_score}/${a.points}`}</button>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
