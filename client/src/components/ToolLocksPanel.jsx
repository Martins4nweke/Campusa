// Platform admin > Tools (2026-11-23; per audience and pilot 2026-11-25): close or open each tool for staff and for students
// (or all tools at once), and keep a pilot list of named people who can still use a closed tool.
import { useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";
import "./ToolAccess.css";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}/platform-admin${path}`, { method, headers: { Authorization: `Bearer ${getToken()}`, ...(body ? { "Content-Type": "application/json" } : {}) }, body: body ? JSON.stringify(body) : undefined }).catch(() => null);
  if (!res) throw Object.assign(new Error("You're offline. Connect to the internet and try again."), {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw Object.assign(new Error(data.error || `Request failed (${res.status})`), { matches: data.matches });
  return data;
}

function Switch({ closed, onClick, label }) {
  return (
    <button type="button" className={"ta-switch" + (closed ? " closed" : "")} onClick={onClick} aria-pressed={closed} aria-label={label}>
      <span className="ta-knob" />
      <span className="ta-state">{closed ? "Closed" : "Open"}</span>
    </button>
  );
}

export default function ToolLocksPanel() {
  const [d, setD] = useState(null);
  const [err, setErr] = useState("");
  const [msg, setMsg] = useState("");
  const [form, setForm] = useState({ kind: "staff", identifier: "", all: true, tools: [] });
  const [matches, setMatches] = useState(null);
  const load = () => call("/tool-locks").then(setD).catch((e) => setErr(e.message));
  useEffect(() => {
    load();
  }, []);
  const run = async (fn, ok) => {
    setErr("");
    setMsg("");
    try {
      const r = await fn();
      setD((x) => ({ ...x, ...r }));
      if (ok) setMsg(ok);
      return r;
    } catch (e) {
      setErr(e.message);
      if (e.matches) setMatches(e.matches);
    }
  };
  if (!d) return err ? <p className="dash-error">{err}</p> : <p className="dash-sub">Loading…</p>;
  const keys = Object.keys(d.tools);
  const allClosed = (a) => keys.every((k) => d.access[k][a]);
  const add = (personId) =>
    run(() => call("/tool-pilot", "POST", { kind: form.kind, identifier: form.identifier, personId, tools: form.all ? ["*"] : form.tools }), "Added to the pilot.").then((r) => {
      if (r) (setMatches(null), setForm((f) => ({ ...f, identifier: "" })));
    });
  return (
    <div className="ta">
      <div className="card builder-card">
        <span className="eyebrow">Who can use each tool</span>
        <p className="dash-sub">Every tool is open unless you close it here. Close a tool for staff, for students, or both. People in the pilot list below can still use a closed tool. Changes take effect within a minute.</p>
        <div className="ta-bulk">
          <button className="btn tiny" onClick={() => run(() => call("/tool-access", "POST", { audience: "staff", closed: true }), "All tools closed for staff.")}>Close all for staff</button>
          <button className="btn tiny" onClick={() => run(() => call("/tool-access", "POST", { audience: "staff", closed: false }), "All tools open for staff.")}>Open all for staff</button>
          <button className="btn tiny" onClick={() => run(() => call("/tool-access", "POST", { audience: "students", closed: true }), "All tools closed for students.")}>Close all for students</button>
          <button className="btn tiny" onClick={() => run(() => call("/tool-access", "POST", { audience: "students", closed: false }), "All tools open for students.")}>Open all for students</button>
          <button className="btn tiny" onClick={() => window.confirm("Close every tool for everyone except the pilot list?") && run(() => call("/tool-access", "POST", { audience: "both", closed: true }), "All tools closed for everyone except the pilot list.")}>Close everything</button>
          <button className="btn tiny primary" onClick={() => run(() => call("/tool-access", "POST", { audience: "both", closed: false }), "All tools open for everyone.")}>Open everything</button>
        </div>
        <div className="ta-table">
          <div className="ta-head">
            <span>Tool</span>
            <span>Staff</span>
            <span>Students</span>
          </div>
          {keys.map((k) => (
            <div key={k} className="ta-row">
              <span className="ta-name">{d.tools[k]}</span>
              <Switch closed={d.access[k].staff} label={`${d.tools[k]} for staff`} onClick={() => run(() => call(`/tool-access/${k}`, "PUT", { staff: !d.access[k].staff }))} />
              <Switch closed={d.access[k].students} label={`${d.tools[k]} for students`} onClick={() => run(() => call(`/tool-access/${k}`, "PUT", { students: !d.access[k].students }))} />
            </div>
          ))}
        </div>
        <p className="dash-sub" style={{ marginTop: 10 }}>
          {allClosed("staff") && allClosed("students") ? "Every tool is closed. Only the pilot list can use them." : allClosed("staff") ? "Every tool is closed for staff." : allClosed("students") ? "Every tool is closed for students." : ""}
        </p>
      </div>

      <div className="card builder-card">
        <span className="eyebrow">Pilot list</span>
        <p className="dash-sub">People added here can use a closed tool while it stays closed to everyone else. Add them by email (staff) or by email or matric number (students).</p>
        <div className="ta-form">
          <select value={form.kind} onChange={(e) => setForm({ ...form, kind: e.target.value })} aria-label="Staff or student">
            <option value="staff">Staff</option>
            <option value="student">Student</option>
          </select>
          <input value={form.identifier} onChange={(e) => setForm({ ...form, identifier: e.target.value })} placeholder={form.kind === "staff" ? "name@university.edu" : "Matric number or email"} aria-label="Email or matric number" onKeyDown={(e) => e.key === "Enter" && add()} />
          <button className="btn primary" disabled={!form.identifier.trim()} onClick={() => add()}>
            Add to the pilot
          </button>
        </div>
        <label className="ta-check">
          <input type="checkbox" checked={form.all} onChange={(e) => setForm({ ...form, all: e.target.checked })} /> All closed tools
        </label>
        {!form.all && (
          <div className="ta-tools">
            {keys.map((k) => (
              <label key={k} className="ta-check">
                <input type="checkbox" checked={form.tools.includes(k)} onChange={(e) => setForm({ ...form, tools: e.target.checked ? [...form.tools, k] : form.tools.filter((x) => x !== k) })} /> {d.tools[k]}
              </label>
            ))}
          </div>
        )}
        {matches && (
          <div className="ta-matches">
            <b>More than one person matches. Choose one:</b>
            {matches.map((m) => (
              <button key={m.id} className="btn tiny" onClick={() => add(m.id)}>
                {m.name} · {m.label} · {m.institution}
              </button>
            ))}
          </div>
        )}
        {d.pilot?.length ? (
          <div className="ta-pilot">
            {d.pilot.map((p) => (
              <div key={p.id} className="ta-prow">
                <span className="ta-pname">
                  {p.label}
                  <small>
                    {p.person_kind === "staff" ? "Staff" : "Student"}
                    {p.institution ? ` · ${p.institution}` : ""}
                  </small>
                </span>
                <span className="ta-ptool">{p.tool_key === "*" ? "All closed tools" : d.tools[p.tool_key] || p.tool_key}</span>
                <button className="btn tiny" onClick={() => run(() => call(`/tool-pilot/${p.id}`, "DELETE"), "Removed from the pilot.")}>
                  Remove
                </button>
              </div>
            ))}
          </div>
        ) : (
          <p className="dash-sub" style={{ marginTop: 12 }}>No one is in the pilot yet.</p>
        )}
      </div>
      {err && <p className="dash-error">{err}</p>}
      {msg && <p className="dash-sub ta-ok">{msg}</p>}
    </div>
  );
}
