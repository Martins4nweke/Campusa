import { useEffect, useRef, useState } from "react";
import { studyApi, getStudyUser, setStudySession, getStudyToken } from "../lib/studyApi.js";
import { subscriptionApi } from "../lib/subscriptionApi.js";
import * as studyNotes from "../lib/studyNotes.js";

// Ossevia Study account menu: who is signed in, the optional university or school, the plan, and the person's notes.
const row = { display: "flex", justifyContent: "space-between", gap: 10, fontSize: 13, padding: "4px 0" };
const label = { opacity: 0.7 };
const input = { width: "100%", padding: "6px 8px", borderRadius: 8, border: "1px solid rgba(255,255,255,0.25)", background: "rgba(255,255,255,0.08)", color: "#fff", fontSize: 13, boxSizing: "border-box" };

function initials(name, email) {
  const src = (name || email || "?").trim();
  const parts = src.split(/\s+/).filter(Boolean);
  return ((parts[0]?.[0] || "?") + (parts.length > 1 ? parts[parts.length - 1][0] : "")).toUpperCase();
}
const fmt = (d) => { try { return new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }); } catch { return ""; } };

export default function StudyMenu({ onSignOut, down = false }) {
  const [open, setOpen] = useState(false);
  const [user, setUser] = useState(() => getStudyUser());
  const [name, setName] = useState(user?.fullName || "");
  const [inst, setInst] = useState(user?.institution || "");
  const [plan, setPlan] = useState(null);
  const [count, setCount] = useState(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const box = useRef(null);

  useEffect(() => {
    if (!open) return undefined;
    let dead = false;
    studyApi.me().then(({ user: u }) => {
      if (dead) return;
      setUser(u); setName(u.fullName || ""); setInst(u.institution || "");
      setStudySession(getStudyToken(), u);
    }).catch(() => {});
    subscriptionApi.me("study").then((m) => !dead && setPlan(m)).catch(() => {});
    studyNotes.listNotes().then((l) => !dead && setCount(l.length)).catch(() => !dead && setCount(null));
    const away = (e) => { if (box.current && !box.current.contains(e.target)) setOpen(false); };
    document.addEventListener("mousedown", away);
    return () => { dead = true; document.removeEventListener("mousedown", away); };
  }, [open]);

  async function save() {
    setBusy(true); setMsg("");
    try {
      const { user: u } = await studyApi.saveProfile(name, inst);
      setUser(u); setStudySession(getStudyToken(), u);
      setMsg("Saved.");
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }
  async function startLive() {
    setBusy(true); setMsg("");
    try {
      const l = await studyApi.startLive("Live lecture");
      window.location.assign(`/live/${l.code}`);
    } catch (e) { setMsg(e.message); setBusy(false); }
  }
  async function saveAll() {
    setBusy(true); setMsg("");
    try {
      const list = await studyNotes.listNotes();
      for (const n of list) {
        const { blob, filename } = await studyNotes.exportNote(n.id);
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob); a.download = filename; a.click();
        setTimeout(() => URL.revokeObjectURL(a.href), 3000);
        await new Promise((r) => setTimeout(r, 400));
      }
      setMsg(list.length ? `Saved ${list.length} lesson file${list.length === 1 ? "" : "s"}.` : "You have no notes yet.");
    } catch (e) { setMsg(e.message); } finally { setBusy(false); }
  }

  const running = (plan?.entitlements || []).find((e) => e.running && e.daysLeft > 0);
  const paid = (plan?.payments || []).find((p) => p.status === "paid");
  const planText = !plan ? "Checking..." : running ? `${running.source === "trial" ? "Free trial" : "Subscribed"}, ${running.daysLeft} day${running.daysLeft === 1 ? "" : "s"} left` : "No active plan";
  const lecturer = user?.role === "lecturer";

  return (
    <div ref={box} style={{ position: "relative" }}>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-label="Account menu" title={user?.email || "Account"}
        style={{ width: 44, height: 44, borderRadius: "50%", border: "2px solid rgba(255,255,255,0.35)", background: "#1f6f6a", color: "#fff", fontWeight: 700, fontSize: 15, cursor: "pointer" }}>
        {initials(user?.fullName, user?.email)}
      </button>
      {open && (
        <div role="dialog" aria-label="Account" style={{ position: "absolute", right: 0, ...(down ? { top: 54 } : { bottom: 54 }), width: "min(320px, 92vw)", maxHeight: "80vh", overflowY: "auto", background: "#142022", color: "#e7efee", border: "1px solid rgba(255,255,255,0.18)", borderRadius: 12, padding: 14, boxShadow: "0 8px 30px rgba(0,0,0,0.5)", zIndex: 30 }}>
          <button type="button" className="btn" style={{ float: "right", padding: "3px 10px", fontSize: 12 }} onClick={onSignOut}>Sign out</button>
          <div style={{ fontWeight: 700, fontSize: 15 }}>{user?.fullName}</div>
          <div style={{ fontSize: 13, opacity: 0.8, wordBreak: "break-all" }}>{user?.email}</div>
          <div style={{ fontSize: 12, marginTop: 2, opacity: 0.7 }}>{lecturer ? "Lecturer" : "Student"}</div>

          <div style={{ marginTop: 12, fontSize: 12, opacity: 0.7 }}>Name</div>
          <input style={input} value={name} onChange={(e) => setName(e.target.value)} maxLength={120} />
          <div style={{ marginTop: 8, fontSize: 12, opacity: 0.7 }}>University or school (optional)</div>
          <input style={input} value={inst} onChange={(e) => setInst(e.target.value)} maxLength={160} placeholder="For example: DUFUHS" />
          <button type="button" className="btn" style={{ marginTop: 8 }} disabled={busy || !name.trim()} onClick={save}>Save</button>

          {lecturer && (
            <>
              <hr style={{ border: 0, borderTop: "1px solid rgba(255,255,255,0.15)", margin: "12px 0" }} />
              <button type="button" className="btn primary" style={{ width: "100%" }} disabled={busy} onClick={startLive}>Start a live lecture</button>
              <div style={{ fontSize: 12, opacity: 0.7, marginTop: 4 }}>You get a link to send your students. They join free, with no account.</div>
            </>
          )}
          <hr style={{ border: 0, borderTop: "1px solid rgba(255,255,255,0.15)", margin: "12px 0" }} />
          <div style={row}><span style={label}>Plan</span><span>{planText}</span></div>
          <div style={row}><span style={label}>Includes</span><span>3D lab with your own notes</span></div>
          {paid && <div style={row}><span style={label}>Last payment</span><span>{fmt(paid.paid_at || paid.created_at)}</span></div>}
          <a className="btn primary" href="/subscription" style={{ display: "block", textAlign: "center", textDecoration: "none", marginTop: 6 }}>{running?.source === "trial" || !running ? "Subscribe" : "Manage subscription"}</a>

          <hr style={{ border: 0, borderTop: "1px solid rgba(255,255,255,0.15)", margin: "12px 0" }} />
          <div style={row}><span style={label}>My notes</span><span>{count == null ? "" : count}</span></div>
          <a href="/credits" target="_blank" rel="noreferrer" style={{ display: "block", fontSize: 12, opacity: 0.8, color: "inherit", marginBottom: 6 }}>Credits and licences</a>
          <div style={{ fontSize: 12, opacity: 0.7, marginBottom: 6 }}>Notes stay on this device only. Save them as lesson files to keep a copy or move to another device.</div>
          <button type="button" className="btn" disabled={busy || count === 0} onClick={saveAll}>Save all notes</button>

          {msg && <div style={{ marginTop: 8, fontSize: 12 }}>{msg}</div>}
        </div>
      )}
    </div>
  );
}
