import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Accounts office desk (see PLATFORM_BLUEPRINT.md §1/§3, Phase 5 —
// "one institution-wide Accounts office"). Its one job in the
// admission pipeline: confirm a candidate's admission-fee payment once
// they've accepted their offer, which is what unblocks the Registrar
// from forwarding them to the HOD desk. Same forbidden-state pattern
// as Registrar.jsx for anyone without the isAccounts flag.
export default function Accounts() {
  const navigate = useNavigate();
  const staff = getStoredStaff();

  const [candidates, setCandidates] = useState([]);
  const [references, setReferences] = useState({});
  const [schoolFeesRefs, setSchoolFeesRefs] = useState({});
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [forbidden, setForbidden] = useState(false);

  // Transcript requests (see DECISIONS.md "Transcript: eligibility-gated
  // request + sign-off") — same "confirm payment, hand off to the next
  // stage" shape as the admission candidates above, just its own queue.
  const [transcriptRequests, setTranscriptRequests] = useState([]);
  const [transcriptRefs, setTranscriptRefs] = useState({});

  // Semester registrations (see DECISIONS.md "Semester registration:
  // separate from course registration, gated by payment or exemption")
  // — same "confirm payment" queue shape as the two above.
  const [semesterRegs, setSemesterRegs] = useState([]);
  const [semesterRegRefs, setSemesterRegRefs] = useState({});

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

  async function confirmPayment(candidateId) {
    setError(null);
    try {
      await staffApi.confirmAdmissionPayment(candidateId, true, references[candidateId] || "");
      flash("Acceptance fee confirmed — next, collect school fees before the Registrar can forward this candidate to the HOD.");
      refresh();
    } catch (err) {
      setError(err.message);
    }
  }

  // Second, separate confirmation (see DECISIONS.md "School fees: second
  // payment stage") — the server itself refuses this until the
  // acceptance fee is confirmed, so schoolFeesRefs only needs its own
  // input state, not its own gating logic here.
  async function confirmSchoolFees(candidateId) {
    setError(null);
    try {
      await staffApi.confirmAdmissionSchoolFees(candidateId, true, schoolFeesRefs[candidateId] || "");
      flash("School fees confirmed — the Registrar can now forward this candidate to the HOD.");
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

  async function confirmSemesterRegPayment(id) {
    setError(null);
    try {
      await staffApi.confirmSemesterRegistrationPayment(id, semesterRegRefs[id] || "");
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

        {forbidden ? (
          <p className="dash-sub">You aren't on the Accounts office — your institution coordinator assigns this role.</p>
        ) : (
          <div className="card builder-card">
            <span className="eyebrow">Candidates awaiting payment confirmation</span>
            <p className="dash-sub">
              Accepted their offer — two payments required in order before the Registrar can forward them to their department's HOD: the admission acceptance fee, then school fees.
            </p>
            {candidates.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {candidates.map((c) => (
              <div key={c.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>{c.fullName} — {c.email} · {c.departmentName} · {c.sessionName}</p>
                <p className="dash-sub" style={{ margin: 0 }}>Payment reference: <strong>{c.paymentCode}</strong> — match this against the incoming transfer before confirming either step.</p>

                <p className="dash-sub" style={{ margin: 0, fontWeight: 600 }}>
                  1. Admission acceptance fee {c.paymentConfirmed ? "— confirmed ✓" : ""}
                </p>
                {!c.paymentConfirmed && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      placeholder="Payment reference / receipt no."
                      style={{ flex: 1 }}
                      value={references[c.id] || ""}
                      onChange={(e) => setReferences((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    />
                    <button className="btn primary tiny" onClick={() => confirmPayment(c.id)}>Confirm acceptance fee</button>
                  </div>
                )}

                <p className="dash-sub" style={{ margin: 0, fontWeight: 600 }}>
                  2. School fees{c.expectedSchoolFeeAmount != null ? ` (expected: ${c.expectedSchoolFeeAmount.toLocaleString()})` : ""} {c.schoolFeesConfirmed ? "— confirmed ✓" : ""}
                </p>
                {!c.schoolFeesConfirmed && (
                  <div style={{ display: "flex", gap: 8 }}>
                    <input
                      placeholder="Payment reference / receipt no."
                      style={{ flex: 1 }}
                      disabled={!c.paymentConfirmed}
                      value={schoolFeesRefs[c.id] || ""}
                      onChange={(e) => setSchoolFeesRefs((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    />
                    <button className="btn primary tiny" disabled={!c.paymentConfirmed} onClick={() => confirmSchoolFees(c.id)}>
                      Confirm school fees
                    </button>
                  </div>
                )}
                {!c.paymentConfirmed && <p className="dash-sub" style={{ margin: 0 }}>Confirm the acceptance fee first.</p>}
              </div>
            ))}
          </div>
        )}

        {!forbidden && (
          <div className="card builder-card">
            <span className="eyebrow">Transcript requests awaiting payment confirmation</span>
            <p className="dash-sub">A student became eligible and requested their official transcript — confirm payment to hand it to the Registrar/VC for signature.</p>
            {transcriptRequests.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
            {transcriptRequests.map((r) => (
              <div key={r.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <p style={{ margin: 0 }}>{r.studentName} — {r.matricNumber}</p>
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
          </div>
        )}

        {!forbidden && (
          <div className="card builder-card">
            <span className="eyebrow">Semester registrations awaiting payment confirmation</span>
            <p className="dash-sub">A returning student is registering for a new term — confirm payment to unblock their course registration. A scholarship/waiver student never appears here (see Institution admin's exemption toggle).</p>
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
                  <button className="btn primary tiny" onClick={() => confirmSemesterRegPayment(r.id)}>Confirm payment</button>
                </div>
              </div>
            ))}
          </div>
        )}
      </main>
    </div>
  );
}
