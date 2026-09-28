import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api.js";

const CHAT_POLL_MS = 5000;
const SEEN_KEY_PREFIX = "varsitor:chatSeen:";

function timeOnly(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Student side of the student↔invigilator chat for this one exam sitting
// (see DECISIONS.md "Student-invigilator chat") — separate from the
// gaze/voice/etc. "Your flags" list right above it (MyFlags.jsx); this is
// a two-way conversation, not a log of what was detected. Collapsed by
// default (an unread badge shows when there's something new) so it
// doesn't compete for space with the actual exam questions.
export default function StudentSessionChat({ sessionId }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const [toast, setToast] = useState(null); // the invigilator message currently being announced, or null
  const listRef = useRef(null);
  const cardRef = useRef(null);
  const seenKey = SEEN_KEY_PREFIX + sessionId;
  const openRef = useRef(open);
  openRef.current = open;
  // Last message id seen from a PREVIOUS poll — distinct from the
  // sessionStorage "seen" timestamp above, which only drives the badge
  // count. This is what tells the toast "this specific message is new
  // since last poll," not "unread since the panel was last opened" (those
  // aren't the same thing: e.g. the panel could have never been opened
  // yet at all). Starts null so the very first load — which may already
  // contain old messages from earlier in the exam — never toasts.
  const lastSeenIdRef = useRef(null);

  const refresh = useCallback(() => {
    api
      .getSessionChat(sessionId)
      .then(({ messages }) => {
        setMessages(messages);
        const latest = messages[messages.length - 1];
        if (
          latest &&
          lastSeenIdRef.current !== null &&
          latest.id !== lastSeenIdRef.current &&
          latest.sender_kind === "staff" &&
          !openRef.current
        ) {
          setToast(latest);
        }
        if (latest) lastSeenIdRef.current = latest.id;
      })
      .catch(() => {});
  }, [sessionId]);

  // Auto-dismiss the toast after a few seconds — it's a heads-up, not
  // something that should sit on screen forever if the student is mid-
  // question and doesn't click it right away. The unread badge (below)
  // is the persistent signal; this is just what gets their attention.
  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 8000);
    return () => clearTimeout(id);
  }, [toast]);

  useEffect(() => {
    refresh();
    const id = setInterval(refresh, CHAT_POLL_MS);
    return () => clearInterval(id);
  }, [refresh]);

  useEffect(() => {
    if (open && listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages, open]);

  // Unread badge: newest message's timestamp vs. the last time this
  // student actually opened the panel, kept in sessionStorage (per-tab,
  // not a server round trip for something this minor — see MyFlags for
  // the more important, server-backed kind of "did something new happen").
  useEffect(() => {
    if (open && messages.length) {
      try {
        sessionStorage.setItem(seenKey, messages[messages.length - 1].created_at);
      } catch {
        // storage unavailable — unread badge just won't persist, not fatal
      }
    }
  }, [open, messages, seenKey]);

  let unread = 0;
  try {
    const lastSeen = sessionStorage.getItem(seenKey);
    unread = messages.filter((m) => m.sender_kind === "staff" && (!lastSeen || m.created_at > lastSeen)).length;
  } catch {
    // storage unavailable — badge just stays at 0
  }

  async function send(e) {
    e.preventDefault();
    if (!draft.trim()) return;
    setSending(true);
    setError(null);
    try {
      const { message } = await api.postSessionChat(sessionId, draft.trim());
      setMessages((prev) => [...prev, message]);
      setDraft("");
    } catch (err) {
      setError(err.message);
    } finally {
      setSending(false);
    }
  }

  return (
    <div ref={cardRef} className="card builder-card student-chat" style={{ marginTop: 12 }}>
      {toast && (
        <div
          className="chat-toast"
          role="alert"
          onClick={() => {
            setToast(null);
            setOpen(true);
            // The chat button/panel can be scrolled well out of view once
            // "Your flags" has a long list above it (see DECISIONS.md
            // "Chat notification moved to top-right") — scrolling it into
            // view is what actually makes clicking this toast useful,
            // not just opening the panel somewhere off-screen.
            cardRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" });
          }}
        >
          <strong>{toast.staff_name || "Invigilator"}:</strong> {toast.body}
        </div>
      )}
      <button
        type="button"
        className="btn"
        style={{ width: "100%", justifyContent: "space-between", display: "flex" }}
        onClick={() => setOpen((v) => !v)}
      >
        <span>Message your invigilator</span>
        {!open && unread > 0 && (
          <span
            style={{
              background: "var(--flag)",
              color: "#fff",
              borderRadius: 999,
              fontSize: 11,
              fontWeight: 700,
              padding: "1px 7px",
            }}
          >
            {unread}
          </span>
        )}
      </button>
      {open && (
        <>
          <p className="dash-sub" style={{ marginTop: 8 }}>
            Visible to whoever's monitoring this exam right now — not for exam-content questions,
            but use it for anything else (device trouble, a mistake in a question, needing a break).
          </p>
          {error && <div className="error-box">{error}</div>}
          <div
            ref={listRef}
            style={{
              maxHeight: 180,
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
                  {m.sender_kind === "student" ? "You" : m.staff_name || "Invigilator"}
                </span>{" "}
                <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>
                  {timeOnly(m.created_at)}
                </span>
                <div>{m.body}</div>
              </div>
            ))}
          </div>
          <form onSubmit={send} className="row">
            <input
              placeholder="Type a message…"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              style={{ flex: 1 }}
              maxLength={2000}
            />
            <button className="btn primary" type="submit" disabled={sending || !draft.trim()}>
              {sending ? "Sending…" : "Send"}
            </button>
          </form>
        </>
      )}
    </div>
  );
}
