import { useCallback, useEffect, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { getStoredStaff, clearSession, getToken } from "../lib/staffApi.js";
import { getStoredStudent, getStudentToken, clearStudentSession } from "../lib/studentApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import { getStudyUser, getStudyToken, clearStudySession } from "../lib/studyApi.js";
import "./StaffDashboard.css";

// "My subscription" (stage 2, 2026-11-01): what you have, how you are covered, and a card payment.
// mode = "staff" | "student" | "auto" (the page the card company sends you back to; remembers which).
const FEATURE_LABEL = { medvr: "MedVR 3D lab and Study", meetings: "Staff meetings", pdf: "PDF editor" };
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
  const studyUser = mode === "study" ? getStudyUser() : null; // MedVR Study account (no institution)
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
        {mode === "study" ? <strong style={{ fontFamily: "var(--serif)", fontSize: 18 }}>MedVR Study</strong> : <Brand size={20} />}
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

      <div style={{ maxWidth: 720, margin: "0 auto", padding: "20px 16px 60px", display: "flex", flexDirection: "column", gap: 14 }}>
        <span className="eyebrow">My subscription</span>
        {error && <div className="error-box">{error}</div>}
        {notice && <p className="dash-notice">{notice}</p>}
        {!data && !error && <p className="dash-sub">Loadingâ€¦</p>}

        {data && (
          <>
            <div className="card builder-card">
              <h2 style={{ fontSize: 18 }}>Your access</h2>
              {data.summary && <p className="dash-sub">{data.summary}</p>}
              <ul style={{ margin: "8px 0 0", paddingLeft: 18 }}>
                {Object.entries(data.features)
                  .filter(([f]) => (mode === "study" ? f === "medvr" : mode === "staff" || f === "medvr" || data.features[f].allowed))
                  .map(([f, v]) => (
                    <li key={f}>
                      {FEATURE_LABEL[f] || f}: {v.allowed ? `on, through ${VIA[v.via] || "your plan"}` : "not on"}
                    </li>
                  ))}
              </ul>
              {data.entitlements.map((e, i) => (
                <p key={i} className="dash-sub" style={{ marginTop: 8 }}>
                  {e.source === "trial" ? "Free trial" : "Your own plan"}: {e.daysLeft} day{e.daysLeft === 1 ? "" : "s"} {e.running ? "left" : "saved (starts after your free trial, or when other cover ends)"}.
                </p>
              ))}
            </div>

            <div className="card builder-card">
              <h2 style={{ fontSize: 18 }}>{plan.label} plan</h2>
              <p className="dash-sub">
                {mode === "study"
                  ? "Your own MedVR Study plan. Your notes stay on this device; only your account and plan are kept on the server."
                  : mode === "staff"
                  ? "For when your institution or department has not subscribed yet. If they subscribe later, your paid days are saved and used if their cover ever ends."
                  : "For when your institution's plan does not cover you. If it covers you later, your paid days are saved."}
              </p>
              <div style={{ display: "flex", gap: 8, margin: "10px 0", flexWrap: "wrap" }}>
                <button className={"btn" + (billing === "monthly" ? " primary" : "")} onClick={() => setBilling("monthly")}>Monthly {money(plan.monthlyUsd)}</button>
                <button className={"btn" + (billing === "annual" ? " primary" : "")} onClick={() => setBilling("annual")}>Yearly {money(plan.annualUsd)}</button>
              </div>
              {plan.aiPerMonth > 0 && <p className="dash-sub">Includes {plan.aiPerMonth} AI note conversions each month.</p>}
              <p className="dash-sub">The first {data.trialDays} days are free to try.</p>
              {pendingRef ? (
                <div>
                  <p className="dash-notice">Test mode: the card company is not connected yet, so no money will be taken.</p>
                  <button className="btn primary" onClick={testPay} disabled={busy}>{busy ? "Workingâ€¦" : "Record a test payment"}</button>
                </div>
              ) : (
                <button className="btn primary" onClick={pay} disabled={busy || !canPay}>
                  {busy ? "Workingâ€¦" : g.configured ? "Pay by card" : g.testMode ? "Start test payment" : "Card payment coming soon"}
                </button>
              )}
              {!canPay && <p className="dash-sub" style={{ marginTop: 6 }}>Card payment is not switched on yet.</p>}
            </div>

            {ai && (
              <div className="card builder-card">
                <h2 style={{ fontSize: 18 }}>AI note conversions</h2>
                <p className="dash-sub">
                  {ai.source
                    ? ai.source === "institution"
                      ? `From your institution's shared pool: you can take up to ${ai.lecturerCap} a month, and you have used ${ai.lecturerUsed}.`
                      : ai.source === "department"
                        ? `From your department's shared pool: ${ai.used} of ${ai.limit} used this month.`
                        : `From your own plan: ${ai.used} of ${ai.limit} used this month.`
                    : "Your plan does not include monthly AI conversions."}
                  {ai.topupLeft > 0 ? ` You also have ${ai.topupLeft} bought conversions saved.` : ""}
                </p>
                <button className="btn" onClick={buyTopUp} disabled={busy || !canPay}>
                  Buy {ai.topup.conversions} more for {money(ai.topup.usd)}
                </button>
              </div>
            )}

            {data.payments.length > 0 && (
              <div className="card builder-card">
                <h2 style={{ fontSize: 18 }}>Payments</h2>
                {data.payments.map((p, i) => (
                  <p key={i} className="dash-sub" style={{ margin: "4px 0" }}>
                    {new Date(p.created_at).toLocaleDateString()} Â· {p.billing} Â· {money(p.usd_amount)} Â· {p.status}
                  </p>
                ))}
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}