import { useEffect, useState, useCallback, useRef } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// The contact list is remembered between visits (per staff account), so the
// page shows it at once and refreshes it in the background.
let contactsCacheFor = null;
let contactsCache = [];
const CHAT_POLL_MS = 4000;
const CONTACTS_POLL_MS = 15000;

function timeOnly(iso) {
  return new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
}

// Institution-level staff direct messages (see DECISIONS.md "Staff chat
// channels: institution role DMs") — Registrar/VC <-> Dean/HOD/Accounts,
// Dean <-> HOD-in-their-faculty, Accounts <-> Accounts, always one-on-one
// (confirmed with Uchay — never a shared group channel). Who shows up in
// the contact list is entirely computed server-side from the staff's
// current role/position (see lib/staffDm.js) — a plain lecturer with none
// of those roles sees an empty list, same "self-serve, empty state
// handles it" shape as the HOD nav tab.
export default function StaffMessages() {
  const navigate = useNavigate();
  const staff = getStoredStaff();
  const [searchParams] = useSearchParams();

  const [contacts, setContacts] = useState(() => (contactsCacheFor === (staff?.id ?? null) ? contactsCache : []));
  const [contactId, setContactId] = useState(null);
  const [messages, setMessages] = useState([]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState(null);
  const listRef = useRef(null);

  const refreshContacts = useCallback(() => {
    staffApi
      .staffDmContacts()
      .then(({ contacts }) => { contactsCacheFor = staff?.id ?? null; contactsCache = contacts; setContacts(contacts); })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    if (!staff) {
      navigate("/staff/login");
      return;
    }
    refreshContacts();
    const id = setInterval(refreshContacts, CONTACTS_POLL_MS);
    return () => clearInterval(id);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    // Deep link from the notification bell (?contact=<staffId>) — see
    // DECISIONS.md "Notifications: cross-app unread bell". Depends on
    // searchParams (not just mount) so clicking a different DM
    // notification while already on this page still jumps to it.
    const deepLinkContact = searchParams.get("contact");
    if (deepLinkContact) setContactId(deepLinkContact);
  }, [searchParams]);

  const refreshMessages = useCallback(() => {
    if (!contactId) return;
    staffApi
      .getStaffDmMessages(contactId)
      .then(({ messages }) => setMessages((prev) => [...messages, ...prev.filter((m) => m.pending && !messages.some((x) => x.sender_id === m.sender_id && x.body === m.body))]))
      .catch((err) => setError(err.message));
  }, [contactId]);

  useEffect(() => {
    setMessages([]);
    if (!contactId) return;
    refreshMessages();
    const id = setInterval(refreshMessages, CHAT_POLL_MS);
    return () => clearInterval(id);
  }, [contactId, refreshMessages]);

  useEffect(() => {
    if (listRef.current) listRef.current.scrollTop = listRef.current.scrollHeight;
  }, [messages]);

  async function send(e) {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !contactId) return;
    setError(null);
    // Show the message at once; the server confirms it a moment later.
    const tempId = `pending-${Date.now()}`;
    setMessages((prev) => [
      ...prev,
      { id: tempId, body: text, created_at: new Date().toISOString(), sender_id: staff?.id, sender_name: staff?.fullName, pending: true },
    ]);
    setDraft("");
    try {
      const { message } = await staffApi.postStaffDmMessage(contactId, text);
      setMessages((prev) =>
        prev.some((m) => m.id === message.id)
          ? prev.filter((m) => m.id !== tempId)
          : prev.map((m) => (m.id === tempId ? message : m))
      );
      refreshContacts(); // clears this contact's unread dot once opened
    } catch (err) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId));
      setDraft(text);
      setError(err.message);
    }
  }

  const activeContact = contacts.find((c) => c.id === contactId) || (contactId ? { id: contactId, fullName: "this person", relationship: "loading" } : undefined);

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff?.institutionName}</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff?.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      <div className="builder-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <span className="eyebrow">Messages</span>
            <p className="dash-sub">Direct messages with the other institution roles you work with — Registrar/VC, Dean, HOD, or Accounts, depending on your own role(s).</p>
            <div className="exam-list">
              {contacts.length === 0 && (
                <p className="dash-sub">Nobody to message yet — this list is based on the institution roles you currently hold.</p>
              )}
              {contacts.map((c) => (
                <div key={c.id} className="exam-list-entry">
                  <div
                    className={`exam-list-item ${c.id === contactId ? "active" : ""}`}
                    onClick={() => setContactId(c.id)}
                  >
                    <span>
                      {c.unread && (
                        <span title="Unread message" style={{ color: "var(--flag, #c0392b)", fontSize: 10, marginRight: 4 }}>●</span>
                      )}
                      {c.fullName}
                    </span>
                    <span className="chip-plain draft">{c.relationship}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </aside>

        <main style={{ flex: 1 }}>
          {!activeContact ? (
            <div className="card builder-card">
              <p className="dash-sub">Pick someone from the list to see your conversation with them.</p>
            </div>
          ) : (
            <div className="card builder-card">
              <span className="eyebrow">{activeContact.fullName} · {activeContact.relationship}</span>
              <div
                ref={listRef}
                style={{
                  maxHeight: 420,
                  minHeight: 200,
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
                      {m.sender_id === staff?.id ? "You" : m.sender_name}
                    </span>{" "}
                    <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{timeOnly(m.created_at)}</span>
                    <div>{m.body}</div>
                  </div>
                ))}
              </div>
              <form onSubmit={send} className="row">
                <input
                  placeholder={`Message ${activeContact.fullName}…`}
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
          )}
        </main>
      </div>
    </div>
  );
}
