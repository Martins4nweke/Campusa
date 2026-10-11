import { useCallback, useEffect, useState } from "react";
import DirectThread from "./DirectThread.jsx";
import AnnouncementCard from "./AnnouncementCard.jsx";
import { staffApi } from "../lib/staffApi.js";

// Platform admin's messages with institution admins, and platform announcements
// (to institution admins only, or to every user of the app).
function ago(iso) {
  if (!iso) return "";
  const mins = Math.max(0, Math.round((Date.now() - new Date(iso).getTime()) / 60000));
  if (mins < 1) return "now";
  if (mins < 60) return `${mins}m`;
  if (mins < 1440) return `${Math.round(mins / 60)}h`;
  return `${Math.round(mins / 1440)}d`;
}

export default function PlatformComms({ initialTab = "messages" }) {
  const [tab, setTab] = useState(initialTab);
  const [threads, setThreads] = useState(null);
  const [active, setActive] = useState(null);
  const [query, setQuery] = useState("");
  const [sent, setSent] = useState(null);
  const [form, setForm] = useState({ audience: "all", title: "", body: "" });
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);

  const refreshThreads = useCallback(() => {
    if (document.hidden) return;
    staffApi.platformAdminThreads().then(({ threads: list }) => setThreads(list)).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    refreshThreads();
    const id = setInterval(refreshThreads, 15000);
    return () => clearInterval(id);
  }, [refreshThreads]);

  const refreshSent = useCallback(() => {
    staffApi.platformAnnouncements().then(({ announcements }) => setSent(announcements)).catch((err) => setError(err.message));
  }, []);
  useEffect(() => {
    if (tab === "announcements") refreshSent();
  }, [tab, refreshSent]);

  const unread = (threads || []).filter((t) => t.unread).length;
  const q = query.trim().toLowerCase();
  const list = (threads || [])
    .filter((t) => !q || t.fullName.toLowerCase().includes(q) || t.institutionName.toLowerCase().includes(q) || (t.institutionShort || "").toLowerCase().includes(q))
    .sort((a, b) => (b.lastAt ? new Date(b.lastAt).getTime() : 0) - (a.lastAt ? new Date(a.lastAt).getTime() : 0));

  async function post(e) {
    e.preventDefault();
    setPosting(true);
    setError(null);
    try {
      await staffApi.platformAnnounce(form);
      setForm({ audience: form.audience, title: "", body: "" });
      setNotice(form.audience === "all" ? "Sent to every user of the app." : "Sent to every institution admin and coordinator.");
      refreshSent();
    } catch (err) {
      setError(err.message);
    } finally {
      setPosting(false);
    }
  }
  async function remove(id) {
    try {
      await staffApi.platformAnnouncementDelete(id);
      setSent((prev) => (prev || []).filter((a) => a.id !== id));
    } catch (err) {
      setError(err.message);
    }
  }

  const tabBtn = (id, label, n) => (
    <button className={`btn ${tab === id ? "primary" : ""}`} onClick={() => setTab(id)}>
      {label}
      {n > 0 && <span style={{ marginLeft: 6, background: "var(--flag, #c0392b)", color: "#fff", borderRadius: 100, padding: "0 6px", fontSize: 10 }}>{n}</span>}
    </button>
  );

  return (
    <div className="card builder-card">
      <span className="eyebrow">Messages and announcements</span>
      <div className="row" style={{ gap: 6, margin: "8px 0", flexWrap: "wrap" }}>
        {tabBtn("messages", "Messages", unread)}
        {tabBtn("announcements", "Announcements")}
      </div>
      {error && <div className="error-box">{error}</div>}
      {notice && <div className="notice-box">{notice}</div>}

      {tab === "messages" && (
        <div style={{ display: "flex", gap: 16, flexWrap: "wrap", alignItems: "flex-start" }}>
          <div style={{ flex: "1 1 260px", maxWidth: 340 }}>
            <input
              placeholder="Search by name or institution"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              style={{ width: "100%", marginBottom: 8, padding: "8px 10px", border: "1px solid var(--border)", borderRadius: 6, font: "inherit" }}
            />
            <div className="exam-list">
              {threads === null && <p className="dash-sub">Loading…</p>}
              {threads && list.length === 0 && <p className="dash-sub">No institution admins found.</p>}
              {list.map((t) => (
                <div key={t.adminId} className="exam-list-entry">
                  <div className={`exam-list-item ${active?.adminId === t.adminId ? "active" : ""}`} onClick={() => setActive(t)}>
                    <span style={{ display: "flex", flexDirection: "column", minWidth: 0 }}>
                      <span>
                        {t.unread && <span title="Unread" style={{ color: "var(--flag, #c0392b)", fontSize: 10, marginRight: 4 }}>●</span>}
                        {t.fullName}
                      </span>
                      <span className="dash-sub" style={{ fontSize: 10.5, marginBottom: 0 }}>{t.institutionShort || t.institutionName}</span>
                      {t.lastMessage && (
                        <span className="dash-sub" style={{ fontSize: 11, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", maxWidth: 200, marginBottom: 0 }}>
                          {t.lastMessage}
                        </span>
                      )}
                    </span>
                    <span className="mono" style={{ fontSize: 10, color: "var(--ink-soft)" }}>{ago(t.lastAt)}</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
          <div style={{ flex: "2 1 340px", minWidth: 0 }}>
            {active ? (
              <DirectThread
                threadId={`platform-${active.adminId}`}
                myKind="me"
                title={`${active.fullName} · ${active.institutionShort || active.institutionName}`}
                load={() => staffApi.platformAdminThread(active.adminId)}
                send={(text) => staffApi.platformAdminSend(active.adminId, text).then((r) => { refreshThreads(); return r; })}
                labelFor={(m) => (m.sender_kind === "me" ? "You" : active.fullName)}
                pollMs={5000}
              />
            ) : (
              <p className="dash-sub">Pick an institution admin to read or send a message. Only institution admins can write to you, and you can write back to any of them.</p>
            )}
          </div>
        </div>
      )}

      {tab === "announcements" && (
        <div>
          <form onSubmit={post} style={{ display: "flex", flexDirection: "column", gap: 8, maxWidth: 560 }}>
            <label className="dash-sub" style={{ margin: 0 }}>
              Send to{" "}
              <select value={form.audience} onChange={(e) => setForm({ ...form, audience: e.target.value })}>
                <option value="all">All users of the app (staff and students)</option>
                <option value="admins">Institution admins and coordinators only</option>
              </select>
            </label>
            <input placeholder="Title (e.g. Planned maintenance)" maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} required />
            <textarea
              rows={5}
              placeholder="We will be doing maintenance on Thursday, October 15 2026. Please bear with us."
              value={form.body}
              onChange={(e) => setForm({ ...form, body: e.target.value })}
              required
              style={{ font: "inherit", padding: 8, border: "1px solid var(--border)", borderRadius: 6 }}
            />
            <div>
              <button className="btn primary" type="submit" disabled={posting}>{posting ? "Sending…" : "Send announcement"}</button>
            </div>
          </form>
          <span className="eyebrow" style={{ display: "block", marginTop: 16 }}>Sent</span>
          {sent === null && <p className="dash-sub">Loading…</p>}
          {sent && sent.length === 0 && <p className="dash-sub">Nothing sent yet.</p>}
          {(sent || []).map((a) => (
            <div key={a.id} style={{ marginTop: 8 }}>
              <AnnouncementCard
                a={{ ...a, scope: "platform", signature: "From the Varsitor platform team", target: a.audience === "all" ? "All users" : "Institution admins" }}
                showName={false}
              />
              <button className="btn tiny" onClick={() => remove(a.id)} style={{ marginTop: 4 }}>Delete</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
