import { useEffect, useState } from "react";
import { meetingsApi } from "../lib/meetingsApi.js";

// Platform admin: Meetings v2 switches and limits (stage A1, 2026-11-15), and the field-test log (stage A2). Each switch, when off, makes meetings behave
// as they did before stage A1. A switch can be turned off for every institution, or for one institution only.
const sm = { fontSize: 13 };
const LIMIT_LABELS = {
  studentMeetingMinutes: "Student meeting length (minutes)",
  studentMeetingPeople: "Student meeting size (people)",
  studentDailyInvites: "People a student may invite per day",
  quietStart: "Student-to-staff calls allowed from (hour, 0-23)",
  quietEnd: "... until (hour, 1-24)",
};

export default function MeetingsSettingsPanel() {
  const [data, setData] = useState(null);
  const [limits, setLimits] = useState(null);
  const [iid, setIid] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");
  const load = () => meetingsApi.adminSettings().then((d) => { setData(d); setLimits(d.limits); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);

  async function run(fn, done) {
    setBusy(true); setErr(""); setNote("");
    try { await fn(); await load(); setNote(done); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  }
  if (!data) return <section className="card" style={{ padding: 16, ...sm }}>{err || "Loading..."}</section>;
  const inst = data.institutions.find((i) => i.id === iid);
  const setGlobal = (k, v) => run(() => meetingsApi.setAdminSettings({ features: { ...data.features, [k]: v } }), `${data.labels[k]}: ${v ? "on" : "off"} for every institution.`);
  const setInst = (k, v) => run(() => meetingsApi.setInstitutionSettings(iid, { ...(inst?.own || {}), [k]: v }), `${data.labels[k]}: ${v ? "on" : "off"} for ${inst?.name}.`);

  return (
    <section className="card" style={{ padding: 16, ...sm }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Meetings: switches and limits</h3>
      <p className="dash-sub" style={{ margin: "0 0 10px", ...sm }}>
        Turn any part off and meetings behave as they did before it was added. Changes apply at once, with no redeploy.
      </p>
      {err && <p className="error-box">{err}</p>}
      {note && <p className="dash-notice">{note}</p>}

      <h4 style={{ margin: "10px 0 6px" }}>Every institution</h4>
      {Object.entries(data.labels).map(([k, label]) => (
        <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
          <input type="checkbox" checked={data.features[k] !== false} disabled={busy} onChange={(e) => setGlobal(k, e.target.checked)} />
          <span>{label}</span>
        </label>
      ))}

      <h4 style={{ margin: "14px 0 6px" }}>One institution (can only turn things off)</h4>
      <select value={iid} onChange={(e) => setIid(e.target.value)} style={{ minWidth: 280, padding: "5px 8px" }} aria-label="Institution">
        <option value="">Choose an institution</option>
        {data.institutions.map((i) => <option key={i.id} value={i.id}>{i.name}</option>)}
      </select>
      {inst && Object.entries(data.labels).map(([k, label]) => (
        <label key={k} style={{ display: "flex", gap: 8, alignItems: "center", margin: "4px 0" }}>
          <input type="checkbox" checked={inst.own?.[k] !== false} disabled={busy || data.features[k] === false} onChange={(e) => setInst(k, e.target.checked)} />
          <span>{label}{data.features[k] === false ? " (off for every institution)" : ""}</span>
        </label>
      ))}

      <h4 style={{ margin: "14px 0 6px" }}>Limits</h4>
      {limits && (
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))", gap: 8 }}>
          {Object.entries(LIMIT_LABELS).map(([k, label]) => (
            <label key={k}>{label}<br />
              <input type="number" value={limits[k] ?? ""} onChange={(e) => setLimits({ ...limits, [k]: e.target.value })} style={{ width: 100, padding: "4px 6px" }} />
            </label>
          ))}
        </div>
      )}
      <button type="button" className="btn" style={{ marginTop: 8 }} disabled={busy} onClick={() => run(() => meetingsApi.setAdminSettings({ limits }), "Limits saved.")}>Save limits</button>
      <p className="dash-sub" style={{ marginTop: 8, ...sm }}>Call hours use the institution's time (West Africa Time unless the server sets MEETING_TIMEZONE). Outside them, a student's call to a lecturer leaves a missed-call note instead of ringing.</p>
      <TestLogViewer />
    </section>
  );
}

// Stage A2 (2026-11-15): the field-test log. Hosts tick it for one meeting; rows are kept 14 days; only the platform
// admin sees them. One line per person sums up their worst moments.
const fmt = (d) => (d ? new Date(d).toLocaleString([], { dateStyle: "medium", timeStyle: "short" }) : "-");
function summary(x) {
  const d = x.data || {};
  const bits = [];
  if (d.from && d.to) bits.push(`${d.from} \u2192 ${d.to}${d.why ? ` (${d.why})` : ""}`);
  if (d.route) bits.push(d.route);
  if (d.quality) bits.push(d.quality);
  if (d.rttMs != null) bits.push(`${d.rttMs} ms`);
  if (d.lossPct) bits.push(`${d.lossPct}% lost`);
  if (d.kbpsIn != null || d.kbpsOut != null) bits.push(`${d.kbpsIn ?? "?"} in / ${d.kbpsOut ?? "?"} out kbps`);
  if (d.net) bits.push(d.net);
  if (d.lowData) bits.push("low-data");
  for (const k of ["rang", "busy", "quiet"]) if (d[k]) bits.push(`${k} ${d[k]}`);
  return bits.join(" · ");
}
function TestLogViewer() {
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [err, setErr] = useState("");
  const load = () => meetingsApi.adminTestLog().then(setList).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, []);
  async function show(code) {
    setErr("");
    try { setOpen(await meetingsApi.adminTestLogMeeting(code)); } catch (e) { setErr(e.message); }
  }
  function download() {
    const head = "time,who,name,event,details\n";
    const q = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
    const body = open.rows.map((x) => [new Date(x.at).toISOString(), x.who, x.name, x.kind, JSON.stringify(x.data || {})].map(q).join(",")).join("\n");
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob([head + body], { type: "text/csv" }));
    a.download = `meeting-test-log-${open.meeting.code}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 5000);
  }
  return (
    <div style={{ marginTop: 16 }}>
      <h4 style={{ margin: "0 0 6px" }}>Field-test log (last {list?.days || 14} days)</h4>
      {err && <p className="error-box">{err}</p>}
      {!list && !err && <p>Loading...</p>}
      {list && list.meetings.length === 0 && <p className="dash-sub">No meeting has a test log yet. A host ticks "Field-test log" when starting a meeting.</p>}
      {list && list.meetings.length > 0 && (
        <table style={{ width: "100%", borderCollapse: "collapse", ...sm }}>
          <thead><tr style={{ textAlign: "left" }}><th>Meeting</th><th>Institution</th><th>Host</th><th>People</th><th>Rows</th><th>Last</th><th /></tr></thead>
          <tbody>
            {list.meetings.map((m) => (
              <tr key={m.code} style={{ borderTop: "1px solid #eee" }}>
                <td>{m.title || "Meeting"} <span className="mono">{m.code}</span></td>
                <td>{m.short_name || m.institution}</td>
                <td>{m.host}{m.host_kind === "student" ? " (student)" : ""}</td>
                <td>{m.people}</td>
                <td>{m.rows}</td>
                <td>{fmt(m.last)}</td>
                <td><button type="button" className="btn" onClick={() => show(m.code)}>View</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      {open && (
        <div style={{ marginTop: 12, border: "1px solid #e5e7eb", borderRadius: 8, padding: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
            <strong>{open.meeting.title || "Meeting"} ({open.meeting.code}) · {fmt(open.meeting.startedAt)}</strong>
            <span>
              <button type="button" className="btn" onClick={download}>Download CSV</button>{" "}
              <button type="button" className="btn" onClick={() => setOpen(null)}>Close</button>
            </span>
          </div>
          <table style={{ width: "100%", borderCollapse: "collapse", margin: "8px 0", ...sm }}>
            <thead><tr style={{ textAlign: "left" }}><th>Person</th><th>Events</th><th>Reconnects</th><th>Worst round trip</th><th>Most sound lost (heard)</th><th>Worst quality</th><th>Low-data switches</th><th>Connected by</th></tr></thead>
            <tbody>
              {open.people.map((p) => (
                <tr key={p.who} style={{ borderTop: "1px solid #eee" }}>
                  <td>{p.name || p.who}</td><td>{p.events}</td><td>{p.reconnects}</td><td>{p.maxRttMs ? `${p.maxRttMs} ms` : "-"}</td><td>{p.maxLossPct ? `${p.maxLossPct}%` : "-"}</td><td>{p.worstQuality || "-"}</td><td>{p.switches || 0}</td><td>{(p.routes || []).join(", ") || "-"}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <div style={{ maxHeight: 320, overflow: "auto" }}>
            <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 12 }}>
              <tbody>
                {open.rows.map((x, n) => (
                  <tr key={n} style={{ borderTop: "1px solid #f3f4f6" }}>
                    <td style={{ whiteSpace: "nowrap", paddingRight: 8 }}>{new Date(x.at).toLocaleTimeString()}</td>
                    <td style={{ paddingRight: 8 }}>{x.name || x.who}</td>
                    <td style={{ paddingRight: 8 }}><strong>{x.kind}</strong></td>
                    <td>{summary(x)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}
