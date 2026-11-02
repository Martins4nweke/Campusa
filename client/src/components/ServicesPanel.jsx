import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

const field = { border: "1px solid var(--border)", borderRadius: 7, padding: "8px 10px", fontSize: 13, background: "var(--surface, #fff)" };

// HOD: teaching other departments (service courses) and seeing the courses other departments teach our students.
export default function ServicesPanel({ departmentId, departmentName }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState({ courseId: "", receivingDepartmentId: "", note: "" });
  const [view, setView] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { setData(await staffApi.hodServices(departmentId)); setErr(""); } catch (e) { setErr(e.message); }
  }, [departmentId]);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault(); setErr(""); setMsg("");
    try {
      await staffApi.hodAddService(departmentId, form);
      setMsg("Saved. The receiving department can now see this course.");
      setForm({ courseId: "", receivingDepartmentId: "", note: "" });
      load();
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

  return (
    <CollapsibleSection title={`Service courses — ${departmentName}`}>
      <p className="dash-sub" style={{ marginTop: 0 }}>
        A department can teach a course to students of another department. The teaching department keeps the lecturers and the scores. The receiving department sees the course and, once results are released, how its own students did.
      </p>
      {msg && <p className="dash-notice">{msg}</p>}
      {err && <p className="error-box">{err}</p>}
      {!data && !err && <p className="dash-sub">Loading…</p>}
      {data && (
        <>
          <h4 style={{ margin: "14px 0 6px" }}>Courses we teach other departments</h4>
          {data.provides.length === 0 ? (
            <p className="dash-sub">None yet.</p>
          ) : (
            <table className="results-table">
              <thead><tr><th>Course</th><th>Receiving department</th><th>Their students on the class list</th><th></th></tr></thead>
              <tbody>
                {data.provides.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.code}</strong> {p.title}</td>
                    <td>{p.departmentName}</td>
                    <td>{p.students}</td>
                    <td><button className="btn tiny" type="button" onClick={() => remove(p.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          <form onSubmit={add} className="new-exam-form">
            <select style={field} required value={form.courseId} onChange={(e) => setForm((f) => ({ ...f, courseId: e.target.value }))}>
              <option value="">Our course to serve</option>
              {data.courses.map((c) => <option key={c.id} value={c.id}>{c.code} — {c.title}</option>)}
            </select>
            <select style={field} required value={form.receivingDepartmentId} onChange={(e) => setForm((f) => ({ ...f, receivingDepartmentId: e.target.value }))}>
              <option value="">Department receiving the service</option>
              {data.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
            </select>
            <input placeholder="Note (optional), e.g. 200 level only" maxLength={300} value={form.note} onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))} />
            <button className="btn" type="submit">Serve this department</button>
          </form>

          <h4 style={{ margin: "20px 0 6px" }}>Courses other departments teach our students</h4>
          {data.receives.length === 0 ? (
            <p className="dash-sub">None yet.</p>
          ) : (
            <table className="results-table">
              <thead><tr><th>Course</th><th>Taught by</th><th>Coordinator</th><th>Our students</th><th></th></tr></thead>
              <tbody>
                {data.receives.map((r) => (
                  <tr key={r.id}>
                    <td><strong>{r.code}</strong> {r.title}</td>
                    <td>{r.providerName}</td>
                    <td>{r.coordinator || "-"}</td>
                    <td>{r.students}</td>
                    <td><button className="btn tiny" type="button" onClick={() => open(r)}>{r.released ? "View results" : "Not released yet"}</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}

          {view && (
            <div className="card" style={{ marginTop: 14, padding: 14 }}>
              <strong>{view.code} — {view.title}</strong>
              {!view.released ? (
                <p className="dash-sub">The teaching department has not released these results yet.</p>
              ) : view.rows.length === 0 ? (
                <p className="dash-sub">None of your students are on this course's class list yet.</p>
              ) : (
                <table className="results-table" style={{ marginTop: 8 }}>
                  <thead><tr><th>Matric</th><th>Name</th><th>CA</th><th>Exam</th><th>Total</th></tr></thead>
                  <tbody>
                    {view.rows.map((r) => (
                      <tr key={r.matricNumber}><td>{r.matricNumber}</td><td>{r.fullName}</td><td>{Math.round(r.caPercent)}</td><td>{Math.round(r.mainPercent)}</td><td>{Math.round(r.combined)}</td></tr>
                    ))}
                  </tbody>
                </table>
              )}
              <button className="btn tiny" type="button" style={{ marginTop: 8 }} onClick={() => setView(null)}>Close</button>
            </div>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}