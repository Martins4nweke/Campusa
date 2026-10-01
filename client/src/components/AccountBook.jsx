import { useEffect, useState } from "react";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";
import CollapsibleSection from "./CollapsibleSection.jsx";
import Disclosure from "./Disclosure.jsx";

// School fees account book (2026-09-29) — see server routes/accountBook.js.
// Everything starts collapsed (hide, then expand): the whole book, and
// inside it each section — by session, since inception, and the ledger.
//
//   * Since-inception headline: total amount, payments, students.
//   * Filters (department, level, programme) apply to every section.
//   * By academic session: students paid, payments, total — each session
//     expands to its own department and level breakdown.
//   * Payments ledger: every payment, newest first, searchable by matric,
//     name or programme, with its receipt; Accounts can fill in the
//     amount on older payments that were confirmed before amounts were
//     recorded.

const LEVELS = [100, 200, 300, 400, 500, 600, 700];
const PAGE_SIZE = 20;

function money(amount, currency) {
  try {
    return new Intl.NumberFormat(undefined, { style: "currency", currency, currencyDisplay: "narrowSymbol", maximumFractionDigits: 0 }).format(amount || 0);
  } catch {
    return `${currency} ${(amount || 0).toLocaleString()}`;
  }
}

function TotalsTable({ rows, labelHeader, label, currency }) {
  return (
    <div style={{ overflowX: "auto" }}>
      <table className="data-table">
        <thead>
          <tr>
            <th>{labelHeader}</th>
            <th>Students paid</th>
            <th>Payments</th>
            <th>Total</th>
            <th>Missing amount</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r, i) => (
            <tr key={i}>
              <td>{label(r)}</td>
              <td>{r.studentsPaid}</td>
              <td>{r.payments}</td>
              <td><strong>{money(r.totalAmount, currency)}</strong></td>
              <td>{r.missingAmount || "—"}</td>
            </tr>
          ))}
          {rows.length === 0 && <tr><td colSpan={5} className="data-table-empty">No payments.</td></tr>}
        </tbody>
      </table>
    </div>
  );
}

function Breakdown({ filters, currency }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    setData(null);
    staffApi.getAccountBookBreakdown(filters).then(setData).catch((err) => setError(err.message));
  }, [JSON.stringify(filters)]); // eslint-disable-line react-hooks/exhaustive-deps
  if (error) return <p className="dash-error">{error}</p>;
  if (!data) return <p className="dash-sub">Loading…</p>;
  return (
    <div style={{ display: "grid", gap: 14 }}>
      <TotalsTable rows={data.byDepartment} labelHeader="Department" label={(r) => r.departmentName} currency={currency} />
      <TotalsTable rows={data.byLevel} labelHeader="Level" label={(r) => (r.level ? `${r.level} Level` : "Level not on record")} currency={currency} />
    </div>
  );
}

