import { useEffect, useState } from "react";
import { useParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import { staffApi } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// Public, no-login offer page: the link in the offer email (see DECISIONS.md "Simpler admission"). Possessing the
// token in the URL IS the authentication. Mainly for candidates the Admissions office uploaded from a list; people
// who applied online do the same steps in their applicant portal. One page, four steps:
//   1. accept the offer (upload the signed letter)  2. pay the acceptance fee and upload the receipt
//   3. pay the school fees and upload the receipt   4. the matric number is issued once Accounts confirms both.
// This page can never reach course registration, lectures, exams or grades: those live behind the real student
// sign-in, which this person only gets once admitted.
const STEPS = ["Accept the offer", "Pay the acceptance fee", "Pay the school fees", "Get your matric number"];

function money(amount, currency) {
  if (amount == null) return "Amount to be confirmed by the university";
  return `${currency || "NGN"} ${Number(amount).toLocaleString("en-NG", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
}

export default function AcceptOffer() {
  const { token } = useParams();
  const [candidate, setCandidate] = useState(null);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [file, setFile] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  function reload() {
    return staffApi
      .getAdmissionOffer(token)
      .then(({ candidate }) => setCandidate(candidate))
      .catch((err) => setError(err.message));
  }

  useEffect(() => {
    reload();
  }, [token]); // eslint-disable-line react-hooks/exhaustive-deps

  async function accept(e) {
    e.preventDefault();
    setError(null);
    if (!file) return setError("Upload your signed acceptance letter first.");
    setSubmitting(true);
    try {
      await staffApi.acceptAdmissionOffer(token, file);
      setNotice("Offer accepted. Now pay your acceptance fee and upload the receipt below.");
      await reload();
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  }

  const c = candidate;
  const f = c?.fees;
  const accepted = c && c.status !== "offer_sent";
  const done = c ? [accepted, f.acceptanceFee.confirmed, f.schoolFees.confirmed, c.status === "admitted"] : [];

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand />
      </header>
      <main style={{ maxWidth: 640, margin: "0 auto", padding: "20px 22px 40px" }}>
        {error && <p className="dash-error">{error}</p>}
        {notice && <p className="dash-notice">{notice}</p>}

        {c && (
          <div className="card builder-card">
            <span className="eyebrow">Offer of admission</span>
            <p>
              Dear {c.fullName}, you've been offered admission into <strong>{c.programmeName || c.departmentName}</strong> ({c.facultyName}) at{" "}
              {c.institutionName} for the {c.sessionName} session, Level {c.level}.
            </p>
            <ol style={{ paddingLeft: 18, margin: "0 0 14px" }}>
              {STEPS.map((s, i) => (
                <li key={s} style={{ fontWeight: done[i] ? 400 : 600 }}>
                  {done[i] ? "✓ " : ""}
                  {s}
                </li>
              ))}
            </ol>

            {c.status === "admitted" && (
              <p className="dash-notice">
                Admitted. Your matric number is <strong>{c.matricNumber}</strong>. We've emailed you how to sign in to the student portal.
              </p>
            )}

            {c.status === "offer_sent" && (
              <form onSubmit={accept} className="new-exam-form">
                <p className="dash-sub">
                  Download your offer letter from the email, sign it, and upload a scan or photo of the signed copy here to accept.
                  {c.acceptBy && <> Accept by {new Date(c.acceptBy).toLocaleDateString()}.</>}
                </p>
                <input type="file" accept=".pdf,.jpg,.jpeg,.png" required onChange={(e) => setFile(e.target.files[0])} />
                <button className="btn primary" type="submit" disabled={submitting} style={{ width: "100%", justifyContent: "center" }}>
                  {submitting ? "Submitting…" : "Accept the offer"}
                </button>
              </form>
            )}

            {accepted && c.status !== "admitted" && (
              <>
                <p className="dash-sub" style={{ marginBottom: 4 }}>
                  Payment description for every payment: <strong>{f.paymentCode}</strong>
                </p>
                {(f.bank.bankName || f.bank.accountNumber) && (
                  <p className="dash-sub" style={{ marginBottom: 12 }}>
                    {f.bank.bankName && <>Bank: {f.bank.bankName}<br /></>}
                    {f.bank.accountName && <>Account name: {f.bank.accountName}<br /></>}
                    {f.bank.accountNumber && <>Account number: {f.bank.accountNumber}</>}
                  </p>
                )}
                <FeeBox token={token} kind="acceptance" title="Acceptance fee" fee={f.acceptanceFee} currency={f.currency} onDone={reload} />
                <FeeBox
                  token={token}
                  kind="school"
                  title="School fees (first year)"
                  fee={f.schoolFees}
                  currency={f.currency}
                  locked={!f.acceptanceFee.confirmed}
                  onDone={reload}
                />
                {f.acceptanceFee.confirmed && f.schoolFees.confirmed && (
                  <p className="dash-notice" style={{ marginTop: 14 }}>
                    Both payments are confirmed. {c.status === "forwarded_to_hod" ? "Your department's HOD is completing your admission." : "The university is finishing your admission."}{" "}
                    Your matric number will appear here and in a welcome email.
                  </p>
                )}
              </>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function FeeBox({ token, kind, title, fee, currency, locked = false, onDone }) {
  const [file, setFile] = useState(null);
  const [reference, setReference] = useState(fee.receiptReference || "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [open, setOpen] = useState(false);

  async function send(e) {
    e.preventDefault();
    if (!file) return setError("Choose the receipt file.");
    setBusy(true);
    setError(null);
    try {
      await staffApi.uploadOfferReceipt(token, kind, file, reference);
      setOpen(false);
      setFile(null);
      await onDone();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  const state = fee.confirmed
    ? "Confirmed ✓"
    : fee.rejectedReason
      ? "Receipt not accepted — upload a new one"
      : fee.receiptUploaded
        ? "Receipt sent — waiting for Accounts"
        : locked
          ? "Pay this after your acceptance fee is confirmed"
          : "Not paid yet";
  const showForm = !fee.confirmed && !locked && (open || !fee.receiptUploaded || fee.rejectedReason);

  return (
    <div className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4, marginBottom: 12 }}>
      <p style={{ margin: 0, fontWeight: 600 }}>{title}</p>
      <p className="dash-sub" style={{ margin: 0 }}>
        {money(fee.amount, currency)} — {state}
        {fee.receiptUploaded && !fee.confirmed && !fee.rejectedReason && !open && (
          <>
            {" "}
            <button type="button" className="btn tiny" onClick={() => setOpen(true)}>Replace receipt</button>
          </>
        )}
      </p>
      {fee.rejectedReason && !fee.confirmed && <p className="dash-error" style={{ margin: 0 }}>Accounts said: {fee.rejectedReason}</p>}
      {showForm && (
        <form onSubmit={send} className="new-exam-form" style={{ marginTop: 6 }}>
          {error && <p className="dash-error">{error}</p>}
          <input value={reference} onChange={(e) => setReference(e.target.value)} placeholder="Payment reference on the receipt (teller or transaction number)" />
          <input type="file" accept=".pdf,.jpg,.jpeg,.png" onChange={(e) => setFile(e.target.files?.[0] || null)} />
          <button className="btn primary" type="submit" disabled={busy}>{busy ? "Uploading…" : "Send receipt to Accounts"}</button>
        </form>
      )}
    </div>
  );
}
