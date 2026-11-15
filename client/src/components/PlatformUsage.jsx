import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";
import { openReceipt } from "../lib/planApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

const fmt = (n) => Number(n || 0).toLocaleString();
function bytes(n) {
  if (n === null || n === undefined) return "n/a";
  if (n < 1024) return `${n} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let v = n / 1024;
  let i = 0;
  while (v >= 1024 && i < units.length - 1) {
    v /= 1024;
    i += 1;
  }
  return `${v.toFixed(v < 10 ? 2 : 1)} ${units[i]}`;
}

// "used / limit (pct%)", amber from 80%, red from 100%.
function Meter({ used, limit, unit = "" }) {
  if (limit === null || limit === undefined) {
    return <span>{fmt(used)}{unit} <span style={{ color: "var(--ink-soft)" }}>/ no fixed limit</span></span>;
  }
  const pct = limit ? Math.round((used / limit) * 100) : 0;
  const color = pct >= 100 ? "var(--flag, #c0392b)" : pct >= 80 ? "#b7791f" : "inherit";
  return (
    <span style={{ color }}>
      {fmt(used)}{unit} / {fmt(limit)}{unit} ({pct}%)
    </span>
  );
}

// Where the plan end / automatic lock stands, in plain words.
function PlanStatus({ st }) {
  if (!st || st.state === "exempt" || st.state === "no_end") return null;
  const bad = "var(--flag, #c0392b)";
  const warn = "#b7791f";
  const plural = (n) => `${n} day${n === 1 ? "" : "s"}`;
  let text = null;
  let color = "var(--ink-soft)";
  if (st.state === "ok") text = `Ends in ${plural(st.daysLeft)}`;
  else if (st.state === "expiring") { text = `Ends in ${plural(st.daysLeft)}`; color = warn; }
  else if (st.state === "grace") { text = `Ended. Locks in ${plural(st.lockInDays)}`; color = bad; }
  else if (st.state === "expired") { text = "Ended - locks at the next hourly check"; color = bad; }
  else if (st.state === "no_plan") { text = `No plan. Locks in ${plural(st.lockInDays)}`; color = warn; }
  else if (st.state === "no_plan_expired") { text = "No plan - locks at the next hourly check"; color = bad; }
  if (!text) return null;
  return <div style={{ color, fontSize: 11, marginTop: 4, whiteSpace: "normal" }}>{text}</div>;
}

// Collapsed "Receipts (n)" line per institution; opening it lists the receipts with a Download button.
function ReceiptsList({ inst, onError }) {
  const [open, setOpen] = useState(false);
  const [list, setList] = useState(null);
  if (!inst.receiptCount) return null;
  async function toggle() {
    const next = !open;
    setOpen(next);
    if (next) {
      try {
        const d = await call(`/platform-admin/institutions/${inst.id}/receipts`);
        setList(d.receipts);
      } catch (err) {
        onError(err.message);
      }
    }
  }
  async function dl(id) {
    try {
      await openReceipt(`/platform-admin/receipts/${id}/download`);
    } catch (err) {
      onError(err.message);
    }
  }
  return (
    <div style={{ marginTop: 6, whiteSpace: "normal", fontSize: 11.5, maxWidth: 230 }}>
      <button className="btn tiny" onClick={toggle}>{open ? "Hide" : "Receipts"} ({inst.receiptCount})</button>
      {open && (list || []).map((r) => (
        <div key={r.id} style={{ marginTop: 4, padding: 4, border: "1px solid var(--border)", borderRadius: 6 }}>
          <div style={{ wordBreak: "break-word" }}>{r.file_name}</div>
          <div style={{ color: "var(--ink-soft)" }}>
            {new Date(r.created_at).toLocaleDateString([], { day: "numeric", month: "short", year: "numeric" })}
            {r.uploaded_by ? ` · ${r.uploaded_by}` : ""}
            {r.note ? ` · ${r.note}` : ""}
          </div>
          <button className="btn tiny" style={{ marginTop: 2 }} onClick={() => dl(r.id)}>Download</button>
        </div>
      ))}
    </div>
  );
}

const cell = { padding: "6px 8px", verticalAlign: "top", fontSize: 12.5, whiteSpace: "nowrap", textAlign: "left" };

// Platform-admin card: per-institution people, plan allowance used this month, AI, LiveKit and storage.
export default function PlatformUsage() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [savingId, setSavingId] = useState(null);

  const load = useCallback(() => {
    call("/platform-admin/usage")
      .then((d) => {
        setData(d);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  async function setPlan(inst, plan, billing, extra = {}) {
    setSavingId(inst.id);
    try {
      await call(`/platform-admin/institutions/${inst.id}/plan`, "PATCH", { plan: plan || null, billing, ...extra });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  async function setSuite(inst, on) {
    setSavingId(inst.id);
    try {
      await call(`/platform-admin/institutions/${inst.id}/suite`, "PATCH", { on });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  const [approving, setApproving] = useState(null); // institution id whose approval form is open
  const [paid, setPaid] = useState(false);
  const [payNote, setPayNote] = useState("");

  async function viewReceipt(id) {
    try {
      await openReceipt(`/platform-admin/receipts/${id}/download`);
    } catch (err) {
      setError(err.message);
    }
  }

  async function toggleExempt(inst) {
    const turnOn = !inst.exempt;
    const question = turnOn
      ? `Make ${inst.name} Exempt? It will never be locked for billing or plan reasons.`
      : `Remove the Exempt status from ${inst.name}? It will then need a plan, and gets 14 days to choose one before access is suspended.`;
    if (!window.confirm(question)) return;
    setSavingId(inst.id);
    try {
      await call(`/platform-admin/institutions/${inst.id}/exempt`, "PATCH", { exempt: turnOn });
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  async function decide(inst, decision) {
    setSavingId(inst.id);
    try {
      await call(
        `/platform-admin/upgrade-requests/${inst.upgradeRequest.id}/${decision}`,
        "POST",
        decision === "approve" ? { paymentReceived: paid, paymentNote: payNote } : {}
      );
      setApproving(null);
      setPaid(false);
      setPayNote("");
      load();
    } catch (err) {
      setError(err.message);
    } finally {
      setSavingId(null);
    }
  }

  const month = data ? new Date(data.monthStart).toLocaleDateString([], { month: "long", year: "numeric" }) : "";

  return (
    <div className="card builder-card">
      <span className="eyebrow">Usage and plans</span>
      <p className="dash-sub">
        {month ? `${month} so far. ` : ""}Allowances reset each calendar month. Staff are free. Students who sit in the
        classroom are not counted as attendee-hours.
      </p>
      {error && <div className="error-box">{error}</div>}
      {!data && !error && <p className="dash-sub">Loading…</p>}
      {data && (
        <>
          <div style={{ display: "flex", gap: 16, flexWrap: "wrap", margin: "6px 0 12px", fontSize: 13 }}>
            <span><strong>Gemini calls:</strong> {fmt(data.platform.ai.calls)}</span>
            <span><strong>Tokens in / out:</strong> {fmt(data.platform.ai.tokensIn)} / {fmt(data.platform.ai.tokensOut)}</span>
            <span><strong>Files stored:</strong> {bytes(data.platform.storageBytes)}</span>
            <span><strong>Database size:</strong> {bytes(data.platform.dbBytes)}</span>
          </div>
          <div style={{ overflowX: "auto", maxWidth: "100%" }}>
            <table style={{ borderCollapse: "collapse", width: "100%" }}>
              <thead>
                <tr style={{ borderBottom: "1px solid var(--border)" }}>
                  {["Institution", "Plan", "Lecturers / staff", "Students", "Attendee-hours", "AI exams", "LiveKit (est.)", "Gemini", "Files"].map((h) => (
                    <th key={h} style={{ ...cell, fontWeight: 600 }}>{h}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {data.institutions.map((i) => (
                  <tr key={i.id} style={{ borderBottom: "1px solid var(--border)" }}>
                    <td style={{ ...cell, whiteSpace: "normal", minWidth: 150 }}>
                      <strong>{i.name}</strong>
                      <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>
                        {i.exempt ? "Exempt" : i.billingStatus === "locked" ? "Locked" : "Active"}
                      </div>
                      <button className="btn tiny" style={{ marginTop: 4 }} disabled={savingId === i.id} onClick={() => toggleExempt(i)}>
                        {i.exempt ? "Remove exempt" : "Make exempt"}
                      </button>
                    </td>
                    <td style={cell}>
                      <select
                        value={i.plan || ""}
                        disabled={savingId === i.id}
                        onChange={(e) => setPlan(i, e.target.value, i.planBilling)}
                        style={{ fontSize: 12, minHeight: 0 }}
                      >
                        <option value="">No plan set</option>
                        {data.plans.map((p) => (
                          <option key={p.key} value={p.key}>{p.label}</option>
                        ))}
                      </select>
                      <div>
                        <select
                          value={i.planBilling}
                          disabled={savingId === i.id || !i.plan}
                          onChange={(e) => setPlan(i, i.plan, e.target.value)}
                          style={{ fontSize: 11, minHeight: 0, marginTop: 4 }}
                        >
                          <option value="monthly">Monthly</option>
                          <option value="annual">Annual</option>
                        </select>
                      </div>
                      {i.plan && (
                        <div style={{ marginTop: 6, display: "flex", gap: 4, alignItems: "center" }}>
                          <input
                            type="date"
                            value={i.planEndsAt || ""}
                            disabled={savingId === i.id}
                            title="Plan ends on"
                            onChange={(e) => e.target.value && setPlan(i, i.plan, i.planBilling, { endsAt: e.target.value })}
                            style={{ fontSize: 11, minHeight: 0, padding: "2px 4px" }}
                          />
                          <button
                            className="btn tiny"
                            disabled={savingId === i.id}
                            title={`Extend by one ${i.planBilling === "annual" ? "year" : "month"}`}
                            onClick={() => setPlan(i, i.plan, i.planBilling, { renew: true })}
                          >
                            Renew
                          </button>
                        </div>
                      )}
                      <PlanStatus st={i.planStatus} />
                      {i.plan && (
                        <label style={{ display: "flex", gap: 4, alignItems: "center", marginTop: 6, fontSize: 11.5, whiteSpace: "normal" }} title="Ossevia, staff meetings and Kraist PDF Editor for all staff">
                          <input
                            type="checkbox"
                            checked={i.suiteIncluded || i.suiteAddon}
                            disabled={i.suiteIncluded || savingId === i.id}
                            onChange={(e) => setSuite(i, e.target.checked)}
                          />
                          <span>{i.suiteIncluded ? "Suite included in this plan" : "Suite add-on paid"}</span>
                        </label>
                      )}
                      <ReceiptsList inst={i} onError={setError} />
                      {i.upgradeRequest && (
                        <div style={{ marginTop: 6, padding: 6, border: "1px solid var(--border)", borderRadius: 8, whiteSpace: "normal", fontSize: 11.5, maxWidth: 220 }}>
                          <strong>Upgrade requested: {i.upgradeRequest.label}</strong>
                          {i.upgradeRequest.by ? <div style={{ color: "var(--ink-soft)" }}>by {i.upgradeRequest.by}</div> : null}
                          {i.upgradeRequest.note ? <div>{i.upgradeRequest.note}</div> : null}
                          {(i.upgradeRequest.receipts || []).length > 0 && (
                            <div style={{ marginTop: 4 }}>
                              {i.upgradeRequest.receipts.map((r) => (
                                <div key={r.id}>
                                  Receipt: <button className="btn tiny" onClick={() => viewReceipt(r.id)}>{r.fileName}</button>
                                </div>
                              ))}
                            </div>
                          )}
                          {approving === i.id ? (
                            <div style={{ marginTop: 6, display: "flex", flexDirection: "column", gap: 4 }}>
                              <label style={{ display: "flex", gap: 4, alignItems: "flex-start" }}>
                                <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
                                <span>I confirm payment for {i.upgradeRequest.label} has been received</span>
                              </label>
                              <input
                                value={payNote}
                                maxLength={300}
                                placeholder="Payment note (reference, date)"
                                onChange={(e) => setPayNote(e.target.value)}
                                style={{ fontSize: 11.5, minHeight: 0 }}
                              />
                              <div style={{ display: "flex", gap: 4 }}>
                                <button className="btn primary tiny" disabled={savingId === i.id || !paid || payNote.trim().length < 2} onClick={() => decide(i, "approve")}>Confirm approval</button>
                                <button className="btn tiny" onClick={() => setApproving(null)}>Cancel</button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ display: "flex", gap: 4, marginTop: 4 }}>
                              <button className="btn primary tiny" disabled={savingId === i.id} onClick={() => { setApproving(i.id); setPaid(false); setPayNote(""); }}>Approve</button>
                              <button className="btn tiny" disabled={savingId === i.id} onClick={() => decide(i, "decline")}>Decline</button>
                            </div>
                          )}
                        </div>
                      )}
                    </td>
                    <td style={cell}>{fmt(i.lecturers)} / {fmt(i.staff)}</td>
                    <td style={cell}>
                      {i.limits ? <Meter used={i.students} limit={i.limits.students} /> : fmt(i.students)}
                      <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>{fmt(i.studentAccounts)} signed in at least once</div>
                    </td>
                    <td style={cell}>
                      {i.limits ? <Meter used={i.attendeeHours} limit={i.limits.attendeeHours} unit=" h" /> : `${fmt(i.attendeeHours)} h`}
                      <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>{fmt(i.liveLectures)} live lecture{i.liveLectures === 1 ? "" : "s"}</div>
                    </td>
                    <td style={cell}>
                      {i.limits ? <Meter used={i.aiExams} limit={i.limits.aiExams} /> : fmt(i.aiExams)}
                    </td>
                    <td style={cell}>{fmt(i.livekitMinutes)} participant-min</td>
                    <td style={cell}>
                      {fmt(i.aiCalls)} calls
                      <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>{fmt(i.aiTokensIn)} in / {fmt(i.aiTokensOut)} out</div>
                    </td>
                    <td style={cell}>
                      {bytes(i.storageBytes)}
                      {i.storageFiles !== null && <div style={{ color: "var(--ink-soft)", fontSize: 11 }}>{fmt(i.storageFiles)} files</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="dash-sub" style={{ marginTop: 10, fontSize: 11.5 }}>
            <strong>Students</strong> = distinct students on active course rosters. <strong>AI exams</strong> = students'
            exams whose essays were marked with AI this month. <strong>LiveKit</strong> and <strong>Files</strong> are
            worked out from Varsitor's own records (lecture times and stored-file sizes), because LiveKit and Supabase do
            not report usage per institution; their dashboards remain the source for what you are actually billed.
            Gemini usage is counted from now on. {data.platform.ai.unattributed > 0 ? `${fmt(data.platform.ai.unattributed)} AI call(s) could not be linked to an institution. ` : ""}
            {data.platform.storageUnattributedBytes ? `${bytes(data.platform.storageUnattributedBytes)} of stored files are not linked to an institution (for example assignment files). ` : ""}
          </p>
        </>
      )}
    </div>
  );
}
