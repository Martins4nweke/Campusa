import { useCallback, useEffect, useRef, useState } from "react";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";
import { playChime } from "../lib/chime.js";

const CHAT_POLL_MS = 4000;

function timeOnly(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Invigilator side of the student↔invigilator chat for one specific
// sitting (see DECISIONS.md "Student-invigilator chat") — opened from a
// roster tile's "Chat" button or a chat_message alert's "Reply" button in
// StaffDashboard.jsx. Any coordinator or co-invigilator who can
// monitor this exam can open and reply here (server-enforced the same
// way as everything else in this file, via loadMonitorableExam) — not
// routed to one specific person, matching how "Watch live" already works.
export default function InvigilatorSessionChat({ sessionId }) {
  const staff = getStoredStaff();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);
  const seenRef = useRef(null); // ids already shown, so only a genuinely new message from someone else sounds the alert

  const refresh = useCallback(() => {
    if (!sessionId) return;
    staffApi
      .getSessionChat(sessionId)
      .then(({ messages }) => {
        const me = staff?.id;
        if (seenRef.current && messages.some((m) => (m.sender_kind === "student" || m.staff_id !== me) && !seenRef.current.has(m.id))) playChime();
        seenRef.current = new Set(messages.map((m) => m.id));
        setMessages(messages);
      })
      .catch((err) => setError(err.message));
  }, [sessionId]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, CHAT_POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  async function send(e) {
    e.preventDefault();
    if (!draft.trim() || !sessionId) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await staffApi.postSessionChat(sessionId, draft.trim());
      setMessages((prev) => [...prev, message]);
      setDraft("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div>
      {error && <div className="error-box">{error}</div>}
      <div
        ref={listRef}
        style={{
          maxHeight: 260,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          margin: "10px 0",
          padding: "4px 2px",
        }}
      >
        {messages.length === 0 && <p className="dash-sub">No messages yet.</p>}
        {messages.map((m) => (
          <div key={m.id} style={{ fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>
              {m.sender_kind === "staff"
                ? m.staff_id === staff?.id
                  ? "You"
                  : m.staff_name
                : "Student"}
            </span>{" "}
            <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{timeOnly(m.created_at)}</span>
            <div>{m.body}</div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="row">
        <input
          placeholder="Reply to the student…"
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          style={{ flex: 1 }}
          maxLength={2000}
        />
        <button className="btn primary" type="submit" disabled={sending || !draft.trim()}>
          {sending ? "Sending…" : "Send"}
        </button>
      </form>
    </div>
  );
}
