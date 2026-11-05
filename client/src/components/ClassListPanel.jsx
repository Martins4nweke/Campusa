import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import ClassListUpload from "./ClassListUpload.jsx";

// Department students (2026-11-02): name, matric number, programme, level and status, with filters, and an Excel export
// of the whole programme or just one class.
const STATUSES = [["", "Any status"], ["active", "Active"], ["suspended", "Suspended"], ["withdrawn", "Withdrawn"], ["on_probation", "On probation"], ["graduated", "Graduated"]];

export default function ClassListPanel({ departmentId, programmes }) {
  const [f, setF] = useState({ programmeId: "", level: "", stage: "", subjectId: "", streamId: "", status: "", q: "" });
  // Professional exam and subject filters (2026-11-05).
  const [opts, setOpts] = useState({ exams: [], subjects: [] });
  const [data, setData] = useState(null);
  const [streams, setStreams] = useState([]);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const mine = programmes.filter((p) => p.departmentId === departmentId);

  useEffect(() => {
    staffApi.hodStreams(departmentId).then((r) => setStreams(r.streams)).catch(() => setStreams([]));
    staffApi.hodClassListOptions(departmentId).then((r) => setOpts({ exams: r.exams || [], subjects: r.subjects || [] })).catch(() => setOpts({ exams: [], subjects: [] }));
  }, [departmentId]);
  const load = useCallback(async () => {
    try {
      setErr("");
      setData(await staffApi.hodClassList(departmentId, f));
    } catch (e) {
      setErr(e.message);
    }
  }, [departmentId, f]);
  useEffect(() => {
    const t = setTimeout(load, f.q ? 300 : 0);
    return () => clearTimeout(t);
  }, [load, f.q]);

  async function exportXlsx() {
    setBusy(true);
    setErr("");
    try {
      await staffApi.hodClassListXlsx(departmentId, f);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));
  const streamOptions = streams.filter((s) => !f.programmeId || s.programmeId === f.programmeId);
  return (
    <section className="card" style={{ padding: 16, marginBottom: 14 }}>
      <h3 style={{ marginTop: 0 }}>Class list</h3>
      <p className="dash-sub" style={{ marginTop: 0 }}>Students in your department. Narrow it to a programme, a level, a professional exam or a subject, then export to Excel.</p>
      <ClassListUpload departmentId={departmentId} onDone={load} />
      <div className="new-exam-form" style={{ marginBottom: 8 }}>
        <select value={f.programmeId} onChange={set("programmeId")}>
          <option value="">All programmes</option>
          {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <select value={f.level} onChange={set("level")}>
          <option value="">All levels</option>
          {(data?.levels || [100, 200, 300, 400, 500]).map((l) => <option key={l} value={l}>{l} level</option>)}
        </select>
        {opts.exams.length > 0 && (
          <select value={f.stage} onChange={set("stage")} aria-label="Professional exam">
            <option value="">Any professional exam</option>
            {opts.exams.map((x) => <option key={x.stage} value={x.stage}>{x.label}</option>)}
          </select>
        )}
        {opts.subjects.length > 0 && (
          <select value={f.subjectId} onChange={set("subjectId")} aria-label="Subject">
            <option value="">Any subject</option>
            {opts.subjects.map((s) => <option key={s.id} value={s.id}>{s.name} ({s.code})</option>)}
          </select>
        )}
        {streamOptions.length > 0 && (
          <select value={f.streamId} onChange={set("streamId")}>
            <option value="">All streams</option>
            {streamOptions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
        )}
        <select value={f.status} onChange={set("status")}>
          {STATUSES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
        </select>
        <input placeholder="Search name or matric number" value={f.q} onChange={set("q")} />
        <button className="btn primary" type="button" disabled={busy || !data?.total} onClick={exportXlsx}>{busy ? "Preparing..." : "Export to Excel"}</button>
      </div>
      {err && <p className="error-box">{err}</p>}
      {data && <p className="dash-sub">{data.total} student{data.total === 1 ? "" : "s"}</p>}
      {data && data.total > 0 && (
        <div style={{ overflowX: "auto" }}>
          <table className="results-table">
            <thead><tr><th>S/N</th><th>Name</th><th>Matric number</th><th>Programme</th><th>Level</th><th>Status</th>{f.subjectId && <th>Subject courses registered</th>}</tr></thead>
            <tbody>
              {data.students.slice(0, 500).map((s, i) => (
                <tr key={s.id}>
                  <td>{i + 1}</td>
                  <td>{s.name}</td>
                  <td>{s.matric}</td>
                  <td>{s.programme || "-"}</td>
                  <td>{s.level ? `${s.level}` : "-"}{s.professionalExam ? ` · ${s.professionalExam}` : ""}{s.stream ? ` · ${s.stream}` : ""}</td>
                  <td>{s.status}</td>
                  {f.subjectId && <td>{s.subjectCourses || "-"}</td>}
                </tr>
              ))}
            </tbody>
          </table>
          {data.total > 500 && <p className="dash-sub">Showing the first 500. Narrow the filters, or export to Excel for everyone.</p>}
        </div>
      )}
    </section>
  );
}