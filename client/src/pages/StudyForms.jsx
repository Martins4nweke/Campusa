import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { studyApi, getStudyToken } from "../lib/studyApi.js";

// Ossevia validation study (stage 94): the questionnaires, opened in a second tab beside the 3D work.
// Answers save by themselves a moment after each change, and people can come back later to finish.
const wrap = { minHeight: "100vh", display: "flex", justifyContent: "center", padding: 16 };
const card = { width: "100%", maxWidth: 720, padding: 22, display: "flex", flexDirection: "column", gap: 14, alignSelf: "flex-start" };
const newId = () => "e" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const stateText = (f) => (f.status === "submitted" ? "Sent" : f.status === "draft" ? "In progress" : "Not started");

function useAutosave(save, delay = 900) {
  const timer = useRef(null);
  const [saved, setSaved] = useState(null);
  const [err, setErr] = useState(null);
  const run = useCallback(async (payload) => {
    try { const r = await save(payload); setSaved(new Date()); setErr(null); return r; } catch (e) { setErr(e.message); return null; }
  }, [save]);
  const queue = useCallback((payload) => { clearTimeout(timer.current); timer.current = setTimeout(() => run(payload), delay); }, [run, delay]);
  const now = useCallback((payload) => { clearTimeout(timer.current); return run(payload); }, [run]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return { queue, now, saved, err };
}
const SavedNote = ({ saved, err }) => (
  <span className="dash-sub" style={{ fontSize: 12 }}>{err ? `Not saved: ${err}` : saved ? `Saved ${saved.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}` : "Your answers save as you go."}</span>
);

function Likert({ form, onDone }) {
  const [a, setA] = useState(form.answers || {});
  const locked = form.status === "submitted";
  const [msg, setMsg] = useState(null);
  const { queue, now, saved, err } = useAutosave((p) => studyApi.researchSaveForm(form.key, p));
  const set = (i, v) => { const n = { ...a, ["q" + (i + 1)]: v }; setA(n); queue({ answers: n }); };
  const answered = Object.keys(a).length;
  async function send() {
    setMsg(null);
    const r = await now({ answers: a, submit: true });
    if (r) onDone(); else setMsg("Please answer every statement, then send.");
  }
  return (
    <>
      <p style={{ margin: 0 }}>{form.intro}</p>
      {form.items.map((t, i) => (
        <fieldset key={i} disabled={locked} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10 }}>
          <legend style={{ fontWeight: 600, padding: "0 6px" }}>{i + 1}. {t}</legend>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 12 }}>
            {form.scale.map((s, k) => (
              <label key={k} style={{ display: "flex", gap: 4, alignItems: "center", fontSize: 13 }}>
                <input type="radio" name={`${form.key}-${i}`} checked={a["q" + (i + 1)] === k + 1} onChange={() => set(i, k + 1)} /> {k + 1} <span className="dash-sub">{k === 0 || k === 4 ? s : ""}</span>
              </label>
            ))}
          </div>
        </fieldset>
      ))}
      {msg && <p className="error-box">{msg}</p>}
      {locked ? <p className="dash-notice" style={{ margin: 0 }}>Sent. Thank you.</p> : (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn primary" onClick={send}>Send ({answered} of {form.items.length} answered)</button>
          <button className="btn" onClick={() => now({ answers: a })}>Save and come back later</button>
          <SavedNote saved={saved} err={err} />
        </div>
      )}
    </>
  );
}

