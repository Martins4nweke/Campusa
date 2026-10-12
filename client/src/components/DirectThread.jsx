import { useCallback, useEffect, useRef, useState } from "react";

function when(iso) {
  const d = new Date(iso);
  const time = d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  return d.toDateString() === new Date().toDateString() ? time : `${d.toLocaleDateString([], { day: "numeric", month: "short" })} ${time}`;
}

// One private conversation: message list, composer and (optionally) a
// Report button. Shared by the student page, the lecturer/HOD page and the
// institution admin's read-only view of a reported thread.
//
//   load()     -> Promise<{ messages, readOnly }>   (called now and on a timer)
//   send(text) -> Promise<{ message }>
//   report(reason) -> Promise              (omit to hide the Report button)
//   labelFor(message) -> "You" / the other person's name
//   canSend=false hides the composer (admin review)
export default function DirectThread({ threadId, title, subtitle, load, send, report, labelFor, canSend = true, myKind, pollMs = 5000 }) {
  const [messages, setMessages] = useState([]);
  const [readOnly, setReadOnly] = useState(false);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState("");
  const [error, setError] = useState(null);
  const [reporting, setReporting] = useState(false);
  const [reason, setReason] = useState("");
  const [reported, setReported] = useState(false);
  const listRef = useRef(null);
  const loadRef = useRef(load);
  loadRef.current = load;

  const refresh = useCallback((force) => {
    if (document.hidden && !force) return Promise.resolve();
    return loadRef
      .current()
      .then(({ messages: list, readOnly: ro }) => {
        // keep a just-sent message visible until the server list contains it
        // Only redraw when something actually changed, so the 5-second check never
        // re-renders the page (and delays the phone keyboard) while nothing is new.
        setMessages((prev) => {
          const merged = [
            ...list,
            ...prev.filter((m) => m.pending && !list.some((x) => x.sender_kind === m.sender_kind && x.body === m.body)),
          ];
          const same = merged.length === prev.length && merged.every((m, i) => m.id === prev[i].id && m.body === prev[i].body && !!m.pending === !!prev[i].pending);
          return same ? prev : merged;
        });
        setReadOnly(!!ro);
        setError(null);
      })
      .catch((err) => setError(err.message))
      .finally(() => setLoading(false));
  }, []);

  useEffect(() => {
    setMessages([]);
    setLoading(true);
    setDraft("");
    setError(null);
    setReporting(false);
    setReported(false);
    refresh(true);
    const id = setInterval(() => refresh(false), pollMs);
    return () => clearInterval(id);
  }, [threadId, pollMs, refresh]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages.length, threadId]);

  async function onSend(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || readOnly) return;
    setError(null);
    const tempId = `pending-${Date.now()}`;
    setMessages((prev) => [...prev, { id: tempId, sender_kind: myKind, body: text, created_at: new Date().toISOString(), pending: true }]);
    setDraft("");
    try {
      const { message } = await send(text);
      setMessages((prev) =>
        prev.some((m) => m.id === message.id) ? prev.filter((m) => m.id !== tempId) : prev.map((m) => (m.id === tempId ? message : m))
      );
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(text);
      setError(err.message);
    }
  }

  async function onReport(e) {
    e.preventDefault();
    try {
      await report(reason.trim());
      setReported(true);
      setReporting(false);
      setReason("");
    } catch (err) {
      setError(err.message);
    }
  }

  return (
    <div className="card builder-card">
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-start", gap: 10 }}>
        <div>
          <span className="eyebrow">{title}</span>
          {subtitle && <div className="dash-sub" style={{ marginTop: 2 }}>{subtitle}</div>}
        </div>
        {report && !reported && !reporting && messages.length > 0 && (
          <button className="btn" type="button" onClick={() => setReporting(true)} title="Tell the institution admin about a problem with this conversation">
            Report
          </button>
        )}
      </div>

      {reported && <p className="dash-sub" style={{ color: "var(--ok, #2e7d32)" }}>Thank you — the institution admin has been told.</p>}
      {reporting && (
        <form onSubmit={onReport} className="row" style={{ marginTop: 8 }}>
          <input placeholder="What is the problem? (a few words)" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={500} style={{ flex: 1 }} />
          <button className="btn primary" type="submit" disabled={reason.trim().length < 3}>Send report</button>
          <button className="btn" type="button" onClick={() => setReporting(false)}>Cancel</button>
        </form>
      )}

      {error && <div className="error-box" style={{ marginTop: 8 }}>{error}</div>}

      <div
        ref={listRef}
        style={{ maxHeight: 420, minHeight: 200, overflowY: "auto", display: "flex", flexDirection: "column", gap: 10, margin: "10px 0", padding: "4px 2px" }}
      >
        {loading && messages.length === 0 && <p className="dash-sub">Opening conversation…</p>}
        {!loading && messages.length === 0 && <p className="dash-sub">No messages yet — say hello.</p>}
        {messages.map((m) => (
          <div key={m.id} style={{ fontSize: 13, opacity: m.pending ? 0.6 : 1 }}>
            <span style={{ fontWeight: 600 }}>{labelFor(m)}</span>{" "}
            <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{when(m.created_at)}</span>
            <div style={{ whiteSpace: "pre-wrap", wordBreak: "break-word" }}>{m.body}</div>
          </div>
        ))}
      </div>

      {canSend && readOnly && (
        <p className="dash-sub">This conversation is read-only — you are no longer linked through a current course or department.</p>
      )}
      {canSend && !readOnly && (
        <form onSubmit={onSend} className="row dm-composer">
          <input placeholder="Write a message…" value={draft} onChange={(e) => setDraft(e.target.value)} style={{ flex: 1 }} maxLength={2000} enterKeyHint="send" autoComplete="off" />
          <button className="btn primary" type="submit" disabled={!draft.trim()}>Send</button>
        </form>
      )}
    </div>
  );
}
