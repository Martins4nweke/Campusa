import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Admission staff (Admissions HOD, 2026-09-29) — the people who set,
// invigilate and grade the entrance tests. The HOD adds them by email
// (they need a staff account first — staff sign up with their
// institution email) onto one test paper or all of them.

const ROLE_LABEL = { coordinator: "Question setter (lead)", co_lecturer: "Question setter & grader", invigilator: "Invigilator" };

export default function AdmissionStaff() {
  const [data, setData] = useState(null);
  const [papers, setPapers] = useState([]);
  const [form, setForm] = useState({ email: "", courseId: "", role: "invigilator" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  function load() {
    staffApi.listAdmissionStaff().then(setData).catch((err) => setError(err.message));
    staffApi.getEntranceTest().then((r) => setPapers(r.papers || [])).catch(() => {});
  }
  useEffect(load, []);

  async function add(e) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const r = await staffApi.addAdmissionStaff({ email: form.email, courseId: form.courseId || undefined, role: form.role });
      setNotice(
        `${r.staff.name} added as ${ROLE_LABEL[form.role].toLowerCase()} on ${r.papers} test paper${r.papers === 1 ? "" : "s"}.` +
          (r.homeSet ? " Their home department is now the admissions office." : "")
      );
      setForm({ ...form, email: "" });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function remove(person, courseId) {
    setError(null);
    try {
      await staffApi.removeAdmissionStaff(person.id, courseId);
      setNotice(`${person.name} removed${courseId ? " from that test paper" : " from every test paper"}.`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <CollapsibleSection
      title={`Admission staff${data ? ` (${data.staff.length})` : ""}`}
      subtitle="Question setters, graders and invigilators for the entrance tests. Add them by email — they need a staff account first (staff sign up with their institution email)."
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}

      <form onSubmit={add} className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 12 }}>
        <label className="fee-field" style={{ flex: 2, minWidth: 220 }}>
          <span>Staff email</span>
          <input type="email" required placeholder="name@university.edu.ng" value={form.email} onChange={(e) => setForm({ ...form, email: e.target.value })} />
        </label>
        <label className="fee-field" style={{ minWidth: 200 }}>
          <span>Test paper</span>
          <select value={form.courseId} onChange={(e) => setForm({ ...form, courseId: e.target.value })}>
            <option value="">All test papers</option>
            {papers.map((p) => <option key={p.id} value={p.id}>{p.code} — {p.title}</option>)}
          </select>
        </label>
        <label className="fee-field" style={{ minWidth: 200 }}>
          <span>Role</span>
          <select value={form.role} onChange={(e) => setForm({ ...form, role: e.target.value })}>
            <option value="invigilator">Invigilator</option>
            <option value="co_lecturer">Question setter &amp; grader</option>
          </select>
        </label>
        <button className="btn primary" type="submit" disabled={busy || papers.length === 0} title={papers.length ? "" : "Create a test paper first"}>
          {busy ? "Adding…" : "Add staff"}
        </button>
      </form>
      {papers.length === 0 && <p className="dash-sub">Create a test paper first — staff are added onto test papers.</p>}

      <div style={{ overflow: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
        <table className="data-table">
          <thead>
            <tr>
              <th>Name</th>
              <th>Test papers and role</th>
              <th></th>
            </tr>
          </thead>
          <tbody>
            {data?.staff.map((s) => {
              const removable = s.papers.filter((p) => p.role !== "coordinator");
              return (
                <tr key={s.id}>
                  <td>
                    {s.name}
                    {s.id === data.department.headStaffId && <span className="chip-plain" style={{ marginLeft: 6 }}>HOD</span>}
                    <div className="dash-sub" style={{ marginBottom: 0 }}>{s.email}</div>
                  </td>
                  <td style={{ fontSize: 13.5 }}>
                    {s.papers.length === 0 ? (
                      <span className="dash-sub">Not on any test paper</span>
                    ) : (
                      s.papers.map((p) => (
                        <div key={p.courseId} className="row" style={{ gap: 6, alignItems: "center" }}>
                          <span><span className="mono">{p.code}</span> · {ROLE_LABEL[p.role] || p.role}</span>
                          {p.role !== "coordinator" && (
                            <button type="button" className="btn tiny" onClick={() => remove(s, p.courseId)}>Remove</button>
                          )}
                        </div>
                      ))
                    )}
                  </td>
                  <td>
                    {removable.length > 1 && (
                      <button type="button" className="btn tiny" onClick={() => remove(s, null)}>Remove from all</button>
                    )}
                  </td>
                </tr>
              );
            })}
            {data && data.staff.length === 0 && (
              <tr><td colSpan={3} className="data-table-empty">No admission staff yet.</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="dash-sub" style={{ marginTop: 8 }}>
        The lead question setter of each test paper is chosen when the paper is created. Invigilators watch candidates live on the Monitoring
        wall; question setters &amp; graders can also build questions and grade.
      </p>
    </CollapsibleSection>
  );
}
