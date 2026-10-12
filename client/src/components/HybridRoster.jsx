import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";

async function call(path, body) {
  const res = await fetch(`${BASE}${path}`, {
    method: body ? "POST" : "GET",
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Lecturer tool for hybrid classes: tick the students who are sitting in the
// classroom (they are counted present for the whole lecture). Students can also
// choose "I'm in the classroom" themselves when they join. Nothing here touches
// the live video; a problem only shows a message in this box.
export default function HybridRoster({ lectureId }) {
  const [open, setOpen] = useState(false);
  const [students, setStudents] = useState(null);
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(() => {
    call(`/staff/lectures/${lectureId}/hybrid/roster`)
      .then(({ students: list }) => {
        setStudents(list);
        setError(null);
      })
      .catch((err) => setError(err.message));
  }, [lectureId]);

  useEffect(() => {
    if (!open) return undefined;
    load();
    const id = setInterval(load, 15000);
    return () => clearInterval(id);
  }, [open, load]);

  async function mark(s) {
    setBusy(s.matricNumber);
    try {
      await call(`/staff/lectures/${lectureId}/hybrid/mark`, { matricNumber: s.matricNumber });
      setStudents((prev) => (prev || []).map((x) => (x.matricNumber === s.matricNumber ? { ...x, status: "in_room" } : x)));
    } catch (err) {
      setError(err.message);
    } finally {
      setBusy(null);
    }
  }

  const list = students || [];
  const inRoom = list.filter((s) => s.status === "in_room").length;
  const online = list.filter((s) => s.status === "online").length;
  const q = query.trim().toLowerCase();
  const shown = list.filter((s) => !q || s.fullName.toLowerCase().includes(q) || s.matricNumber.toLowerCase().includes(q)).slice(0, 60);

  return (
    <div style={{ marginTop: 8 }}>
      <button className="btn" style={{ padding: "5px 10px", fontSize: 12 }} onClick={() => setOpen((v) => !v)}>
        {open ? "Hide classroom list" : "Mark students in the classroom"}
      </button>
      {open && (
        <div style={{ marginTop: 8 }}>
          <div style={{ color: "var(--ink-soft)", fontSize: 12 }}>
            In the classroom: {inRoom} · Online: {online} · Roster: {list.length}
          </div>
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name or matric number"
            style={{ width: "100%", marginTop: 6, boxSizing: "border-box" }}
          />
          {error && <div className="error-box" style={{ marginTop: 6 }}>{error}</div>}
          {students === null && !error && <p style={{ margin: "6px 0 0", color: "var(--ink-soft)" }}>Loading...</p>}
          {shown.map((s) => (
            <div
              key={s.matricNumber}
              style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, marginTop: 4, padding: "4px 6px", borderRadius: 6, background: "var(--surface-2)" }}
            >
              <span style={{ minWidth: 0, wordBreak: "break-word", fontSize: 12 }}>
                {s.fullName}
                <span style={{ display: "block", color: "var(--ink-soft)", fontSize: 11 }}>{s.matricNumber}</span>
              </span>
              {s.status === "in_room" ? (
                <span style={{ fontSize: 11, fontWeight: 600, whiteSpace: "nowrap" }}>In classroom</span>
              ) : (
                <button className="btn" style={{ padding: "3px 8px", fontSize: 11, whiteSpace: "nowrap" }} disabled={busy === s.matricNumber} onClick={() => mark(s)}>
                  {s.status === "online" ? "Online - mark in room" : "Mark in room"}
                </button>
              )}
            </div>
          ))}
          {list.length > shown.length && <p style={{ margin: "6px 0 0", color: "var(--ink-soft)", fontSize: 11 }}>Showing the first {shown.length}. Search to find others.</p>}
        </div>
      )}
    </div>
  );
}
