import { useEffect, useState, useCallback, useRef } from "react";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";
import { playChime } from "../lib/chime.js";

const CHAT_POLL_MS = 4000;

function timeOnly(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Co-invigilator chat for one exam sitting (see DECISIONS.md). Polled
// on the same kind of interval as the roster/events feeds next to it —
// no WebSocket channel needed for two-or-three people typing during an
// exam to feel responsive enough.
export default function ExamChat({ examId }) {
  const staff = getStoredStaff();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);
  const seenRef = useRef(null); // ids already shown, so only a genuinely new message from someone else sounds the alert

  const refresh = useCallback(() => {
    if (!examId) return;
    staffApi
      .getChatMessages(examId)
      .then(({ messages }) => {
        const me = staff?.id;
        if (seenRef.current && messages.some((m) => m.staff_id !== me && !seenRef.current.has(m.id))) playChime();
        seenRef.current = new Set(messages.map((m) => m.id));
        setMessages(messages);
      })
      .catch((err) => setError(err.message));
  }, [examId]);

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
    if (!draft.trim() || !examId) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await staffApi.postChatMessage(examId, draft.trim());
      setMessages((prev) => [...prev, message]);
      setDraft("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card builder-card" style={{ marginTop: 16 }}>
      <span className="eyebrow">Co-invigilator chat</span>
      <p className="dash-sub">Visible to this course's coordinator and anyone they've added as a co-invigilator.</p>
      {error && <div className="error-box">{error}</div>}
      <div
        ref={listRef}
        style={{
          maxHeight: 220,
          overflowY: "auto",
          display: "flex",
          flexDirection: "column",
          gap: 8,
          margin: "10px 0",
          padding: "4px 2px",
        }}
      >
        {messages.length === 0 && <p className="dash-sub">No messages yet — say hello.</p>}
        {messages.map((m) => (
          <div key={m.id} style={{ fontSize: 13 }}>
            <span style={{ fontWeight: 600 }}>
              {m.staff_id === staff?.id ? "You" : m.staff_name}
            </span>{" "}
            <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{timeOnly(m.created_at)}</span>
            <div>{m.body}</div>
          </div>
        ))}
      </div>
      <form onSubmit={send} className="row">
        <input
          placeholder="Message the other invigilators…"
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
