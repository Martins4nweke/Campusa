import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(method, path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { Authorization: `Bearer ${getToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Something went wrong (${res.status}).`);
  return data;
}

async function downloadExcel(s) {
  const res = await fetch(`${BASE}/platform-admin/surveys/${s.id}/export.xlsx`, { headers: { Authorization: `Bearer ${getToken()}` } });
  if (!res.ok) {
    const d = await res.json().catch(() => ({}));
    throw new Error(d.error || "Couldn't download the results.");
  }
  const blob = await res.blob();
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `varsitor-survey-${s.title.replace(/[^a-z0-9]+/gi, "-").slice(0, 40)}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
}

const emptyQ = () => ({ type: "rating", prompt: "", optionsText: "", required: false });
const localInput = (d) => new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);

// Platform admin: write and schedule an anonymous feedback survey, then download the answers as Excel.
export default function PlatformSurveys() {
  const [list, setList] = useState([]);
  const [starter, setStarter] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [busy, setBusy] = useState(false);
  const [form, setForm] = useState(() => ({
    title: "", intro: "", staff: true, student: true,
    startsAt: localInput(new Date()), endsAt: localInput(new Date(Date.now() + 14 * 86400000)),
    questions: [],
  }));

  const load = useCallback(async () => {
    try {
      const d = await call("GET", "/platform-admin/surveys");
      setList(d.surveys);
      setStarter(d.starterQuestions);
    } catch (err) {
      setError(err.message);
    }
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  const setQ = (i, patch) => setForm((f) => ({ ...f, questions: f.questions.map((q, k) => (k === i ? { ...q, ...patch } : q)) }));
  function useStarter() {
    setForm((f) => ({ ...f, title: f.title || "Help us improve Varsitor", questions: starter.map((q) => ({ type: q.type, prompt: q.prompt, optionsText: (q.options || []).join("\n"), required: !!q.required })) }));
  }

  async function create(e) {
    e.preventDefault();
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      await call("POST", "/platform-admin/surveys", {
        title: form.title,
        intro: form.intro,
        audiences: [form.staff && "staff", form.student && "student"].filter(Boolean),
        startsAt: new Date(form.startsAt).toISOString(),
        endsAt: new Date(form.endsAt).toISOString(),
        questions: form.questions.map((q) => ({ type: q.type, prompt: q.prompt, required: q.required, options: q.optionsText.split("\n") })),
      });
      setNotice("Survey scheduled. It appears for everyone at the start time.");
      setForm((f) => ({ ...f, title: "", intro: "", questions: [] }));
      await load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }
  async function act(fn) {
    setError(null);
    try {
      await fn();
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  const when = (d) => new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" });

  return (
    <div className="card builder-card">
      <span className="eyebrow">Feedback surveys</span>
      <p className="dash-sub">
        Schedule a short anonymous survey (2-3 minutes). It shows first when staff and students sign in; they can answer, skip, or opt out.
        Answers come back as an Excel file with only a role and institution attached, never a name. Applicants are not included until they become students.
      </p>
      {error && <div className="error-box">{error}</div>}
      {notice && <p className="dash-notice">{notice}</p>}

      <form onSubmit={create} style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        <input placeholder="Survey title" value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
        <input placeholder="Short intro shown to people (optional)" value={form.intro} onChange={(e) => setForm({ ...form, intro: e.target.value })} />
        <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", fontSize: 13 }}>
          <label>Starts <input type="datetime-local" value={form.startsAt} onChange={(e) => setForm({ ...form, startsAt: e.target.value })} /></label>
          <label>Ends <input type="datetime-local" value={form.endsAt} onChange={(e) => setForm({ ...form, endsAt: e.target.value })} /></label>
          <label><input type="checkbox" checked={form.staff} onChange={(e) => setForm({ ...form, staff: e.target.checked })} /> Staff</label>
          <label><input type="checkbox" checked={form.student} onChange={(e) => setForm({ ...form, student: e.target.checked })} /> Students</label>
        </div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button type="button" className="btn tiny" onClick={useStarter}>Use the starter questions</button>
          <button type="button" className="btn tiny" onClick={() => setForm((f) => ({ ...f, questions: [...f.questions, emptyQ()] }))}>Add a question</button>
        </div>
        {form.questions.map((q, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", gap: 4, borderLeft: "3px solid var(--signal, #b4842a)", paddingLeft: 8 }}>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              <input style={{ flex: 1, minWidth: 220 }} placeholder={`Question ${i + 1}`} value={q.prompt} onChange={(e) => setQ(i, { prompt: e.target.value })} />
              <select value={q.type} onChange={(e) => setQ(i, { type: e.target.value })}>
                <option value="rating">Rating 1-5</option>
                <option value="choice">Pick one</option>
                <option value="multi">Pick many</option>
                <option value="text">Comment box</option>
              </select>
              <label style={{ fontSize: 12 }}><input type="checkbox" checked={q.required} onChange={(e) => setQ(i, { required: e.target.checked })} /> Required</label>
              <button type="button" className="btn tiny" onClick={() => setForm((f) => ({ ...f, questions: f.questions.filter((_, k) => k !== i) }))}>Remove</button>
            </div>
            {(q.type === "choice" || q.type === "multi") && (
              <textarea rows={3} placeholder="One option per line" value={q.optionsText} onChange={(e) => setQ(i, { optionsText: e.target.value })} />
            )}
          </div>
        ))}
        <div>
          <button className="btn primary" type="submit" disabled={busy || !form.questions.length}>{busy ? "Scheduling..." : "Schedule survey"}</button>
        </div>
      </form>

      <div style={{ marginTop: 16, display: "flex", flexDirection: "column", gap: 8 }}>
        {list.length === 0 && <p className="dash-sub">No surveys yet.</p>}
        {list.map((s) => (
          <div key={s.id} style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", borderTop: "1px solid var(--line, #ddd)", paddingTop: 8 }}>
            <div style={{ flex: 1, minWidth: 220 }}>
              <strong>{s.title}</strong> <em className="dash-sub">({s.status})</em>
              <div className="dash-sub" style={{ margin: 0 }}>
                {when(s.startsAt)} to {when(s.endsAt)} - {s.audiences.join(" + ")} - {s.questionCount} questions
                <br />Shown to {s.shown}, answered {s.responses}, opted out {s.declined}
              </div>
            </div>
            <button type="button" className="btn tiny" style={{ background: "var(--signal, #b4842a)", color: "#fff", borderColor: "var(--signal, #b4842a)" }}
              onClick={() => act(() => downloadExcel(s))}>Download Excel</button>
            {s.status !== "closed" && <button type="button" className="btn tiny" onClick={() => act(() => call("POST", `/platform-admin/surveys/${s.id}/close`))}>Close now</button>}
            <button type="button" className="btn tiny" onClick={() => { if (window.confirm(`Delete "${s.title}" and all its answers?`)) act(() => call("DELETE", `/platform-admin/surveys/${s.id}`)); }}>Delete</button>
          </div>
        ))}
      </div>
    </div>
  );
}