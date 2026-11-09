import { useCallback, useEffect, useState } from "react";
import { call } from "../lib/planApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";

// The HOD's "Department plan" card (stage 4, 2026-11-01): one plan covers every lecturer in the department
// (Ossevia, staff meetings, PDF editor). Students are not covered by it. Pays by card (test mode until Paystack is connected).
const money = (n) => `$${Number(n).toLocaleString()}`;

export default function DepartmentPlanCard({ departmentId }) {
  const [info, setInfo] = useState(null);
  const [billing, setBilling] = useState("monthly");
  const [size, setSize] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [pendingRef, setPendingRef] = useState(null);

  const load = useCallback(async () => {
    try {
      const d = await call(`/staff/hod/departments/${departmentId}/plan`);
      setInfo(d);
      setSize((cur) => cur || (d.sizes.find((s) => s.fits) || d.sizes[d.sizes.length - 1]).key);
    } catch (e) {
      setError(e.message);
    }
  }, [departmentId]);

  useEffect(() => {
    load();
  }, [load]);

  async function pay() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      try { sessionStorage.setItem("varsitor_sub_mode", "staff"); } catch { /* ignore */ }
      const r = await call(`/staff/hod/departments/${departmentId}/plan/checkout`, "POST", { planKey: size, billing });
      if (r.url) {
        window.location.href = r.url;
        return;
      }
      if (r.testMode) setPendingRef(r.reference);
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  async function testPay() {
    setBusy(true);
    setError(null);
    try {
      await subscriptionApi.testPay("staff", pendingRef);
      setPendingRef(null);
      setNotice("Test payment recorded. No money moved.");
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  if (!info && !error) return null;
  if (!info) return <p className="dash-sub">{error}</p>;
  const g = info.gateway;
  const canPay = g.configured || g.testMode;
  const chosen = info.sizes.find((s) => s.key === size);

  return (
    <div className="card builder-card" style={{ marginTop: 12 }}>
      <h2 style={{ fontSize: 18 }}>Department plan</h2>
      <p className="dash-sub">
        One plan gives every lecturer in {info.department.name} Ossevia, staff meetings and the PDF editor, without each paying separately.
        Students are not covered by it. Your department has {info.staffCount} staff.
      </p>
      {info.institutionCovers && (
        <p className="dash-notice">Your institution's plan already includes these for all its staff, so you do not need a department plan.</p>
      )}
      {info.current.map((c, i) => (
        <p key={i} className="dash-sub">
          Active: {c.label} Â· {c.daysLeft} day{c.daysLeft === 1 ? "" : "s"} {c.running ? "left" : "saved (paused while your institution covers the department)"}.
        </p>
      ))}
      {error && <div className="error-box">{error}</div>}
      {notice && <p className="dash-notice">{notice}</p>}
      {!info.institutionCovers && (
        <>
          <div style={{ display: "flex", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
            {info.sizes.map((s) => (
              <button key={s.key} className={"btn" + (size === s.key ? " primary" : "")} disabled={!s.fits} title={s.fits ? "" : "Too small for your staff"} onClick={() => setSize(s.key)}>
                Up to {s.staff} staff
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, margin: "6px 0", flexWrap: "wrap" }}>
            <button className={"btn" + (billing === "monthly" ? " primary" : "")} onClick={() => setBilling("monthly")}>Monthly {chosen && money(chosen.monthlyUsd)}</button>
            <button className={"btn" + (billing === "annual" ? " primary" : "")} onClick={() => setBilling("annual")}>Yearly {chosen && money(chosen.annualUsd)}</button>
          </div>
          {chosen && <p className="dash-sub">Includes {chosen.aiPool} AI note conversions each month for the department.</p>}
          {pendingRef ? (
            <div>
              <p className="dash-notice">Test mode: the card company is not connected yet, so no money will be taken.</p>
              <button className="btn primary" onClick={testPay} disabled={busy}>{busy ? "Workingâ€¦" : "Record a test payment"}</button>
            </div>
          ) : (
            <button className="btn primary" onClick={pay} disabled={busy || !canPay || !chosen?.fits}>
              {busy ? "Workingâ€¦" : g.configured ? "Pay by card" : g.testMode ? "Start test payment" : "Card payment coming soon"}
            </button>
          )}
          {!canPay && <p className="dash-sub" style={{ marginTop: 6 }}>Card payment is not switched on yet.</p>}
        </>
      )}
    </div>
  );
}