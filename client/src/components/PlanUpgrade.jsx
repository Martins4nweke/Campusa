import { useState } from "react";
import { call, uploadReceipt, describePlan, MAX_RECEIPT_MB } from "../lib/planApi.js";

// Choose a higher plan, add a note and (optionally) a payment receipt, then send the request.
// Used in the staff banner and in the Plan and usage section.
export default function PlanUpgrade({ status, onSent }) {
  const [plan, setPlan] = useState("");
  const [note, setNote] = useState("");
  const [file, setFile] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const options = status.upgradeOptions || [];
  const chosen = options.find((o) => o.key === plan);

  async function send() {
    if (!plan) return;
    if (file && file.size > MAX_RECEIPT_MB * 1024 * 1024) {
      setError(`The receipt is larger than ${MAX_RECEIPT_MB} MB.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const r = await call("/staff/plan/upgrade-request", "POST", { plan, note });
      let receiptFailed = null;
      if (file) {
        try {
          await uploadReceipt(file, note, r.requestId);
        } catch (err) {
          receiptFailed = err.message;
        }
      }
      onSent && onSent(r.label, receiptFailed);
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 6, fontSize: 12.5 }}>
      <select value={plan} onChange={(e) => setPlan(e.target.value)} style={{ fontSize: 12, minHeight: 0, maxWidth: "100%" }}>
        <option value="">Choose a plan</option>
        {options.map((o) => (
          <option key={o.key} value={o.key}>
            {o.label}
          </option>
        ))}
      </select>
      {chosen && <div style={{ color: "var(--ink-soft)" }}>{describePlan(chosen, status.billing)}</div>}
      <input value={note} maxLength={300} placeholder="Note (optional)" onChange={(e) => setNote(e.target.value)} style={{ fontSize: 12, minHeight: 0 }} />
      <label style={{ color: "var(--ink-soft)" }}>
        Payment receipt (optional, PDF or photo, up to {MAX_RECEIPT_MB} MB)
        <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" onChange={(e) => setFile(e.target.files[0] || null)} style={{ display: "block", marginTop: 2, fontSize: 12 }} />
      </label>
      {error && <div style={{ color: "var(--flag, #c0392b)" }}>{error}</div>}
      <div>
        <button type="button" className="btn primary tiny" disabled={!plan || busy} onClick={send}>
          {busy ? "Sending…" : "Send request"}
        </button>
      </div>
    </div>
  );
}
