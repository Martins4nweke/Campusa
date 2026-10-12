import { useCallback, useEffect, useState } from "react";
import { call, uploadReceipt, openReceipt, MAX_RECEIPT_MB } from "../lib/planApi.js";
import PlanUpgrade from "./PlanUpgrade.jsx";

const fmt = (n) => Number(n || 0).toLocaleString();
const when = (iso) => new Date(iso).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" });

function Bar({ label, used, limit, unit = "" }) {
  const pct = limit ? Math.min(100, Math.round((used / limit) * 100)) : 0;
  const color = limit && used >= limit ? "var(--flag, #c0392b)" : limit && used / limit >= 0.8 ? "#b7791f" : "var(--signal, #2b7a78)";
  return (
    <div style={{ marginTop: 8 }}>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 12.5 }}>
        <span>{label}</span>
        <span>
          {fmt(used)}{unit} / {limit === null || limit === undefined ? "no fixed limit" : `${fmt(limit)}${unit}`}
        </span>
      </div>
      {limit ? (
        <div style={{ height: 6, borderRadius: 3, background: "var(--surface-2, #e8e8e8)", marginTop: 3 }}>
          <div style={{ width: `${pct}%`, height: "100%", borderRadius: 3, background: color }} />
        </div>
      ) : null}
    </div>
  );
}

// Institution admin: the plan, what has been used, an upgrade request, and payment receipts.
// Collapsed to one line until opened. Visible to the institution coordinator only (the server checks too).
export default function PlanPanel() {
  const [open, setOpen] = useState(false);
  const [status, setStatus] = useState(null);
  const [receipts, setReceipts] = useState([]);
  const [msg, setMsg] = useState(null);
  const [error, setError] = useState(null);
  const [file, setFile] = useState(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call("/staff/plan-status").then(setStatus).catch(() => {});
    call("/staff/plan/receipts").then((d) => setReceipts(d.receipts || [])).catch(() => {});
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  if (!status || status.hidden) return null;

  const u = status.used;
  const l = status.limits;
  const summary = status.planLabel
    ? `${status.planLabel}${l && l.students !== null ? ` · ${fmt(u.students)} of ${fmt(l.students)} students` : ` · ${fmt(u.students)} students`}${status.endsAt ? ` · ends ${when(status.endsAt)}` : ""}`
    : "No plan chosen yet";

  async function addReceipt() {
    if (!file) return;
    if (file.size > MAX_RECEIPT_MB * 1024 * 1024) {
      setError(`The receipt is larger than ${MAX_RECEIPT_MB} MB.`);
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await uploadReceipt(file, note, null);
      setFile(null);
      setNote("");
      setMsg("Receipt uploaded. The Varsitor team has been told.");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(false);
    }
  }

  async function download(id) {
    setError(null);
    try {
      await openReceipt(`/staff/plan/receipts/${id}/download`);
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card builder-card" id="plan">
      <div className="builder-exam-head" style={{ marginBottom: open ? 10 : 0 }}>
        <span>
          <span className="eyebrow">Plan and usage</span>
          <span className="dash-sub" style={{ marginLeft: 10, marginBottom: 0 }}>{summary}</span>
        </span>
        <button className="btn tiny" onClick={() => setOpen((o) => !o)}>{open ? "Hide" : "View"}</button>
      </div>
      {open && (
        <>
          {error && <p className="dash-error">{error}</p>}
          {msg && <p className="dash-notice">{msg}</p>}
          {status.notices.map((n) => (
            <p key={n.key} className="dash-sub" style={{ margin: "4px 0", color: n.level === "bad" ? "var(--flag, #c0392b)" : "#b7791f" }}>{n.text}</p>
          ))}
          {l ? (
            <>
              <Bar label="Students" used={u.students} limit={l.students} />
              <Bar label="Live-lecture hours this month" used={u.attendeeHours} limit={l.attendeeHours} unit=" h" />
              <Bar label="AI marking this month (exams)" used={u.aiExams} limit={l.aiExams} />
            </>
          ) : (
            <p className="dash-sub">Ask the Varsitor team to set up your plan, or request one below.</p>
          )}

          <div style={{ marginTop: 14 }}>
            <strong style={{ fontSize: 13 }}>Upgrade</strong>
            {status.pendingRequest ? (
              <p className="dash-sub" style={{ marginTop: 4 }}>Upgrade to {status.pendingRequest.label} requested on {when(status.pendingRequest.at)} - waiting for approval.</p>
            ) : status.upgradeOptions.length ? (
              <div style={{ marginTop: 6, maxWidth: 520 }}>
                <PlanUpgrade
                  status={status}
                  onSent={(label, receiptFailed) => {
                    setMsg(`Request for ${label} sent. It will be reviewed shortly.`);
                    if (receiptFailed) setError(`The request was sent but the receipt could not be attached: ${receiptFailed}`);
                    load();
                  }}
                />
              </div>
            ) : (
              <p className="dash-sub" style={{ marginTop: 4 }}>You are on the highest plan.</p>
            )}
          </div>

          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", fontSize: 13, fontWeight: 600 }}>Payment receipts ({receipts.length})</summary>
            <div style={{ marginTop: 8 }}>
              {receipts.length === 0 && <p className="dash-sub">No receipts uploaded yet.</p>}
              {receipts.map((r) => (
                <div key={r.id} style={{ display: "flex", justifyContent: "space-between", gap: 8, alignItems: "center", padding: "5px 0", borderBottom: "1px solid var(--border)", fontSize: 12.5 }}>
                  <span style={{ minWidth: 0 }}>
                    <span style={{ wordBreak: "break-word" }}>{r.file_name}</span>
                    <span className="dash-sub" style={{ display: "block", margin: 0, fontSize: 11 }}>
                      {when(r.created_at)}{r.uploaded_by ? ` · ${r.uploaded_by}` : ""}{r.note ? ` · ${r.note}` : ""}
                    </span>
                  </span>
                  <button className="btn tiny" onClick={() => download(r.id)}>Download</button>
                </div>
              ))}
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6, maxWidth: 520 }}>
                <strong style={{ fontSize: 12.5 }}>Upload a receipt</strong>
                <input type="file" accept=".pdf,.jpg,.jpeg,.png,.webp,.heic" onChange={(e) => setFile(e.target.files[0] || null)} style={{ fontSize: 12 }} />
                <input value={note} maxLength={300} placeholder="Note (amount, date, bank reference)" onChange={(e) => setNote(e.target.value)} style={{ fontSize: 12, minHeight: 0 }} />
                <div>
                  <button className="btn primary tiny" disabled={!file || busy} onClick={addReceipt}>{busy ? "Uploading…" : "Upload receipt"}</button>
                </div>
              </div>
            </div>
          </details>
        </>
      )}
    </div>
  );
}
