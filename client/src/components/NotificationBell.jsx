import { useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";
import { playChime } from "../lib/chime.js";

// Cross-app unread notifications (see DECISIONS.md "Notifications:
// cross-app unread bell") — one bell, shown in StaffNav so it appears on
// every staff dashboard, rather than only ever finding out about a new
// message while already sitting on that one page's own inline unread
// dot. Backed by GET /staff/notifications (routes/staff.js), which
// aggregates staff DMs, course chat, exam chat, exam-session chat, and
// lecture chat into one list.
//
// Polled rather than pushed (confirmed with Uchay — it should appear
// without the staff having to refresh) — every other "live" surface in
// this app (chat itself, the monitoring roster, the alert feed) already
// works this way, so this stays consistent with that rather than being
// the one WebSocket-pushed exception.
const POLL_MS = 8000;

// Remembered between pages (each page mounts a fresh bell), per staff account,
// so the bell shows the last known list at once instead of starting empty.
let cachedFor = null;
let cachedNotifications = [];
let cachedAt = 0;

function timeAgo(iso) {
  const seconds = Math.floor((Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 60) return "just now";
  const minutes = Math.floor(seconds / 60);
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.floor(hours / 24);
  return `${days}d ago`;
}

const TYPE_LABELS = {
  dm: "Message",
  student_dm: "Student message",
  announcement: "Announcement",
  course: "Course chat",
  exam: "Exam chat",
  session: "Student chat",
  break: "Break request",
  lecture: "Lecture chat",
  official_transcript: "Transcript request",
  academic_verification: "Verification request",
  reminder: "Reminder",
  department_document: "Department file",
  staff_activity: "Staff activity",
};

// A reminder leaves the bell once it has been opened (remembered on this device).
const DISMISS_KEY = "varsitor:dismissedReminders";
const dismissedReminders = () => {
  try {
    return new Set(JSON.parse(localStorage.getItem(DISMISS_KEY) || "[]"));
  } catch {
    return new Set();
  }
};
// Reminders, new department files and staff activity (lectures, exams for HODs/Deans) leave the bell once
// opened (remembered on this device).
const leavesWhenOpened = (n) => n.type === "reminder" || n.type === "department_document" || n.type === "staff_activity";
const keepVisible = (list) => {
  const d = dismissedReminders();
  return (list || []).filter((n) => !(leavesWhenOpened(n) && d.has(n.key)));
};
let chimedStamps = null; // key -> time of its latest item, so a newer message in the same chat chimes again

export default function NotificationBell() {
  const navigate = useNavigate();
  const [notifications, setNotifications] = useState(() => (cachedFor === (getStoredStaff()?.id ?? null) ? cachedNotifications : []));
  const [open, setOpen] = useState(false);
  const boxRef = useRef(null);

  useEffect(() => {
    let cancelled = false;
    function refresh() {
      staffApi
        .getNotifications()
        .then(({ notifications }) => {
          cachedFor = getStoredStaff()?.id ?? null;
          cachedNotifications = keepVisible(notifications);
          cachedAt = Date.now();
          const chimeable = cachedNotifications.filter((n) => leavesWhenOpened(n) || n.type === "session" || n.type === "break");
          const stamps = new Map(chimeable.map((n) => [n.key, String(n.at || "")]));
          if (chimedStamps && chimeable.some((n) => chimedStamps.get(n.key) !== String(n.at || ""))) playChime();
          chimedStamps = stamps;
          if (!cancelled) setNotifications(cachedNotifications);
        })
        .catch(() => {
          // A failed poll (e.g. a stale/expired session) just leaves the
          // last-known badge in place rather than erroring the whole
          // dashboard — this is a background convenience, not core
          // functionality.
        });
    }
    if (cachedFor !== (getStoredStaff()?.id ?? null) || Date.now() - cachedAt > POLL_MS / 2) refresh();
    const id = setInterval(refresh, POLL_MS);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, []);

  useEffect(() => {
    if (!open) return;
    function onClickOutside(e) {
      if (boxRef.current && !boxRef.current.contains(e.target)) setOpen(false);
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [open]);

  function openNotification(n) {
    setOpen(false);
    if (leavesWhenOpened(n)) {
      try {
        const d = dismissedReminders();
        d.add(n.key);
        localStorage.setItem(DISMISS_KEY, JSON.stringify([...d].slice(-300)));
      } catch {
        /* ignore */
      }
      setNotifications((prev) => prev.filter((x) => x.key !== n.key));
    }
    navigate(n.link);
  }

  const count = notifications.length;

  return (
    <div ref={boxRef} style={{ position: "relative" }}>
      <button
        className="btn tiny"
        onClick={() => setOpen((v) => !v)}
        title="Unread messages"
        style={{ position: "relative", padding: "6px 10px" }}
      >
        🔔
        {count > 0 && (
          <span
            style={{
              position: "absolute",
              top: -4,
              right: -4,
              background: "var(--danger, #c0392b)",
              color: "#fff",
              borderRadius: 100,
              fontSize: 10,
              fontWeight: 700,
              lineHeight: 1,
              padding: "3px 5px",
              minWidth: 15,
              textAlign: "center",
            }}
          >
            {count > 9 ? "9+" : count}
          </span>
        )}
      </button>

      {open && (
        <div
          className="card"
          style={{
            position: "absolute",
            top: "calc(100% + 8px)",
            right: 0,
            width: 320,
            maxHeight: 420,
            overflowY: "auto",
            zIndex: 50,
            padding: 8,
          }}
        >
          {count === 0 ? (
            <p className="dash-sub" style={{ margin: 6 }}>
              Nothing unread.
            </p>
          ) : (
            notifications.map((n) => (
              <button
                key={n.key}
                onClick={() => openNotification(n)}
                style={{
                  display: "block",
                  width: "100%",
                  textAlign: "left",
                  background: "none",
                  border: "none",
                  borderBottom: "1px solid var(--border)",
                  padding: "8px 6px",
                  cursor: "pointer",
                  color: "var(--ink)",
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                  <span style={{ fontWeight: 600, fontSize: 12.5 }}>{n.title}</span>
                  <span className="dash-sub" style={{ margin: 0, fontSize: 10.5, whiteSpace: "nowrap" }}>
                    {timeAgo(n.at)}
                  </span>
                </div>
                <div className="dash-sub" style={{ margin: "3px 0 0", fontSize: 11 }}>
                  {TYPE_LABELS[n.type] || "Message"} · {n.preview.length > 80 ? `${n.preview.slice(0, 80)}…` : n.preview}
                </div>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  );
}
