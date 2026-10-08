import { useEffect, useRef, useState } from "react";
import { studentApi } from "../lib/studentApi.js";
import { playChime } from "../lib/chime.js";

// Student portal: reminders that have just come due show as an alert at the top
// with a bell sound. "Got it" hides one on this device. (Phones and laptops that
// allowed notifications also get a push notification, from the server.)
const KEY = "varsitor:dismissedReminders";
const readDismissed = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) || "[]"));
  } catch {
    return new Set();
  }
};

export default function ReminderAlerts() {
  const [items, setItems] = useState([]);
  const seen = useRef(null);

  useEffect(() => {
    let stop = false;
    function load() {
      studentApi
        .getDueReminders()
        .then(({ reminders }) => {
          if (stop) return;
          const dismissed = readDismissed();
          const fresh = (reminders || []).filter((r) => !dismissed.has(r.id));
          if (seen.current && fresh.some((r) => !seen.current.has(r.id))) playChime();
          seen.current = new Set(fresh.map((r) => r.id));
          setItems(fresh);
        })
        .catch(() => {});
    }
    load();
    const id = setInterval(load, 30000);
    return () => {
      stop = true;
      clearInterval(id);
    };
  }, []);

  function dismiss(id) {
    try {
      const d = readDismissed();
      d.add(id);
      localStorage.setItem(KEY, JSON.stringify([...d].slice(-100)));
    } catch {
      /* private mode: it just comes back on refresh */
    }
    setItems((prev) => prev.filter((r) => r.id !== id));
  }

  if (items.length === 0) return null;
  return (
    <div style={{ display: "grid", gap: 8, marginBottom: 12 }}>
      {items.map((r) => (
        <div key={r.id} className="notice-box" style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap" }}>
          <span aria-hidden="true" style={{ fontSize: 20 }}>🔔</span>
          <span style={{ flex: 1, minWidth: 200 }}>
            <strong>{r.code}</strong> — {r.message}
          </span>
          <button className="btn tiny" onClick={() => dismiss(r.id)}>Got it</button>
        </div>
      ))}
    </div>
  );
}