export default function AccountBook() {
  const staff = getStoredStaff() || {};
  const canEditAmounts = !!staff.isAccounts;

  const [structure, setStructure] = useState({ departments: [], programmes: [], sessions: [] });
  const [draftFilters, setDraftFilters] = useState({ departmentId: "", level: "", programmeId: "" });
  const [filters, setFilters] = useState({ departmentId: "", level: "", programmeId: "" });
  const [overview, setOverview] = useState(null);
  const [openSession, setOpenSession] = useState(null);
  const [error, setError] = useState(null);

  const [ledgerQuery, setLedgerQuery] = useState({ search: "", sessionId: "", missingAmount: false });
  const [entries, setEntries] = useState([]);
  const [entriesTotal, setEntriesTotal] = useState(0);
  const [entriesOffset, setEntriesOffset] = useState(0);
  const [entriesLoading, setEntriesLoading] = useState(false);
  const [amountDrafts, setAmountDrafts] = useState({});
  const [savingId, setSavingId] = useState(null);
  const [ledgerOpen, setLedgerOpen] = useState(false);

  useEffect(() => {
    staffApi
      .getAcademicStructure()
      .then(({ departments, programmes, sessions }) => setStructure({ departments: departments || [], programmes: programmes || [], sessions: sessions || [] }))
      .catch(() => {});
  }, []);

  function loadOverview(f = filters) {
    setError(null);
    staffApi.getAccountBookOverview(f).then(setOverview).catch((err) => setError(err.message));
  }

  function loadEntries(nextOffset = 0, f = filters, q = ledgerQuery) {
    setEntriesLoading(true);
    staffApi
      .getAccountBookEntries({
        ...f,
        search: q.search,
        sessionId: q.sessionId,
        missingAmount: q.missingAmount ? "true" : "",
        limit: PAGE_SIZE,
        offset: nextOffset,
      })
      .then((res) => {
        setEntries((prev) => (nextOffset === 0 ? res.entries : [...prev, ...res.entries]));
        setEntriesTotal(res.total);
        setEntriesOffset(nextOffset);
      })
      .catch((err) => setError(err.message))
      .finally(() => setEntriesLoading(false));
  }

  useEffect(() => {
    loadOverview();
    loadEntries(0);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function applyFilters(e) {
    e.preventDefault();
    setFilters(draftFilters);
    setOpenSession(null);
    loadOverview(draftFilters);
    loadEntries(0, draftFilters);
  }

  function clearFilters() {
    const blank = { departmentId: "", level: "", programmeId: "" };
    setDraftFilters(blank);
    setFilters(blank);
    setOpenSession(null);
    loadOverview(blank);
    loadEntries(0, blank);
  }

  function searchLedger(e) {
    e.preventDefault();
    loadEntries(0);
  }

  function showMissingOnly() {
    const q = { ...ledgerQuery, missingAmount: true };
    setLedgerQuery(q);
    setLedgerOpen(true);
    loadEntries(0, filters, q);
  }

  async function saveAmount(entry) {
    const value = amountDrafts[`${entry.kind}:${entry.id}`];
    if (value === undefined || value === "") return;
    setSavingId(entry.id);
    setError(null);
    try {
      const { amount } = await staffApi.setAccountBookAmount(entry.kind, entry.id, value);
      setEntries((prev) => prev.map((e) => (e.id === entry.id && e.kind === entry.kind ? { ...e, amount } : e)));
      loadOverview();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  const currency = overview?.currency || "NGN";
  const programmesForDept = draftFilters.departmentId
    ? structure.programmes.filter((p) => p.departmentId === draftFilters.departmentId)
    : structure.programmes;
  const activeFilterText = [
    filters.departmentId && structure.departments.find((d) => d.id === filters.departmentId)?.name,
    filters.level && `${filters.level} Level`,
    filters.programmeId && structure.programmes.find((p) => p.id === filters.programmeId)?.name,
  ].filter(Boolean).join(" · ");

  return (
    <CollapsibleSection
      title="School fees account book"
      subtitle="Every school fee payment, by academic session — returning students' semester fees and new students' school fees. Amounts come from what Accounts recorded when confirming each payment."
    >
      {error && <p className="dash-error">{error}</p>}

      {overview && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "baseline", marginBottom: 6 }}>
          <div>
            <div className="dash-sub" style={{ marginBottom: 2 }}>
              Total since inception{activeFilterText ? ` — ${activeFilterText}` : ""}
            </div>
            <div style={{ fontSize: 26, fontWeight: 700, fontVariantNumeric: "tabular-nums" }}>
              {money(overview.allTime.totalAmount, currency)}
            </div>
          </div>
          <div>
            <div className="dash-sub" style={{ marginBottom: 2 }}>Students who have paid</div>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{overview.allTime.studentsPaid.toLocaleString()}</div>
          </div>
          <div>
            <div className="dash-sub" style={{ marginBottom: 2 }}>Payments</div>
            <div style={{ fontSize: 20, fontWeight: 600 }}>{overview.allTime.payments.toLocaleString()}</div>
          </div>
        </div>
      )}
      {overview?.allTime.missingAmount > 0 && (
        <p className="dash-notice" style={{ marginTop: 6 }}>
          {overview.allTime.missingAmount} older payment{overview.allTime.missingAmount === 1 ? " has" : "s have"} no amount recorded, so the
          total above is incomplete.{" "}
          {canEditAmounts && (
            <button type="button" className="btn tiny" onClick={showMissingOnly}>Show them in the ledger</button>
          )}
        </p>
      )}

      <form onSubmit={applyFilters} className="row" style={{ gap: 8, flexWrap: "wrap", marginTop: 10 }}>
        <select
          value={draftFilters.departmentId}
          onChange={(e) => setDraftFilters({ ...draftFilters, departmentId: e.target.value, programmeId: "" })}
          style={{ minWidth: 200 }}
        >
          <option value="">All departments</option>
          {structure.departments.map((d) => <option key={d.id} value={d.id}>{d.name}</option>)}
        </select>
        <select value={draftFilters.level} onChange={(e) => setDraftFilters({ ...draftFilters, level: e.target.value })}>
          <option value="">All levels</option>
          {LEVELS.map((l) => <option key={l} value={l}>{l} Level</option>)}
        </select>
        <select
          value={draftFilters.programmeId}
          onChange={(e) => setDraftFilters({ ...draftFilters, programmeId: e.target.value })}
          style={{ minWidth: 200 }}
        >
          <option value="">All programmes</option>
          {programmesForDept.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
        </select>
        <button className="btn primary" type="submit">Apply</button>
        {activeFilterText && <button className="btn" type="button" onClick={clearFilters}>Clear</button>}
      </form>

      <Disclosure title="By academic session" defaultOpen>
        {overview && (
          <div style={{ overflowX: "auto" }}>
            <table className="data-table">
              <thead>
                <tr>
                  <th>Academic session</th>
                  <th>Students paid</th>
                  <th>Payments</th>
                  <th>Total</th>
                  <th>Missing amount</th>
                  <th></th>
                </tr>
              </thead>
              <tbody>
                {overview.sessions.map((s) => [
                  <tr key={s.sessionId}>
                    <td><strong>{s.sessionName}</strong></td>
                    <td>{s.studentsPaid}</td>
                    <td>{s.payments}</td>
                    <td><strong>{money(s.totalAmount, currency)}</strong></td>
                    <td>{s.missingAmount || "—"}</td>
                    <td>
                      <button type="button" className="btn tiny" onClick={() => setOpenSession(openSession === s.sessionId ? null : s.sessionId)}>
                        {openSession === s.sessionId ? "Hide breakdown" : "By department & level"}
                      </button>
                    </td>
                  </tr>,
                  openSession === s.sessionId && (
                    <tr key={`${s.sessionId}-breakdown`} className="data-table-subrow">
                      <td colSpan={6}>
                        <Breakdown filters={{ ...filters, sessionId: s.sessionId }} currency={currency} />
                      </td>
                    </tr>
                  ),
                ])}
                {overview.sessions.length === 0 && (
                  <tr><td colSpan={6} className="data-table-empty">No school fee payments recorded yet.</td></tr>
                )}
              </tbody>
            </table>
          </div>
        )}
      </Disclosure>

      <Disclosure title="Since inception — by department and level">
        <Breakdown filters={filters} currency={currency} />
      </Disclosure>

      <Disclosure open={ledgerOpen} onToggle={setLedgerOpen} title={`Payments ledger${entriesTotal ? ` (${entriesTotal.toLocaleString()})` : ""}`}>
        <form onSubmit={searchLedger} className="row" style={{ gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
          <input
            placeholder="Search matric number, name or programme"
            value={ledgerQuery.search}
            onChange={(e) => setLedgerQuery({ ...ledgerQuery, search: e.target.value })}
            style={{ flex: 2, minWidth: 220 }}
          />
          <select value={ledgerQuery.sessionId} onChange={(e) => setLedgerQuery({ ...ledgerQuery, sessionId: e.target.value })}>
            <option value="">All sessions</option>
            {structure.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
          </select>
          <label className="dash-sub" style={{ display: "flex", alignItems: "center", gap: 6, marginBottom: 0 }}>
            <input
              type="checkbox"
              checked={ledgerQuery.missingAmount}
              onChange={(e) => setLedgerQuery({ ...ledgerQuery, missingAmount: e.target.checked })}
            />
            Missing amount only
          </label>
          <button className="btn primary" type="submit" disabled={entriesLoading}>Search</button>
        </form>

        {/* Fixed-height scroll box so a long ledger doesn't take over the page. */}
        <div style={{ overflow: "auto", maxHeight: 460, border: "1px solid var(--border)", borderRadius: 8 }}>
          <table className="data-table">
            <thead style={{ position: "sticky", top: 0, background: "var(--surface)", zIndex: 1 }}>
              <tr>
                <th>Confirmed</th>
                <th>Student</th>
                <th>Session</th>
                <th>Department / programme</th>
                <th>Level</th>
                <th>Reference</th>
                <th>Receipt</th>
                <th>Amount</th>
              </tr>
            </thead>
            <tbody>
              {entries.map((e) => {
                const key = `${e.kind}:${e.id}`;
                return (
                  <tr key={key}>
                    <td>{e.confirmedAt ? new Date(e.confirmedAt).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—"}</td>
                    <td>
                      {e.personName}
                      <div className="mono dash-sub" style={{ marginBottom: 0 }}>{e.matricNumber || "No matric yet (new intake)"}</div>
                    </td>
                    <td>
                      {e.sessionName}
                      <div className="dash-sub" style={{ marginBottom: 0 }}>{e.kind === "new_intake" ? "New intake" : e.term}</div>
                    </td>
                    <td>
                      {e.departmentName || "—"}
                      {e.programmeName && <div className="dash-sub" style={{ marginBottom: 0 }}>{e.programmeName}</div>}
                    </td>
                    <td>{e.level ? `${e.level}L` : "—"}</td>
                    <td className="mono">{e.paymentReference || "—"}</td>
                    <td>
                      {e.receiptUrl ? <a href={e.receiptUrl} target="_blank" rel="noreferrer">View</a> : e.hasReceipt ? "Uploaded" : "—"}
                    </td>
                    <td style={{ fontVariantNumeric: "tabular-nums" }}>
                      {e.amount != null ? (
                        <strong>{money(e.amount, currency)}</strong>
                      ) : canEditAmounts ? (
                        <div className="row" style={{ gap: 6, flexWrap: "nowrap" }}>
                          <input
                            type="number"
                            min="0"
                            step="0.01"
                            placeholder="Amount"
                            style={{ width: 110 }}
                            value={amountDrafts[key] ?? ""}
                            onChange={(ev) => setAmountDrafts((prev) => ({ ...prev, [key]: ev.target.value }))}
                          />
                          <button type="button" className="btn tiny primary" disabled={savingId === e.id || !amountDrafts[key]} onClick={() => saveAmount(e)}>
                            Save
                          </button>
                        </div>
                      ) : (
                        <span className="dash-sub">Not recorded</span>
                      )}
                    </td>
                  </tr>
                );
              })}
              {entries.length === 0 && !entriesLoading && (
                <tr><td colSpan={8} className="data-table-empty">No payments match.</td></tr>
              )}
            </tbody>
          </table>
        </div>
        {entries.length < entriesTotal && (
          <button type="button" className="btn" style={{ marginTop: 10 }} disabled={entriesLoading} onClick={() => loadEntries(entriesOffset + PAGE_SIZE)}>
            {entriesLoading ? "Loading…" : "Load more"}
          </button>
        )}
      </Disclosure>
    </CollapsibleSection>
  );
}
