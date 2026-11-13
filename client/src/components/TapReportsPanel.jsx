import { useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET") {
  const res = await fetch(`${BASE}${path}`, { method, headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` } });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Platform admin: wrong taps reported by lecturers ("Not useful") and underlines Claude flagged in "Check this note".
// Each one is a sentence the matching rules should handle; mark it done once fixed.
export default function TapReportsPanel() {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [busy, setBusy] = useState(false);
  const [all, setAll] = useState(false);
  const load = async () => {
    setBusy(true); setError(null);
    try { setRows((await call(`/platform-admin/medvr/tap-reports?all=${all ? 1 : 0}`)).reports); } catch (e) { setError(e.message); } finally { setBusy(false); }
  };
  const done = async (id) => {
    try { await call(`/platform-admin/medvr/tap-reports/${id}/done`, "POST"); await load(); } catch (e) { setError(e.message); }
  };
  // The file comes through fetch (the sign-in is a header, not a cookie), then is handed to the browser as a download.
  const download = async () => {
    setError(null);
    try {
      const res = await fetch(`${BASE}/platform-admin/medvr/tap-reports.csv?all=${all ? 1 : 0}`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || `Download failed (${res.status})`);
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url; a.download = "note-tapping-reports.csv";
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    } catch (e) { setError(e.message); }
  };
  const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };
  return (
    <section className="card" style={{ padding: 16, marginTop: 14, fontSize: 12.5 }}>
      <h3 style={{ margin: "0 0 4px" }}>Note tapping reports</h3>
      <p className="dash-sub" style={{ margin: "0 0 8px" }}>Taps lecturers marked "Not useful", and underlines Claude flagged when a lecturer pressed "Check this note". Fix the matching rules from this list, then press Done.</p>
      <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
        <button type="button" style={btn} disabled={busy} onClick={load}>{rows ? "Refresh" : "Show the reports"}</button>
        <button type="button" style={btn} onClick={download}>Download CSV</button>
        <label style={{ fontSize: 12 }}><input type="checkbox" checked={all} onChange={(e) => setAll(e.target.checked)} /> Include finished</label>
      </div>
      {error && <p style={{ color: "var(--danger, #b00020)" }}>{error}</p>}
      {rows && !rows.length && <p>No reports waiting.</p>}
      {rows && rows.length > 0 && (
        <div style={{ overflowX: "auto", marginTop: 8, border: "1px solid var(--border)", borderRadius: 8 }}>
          <table style={{ width: "100%", borderCollapse: "collapse" }}>
            <thead><tr>{["From", "Sentence", "Word", "What it opened", "Problem", ""].map((h) => <th key={h} style={{ textAlign: "left", fontSize: 11, padding: "6px 8px", borderBottom: "1px solid var(--border)" }}>{h}</th>)}</tr></thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.id}>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.source === "ai" ? "Claude" : "Lecturer"}{r.institution ? ` Â· ${r.institution}` : ""}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top", minWidth: 220 }}>{r.sentence}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.tapped || "-"}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.opened || "-"}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.problem || "-"}</td>
                  <td style={{ padding: "6px 8px", verticalAlign: "top" }}>{r.done_at ? "Finished" : <button type="button" style={btn} onClick={() => done(r.id)}>Done</button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}