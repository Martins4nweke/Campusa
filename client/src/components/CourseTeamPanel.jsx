import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// HOD: who is on a course, and removing a lecturer from it. Removing the coordinator means choosing who takes the course over.
export default function CourseTeamPanel({ departmentId, courseId, onClose, onChanged }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState("");
  const [replace, setReplace] = useState(null); // { id, email }
  const load = useCallback(async () => {
    try {
      setData(await staffApi.hodCourseTeam(departmentId, courseId));
    } catch (e) {
      setErr(e.message);
    }
  }, [departmentId, courseId]);
  useEffect(() => {
    load();
  }, [load]);
  async function remove(m, replacementEmail) {
    if (!replacementEmail && !window.confirm(`Remove ${m.fullName} from ${data.code}?`)) return;
    setErr("");
    try {
      await staffApi.hodRemoveCourseMember(departmentId, courseId, m.id, replacementEmail);
      setReplace(null);
      await load();
      onChanged?.();
    } catch (e) {
      setErr(e.message);
    }
  }
  const label = { coordinator: "Coordinator", co_lecturer: "Co-lecturer", invigilator: "Invigilator" };
  return (
    <div style={{ marginTop: 6, padding: 8, border: "1px solid var(--border)", borderRadius: 6 }}>
      <strong>Team on {data?.code || "this course"}</strong>
      {err && <p className="error-box">{err}</p>}
      {data && data.members.map((m) => (
        <div key={m.id} style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", padding: "4px 0" }}>
          <span style={{ flex: 1, minWidth: 160 }}>{m.fullName} <span className="dash-sub">· {label[m.role] || m.role}</span></span>
          {m.role === "coordinator" ? (
            replace?.id === m.id ? (
              <>
                <input type="email" autoFocus placeholder="Email of who takes over" value={replace.email} onChange={(e) => setReplace((r) => ({ ...r, email: e.target.value }))} style={{ width: 200 }} />
                <button className="btn tiny primary" type="button" disabled={!replace.email.trim()} onClick={() => remove(m, replace.email.trim())}>Remove and reassign</button>
                <button className="btn tiny" type="button" onClick={() => setReplace(null)}>Cancel</button>
              </>
            ) : (
              <button className="btn tiny" type="button" onClick={() => setReplace({ id: m.id, email: "" })}>Remove (reassign course)</button>
            )
          ) : (
            <button className="btn tiny" type="button" onClick={() => remove(m)}>Remove</button>
          )}
        </div>
      ))}
      <button className="btn tiny" type="button" style={{ marginTop: 6 }} onClick={onClose}>Close</button>
    </div>
  );
}