import { useCallback, useEffect, useState } from "react";
import { getToken, getStoredStaff } from "../lib/staffApi.js";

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

const CHECK_MS = 10 * 60 * 1000;
const COLORS = { bad: "var(--flag, #c0392b)", warn: "#b7791f", info: "var(--ink-soft)" };

// Notice for institution staff about their plan: ending soon, student places and monthly allowances
// nearly or fully used. A small card in the bottom corner that can be closed for the rest of the visit.
// It only informs - it never blocks a page. Any failure means no banner.
export default function PlanBanner() {
  const staff = getStoredStaff();
  const [status, setStatus] = useState(null);
  const [closedKey, setClosedKey] = useState(null);
  const [asking, setAsking] = useState(false);
  const [plan, setPlan] = useState("");
  const [note, setNote] = useState("");
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    call("/staff/plan-status")
      .then(setStatus)
      .catch(() => {});
  }, []);

  useEffect(() => {
    if (!staff || staff.isPlatformAdmin) return undefined;
    load();
    const id = setInterval(load, CHECK_MS);
    return () => clearInterval(id);
  }, [load]); // eslint-disable-line react-hooks/exhaustive-deps

  const notices = status && !status.hidden ? status.notices || [] : [];
  const key = notices.map((n) => `${n.key}:${n.level}`).join("|");
  let dismissed = false;
  try {
    dismissed = sessionStorage.getItem("varsitor_plan_banner") === key;
  } catch {
    /* no storage */
  }
  if (!notices.length || dismissed || closedKey === key) return null;

  const canRequest = !!(staff && staff.isInstitutionCoordinator);
  const options = status.upgradeOptions || [];

  function close() {
    setClosedKey(key);
    try {
      sessionStorage.setItem("varsitor_plan_banner", key);
    } catch {
      /* no storage */
    }
  }

  async function send() {
    if (!plan) return;
    setBusy(true);
    setMsg(null);
    try {
      const r = await call("/staff/plan/upgrade-request", "POST", { plan, note });
      setMsg(`Request for ${r.label} sent. It will be reviewed shortly.`);
      setAsking(false);
      load();
    } catch (err) {
      setMsg(err.message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      role="status"
      style={{
        position: "fixed",
        right: 12,
        bottom: 12,
        zIndex: 40,
        width: "min(360px, calc(100vw - 24px))",
        background: "var(--surface)",
        color: "var(--ink)",
        border: "1px solid var(--border)",
        borderRadius: 10,
        boxShadow: "var(--shadow)",
        padding: 12,
        fontSize: 12.5,
      }}
    >
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong>Your plan{status.planLabel ? `: ${status.planLabel}` : ""}</strong>
        <button type="button" className="btn tiny" aria-label="Close" onClick={close} style={{ padding: "2px 8px" }}>
          ✕
        </button>
      </div>
      {notices.map((n) => (
        <p key={n.key} style={{ margin: "8px 0 0", color: COLORS[n.level] || COLORS.info, lineHeight: 1.4 }}>
          {n.text}
        </p>
      ))}
      {status.pendingRequest ? (
        <p style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>
          Upgrade to {status.pendingRequest.label} requested - waiting for approval.
        </p>
      ) : canRequest && options.length > 0 ? (
        asking ? (
          <div style={{ marginTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
            <select value={plan} onChange={(e) => setPlan(e.target.value)} style={{ fontSize: 12, minHeight: 0 }}>
              <option value="">Choose a plan</option>
              {options.map((o) => (
                <option key={o.key} value={o.key}>
                  {o.label}
                </option>
              ))}
            </select>
            <input
              value={note}
              maxLength={500}
              placeholder="Note (optional)"
              onChange={(e) => setNote(e.target.value)}
              style={{ fontSize: 12, minHeight: 0 }}
            />
            <div style={{ display: "flex", gap: 6 }}>
              <button type="button" className="btn primary tiny" disabled={!plan || busy} onClick={send}>
                {busy ? "Sending…" : "Send request"}
              </button>
              <button type="button" className="btn tiny" onClick={() => setAsking(false)}>
                Cancel
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="btn primary tiny" style={{ marginTop: 8 }} onClick={() => setAsking(true)}>
            Request upgrade
          </button>
        )
      ) : !canRequest ? (
        <p style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>Please ask your institution administrator.</p>
      ) : null}
      {msg && <p style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>{msg}</p>}
    </div>
  );
}
