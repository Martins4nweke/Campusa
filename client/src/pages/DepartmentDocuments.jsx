import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import InstitutionLogo from "../components/InstitutionLogo.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

function fileSize(bytes) {
  if (!bytes && bytes !== 0) return "";
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

function dateOnly(iso) {
  return new Date(iso).toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

// Department shared documents (2026-09-29 — Uchay: "Can we have a central
// folder in a department that the link can be shared with every staff in
// the department or rather they can have access to?"). A department's own
// general paperwork (minutes, memos, forms) — not course teaching material
// (that's Classroom). Login-gated to that department's staff (see
// DECISIONS.md / routes/departmentDocuments.js): any staff member whose
// staff.department_id matches can view and upload, only the department's
// HOD can delete.
export default function DepartmentDocuments() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [department, setDepartment] = useState(undefined); // undefined = loading, null = not assigned
  const [documents, setDocuments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [uploading, setUploading] = useState(false);
  const [deletingId, setDeletingId] = useState(null);
  const [error, setError] = useState(null);
  const [flashMsg, setFlashMsg] = useState(null);

  function flash(msg) {
    setFlashMsg(msg);
    setTimeout(() => setFlashMsg(null), 2500);
  }

  function refresh() {
    setLoading(true);
    staffApi
      .getDepartmentDocuments()
      .then(({ department, documents }) => {
        setDepartment(department);
        setDocuments(documents);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function handleUpload(e) {
    const file = e.target.files[0];
    e.target.value = "";
    if (!file) return;
    setUploading(true);
    setError(null);
    try {
      await staffApi.uploadDepartmentDocument(file);
      flash("Uploaded.");
      refresh();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function handleDelete(doc) {
    setDeletingId(doc.id);
    setError(null);
    try {
      await staffApi.deleteDepartmentDocument(doc.id);
      setDocuments((prev) => prev.filter((d) => d.id !== doc.id));
      flash("Removed.");
    } catch (err) {
      setError(err.message);
    } finally {
      setDeletingId(null);
    }
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        {/* Department on one side, University on the other (2026-09-29,
            your follow-up: "the name of the Department should appear on
            side while University on the other hand" — then "University
            logo should appear there" instead of the institution's name
            as text). Department sits next to Brand; the University's own
            logo sits on the right, next to the signed-in staff member. */}
        <div className="dash-header-mid">
          {department && <span className="dash-institution">{department.name} ({department.shortCode})</span>}
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <InstitutionLogo />
          <span>{staff?.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}
      {flashMsg && <p className="dash-notice">{flashMsg}</p>}

      <div className="builder-body">
        <main style={{ flex: 1 }}>
          {loading ? (
            <div className="card builder-card">
              <p className="dash-sub">Loading…</p>
            </div>
          ) : department === null ? (
            <div className="card builder-card">
              <span className="eyebrow">Department documents</span>
              <p className="dash-sub">
                You're not assigned to a department yet — an institution coordinator can set that
                (Institution admin → staff). Once you are, this becomes your department's shared
                document folder.
              </p>
            </div>
          ) : (
            <div className="card builder-card">
              <span className="eyebrow">
                {department.name} ({department.shortCode}) — shared documents
              </span>
              <p className="dash-sub">
                General department paperwork — minutes, memos, forms — visible to every staff
                member in {department.name}. Any of you can upload here
                {department.isHod ? "; as HOD, you can also remove a document." : ", but only your HOD can remove one."}
              </p>

              <div className="question-row" style={{ alignItems: "center", gap: 12, margin: "12px 0" }}>
                <input type="file" disabled={uploading} onChange={handleUpload} />
                {uploading && <span className="dash-sub">Uploading…</span>}
              </div>

              {documents.length === 0 ? (
                <p className="dash-sub">No documents shared yet — be the first to upload one.</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>File</th>
                      <th>Uploaded by</th>
                      <th>Date</th>
                      <th>Size</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {documents.map((doc) => (
                      <tr key={doc.id}>
                        <td>
                          {doc.url ? (
                            <a href={doc.url} target="_blank" rel="noreferrer">{doc.fileName}</a>
                          ) : (
                            doc.fileName
                          )}
                        </td>
                        <td>{doc.uploadedByName || "—"}</td>
                        <td>{dateOnly(doc.uploadedAt)}</td>
                        <td>{fileSize(doc.fileSize)}</td>
                        <td>
                          {department.isHod && (
                            <button
                              className="btn tiny"
                              disabled={deletingId === doc.id}
                              onClick={() => handleDelete(doc)}
                            >
                              {deletingId === doc.id ? "Removing…" : "Remove"}
                            </button>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
