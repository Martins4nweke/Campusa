import { useEffect, useState } from "react";
import { meetingsApi } from "../lib/meetingsApi.js";

// Meetings v2 stage A1 (2026-11-15): the host invites people to a meeting, one by one (search) or as a group,
// within their own institution. who = "staff" | "student". The server applies the rules (who may invite whom,
// calls from students, blocks, limits); this panel shows what it decided.
const small = { fontSize: 13 };
const STATUS = { invited: "Invited", joined: "Joined" };

export default function MeetingInvitePanel({ who, code, onClose, onChanged }) {
  const [invites, setInvites] = useState(null);
  const [groups, setGroups] = useState([]);
  const [q, setQ] = useState("");
  const [found, setFound] = useState([]);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");
  const [note, setNote] = useState("");

  const load = () =>
    meetingsApi.invites(who, code).then((r) => { setInvites(r.invites || []); setGroups(r.groups || []); }).catch((e) => setErr(e.message));
  useEffect(() => { load(); }, [who, code]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (q.trim().length < 2) { setFound([]); return undefined; }
    const t = setTimeout(() => {
      meetingsApi.directory(who, q.trim()).then((r) => setFound(r.people || [])).catch(() => setFound([]));
    }, 300);
    return () => clearTimeout(t);
  }, [q, who]);

  const said = (r) => {
    const parts = [];
    if (r.added) parts.push(`${r.added} invited.`);
    if (!r.added && !(r.problems || []).length) parts.push("Everyone there was already invited.");
    for (const p of r.problems || []) parts.push(`${p.name}: ${p.reason}`);
    return parts.join(" ");
  };
  async function add(body, confirmBig) {
    setBusy(true); setErr(""); setNote("");
    try {
      if (confirmBig) {
        const d = await meetingsApi.invite(who, code, { ...body, dryRun: true });
        if (!d.count) { setNote(said({ added: 0, problems: d.problems })); setBusy(false); return; }
        if (!window.confirm(`This will invite ${d.count} people. Continue?`)) { setBusy(false); return; }
      }
      const r = await meetingsApi.invite(who, code, body);
      setInvites(r.invites || []);
      setNote(said(r));
      onChanged?.(r.meeting);
    } catch (e) {
      setErr(e.message);
    } finally {
      setBusy(false);
    }
  }
  async function remove(p) {
    try { const r = await meetingsApi.uninvite(who, code, p.kind, p.id); setInvites(r.invites || []); } catch (e) { setErr(e.message); }
  }
  async function block(p) {
    if (!window.confirm(`Block ${p.name}? They can no longer invite you, and you can't invite them. You can undo this later.`)) return;
    try { await meetingsApi.setBlock(who, p.kind, p.id, true); setNote(`${p.name} is blocked.`); } catch (e) { setErr(e.message); }
  }

  return (
    <div className="mtg-card" style={{ marginTop: 10, ...small }}>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <h2 style={{ margin: 0, fontSize: 18 }}>Invite people</h2>
        {onClose && <button className="btn" type="button" onClick={onClose}>Close</button>}
      </div>
      <p className="mtg-sub" style={{ margin: "6px 0 10px" }}>
        {who === "student"
          ? "Invite students of your institution, or a lecturer (one at a time). A lecturer may only take calls from students on their courses."
          : "Invite staff or students of your institution, one by one or as a group. Inviting any student makes this a meeting, not a staff meeting."}
        {" "}Invited people see the meeting in their list and can join it.
      </p>
      {err && <p className="error-box">{err}</p>}
      {note && <p className="dash-notice">{note}</p>}

      <input className="mtg-input" value={q} onChange={(e) => setQ(e.target.value)} placeholder={who === "student" ? "Search by name or matric number" : "Search staff or students by name, email or matric number"} aria-label="Search people" />
      {found.length > 0 && (
        <div className="mtg-list" style={{ marginBottom: 10 }}>
          {found.map((p) => (
            <div key={`${p.kind}:${p.id}`} className="mtg-item">
              <div className="grow">
                <strong>{p.name}</strong>
                <span className="mtg-sub">{p.kind === "staff" ? "Staff" : "Student"}{p.detail ? ` · ${p.detail}` : ""}</span>
              </div>
              <button className="btn primary" type="button" disabled={busy} onClick={() => add({ people: [{ kind: p.kind, id: p.id }] })}>Invite</button>
              <button className="btn" type="button" disabled={busy} onClick={() => block(p)} title="They can no longer invite you">Block</button>
            </div>
          ))}
        </div>
      )}

      {groups.length > 0 && (
        <div style={{ margin: "8px 0 12px" }}>
          <strong>Invite a group</strong>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
            {groups.map((g, n) => (
              <button key={n} className="btn" type="button" disabled={busy} onClick={() => add({ groups: [g] }, true)}>{g.label}</button>
            ))}
          </div>
        </div>
      )}

      <strong>Invited ({invites ? invites.length : "..."})</strong>
      {invites && invites.length === 0 && <p className="mtg-empty">Nobody invited yet.</p>}
      {invites && invites.length > 0 && (
        <div className="mtg-list" style={{ maxHeight: 280, overflow: "auto" }}>
          {invites.map((p) => (
            <div key={`${p.kind}:${p.id}`} className="mtg-item">
              <div className="grow">
                <strong>{p.name}</strong>
                <span className="mtg-sub">{p.kind === "staff" ? "Staff" : "Student"}{p.detail ? ` · ${p.detail}` : ""} · {STATUS[p.status] || p.status}</span>
              </div>
              <button className="btn" type="button" onClick={() => remove(p)}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
