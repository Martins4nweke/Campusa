import { useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
const sm = { fontSize: 12.5 };
const big = { fontSize: 26, fontWeight: 700, lineHeight: 1.1 };
const box = { padding: "10px 14px", border: "1px solid var(--border)", borderRadius: 8, minWidth: 130 };

// Platform admin: how many free Ossevia trials are running (2026-11-10, stage 92). Read only.
export default function TrialsCard() {
  const [d, setD] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    let dead = false;
    fetch(`${BASE}/platform-admin/trials`, { headers: { Authorization: `Bearer ${getToken()}` } })
      .then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(j.error || `Request failed (${r.status})`);
        if (!dead) setD(j);
      })
      .catch((e) => !dead && setError(e.message));
    return () => { dead = true; };
  }, []);

  const running = d ? d.running.students + d.running.lecturers : 0;
  const Tile = ({ n, label, note }) => (
    <div style={box}>
      <div style={big}>{n}</div>
      <div style={{ ...sm, fontWeight: 600 }}>{label}</div>
      {note && <div className="dash-sub" style={{ fontSize: 11.5, margin: 0 }}>{note}</div>}
    </div>
  );
  return (
    <section className="card" style={{ padding: 16, ...sm }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Free trials of Ossevia</h3>
      <p className="dash-sub" style={{ margin: "0 0 10px", ...sm }}>
        People on their one-time free trial of the 3D lab. Varsitor itself has no free trial, so this is the only trial count.
      </p>
      {error && <p className="error-box" style={sm}>{error}</p>}
      {!d && !error && <p className="dash-sub" style={sm}>Loading…</p>}
      {d && (
        <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
          <Tile n={running} label="Running now" note={`${d.running.students} students, ${d.running.lecturers} lecturers`} />
          <Tile n={d.endingSoon} label="End within 3 days" />
          <Tile n={d.paused} label="Paused" note="Covered by an institution for now" />
          <Tile n={d.startedLast7Days} label="Started in the last 7 days" />
          <Tile n={d.ended} label="Ended" note={`${d.endedAndPaid} of them now have a paid or granted plan`} />
        </div>
      )}
    </section>
  );
}
