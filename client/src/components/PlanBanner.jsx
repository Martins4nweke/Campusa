import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { getStoredStaff } from "../lib/staffApi.js";
import { call } from "../lib/planApi.js";
import PlanUpgrade from "./PlanUpgrade.jsx";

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
  const [msg, setMsg] = useState(null);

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
          <div style={{ marginTop: 8 }}>
            <PlanUpgrade
              status={status}
              onSent={(label, receiptFailed) => {
                setMsg(`Request for ${label} sent. It will be reviewed shortly.${receiptFailed ? ` The receipt could not be attached (${receiptFailed}). Add it in Institution admin, Plan and usage.` : ""}`);
                setAsking(false);
                load();
              }}
            />
            <button type="button" className="btn tiny" style={{ marginTop: 6 }} onClick={() => setAsking(false)}>
              Cancel
            </button>
          </div>
        ) : (
          <div style={{ marginTop: 8, display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
            <button type="button" className="btn primary tiny" onClick={() => setAsking(true)}>
              Request upgrade
            </button>
            <Link to="/staff/institution-admin" style={{ fontSize: 12 }}>Plan and usage</Link>
          </div>
        )
      ) : !canRequest ? (
        <p style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>Please ask your institution administrator.</p>
      ) : null}
      {msg && <p style={{ margin: "8px 0 0", color: "var(--ink-soft)" }}>{msg}</p>}
    </div>
  );
}
