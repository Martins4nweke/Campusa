import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import { studentMsgApi } from "../lib/studentMessagesApi.js";

// "Messages" button for the student portal header, with a small count of
// unread lecturer messages + new announcements. One light request every
// 45 s while the tab is visible.
export default function StudentMessagesLink() {
  const [n, setN] = useState(0);
  useEffect(() => {
    let stopped = false;
    const tick = () => {
      if (document.hidden) return;
      studentMsgApi
        .unread()
        .then((r) => {
          if (!stopped) setN((r.messages || 0) + (r.announcements || 0));
        })
        .catch(() => {});
    };
    tick();
    const id = setInterval(tick, 45000);
    return () => {
      stopped = true;
      clearInterval(id);
    };
  }, []);
  return (
    <Link className="btn" to="/student/messages" style={{ marginRight: 8, textDecoration: "none" }}>
      Messages
      {n > 0 && (
        <span style={{ marginLeft: 6, background: "var(--flag, #c0392b)", color: "#fff", borderRadius: 100, padding: "1px 7px", fontSize: 11 }}>
          {n}
        </span>
      )}
    </Link>
  );
}
