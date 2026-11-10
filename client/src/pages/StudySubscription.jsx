import { MAKE_3D_READY } from "../lib/prepareMode.js";
import { useCallback, useEffect, useState } from "react";
import { Link, Navigate, useNavigate, useSearchParams } from "react-router-dom";
import "./Home.css";
import "./StudyLanding.css";
import "./StudySubscription.css";
import StudyMenu from "../components/StudyMenu.jsx";
import { getStudyToken, getStudyUser, clearStudySession } from "../lib/studyApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";

// Ossevia Study "Plan and billing" page (2026-11-01): same look as the Study home page and dashboard.
const MODE = "study";
const money = (n) => `$${Number(n).toLocaleString()}`;

export default function StudySubscription() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const user = getStudyUser();
  const signedIn = !!getStudyToken();
  const [data, setData] = useState(null);
  const [ai, setAi] = useState(null);
  const [billing, setBilling] = useState("annual");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [pendingRef, setPendingRef] = useState(null);
  const [pick, setPick] = useState("lecturer_live30"); // stage 88: the lecturer plan chosen on this page

  const load = useCallback(async () => {
    try {
      setData(await subscriptionApi.me(MODE));
      if (user?.role === "lecturer") setAi(await subscriptionApi.ai(MODE).catch(() => null));
    } catch (e) {
      if (/sign in/i.test(e.message)) {
        clearStudySession();
        navigate("/");
      } else setError(e.message);
    }
  }, [user?.role, navigate]);

  useEffect(() => {
    if (signedIn) load();
  }, [signedIn, load]);

  // Coming back from the card page: confirm the payment, then show the result.
  useEffect(() => {
    const ref = params.get("reference");
    if (!ref || !signedIn) return undefined;
    let tries = 0;
    let dead = false;
    const tick = async () => {
      if (dead) return;
      tries += 1;
      try {
        const { status } = await subscriptionApi.verify(MODE, ref);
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
    return () => {
      dead = true;
    };
  }, [params, signedIn, load]);

  if (!signedIn) return <Navigate to="/" replace />;

  async function start(kind) {
    setBusy(true);
    setError("");
    setNotice("");
    try {
      const r = kind === "topup" ? await subscriptionApi.aiTopUp(MODE) : await subscriptionApi.checkout(MODE, billing, lecturer ? pick : undefined);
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
    setError("");
    try {
      await subscriptionApi.testPay(MODE, pendingRef);
      setPendingRef(null);
      setNotice("Test payment recorded. No money moved.");
      await load();
    } catch (e) {
      setError(e.message);
    } finally {
      setBusy(false);
    }
  }

  const lecturerPlans = data?.lecturerPlans || [];
  const plan = (user?.role === "lecturer" && lecturerPlans.find((x) => x.key === pick)) || data?.plan;
  const g = data?.gateway;
  const canPay = !!g && (g.configured || g.testMode);
  const running = (data?.entitlements || []).find((e) => e.running && e.daysLeft > 0);
  const saved = (data?.entitlements || []).filter((e) => !e.running && e.daysLeft > 0);
  const lecturer = user?.role === "lecturer";
  const monthly = plan ? plan.monthlyUsd : 0;
  const annual = plan ? plan.annualUsd : 0;
  const saving = Math.max(0, monthly * 12 - annual);
  const shown = billing === "annual" ? annual : monthly;
  const perks = [
    "The 3D lab with your own notes beside it",
    "Anatomy, Biomechanics, Kinesiology, Neurology, Cardiorespiratory, Electrophysical agents and Clinical rehabilitation (Physiology and Dissection coming next)",
    "Lesson files you can save and open on any device",
    ...(plan && plan.live && plan.live.students > 0
      ? [`Live lectures with up to ${plan.live.students} students, ${plan.live.hoursPerMonth} live hours a month`, "Students join free with a link"]
      : plan && plan.live ? ["No live lectures on this plan. Choose a Live plan to teach live."] : []),
  ];

  return (
    <div className="home-shell study-landing sub-page">
      <header className="home-top">
        <div className="home-top-inner">
          <Link className="sl-brand" to="/study" aria-label="Ossevia dashboard">
            <img src="/medvr-mark.svg" alt="" width="30" height="30" />
            <span>Ossevia</span>
          </Link>
          <StudyMenu onSignOut={() => { clearStudySession(); navigate("/"); }} down />
        </div>
      </header>

      <section className="sub-hero">
        <div className="sub-wrap">
          <Link className="sub-back" to="/study">&larr; Back to dashboard</Link>
          <span className="sub-kicker">Plan and billing</span>
          <h1>{running ? (running.source === "trial" ? "You are on your free trial" : "Your plan is active") : "Choose your plan"}</h1>
          {running ? (
            <div className="sub-status">
              <strong>{running.daysLeft}</strong>
              <span>day{running.daysLeft === 1 ? "" : "s"} left{running.source === "trial" ? " of your free trial" : ""}</span>
            </div>
          ) : (
            <p className="sub-lede">{data ? `Your first ${data.trialDays} days are free. Start whenever you open the 3D lab.` : "Loading your plan..."}</p>
          )}
          {saved.map((e, i) => (
            <p key={i} className="sub-lede">{e.daysLeft} paid day{e.daysLeft === 1 ? "" : "s"} saved. They start when your free trial ends.</p>
          ))}
        </div>
      </section>

      <main className="sub-wrap sub-main">
        {error && <div className="sub-alert err">{error}</div>}
        {notice && <div className="sub-alert ok">{notice}</div>}
        {!data && !error && <p className="sub-muted">Loading...</p>}

        {data && plan && (
          <>
            {lecturer && lecturerPlans.length > 0 && (
              <div className="sub-card" style={{ display: "grid", gap: 10 }}>
                <span className="sub-tag">Choose a lecturer plan</span>
                {lecturerPlans.map((x) => (
                  <label key={x.key} style={{ display: "flex", gap: 10, alignItems: "baseline", cursor: "pointer" }}>
                    <input type="radio" name="lecturer-plan" checked={pick === x.key} onChange={() => setPick(x.key)} />
                    <span>
                      <strong>{x.label}</strong> {money(billing === "annual" ? x.annualUsd : x.monthlyUsd)} / {billing === "annual" ? "year" : "month"}
                      <span className="sub-muted" style={{ display: "block", fontSize: 14 }}>
                        {x.live.students > 0 ? `Live lectures: up to ${x.live.students} students, ${x.live.hoursPerMonth} live hours a month` : "No live lectures"}
                      </span>
                    </span>
                  </label>
                ))}
              </div>
            )}
            <div className="sub-card">
              <div className="sub-card-head">
                <div>
                  <span className="sub-tag">{plan.label} plan</span>
                  <h2>{lecturer ? "For lecturers" : "For students"}</h2>
                </div>
                <div className="bill-toggle sub-toggle" role="tablist" aria-label="Billing period">
                  <button type="button" className={billing === "monthly" ? "on" : ""} onClick={() => setBilling("monthly")}>Monthly</button>
                  <button type="button" className={billing === "annual" ? "on" : ""} onClick={() => setBilling("annual")}>Yearly</button>
                </div>
              </div>
              <div className="sub-price">
                <span className="sub-amount">{money(shown)}</span>
                <span className="sub-per">/ {billing === "annual" ? "year" : "month"}</span>
              </div>
              {billing === "annual" && saving > 0 && <p className="sub-save">Save {money(saving)} a year compared with monthly.</p>}
              <ul className="sub-perks">
                {perks.map((p) => <li key={p}>{p}</li>)}
              </ul>
              {pendingRef ? (
                <div className="sub-test">
                  <p>Test mode: the card company is not connected yet, so no money will be taken.</p>
                  <button type="button" className="btn-solid" onClick={testPay} disabled={busy}>{busy ? "Working..." : "Record a test payment"}</button>
                </div>
              ) : (
                <button type="button" className="btn-solid sub-cta" onClick={() => start("plan")} disabled={busy || !canPay}>
                  {busy ? "Working..." : g.configured ? `Pay ${money(shown)} by card` : g.testMode ? "Start test payment" : "Card payment coming soon"}
                </button>
              )}
              <p className="sub-fine">
                {canPay ? "Secure card payment. Cancel any time." : "Card payment is not switched on yet."} Your notes stay on this device; only your account and plan are kept on our server.
              </p>
            </div>

            {MAKE_3D_READY && ai && ai.topup && (
              <div className="sub-card slim">
                <div>
                  <h3>AI note conversions</h3>
                  <p className="sub-muted">
                    {ai.source ? `${ai.used} of ${ai.limit} used this month.` : "Your plan does not include monthly AI conversions."}
                    {ai.topupLeft > 0 ? ` You also have ${ai.topupLeft} bought conversions saved.` : ""}
                  </p>
                </div>
                <button type="button" className="btn-ghost" onClick={() => start("topup")} disabled={busy || !canPay}>
                  Buy {ai.topup.conversions} more for {money(ai.topup.usd)}
                </button>
              </div>
            )}

            {data.payments && data.payments.length > 0 && (
              <div className="sub-card slim col">
                <h3>Payment history</h3>
                <table className="sub-table">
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
              </div>
            )}
            <p className="sub-muted center">Questions about billing? Write to info@divinetech.Africa</p>
          </>
        )}
      </main>
    </div>
  );
}
