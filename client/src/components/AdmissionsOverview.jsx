import { useEffect, useState } from "react";
import CollapsibleSection from "./CollapsibleSection.jsx";
import { loadAdmissionsOverview } from "../lib/admissionsOverviewApi.js";
import "./AdmissionsOverview.css";

// Admissions & fees overview (2026-10-05): the numbers and lists the
// Registrar, Accounts and the Admissions Office look at - applicants by
// stage, who is waiting for the entrance test, who was admitted, who
// accepted, who has paid, and the total the university has generated from
// fees (confirmed payments only).

const STATUS = { offer_sent: "Offered", accepted: "Accepted", forwarded_to_hod: "With HOD", admitted: "Admitted", withdrawn: "Withdrawn" };
const LISTS = [
  { key: "awaitingTest", label: "Awaiting entrance test" },
  { key: "accepted", label: "Accepted admission" },
  { key: "feesPaid", label: "Paid fees" },
  { key: "admitted", label: "Admitted" },
];

function Money({ value, currency }) {
  const n = Number(value || 0);
  return <span className="ao-money">{currency === "NGN" || !currency ? "₦" : `${currency} `}{n.toLocaleString("en-NG", { maximumFractionDigits: 0 })}</span>;
}

function Stat({ label, value, hint }) {
  return (
    <div className="ao-stat">
      <div className="ao-stat-value">{value}</div>
      <div className="ao-stat-label">{label}</div>
      {hint && <div className="ao-stat-hint">{hint}</div>}
    </div>
  );
}

export default function AdmissionsOverview({ defaultOpen = false }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [tab, setTab] = useState("awaitingTest");

  useEffect(() => {
    let live = true;
    setError("");
    loadAdmissionsOverview(sessionId)
      .then((d) => { if (live) { setData(d); if (!sessionId && d.sessionId) setSessionId(d.sessionId); } })
      .catch((e) => live && setError(e.message));
    return () => { live = false; };
  }, [sessionId]);

  const cur = data?.currency;
  const rows = data?.lists?.[tab] || [];

  return (
    <CollapsibleSection
      title="Admissions & fees overview"
      subtitle="Applicants by stage, who has accepted, who has paid, and the total the university has generated from confirmed fees."
      defaultOpen={defaultOpen}
    >
      {error && <p className="error">{error}</p>}
      {!data && !error && <p className="dash-sub">Loading…</p>}
      {data && !data.sessionId && <p className="dash-sub">No academic session has been set up yet.</p>}
      {data && data.sessionId && (
        <div className="ao">
          <div className="ao-bar">
            <label className="dash-sub">Application session&nbsp;
              <select value={sessionId} onChange={(e) => setSessionId(e.target.value)}>
                {data.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}{s.isCurrent ? " (current)" : ""}</option>)}
              </select>
            </label>
          </div>

          <h4 className="ao-h">Money generated (confirmed payments, all sessions)</h4>
          <div className="ao-total"><span>Total from fees</span><Money value={data.money.total} currency={cur} /></div>
          <div className="ao-grid">
            <Stat label="Application fees" value={<Money value={data.money.application} currency={cur} />} />
            <Stat label="Acceptance fees" value={<Money value={data.money.acceptance} currency={cur} />} hint={`${data.candidates.acceptance_paid} paid x ${Number(data.acceptanceFee).toLocaleString()}`} />
            <Stat label="New-intake school fees" value={<Money value={data.money.newIntakeSchoolFees} currency={cur} />} />
            <Stat label="Returning students' school fees" value={<Money value={data.money.semesterSchoolFees} currency={cur} />} />
          </div>

          <h4 className="ao-h">Applications in this session</h4>
          <div className="ao-grid">
            <Stat label="Started (draft)" value={data.stages.draft} />
            <Stat label="Submitted" value={data.stages.submitted} />
            <Stat label="Application fee not yet confirmed" value={data.stages.fee_pending} />
            <Stat label="Awaiting entrance test" value={data.stages.awaiting_test} />
            <Stat label="Tested, awaiting Registrar" value={data.stages.awaiting_decision} />
            <Stat label="Offered" value={data.stages.offered} />
            <Stat label="Not offered" value={data.stages.not_offered} />
          </div>

          <h4 className="ao-h">Admission lists (all sessions)</h4>
          <div className="ao-grid">
            <Stat label="On an admission list" value={data.candidates.on_list} />
            <Stat label="Accepted admission" value={data.candidates.accepted} />
            <Stat label="Acceptance fee paid" value={data.candidates.acceptance_paid} />
            <Stat label="School fees paid" value={data.candidates.school_fees_paid} />
            <Stat label="With HOD for approval" value={data.candidates.with_hod} />
            <Stat label="Admitted" value={data.candidates.admitted} />
          </div>

          <h4 className="ao-h">Applications by programme</h4>
          <div className="ao-scroll">
            <table className="ao-table">
              <thead><tr><th>Programme</th><th>Applications</th><th>Awaiting test</th><th>Offered</th></tr></thead>
              <tbody>
                {data.byProgramme.map((p) => (
                  <tr key={p.dept + p.programme}><td>{p.programme} <span className="dash-sub">({p.dept})</span></td><td>{p.applications}</td><td>{p.awaiting_test}</td><td>{p.offered}</td></tr>
                ))}
              </tbody>
            </table>
          </div>

          <h4 className="ao-h">Lists</h4>
          <div className="ao-tabs">
            {LISTS.map((l) => (
              <button key={l.key} className={`btn tiny${tab === l.key ? " primary" : ""}`} onClick={() => setTab(l.key)}>
                {l.label} ({data.lists[l.key].length}{data.lists[l.key].length >= data.listLimit ? "+" : ""})
              </button>
            ))}
          </div>
          <div className="ao-scroll">
            {tab === "awaitingTest" ? (
              <table className="ao-table">
                <thead><tr><th>Applicant</th><th>Application no.</th><th>Programme</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => <tr key={i}><td>{r.name}</td><td>{r.number}</td><td>{r.programme}</td></tr>)}
                  {!rows.length && <tr><td colSpan={3} className="dash-sub">Nobody is waiting for the test.</td></tr>}
                </tbody>
              </table>
            ) : (
              <table className="ao-table">
                <thead><tr><th>Name</th><th>Programme</th><th>Session</th><th>Status</th><th>Matric no.</th><th>Acceptance fee</th><th>School fees</th></tr></thead>
                <tbody>
                  {rows.map((r, i) => (
                    <tr key={i}>
                      <td>{r.name}</td><td>{r.programme}</td><td>{r.session}</td><td>{STATUS[r.status] || r.status}</td><td>{r.matric || "—"}</td>
                      <td>{r.acceptance_paid ? "Paid" : "—"}</td><td>{r.school_fees_paid ? "Paid" : "—"}</td>
                    </tr>
                  ))}
                  {!rows.length && <tr><td colSpan={7} className="dash-sub">Nobody in this list yet.</td></tr>}
                </tbody>
              </table>
            )}
          </div>
          {rows.length >= data.listLimit && <p className="dash-sub">Showing the first {data.listLimit}.</p>}
        </div>
      )}
    </CollapsibleSection>
  );
}
