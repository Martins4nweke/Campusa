import { useEffect, useRef, useState } from "react";
import { studentApi } from "../lib/studentApi.js";

// Assignments for one course, shown beside the lecture notes: read the brief,
// pick a file and submit. Submitting again before the deadline replaces the file.
const fmt = (d) => new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function StudentAssignments({ courseId, courseTitle }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);

  function load() {
    studentApi.listAssignments(courseId).then(({ assignments }) => setItems(assignments)).catch((e) => setError(e.message));
  }
  useEffect(() => {
    setItems(null);
    setError(null);
    load();
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="card builder-card">
      <span className="eyebrow">Assignments — {courseTitle}</span>
      {error && <div className="error-box">{error}</div>}
      {!items && !error && <p className="dash-sub">Loading…</p>}
      {items && items.length === 0 && <p className="dash-sub">No assignments posted yet.</p>}
      <div style={{ display: "flex", flexDirection: "column", gap: 10, marginTop: 10 }}>
        {items && items.map((a) => <Row key={a.id} a={a} onDone={load} />)}
      </div>
    </div>
  );
}

function Row({ a, onDone }) {
  const fileRef = useRef(null);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const overdue = !!a.due_at && new Date(a.due_at) < new Date();
  const closed = overdue && !a.allow_late;

  async function submit() {
    if (!file) return setError("Choose a file first.");
    setBusy(true);
    setError(null);
    try {
      await studentApi.submitAssignment(a.id, file, note);
      setFile(null);
      setNote("");
      if (fileRef.current) fileRef.current.value = "";
      onDone();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="card" style={{ padding: 12 }}>
      <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
        <strong>{a.title}</strong>
        <span className="dash-sub" style={{ margin: 0 }}>
          {a.due_at ? `Due ${fmt(a.due_at)}` : "No deadline"}
          {a.max_score ? ` · ${a.max_score} marks` : ""}
        </span>
      </div>
      {a.instructions && <p className="dash-sub" style={{ whiteSpace: "pre-wrap" }}>{a.instructions}</p>}
      {a.attachment_url && (
        <p style={{ margin: "6px 0" }}>
          <a href={a.attachment_url} target="_blank" rel="noreferrer">Download assignment file ({a.attachment_name})</a>
        </p>
      )}

      {a.submission_id && (
        <p style={{ margin: "6px 0" }}>
          <span className="chip-plain">Submitted</span> {a.file_name} · {fmt(a.submitted_at)}
          {a.is_late && <> · <strong style={{ color: "var(--flag)" }}>late</strong></>}
          {a.graded_at && (
            <>
              {" "}· <strong>{a.score ?? "—"}{a.max_score ? ` / ${a.max_score}` : ""}</strong>
              {a.feedback && <> — {a.feedback}</>}
            </>
          )}
        </p>
      )}

      {closed ? (
        <p className="dash-sub">The deadline has passed; this assignment no longer accepts submissions.</p>
      ) : (
        <div className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 6 }}>
          <input ref={fileRef} type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <input
            className="input"
            placeholder="Note to your lecturer (optional)"
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            style={{ flex: 1, minWidth: 160 }}
          />
          <button className="btn primary" disabled={busy || !file} onClick={submit}>
            {busy ? "Uploading…" : a.submission_id ? "Replace submission" : overdue ? "Submit (late)" : "Submit"}
          </button>
        </div>
      )}
      {error && <div className="error-box" style={{ marginTop: 6 }}>{error}</div>}
    </div>
  );
}
