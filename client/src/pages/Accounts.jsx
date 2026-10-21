import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import CollapsibleSection from "../components/CollapsibleSection.jsx";
import OfficeTabs, { TodoBox, useOfficeTab, NothingWaiting } from "../components/OfficeTabs.jsx";
import PaymentsPanel from "../components/PaymentsPanel.jsx";
import AccountBook from "../components/AccountBook.jsx";
import AdmissionsOverview from "../components/AdmissionsOverview.jsx";
import ApplicationFeesPanel from "../components/ApplicationFeesPanel.jsx";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Accounts office desk (see PLATFORM_BLUEPRINT.md §1/§3, Phase 5 —
// "one institution-wide Accounts office"). In admission it checks the two
// receipts a candidate uploads after accepting (acceptance fee, then school
// fees). Confirming the second one completes the admission and issues the
// matric number automatically (DECISIONS.md "Simpler admission"). Same
// forbidden-state pattern as Registrar.jsx for anyone without isAccounts.
export default function Accounts() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [candidates, setCandidates] = useState([]);
  const [references, setReferences] = useState({});
  const [schoolFeesRefs, setSchoolFeesRefs] = useState({});
  // Amount paid per candidate/registration (account book, 2026-09-29) —
  // blank means "use the fee schedule amount" (shown as the placeholder).
  const [schoolFeesAmounts, setSchoolFeesAmounts] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [forbidden, setForbidden] = useState(false);

  // Transcript requests (see DECISIONS.md "Transcript: eligibility-gated
  // request + sign-off") — same "confirm payment, hand off to the next
  // stage" shape as the admission candidates above, just its own queue.
  const [transcriptRequests, setTranscriptRequests] = useState([]);
  const [transcriptRefs, setTranscriptRefs] = useState({});

  // Official transcript + Verification of Academic Records requests —
  // same "confirm payment, hand off to the Registrar/VC" queue shape as
  // Student transcript above, just their own queues (see
  // varsitor-pending-corrections.md Sections B/H).
  const [officialTranscriptRequests, setOfficialTranscriptRequests] = useState([]);
  const [officialTranscriptRefs, setOfficialTranscriptRefs] = useState({});
  const [academicVerificationRequests, setAcademicVerificationRequests] = useState([]);
  const [academicVerificationRefs, setAcademicVerificationRefs] = useState({});

  // Semester registrations (see DECISIONS.md "Semester registration:
  // separate from course registration, gated by payment or exemption")
  // — same "confirm payment" queue shape as the two above.
  const [semesterRegs, setSemesterRegs] = useState([]);
  const [semesterRegRefs, setSemesterRegRefs] = useState({});
  const [semesterRegAmounts, setSemesterRegAmounts] = useState({});
  // Tabs (2026-10-21): payments waiting for confirmation, and reports.
  const [tab, setTab] = useOfficeTab("accounts", ["todo", "reports"], "todo");

  function flash(msg) {
    setNotice(msg);
    setTimeout(() => setNotice(null), 4000);
  }

  function refresh() {
    staffApi
      .listAdmissionCandidatesForAccounts()
      .then(({ candidates }) => setCandidates(candidates))
      .catch((err) => {
        if (err.message.includes("Accounts access")) setForbidden(true);
        else setError(err.message);
      });
    staffApi
      .listTranscriptRequestsForAccounts()
      .then(({ requests }) => setTranscriptRequests(requests))
      .catch(() => {});
    staffApi
      .listOfficialTranscriptRequestsForAccounts()
      .then(({ requests }) => setOfficialTranscriptRequests(requests))
      .catch(() => {});
    staffApi
      .listAcademicVerificationRequestsForAccounts()
      .then(({ requests }) => setAcademicVerificationRequests(requests))
      .catch(() => {});
    staffApi
      .listSemesterRegistrationsForAccounts()
      .then(({ registrations }) => setSemesterRegs(registrations))
      .catch(() => {});
  }

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    refresh();
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  async function confirmPayment(candidateId, candidateRef) {
    setError(null);
    try {
      await staffApi.confirmAdmissionPayment(candidateId, true, references[candidateId] || candidateRef || "");
      flash("Acceptance fee confirmed. The candidate can now pay the school fees.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  // Second payment. The server refuses it until the acceptance fee is confirmed. Confirming it completes the
  // admission: the matric number is issued (or the candidate goes to the HOD, if the institution asked for that).
  async function confirmSchoolFees(candidateId, candidateRef) {
    setError(null);
    try {
      const r = await staffApi.confirmAdmissionSchoolFees(candidateId, true, schoolFeesRefs[candidateId] || candidateRef || "", schoolFeesAmounts[candidateId] ?? "");
      const done = r?.completion;
      setNotice(done?.message || done?.pending || "School fees confirmed.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function rejectReceipt(candidateId, kind) {
    const reason = window.prompt("Why can't this receipt be accepted? The candidate sees this and uploads a new one.", "The amount or reference does not match our records.");
    if (!reason || !reason.trim()) return;
    setError(null);
    try {
      await staffApi.rejectAdmissionReceipt(candidateId, kind, reason.trim());
      flash("Receipt sent back. The candidate has been told why.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmTranscriptPayment(requestId) {
    setError(null);
    try {
      await staffApi.confirmTranscriptPayment(requestId, transcriptRefs[requestId] || "");
      flash("Payment confirmed — the Registrar/VC can now sign this transcript.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmOfficialTranscriptPayment(requestId) {
    setError(null);
    try {
      await staffApi.confirmOfficialTranscriptPayment(requestId, officialTranscriptRefs[requestId] || "");
      flash("Payment confirmed — the Registrar/VC can now send this transcript.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmAcademicVerificationPayment(requestId) {
    setError(null);
    try {
      await staffApi.confirmAcademicVerificationPayment(requestId, academicVerificationRefs[requestId] || "");
      flash("Payment confirmed — the Registrar/VC can now send this verification.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  async function confirmSemesterRegPayment(id) {
    setError(null);
    try {
      await staffApi.confirmSemesterRegistrationPayment(id, semesterRegRefs[id] || "", semesterRegAmounts[id] ?? "");
      flash("Payment confirmed — the student can now register for this term's courses.");
      refresh();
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

        {!forbidden && (
          <>
            <TodoBox
              items={[
                { label: `admission fee${candidates.length === 1 ? "" : "s"} to confirm`, count: candidates.length, tab: "todo" },
                { label: `semester registration${semesterRegs.length === 1 ? "" : "s"}`, count: semesterRegs.length, tab: "todo" },
                { label: `transcript payment${transcriptRequests.length === 1 ? "" : "s"}`, count: transcriptRequests.length, tab: "todo" },
                { label: `official transcript payment${officialTranscriptRequests.length === 1 ? "" : "s"}`, count: officialTranscriptRequests.length, tab: "todo" },
                { label: `verification payment${academicVerificationRequests.length === 1 ? "" : "s"}`, count: academicVerificationRequests.length, tab: "todo" },
              ]}
              onGo={setTab}
            />
            <OfficeTabs
              value={tab}
              onChange={setTab}
              tabs={[
                { key: "todo", label: "Payments to confirm", count: candidates.length + semesterRegs.length + transcriptRequests.length + officialTranscriptRequests.length + academicVerificationRequests.length },
                { key: "reports", label: "Reports" },
              ]}
            />
          </>
        )}
        {!forbidden && tab === "todo" && candidates.length + semesterRegs.length + transcriptRequests.length + officialTranscriptRequests.length + academicVerificationRequests.length === 0 && <NothingWaiting />}

        {forbidden ? (
          <p className="dash-sub">You aren't on the Accounts office — your institution coordinator assigns this role.</p>
        ) : tab === "todo" && candidates.length > 0 && (
          <CollapsibleSection title={`Admission fees to confirm${candidates.length ? ` (${candidates.length})` : ""}`}
            subtitle="Candidates who accepted their offer. Check each receipt against the bank: first the acceptance fee, then the school fees. Confirming the school fees completes the admission and issues the matric number."
            defaultOpen={candidates.length > 0}>
            {candidates.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {candidates.map((c) => {
              const fees = c.offer?.fees;
              const acc = fees?.acceptanceFee || {};
              const sch = fees?.schoolFees || {};
              return (
                <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                  <p style={{ margin: 0 }}>{c.fullName} — {c.email} · {c.departmentName} · {c.sessionName}</p>
                  <p className="dash-sub" style={{ margin: 0 }}>Payment description: <strong>{c.paymentCode}</strong> — match it against the bank transfer.</p>

                  <p className="dash-sub" style={{ margin: 0, fontWeight: 600 }}>
                    1. Acceptance fee{acc.amount != null ? ` (${acc.amount.toLocaleString()})` : ""} {c.paymentConfirmed ? "— confirmed ✓" : ""}
                  </p>
                  {!c.paymentConfirmed && <ReceiptLine fee={acc} onReject={() => rejectReceipt(c.id, "acceptance")} />}
                  {!c.paymentConfirmed && (
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        placeholder={acc.receiptReference ? `Reference (${acc.receiptReference})` : "Payment reference / receipt no."}
                        style={{ flex: 1 }}
                        value={references[c.id] || ""}
                        onChange={(e) => setReferences((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <button className="btn primary tiny" onClick={() => confirmPayment(c.id, acc.receiptReference)}>Confirm acceptance fee</button>
                    </div>
                  )}

                  <p className="dash-sub" style={{ margin: 0, fontWeight: 600 }}>
                    2. School fees{c.expectedSchoolFeeAmount != null ? ` (${c.expectedSchoolFeeAmount.toLocaleString()})` : ""} {c.schoolFeesConfirmed ? "— confirmed ✓" : ""}
                  </p>
                  {c.paymentConfirmed && !c.schoolFeesConfirmed && <ReceiptLine fee={sch} onReject={() => rejectReceipt(c.id, "school")} />}
                  {!c.schoolFeesConfirmed && (
                    <div style={{ display: "flex", gap: 8 }}>
                      <input
                        placeholder={sch.receiptReference ? `Reference (${sch.receiptReference})` : "Payment reference / receipt no."}
                        style={{ flex: 1 }}
                        disabled={!c.paymentConfirmed}
                        value={schoolFeesRefs[c.id] || ""}
                        onChange={(e) => setSchoolFeesRefs((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <input
                        type="number"
                        min="0"
                        step="0.01"
                        title="Amount paid — leave blank to use the fee schedule amount"
                        placeholder={c.expectedSchoolFeeAmount != null ? `Amount (${c.expectedSchoolFeeAmount.toLocaleString()})` : "Amount paid"}
                        style={{ width: 160 }}
                        disabled={!c.paymentConfirmed}
                        value={schoolFeesAmounts[c.id] ?? ""}
                        onChange={(e) => setSchoolFeesAmounts((prev) => ({ ...prev, [c.id]: e.target.value }))}
                      />
                      <button className="btn primary tiny" disabled={!c.paymentConfirmed} onClick={() => confirmSchoolFees(c.id, sch.receiptReference)}>
                        Confirm school fees
                      </button>
                    </div>
                  )}
                  {!c.paymentConfirmed && <p className="dash-sub" style={{ margin: 0 }}>Confirm the acceptance fee first.</p>}
                  {c.completionNote && <p className="dash-error" style={{ margin: 0 }}>Both fees confirmed, but: {c.completionNote}</p>}
                </div>
              );
            })}
          </CollapsibleSection>
        )}

        {!forbidden && tab === "todo" && transcriptRequests.length > 0 && (
          <CollapsibleSection title={`Transcript requests awaiting payment confirmation${transcriptRequests.length ? ` (${transcriptRequests.length})` : ""}`}
            subtitle="A student became eligible and requested their official transcript — confirm payment to hand it to the Registrar/VC for signature."
            defaultOpen={transcriptRequests.length > 0}>
            {transcriptRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {transcriptRequests.map((r) => (
              <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>
                  {r.studentName} — {r.matricNumber}
                  {r.receiptUrl && (
                    <>
                      {" · "}
                      <a href={r.receiptUrl} target="_blank" rel="noreferrer">View uploaded receipt</a>
                    </>
                  )}
                  {!r.receiptUrl && r.hasReceipt && " · Receipt uploaded (link expired — refresh to reload it)"}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    placeholder="Payment reference / receipt no."
                    style={{ flex: 1 }}
                    value={transcriptRefs[r.id] || ""}
                    onChange={(e) => setTranscriptRefs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <button className="btn primary tiny" onClick={() => confirmTranscriptPayment(r.id)}>Confirm payment</button>
                </div>
              </div>
            ))}
          </CollapsibleSection>
        )}

        {!forbidden && tab === "todo" && officialTranscriptRequests.length > 0 && (
          <CollapsibleSection title={`Official transcript requests awaiting payment confirmation${officialTranscriptRequests.length ? ` (${officialTranscriptRequests.length})` : ""}`}
            subtitle="A student asked the University to send their transcript directly to another institution or employer — confirm payment to hand it to the Registrar/VC or Exams & Records for review."
            defaultOpen={officialTranscriptRequests.length > 0}>
            {officialTranscriptRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {officialTranscriptRequests.map((r) => (
              <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>
                  {r.studentName} — {r.matricNumber} · to {r.destinationOrgName} ({r.region})
                  {r.receiptUrl && (
                    <>
                      {" · "}
                      <a href={r.receiptUrl} target="_blank" rel="noreferrer">View uploaded receipt</a>
                    </>
                  )}
                  {!r.receiptUrl && r.hasReceipt && " · Receipt uploaded (link expired — refresh to reload it)"}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    placeholder="Payment reference / receipt no."
                    style={{ flex: 1 }}
                    value={officialTranscriptRefs[r.id] || ""}
                    onChange={(e) => setOfficialTranscriptRefs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <button className="btn primary tiny" onClick={() => confirmOfficialTranscriptPayment(r.id)}>Confirm payment</button>
                </div>
              </div>
            ))}
          </CollapsibleSection>
        )}

        {!forbidden && tab === "todo" && academicVerificationRequests.length > 0 && (
          <CollapsibleSection title={`Academic verification requests awaiting payment confirmation${academicVerificationRequests.length ? ` (${academicVerificationRequests.length})` : ""}`}
            subtitle="A student asked the University to verify their records for an external body — confirm payment to hand it to the Registrar/VC to send."
            defaultOpen={academicVerificationRequests.length > 0}>
            {academicVerificationRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {academicVerificationRequests.map((r) => (
              <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>
                  {r.studentName} — {r.matricNumber} · to {r.destinationOrgName}
                  {r.receiptUrl && (
                    <>
                      {" · "}
                      <a href={r.receiptUrl} target="_blank" rel="noreferrer">View uploaded receipt</a>
                    </>
                  )}
                  {!r.receiptUrl && r.hasReceipt && " · Receipt uploaded (link expired — refresh to reload it)"}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    placeholder="Payment reference / receipt no."
                    style={{ flex: 1 }}
                    value={academicVerificationRefs[r.id] || ""}
                    onChange={(e) => setAcademicVerificationRefs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <button className="btn primary tiny" onClick={() => confirmAcademicVerificationPayment(r.id)}>Confirm payment</button>
                </div>
              </div>
            ))}
          </CollapsibleSection>
        )}

        {!forbidden && tab === "todo" && semesterRegs.length > 0 && (
          <CollapsibleSection title={`Semester registrations awaiting payment confirmation${semesterRegs.length ? ` (${semesterRegs.length})` : ""}`}
            subtitle="A returning student is registering for a new term — confirm payment to unblock their course registration. A scholarship/waiver student never appears here (see Institution admin's exemption toggle)."
            defaultOpen={semesterRegs.length > 0}>
            {semesterRegs.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {semesterRegs.map((r) => (
              <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>
                  {r.studentName} — {r.matricNumber} · {r.sessionName}, {r.term}
                  {r.receiptUrl && (
                    <>
                      {" · "}
                      <a href={r.receiptUrl} target="_blank" rel="noreferrer">View uploaded receipt</a>
                    </>
                  )}
                  {!r.receiptUrl && r.hasReceipt && " · Receipt uploaded (link expired — refresh to reload it)"}
                </p>
                <div style={{ display: "flex", gap: 8 }}>
                  <input
                    placeholder="Payment reference / receipt no."
                    style={{ flex: 1 }}
                    value={semesterRegRefs[r.id] || ""}
                    onChange={(e) => setSemesterRegRefs((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <input
                    type="number"
                    min="0"
                    step="0.01"
                    title="Amount paid — leave blank to use the fee schedule amount"
                    placeholder={r.expectedAmount != null ? `Amount (${r.expectedAmount.toLocaleString()})` : "Amount paid"}
                    style={{ width: 160 }}
                    value={semesterRegAmounts[r.id] ?? ""}
                    onChange={(e) => setSemesterRegAmounts((prev) => ({ ...prev, [r.id]: e.target.value }))}
                  />
                  <button className="btn primary tiny" onClick={() => confirmSemesterRegPayment(r.id)}>Confirm payment</button>
                </div>
              </div>
            ))}
          </CollapsibleSection>
        )}

        {tab === "reports" && <AdmissionsOverview defaultOpen />}

        {/* Admission application fees (2026-09-29). */}
        {tab === "reports" && <ApplicationFeesPanel />}

        {/* School fees account book (2026-09-29) — totals by session, department, level. */}
        {tab === "reports" && <AccountBook />}

        {/* Full payments record (2026-09-29) — every payment type, newest first. */}
        {tab === "reports" && <PaymentsPanel />}
      </main>
    </div>
  );
}

// The receipt a candidate uploaded for one fee, with "Send back" when it can't be matched.
function ReceiptLine({ fee, onReject }) {
  if (!fee?.receiptUploaded) return <p className="dash-sub" style={{ margin: 0 }}>No receipt uploaded yet (you can still confirm a payment you can see in the bank).</p>;
  return (
    <p className="dash-sub" style={{ margin: 0 }}>
      {fee.receiptUrl ? <a href={fee.receiptUrl} target="_blank" rel="noreferrer">View receipt</a> : "Receipt uploaded"}
      {fee.receiptReference ? ` · reference ${fee.receiptReference}` : ""}
      {fee.receiptAt ? ` · ${new Date(fee.receiptAt).toLocaleDateString()}` : ""}
      {fee.rejectedReason ? ` · sent back: ${fee.rejectedReason}` : (
        <>
          {" · "}
          <button type="button" className="btn tiny" onClick={onReject}>Send back</button>
        </>
      )}
    </p>
  );
}
