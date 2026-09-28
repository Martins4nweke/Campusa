import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { staffApi } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Public, no-login accept-offer + fees page (see PLATFORM_BLUEPRINT.md
// §3, Phase 5, and DECISIONS.md "Candidate fees view") — the link the
// candidate gets in their offer email. Possessing the token in the URL
// IS the authentication; there is no candidate account to sign into at
// this stage (no matric number exists yet). Deliberately the ONLY thing
// this page can ever show — a candidate here can never reach course
// registration, lectures, exams, or grades, because those all live
// behind the real student login (routes/studentPortal.js), which this
// person has no account for until HOD approval creates one. The "Fees"
// tab is the default view (per Uchay's request that the emailed link
// lead straight to fees), with "Offer" one click away for the
// accept-and-upload step.
export default function AcceptOffer() {
  const { token } = useParams();
  const [candidate, setCandidate] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);
  const [tab, setTab] = useState("Fees");

  function reload() {
    return staffApi
      .getAdmissionOffer(token)
      .then(({ candidate }) => setCandidate(candidate))
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    reload();
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  function formatMoney(amount, currency) {
    if (amount == null) return null;
    return `${currency || "NGN"} ${Number(amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
  }

  async function accept(e) {
    e.preventDefault();
    setError(null);
    if (!file) return setError("Upload your signed acceptance-letter scan first.");
    setSubmitting(true);
    try {
      await staffApi.acceptAdmissionOffer(token, file);
      setNotice("Offer accepted — see the Fees tab for how to pay your acceptance fee.");
      await reload();
      setTab("Fees");
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
      </header>
      <main style={{ maxWidth: 640, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}

        {candidate && (
          <>
            <p className="dash-sub" style={{ marginBottom: 10 }}>
              {candidate.fullName} · {candidate.departmentName} ({candidate.facultyName}) · {candidate.institutionName} · {candidate.sessionName} · Level {candidate.level}
            </p>

            <nav style={{ display: "flex", gap: 8, marginBottom: 14 }}>
              {["Fees", "Offer"].map((t) => (
                <button
                  key={t}
                  type="button"
                  className={`btn tiny ${tab === t ? "primary" : ""}`}
                  onClick={() => setTab(t)}
                >
                  {t}
                </button>
              ))}
            </nav>

            {tab === "Offer" && (
              <div className="card builder-card">
                <span className="eyebrow">Offer of admission</span>
                <p>
                  Dear {candidate.fullName}, you've been offered admission into <strong>{candidate.departmentName}</strong>{" "}
                  ({candidate.facultyName}) at {candidate.institutionName} for the {candidate.sessionName} session, Level {candidate.level}.
                </p>

                {candidate.status === "accepted" ? (
                  <p className="dash-sub">You've already accepted this offer — see the Fees tab for payment status.</p>
                ) : (
                  <form onSubmit={accept} className="new-exam-form">
                    <p className="dash-sub">Download your offer letter from the email, sign it, scan it, and upload the signed copy here to accept.</p>
                    <input type="file" accept=".pdf,.jpg,.jpeg,.png" required onChange={(e) => setFile(e.target.files[0])} />
                    <button className="btn primary" type="submit" disabled={submitting} style={{ width: "100%", justifyContent: "center" }}>
                      {submitting ? "Submitting…" : "Accept offer"}
                    </button>
                  </form>
                )}
              </div>
            )}

            {tab === "Fees" && (
              <div className="card builder-card">
                <span className="eyebrow">Fees</span>

                {candidate.status !== "accepted" ? (
                  <p className="dash-sub">
                    Accept your offer under the "Offer" tab first — your fee amounts and payment reference will appear here as soon as you do.
                  </p>
                ) : (
                  <>
                    <p className="dash-sub" style={{ marginBottom: 4 }}>
                      Payment reference (quote this for every payment below): <strong>{candidate.fees.paymentCode}</strong>
                    </p>
                    {(candidate.fees.bank.bankName || candidate.fees.bank.accountNumber) && (
                      <p className="dash-sub" style={{ marginBottom: 12 }}>
                        {candidate.fees.bank.bankName && <>Bank: {candidate.fees.bank.bankName}<br /></>}
                        {candidate.fees.bank.accountName && <>Account name: {candidate.fees.bank.accountName}<br /></>}
                        {candidate.fees.bank.accountNumber && <>Account number: {candidate.fees.bank.accountNumber}</>}
                      </p>
                    )}

                    <div className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, marginBottom: 14 }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>1. Admission acceptance fee</p>
                      <p className="dash-sub" style={{ margin: 0 }}>
                        {candidate.fees.acceptanceFee.amount != null
                          ? formatMoney(candidate.fees.acceptanceFee.amount, candidate.fees.acceptanceFee.currency)
                          : "Amount to be confirmed by the Accounts office."}
                        {" — "}
                        {candidate.fees.acceptanceFee.confirmed ? "Confirmed ✓" : "Awaiting confirmation"}
                      </p>
                    </div>

                    <div className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                      <p style={{ margin: 0, fontWeight: 600 }}>2. School fees</p>
                      <p className="dash-sub" style={{ margin: 0 }}>
                        {candidate.fees.schoolFees.amount != null
                          ? formatMoney(candidate.fees.schoolFees.amount, candidate.fees.schoolFees.currency)
                          : "Amount to be confirmed by the Accounts office."}
                        {" — "}
                        {candidate.fees.schoolFees.confirmed
                          ? "Confirmed ✓"
                          : candidate.fees.acceptanceFee.confirmed
                          ? "Awaiting confirmation"
                          : "Pay only after your acceptance fee clears"}
                      </p>
                    </div>

                    {candidate.fees.acceptanceFee.confirmed && candidate.fees.schoolFees.confirmed && (
                      <p className="dash-notice" style={{ marginTop: 14 }}>
                        Both fees confirmed — your department will review your admission next. You'll receive a welcome
                        email with your matric number once approved; sign in with it to reach the rest of the portal.
                      </p>
                    )}
                  </>
                )}
              </div>
            )}
          </>
        )}
      </main>
    </div>
  );
}
