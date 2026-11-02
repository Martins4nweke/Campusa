import { useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// After an exam has been sat: reopen finalized grades, and correct a question (wording, marks, rubric, right answer).
export default function GradedExamTools({ examId, finalized, onChanged }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [qs, setQs] = useState(null);
  const [edit, setEdit] = useState(null);

  async function reopen() {
    const reason = window.prompt("Why are you reopening these grades? (for example: wrong mark on question 3)");
    if (!reason || !reason.trim()) return;
    setBusy(true); setErr(""); setMsg("");
    try {
      await staffApi.reopenGrades(examId, reason.trim());
      setMsg("Grades reopened. You can edit scores now, then finalize again.");
      onChanged?.();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  async function openQuestions() {
    setErr("");
    try { setQs((await staffApi.getQuestions(examId)).questions); } catch (e) { setErr(e.message); }
  }
  async function save() {
    setBusy(true); setErr(""); setMsg("");
    try {
      const r = await staffApi.correctQuestion(examId, edit.id, {
        prompt: edit.prompt, points: Number(edit.points), rubric: edit.rubric, correctOptionId: edit.correctOptionId || undefined,
      });
      setMsg(r.rescored ? `Saved. ${r.rescored} answer(s) were scored again.` : "Saved.");
      setEdit(null); setQs(null);
      onChanged?.();
    } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  function start(q) {
    const right = (q.options || []).find((o) => o.is_correct);
    setEdit({ id: q.id, type: q.type, prompt: q.prompt, points: q.points, rubric: q.rubric || "", options: q.options || [], correctOptionId: right?.id || "" });
  }

  return (
    <div className="card" style={{ marginTop: 12, padding: 14 }}>
      <span className="eyebrow">Changes after the exam</span>
      <p className="dash-sub" style={{ margin: "4px 0 8px" }}>
        {finalized
          ? "These grades are finalized. Reopen them to edit scores or correct a question. You will finalize again afterwards."
          : "You can edit any score below, or correct a question that was set wrongly. Multiple-choice answers are scored again automatically."}
      </p>
      {finalized && <button className="btn primary" disabled={busy} onClick={reopen}>Reopen grades for editing</button>}
      {!finalized && !qs && <button className="btn primary" onClick={openQuestions}>Correct a question…</button>}
      {!finalized && qs && !edit && (
        <div style={{ display: "grid", gap: 6 }}>
          {qs.map((q, i) => (
            <div key={q.id} className="row" style={{ gap: 8, alignItems: "center" }}>
              <span style={{ flex: 1 }}>{i + 1}. {String(q.prompt).slice(0, 90)} <small>({q.points} marks)</small></span>
              <button className="btn tiny" onClick={() => start(q)}>Edit</button>
            </div>
          ))}
          <button className="btn tiny" onClick={() => setQs(null)}>Close</button>
        </div>
      )}
      {edit && (
        <div className="new-exam-form" style={{ borderTop: 0, marginTop: 4, paddingTop: 0 }}>
          <label>Question<textarea rows={3} value={edit.prompt} onChange={(e) => setEdit({ ...edit, prompt: e.target.value })} /></label>
          <label>Marks<input type="number" min="0" step="0.5" value={edit.points} onChange={(e) => setEdit({ ...edit, points: e.target.value })} /></label>
          {edit.type === "mcq" ? (
            <label>Correct answer
              <select value={edit.correctOptionId} onChange={(e) => setEdit({ ...edit, correctOptionId: e.target.value })}>
                {edit.options.map((o) => <option key={o.id} value={o.id}>{o.label}</option>)}
              </select>
            </label>
          ) : (
            <label>Marking guide<textarea rows={3} value={edit.rubric} onChange={(e) => setEdit({ ...edit, rubric: e.target.value })} /></label>
          )}
          <div className="row" style={{ gap: 8 }}>
            <button className="btn primary" disabled={busy} onClick={save}>Save correction</button>
            <button className="btn" onClick={() => setEdit(null)}>Cancel</button>
          </div>
        </div>
      )}
      {msg && <p className="dash-notice">{msg}</p>}
      {err && <p className="error-box">{err}</p>}
    </div>
  );
}