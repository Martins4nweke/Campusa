import { useEffect, useRef, useState } from "react";

// Shared by LectureLive.jsx (lecturer) and LectureWatch.jsx (student) —
// both just hand it a message list (kept in sync by the WS 'lecture-chat'
// broadcast in the parent) and an onSend callback, so the two sides
// don't duplicate the same scroll-to-bottom/compose-box logic.
export default function LectureChat({ messages, onSend, disabled }) {
  const [draft, setDraft] = useState("");
  const listRef = useRef(null);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  function submit(e) {
    e.preventDefault();
    const body = draft.trim();
    if (!body || disabled) return;
    onSend(body);
    setDraft("");
  }

  return (
    <div className="lecture-chat">
      <div className="lecture-chat-list" ref={listRef}>
        {messages.length === 0 && <p className="dash-sub">No messages yet.</p>}
        {messages.map((m) => (
          <div key={m.id} className={`lecture-chat-msg ${m.sender_kind === "examiner" ? "from-lecturer" : ""}`}>
            <span className="lecture-chat-sender">{m.sender_name}</span>
            <span className="lecture-chat-body">{m.body}</span>
          </div>
        ))}
      </div>
      <form className="lecture-chat-compose" onSubmit={submit}>
        <input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder={disabled ? "Chat unavailable" : "Send a message…"}
          disabled={disabled}
        />
        <button className="btn primary" type="submit" disabled={disabled || !draft.trim()}>
          Send
        </button>
      </form>
    </div>
  );
}
