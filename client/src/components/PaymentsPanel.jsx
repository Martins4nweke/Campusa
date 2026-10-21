import { useEffect, useState } from "react";
import { staffApi } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import Disclosure from "./Disclosure.jsx";

// Payments tracker (2026-09-29) — summary by payment type (most recently
// active first) + the full list of payments, newest activity first,
// filterable by group (school fees / transcripts / admission), status,
// and a free-text search on name, matric or payment reference. Shown on
// the Accounts and Institution admin pages. Read-only: confirming a
// payment still happens in each type's own queue on the Accounts page.

const STATUS_LABELS = {
  awaiting_receipt: "Awaiting payment",
  awaiting_accounts: "Receipt submitted — awaiting Accounts",
  confirmed: "Confirmed",
  exempted: "Exempted",
  rejected: "Rejected / withdrawn",
};

const STATUS_COLORS = {
  awaiting_receipt: "var(--ink-soft)",
  awaiting_accounts: "#b7791f",
  confirmed: "#2f7d4f",
  exempted: "#4a6fa5",
  rejected: "#b0413e",
};

const GROUPS = [
  ["", "All payments"],
  ["school_fees", "School fees"],
  ["transcripts", "Transcripts & verification"],
  ["admission", "Application & acceptance fees"],
];

// Kept short so the list doesn't take over the page as payments grow —
// "Load more" fetches the next page into the same scrollable box.
const PAGE_SIZE = 20;