const RATE = [["accuracy", "Accuracy", ["Not accurate", "Needs major change", "Accurate with minor change", "Fully accurate"]], ["relevance", "Relevance", ["Not relevant", "Slightly", "Relevant", "Highly relevant"]], ["clarity", "Clarity", ["Unclear", "Somewhat unclear", "Clear", "Very clear"]]];
function Rating({ form, onDone }) {
  const [a, setA] = useState(form.answers || {});
  const locked = form.status === "submitted";
  const [msg, setMsg] = useState(null);
  const { queue, now, saved, err } = useAutosave((p) => studyApi.researchSaveForm(form.key, p), 1200);
  const set = (id, k, v) => { const n = { ...a, [id]: { ...(a[id] || {}), [k]: v } }; setA(n); queue({ answers: n }); };
  if (form.empty) return <p className="dash-notice" style={{ margin: 0 }}>The items to rate have not been added yet. The study team will add them. Please check again soon.</p>;
  const done = form.items.filter((it) => { const r = a[it.id] || {}; return r.accuracy && r.relevance && r.clarity && r.error; }).length;
  async function send() {
    const r = await now({ answers: a, submit: true });
    if (r) onDone(); else setMsg("Please rate every item (accuracy, relevance, clarity and error flag) before sending.");
  }
  return (
    <>
      <p style={{ margin: 0 }}>{form.intro} Rated {done} of {form.items.length}.</p>
      {form.items.map((it, n) => {
        const r = a[it.id] || {};
        return (
          <fieldset key={it.id} disabled={locked} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 8 }}>
            <legend style={{ fontWeight: 600, padding: "0 6px" }}>{n + 1}. {it.label}</legend>
            {RATE.map(([k, label, words]) => (
              <div key={k} style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 13 }}>
                <strong style={{ width: 80 }}>{label}</strong>
                {words.map((w, i) => (
                  <label key={i} style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="radio" name={`${it.id}-${k}`} checked={r[k] === i + 1} onChange={() => set(it.id, k, i + 1)} /> {i + 1} {w}</label>
                ))}
              </div>
            ))}
            <div style={{ display: "flex", flexWrap: "wrap", gap: 10, alignItems: "center", fontSize: 13 }}>
              <strong style={{ width: 80 }}>Error?</strong>
              {["none", "minor", "major", "critical"].map((w) => (
                <label key={w} style={{ display: "flex", gap: 4, alignItems: "center" }}><input type="radio" name={`${it.id}-err`} checked={r.error === w} onChange={() => set(it.id, "error", w)} /> {w[0].toUpperCase() + w.slice(1)}</label>
              ))}
            </div>
            <textarea rows={2} placeholder="What should change, and why? (optional)" value={r.comment || ""} onChange={(e) => set(it.id, "comment", e.target.value)} />
          </fieldset>
        );
      })}
      {msg && <p className="error-box">{msg}</p>}
      {locked ? <p className="dash-notice" style={{ margin: 0 }}>Sent. Thank you.</p> : (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn primary" onClick={send}>Send all ratings</button>
          <button className="btn" onClick={() => now({ answers: a })}>Save and come back later</button>
          <SavedNote saved={saved} err={err} />
        </div>
      )}
    </>
  );
}

function LogEntry({ form, entry, onChange }) {
  const [a, setA] = useState(entry.answers || {});
  const locked = entry.status === "submitted";
  const [msg, setMsg] = useState(null);
  const { queue, now, saved, err } = useAutosave((p) => studyApi.researchSaveForm(form.key, { entry: entry.key, ...p }));
  const set = (k, v) => { const n = { ...a, [k]: v }; setA(n); queue({ answers: n }); };
  async function send() {
    const r = await now({ answers: a, submit: true });
    if (r) onChange(); else setMsg("Please answer the required questions (marked *) before sending.");
  }
  return (
    <fieldset disabled={locked} style={{ border: "1px solid var(--border)", borderRadius: 8, padding: 12, display: "flex", flexDirection: "column", gap: 10 }}>
      <legend style={{ fontWeight: 600, padding: "0 6px" }}>{a.date || "New log"} {locked ? "(sent)" : ""}</legend>
      {form.fields.map((f) => (
        <div className="field" key={f.key}>
          <label>{f.label}{f.required ? " *" : ""}</label>
          {f.type === "text" && <input value={a[f.key] || ""} onChange={(e) => set(f.key, e.target.value)} />}
          {f.type === "date" && <input type="date" value={a[f.key] || ""} onChange={(e) => set(f.key, e.target.value)} />}
          {f.type === "number" && <input type="number" min="0" max="600" value={a[f.key] ?? ""} onChange={(e) => set(f.key, e.target.value)} />}
          {f.type === "textarea" && <textarea rows={2} value={a[f.key] || ""} onChange={(e) => set(f.key, e.target.value)} />}
          {f.type === "choice" && <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{f.options.map((o) => <label key={o} style={{ display: "flex", gap: 4 }}><input type="radio" name={entry.key + f.key} checked={a[f.key] === o} onChange={() => set(f.key, o)} /> {o}</label>)}</div>}
          {f.type === "scale" && <div style={{ display: "flex", gap: 12 }}>{[1, 2, 3, 4, 5].map((n) => <label key={n} style={{ display: "flex", gap: 4 }}><input type="radio" name={entry.key + f.key} checked={Number(a[f.key]) === n} onChange={() => set(f.key, n)} /> {n}</label>)}</div>}
          {f.type === "multi" && <div style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>{f.options.map((o) => { const cur = a[f.key] || []; return <label key={o} style={{ display: "flex", gap: 4 }}><input type="checkbox" checked={cur.includes(o)} onChange={() => set(f.key, cur.includes(o) ? cur.filter((x) => x !== o) : [...cur, o])} /> {o}</label>; })}</div>}
        </div>
      ))}
      {msg && <p className="error-box">{msg}</p>}
      {!locked && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <button type="button" className="btn primary" onClick={send}>Send this log</button>
          <button type="button" className="btn" onClick={() => now({ answers: a })}>Save and come back later</button>
          <SavedNote saved={saved} err={err} />
        </div>
      )}
    </fieldset>
  );
}

