import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// HOD: teaching other departments (service courses) and seeing the courses other departments teach our students.
export default function ServicesPanel({ departmentId, departmentName }) {
  const [data, setData] = useState(null);
  const [courseId, setCourseId] = useState("");
  const [toDept, setToDept] = useState("");
  const [note, setNote] = useState("");
  const [view, setView] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { setData(await staffApi.hodServices(departmentId)); } catch (e) { setErr(e.message); }
  }, [departmentId]);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault(); setErr(""); setMsg("");
    try {
      await staffApi.hodAddService(departmentId, { courseId, receivingDepartmentId: toDept, note });
      setMsg("Saved."); setCourseId(""); setToDept(""); setNote(""); load();
    } catch (x) { setErr(x.message); }
  }
  async function remove(id) {
    if (!window.confirm("Stop serving this department with this course?")) return;
    try { await staffApi.hodRemoveService(departmentId, id); load(); } catch (x) { setErr(x.message); }
  }
  async function open(r) {
    setErr("");
    try { setView(await staffApi.hodServiceResults(departmentId, r.courseId)); } catch (x) { setErr(x.message); }
  }
  if (!data) return err ? <p className="dash-sub" style={{ color: "var(--danger, #c33)" }}>{err}</p> : null;

  return (
    <section className="card" style={{ marginTop: 16 }}>
      <h2 style={{ marginTop: 0 }}>Service courses between departments</h2>
      <p className="dash-sub">{departmentName} can teach a course to students of another department, and other departments can teach ours.</p>

      <h3>Courses we teach other departments</h3>
      {data.provides.length === 0 && <p className="dash-sub">None yet.</p>}
      {data.provides.map((p) => (
        <div key={p.id} className="row" style={{ gap: 8, alignItems: "center" }}>
          <span style={{ flex: 1 }}><strong>{p.code}</strong> {p.title} to <strong>{p.departmentName}</strong> <small>({p.students} of their students on the class list)</small></span>
          <button className="btn" onClick={() => remove(p.id)}>Remove</button>
        </div>
      ))}
      <form onSubmit={add} style={{ display: "grid", gap: 8, marginTop: 10 }}>
        <label>Our course
          <select value={courseId} onChange={(e) => setCourseId(e.target.value)} required>
            <option value="">Choose a course</option>
            {data.courses.map((c) => <option key={c.id} value={c.id}>{c.code} {c.title}</option>)}
          </select>
        </label>
        <label>Department receiving the service
          <select value={toDept} onChange={(e) => setToDept(e.target.value)} required>
            <option value="">Choose a department</option>
            {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
          </select>
        </label>
        <label>Note (optional)<input value={note} onChange={(e) => setNote(e.target.value)} maxLength={300} /></label>
        <button className="btn primary" type="submit">Serve this department</button>
      </form>

      <h3 style={{ marginTop: 18 }}>Courses other departments teach our students</h3>
      {data.receives.length === 0 && <p className="dash-sub">None yet.</p>}
      {data.receives.map((r) => (
        <div key={r.id} className="row" style={{ gap: 8, alignItems: "center" }}>
          <span style={{ flex: 1 }}><strong>{r.code}</strong> {r.title} from <strong>{r.providerName}</strong>{r.coordinator ? ` · ${r.coordinator}` : ""} <small>({r.students} of our students)</small></span>
          <button className="btn" onClick={() => open(r)}>{r.released ? "See our students' results" : "Results not released yet"}</button>
        </div>
      ))}

      {view && (
        <div style={{ marginTop: 12 }}>
          <strong>{view.code} {view.title}</strong>
          {!view.released ? <p className="dash-sub">The teaching department has not released these results yet.</p> : (
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
              <thead><tr style={{ textAlign: "left" }}><th>Matric</th><th>Name</th><th>CA</th><th>Exam</th><th>Total</th></tr></thead>
              <tbody>{view.rows.map((r) => (
                <tr key={r.matricNumber}><td>{r.matricNumber}</td><td>{r.fullName}</td><td>{Math.round(r.caPercent)}</td><td>{Math.round(r.mainPercent)}</td><td>{Math.round(r.combined)}</td></tr>
              ))}</tbody>
            </table>
          )}
          <button className="btn" onClick={() => setView(null)}>Close</button>
        </div>
      )}
      {msg && <p className="dash-sub">{msg}</p>}
      {err && <p className="dash-sub" style={{ color: "var(--danger, #c33)" }}>{err}</p>}
    </section>
  );
}