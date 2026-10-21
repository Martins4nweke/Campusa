import { Fragment, useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import ApplicationsPanel from "../components/ApplicationsPanel.jsx";
import StaffNav from "../components/StaffNav.jsx";
import SubjectResultsInbox from "../components/SubjectResultsInbox.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import ResultsPanel from "../components/ResultsPanel.jsx";
import CollapsibleSection from "../components/CollapsibleSection.jsx";
import OfficeTabs, { TodoBox, useOfficeTab, NothingWaiting } from "../components/OfficeTabs.jsx";
import AdmissionListsPanel from "../components/AdmissionListsPanel.jsx";
import AdmissionsOverview from "../components/AdmissionsOverview.jsx";
import "./StaffDashboard.css";
import "./ExamBuilder.css";
import TemplateButton from "../components/TemplateButton.jsx";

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
  // batch upload/approve/reject. Admission completes itself when Accounts
  // confirms both fees; "Complete admission" below is only for the few
  // that are waiting (e.g. the matric number pattern was not set yet). Separate "forbidden"
  // state isn't needed here — a non-Registrar simply can't reach this
  // page's other section either, and the same top-level forbidden
  // banner below covers both.
  const [structure, setStructure] = useState({ departments: [], sessions: [] });

  // Bulk Result Sheet download (2026-09-29) — institution-wide, the "and
  // so on" tier above faculty; every filter is optional and blank means
  // "don't narrow by this."
  const [bulkFilters, setBulkFilters] = useState({ facultyId: "", departmentId: "", academicSessionId: "", level: "" });
  const [bulkBusy, setBulkBusy] = useState(false);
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

  // Transcript reference verification (2026-09-29) — "Registrar should
  // be able to search for an issued transcript using the reference
  // number and the details pop up, and even the transcript itself
  // viewable." `transcriptVerifyResult` is the looked-up request, or
  // `undefined` before any search and `null` after a search that found
  // nothing (distinct empty states).
  const [transcriptVerifyRef, setTranscriptVerifyRef] = useState("");
  const [transcriptVerifyResult, setTranscriptVerifyResult] = useState(undefined);
  const [transcriptVerifyBusy, setTranscriptVerifyBusy] = useState(false);

  // Official transcript + Verification of Academic Records — same
  // "payment-confirmed, awaiting Registrar/VC" queue shape as Transcript
  // above, just their own tables/routes (see
  // varsitor-pending-corrections.md Sections B/H).
  const [officialTranscriptRequests, setOfficialTranscriptRequests] = useState([]);
  const [officialTranscriptRejectReasons, setOfficialTranscriptRejectReasons] = useState({});
  const [academicVerificationRequests, setAcademicVerificationRequests] = useState([]);
  const [academicVerificationRejectReasons, setAcademicVerificationRejectReasons] = useState({});

  // Graduation ratification (see PLATFORM_BLUEPRINT.md §6/§9 Phase 6) —
  // same tier as everything else under "!forbidden" since it needs the
  // same Registrar/VC role.
  const [graduationQueue, setGraduationQueue] = useState([]);
  // Tabs (2026-10-21): one group of sections at a time. "To do" gathers everything waiting for the Registrar/VC.
  const batchesWaiting = batches.filter((b) => b.status === "uploaded").length;
  const [tab, setTab] = useOfficeTab("registrar", ["todo", "results", "admissions", "graduation", "transcripts", "institution"], "todo");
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
      // Both fees confirmed but not completed yet (DECISIONS.md "Simpler
      // admission") — normally nobody, because confirming completes it.
      .then(({ candidates }) => setReadyCandidates(candidates.filter((c) => c.paymentConfirmed && c.schoolFeesConfirmed)))
      .catch((err) => setError(err.message));
  }

  function refreshTranscripts() {
    staffApi.listTranscriptRequestsForRegistrar().then(({ requests }) => setTranscriptRequests(requests)).catch(() => {});
  }

  function refreshOfficialTranscripts() {
    staffApi.listOfficialTranscriptRequestsForReview().then(({ requests }) => setOfficialTranscriptRequests(requests)).catch(() => {});
  }

  function refreshAcademicVerifications() {
    staffApi.listAcademicVerificationRequestsForReview().then(({ requests }) => setAcademicVerificationRequests(requests)).catch(() => {});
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

  async function verifyTranscriptReference(e) {
    e.preventDefault();
    if (!transcriptVerifyRef.trim()) return;
    setTranscriptVerifyBusy(true);
    setError(null);
    try {
      const { request } = await staffApi.verifyTranscriptReference(transcriptVerifyRef.trim());
      setTranscriptVerifyResult(request);
    } catch (err) {
      setTranscriptVerifyResult(null);
      setError(err.message);
    } finally {
      setTranscriptVerifyBusy(false);
    }
  }

  async function viewVerifiedTranscript() {
    setError(null);
    try {
      await staffApi.viewTranscript(transcriptVerifyResult.id);
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendOfficialTranscript(requestId) {
    setError(null);
    try {
      await staffApi.sendOfficialTranscript(requestId);
      flash("Marked sent — recorded as dispatched to the destination organization.");
      refreshOfficialTranscripts();
    } catch (err) {
      setError(err.message);
    }
  }

  async function rejectOfficialTranscript(requestId) {
    setError(null);
    try {
      await staffApi.rejectOfficialTranscript(requestId, officialTranscriptRejectReasons[requestId] || "");
      flash("Official transcript request rejected.");
      refreshOfficialTranscripts();
    } catch (err) {
      setError(err.message);
    }
  }

  async function sendAcademicVerification(requestId) {
    setError(null);
    try {
      await staffApi.sendAcademicVerification(requestId);
      flash("Marked sent — recorded as dispatched to the requesting body.");
      refreshAcademicVerifications();
    } catch (err) {
      setError(err.message);
    }
  }

  async function rejectAcademicVerification(requestId) {
    setError(null);
    try {
      await staffApi.rejectAcademicVerification(requestId, academicVerificationRejectReasons[requestId] || "");
      flash("Academic verification request rejected.");
      refreshAcademicVerifications();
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
    refreshOfficialTranscripts();
    refreshAcademicVerifications();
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

  async function downloadBulkResultSheets() {
    setError(null);
    setBulkBusy(true);
    try {
      await staffApi.registrarDownloadBulkResultSheets(bulkFilters);
    } catch (err) {
      setError(err.message);
    } finally {
      setBulkBusy(false);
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

  const [openBatch, setOpenBatch] = useState(null);
  const [batchCandidates, setBatchCandidates] = useState(null);
  function toggleBatch(batchId) {
    if (openBatch === batchId) {
      setOpenBatch(null);
      return;
    }
    setOpenBatch(batchId);
    setBatchCandidates(null);
    staffApi.getAdmissionBatch(batchId).then(({ candidates }) => setBatchCandidates(candidates)).catch((err) => setError(err.message));
  }

  async function approveBatch(batchId) {
    setError(null);
    try {
      const result = await staffApi.approveAdmissionBatch(batchId);
      flash(`Offers sent to ${result.candidateCount}. ${result.emailsSent} emailed${result.emailsSkipped ? `, ${result.emailsSkipped} not emailed (email not set up or failed) — applicants still see the offer in their applicant portal` : ""}.`);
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
      const r = await staffApi.forwardAdmissionCandidate(candidateId);
      const done = r?.completion;
      if (done?.pending) setError(done.pending);
      else flash(done?.message || "Admission completed.");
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
        {tab === "results" && <SubjectResultsInbox />}

        {!forbidden && (
          <>
            <TodoBox
              items={[
                { label: `result${queue.length === 1 ? "" : "s"} to sign off`, count: queue.length, tab: "todo" },
                { label: `admission batch${batchesWaiting === 1 ? "" : "es"} to approve`, count: batchesWaiting, tab: "todo" },
                { label: `graduation declaration${graduationQueue.length === 1 ? "" : "s"} to ratify`, count: graduationQueue.length, tab: "todo" },
                { label: `transcript${transcriptRequests.length === 1 ? "" : "s"} to sign`, count: transcriptRequests.length, tab: "todo" },
                { label: `official transcript${officialTranscriptRequests.length === 1 ? "" : "s"} to send`, count: officialTranscriptRequests.length, tab: "todo" },
                { label: `verification${academicVerificationRequests.length === 1 ? "" : "s"} to send`, count: academicVerificationRequests.length, tab: "todo" },
                { label: `paid but not admitted`, count: readyCandidates.length, tab: "todo" },
              ]}
              onGo={setTab}
            />
            <OfficeTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { key: "todo", label: "To do", count: queue.length + batchesWaiting + graduationQueue.length + transcriptRequests.length + officialTranscriptRequests.length + academicVerificationRequests.length + readyCandidates.length },
                { key: "results", label: "Results" },
                { key: "admissions", label: "Admissions" },
                { key: "graduation", label: "Graduation" },
                { key: "transcripts", label: "Transcripts & verification" },
                { key: "institution", label: "Institution" },
              ]}
            />
          </>
        )}
        {!forbidden && tab === "todo" && queue.length + batchesWaiting + graduationQueue.length + transcriptRequests.length + officialTranscriptRequests.length + academicVerificationRequests.length + readyCandidates.length === 0 && <NothingWaiting />}

        {forbidden ? (
          <p className="dash-sub">You aren't a Registrar or VC — your institution coordinator assigns this role.</p>
        ) : ((tab === "todo" && queue.length > 0) || tab === "results") && (
          <CollapsibleSection title={`Results awaiting Registrar/VC sign-off${queue.length ? ` (${queue.length})` : ""}`}
            subtitle="This is the final step — approving here makes a course's results eligible for the student transcript view." defaultOpen={queue.length > 0}>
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
          </CollapsibleSection>
        )}

        {!forbidden && tab === "results" && (
          <ResultsPanel
            mode="broad"
            title="Results — every student, every department/programme institution-wide"
            fetchList={() => staffApi.registrarResultsStudents()}
            fetchDetail={(matric) => staffApi.registrarResultsStudentDetail(matric)}
            onDecide={(courseId, approve) => staffApi.registrarDecideResults(courseId, approve)}
            awaitingStatus="pending_registrar"
            decideLabel="Sign off"
            onDownloadResultSheet={(courseId) => staffApi.registrarDownloadResultSheet(courseId)}
          />
        )}

        {!forbidden && tab === "results" && (
          <CollapsibleSection title="Bulk download result sheets">
            <p className="dash-sub">
              One combined, stamped PDF, institution-wide — leave any filter blank to widen the bundle. Leaving everything
              blank bundles the whole institution, faculty by faculty, department by department, level by level.
            </p>
            <div className="question-row" style={{ alignItems: "center", gap: 12, flexWrap: "wrap" }}>
              <select
                value={bulkFilters.facultyId}
                onChange={(e) => setBulkFilters((prev) => ({ ...prev, facultyId: e.target.value }))}
              >
                <option value="">All faculties</option>
                {(overview?.faculties || []).map((f) => (
                  <option key={f.id} value={f.id}>{f.shortCode} — {f.name}</option>
                ))}
              </select>
              <select
                value={bulkFilters.departmentId}
                onChange={(e) => setBulkFilters((prev) => ({ ...prev, departmentId: e.target.value }))}
              >
                <option value="">All departments</option>
                {structure.departments
                  .filter((d) => !bulkFilters.facultyId || d.facultyId === bulkFilters.facultyId)
                  .map((d) => (
                    <option key={d.id} value={d.id}>{d.shortCode} — {d.name}</option>
                  ))}
              </select>
              <select
                value={bulkFilters.academicSessionId}
                onChange={(e) => setBulkFilters((prev) => ({ ...prev, academicSessionId: e.target.value }))}
              >
                <option value="">All sessions</option>
                {structure.sessions.map((s) => (
                  <option key={s.id} value={s.id}>{s.name}</option>
                ))}
              </select>
              <input
                type="number"
                placeholder="Level (e.g. 300, blank = all)"
                style={{ maxWidth: 200 }}
                value={bulkFilters.level}
                onChange={(e) => setBulkFilters((prev) => ({ ...prev, level: e.target.value }))}
              />
              <button className="btn primary tiny" disabled={bulkBusy} onClick={downloadBulkResultSheets}>
                {bulkBusy ? "Preparing…" : "Download bundle"}
              </button>
            </div>
          </CollapsibleSection>
        )}

        {!forbidden && overview && tab === "institution" && (
          <CollapsibleSection title="Institution overview"
            subtitle={`Everyone reporting up to the VC — Faculties (with their Dean and Departments/HODs), the Exams & Records office, and Accounts — same "who's under me" visibility a Dean has over HOD and an HOD has over lecturers.`}>
            <p className="dash-sub" style={{ marginTop: 10, fontWeight: 700, color: "var(--ink)" }}>Faculties</p>
            {overview.faculties.length === 0 ? (
              <p className="dash-sub">None yet.</p>
            ) : (
              <table className="data-table">
                <thead>
                  <tr>
                    <th>Faculty / Department</th>
                    <th>Dean / HOD</th>
                  </tr>
                </thead>
                <tbody>
                  {overview.faculties.map((f) => (
                    <Fragment key={f.id}>
                      <tr className="data-table-group">
                        <td>{f.shortCode} — {f.name}</td>
                        <td>{f.deanName || "unassigned"}</td>
                      </tr>
                      {overview.departments.filter((d) => d.facultyId === f.id).length === 0 ? (
                        <tr className="data-table-subrow">
                          <td colSpan={2} className="data-table-empty">No departments yet.</td>
                        </tr>
                      ) : (
                        overview.departments
                          .filter((d) => d.facultyId === f.id)
                          .map((d) => (
                            <tr key={d.id} className="data-table-subrow">
                              <td>{d.shortCode} — {d.name}</td>
                              <td>{d.headName || "unassigned"}</td>
                            </tr>
                          ))
                      )}
                    </Fragment>
                  ))}
                </tbody>
              </table>
            )}

            <p className="dash-sub" style={{ marginTop: 10, fontWeight: 700, color: "var(--ink)" }}>Exams and Records office</p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                <tr className="data-table-group">
                  <td>Head</td>
                  <td>{overview.examsRecordsOffice.headName || "unassigned"}</td>
                </tr>
                {overview.examsRecordsOffice.members.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="data-table-empty">No members yet.</td>
                  </tr>
                ) : (
                  overview.examsRecordsOffice.members.map((m) => (
                    <tr key={m.id}>
                      <td>{m.fullName}</td>
                      <td>{m.email}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>

            <p className="dash-sub" style={{ marginTop: 10, fontWeight: 700, color: "var(--ink)" }}>Accounts</p>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Name</th>
                  <th>Email</th>
                </tr>
              </thead>
              <tbody>
                {overview.accountsOfficers.length === 0 ? (
                  <tr>
                    <td colSpan={2} className="data-table-empty">No accounts officers yet.</td>
                  </tr>
                ) : (
                  overview.accountsOfficers.map((a) => (
                    <tr key={a.id}>
                      <td>{a.fullName}</td>
                      <td>{a.email}</td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CollapsibleSection>
        )}

        {!forbidden && (
          <>
            {/* Applications for Admission (2026-09-29) — kept right beside the
                other admission cards, per Uchay. */}
            {tab === "admissions" && <ApplicationsPanel defaultOpen role="registrar" />}

            {tab === "admissions" && (
            <CollapsibleSection title="Upload admission batch"
              subtitle="One upload = one department + academic session. Columns: full_name, email, phone (optional), level (optional, defaults 100).">
              <form onSubmit={uploadBatch} className="new-exam-form">
                <TemplateButton template="admission" />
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
            </CollapsibleSection>
            )}

            {((tab === "todo" && batchesWaiting > 0) || tab === "admissions") && (
            <CollapsibleSection
              title={`Admission batches${batches.length ? ` (${batches.length})` : ""}`}
              subtitle="Applicants approved by the admissions office (they passed their programme's entrance test cut-off) arrive here grouped by department, alongside any batch you upload. Approving a batch sends the offer letters. Candidates then accept and pay in their applicant portal; when Accounts confirms both fees, the matric number is issued automatically."
              defaultOpen={batches.some((b) => b.status === "uploaded")}
            >
              {batches.some((b) => b.status === "uploaded" && b.from_applications) && (
                <p className="dash-notice" style={{ marginTop: 0 }}>
                  {batches.filter((b) => b.status === "uploaded" && b.from_applications).reduce((n, b) => n + Number(b.candidate_count), 0)} applicant(s) approved by the
                  admissions office are waiting for you to approve and send their offer letters.
                </p>
              )}
              {batches.length === 0 ? (
                <p className="dash-sub">No batches yet.</p>
              ) : (
                <table className="data-table">
                  <thead>
                    <tr>
                      <th>Department</th>
                      <th>From</th>
                      <th>Session</th>
                      <th>Candidates</th>
                      <th>Status</th>
                      <th></th>
                    </tr>
                  </thead>
                  <tbody>
                    {batches.map((b) => [
                      <tr key={b.id}>
                        <td>{b.department_short_code} — {b.department_name}</td>
                        <td style={{ fontSize: 13 }}>
                          {b.from_applications ? <strong>Admissions office</strong> : "Uploaded file"}
                          {b.uploaded_by_name && <div className="dash-sub" style={{ marginBottom: 0 }}>{b.uploaded_by_name}</div>}
                        </td>
                        <td>{b.session_name}</td>
                        <td>
                          {b.candidate_count}{" "}
                          <button type="button" className="btn tiny" onClick={() => toggleBatch(b.id)}>{openBatch === b.id ? "Hide" : "List"}</button>
                        </td>
                        <td>
                          <strong>{b.status}</strong>
                          {b.reject_reason && <> — "{b.reject_reason}"</>}
                        </td>
                        <td>
                          {b.status === "uploaded" && (
                            <div style={{ display: "flex", gap: 8 }}>
                              <button className="btn primary tiny" onClick={() => approveBatch(b.id)}>Approve — send offers</button>
                              <button className="btn tiny" onClick={() => rejectBatch(b.id)}>Reject</button>
                            </div>
                          )}
                        </td>
                      </tr>,
                      openBatch === b.id && (
                        <tr key={`${b.id}-list`} className="data-table-subrow">
                          <td colSpan={6}>
                            {!batchCandidates ? (
                              <p className="dash-sub">Loading…</p>
                            ) : (
                              <table className="data-table">
                                <thead>
                                  <tr><th>Name</th><th>Application no.</th><th>Programme</th><th>Email</th><th>Status</th></tr>
                                </thead>
                                <tbody>
                                  {batchCandidates.map((c) => (
                                    <tr key={c.id}>
                                      <td>{c.fullName}</td>
                                      <td className="mono">{c.applicationNumber || "—"}</td>
                                      <td>{c.programmeName || "—"}</td>
                                      <td>{c.email}</td>
                                      <td>{c.status.replace(/_/g, " ")}</td>
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            )}
                          </td>
                        </tr>
                      ),
                    ])}
                  </tbody>
                </table>
              )}
            </CollapsibleSection>
            )}

            {((tab === "todo" && readyCandidates.length > 0) || tab === "admissions") && (
            <CollapsibleSection title={`Paid but not admitted yet${readyCandidates.length ? ` (${readyCandidates.length})` : ""}`}
              subtitle="Normally empty: admission completes by itself when Accounts confirms both fees. Someone appears here only when something was missing (for example the matric number pattern). Fix it, then press Complete admission."
              defaultOpen={readyCandidates.length > 0}>
              {readyCandidates.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
              {readyCandidates.map((c) => (
                <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>{c.full_name} — {c.departmentName} · {c.sessionName} · paid ref: {c.payment_reference || "—"}</p>
                  {(c.completionNote || c.completion_note) && <p className="dash-sub" style={{ margin: 0 }}>Waiting because: {c.completionNote || c.completion_note}</p>}
                  <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
                    <button className="btn primary tiny" onClick={() => forwardCandidate(c.id)}>Complete admission</button>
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
            </CollapsibleSection>
            )}

            {tab === "admissions" && <AdmissionsOverview defaultOpen />}
            {tab === "admissions" && <AdmissionListsPanel />}

            {((tab === "todo" && graduationQueue.length > 0) || tab === "graduation") && (
            <CollapsibleSection title={`Graduation declarations awaiting ratification${graduationQueue.length ? ` (${graduationQueue.length})` : ""}`}
              subtitle="Declared by a Dean as meeting their programme's graduation requirements. Ratifying marks the student graduated (locking their record); returning sends it back to the Dean with an optional note. Eligibility is re-checked against current grades at ratification, so an approval can still fail if something changed since the Dean declared it."
              defaultOpen={graduationQueue.length > 0}>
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
            </CollapsibleSection>
            )}

            {tab === "transcripts" && (
            <CollapsibleSection title="Verify a transcript reference"
              subtitle="Confirm a printed &quot;TR-XXXXXXXX&quot; code was genuinely issued by this institution — e.g. for a phone call from an employer or another school. Shows who it belongs to and lets you open the actual document."
              defaultOpen={false}>
              <form onSubmit={verifyTranscriptReference} style={{ display: "flex", gap: 8 }}>
                <input
                  placeholder="TR-A1B2C3D4"
                  style={{ flex: 1 }}
                  value={transcriptVerifyRef}
                  onChange={(e) => setTranscriptVerifyRef(e.target.value)}
                />
                <button className="btn primary tiny" type="submit" disabled={transcriptVerifyBusy}>
                  {transcriptVerifyBusy ? "Checking…" : "Verify"}
                </button>
              </form>
              {transcriptVerifyResult === null && (
                <p className="dash-sub" style={{ marginTop: 10 }}>
                  No issued transcript in this institution matches that reference.
                </p>
              )}
              {transcriptVerifyResult && (
                <div className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, marginTop: 10 }}>
                  <p style={{ margin: 0, fontWeight: 600 }}>{transcriptVerifyResult.referenceCode} — genuine, issued by this institution</p>
                  <p className="dash-sub" style={{ margin: 0 }}>
                    {transcriptVerifyResult.studentName} — {transcriptVerifyResult.matricNumber}
                  </p>
                  <p className="dash-sub" style={{ margin: 0 }}>
                    {transcriptVerifyResult.programmeName || "Programme not on record"} · {transcriptVerifyResult.departmentName || "Department not on record"} · {transcriptVerifyResult.facultyName || "Faculty not on record"}
                  </p>
                  <p className="dash-sub" style={{ margin: 0 }}>
                    Signed by {transcriptVerifyResult.registrarName || "the Registrar"} on{" "}
                    {transcriptVerifyResult.signedAt ? new Date(transcriptVerifyResult.signedAt).toLocaleDateString("en-GB", { day: "2-digit", month: "long", year: "numeric" }) : "—"}
                  </p>
                  <button className="btn primary tiny" style={{ marginTop: 6, width: "fit-content" }} onClick={viewVerifiedTranscript}>
                    View the transcript (PDF)
                  </button>
                </div>
              )}
            </CollapsibleSection>
            )}

            {((tab === "todo" && transcriptRequests.length > 0) || tab === "transcripts") && (
            <CollapsibleSection title={`Transcript requests awaiting your signature${transcriptRequests.length ? ` (${transcriptRequests.length})` : ""}`}
              subtitle="Payment confirmed by Accounts — sign to make the official transcript downloadable, or reject with a reason."
              defaultOpen={transcriptRequests.length > 0}>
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
            </CollapsibleSection>
            )}

            {((tab === "todo" && officialTranscriptRequests.length > 0) || tab === "transcripts") && (
            <CollapsibleSection title={`Official transcript requests awaiting sending${officialTranscriptRequests.length ? ` (${officialTranscriptRequests.length})` : ""}`}
              subtitle="Payment confirmed by Accounts — mark sent once you've dispatched it to the destination organization, or reject with a reason."
              defaultOpen={officialTranscriptRequests.length > 0}>
              {officialTranscriptRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
              {officialTranscriptRequests.map((r) => (
                <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>
                    {r.studentName} — {r.matricNumber} · to {r.destinationOrgName} ({r.destinationEmail}) — {r.region} · paid ref: {r.paymentReference || "—"}
                  </p>
                  <input
                    placeholder="Reject reason (optional, only used if rejecting)"
                    value={officialTranscriptRejectReasons[r.id] || ""}
                    onChange={(e) => setOfficialTranscriptRejectReasons((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn primary tiny" onClick={() => sendOfficialTranscript(r.id)}>Mark sent</button>
                    <button className="btn tiny" onClick={() => rejectOfficialTranscript(r.id)}>Reject</button>
                  </div>
                </div>
              ))}
            </CollapsibleSection>
            )}

            {((tab === "todo" && academicVerificationRequests.length > 0) || tab === "transcripts") && (
            <CollapsibleSection title={`Academic verification requests awaiting sending${academicVerificationRequests.length ? ` (${academicVerificationRequests.length})` : ""}`}
              subtitle="Payment confirmed by Accounts — mark sent once you've sent the verification details to the requesting body, or reject with a reason."
              defaultOpen={academicVerificationRequests.length > 0}>
              {academicVerificationRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
              {academicVerificationRequests.map((r) => (
                <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>
                    {r.studentName} — {r.matricNumber} · to {r.destinationOrgName} ({r.destinationEmail}) · paid ref: {r.paymentReference || "—"}
                  </p>
                  {r.requestDetail && <p className="dash-sub" style={{ margin: 0 }}>Note from student: {r.requestDetail}</p>}
                  <input
                    placeholder="Reject reason (optional, only used if rejecting)"
                    value={academicVerificationRejectReasons[r.id] || ""}
                    onChange={(e) => setAcademicVerificationRejectReasons((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <div style={{ display: "flex", gap: 8 }}>
                    <button className="btn primary tiny" onClick={() => sendAcademicVerification(r.id)}>Mark sent</button>
                    <button className="btn tiny" onClick={() => rejectAcademicVerification(r.id)}>Reject</button>
                  </div>
                </div>
              ))}
            </CollapsibleSection>
            )}
          </>
        )}
      </main>
    </div>
  );
}
