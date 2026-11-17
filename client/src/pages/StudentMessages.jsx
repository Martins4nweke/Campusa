import { useCallback, useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StudentNav from "../components/StudentNav.jsx"; // student side menu (2026-11-17)
import DirectThread from "../components/DirectThread.jsx";
import AnnouncementCard from "../components/AnnouncementCard.jsx";
import { getStoredStudent, clearStudentSession } from "../lib/studentApi.js";
import { studentMsgApi } from "../lib/studentMessagesApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

const CONTACTS_POLL_MS = 20000;

// True on a phone-sized screen, where the contact list and the conversation
// stack in one column.
function usePhone() {
  const q = "(max-width: 800px)";
  const [phone, setPhone] = useState(() => typeof window !== "undefined" && !!window.matchMedia && window.matchMedia(q).matches);
  useEffect(() => {
    if (!window.matchMedia) return undefined;
    const m = window.matchMedia(q);
    const on = () => setPhone(m.matches);
    on();
    m.addEventListener ? m.addEventListener("change", on) : m.addListener(on);
    return () => (m.removeEventListener ? m.removeEventListener("change", on) : m.removeListener(on));
  }, []);
  return phone;
}

function ago(iso) {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.round(mins / 60)}h`;
  return `${Math.round(mins / 1440)}d`;
}

// A student's private messages with the lecturers of their current
// courses and their department's HOD, plus course announcements.
export default function StudentMessages() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const student = getStoredStudent();
  const [tab, setTab] = useState("messages");
  const [contacts, setContacts] = useState([]);
  const [loadedContacts, setLoadedContacts] = useState(false);
  const [activeId, setActiveId] = useState(params.get("staff") || null);
  const [announcements, setAnnouncements] = useState(null);
  const [lastReadAt, setLastReadAt] = useState(null);
  const [error, setError] = useState(null);
  const phone = usePhone();

  useEffect(() => {
    if (!student) navigate("/student/login");
  }, [student, navigate]);

  const refreshContacts = useCallback(() => {
    if (document.hidden) return;
    studentMsgApi
      .contacts()
      .then(({ contacts: list }) => {
        setContacts(list);
        setLoadedContacts(true);
      })
      .catch((err) => setError(err.message));
  }, []);

  useEffect(() => {
    refreshContacts();
    const id = setInterval(refreshContacts, CONTACTS_POLL_MS);
    return () => clearInterval(id);
  }, [refreshContacts]);

  useEffect(() => {
    if (tab !== "announcements") return;
    studentMsgApi
      .announcements()
      .then(({ announcements: list, lastReadAt: lr }) => {
        setAnnouncements(list);
        setLastReadAt(lr);
      })
      .catch((err) => setError(err.message));
  }, [tab]);

  function signOut() {
    clearStudentSession();
    navigate("/student/login");
  }

  if (!student) return null;

  const sorted = [...contacts].sort((a, b) => {
    if (!!b.lastAt - !!a.lastAt) return !!b.lastAt - !!a.lastAt;
    if (a.lastAt && b.lastAt) return new Date(b.lastAt) - new Date(a.lastAt);
    return (a.kind === "hod" ? -1 : 0) - (b.kind === "hod" ? -1 : 0);
  });
  const active = contacts.find((c) => c.id === activeId);

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{student.institutionName}</span>
          <span className="dash-exam-name mono">{student.fullName} · {student.matricNumber}</span>
        </div>
        <StudentNav />
        <div className="dash-header-right">
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      <div className="builder-body">
        <aside className="builder-sidebar" style={phone && tab === "messages" && activeId ? { display: "none" } : undefined}>
          <div className="card builder-card">
            <div className="row" style={{ gap: 6, marginBottom: 8 }}>
              <button className={`btn ${tab === "messages" ? "primary" : ""}`} onClick={() => setTab("messages")}>Messages</button>
              <button className={`btn ${tab === "announcements" ? "primary" : ""}`} onClick={() => setTab("announcements")}>Announcements</button>
            </div>
            {tab === "messages" && (
              <>
                <p className="dash-sub">Your lecturers and your HOD. Messages are private between you and them; the institution can review a conversation if it is reported.</p>
                <div className="exam-list">
                  {!loadedContacts && <p className="dash-sub">Loading…</p>}
                  {loadedContacts && sorted.length === 0 && (
                    <p className="dash-sub">Nobody to message yet — your lecturers appear here once you are registered on their courses.</p>
                  )}
                  {sorted.map((c) => (
                    <div key={c.id} className="exam-list-entry">
                      <div className={`exam-list-item ${c.id === activeId ? "active" : ""}`} onClick={() => { setActiveId(c.id); if (phone) window.scrollTo(0, 0); }}>
                        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          <span>
                            {c.unread && <span title="Unread" style={{ color: "var(--flag, #c0392b)", fontSize: 10, marginRight: 4 }}>●</span>}
                            {c.fullName}
                          </span>
                          {c.lastMessage && (
                            <span className="dash-sub" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 190 }}>
                              {c.lastMessage}
                            </span>
                          )}
                        </span>
                        <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 2 }}>
                          <span className="chip-plain draft">{c.relationship}</span>
                          {c.lastAt && <span className="mono" style={{ fontSize: 10, color: "var(--ink-soft)" }}>{ago(c.lastAt)}</span>}
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        </aside>

        <main style={{ flex: 1 }}>
          {tab === "announcements" ? (
            <div className="card builder-card">
              <span className="eyebrow">Announcements</span>
              <p className="dash-sub">From your lecturers, your HOD, your Dean and the university.</p>
              {announcements === null && <p className="dash-sub">Loading…</p>}
              {announcements && announcements.length === 0 && <p className="dash-sub">No announcements yet.</p>}
              <div className="ann-list">
                {(announcements || []).map((a) => (
                  <AnnouncementCard key={a.id} a={a} isNew={!lastReadAt || new Date(a.created_at) > new Date(lastReadAt)} />
                ))}
              </div>
            </div>
          ) : !activeId ? (
            <div className="card builder-card">
              <p className="dash-sub">Pick a lecturer or your HOD from the list to open your conversation.</p>
            </div>
          ) : (
            <>
            {phone && (
              <button className="btn" type="button" style={{ marginBottom: 10 }} onClick={() => setActiveId(null)}>← Back to lecturers</button>
            )}
            <DirectThread
              threadId={activeId}
              myKind="student"
              title={active ? `${active.fullName} · ${active.relationship}` : "Conversation"}
              load={() => studentMsgApi.thread(activeId)}
              send={(text) => studentMsgApi.send(activeId, text).then((r) => { refreshContacts(); return r; })}
              report={(reason) => studentMsgApi.report(activeId, reason)}
              labelFor={(m) => (m.sender_kind === "student" ? "You" : active?.fullName || "Lecturer")}
            />
            </>
          )}
        </main>
      </div>
    </div>
  );
}
