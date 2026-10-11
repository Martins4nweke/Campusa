import { useEffect, useRef, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Course-level assignments for the coordinator and every co-lecturer: all of
// them can post, edit and delete, and all of them see every submission.
const fmt = (d) => new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

export default function CourseAssignments({ courseId }) {
  const [items, setItems] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null); // assignment id whose submissions are showing
  const [form, setForm] = useState({ title: "", instructions: "", rubric: "", dueAt: "", maxScore: "", allowLate: true });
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
          rubric: form.rubric,
          dueAt: form.dueAt ? new Date(form.dueAt).toISOString() : "",
          maxScore: form.maxScore,
          allowLate: String(form.allowLate),
        },
        file
      );
      setForm({ title: "", instructions: "", rubric: "", dueAt: "", maxScore: "", allowLate: true });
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
        <textarea className="input" rows={2} placeholder="Marking rubric for AI marking (optional): what earns marks, e.g. 'Introduction 2, Method 4, Analysis 3, References 1'" value={form.rubric} onChange={(e) => setForm({ ...form, rubric: e.target.value })} />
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
  const [rubric, setRubric] = useState(null); // null = not edited yet
  const [note, setNote] = useState(null);
  const [aiBusy, setAiBusy] = useState({}); // submission id -> true
  const [bulk, setBulk] = useState(null); // { done, total } while "AI suggest all" runs

  function load() {
    return staffApi.getAssignmentSubmissions(assignmentId).then(setData).catch((e) => setError(e.message));
  }
  useEffect(() => { load(); }, [assignmentId]); // eslint-disable-line react-hooks/exhaustive-deps

  // What the boxes show: the lecturer's own edit, else the saved mark, else (for work not yet
  // marked) the AI's suggestion. A suggestion is only a draft until Save is pressed.
  const hasDraft = (s) => !!s.submission_id && !s.graded_at && s.ai_score !== null && s.ai_score !== undefined;
  const shownScore = (s, e) => e.score ?? s.score ?? (hasDraft(s) ? s.ai_score : "");
  const shownFeedback = (s, e) => e.feedback ?? s.feedback ?? (hasDraft(s) ? s.ai_feedback || "" : "");

  async function grade(s) {
    const e = edits[s.submission_id] || {};
    try {
      await staffApi.gradeSubmission(s.submission_id, shownScore(s, e), shownFeedback(s, e));
      setEdits((x) => ({ ...x, [s.submission_id]: undefined }));
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  async function suggest(s) {
    setAiBusy((b) => ({ ...b, [s.submission_id]: true }));
    setError(null);
    try {
      await staffApi.aiSuggestSubmission(s.submission_id);
      setEdits((x) => ({ ...x, [s.submission_id]: undefined })); // show the fresh suggestion
      await load();
    } catch (err) {
      setError(`${s.full_name}: ${err.message}`);
      throw err;
    } finally {
      setAiBusy((b) => ({ ...b, [s.submission_id]: false }));
    }
  }

  async function suggestAll() {
    const todo = data.students.filter((s) => s.submission_id && !s.graded_at && s.ai_score == null);
    if (!todo.length) return setError("Nothing to suggest: every submitted piece of work is already marked or has a suggestion.");
    setBulk({ done: 0, total: todo.length });
    for (const s of todo) {
      try {
        await suggest(s);
      } catch {
        // the message is already shown; carry on with the next student
      }
      setBulk((b) => ({ ...b, done: b.done + 1 }));
    }
    setBulk(null);
  }

  async function saveAllSuggested() {
    const rows = data.students.filter((s) => hasDraft(s));
    if (!rows.length) return setError("There are no unsaved AI suggestions.");
    if (!window.confirm(`Save the AI marks for ${rows.length} student(s)? Any score you have edited is saved as you edited it. Saved marks count toward the course result.`)) return;
    try {
      for (const s of rows) {
        const e = edits[s.submission_id] || {};
        await staffApi.gradeSubmission(s.submission_id, shownScore(s, e), shownFeedback(s, e));
      }
      setEdits({});
      await load();
      onChanged?.();
    } catch (err) {
      setError(err.message);
    }
  }

  async function saveRubric() {
    try {
      await staffApi.updateAssignment(assignmentId, { rubric });
      setNote("Rubric saved.");
      setRubric(null);
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  if (!data) return error ? <div className="error-box">{error}</div> : <p className="dash-sub">Loading…</p>;
  const max = data.assignment.max_score;
  const rubricText = rubric ?? data.assignment.rubric ?? "";
  const drafts = data.students.filter(hasDraft).length;
  return (
    <div style={{ marginTop: 8 }}>
      {error && <div className="error-box">{error}</div>}
      <details style={{ marginBottom: 8 }}>
        <summary className="dash-sub" style={{ cursor: "pointer" }}>Marking rubric for AI marking{data.assignment.rubric ? " (set)" : " (none yet)"}</summary>
        <textarea className="input" rows={3} style={{ width: "100%", marginTop: 6 }} value={rubricText}
          placeholder="What earns marks, e.g. 'Introduction 2, Method 4, Analysis 3, References 1'"
          onChange={(e) => { setRubric(e.target.value); setNote(null); }} />
        <div className="row" style={{ gap: 8, alignItems: "center" }}>
          <button className="btn tiny" disabled={rubric === null} onClick={saveRubric}>Save rubric</button>
          {note && <span className="dash-sub">{note}</span>}
        </div>
      </details>
      <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
        <button className="btn tiny" disabled={!max || !!bulk} onClick={suggestAll}>
          {bulk ? `AI marking ${bulk.done} of ${bulk.total}…` : "AI suggest all unmarked"}
        </button>
        <button className="btn tiny" disabled={!drafts} onClick={saveAllSuggested}>Save all suggested{drafts ? ` (${drafts})` : ""}</button>
        <span className="dash-sub">
          {max ? "AI marks are drafts. Only a mark you save counts toward the course result." : "Set the marks for this assignment to use AI marking."}
        </span>
      </div>
      <div style={{ overflowX: "auto" }}>
        <table className="table" style={{ width: "100%", minWidth: 700 }}>
          <thead>
            <tr><th>Student</th><th>Submission</th><th>Score{max ? ` / ${max}` : ""}</th><th>Feedback</th><th></th></tr>
          </thead>
          <tbody>
            {data.students.map((s) => {
              const e = edits[s.submission_id] || {};
              const draft = hasDraft(s);
              const conf = s.ai_confidence !== null && s.ai_confidence !== undefined ? Math.round(Number(s.ai_confidence) * 100) : null;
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
                        value={shownScore(s, e)} onChange={(ev) => setEdits({ ...edits, [s.submission_id]: { ...e, score: ev.target.value } })} />
                    )}
                    {draft && (
                      <div className="dash-sub" style={{ marginTop: 4 }}>
                        AI draft{conf !== null ? ` · ${conf}% sure` : ""}
                        {conf !== null && conf < 60 ? " · check by hand" : ""}
                      </div>
                    )}
                  </td>
                  <td>
                    {s.submission_id && (
                      <input className="input" style={{ width: "100%", minWidth: 180 }} value={shownFeedback(s, e)}
                        onChange={(ev) => setEdits({ ...edits, [s.submission_id]: { ...e, feedback: ev.target.value } })} />
                    )}
                  </td>
                  <td style={{ whiteSpace: "nowrap" }}>
                    {s.submission_id && (
                      <span className="row" style={{ gap: 6 }}>
                        <button className="btn tiny" disabled={!max || !!aiBusy[s.submission_id] || !!bulk} onClick={() => suggest(s).catch(() => {})}>
                          {aiBusy[s.submission_id] ? "Marking…" : s.ai_at ? "AI again" : "AI suggest"}
                        </button>
                        <button className="btn tiny" onClick={() => grade(s)}>{s.graded_at ? "Update" : draft ? "Approve & save" : "Save"}</button>
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
