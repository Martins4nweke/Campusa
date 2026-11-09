import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, getToken } from "../lib/staffApi.js";
import { getStoredStudent, getStudentToken, clearStudentSession } from "../lib/studentApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { getStudyUser, getStudyToken, clearStudySession } from "../lib/studyApi.js";
import "./StaffDashboard.css";
import "./Subscription.css";

// "My subscription" (stage 2, 2026-11-01): what you have, how you are covered, and a card payment.
// mode = "staff" | "student" | "auto" (the page the card company sends you back to; remembers which).
const FEATURE_LABEL = { medvr: "Ossevia 3D lab and Study", meetings: "Staff meetings", pdf: "PDF editor" };
const VIA = { institution: "your institution", department: "your department", personal: "your own plan" };
const money = (n) => `$${Number(n).toLocaleString()}`;

export default function Subscription({ mode: modeProp = "auto" }) {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  let mode = modeProp;
  if (mode === "auto") {
    let saved = null;
    try { saved = sessionStorage.getItem("varsitor_sub_mode"); } catch { /* ignore */ }
    mode = saved === "student" || (!getToken() && getStudentToken()) ? "student" : "staff";
  }
  const staff = mode === "staff" ? getStoredStaff() : null;
  const student = mode === "student" ? getStoredStudent() : null;
  const studyUser = mode === "study" ? getStudyUser() : null; // Ossevia Study account (no institution)
  const [data, setData] = useState(null);
  const [billing, setBilling] = useState("monthly");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [pendingRef, setPendingRef] = useState(null);
  const [ai, setAi] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await subscriptionApi.me(mode));
      if (mode === "staff") setAi(await subscriptionApi.ai(mode).catch(() => null));
    } catch (e) {
      setError(e.message);
    }
  }, [mode]);

  useEffect(() => {
    if (mode === "staff" && (!staff || !getToken())) navigate("/staff/login");
    else if (mode === "student" && (!student || !getStudentToken())) navigate("/student/login");
    else if (mode === "study" && (!studyUser || !getStudyToken())) navigate("/");
  }, [mode, staff, student, studyUser, navigate]);

  useEffect(() => {
    load();
  }, [load]);

  // Coming back from the card page: confirm the payment, then show the result.
  useEffect(() => {
    const ref = params.get("reference");
    if (!ref) return;
    let tries = 0;
    const tick = async () => {
      tries += 1;
      try {
        const { status } = await subscriptionApi.verify(mode, ref);
        if (status === "paid") {
          setNotice("Payment received. Your subscription is active.");
          load();
          return;
        }
      } catch (e) {
        setError(e.message);
        return;
      }
      if (tries < 6) setTimeout(tick, 2500);
      else setNotice("We have not heard back from the card company yet. If you were charged, your plan will appear here shortly. Please check again in a few minutes.");
    };
    tick();
  }, [params, mode, load]);

  async function pay() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      try { sessionStorage.setItem("varsitor_sub_mode", mode); } catch { /* ignore */ }
      const r = await subscriptionApi.checkout(mode, billing);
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

  async function buyTopUp() {
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      try { sessionStorage.setItem("varsitor_sub_mode", mode); } catch { /* ignore */ }
      const r = await subscriptionApi.aiTopUp(mode);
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
      await subscriptionApi.testPay(mode, pendingRef);
      setPendingRef(null);
      setNotice("Test payment recorded. No money moved.");
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    if (mode === "study") {
      clearStudySession();
      navigate("/");
    } else if (mode === "student") {
      clearStudentSession();
      navigate("/student/login");
    } else {
      clearSession();
      navigate("/staff/login");
    }
  }

  const who = staff || student || studyUser;
  if (!who) return null;
  const plan = data?.plan;
  const g = data?.gateway;
  const canPay = g && (g.configured || g.testMode);

  return (
    <div className="dash-shell">
      <header className="dash-header">
        {mode === "study" ? <strong style={{ fontFamily: "var(--serif)", fontSize: 18 }}>Ossevia Study</strong> : <Brand size={20} />}
        <div className="dash-header-mid">
          <span className="dash-institution">{mode === "study" ? "" : who.institutionName}</span>
          <span className="dash-exam-name mono">{who.fullName}</span>
        </div>
        {mode === "staff" ? <StaffNav /> : null}
        <div className="dash-header-right">
          {mode === "study" && <Link className="btn" to="/study" style={{ marginRight: 8, textDecoration: "none" }}>Back to Study</Link>}
          {mode === "student" && <Link className="btn" to="/student" style={{ marginRight: 8, textDecoration: "none" }}>Back</Link>}
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      <div className="subx">
        <span className="subx-kicker">My subscription</span>
        {error && <div className="error-box">{error}</div>}
        {notice && <p className="dash-notice">{notice}</p>}
        {!data && !error && <p className="dash-sub">Loading...</p>}

        {data && (
          <>
            <section className="subx-hero">
              <div>
                <span className="subx-eyebrow">Your access</span>
                <h1>{data.summary || "Your plan"}</h1>
                {data.entitlements.map((e, i) => (
                  <p key={i} className="subx-sub">
                    {e.source === "trial" ? "Free trial" : "Your own plan"}: {e.daysLeft} day{e.daysLeft === 1 ? "" : "s"} {e.running ? "left" : "saved (they start after your free trial, or when other cover ends)"}.
                  </p>
                ))}
              </div>
              <div className="subx-tiles">
                {Object.entries(data.features)
                  .filter(([f]) => (mode === "study" ? f === "medvr" : mode === "staff" || f === "medvr" || data.features[f].allowed)) // meetings never come for students (server)
                  .map(([f, v]) => (
                    <div key={f} className={"subx-tile" + (v.allowed ? " on" : "")}>
                      <span className="subx-badge" aria-hidden="true">{v.allowed ? "\u2713" : "\u2013"}</span>
                      <div>
                        <strong>{FEATURE_LABEL[f] || f}</strong>
                        <span>{v.allowed
                          ? (v.via === "pilot" ? "On, pilot" : `On, through ${VIA[v.via] || "your plan"}`)
                          : v.closed ? `Not open to ${mode === "student" ? "students" : "staff"} yet` : "Not on"}</span>
                      </div>
                    </div>
                  ))}
              </div>
            </section>

            <section className="subx-card">
              <div className="subx-head">
                <div>
                  <span className="subx-eyebrow">{plan.label} plan</span>
                  <h2>{mode === "study" ? "Your own plan" : "Your own plan, if you need one"}</h2>
                </div>
                <div className="subx-toggle" role="tablist" aria-label="Billing period">
                  <button type="button" className={billing === "monthly" ? "on" : ""} onClick={() => setBilling("monthly")}>Monthly</button>
                  <button type="button" className={billing === "annual" ? "on" : ""} onClick={() => setBilling("annual")}>Yearly</button>
                </div>
              </div>
              <p className="subx-sub">
                {mode === "study"
                  ? "Your own Ossevia Study plan. Your notes stay on this device; only your account and plan are kept on the server."
                  : mode === "staff"
                  ? "For when your institution or department has not subscribed yet. If they subscribe later, your paid days are saved and used if their cover ever ends."
                  : "For when your institution's plan does not cover you. If it covers you later, your paid days are saved."}
              </p>
              <div className="subx-price">
                <span className="subx-amount">{money(billing === "annual" ? plan.annualUsd : plan.monthlyUsd)}</span>
                <span className="subx-per">/ {billing === "annual" ? "year" : "month"}</span>
                {billing === "annual" && plan.monthlyUsd * 12 > plan.annualUsd && <span className="subx-save">Save {money(plan.monthlyUsd * 12 - plan.annualUsd)} a year</span>}
              </div>
              <ul className="subx-perks">
                {plan.aiPerMonth > 0 && <li>{plan.aiPerMonth} AI note conversions each month</li>}
                <li>The first {data.trialDays} days are free to try</li>
                <li>Paid days are saved if your institution covers you later</li>
              </ul>
              {pendingRef ? (
                <div className="subx-test">
                  <p>Test mode: the card company is not connected yet, so no money will be taken.</p>
                  <button className="btn primary" onClick={testPay} disabled={busy}>{busy ? "Working..." : "Record a test payment"}</button>
                </div>
              ) : (
                <button className="btn primary subx-cta" onClick={pay} disabled={busy || !canPay}>
                  {busy ? "Working..." : g.configured ? "Pay by card" : g.testMode ? "Start test payment" : "Card payment coming soon"}
                </button>
              )}
              {!canPay && <p className="subx-fine">Card payment is not switched on yet.</p>}
            </section>

            {ai && (
              <section className="subx-card subx-row">
                <div>
                  <h3>AI note conversions</h3>
                  <p className="subx-sub">
                    {ai.source
                      ? ai.source === "institution"
                        ? `From your institution's shared pool: you can take up to ${ai.lecturerCap} a month, and you have used ${ai.lecturerUsed}.`
                        : ai.source === "department"
                          ? `From your department's shared pool: ${ai.used} of ${ai.limit} used this month.`
                          : `From your own plan: ${ai.used} of ${ai.limit} used this month.`
                      : "Your plan does not include monthly AI conversions."}
                    {ai.topupLeft > 0 ? ` You also have ${ai.topupLeft} bought conversions saved.` : ""}
                  </p>
                </div>
                <button className="btn" onClick={buyTopUp} disabled={busy || !canPay}>
                  Buy {ai.topup.conversions} more for {money(ai.topup.usd)}
                </button>
              </section>
            )}

            {data.payments.length > 0 && (
              <section className="subx-card">
                <h3>Payment history</h3>
                <table className="subx-table">
                  <thead><tr><th>Date</th><th>Billing</th><th>Amount</th><th>Status</th></tr></thead>
                  <tbody>
                    {data.payments.map((p, i) => (
                      <tr key={i}>
                        <td>{new Date(p.created_at).toLocaleDateString()}</td>
                        <td>{p.billing}</td>
                        <td>{money(p.usd_amount)}</td>
                        <td>{p.status}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </section>
            )}
          </>
        )}
      </div>
    </div>
  );
}