function Log({ form, code, studentCount, reload }) {
  const [fresh, setFresh] = useState([]);
  const link = `${window.location.origin}/research/student/${code}`;
  const [copied, setCopied] = useState(false);
  const entries = [...form.entries, ...fresh.filter((f) => !form.entries.some((e) => e.key === f.key))];
  return (
    <>
      <p style={{ margin: 0 }}>{form.intro}</p>
      <div className="dash-notice" style={{ margin: 0 }}>
        <strong>Student survey link.</strong> Give this link to your students in the last 10 minutes of a session. It is anonymous. {studentCount} {studentCount === 1 ? "answer" : "answers"} so far.
        <div style={{ display: "flex", gap: 8, alignItems: "center", marginTop: 6, flexWrap: "wrap" }}>
          <code style={{ wordBreak: "break-all" }}>{link}</code>
          <button type="button" className="btn" onClick={() => { navigator.clipboard?.writeText(link); setCopied(true); }}>{copied ? "Copied" : "Copy link"}</button>
        </div>
      </div>
      {entries.map((e) => <LogEntry key={e.key} form={form} entry={e} onChange={reload} />)}
      <button type="button" className="btn" onClick={() => setFresh((f) => [...f, { key: newId(), answers: {}, status: "new" }])}>Add a session log</button>
    </>
  );
}

export default function StudyForms() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(null);
  const load = useCallback(async () => {
    try { setData(await studyApi.researchForms()); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { if (getStudyToken()) load(); }, [load]);

  if (!getStudyToken()) return <div style={wrap}><div className="card" style={card}><h2 style={{ margin: 0 }}>Study questionnaires</h2><p>Please sign in first.</p><Link className="btn primary" to="/start?next=/research">Sign in</Link></div></div>;
  const f = data?.forms.find((x) => x.key === open);
  return (
    <div style={wrap}>
      <div className="card" style={card}>
        <h2 style={{ margin: 0 }}>Study questionnaires</h2>
        {error && <p className="error-box">{error}</p>}
        {!data && !error && <p>Loading…</p>}
        {data && !f && (
          <>
            <p style={{ margin: 0 }}>Research code <strong>{data.researchCode}</strong>. Keep this page open in a second tab while you use Ossevia. Your answers save as you go.</p>
            {data.forms.length === 0 && <p className="dash-notice" style={{ margin: 0 }}>No questionnaires are open for you yet. The study team will tell you when they are.</p>}
            {data.forms.map((x) => (
              <button key={x.key} type="button" className="btn" style={{ textAlign: "left", display: "flex", justifyContent: "space-between" }} onClick={() => setOpen(x.key)}>
                <span>{x.title}</span><span className="dash-sub">{x.kind === "log" ? `${x.entries.length} logs` : stateText(x)}</span>
              </button>
            ))}
            <Link to="/research" style={{ fontSize: 13 }}>Back to the study page</Link>
          </>
        )}
        {data && f && (
          <>
            <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => { setOpen(null); load(); }}>All questionnaires</button>
            <h3 style={{ margin: 0 }}>{f.title}</h3>
            {f.kind === "likert" && <Likert form={f} onDone={load} />}
            {f.kind === "rating" && <Rating form={f} onDone={load} />}
            {f.kind === "log" && <Log form={f} code={data.researchCode} studentCount={data.studentCount} reload={load} />}
          </>
        )}
      </div>
    </div>
  );
}
