import { useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path) {
  const res = await fetch(`${BASE}${path}`, { headers: { Authorization: `Bearer ${getToken()}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}
const day = (d) => (d ? new Date(d).toISOString().slice(0, 10) : "-");

// Platform admin: every Ossevia Study account with its trial or plan and last sign-in. Account facts only: no notes, nothing studied.
export default function OsseviaAccountsPanel() {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("All");
  const [q, setQ] = useState("");
  const load = async () => {
    setBusy(true); setError(null);
    try { setD(await call("/platform-admin/ossevia/accounts")); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  // The file comes through fetch (the sign-in is a header, not a cookie), then is handed to the browser as a download.
  const download = async () => {
    setError(null);
    try {
      const res = await fetch(`${BASE}/platform-admin/ossevia/accounts.csv`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "ossevia-accounts.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e.message); }
  };
  const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };
  const th = { textAlign: "left", fontSize: 11, padding: "6px 8px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
  const td = { padding: "6px 8px", verticalAlign: "top" };
  const statuses = d ? ["All", ...Object.keys(d.byStatus)] : ["All"];
  const needle = q.trim().toLowerCase();
  const rows = d ? d.accounts.filter((a) => (filter === "All" || a.status === filter) && (!needle || `${a.name} ${a.email} ${a.country} ${a.institution}`.toLowerCase().includes(needle))) : [];
  return (
    <section className="card" style={{ padding: 16, marginTop: 14, fontSize: 12.5 }}>
      <h3 style={{ margin: "0 0 4px" }}>Ossevia accounts</h3>
      <p className="dash-sub" style={{ margin: "0 0 8px" }}>
        Everyone who signed up on the Ossevia site: country, free trial or plan, and when they last signed in. Account facts only. This page never shows notes or what anyone studied. Only you can see it or download it.
      </p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={btn} disabled={busy} onClick={load}>{d ? "Refresh" : "Show the accounts"}</button>
        <button type="button" style={btn} onClick={download}>Download CSV</button>
      </div>
      {error && <p style={{ color: "var(--danger, #b00020)" }}>{error}</p>}
      {d && (
        <>
          <p style={{ margin: "10px 0 4px" }}>
            <b>{d.total}</b> accounts. <b>{d.new7}</b> new and <b>{d.active7}</b> signed in during the last 7 days.
          </p>
          <p className="dash-sub" style={{ margin: "0 0 8px" }}>
            {Object.entries(d.byStatus).map(([k, v]) => `${k}: ${v}`).join("  |  ") || "No accounts yet."}
            {d.countries.length > 0 && <><br />Countries: {d.countries.map((c) => `${c.country} ${c.n}`).join(", ")}</>}
          </p>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 8 }}>
            <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ fontSize: 12 }}>
              {statuses.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, email, country" style={{ fontSize: 12, minWidth: 220 }} />
          </div>
          {rows.length === 0 ? <p>No accounts match.</p> : (
            <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
              <table style={{ width: "100%", borderCollapse: "collapse" }}>
                <thead><tr>{["Name / email", "Role", "Country", "Status", "Days left", "Last sign-in", "Signed up", "Devices", "Lectures"].map((h) => <th key={h} style={th}>{h}</th>)}</tr></thead>
                <tbody>
                  {rows.map((a) => (
                    <tr key={a.id}>
                      <td style={td}>{a.name}<br /><span className="dash-sub">{a.email}</span></td>
                      <td style={td}>{a.role}</td>
                      <td style={td}>{a.country || "-"}</td>
                      <td style={td}>{a.status}{a.plan && a.status !== "Trial" ? ` (${a.plan})` : ""}</td>
                      <td style={td}>{a.daysLeft === null ? "-" : a.daysLeft}</td>
                      <td style={td}>{day(a.lastSignIn)}</td>
                      <td style={td}>{day(a.signedUp)}</td>
                      <td style={td}>{a.devices}</td>
                      <td style={td}>{a.lectures}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
          {d.accounts.length < d.total && <p className="dash-sub">Showing the newest {d.accounts.length}. The CSV has everyone.</p>}
        </>
      )}
    </section>
  );
}