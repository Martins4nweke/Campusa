import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// HOD: course registration forms students sent for stamping. "Sign" puts the HOD's signature and the department seal on
// the form; both must be uploaded first (HOD page, Settings tab).
export default function RegFormsPanel() {
  const [forms, setForms] = useState(null);
  const [hasSig, setHasSig] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const load = useCallback(async () => {
    try {
      setForms((await staffApi.hodRegForms()).forms);
    } catch (e) {
      setErr(e.message);
    }
  }, []);
  useEffect(() => {
    load();
    staffApi.getMySignature().then((r) => setHasSig(!!r.signature)).catch(() => {});
  }, [load]);
  async function sign(f) {
    setErr("");
    if (!hasSig) {
      setErr("Upload your signature first: Settings tab, \"My signature\". Then sign.");
      return;
    }
    try {
      await staffApi.hodSignRegForm(f.id);
      setMsg(`Signed and stamped for ${f.name}.`);
      load();
    } catch (e) {
      setErr(e.message);
    }
  }
  async function reject(f) {
    const note = window.prompt("Why are you returning this form? (the student will see it)", "Please check your courses and send it again.");
    if (note === null) return;
    try {
      await staffApi.hodRejectRegForm(f.id, note);
      load();
    } catch (e) {
      setErr(e.message);
    }
  }
  if (!forms || forms.length === 0) return err ? <p className="error-box">{err}</p> : null;
  return (
    <section className="card" style={{ padding: 16, marginTop: 14 }}>
      <h3 style={{ marginTop: 0 }}>Course registration forms to stamp</h3>
      <p className="dash-sub" style={{ marginTop: 0 }}>Students send their form here. Sign course registration puts your signature and the department seal on it; the student then downloads the signed and stamped form.</p>
      {!hasSig && <p className="error-box">You have not uploaded your signature yet. Upload it in the Settings tab ("My signature") before you sign these forms.</p>}
      {msg && <p className="dash-notice">{msg}</p>}
      {err && <p className="error-box">{err}</p>}
      <table className="results-table">
        <thead><tr><th>Student</th><th>Matric</th><th>Level</th><th>Courses</th><th>Status</th><th></th></tr></thead>
        <tbody>
          {forms.map((f) => (
            <tr key={f.id}>
              <td>{f.name}</td>
              <td>{f.matric}</td>
              <td>{f.level || "-"}</td>
              <td>{f.courses}</td>
              <td>{f.status === "pending_hod" ? "Waiting for you" : "Stamped"}</td>
              <td style={{ whiteSpace: "nowrap" }}>
                {f.status === "pending_hod" && (
                  <>
                    <button className="btn primary" type="button" onClick={() => sign(f)}>Sign course registration</button>{" "}
                    <button className="btn" type="button" onClick={() => reject(f)}>Return</button>
                  </>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}