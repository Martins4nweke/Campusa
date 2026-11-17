import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Lecture notes for an in-class lecture (2026-11-17), the same as an online lecture's: upload a Word / PDF /
// PowerPoint file (students get it exactly as uploaded), or type the notes; Download, Quiz text, Delete notes.
// Before the lecture (while it runs, from the code screen), or after it.
export default function LectureNotes({ lectureId, canManage, compact = false }) {
  const [lecture, setLecture] = useState(null);
  const [files, setFiles] = useState([]);
  const [draft, setDraft] = useState("");
  const [file, setFile] = useState(null);
  const [inputKey, setInputKey] = useState(0);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const [open, setOpen] = useState(!compact);

  const load = useCallback(() => {
    staffApi
      .getLecture(lectureId)
      .then((r) => {
        setLecture(r.lecture);
        setFiles(r.noteFiles || []);
        setDraft(r.lecture.notes_text || "");
      })
      .catch((e) => setErr(e.message));
  }, [lectureId]);
  useEffect(() => {
    setLecture(null);
    setErr("");
    setNote("");
    load();
  }, [load]);

  async function save() {
    setBusy(true);
    setErr("");
    setNote("");
    try {
      const r = await staffApi.saveLectureNotes(lectureId, draft, file);
      setLecture(r.lecture);
      setFiles(r.noteFiles || files);
      setDraft(r.lecture.notes_text || "");
      setFile(null);
      setInputKey((k) => k + 1);
      if (r.warning) setErr(`Saved, but: ${r.warning}`);
      else setNote("Notes saved. Students can get them now.");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function removeAll() {
    const what = files.length ? `the notes text and ${files.length} uploaded file${files.length === 1 ? "" : "s"}` : "the notes text";
    if (!window.confirm(`Delete ${what} for this lecture? Students will no longer see any notes for it. This cannot be undone.`)) return;
    setBusy(true);
    try {
      const r = await staffApi.deleteLectureNotes(lectureId);
      setLecture(r.lecture);
      setFiles([]);
      setDraft("");
      setFile(null);
      setInputKey((k) => k + 1);
      setNote("Notes deleted. Students no longer see them.");
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function removeOne(f) {
    if (!window.confirm(`Remove "${f.name}"? Students will no longer see it.`)) return;
    try {
      const r = await staffApi.deleteNoteFile(lectureId, f.id);
      setFiles(r.noteFiles || []);
    } catch (e) {
      setErr(e.message);
    }
  }
  function quizText() {
    const blob = new Blob([lecture?.notes_text || ""], { type: "text/plain;charset=utf-8" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${lecture?.code || "lecture"}-notes.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
  }

  if (!lecture) return err ? <div className="error-box">{err}</div> : null;
  const has = files.length > 0 || !!(lecture.notes_text || "").trim();
  if (!canManage && !has) return null;

  return (
    <div style={{ marginTop: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
        <span className="eyebrow">Lecture notes</span>
        {compact && (
          <button type="button" className="ic-link" style={{ padding: 0 }} onClick={() => setOpen((v) => !v)}>
            {open ? "hide" : files.length ? `${files.length} file${files.length === 1 ? "" : "s"} · show` : has ? "show" : "add notes"}
          </button>
        )}
      </div>
      {open && (
        <>
          <p className="dash-sub" style={{ margin: "2px 0 6px" }}>
            {canManage
              ? "Upload the notes before, during or after the lecture. Students get uploaded files exactly as you uploaded them; the text below is what the AI uses if you make a CA quiz."
              : "Only the lecturer who held it, or the course coordinator, can change the notes."}
          </p>
          {files.length > 0 && (
            <ul style={{ listStyle: "none", padding: 0, margin: "6px 0 10px", display: "flex", flexDirection: "column", gap: 6 }}>
              {files.map((f) => (
                <li key={f.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 13, background: "var(--surface, #f7fafc)", border: "1px solid var(--border)", borderRadius: 8, padding: "6px 10px" }}>
                  <strong style={{ flex: 1, minWidth: 160 }}>{f.name} <span className="dash-sub" style={{ fontWeight: 400, margin: 0 }}>· students download this file as it is</span></strong>
                  <button className="btn tiny" type="button" onClick={() => staffApi.openNoteFile(lectureId, f).catch((e) => setErr(e.message))}>{/\.pdf$/i.test(f.name) ? "Open" : "Download"}</button>
                  {canManage && <button className="btn tiny" type="button" onClick={() => removeOne(f)}>Remove</button>}
                </li>
              ))}
            </ul>
          )}
          {canManage && (
            <textarea
              rows={compact ? 4 : 7}
              style={{ width: "100%", fontFamily: "inherit", fontSize: 13, padding: 8, borderRadius: 8, border: "1px solid var(--border)" }}
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder="Paste or type the lecture notes, or upload a file below..."
            />
          )}
          {err && <div className="error-box" role="alert">{err}</div>}
          {note && <p className="dash-notice" style={{ margin: "6px 0 0" }}>{note}</p>}
          <div className="notes-actions">
            {canManage && <input key={inputKey} type="file" accept=".txt,.md,.pdf,.docx,.pptx" onChange={(e) => setFile(e.target.files[0] || null)} />}
            {canManage && <button className="btn primary" type="button" disabled={busy || (!file && draft === (lecture.notes_text || ""))} onClick={save}>{busy ? "Saving..." : "Save notes"}</button>}
            {files.length > 0 && (
              <button className="btn" type="button" onClick={() => files.forEach((f) => staffApi.openNoteFile(lectureId, f).catch((e) => setErr(e.message)))}>
                Download notes{files.length > 1 ? ` (${files.length} files)` : ""}
              </button>
            )}
            {(lecture.notes_text || "").trim() && <button className="btn" type="button" onClick={quizText} title="The plain text the AI quiz is made from">{files.length ? "Quiz text (.txt)" : "Download notes"}</button>}
            {canManage && has && <button className="btn danger" type="button" disabled={busy} onClick={removeAll}>Delete notes</button>}
          </div>
        </>
      )}
    </div>
  );
}
