import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";
import MedvrPilotPanel from "./MedvrPilotPanel.jsx";
import TapReportsPanel from "./TapReportsPanel.jsx";
import TrialsCard from "./TrialsCard.jsx";
import OsseviaAccountsPanel from "./OsseviaAccountsPanel.jsx";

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

// Platform admin: open or close the 3D lab (Ossevia) for students and for staff, per institution or for all at once
// (2026-11-05). Closed overrides every plan; platform admins are never blocked.
const sm = { fontSize: 12.5 };
const th = { textAlign: "left", fontSize: 11, fontWeight: 600, letterSpacing: 0.3, textTransform: "uppercase", color: "var(--ink-soft, #555)", padding: "6px 10px", borderBottom: "1px solid var(--border)" };
const td = { padding: "6px 10px", borderBottom: "1px solid var(--border)", ...sm, verticalAlign: "middle" };
const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };

function Toggle({ open, onChange, disabled, label }) {
  return (
    <button type="button" role="switch" aria-checked={open} aria-label={label} disabled={disabled} onClick={() => onChange(!open)}
      style={{ ...btn, minWidth: 74, fontWeight: 600, borderColor: open ? "var(--verify, #1f7a5c)" : "var(--flag, #b3261e)",
        color: open ? "var(--verify, #1f7a5c)" : "var(--flag, #b3261e)", background: "transparent" }}>
      {open ? "Open" : "Closed"}
    </button>
  );
}

export default function MedvrAccessPanel() {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const [q, setQ] = useState("");
  const load = useCallback(async () => {
    try { setData(await call("/platform-admin/medvr-access")); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);

  async function run(fn, done) {
    setBusy(true); setError(null); setNotice(null);
    try { setData(await fn()); if (done) setNotice(done); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const setOne = (inst, who, open) => run(() => call(`/platform-admin/medvr-access/${inst.id}`, "PATCH", { [who]: open }),
    `${inst.name}: 3D lab ${open ? "opened" : "closed"} for ${who}.`);
  const setAll = (who, open) => {
    if (!window.confirm(`${open ? "Open" : "Close"} the 3D lab for ${who} at EVERY institution?`)) return;
    run(() => call("/platform-admin/medvr-access/all", "POST", { who, open }), `3D lab ${open ? "opened" : "closed"} for ${who} at every institution.`);
  };
  const setDefault = (who, open) => run(() => call("/platform-admin/medvr-access/defaults", "PUT", { ...data.defaults, [who]: open }),
    `New institutions will start with the 3D lab ${open ? "open" : "closed"} for ${who}.`);

  const list = (data?.institutions || []).filter((i) => !q || `${i.name} ${i.shortName}`.toLowerCase().includes(q.toLowerCase()));
  const count = (who) => (data?.institutions || []).filter((i) => i[who]).length;

  return (
    <>
    <TrialsCard />
    <section className="card" style={{ padding: 16, ...sm }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>3D lab access</h3>
      <p className="dash-sub" style={{ margin: "0 0 10px", ...sm }}>
        Open or close the 3D lab (Ossevia) for each institution's students and staff. Closed overrides every plan, including plans people paid for
        themselves, and no free trial starts. Platform admins always keep access. When staff are closed, lecturers can't show 3D in live lectures either.
      </p>
      {error && <p className="error-box" style={sm}>{error}</p>}
      {notice && <p className="dash-notice" style={sm}>{notice}</p>}
      {!data && !error && <p className="dash-sub" style={sm}>Loading…</p>}
      {data && (
        <>
          <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "center", margin: "6px 0 12px" }}>
            <span><strong>Students</strong> open at {count("students")} of {data.institutions.length}</span>
            <button type="button" style={btn} disabled={busy} onClick={() => setAll("students", false)}>Close for all</button>
            <button type="button" style={btn} disabled={busy} onClick={() => setAll("students", true)}>Open for all</button>
            <span style={{ width: 12 }} />
            <span><strong>Staff</strong> open at {count("staff")} of {data.institutions.length}</span>
            <button type="button" style={btn} disabled={busy} onClick={() => setAll("staff", false)}>Close for all</button>
            <button type="button" style={btn} disabled={busy} onClick={() => setAll("staff", true)}>Open for all</button>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", margin: "0 0 12px", padding: "8px 10px", border: "1px dashed var(--border)", borderRadius: 8 }}>
            <span className="dash-sub" style={{ ...sm, margin: 0 }}>New institutions start with:</span>
            <span>Students <Toggle open={data.defaults.students} disabled={busy} label="New institutions: students" onChange={(v) => setDefault("students", v)} /></span>
            <span>Staff <Toggle open={data.defaults.staff} disabled={busy} label="New institutions: staff" onChange={(v) => setDefault("staff", v)} /></span>
          </div>
          <input placeholder="Search institutions" value={q} onChange={(e) => setQ(e.target.value)}
            style={{ ...sm, padding: "5px 8px", border: "1px solid var(--border)", borderRadius: 6, marginBottom: 8, width: 240, maxWidth: "100%" }} />
          <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Institution</th><th style={th}>Students</th><th style={th}>Staff</th><th style={th}>Last changed</th></tr></thead>
              <tbody>
                {list.map((i) => (
                  <tr key={i.id}>
                    <td style={td}>{i.name}{i.shortName ? <span className="dash-sub" style={{ fontSize: 11 }}> · {i.shortName}</span> : null}</td>
                    <td style={td}><Toggle open={i.students} disabled={busy} label={`${i.name} students`} onChange={(v) => setOne(i, "students", v)} /></td>
                    <td style={td}><Toggle open={i.staff} disabled={busy} label={`${i.name} staff`} onChange={(v) => setOne(i, "staff", v)} /></td>
                    <td style={{ ...td, color: "var(--ink-soft, #555)" }}>{i.changedAt ? new Date(i.changedAt).toLocaleString() : (i.followsDefault ? "Follows the default" : "-")}</td>
                  </tr>
                ))}
                {list.length === 0 && <tr><td style={td} colSpan={4}>No institutions match.</td></tr>}
              </tbody>
            </table>
          </div>
        </>
      )}
    </section>
    <OsseviaAccountsPanel />
    <MedvrPilotPanel institutions={data?.institutions || []} />
    <TapReportsPanel />
    </>
  );
}
