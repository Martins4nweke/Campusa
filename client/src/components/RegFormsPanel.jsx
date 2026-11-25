import { useCallback, useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import "./RegForms.css";

// HOD: course registration forms students sent for stamping. "Sign" puts the HOD's signature and the department seal on
// the form; both must be uploaded first (HOD page, Settings tab). Redesigned 2026-11-25: smaller type, one row per student,
// a warning bar with an "Upload signature" button (onOpenSettings opens the Settings tab).
const initials = (name) =>
  String(name || "?")
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase();

export default function RegFormsPanel({ onOpenSettings }) {
  const [forms, setForms] = useState(null);
  const [hasSig, setHasSig] = useState(true);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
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
  const waiting = forms.filter((f) => f.status === "pending_hod").length;
  const needle = q.trim().toLowerCase();
  const rows = forms.filter((f) => !needle || `${f.name} ${f.matric}`.toLowerCase().includes(needle));
  return (
    <section className="rf-wrap" aria-label="Course registration forms to stamp">
      {!hasSig && (
        <div className="rf-warn" role="alert">
          <span>You have not uploaded your signature yet. Add it under Settings, "My signature", before you sign these forms.</span>
          {onOpenSettings && (
            <button type="button" className="rf-warn-btn" onClick={onOpenSettings}>
              Upload signature
            </button>
          )}
        </div>
      )}
      <div className="rf-card">
        <div className="rf-head">
          <div>
            <h3>Course registration forms</h3>
            <span className="rf-sub">
              {waiting === 0 ? "Nothing is waiting for your signature" : `${waiting} waiting for your signature`}. Signing puts your signature and the department seal on the form; the student then downloads it.
            </span>
          </div>
          <input type="search" className="rf-search" aria-label="Search students" placeholder="Search name or matric" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        {msg && <p className="rf-msg">{msg}</p>}
        {err && <p className="rf-err">{err}</p>}
        <div className="rf-scroll">
          <div className="rf-table">
            <div className="rf-cols rf-th">
              <span />
              <span>Student</span>
              <span>Matric</span>
              <span>Level</span>
              <span>Courses</span>
              <span>Status</span>
              <span className="rf-right">Action</span>
            </div>
            {rows.map((f) => {
              const pending = f.status === "pending_hod";
              return (
                <div key={f.id} className="rf-cols rf-row">
                  <span className="rf-avatar" aria-hidden="true">
                    {initials(f.name)}
                  </span>
                  <span className="rf-name">{f.name}</span>
                  <span className="rf-matric">{f.matric}</span>
                  <span>
                    <span className="rf-chip">{f.level || "-"}</span>
                  </span>
                  <span className="rf-num">{f.courses}</span>
                  <span>
                    <span className={"rf-pill " + (pending ? "wait" : "done")}>{pending ? "Waiting for you" : "Stamped"}</span>
                  </span>
                  <span className="rf-actions">
                    {pending && (
                      <>
                        <button type="button" className="rf-sign" onClick={() => sign(f)} aria-label={`Sign course registration for ${f.name}`}>
                          Sign
                        </button>
                        <button type="button" className="rf-ret" onClick={() => reject(f)} aria-label={`Return the form to ${f.name}`}>
                          Return
                        </button>
                      </>
                    )}
                  </span>
                </div>
              );
            })}
            {rows.length === 0 && <div className="rf-none">No student matches that search.</div>}
          </div>
        </div>
      </div>
    </section>
  );
}
