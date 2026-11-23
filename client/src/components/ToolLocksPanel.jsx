// Platform admin > Tools (2026-11-23): every tool is open to all Varsitor users unless turned off here.
import { useEffect, useState } from "react";
import { toolLocksApi } from "../lib/msiriApi.js";

export default function ToolLocksPanel() {
  const [d, setD] = useState(null);
  const load = () => toolLocksApi.admin().then(setD);
  useEffect(() => {
    load();
  }, []);
  if (!d) return <p className="dash-sub">Loading…</p>;
  if (d.error) return <p className="dash-error">{d.error}</p>;
  return (
    <div className="card builder-card">
      <span className="eyebrow">Tools for staff and students</span>
      <p className="dash-sub">All tools are open to every Varsitor user. Turn one off to hide it from everyone (its tile shows "Turned off by the platform admin" and its pages stop working). Changes take effect within a minute.</p>
      {Object.entries(d.tools).map(([k, label]) => {
        const off = !!d.locks[k];
        return (
          <div key={k} className="question-row">
            <span style={{ flex: 1 }}>{label}</span>
            <span className="dash-sub" style={{ marginBottom: 0, color: off ? "#a3461d" : undefined }}>
              {off ? "Turned off" : "On for everyone"}
            </span>
            <button className={"btn tiny" + (off ? " primary" : "")} onClick={async () => (await toolLocksApi.set(k, !off), load())}>
              {off ? "Turn on" : "Turn off"}
            </button>
          </div>
        );
      })}
    </div>
  );
}
