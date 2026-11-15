import { useEffect, useState } from "react";
import { meetingsApi } from "../lib/meetingsApi.js";

// Platform admin: Meetings v2 switches and limits (stage A1, 2026-11-15). Each switch, when off, makes meetings behave
// as they did before stage A1. A switch can be turned off for every institution, or for one institution only.
const sm = { fontSize: 13 };
const LIMIT_LABELS = {
  studentMeetingMinutes: "Student meeting length (minutes)",
  studentMeetingPeople: "Student meeting size (people)",
  studentDailyInvites: "People a student may invite per day",
  openFloorUpTo: "Open floor suggested up to (people)",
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
      <p className="dash-sub" style={{ marginTop: 8, ...sm }}>Quiet hours apply to ringing, which arrives in stage A2.</p>
    </section>
  );
}
