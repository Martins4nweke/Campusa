import { useCallback, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { studyApi, getStudyToken } from "../lib/studyApi.js";

// Ossevia validation study (stage 96): the research team's forms. Moderators fill the task record, observers the checklist,
// testers the technical check. Each row saves as it is typed. Participants are shown by research code only.
const wrap = { minHeight: "100vh", display: "flex", justifyContent: "center", padding: 16 };
const card = { width: "100%", maxWidth: 860, padding: 22, display: "flex", flexDirection: "column", gap: 14, alignSelf: "flex-start" };
const box = { border: "1px solid var(--border)", borderRadius: 8, padding: 10, display: "flex", flexDirection: "column", gap: 8 };
const newId = () => "t" + Math.random().toString(36).slice(2, 10) + Date.now().toString(36).slice(-4);
const GROUP = { anatomy: "Anatomy", kinesiology: "Kinesiology", clinical: "Clinical" };

function useSaver(fn) {
  const timer = useRef(null);
  const [state, setState] = useState("");
  const run = useCallback(async (payload) => { try { await fn(payload); setState(`Saved ${new Date().toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`); } catch (e) { setState(`Not saved: ${e.message}`); } }, [fn]);
  const later = useCallback((p) => { clearTimeout(timer.current); setState("Saving..."); timer.current = setTimeout(() => run(p), 800); }, [run]);
  useEffect(() => () => clearTimeout(timer.current), []);
  return [state, later, run];
}
const In = ({ label, children }) => <label style={{ display: "flex", flexDirection: "column", gap: 2, fontSize: 13 }}>{label}{children}</label>;
const inp = { padding: "4px 6px", border: "1px solid var(--border)", borderRadius: 6 };
const Opts = ({ value, onChange, list }) => <select value={value || ""} onChange={(e) => onChange(e.target.value)} style={inp}><option value="">Choose</option>{list.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select>;

function TaskRow({ id, n, name, init }) {
  const [a, setA] = useState(init || {});
  const [state, later] = useSaver((p) => studyApi.teamSaveTask(id, n, p));
  const set = (k, v) => { const x = { ...a, [k]: v }; setA(x); later(x); };
  return (
    <div style={box}>
      <strong>{n}. {name}</strong>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <In label="Success"><Opts value={a.success} onChange={(v) => set("success", v)} list={[["done", "Done"], ["hint", "Done with a hint"], ["not-done", "Not done"]]} /></In>
        <In label="Time (seconds)"><input type="number" min="0" style={{ ...inp, width: 90 }} value={a.seconds ?? ""} onChange={(e) => set("seconds", e.target.value)} /></In>
        <In label="Errors"><input type="number" min="0" style={{ ...inp, width: 70 }} value={a.errors ?? ""} onChange={(e) => set("errors", e.target.value)} /></In>
        <In label="Help asked"><Opts value={a.help} onChange={(v) => set("help", v)} list={[["no", "No"], ["yes", "Yes"]]} /></In>
        <In label="Ease (1 very difficult to 7 very easy)"><select value={a.ease ?? ""} onChange={(e) => set("ease", e.target.value)} style={inp}><option value="">Choose</option>{[1, 2, 3, 4, 5, 6, 7].map((x) => <option key={x}>{x}</option>)}</select></In>
      </div>
      <input placeholder="Notes" style={inp} value={a.notes || ""} onChange={(e) => set("notes", e.target.value)} />
      <span className="dash-sub" style={{ fontSize: 12 }}>{state}</span>
    </div>
  );
}

function Tasks({ tasks, participants }) {
  const [id, setId] = useState("");
  const [saved, setSaved] = useState(null);
  useEffect(() => { setSaved(null); if (id) studyApi.teamParticipant(id).then(setSaved).catch(() => setSaved({ tasks: {} })); }, [id]);
  return (
    <>
      <p style={{ margin: 0 }}>Pick the lecturer, then record each task as they do it. Time limit is 5 minutes per task. Record "Not done" at the limit.</p>
      <In label="Lecturer (research code)"><select value={id} onChange={(e) => setId(e.target.value)} style={inp}><option value="">Choose</option>{participants.map((p) => <option key={p.id} value={p.id}>{p.code} ({GROUP[p.group]})</option>)}</select></In>
      {id && saved && tasks.map((name, i) => <TaskRow key={id + i} id={id} n={i + 1} name={name} init={saved.tasks[String(i + 1)]} />)}
    </>
  );
}

const OBS = [["features", "Features used, and in what order"], ["participation", "How students took part (watched, used their own devices, asked questions)"], ["problems", "Technical problems and how the lecturer handled them"], ["confusion", "Moments of confusion for the lecturer or students"], ["studentRemarks", "Anything students said about Ossevia (no names)"]];
function ObsForm({ id, init }) {
  const [a, setA] = useState(init);
  const [state, later] = useSaver((p) => (p.date ? studyApi.teamSaveObservation(id, p) : Promise.reject(new Error("Enter the session date first"))));
  const set = (k, v) => { const x = { ...a, [k]: v }; setA(x); later(x); };
  return (
    <div style={box}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <In label="Session date"><input type="date" style={inp} value={a.date || ""} onChange={(e) => set("date", e.target.value)} /></In>
        <In label="Minutes in Ossevia"><input type="number" min="0" style={{ ...inp, width: 100 }} value={a.minutesOssevia ?? ""} onChange={(e) => set("minutesOssevia", e.target.value)} /></In>
        <In label="Minutes in the whole session"><input type="number" min="0" style={{ ...inp, width: 100 }} value={a.minutesSession ?? ""} onChange={(e) => set("minutesSession", e.target.value)} /></In>
      </div>
      {OBS.map(([k, l]) => <In key={k} label={l}><textarea rows={2} style={inp} value={a[k] || ""} onChange={(e) => set(k, e.target.value)} /></In>)}
      <span className="dash-sub" style={{ fontSize: 12 }}>{state}</span>
    </div>
  );
}
function Observations({ participants }) {
  const [id, setId] = useState("");
  const [saved, setSaved] = useState(null);
  const [fresh, setFresh] = useState(0);
  useEffect(() => { setSaved(null); setFresh(0); if (id) studyApi.teamParticipant(id).then(setSaved).catch(() => setSaved({ observations: [] })); }, [id]);
  return (
    <>
      <p style={{ margin: 0 }}>One observed session per lecturer. Pick the lecturer, enter the date, then the notes. Do not write names.</p>
      <In label="Lecturer (research code)"><select value={id} onChange={(e) => setId(e.target.value)} style={inp}><option value="">Choose</option>{participants.map((p) => <option key={p.id} value={p.id}>{p.code} ({GROUP[p.group]})</option>)}</select></In>
      {id && saved && saved.observations.map((o) => <ObsForm key={id + o.key} id={id} init={o} />)}
      {id && saved && Array.from({ length: fresh }).map((_, i) => <ObsForm key={"n" + i} id={id} init={{}} />)}
      {id && saved && <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setFresh(fresh + 1)}>Add an observed session</button>}
    </>
  );
}

function TechRow({ rowKey, init, profiles, connections, onDelete }) {
  const [a, setA] = useState(init);
  const [state, later] = useSaver((p) => (p.profile && p.connection ? studyApi.teamSaveTech(rowKey, p) : Promise.reject(new Error("Choose device profile and connection first"))));
  const set = (k, v) => { const x = { ...a, [k]: v }; setA(x); later(x); };
  const n = (k, label, w = 90) => <In label={label}><input type="number" min="0" style={{ ...inp, width: w }} value={a[k] ?? ""} onChange={(e) => set(k, e.target.value)} /></In>;
  return (
    <div style={box}>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <In label="Device profile"><Opts value={a.profile} onChange={(v) => set("profile", v)} list={profiles.map((p) => [p, p])} /></In>
        <In label="Connection"><Opts value={a.connection} onChange={(v) => set("connection", v)} list={connections.map((p) => [p, p])} /></In>
        <In label="Device and browser"><input style={inp} value={a.device || ""} onChange={(e) => set("device", e.target.value)} /></In>
        <In label="Ossevia build and date"><input style={inp} value={a.build || ""} onChange={(e) => set("build", e.target.value)} /></In>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {n("secondsFirst3D", "Seconds to first 3D view")}
        <In label="Smoothness"><Opts value={a.smoothness} onChange={(v) => set("smoothness", v)} list={[["smooth", "Smooth"], ["slight-lag", "Slight lag"], ["unusable", "Unusable"]]} /></In>
        {n("fps", "Frame rate (if measured)", 80)}
        {n("offlineMB", "Offline size (MB)")}
        {n("offlineSeconds", "Offline seconds")}
        <In label="Offline download"><Opts value={a.offlineResult} onChange={(v) => set("offlineResult", v)} list={[["completed", "Completed"], ["failed", "Failed"], ["not-tested", "Not tested"]]} /></In>
        <In label="When connection drops"><Opts value={a.drop} onChange={(v) => set("drop", v)} list={[["kept-working", "Kept working"], ["warned-clearly", "Warned clearly"], ["failed", "Failed"], ["not-tested", "Not tested"]]} /></In>
      </div>
      <input placeholder="Errors or crashes" style={inp} value={a.errors || ""} onChange={(e) => set("errors", e.target.value)} />
      <input placeholder="Notes" style={inp} value={a.notes || ""} onChange={(e) => set("notes", e.target.value)} />
      <div style={{ display: "flex", gap: 10, alignItems: "center" }}><span className="dash-sub" style={{ fontSize: 12 }}>{state}</span><button type="button" className="btn" onClick={onDelete}>Delete this row</button></div>
    </div>
  );
}
function Tech({ setup }) {
  const [rows, setRows] = useState(setup.tech.map((r) => ({ key: r.key })).concat([]));
  const [data] = useState(Object.fromEntries(setup.tech.map((r) => [r.key, r])));
  const remove = async (k) => { if (!window.confirm("Delete this row?")) return; try { await studyApi.teamDeleteTech(k); } catch { /* an unsaved row has nothing to delete */ } setRows((r) => r.filter((x) => x.key !== k)); };
  return (
    <>
      <p style={{ margin: 0 }}>One row per device profile and connection test. Not tied to any participant.</p>
      {rows.map((r) => <TechRow key={r.key} rowKey={r.key} init={data[r.key] || {}} profiles={setup.profiles} connections={setup.connections} onDelete={() => remove(r.key)} />)}
      <button type="button" className="btn" style={{ alignSelf: "flex-start" }} onClick={() => setRows([...rows, { key: newId() }])}>Add a test</button>
    </>
  );
}

export default function StudyTeam() {
  const [setup, setSetup] = useState(null);
  const [error, setError] = useState(null);
  const [tab, setTab] = useState("tasks");
  useEffect(() => { if (getStudyToken()) studyApi.teamSetup().then(setSetup).catch((e) => setError(e.message)); }, []);
  if (!getStudyToken()) return <div style={wrap}><div className="card" style={card}><h2 style={{ margin: 0 }}>Research team forms</h2><p>Sign in with the email the study lead added.</p><Link className="btn primary" to="/start?next=/research/team">Sign in</Link><Link className="btn" to="/start?next=/research/team&mode=signup&role=lecturer">Create an account</Link></div></div>;
  const role = setup?.member?.role;
  const tabs = [["tasks", "Task record"], ["obs", "Observer checklist"], ["tech", "Technical check"]];
  return (
    <div style={wrap}>
      <div className="card" style={card}>
        <h2 style={{ margin: 0 }}>Research team forms</h2>
        {error && <p className="error-box">{error}</p>}
        {!setup && !error && <p>Loading…</p>}
        {setup && (
          <>
            <p className="dash-sub" style={{ margin: 0 }}>Signed in as {setup.member.name} ({role}). Participants appear by research code only. Everything saves as you type.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>{tabs.map(([k, l]) => <button key={k} type="button" className={tab === k ? "btn primary" : "btn"} onClick={() => setTab(k)}>{l}</button>)}</div>
            {tab === "tasks" && <Tasks tasks={setup.tasks} participants={setup.participants} />}
            {tab === "obs" && <Observations participants={setup.participants} />}
            {tab === "tech" && <Tech setup={setup} />}
          </>
        )}
      </div>
    </div>
  );
}
