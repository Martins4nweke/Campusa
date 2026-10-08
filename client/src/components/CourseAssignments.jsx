import { useEffect, useRef, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Course-level assignments for the coordinator and every co-lecturer: all of
// them can post, edit and delete, and all of them see every submission.
const fmt = (d) => new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function CourseAssignments({ courseId }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null); // assignment id whose submissions are showing
  const [form, setForm] = useState({ title: "", instructions: "", dueAt: "", maxScore: "", allowLate: true });
  const [file, setFile] = useState(null);
  const fileRef = useRef(null);
  const [busy, setBusy] = useState(false);

  function load() {
    staffApi.listAssignments(courseId).then(({ assignments }) => setItems(assignments)).catch((e) => setError(e.message));
  }
  useEffect(() => {
    setItems(null);
    setError(null);
    setOpen(null);
    load();
  }, [courseId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function create(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await staffApi.createAssignment(
        courseId,
        {
          title: form.title,
          instructions: form.instructions,
          dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : "",
          maxScore: form.maxScore,
          allowLate: String(form.allowLate),
        },
        file
      );
      setForm({ title: "", instructions: "", dueAt: "", maxScore: "", allowLate: true });
      setFile(null);
      if (fileRef.current) fileRef.current.value = "";
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(a) {
    if (!window.confirm(`Delete "${a.title}" and all ${a.submitted_count} submission(s)?`)) return;
    try {
      await staffApi.deleteAssignment(a.id);
      if (open === a.id) setOpen(null);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card builder-card">
      <span className="eyebrow">Assignments</span>
      <p className="dash-sub">
        Students registered on this course see these beside the lecture notes and can upload their work. The coordinator and
        every co-lecturer on the course can post assignments and see all submissions. A course can have as many as you need.
      </p>
      {error && <div className="error-box">{error}</div>}

      <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 8, marginBottom: 12 }}>
        <input className="input" placeholder="Title, e.g. Assignment 1: Gait analysis" required value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        <textarea className="input" rows={3} placeholder="Instructions (optional)" value={form.instructions} onChange={(e) => setForm({ ...form, instructions: e.target.value })} />
        <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
          <label>Due <input className="input" type="datetime-local" value={form.dueAt} onChange={(e) => setForm({ ...form, dueAt: e.target.value })} /></label>
          <label>Marks <input className="input" type="number" min="1" style={{ width: 90 }} value={form.maxScore} onChange={(e) => setForm({ ...form, maxScore: e.target.value })} /></label>
          <label><input type="checkbox" checked={form.allowLate} onChange={(e) => setForm({ ...form, allowLate: e.target.checked })} /> Accept late submissions (marked late)</label>
        </div>
        <label>Assignment file (optional) <input ref={fileRef} type="file" onChange={(e) => setFile(e.target.files?.[0] || null)} /></label>
        <div><button className="btn primary" disabled={busy || !form.title.trim()}>{busy ? "Posting…" : "Post assignment"}</button></div>
      </form>

      {!items && !error && <p className="dash-sub">Loading…</p>}
      {items && items.length === 0 && <p className="dash-sub">No assignments yet.</p>}
      {items && items.map((a) => (
        <div key={a.id} style={{ borderTop: "1px solid var(--border)", padding: "8px 0" }}>
          <div className="row" style={{ justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <span>
              <strong>{a.title}</strong>{" "}
              <span className="chip-plain">{a.due_at ? `due ${fmt(a.due_at)}` : "no deadline"}</span>{" "}
              <span className="chip-plain">{a.submitted_count} of {a.roster_count} submitted</span>
              {a.created_by_name && <span className="dash-sub"> · by {a.created_by_name}</span>}
            </span>
            <span className="row" style={{ gap: 6 }}>
              <button className="btn tiny" onClick={() => setOpen(open === a.id ? null : a.id)}>{open === a.id ? "Hide submissions" : "View submissions"}</button>
              <button className="btn tiny" onClick={() => remove(a)}>Delete</button>
            </span>
          </div>
          {open === a.id && <Submissions assignmentId={a.id} onChanged={load} />}
        </div>
      ))}
    </div>
  );
}

function Submissions({ assignmentId, onChanged }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [edits, setEdits] = useState({});

  function load() {
    staffApi.getAssignmentSubmissions(assignmentId).then(setData).catch((e) => setError(e.message));
  }
  useEffect(load, [assignmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  async function grade(s) {
    const e = edits[s.submission_id] || {};
    try {
      await staffApi.gradeSubmission(s.submission_id, e.score ?? s.score ?? "", e.feedback ?? s.feedback ?? "");
      setEdits((x) => ({ ...x, [s.submission_id]: undefined }));
      load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  if (error) return <div className="error-box">{error}</div>;
  if (!data) return <p className="dash-sub">Loading…</p>;
  const max = data.assignment.max_score;
  return (
    <div style={{ overflowX: "auto", marginTop: 8 }}>
      <table className="table" style={{ width: "100%", minWidth: 640 }}>
        <thead>
          <tr><th>Student</th><th>Submission</th><th>Score{max ? ` / ${max}` : ""}</th><th>Feedback</th><th></th></tr>
        </thead>
        <tbody>
          {data.students.map((s) => {
            const e = edits[s.submission_id] || {};
            return (
              <tr key={s.matric_number}>
                <td>{s.full_name}<br /><span className="dash-sub mono">{s.matric_number}</span></td>
                <td>
                  {s.submission_id ? (
                    <>
                      {s.fileUrl ? <a href={s.fileUrl} target="_blank" rel="noreferrer">{s.file_name}</a> : s.file_name}
                      <br /><span className="dash-sub">{fmt(s.submitted_at)}{s.is_late ? " · late" : ""}</span>
                      {s.note && <><br /><span className="dash-sub">“{s.note}”</span></>}
                    </>
                  ) : <span className="dash-sub">Not submitted</span>}
                </td>
                <td>
                  {s.submission_id && (
                    <input className="input" type="number" min="0" max={max || undefined} style={{ width: 80 }}
                      value={e.score ?? s.score ?? ""} onChange={(ev) => setEdits({ ...edits, [s.submission_id]: { ...e, score: ev.target.value } })} />
                  )}
                </td>
                <td>
                  {s.submission_id && (
                    <input className="input" style={{ width: "100%", minWidth: 160 }} value={e.feedback ?? s.feedback ?? ""}
                      onChange={(ev) => setEdits({ ...edits, [s.submission_id]: { ...e, feedback: ev.target.value } })} />
                  )}
                </td>
                <td>{s.submission_id && <button className="btn tiny" onClick={() => grade(s)}>{s.graded_at ? "Update" : "Save"}</button>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
