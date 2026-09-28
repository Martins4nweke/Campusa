import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Registrar / VC signatory dashboard (see PLATFORM_BLUEPRINT.md §1/§5,
// Phase 4) — the final leg of the results chain. Institution-wide, not
// scoped to a department/faculty; visible to anyone with isVc or
// isRegistrar (the server enforces this — this page just shows an
// empty-ish state if the queue call 403s).
export default function Registrar() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [queue, setQueue] = useState([]);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [decisionNotes, setDecisionNotes] = useState({});
  const [forbidden, setForbidden] = useState(false);

  // Admission pipeline (see PLATFORM_BLUEPRINT.md §3, Phase 5) —
  // batch upload/approve/reject, and forwarding accepted+paid
  // candidates to their department's HOD desk. Separate "forbidden"
  // state isn't needed here — a non-Registrar simply can't reach this
  // page's other section either, and the same top-level forbidden
  // banner below covers both.
  const [structure, setStructure] = useState({ departments: [], sessions: [] });
  // Institution-wide oversight (see DECISIONS.md "who reports to the VC")
  // — Deans/HODs/Exams & Records officers/Accounts officers, same tier
  // as everything under "!forbidden" below since it needs the same role.
  const [overview, setOverview] = useState(null);
  const [batches, setBatches] = useState([]);
  const [readyCandidates, setReadyCandidates] = useState([]);
  const [uploadForm, setUploadForm] = useState({ departmentId: "", academicSessionId: "", file: null });
  const [uploading, setUploading] = useState(false);
  const [withdrawReason, setWithdrawReason] = useState({});

  // Transcript requests (see DECISIONS.md "Transcript: eligibility-
  // gated request + sign-off") — payment-confirmed requests waiting on
  // Registrar/VC sign-off, same tier as everything else under "!forbidden".
  const [transcriptRequests, setTranscriptRequests] = useState([]);
  const [transcriptRejectReasons, setTranscriptRejectReasons] = useState({});

  // Graduation ratification (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6) —
  // same tier as everything else under "!forbidden" since it needs the
  // same Registrar/VC role.
  const [graduationQueue, setGraduationQueue] = useState([]);
  const [graduationReturnNotes, setGraduationReturnNotes] = useState({});

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  function refresh() {
    staffApi
      .registrarResultsQueue()
      .then(({ courses }) => setQueue(courses))
      .catch((err) => {
        if (err.message.includes("Registrar or VC")) setForbidden(true);
        else setError(err.message);
      });
  }

  function refreshAdmission() {
    staffApi.listAdmissionBatches().then(({ batches }) => setBatches(batches)).catch((err) => setError(err.message));
    staffApi
      .listAdmissionCandidatesForRegistrar(null, "accepted")
      // Both fees required now (see DECISIONS.md "School fees: second
      // payment stage") — paymentConfirmed alone used to be enough.
      .then(({ candidates }) => setReadyCandidates(candidates.filter((c) => c.paymentConfirmed && c.schoolFeesConfirmed)))
      .catch((err) => setError(err.message));
  }

  function refreshTranscripts() {
    staffApi.listTranscriptRequestsForRegistrar().then(({ requests }) => setTranscriptRequests(requests)).catch(() => {});
  }

  function refreshGraduationQueue() {
    staffApi.registrarGraduationQueue().then(({ declarations }) => setGraduationQueue(declarations)).catch(() => {});
  }

  async function decideGraduation(declarationId, approve) {
    setError(null);
    try {
      await staffApi.registrarDecideGraduation(declarationId, approve, graduationReturnNotes[declarationId] || "");
      flash(approve ? "Ratified — student marked graduated." : "Returned to the Dean.");
      refreshGraduationQueue();
    } catch (err) {
      setError(err.message);
    }
  }

  async function signTranscript(requestId) {
    setError(null);
    try {
      await staffApi.signTranscript(requestId);
      flash("Transcript signed — the student can now download it.");
      refreshTranscripts();
    } catch (err) {
      setError(err.message);
    }
  }

  async function rejectTranscript(requestId) {
    setError(null);
    try {
      await staffApi.rejectTranscript(requestId, transcriptRejectReasons[requestId] || "");
      flash("Transcript request rejected.");
      refreshTranscripts();
    } catch (err) {
      setError(err.message);
    }
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    refresh();
    refreshAdmission();
    staffApi.getAcademicStructure().then(({ departments, sessions }) => setStructure({ departments, sessions })).catch(() => {});
    staffApi.registrarInstitutionOverview().then(setOverview).catch(() => {});
    refreshTranscripts();
    refreshGraduationQueue();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function decide(courseId, approve) {
    setError(null);
    try {
      await staffApi.registrarDecideResults(courseId, approve, decisionNotes[courseId] || "");
      flash(approve ? "Signed off — final." : "Returned to Exams & Records.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function uploadBatch(e) {
    e.preventDefault();
    setError(null);
    if (!uploadForm.file) return setError("Choose a .csv or .xlsx file first.");
    setUploading(true);
    try {
      const result = await staffApi.uploadAdmissionBatch(uploadForm.departmentId, uploadForm.academicSessionId, uploadForm.file);
      flash(`Batch uploaded — ${result.candidateCount} candidates (${result.skipped} skipped rows).`);
      setUploadForm({ departmentId: "", academicSessionId: "", file: null });
      refreshAdmission();
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  }

  async function approveBatch(batchId) {
    setError(null);
    try {
      const result = await staffApi.approveAdmissionBatch(batchId);
      flash(`Offers sent: ${result.emailsSent} (${result.emailsSkipped} skipped — mailer not configured or send failed).`);
      refreshAdmission();
    } catch (err) {
      setError(err.message);
    }
  }

  async function rejectBatch(batchId) {
    setError(null);
    const reason = window.prompt("Reason for rejecting this batch?") || "";
    try {
      await staffApi.rejectAdmissionBatch(batchId, reason);
      flash("Batch rejected.");
      refreshAdmission();
    } catch (err) {
      setError(err.message);
    }
  }

  async function forwardCandidate(candidateId) {
    setError(null);
    try {
      await staffApi.forwardAdmissionCandidate(candidateId);
      flash("Forwarded to HOD.");
      refreshAdmission();
    } catch (err) {
      setError(err.message);
    }
  }

  async function withdrawCandidate(candidateId) {
    setError(null);
    try {
      const result = await staffApi.withdrawAdmissionCandidate(candidateId, withdrawReason[candidateId] || "");
      flash(result.matricNumberFreed ? "Withdrawn — matric number freed for reuse." : "Withdrawn.");
      refreshAdmission();
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
        <StaffNav />
        <div className="dash-header-right">
          <span className="dash-sub" style={{ marginBottom: 0 }}>{staff?.fullName}</span>
          <button className="btn tiny" onClick={() => { clearSession(); navigate("/staff/login"); }}>Sign out</button>
        </div>
      </header>

      <main style={{ maxWidth: 1000, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}

        {forbidden ? (
          <p className="dash-sub">You aren't a Registrar or VC — your institution coordinator assigns this role.</p>
        ) : (
          <div className="card builder-card">
            <span className="eyebrow">Results awaiting Registrar/VC sign-off</span>
            <p className="dash-sub">This is the final step — approving here makes a course's results eligible for the student transcript view.</p>
            {queue.length === 0 && <p className="dash-sub">Nothing waiting.</p>}
            {queue.map((c) => (
              <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>
                  <strong>{c.code}</strong> — {c.title} · {c.faculty_name} / {c.department_name} · coordinated by {c.coordinator_name}
                </p>
                <input
                  placeholder="Return note (optional, only used if returning to Exams & Records)"
                  value={decisionNotes[c.id] || ""}
                  onChange={(e) => setDecisionNotes((prev) => ({ ...prev, [c.id]: e.target.value }))}
                />
                <div style={{ display: "flex", gap: 8 }}>
                  <button className="btn primary tiny" onClick={() => decide(c.id, true)}>Sign off — final</button>
                  <button className="btn tiny" onClick={() => decide(c.id, false)}>Return to Exams & Records</button>
                </div>
              </div>
            ))}
          </div>
        )}

        {!forbidden && overview && (
          <div className="card builder-card">
            <span className="eyebrow">Institution overview</span>
            <p className="dash-sub">
              Everyone reporting up to the VC — Faculties (with their Dean and Departments/HODs), the Exams & Records
              office, and Accounts — same "who's under me" visibility a Dean has over HOD and an HOD has over lecturers.
            </p>
            <p className="dash-sub" style={{ marginTop: 10, fontWeight: 600 }}>Faculties</p>
            {overview.faculties.length === 0 && <p className="dash-sub">None yet.</p>}
            {overview.faculties.map((f) => (
              <div key={f.id} style={{ marginBottom: 8 }}>
                <p className="dash-sub" style={{ margin: 0 }}>
                  <strong>{f.shortCode} — {f.name}</strong> · Dean: {f.deanName || "unassigned"}
                </p>
                {overview.departments
                  .filter((d) => d.facultyId === f.id)
                  .map((d) => (
                    <p key={d.id} className="dash-sub" style={{ margin: "0 0 0 16px" }}>
                      {d.shortCode} — {d.name} · HOD: {d.headName || "unassigned"}
                    </p>
                  ))}
              </div>
            ))}

            <p className="dash-sub" style={{ marginTop: 10, fontWeight: 600 }}>Exams and Records office</p>
            <p className="dash-sub" style={{ margin: 0 }}>Head: {overview.examsRecordsOffice.headName || "unassigned"}</p>
            {overview.examsRecordsOffice.members.length === 0 ? (
              <p className="dash-sub">No members yet.</p>
            ) : (
              overview.examsRecordsOffice.members.map((m) => (
                <p key={m.id} className="dash-sub" style={{ margin: 0 }}>{m.fullName} — {m.email}</p>
              ))
            )}

            <p className="dash-sub" style={{ marginTop: 10, fontWeight: 600 }}>Accounts</p>
            {overview.accountsOfficers.length === 0 ? (
              <p className="dash-sub">No accounts officers yet.</p>
            ) : (
              overview.accountsOfficers.map((a) => (
                <p key={a.id} className="dash-sub" style={{ margin: 0 }}>{a.fullName} — {a.email}</p>
              ))
            )}
          </div>
        )}

        {!forbidden && (
          <>
            <div className="card builder-card">
              <span className="eyebrow">Upload admission batch</span>
              <p className="dash-sub">One upload = one department + academic session. Columns: full_name, email, phone (optional), level (optional, defaults 100).</p>
              <form onSubmit={uploadBatch} className="new-exam-form">
                <select required value={uploadForm.departmentId} onChange={(e) => setUploadForm({ ...uploadForm, departmentId: e.target.value })}>
                  <option value="">Department…</option>
                  {structure.departments.map((d) => (
                    <option key={d.id} value={d.id}>{d.shortCode} — {d.name}</option>
                  ))}
                </select>
                <select required value={uploadForm.academicSessionId} onChange={(e) => setUploadForm({ ...uploadForm, academicSessionId: e.target.value })}>
                  <option value="">Academic session…</option>
                  {structure.sessions.map((s) => (
                    <option key={s.id} value={s.id}>{s.name}</option>
                  ))}
                </select>
                <input type="file" accept=".csv,.xlsx,.xls" required onChange={(e) => setUploadForm({ ...uploadForm, file: e.target.files[0] })} />
                <button className="btn primary" type="submit" disabled={uploading} style={{ width: "100%", justifyContent: "center" }}>
                  {uploading ? "Uploading…" : "Upload batch"}
                </button>
              </form>
            </div>

            <div className="card builder-card">
              <span className="eyebrow">Admission batches</span>
              {batches.length === 0 && <p className="dash-sub">No batches uploaded yet.</p>}
              {batches.map((b) => (
                <div key={b.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>
                    {b.department_short_code} — {b.department_name} · {b.session_name} · {b.candidate_count} candidates · <strong>{b.status}</strong>
                    {b.reject_reason && ` — "${b.reject_reason}"`}
                  </p>
                  {b.status === "uploaded" && (
                    <div style={{ display: "flex", gap: 8 }}>
                      <button className="btn primary tiny" onClick={() => approveBatch(b.id)}>Approve — send offers</button>
                      <button className="btn tiny" onClick={() => rejectBatch(b.id)}>Reject</button>
                    </div>
                  )}
                </div>
              ))}
            </div>

            <div className="card builder-card">
              <span className="eyebrow">Ready to forward to HOD (accepted + paid)</span>
              {readyCandidates.length === 0 && <p className="dash-sub">Nobody ready yet.</p>}
              {readyCandidates.map((c) => (
                <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>{c.full_name} — {c.departmentName} · {c.sessionName} · paid ref: {c.payment_reference || "—"}</p>
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <button className="btn primary tiny" onClick={() => forwardCandidate(c.id)}>Forward to HOD</button>
                    <input
                      placeholder="Withdraw reason"
                      style={{ flex: 1 }}
                      value={withdrawReason[c.id] || ""}
                      onChange={(e) => setWithdrawReason((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    />
                    <button className="btn tiny" onClick={() => withdrawCandidate(c.id)}>Withdraw</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card builder-card">
              <span className="eyebrow">Graduation declarations awaiting ratification</span>
              <p className="dash-sub">
                Declared by a Dean as meeting their programme's graduation requirements. Ratifying marks the student
                graduated (locking their record); returning sends it back to the Dean with an optional note.
                Eligibility is re-checked against current grades at ratification, so an approval can still fail if
                something changed since the Dean declared it.
              </p>
              {graduationQueue.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
              {graduationQueue.map((d) => (
                <div key={d.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>
                    <strong>{d.studentName}</strong> — {d.matricNumber}
                    {d.programmeName ? ` · ${d.programmeName}` : ""} · CGPA {d.cgpaAtDeclaration == null ? "—" : d.cgpaAtDeclaration.toFixed(2)}
                    {d.classificationAtDeclaration ? ` (${d.classificationAtDeclaration})` : ""} · {d.totalCreditUnitsAtDeclaration} credit units
                  </p>
                  <input
                    placeholder="Return note (optional, only used if returning to the Dean)"
                    value={graduationReturnNotes[d.id] || ""}
                    onChange={(e) => setGraduationReturnNotes((prev) => ({ ...prev, [d.id]: e.target.value }))}
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn primary tiny" onClick={() => decideGraduation(d.id, true)}>Ratify — mark graduated</button>
                    <button className="btn tiny" onClick={() => decideGraduation(d.id, false)}>Return to Dean</button>
                  </div>
                </div>
              ))}
            </div>

            <div className="card builder-card">
              <span className="eyebrow">Transcript requests awaiting your signature</span>
              <p className="dash-sub">Payment confirmed by Accounts — sign to make the official transcript downloadable, or reject with a reason.</p>
              {transcriptRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
              {transcriptRequests.map((r) => (
                <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>{r.studentName} — {r.matricNumber} · paid ref: {r.paymentReference || "—"}</p>
                  <input
                    placeholder="Reject reason (optional, only used if rejecting)"
                    value={transcriptRejectReasons[r.id] || ""}
                    onChange={(e) => setTranscriptRejectReasons((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn primary tiny" onClick={() => signTranscript(r.id)}>Sign</button>
                    <button className="btn tiny" onClick={() => rejectTranscript(r.id)}>Reject</button>
                  </div>
                </div>
              ))}
            </div>
          </>
        )}
      </main>
    </div>
  );
}
