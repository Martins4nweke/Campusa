import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Streams / batches of a programme (2026-11-02). Each stream has its own level and professional exam stage.
// The HOD moves a whole stream forward in one step and its students follow.
import { ORD, stagesOf } from "./StandingFields.jsx";
const LEVELS = [100, 200, 300, 400, 500, 600, 700];

export default function StreamsPanel({ departmentId, programmes }) {
  const [streams, setStreams] = useState(null);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [form, setForm] = useState({ programmeId: "", name: "", level: "400", professionalStage: "" });
  const [edit, setEdit] = useState(null); // { id, level, professionalStage }
  const [addTo, setAddTo] = useState(null); // { id, text }

  const load = useCallback(async () => {
    try {
      setStreams((await staffApi.hodStreams(departmentId)).streams);
    } catch (e) {
      setErr(e.message);
    }
  }, [departmentId]);
  useEffect(() => {
    load();
  }, [load]);

  const mine = programmes.filter((p) => p.departmentId === departmentId);
  const rangeOf = (programmeId) => { const p = mine.find((x) => x.id === programmeId); return { first: p?.examFirst, last: p?.examLast, examName: p?.examName }; };
  const say = (m) => {
    setMsg(m);
    setErr("");
  };
  const fail = (e) => {
    setErr(e.message);
    setMsg("");
  };
  async function create(e) {
    e.preventDefault();
    try {
      await staffApi.hodCreateStream(departmentId, { ...form, level: Number(form.level), professionalStage: form.professionalStage ? Number(form.professionalStage) : null });
      setForm((f) => ({ ...f, name: "" }));
      say("Stream created.");
      load();
    } catch (x) {
      fail(x);
    }
  }
  async function advance() {
    try {
      const r = await staffApi.hodAdvanceStream(edit.id, { level: Number(edit.level), professionalStage: edit.professionalStage ? Number(edit.professionalStage) : null });
      say(`Stream moved. ${r.students} student${r.students === 1 ? "" : "s"} updated.`);
      setEdit(null);
      load();
    } catch (x) {
      fail(x);
    }
  }
  async function assign() {
    try {
      const r = await staffApi.hodStreamStudents(addTo.id, addTo.text);
      say(`${r.assigned} student${r.assigned === 1 ? "" : "s"} added.${r.notAssigned.length ? ` Not added (not found, or in another programme): ${r.notAssigned.join(", ")}` : ""}`);
      setAddTo(null);
      load();
    } catch (x) {
      fail(x);
    }
  }
  async function remove(s) {
    if (!window.confirm(`Delete ${s.name}? Its students stay, but they are no longer in a stream.`)) return;
    try {
      await staffApi.hodDeleteStream(s.id);
      say("Stream deleted.");
      load();
    } catch (x) {
      fail(x);
    }
  }

  return (
    <div style={{ marginTop: 18 }}>
      <h4 style={{ margin: "0 0 4px" }}>Streams (batches)</h4>
      <p className="dash-sub" style={{ marginTop: 0 }}>
        Use streams when classes of one programme are at different points, for example Stream A and Stream B in the same year. Each stream has its own level and professional exam stage, and you move the whole stream forward in one step.
      </p>
      {msg && <p className="dash-notice">{msg}</p>}
      {err && <p className="error-box">{err}</p>}
      {mine.length > 0 && (
        <form onSubmit={create} className="new-exam-form">
          <select required value={form.programmeId} onChange={(e) => setForm((f) => ({ ...f, programmeId: e.target.value }))}>
            <option value="">Programme</option>
            {mine.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
          <input required placeholder="Stream name, e.g. Stream A" maxLength={40} value={form.name} onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))} />
          <select value={form.level} onChange={(e) => setForm((f) => ({ ...f, level: e.target.value }))}>
            {LEVELS.map((l) => <option key={l} value={l}>{l} level</option>)}
          </select>
          {stagesOf(rangeOf(form.programmeId)).length > 0 && (
            <select value={form.professionalStage} onChange={(e) => setForm((f) => ({ ...f, professionalStage: e.target.value }))}>
              <option value="">No professional exam stage</option>
              {stagesOf(rangeOf(form.programmeId)).map((n) => <option key={n} value={n}>{ORD[n]} {rangeOf(form.programmeId).examName || "professional exam"}</option>)}
            </select>
          )}
          <button className="btn" type="submit">Add stream</button>
        </form>
      )}
      {streams && streams.length === 0 && <p className="dash-sub">No streams yet.</p>}
      {streams && streams.length > 0 && (
        <table className="results-table" style={{ marginTop: 10 }}>
          <thead><tr><th>Programme</th><th>Stream</th><th>Level</th><th>Professional exam</th><th>Students</th><th></th></tr></thead>
          <tbody>
            {streams.map((s) => (
              <tr key={s.id}>
                <td>{s.programmeName}</td>
                <td>{s.name}</td>
                {edit?.id === s.id ? (
                  <>
                    <td>
                      <select value={edit.level} onChange={(e) => setEdit((x) => ({ ...x, level: e.target.value }))}>
                        {LEVELS.map((l) => <option key={l} value={l}>{l}</option>)}
                      </select>
                    </td>
                    <td>
                      <select value={edit.professionalStage} onChange={(e) => setEdit((x) => ({ ...x, professionalStage: e.target.value }))}>
                        <option value="">None</option>
                        {stagesOf({ first: s.examFirst, last: s.examLast }).map((n) => <option key={n} value={n}>{ORD[n]} {s.examName || "exam"}</option>)}
                      </select>
                    </td>
                    <td>{s.students}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn primary" type="button" onClick={advance}>Save for all {s.students}</button>{" "}
                      <button className="btn" type="button" onClick={() => setEdit(null)}>Cancel</button>
                    </td>
                  </>
                ) : (
                  <>
                    <td>{s.level}</td>
                    <td>{s.professionalStage ? `${ORD[s.professionalStage]} ${s.examName || "exam"}` : "—"}</td>
                    <td>{s.students}</td>
                    <td style={{ whiteSpace: "nowrap" }}>
                      <button className="btn" type="button" onClick={() => setEdit({ id: s.id, level: String(s.level), professionalStage: s.professionalStage ? String(s.professionalStage) : "" })}>Move forward</button>{" "}
                      <button className="btn" type="button" onClick={() => setAddTo({ id: s.id, text: "" })}>Add students</button>{" "}
                      <button className="btn" type="button" onClick={() => remove(s)}>Delete</button>
                    </td>
                  </>
                )}
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {addTo && (
        <div className="card" style={{ marginTop: 10, padding: 14 }}>
          <strong>Add students to this stream</strong>
          <p className="dash-sub" style={{ margin: "4px 0" }}>Paste matric numbers, one per line or separated by commas. They take the stream's level and professional exam stage. Students can also pick their stream themselves in their portal.</p>
          <textarea rows={5} style={{ width: "100%" }} value={addTo.text} onChange={(e) => setAddTo((x) => ({ ...x, text: e.target.value }))} />
          <button className="btn primary" type="button" onClick={assign} disabled={!addTo.text.trim()}>Add</button>{" "}
          <button className="btn" type="button" onClick={() => setAddTo(null)}>Cancel</button>
        </div>
      )}
    </div>
  );
}