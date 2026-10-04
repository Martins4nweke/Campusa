import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";

// Accounts — admission application fees (2026-09-29). Every applicant's
// uploaded receipt lands here. A confirmed fee is one of the eligibility
// rules: until Accounts confirms it the applicant shows as "not eligible
// yet" and can't be put on the entrance test. A receipt that can't be
// matched is rejected with a reason; the applicant sees it in their portal
// (and by email) and uploads a new one, which brings them back here.

function money(n) {
  return n == null ? "—" : Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 });
}

export default function ApplicationFeesPanel() {
  const [data, setData] = useState(null);
  const [refs, setRefs] = useState({});
  const [rejecting, setRejecting] = useState(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  function load() {
    staffApi.listApplicationFees().then(setData).catch((err) => setError(err.message));
  }
  useEffect(load, []);

  async function confirm(a) {
    setError(null);
    try {
      await staffApi.confirmApplicationFee(a.id, refs[a.id] || "");
      setNotice(`${a.name}'s application fee confirmed — they are now eligible for the entrance test (if they meet the other rules).`);
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function reject(a) {
    setError(null);
    try {
      await staffApi.rejectApplicationFee(a.id, reason);
      setNotice(`${a.name}'s receipt rejected — they have been asked to upload a correct one.`);
      setRejecting(null);
      setReason("");
      load();
    } catch (err) {
      setError(err.message);
    }
  }

  const apps = data?.applications;
  const pending = apps?.filter((a) => !a.rejectedReason) || [];
  const rejected = apps?.filter((a) => a.rejectedReason) || [];

  return (
    <CollapsibleSection
      title={`Admission application fees awaiting confirmation${pending.length ? ` (${pending.length})` : ""}`}
      subtitle={`Receipts uploaded by intending students${data && (data.feeUndergraduate || data.feePostgraduate) ? ` (fees: undergraduate ${data.feeUndergraduate ? money(data.feeUndergraduate) : "free"}, postgraduate ${data.feePostgraduate ? money(data.feePostgraduate) : "free"})` : ""}. A confirmed fee is part of the eligibility check — applicants can't take the entrance test until you confirm it.`}
      defaultOpen={pending.length > 0}
    >
      {error && <p className="dash-error">{error}</p>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!apps ? (
        <p className="dash-sub">Loading…</p>
      ) : (
        <>
          {pending.length === 0 && <p className="dash-sub">Nobody waiting.</p>}
          {pending.map((a) => (
            <div key={a.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 6 }}>
              <p style={{ margin: 0 }}>
                <strong>{a.name}</strong> — <span className="mono">{a.applicationNumber}</span> · {a.programmeName}
                {a.feeDue != null && <> · <strong>{money(a.feeDue)}</strong> ({a.programmeLevel} fee)</>}
                <span className="dash-sub" style={{ display: "block", marginBottom: 0 }}>
                  Reference given: <strong className="mono">{a.paymentReference || "—"}</strong> · {a.email}{a.phone ? ` · ${a.phone}` : ""} · submitted {a.submittedAt ? new Date(a.submittedAt).toLocaleDateString() : "—"}
                </span>
              </p>
              <div className="row" style={{ gap: 8, flexWrap: "wrap", alignItems: "center" }}>
                {a.receiptUrl ? (
                  <a className="btn tiny" href={a.receiptUrl} target="_blank" rel="noreferrer">View receipt</a>
                ) : (
                  <span className="dash-sub" style={{ marginBottom: 0 }}>{a.hasReceipt ? "Receipt uploaded (refresh to reload the link)" : "No receipt"}</span>
                )}
                <input
                  placeholder="Confirmed reference (optional)"
                  style={{ flex: 1, minWidth: 180 }}
                  value={refs[a.id] || ""}
                  onChange={(e) => setRefs((prev) => ({ ...prev, [a.id]: e.target.value }))}
                />
                <button className="btn primary tiny" onClick={() => confirm(a)}>Confirm fee</button>
                <button className="btn tiny" onClick={() => { setRejecting(rejecting === a.id ? null : a.id); setReason(""); }}>
                  {rejecting === a.id ? "Cancel" : "Reject receipt"}
                </button>
              </div>
              {rejecting === a.id && (
                <div className="row" style={{ gap: 8, flexWrap: "wrap" }}>
                  <input
                    autoFocus
                    placeholder="Reason, e.g. amount paid is short, or no matching payment found"
                    style={{ flex: 1, minWidth: 240 }}
                    value={reason}
                    onChange={(e) => setReason(e.target.value)}
                  />
                  <button className="btn tiny primary" disabled={!reason.trim()} onClick={() => reject(a)}>Send back to applicant</button>
                </div>
              )}
            </div>
          ))}

          {rejected.length > 0 && (
            <>
              <p style={{ margin: "14px 0 6px" }}><strong>Rejected — waiting for a new receipt ({rejected.length})</strong></p>
              {rejected.map((a) => (
                <div key={a.id} className="question-row" style={{ flexDirection: "column", alignItems: "stretch", gap: 4 }}>
                  <p style={{ margin: 0 }}>
                    {a.name} — <span className="mono">{a.applicationNumber}</span> · {a.programmeName}
                {a.feeDue != null && <> · <strong>{money(a.feeDue)}</strong> ({a.programmeLevel} fee)</>}
                    <span className="dash-sub" style={{ display: "block", marginBottom: 0 }}>
                      Reason: {a.rejectedReason} · {a.rejectedAt ? new Date(a.rejectedAt).toLocaleString() : ""}
                    </span>
                  </p>
                  <div className="row" style={{ gap: 8 }}>
                    {a.receiptUrl && <a className="btn tiny" href={a.receiptUrl} target="_blank" rel="noreferrer">View old receipt</a>}
                    <button className="btn tiny" onClick={() => confirm(a)}>Confirm anyway</button>
                  </div>
                </div>
              ))}
            </>
          )}
        </>
      )}
    </CollapsibleSection>
  );
}
