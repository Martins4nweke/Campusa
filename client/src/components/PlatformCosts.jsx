import { useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const usd = (n) => `$${Number(n || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const num = (n) => Number(n || 0).toLocaleString();

const RATE_LABEL = {
  livekitPerMin: "LiveKit, per participant-minute",
  livekitBaseUsd: "LiveKit plan, per month",
  livekitIncludedMin: "LiveKit minutes included",
  geminiInPerM: "Gemini, per 1M input tokens",
  geminiOutPerM: "Gemini, per 1M output tokens",
  claudeInPerM: "Claude (Make 3D-ready), per 1M input tokens",
  claudeOutPerM: "Claude (Make 3D-ready), per 1M output tokens",
  speechPerMin: "Speech-to-text, per minute",
  speechSessionMin: "Minutes in an average Voice session",
  intentInPerM: "Voice interpreter, per 1M input tokens",
  intentOutPerM: "Voice interpreter, per 1M output tokens",
  storagePerGbMonth: "Storage, per GB per month",
};

// Cost tracing (2026-11-01): what each institution costs this month, against what it pays. Estimates from Varsitor's own
// records and the rates below; the providers' own dashboards remain the source for the actual invoice.
export default function PlatformCosts() {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  const [showRates, setShowRates] = useState(false);

  useEffect(() => {
    let dead = false;
    fetch(`${BASE}/platform-admin/costs`, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
        if (!dead) setD(j);
      })
      .catch((e) => !dead && setError(e.message));
    return () => {
      dead = true;
    };
  }, []);

  if (error) return <p className="error-box">{error}</p>;
  if (!d) return <p className="dash-sub">Loading...</p>;

  const rows = [...d.rows].sort((a, b) => b.cost - a.cost);
  const tot = rows.reduce((t, r) => ({ cost: t.cost + r.cost, income: t.income + r.planMonthlyUsd + r.cardPaidUsd }), { cost: 0, income: 0 });
  const allCost = tot.cost + d.study.cost;
  const allIncome = tot.income + d.study.cardPaidUsd;
  const lk = d.livekit;
  const th = { textAlign: "left", padding: "6px 8px", borderBottom: "1px solid #d9ddd9", fontSize: 12, whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", borderBottom: "1px solid #eceeec", fontSize: 13 };
  const right = { textAlign: "right" };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div className="card builder-card">
        <h2 style={{ fontSize: 18 }}>Costs this month so far ({new Date(d.monthStart).toLocaleDateString(undefined, { month: "long", year: "numeric" })})</h2>
        <p className="dash-sub">
          Estimated from Varsitor's own records and the rates below. Your provider dashboards are the source for the real invoice. Income is each institution's plan price for the month (annual plans divided by 12) plus card payments.
        </p>
        <div style={{ display: "flex", gap: 24, flexWrap: "wrap", marginTop: 8 }}>
          <div><div className="dash-sub">Estimated cost</div><strong style={{ fontSize: 22 }}>{usd(allCost)}</strong></div>
          <div><div className="dash-sub">Income</div><strong style={{ fontSize: 22 }}>{usd(allIncome)}</strong></div>
          <div><div className="dash-sub">Margin</div><strong style={{ fontSize: 22, color: allIncome - allCost < 0 ? "var(--flag, #c0392b)" : "inherit" }}>{usd(allIncome - allCost)}</strong></div>
        </div>
        <p className="dash-sub" style={{ marginTop: 10 }}>
          LiveKit: {num(lk.participantMinutes)} of {num(lk.included)} included participant-minutes used ({Math.min(100, Math.round((lk.participantMinutes / Math.max(1, lk.included)) * 1000) / 10)}%)
          {lk.overageMinutes > 0 ? `; ${num(lk.overageMinutes)} over` : ""}. Estimated LiveKit bill: {usd(lk.estimatedBillUsd)} for the month, including the plan fee.
        </p>
        <p className="dash-sub" style={{ marginTop: 6 }}>
          How to read the costs: the Cost columns price every LiveKit minute at the per-minute rate, so they show what each institution <em>uses</em>, in fair proportion. Your real LiveKit bill is the plan fee until the included minutes run out,
          so the rows add up to less (or, in a busy month, more) than the bill above. An exempt institution has no income, so its margin is simply minus its cost.
        </p>
      </div>

      <div className="card builder-card" style={{ overflowX: "auto" }}>
        <h2 style={{ fontSize: 18 }}>Institutions</h2>
        <table style={{ width: "100%", borderCollapse: "collapse", marginTop: 6 }}>
          <thead>
            <tr>
              <th style={th}>Institution</th>
              <th style={th}>Plan</th>
              <th style={{ ...th, ...right }}>Lecture min.</th>
              <th style={{ ...th, ...right }}>Meeting min.</th>
              <th style={{ ...th, ...right }}>Live</th>
              <th style={{ ...th, ...right }}>Meetings</th>
              <th style={{ ...th, ...right }}>AI</th>
              <th style={{ ...th, ...right }}>Voice</th>
              <th style={{ ...th, ...right }}>Storage</th>
              <th style={{ ...th, ...right }}>Cost</th>
              <th style={{ ...th, ...right }}>Income</th>
              <th style={{ ...th, ...right }}>Margin</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <td style={td}>{r.shortName || r.name}</td>
                <td style={td}>{r.exempt ? "Exempt" : r.plan || "No plan"}</td>
                <td style={{ ...td, ...right }}>{num(r.lectureMinutes)}</td>
                <td style={{ ...td, ...right }}>{num(r.meetingMinutes)}</td>
                <td style={{ ...td, ...right }}>{usd(r.costLive)}</td>
                <td style={{ ...td, ...right }}>{usd(r.costMeetings)}</td>
                <td style={{ ...td, ...right }}>{usd(r.costAi)}</td>
                <td style={{ ...td, ...right }}>{usd(r.costVoice)}</td>
                <td style={{ ...td, ...right }}>{usd(r.costStorage)}</td>
                <td style={{ ...td, ...right }}><strong>{usd(r.cost)}</strong></td>
                <td style={{ ...td, ...right }}>{usd(r.planMonthlyUsd + r.cardPaidUsd)}</td>
                <td style={{ ...td, ...right, color: r.margin < 0 ? "var(--flag, #c0392b)" : "inherit" }}>{usd(r.margin)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="dash-sub" style={{ marginTop: 8 }}>
          Meeting minutes are participant-minutes counted once a minute, so they start from the first meeting after this update. Lecture minutes are attendance plus the lecturer's time.
        </p>
      </div>

      <div className="card builder-card">
        <h2 style={{ fontSize: 18 }}>Ossevia Study (people with no institution)</h2>
        <p className="dash-sub">
          {d.study.liveLectures} live lecture{d.study.liveLectures === 1 ? "" : "s"}, {num(d.study.liveMinutes)} participant-minutes. Cost {usd(d.study.cost)}
          {" "}(live {usd(d.study.costLive)}, AI {usd(d.study.costAi)}, voice {usd(d.study.costVoice)}). Card payments {usd(d.study.cardPaidUsd)}. Margin {usd(d.study.margin)}.
        </p>
        {d.study.lecturers && d.study.lecturers.length > 0 && (
          <>
            <p className="dash-sub" style={{ marginBottom: 4 }}>
              Lecturers with the most live time this month (live cost at the rate below; a Lecturer plan brings in $12 a month, or about $9.58 on the yearly plan).
            </p>
            <div style={{ overflowX: "auto" }}>
              <table style={{ borderCollapse: "collapse", fontSize: 14, minWidth: 460 }}>
                <thead>
                  <tr style={{ textAlign: "left" }}>
                    <th style={{ padding: "4px 10px 4px 0" }}>Lecturer</th>
                    <th style={{ padding: "4px 10px" }}>Lectures</th>
                    <th style={{ padding: "4px 10px" }}>Hours</th>
                    <th style={{ padding: "4px 10px" }}>Participant-min</th>
                    <th style={{ padding: "4px 0 4px 10px" }}>Live cost</th>
                  </tr>
                </thead>
                <tbody>
                  {d.study.lecturers.map((x, i) => (
                    <tr key={i} style={{ borderTop: "1px solid var(--border)", color: x.costLive > 8 ? "var(--flag)" : undefined }}>
                      <td style={{ padding: "4px 10px 4px 0" }}>{x.name || x.email || "Lecturer"}</td>
                      <td style={{ padding: "4px 10px" }}>{x.lectures}</td>
                      <td style={{ padding: "4px 10px" }}>{x.hours}</td>
                      <td style={{ padding: "4px 10px" }}>{num(x.participantMinutes)}</td>
                      <td style={{ padding: "4px 0 4px 10px" }}>{usd(x.costLive)}{x.costLive > 8 ? " (high)" : ""}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </div>

      <div className="card builder-card">
        <h2 style={{ fontSize: 18 }}>Rates used</h2>
        <p className="dash-sub">
          These are estimates. To set the real ones from your invoices, add COST_RATES on the Render service, for example{" "}
          <code>{'{"livekitPerMin":0.0004,"claudeInPerM":1,"claudeOutPerM":5}'}</code>.
        </p>
        <button className="btn" onClick={() => setShowRates((v) => !v)}>{showRates ? "Hide rates" : "Show rates"}</button>
        {showRates && (
          <table style={{ marginTop: 8, borderCollapse: "collapse" }}>
            <tbody>
              {Object.entries(d.rates).map(([k, v]) => (
                <tr key={k}>
                  <td style={td}>{RATE_LABEL[k] || k}</td>
                  <td style={{ ...td, ...right }}>{num(v)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  );
}
