import { useEffect, useState, useCallback, useRef } from "react";
import { staffApi, getStoredStaff } from "../lib/staffApi.js";

const CHAT_POLL_MS = 4000;

function timeOnly(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Standing chat for a course's teaching staff (see DECISIONS.md "Staff
// chat channels: course chat") — distinct from ExamChat.jsx, which is
// scoped to one exam sitting rather than the course itself. Same
// polling shape (no WebSocket needed for a few people typing).
export default function CourseChat({ courseId }) {
  const staff = getStoredStaff();
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);

  const refresh = useCallback(() => {
    if (!courseId) return;
    staffApi
      .getCourseChat(courseId)
      .then(({ messages }) => setMessages(messages))
      .catch((err) => setError(err.message));
  }, [courseId]);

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
    if (!draft.trim() || !courseId) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await staffApi.postCourseChat(courseId, draft.trim());
      setMessages((prev) => [...prev, message]);
      setDraft("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="card builder-card">
      <span className="eyebrow">Course chat</span>
      <p className="dash-sub">
        Visible to this course's coordinator and every co-lecturer/co-invigilator — for anything that isn't tied to one
        specific exam sitting. Tagging <strong>@HOD</strong>, <strong>@Dean</strong>, <strong>@Registrar</strong> or{" "}
        <strong>@VC</strong> also forwards the message to them directly, if you have a real channel to that role — a
        "✓ forwarded" note appears under the message when it does.
      </p>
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
            {m.forwarded_mentions && m.forwarded_mentions.length > 0 && (
              <div className="dash-sub" style={{ fontSize: 11, marginTop: 2 }}>
                ✓ forwarded to {m.forwarded_mentions.map((f) => f.fullName).join(", ")}
              </div>
            )}
          </div>
        ))}
      </div>
      <form onSubmit={send} className="row">
        <input
          placeholder="Message this course's co-lecturers/co-invigilators…"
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
