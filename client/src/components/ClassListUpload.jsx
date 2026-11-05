import { useState } from "react";
import { staffApi } from "../lib/staffApi.js";

// Class list upload (2026-11-05): one file for the whole department creates or updates its students, so they can
// sign up (the sign-up code goes to the email on file) and, in programmes with automatic rosters, get their courses.
// Used on the HOD's Students tab and by the Institution admin (who picks the department).
export default function ClassListUpload({ departmentId, onDone }) {
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [result, setResult] = useState(null);
  const [inputKey, setInputKey] = useState(0);

  async function upload(e) {
    e.preventDefault();
    if (!file || !departmentId) return;
    setBusy(true); setErr(""); setResult(null);
    try {
      const r = await staffApi.uploadClassList(departmentId, file);
      setResult(r);
      setFile(null);
      setInputKey((k) => k + 1);
      onDone?.();
    } catch (x) { setErr(x.message); } finally { setBusy(false); }
  }
  async function template() {
    setErr("");
    try { await staffApi.classListTemplate(departmentId); } catch (x) { setErr(x.message); }
  }

  return (
    <div className="card" style={{ padding: 14, margin: "10px 0 14px" }}>
      <strong>Upload the class list</strong>
      <p className="dash-sub" style={{ margin: "4px 0 8px" }}>
        One Excel or CSV file for the whole department: Matric number, Surname, Other names, Email, Programme, Level, and Professional exam (optional).
        It adds new students and updates existing ones. Every student needs an email to sign up, because the sign-up code is sent there.
        In programmes with automatic rosters, students are put on their level's courses straight away.
      </p>
      <form onSubmit={upload} className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
        <input key={inputKey} type="file" accept=".xlsx,.xls,.csv" onChange={(e) => setFile(e.target.files?.[0] || null)} disabled={!departmentId} />
        <button className="btn primary" type="submit" disabled={!file || busy || !departmentId}>{busy ? "Uploading…" : "Upload class list"}</button>
        <button className="btn tiny" type="button" onClick={template} disabled={!departmentId}>Download the template</button>
      </form>
      {err && <p className="error-box" style={{ marginTop: 8 }}>{err}</p>}
      {result && (
        <div style={{ marginTop: 10 }}>
          <p className="dash-notice" style={{ margin: 0 }}>
            {result.created} new student{result.created === 1 ? "" : "s"}, {result.updated} updated
            {result.rosterPlacesAdded ? `, ${result.rosterPlacesAdded} course places added by automatic rosters` : ""}
            {result.skipped.length ? `, ${result.skipped.length} row${result.skipped.length === 1 ? "" : "s"} skipped` : ""}.
          </p>
          {result.noEmail.length > 0 && (
            <p className="error-box" style={{ marginTop: 8 }}>
              {result.noEmail.length} student{result.noEmail.length === 1 ? " has" : "s have"} no email, so they can't sign up yet: {result.noEmail.slice(0, 30).join(", ")}{result.noEmail.length > 30 ? "…" : ""}
            </p>
          )}
          {result.skipped.length > 0 && (
            <details style={{ marginTop: 8 }}>
              <summary>Rows skipped ({result.skipped.length})</summary>
              <table className="results-table" style={{ marginTop: 6 }}>
                <thead><tr><th>Row</th><th>Matric number</th><th>Why</th></tr></thead>
                <tbody>{result.skipped.map((s, i) => <tr key={i}><td>{s.line}</td><td>{s.matric || "-"}</td><td>{s.why}</td></tr>)}</tbody>
              </table>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
