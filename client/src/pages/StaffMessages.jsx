import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import Brand from "../components/Brand.jsx";
import StaffNav from "../components/StaffNav.jsx";
import DirectThread from "../components/DirectThread.jsx";
import { staffApi, getStoredStaff, clearSession } from "../lib/staffApi.js";
import { staffStudentMsgApi } from "../lib/studentMessagesApi.js";
import "./StaffDashboard.css";
import "./ExamBuilder.css";

// One Messages page for staff (2026-10-04, Uchay: "put all messages in one
// channel"). The inbox holds both kinds of private conversation:
//   - colleagues: institution-role direct messages (Registrar/VC, Dean,
//     HOD, Accounts - who appears is decided by lib/staffDm.js), and
//   - students: lecturers with students on their courses, HODs with their
//     department's students (lib/studentMessages.js).
// Same look as the student messages page. Old links to
// /staff/student-messages land here.

const INBOX_POLL_MS = 15000;

function ago(iso) {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.round(mins / 60)}h`;
  return `${Math.round(mins / 1440)}d`;
}

const keyOf = (c) => `${c.kind}:${c.id}`;

export default function StaffMessages() {
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const staff = getStoredStaff();
  const [tab, setTab] = useState("inbox");
  const [filter, setFilter] = useState("all"); // all | staff | student
  const [colleagues, setColleagues] = useState([]);
  const [studentThreads, setStudentThreads] = useState([]);
  const [platformThread, setPlatformThread] = useState(null); // institution admins only: { lastMessage, lastAt, unread }
  const [loaded, setLoaded] = useState({ staff: false, student: false });
  const [active, setActive] = useState(null); // { kind: "staff" | "student", id, fullName, sub }
  const [query, setQuery] = useState("");
  const [studentResults, setStudentResults] = useState(null);
  const [staffSearchResults, setStaffSearchResults] = useState([]); // institution admin: any staff member
  const [error, setError] = useState(null);

  // reported conversations (institution admin)
  const [reports, setReports] = useState([]);
  const [viewReport, setViewReport] = useState(null);

  useEffect(() => {
    if (!staff) navigate("/staff/login");
  }, [staff, navigate]);

  const refreshInbox = useCallback(() => {
    if (document.hidden) return;
    staffApi
      .staffDmContacts()
      .then(({ contacts }) => {
        setColleagues(contacts || []);
        setLoaded((l) => ({ ...l, staff: true }));
      })
      .catch((err) => setError(err.message));
    staffStudentMsgApi
      .inbox()
      .then(({ threads }) => {
        setStudentThreads(threads || []);
        setLoaded((l) => ({ ...l, student: true }));
      })
      .catch((err) => setError(err.message));
    // Institution admins also have a thread with the platform admin.
    if (getStoredStaff()?.isInstitutionCoordinator) {
      staffApi.platformMsgSummary().then((s) => setPlatformThread(s)).catch(() => {});
    }
  }, []);

  useEffect(() => {
    refreshInbox();
    const id = setInterval(refreshInbox, INBOX_POLL_MS);
    return () => clearInterval(id);
  }, [refreshInbox]);

  // Opening a conversation marks it read on the server; refresh the
  // inbox a moment later so its unread dot clears straight away.
  const activeKey = active ? keyOf(active) : null;
  useEffect(() => {
    if (!activeKey) return undefined;
    const t = setTimeout(refreshInbox, 1200);
    return () => clearTimeout(t);
  }, [activeKey, refreshInbox]);

  // Everyone with a conversation, newest first.
  const conversations = useMemo(() => {
    const list = [
      ...colleagues
        .filter((c) => c.lastAt)
        .map((c) => ({ kind: "staff", id: c.id, fullName: c.fullName, sub: c.relationship, lastMessage: c.lastMessage, lastAt: c.lastAt, unread: c.unread })),
      ...(platformThread && platformThread.lastAt
        ? [{ kind: "platform", id: "platform", fullName: "Platform admin", sub: "Varsitor", lastMessage: platformThread.lastMessage, lastAt: platformThread.lastAt, unread: platformThread.unread }]
        : []),
      ...studentThreads.map((t) => ({
        kind: "student",
        id: t.studentId,
        fullName: t.fullName,
        sub: t.matric,
        lastMessage: t.lastMessage,
        lastAt: t.lastAt,
        unread: t.unread,
      })),
    ];
    return list.sort((a, b) => new Date(b.lastAt) - new Date(a.lastAt));
  }, [colleagues, studentThreads, platformThread]);

  const shown = conversations.filter((c) => filter === "all" || c.kind === filter);
  const unreadBy = (kind) => conversations.filter((c) => c.unread && (!kind || c.kind === kind)).length;

  // Deep links from the bell: ?contact=<staffId> (colleague) or
  // ?student=<studentId>.
  const contactLink = params.get("contact");
  const studentLink = params.get("student");
  const platformLink = params.get("platform");
  useEffect(() => {
    if (platformLink && getStoredStaff()?.isInstitutionCoordinator) {
      setActive({ kind: "platform", id: "platform", fullName: "Platform admin", sub: "Varsitor" });
      setTab("inbox");
    }
  }, [platformLink]);
  useEffect(() => {
    if (contactLink) {
      const c = colleagues.find((x) => x.id === contactLink);
      setActive({ kind: "staff", id: contactLink, fullName: c?.fullName || "Colleague", sub: c?.relationship || "" });
      setTab("inbox");
    }
  }, [contactLink, colleagues]);
  useEffect(() => {
    if (studentLink) {
      const t = studentThreads.find((x) => x.studentId === studentLink);
      if (t) setActive({ kind: "student", id: t.studentId, fullName: t.fullName, sub: t.matric });
      else setActive((a) => (a && a.kind === "student" && a.id === studentLink ? a : { kind: "student", id: studentLink, fullName: "Student", sub: "" }));
      setTab("inbox");
    }
  }, [studentLink, studentThreads]);

  // Student search (debounced) for "New message".
  useEffect(() => {
    if (tab !== "new") return undefined;
    setStudentResults(null);
    const id = setTimeout(() => {
      staffStudentMsgApi
        .students(query)
        .then(({ students }) => setStudentResults(students))
        .catch((err) => setError(err.message));
      if (staff?.isInstitutionCoordinator) {
        staffApi
          .searchStaffDm(query)
          .then(({ staff: found }) => setStaffSearchResults(found || []))
          .catch((err) => setError(err.message));
      }
    }, 350);
    return () => clearTimeout(id);
  }, [tab, query]);

  useEffect(() => {
    if (tab !== "reports" || !staff?.isInstitutionCoordinator) return;
    staffStudentMsgApi.reports().then(({ reports: list }) => setReports(list)).catch((err) => setError(err.message));
  }, [tab, staff?.isInstitutionCoordinator]);

  const q = query.trim().toLowerCase();
  const colleagueResults = (() => {
    const own = colleagues.filter((c) => !q || c.fullName.toLowerCase().includes(q) || (c.relationship || "").toLowerCase().includes(q));
    if (!staff?.isInstitutionCoordinator) return own;
    const seen = new Set(own.map((c) => c.id));
    return [...own, ...staffSearchResults.filter((c) => !seen.has(c.id))];
  })();

  function open(c) {
    setActive(c);
    setTab("inbox");
  }

  async function resolve(id) {
    try {
      await staffStudentMsgApi.resolveReport(id);
      setReports((prev) => prev.filter((r) => r.id !== id));
      setViewReport(null);
    } catch (err) {
      setError(err.message);
    }
  }

  function signOut() {
    clearSession();
    navigate("/staff/login");
  }

  if (!staff) return null;
  const isAdmin = !!staff.isInstitutionCoordinator;
  const tabBtn = (id, label) => (
    <button className={`btn ${tab === id ? "primary" : ""}`} onClick={() => setTab(id)}>{label}</button>
  );
  const chip = (id, label, n) => (
    <button
      type="button"
      className={`btn tiny ${filter === id ? "primary" : ""}`}
      onClick={() => setFilter(id)}
      aria-pressed={filter === id}
      style={{ padding: "3px 10px", fontSize: 12, minHeight: 0 }}
    >
      {label}
      {n > 0 && <span style={{ marginLeft: 5, background: "var(--flag, #c0392b)", color: "#fff", borderRadius: 100, padding: "0 6px", fontSize: 10 }}>{n}</span>}
    </button>
  );
  const kindTag = (kind) => (
    <span className="chip-plain draft" style={{ fontSize: 10 }}>{kind === "staff" ? "Colleague" : kind === "platform" ? "Platform" : "Student"}</span>
  );

  // The open conversation.
  let thread = null;
  if (active?.kind === "staff") {
    const meId = staff.id;
    const fromStaffDm = (m) => ({ ...m, sender_kind: m.sender_id === meId ? "me" : "them" });
    thread = (
      <DirectThread
        threadId={keyOf(active)}
        myKind="me"
        title={`${active.fullName}${active.sub ? ` · ${active.sub}` : ""}`}
        load={() => staffApi.getStaffDmMessages(active.id).then(({ messages }) => ({ messages: messages.map(fromStaffDm), readOnly: false }))}
        send={(text) =>
          staffApi.postStaffDmMessage(active.id, text).then(({ message }) => {
            refreshInbox();
            return { message: fromStaffDm(message) };
          })
        }
        labelFor={(m) => (m.sender_kind === "me" ? "You" : m.sender_name || active.fullName)}
        pollMs={4000}
      />
    );
  } else if (active?.kind === "platform") {
    thread = (
      <DirectThread
        threadId="platform"
        myKind="me"
        title="Platform admin · Varsitor"
        load={() => staffApi.platformMsgThread()}
        send={(text) => staffApi.platformMsgSend(text).then((r) => { refreshInbox(); return r; })}
        labelFor={(m) => (m.sender_kind === "me" ? "You" : "Platform admin")}
        pollMs={5000}
      />
    );
  } else if (active?.kind === "student") {
    thread = (
      <DirectThread
        threadId={keyOf(active)}
        myKind="staff"
        title={`${active.fullName}${active.sub ? ` · ${active.sub}` : ""}`}
        load={() => staffStudentMsgApi.thread(active.id)}
        send={(text) => staffStudentMsgApi.send(active.id, text).then((r) => { refreshInbox(); return r; })}
        report={(reason) => staffStudentMsgApi.report(active.id, reason)}
        labelFor={(m) => (m.sender_kind === "staff" ? "You" : active.fullName)}
      />
    );
  }

  return (
    <div className="dash-shell">
      <header className="dash-header">
        <Brand size={20} />
        <div className="dash-header-mid">
          <span className="dash-institution">{staff.institutionName}</span>
        </div>
        <StaffNav />
        <div className="dash-header-right">
          <span>{staff.fullName}</span>
          <button className="btn" onClick={signOut}>Sign out</button>
        </div>
      </header>

      {error && <div className="error-box dash-error">{error}</div>}

      <div className="builder-body">
        <aside className="builder-sidebar">
          <div className="card builder-card">
            <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
              {tabBtn("inbox", "Inbox")}
              {tabBtn("new", "New message")}
              <button className="btn" onClick={() => navigate("/staff/announcements")}>Announcements</button>
              {isAdmin && tabBtn("reports", "Reports")}
              {isAdmin && (
                <button
                  className="btn"
                  onClick={() => {
                    setActive({ kind: "platform", id: "platform", fullName: "Platform admin", sub: "Varsitor" });
                    setTab("inbox");
                  }}
                >
                  Message platform admin
                </button>
              )}
            </div>

            {tab === "inbox" && (
              <>
                <div className="row" style={{ gap: 6, marginBottom: 8, flexWrap: "wrap" }}>
                  {chip("all", "All", unreadBy())}
                  {chip("staff", "Colleagues", unreadBy("staff"))}
                  {chip("student", "Students", unreadBy("student"))}
                </div>
                <div className="exam-list">
                  {!(loaded.staff && loaded.student) && conversations.length === 0 && <p className="dash-sub">Loading…</p>}
                  {loaded.staff && loaded.student && shown.length === 0 && (
                    <p className="dash-sub">
                      {filter === "student"
                        ? "No student conversations yet. Students on your courses can write to you, or use “New message”."
                        : filter === "staff"
                          ? "No conversations with colleagues yet. Use “New message” to write to one."
                          : "No conversations yet. Use “New message” to write to a colleague or one of your students."}
                    </p>
                  )}
                  {shown.map((c) => (
                    <div key={keyOf(c)} className="exam-list-entry">
                      <div className={`exam-list-item ${active && keyOf(active) === keyOf(c) ? "active" : ""}`} onClick={() => setActive(c)}>
                        <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                          <span>
                            {c.unread && <span title="Unread" style={{ color: "var(--flag, #c0392b)", fontSize: 10, marginRight: 4 }}>●</span>}
                            {c.fullName}{" "}
                            {c.kind === "student" && <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{c.sub}</span>}
                          </span>
                          {c.kind === "staff" && c.sub && <span className="dash-sub" style={{ fontSize: 10.5, marginBottom: 0 }}>{c.sub}</span>}
                          <span className="dash-sub" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 200, marginBottom: 0 }}>
                            {c.lastMessage}
                          </span>
                        </span>
                        <span style={{ display: "flex", flexDirection: "column", alignItems: "flex-end", gap: 3 }}>
                          {kindTag(c.kind)}
                          <span className="mono" style={{ fontSize: 10, color: "var(--ink-soft)" }}>{ago(c.lastAt)}</span>
                        </span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === "new" && (
              <>
                <input
                  placeholder={staff?.isInstitutionCoordinator ? "Search any staff member or student by name, email or matric number" : "Search by name, role or matric number"}
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  style={{ width: "100%", marginBottom: 10, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 6, font: "inherit" }}
                />
                <span className="eyebrow">Colleagues</span>
                <div className="exam-list" style={{ marginBottom: 12 }}>
                  {colleagueResults.length === 0 && (
                    <p className="dash-sub">{colleagues.length ? "No matching colleagues." : "None — this list depends on the institution roles you hold."}</p>
                  )}
                  {colleagueResults.map((c) => (
                    <div key={c.id} className="exam-list-entry">
                      <div className="exam-list-item" onClick={() => open({ kind: "staff", id: c.id, fullName: c.fullName, sub: c.relationship })}>
                        <span>{c.fullName}</span>
                        <span className="chip-plain draft">{c.relationship}</span>
                      </div>
                    </div>
                  ))}
                </div>
                <span className="eyebrow">Students</span>
                <p className="dash-sub" style={{ marginBottom: 6 }}>{staff?.isInstitutionCoordinator ? "Any student in your institution (type a name or matric number)." : "Students on your courses (and your department, if you are its HOD)."}</p>
                <div className="exam-list">
                  {studentResults === null && <p className="dash-sub">Searching…</p>}
                  {studentResults && studentResults.length === 0 && <p className="dash-sub">No matching students.</p>}
                  {(studentResults || []).map((s) => (
                    <div key={s.id} className="exam-list-entry">
                      <div className="exam-list-item" onClick={() => open({ kind: "student", id: s.id, fullName: s.fullName, sub: s.matric })}>
                        <span>{s.fullName} <span className="mono" style={{ fontSize: 10.5, color: "var(--ink-soft)" }}>{s.matric}</span></span>
                        <span className="chip-plain draft">{s.courses.length ? s.courses.join(", ") : "Department"}</span>
                      </div>
                    </div>
                  ))}
                </div>
              </>
            )}

            {tab === "reports" && isAdmin && (
              <div className="exam-list">
                {reports.length === 0 && <p className="dash-sub">No open reports.</p>}
                {reports.map((r) => (
                  <div key={r.id} className="exam-list-entry">
                    <div className={`exam-list-item ${viewReport?.id === r.id ? "active" : ""}`} onClick={() => setViewReport(r)}>
                      <span style={{ display: "flex", flexDirection: "column" }}>
                        <span>{r.student_name} ↔ {r.staff_name}</span>
                        <span className="dash-sub" style={{ fontSize: 11 }}>Reported by the {r.reported_by}: {r.reason}</span>
                      </span>
                      <span className="mono" style={{ fontSize: 10, color: "var(--ink-soft)" }}>{ago(r.created_at)}</span>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>

        <main style={{ flex: 1 }}>
          {tab === "reports" && isAdmin ? (
            viewReport ? (
              <>
                <DirectThread
                  threadId={`report-${viewReport.id}`}
                  canSend={false}
                  title={`${viewReport.student_name} ↔ ${viewReport.staff_name}`}
                  subtitle={`Reported by the ${viewReport.reported_by}: ${viewReport.reason}`}
                  load={() => staffStudentMsgApi.reportThread(viewReport.id)}
                  labelFor={(m) => (m.sender_kind === "student" ? viewReport.student_name : viewReport.staff_name)}
                  pollMs={60000}
                />
                <div style={{ marginTop: 10 }}><button className="btn primary" onClick={() => resolve(viewReport.id)}>Mark as resolved</button></div>
              </>
            ) : (
              <div className="card builder-card"><p className="dash-sub">Pick a report to read the conversation.</p></div>
            )
          ) : thread ? (
            thread
          ) : (
            <div className="card builder-card">
              <p className="dash-sub">Pick a conversation, or use “New message” to write to a colleague or one of your students.</p>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
