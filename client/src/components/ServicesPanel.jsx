import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

const field = { border: "1px solid var(--border)", borderRadius: 7, padding: "8px 10px", fontSize: 13, background: "var(--surface, #fff)" };

// HOD: teaching other departments (service courses) and seeing the courses other departments teach our students.
export default function ServicesPanel({ departmentId, departmentName }) {
  const [data, setData] = useState(null);
  // Bulk choice (2026-11-05): tick several courses and several departments, one click serves every pair.
  const [pickCourses, setPickCourses] = useState([]);
  const [pickDepts, setPickDepts] = useState([]);
  // Programmes of the ticked departments that take the courses (2026-11-05); all ticked by default.
  const [pickProgs, setPickProgs] = useState([]);
  const [note, setNote] = useState("");
  const [levelFilter, setLevelFilter] = useState("");
  const [saving, setSaving] = useState(false);
  const [view, setView] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const load = useCallback(async () => {
    try { setData(await staffApi.hodServices(departmentId)); setErr(""); } catch (e) { setErr(e.message); }
  }, [departmentId]);
  useEffect(() => { load(); }, [load]);

  async function add(e) {
    e.preventDefault(); setErr(""); setMsg("");
    if (!pickCourses.length || !pickDepts.length) { setErr("Tick at least one course and one department."); return; }
    setSaving(true);
    try {
      const r = await staffApi.hodAddService(departmentId, { courseIds: pickCourses, receivingDepartmentIds: pickDepts, programmeIds: pickProgs, note });
      const added = r?.added ?? 0, updated = r?.updated ?? 0, already = r?.alreadyServed ?? 0;
      setMsg(`Saved: ${added} added${updated ? `, ${updated} changed to the programmes you ticked` : ""}${already ? `, ${already} already served (unchanged)` : ""}.`);
      setPickCourses([]); setPickDepts([]); setPickProgs([]); setNote("");
      load();
    } catch (x) { setErr(x.message); } finally { setSaving(false); }
  }
  const toggle = (setter) => (id) => setter((cur) => (cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id]));
  const levelLabel = (l) => (l ? `${l}L` : "No level");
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
        To change which programmes take a course already served, tick it and the department again with the right programmes and save.
      </p>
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
              <thead><tr><th>Course</th><th>Receiving department</th><th>Programmes</th><th>Their students on the class list</th><th></th></tr></thead>
              <tbody>
                {data.provides.map((p) => (
                  <tr key={p.id}>
                    <td><strong>{p.code}</strong> {p.title}</td>
                    <td>{p.departmentName}</td>
                    <td>{p.programmes}</td>
                    <td>{p.students}</td>
                    <td><button className="btn tiny" type="button" onClick={() => remove(p.id)}>Remove</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {(() => {
            const levels = [...new Set(data.courses.map((c) => c.level ?? ""))].sort((a, b) => (a === "" ? 1 : b === "" ? -1 : a - b));
            const shown = data.courses.filter((c) => levelFilter === "" || String(c.level ?? "none") === levelFilter);
            const served = new Set(data.provides.map((p) => `${p.courseId}|${p.departmentId}`));
            const fullyServed = (c) => pickDepts.length > 0 && pickDepts.every((d) => served.has(`${c.id}|${d}`));
            const box = { border: "1px solid var(--border)", borderRadius: 7, padding: "6px 10px", maxHeight: 260, overflowY: "auto", background: "var(--surface, #fff)" };
            const row = { display: "flex", gap: 8, alignItems: "center", padding: "3px 0", fontSize: 13, cursor: "pointer" };
            const pairs = pickCourses.length * pickDepts.length;
            return (
              <form onSubmit={add} style={{ display: "grid", gap: 10, marginTop: 12 }}>
                <div>
                  <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 6 }}>
                    <strong style={{ fontSize: 13 }}>Our courses to serve ({pickCourses.length} ticked)</strong>
                    <select style={field} value={levelFilter} onChange={(e) => setLevelFilter(e.target.value)} aria-label="Filter courses by level">
                      <option value="">All levels</option>
                      {levels.map((l) => <option key={l === "" ? "none" : l} value={l === "" ? "none" : String(l)}>{levelLabel(l)}</option>)}
                    </select>
                    <button className="btn tiny" type="button" onClick={() => setPickCourses((cur) => [...new Set([...cur, ...shown.map((c) => c.id)])])}>Select all{levelFilter ? " shown" : ""}</button>
                    <button className="btn tiny" type="button" onClick={() => setPickCourses([])}>Clear</button>
                  </div>
                  <div style={box}>
                    {shown.length === 0 && <p className="dash-sub" style={{ margin: 4 }}>No courses at this level.</p>}
                    {shown.map((c) => (
                      <label key={c.id} style={row}>
                        <input type="checkbox" checked={pickCourses.includes(c.id)} onChange={() => toggle(setPickCourses)(c.id)} />
                        <span><strong>{c.code}</strong> — {c.title} <span className="dash-sub">({levelLabel(c.level)}{c.term ? `, ${c.term}` : ""})</span>
                          {fullyServed(c) && <em className="dash-sub"> · already served</em>}</span>
                      </label>
                    ))}
                  </div>
                </div>
                <div>
                  <div className="row" style={{ gap: 8, alignItems: "center", marginBottom: 6 }}>
                    <strong style={{ fontSize: 13 }}>Departments receiving the service ({pickDepts.length} ticked)</strong>
                    <button className="btn tiny" type="button" onClick={() => { setPickDepts([]); setPickProgs([]); }}>Clear</button>
                  </div>
                  <div style={{ ...box, maxHeight: 180 }}>
                    {data.departments.map((d) => (
                      <label key={d.id} style={row}>
                        <input type="checkbox" checked={pickDepts.includes(d.id)} onChange={() => {
                          const ids = (d.programmes || []).map((p) => p.id);
                          if (pickDepts.includes(d.id)) setPickProgs((cur) => cur.filter((x) => !ids.includes(x)));
                          else setPickProgs((cur) => [...new Set([...cur, ...ids])]);
                          toggle(setPickDepts)(d.id);
                        }} />
                        <span>{d.name}</span>
                      </label>
                    ))}
                  </div>
                </div>
                {data.departments.filter((d) => pickDepts.includes(d.id) && (d.programmes || []).length > 0).length > 0 && (
                  <div>
                    <strong style={{ fontSize: 13 }}>Which of their programmes take these courses?</strong>
                    <p className="dash-sub" style={{ margin: "2px 0 6px", fontSize: 12 }}>Untick a programme whose students don't take them. Ticking all of a department's programmes includes any it adds later.</p>
                    <div style={{ ...box, maxHeight: 200 }}>
                      {data.departments.filter((d) => pickDepts.includes(d.id) && (d.programmes || []).length > 0).map((d) => (
                        <div key={d.id} style={{ marginBottom: 4 }}>
                          <div className="dash-sub" style={{ fontSize: 12, fontWeight: 600 }}>{d.name}</div>
                          {d.programmes.map((p) => (
                            <label key={p.id} style={{ ...row, paddingLeft: 12 }}>
                              <input type="checkbox" checked={pickProgs.includes(p.id)} onChange={() => toggle(setPickProgs)(p.id)} />
                              <span>{p.name}</span>
                            </label>
                          ))}
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                <input placeholder="Note (optional), e.g. 200 level only" maxLength={300} value={note} onChange={(e) => setNote(e.target.value)} />
                <button className="btn" type="submit" disabled={saving || pairs === 0}>
                  {saving ? "Saving…" : pairs === 0 ? "Tick courses and departments" : `Serve selected (${pickCourses.length} course${pickCourses.length === 1 ? "" : "s"} × ${pickDepts.length} department${pickDepts.length === 1 ? "" : "s"})`}
                </button>
              </form>
            );
          })()}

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