function when(iso) {
  if (!iso) return "—";
  return new Date(iso).toLocaleString(undefined, { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}

export default function PaymentsPanel() {
  const [summary, setSummary] = useState(null);
  const [payments, setPayments] = useState([]);
  const [total, setTotal] = useState(0);
  const [filters, setFilters] = useState({ group: "", status: "", search: "" });
  const [offset, setOffset] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);

  function load(nextOffset = 0, nextFilters = filters) {
    setLoading(true);
    setError(null);
    staffApi
      .listPayments({ ...nextFilters, limit: PAGE_SIZE, offset: nextOffset })
      .then((res) => {
        setPayments(nextOffset === 0 ? res.payments : (prev) => [...prev, ...res.payments]);
        setTotal(res.total);
        setOffset(nextOffset);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }

  useEffect(() => {
    staffApi.getPaymentsSummary().then((res) => setSummary(res.types)).catch((err) => setError(err.message));
    load(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function search(e) {
    e.preventDefault();
    load(0, filters);
  }

  function pickGroup(group) {
    const next = { ...filters, group };
    setFilters(next);
    load(0, next);
  }

  // Summary rows grouped under their heading, keeping the server's
  // most-recently-active-first order within each group.
  const grouped = {};
  for (const t of summary || []) (grouped[t.group] ||= []).push(t);

  return (
    // Collapsed by default, with the summary and the full list each
    // folding away separately (2026-09-29: "collapsible... so they don't
    // occupy too much space as the list grows").
    <CollapsibleSection
      title={`Payments${total ? ` (${total})` : ""}`}
      subtitle="Every fee payment — school fees, admission, transcripts and verification — with the most recent activity first. Confirming a payment still happens in its own queue on the Accounts page; this is the full record."
    >
      {error && <p className="dash-error">{error}</p>}

      <Disclosure title="Summary by payment type" defaultOpen>
      {summary && (
        <div style={{ overflowX: "auto" }}>
          <table className="data-table">
            <thead>
              <tr>
                <th>Payment type</th>
                <th>Awaiting payment</th>
                <th>Receipt submitted</th>
                <th>Confirmed</th>
                <th>Exempted</th>
                <th>Rejected</th>
                <th>Total</th>
                <th>Last activity</th>
              </tr>
            </thead>
            <tbody>
              {Object.entries(grouped).map(([groupName, types]) => [
                <tr key={groupName} className="data-table-group">
                  <td colSpan={8}><strong>{groupName}</strong></td>
                </tr>,
                ...types.map((t) => (
                  <tr key={t.type}>
                    <td>{t.label}</td>
                    <td>{t.counts.awaiting_receipt}</td>
                    <td><strong style={{ color: t.counts.awaiting_accounts ? STATUS_COLORS.awaiting_accounts : undefined }}>{t.counts.awaiting_accounts}</strong></td>
                    <td>{t.counts.confirmed}</td>
                    <td>{t.counts.exempted}</td>
                    <td>{t.counts.rejected}</td>
                    <td><strong>{t.total}</strong></td>
                    <td>{when(t.lastActivityAt)}</td>
                  </tr>
                )),
              ])}
            </tbody>
          </table>
        </div>
      )}
      </Disclosure>

      <Disclosure title={`All payments${total ? ` (${total})` : ""}`}>
      <div className="row" style={{ gap: 6, flexWrap: "wrap", marginBottom: 10 }}>
        {GROUPS.map(([value, label]) => (
          <button
            key={value || "all"}
            type="button"
            className={`btn tiny${filters.group === value ? " primary" : ""}`}
            onClick={() => pickGroup(value)}
          >
            {label}
          </button>
        ))}
      </div>

      <form onSubmit={search} className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
        <input
          placeholder="Search name, matric or payment reference"
          value={filters.search}
          onChange={(e) => setFilters({ ...filters, search: e.target.value })}
          style={{ flex: 2, minWidth: 220 }}
        />
        <select
          value={filters.status}
          onChange={(e) => setFilters({ ...filters, status: e.target.value })}
          style={{ flex: 1, minWidth: 180 }}
        >
          <option value="">Any status</option>
          {Object.entries(STATUS_LABELS).map(([value, label]) => (
            <option key={value} value={value}>{label}</option>
          ))}
        </select>
        <button className="btn primary" type="submit" disabled={loading}>Search</button>
      </form>

      <p className="dash-sub" style={{ marginBottom: 6 }}>
        {total} payment{total === 1 ? "" : "s"}{payments.length < total ? ` — showing the ${payments.length} most recent` : ""}
      </p>

      <div style={{ overflow: "auto", maxHeight: 460, border: "1px solid var(--border)", borderRadius: 8 }}>
        <table className="data-table">
          <thead style={{ position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
            <tr>
              <th>Last activity</th>
              <th>Payment</th>
              <th>Student / candidate</th>
              <th>Reference</th>
              <th>Receipt</th>
              <th>Status</th>
              <th>Confirmed by</th>
            </tr>
          </thead>
          <tbody>
            {payments.map((p) => (
              <tr key={`${p.type}-${p.id}`}>
                <td>{when(p.activityAt)}</td>
                <td>
                  {p.typeLabel}
                  {p.detail && <div className="dash-sub" style={{ marginBottom: 0 }}>{p.detail}</div>}
                </td>
                <td>
                  {p.personName}
                  {p.matricNumber && <div className="mono dash-sub" style={{ marginBottom: 0 }}>{p.matricNumber}</div>}
                </td>
                <td className="mono">{p.paymentReference || "—"}</td>
                <td>
                  {p.receiptUrl ? (
                    <a href={p.receiptUrl} target="_blank" rel="noreferrer">View</a>
                  ) : p.hasReceipt ? (
                    <span className="dash-sub">Uploaded</span>
                  ) : (
                    "—"
                  )}
                </td>
                <td style={{ color: STATUS_COLORS[p.status], fontWeight: 600 }}>{STATUS_LABELS[p.status] || p.status}</td>
                <td>
                  {p.confirmedByName || "—"}
                  {p.confirmedAt && <div className="dash-sub" style={{ marginBottom: 0 }}>{when(p.confirmedAt)}</div>}
                </td>
              </tr>
            ))}
            {payments.length === 0 && !loading && (
              <tr><td colSpan={7} className="data-table-empty">No payments match.</td></tr>
            )}
          </tbody>
        </table>
      </div>

      {payments.length < total && (
        <button className="btn" style={{ marginTop: 10 }} disabled={loading} onClick={() => load(offset + PAGE_SIZE)}>
          {loading ? "Loading…" : "Load more"}
        </button>
      )}
      </Disclosure>
    </CollapsibleSection>
  );
}
