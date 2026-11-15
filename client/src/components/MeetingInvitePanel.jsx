import { useEffect, useState } from "react";
import { meetingsApi } from "../lib/meetingsApi.js";

// Meetings v2 stage A1 (2026-11-15): the host invites people to a meeting, one by one (search) or as a group,
// within their own institution. who = "staff" | "student". The server applies the rules (who may invite whom,
// calls from students, blocks, limits); this panel shows what it decided.
const small = { fontSize: 13 };
const STATUS = { invited: "Invited", joined: "Joined" };
// Stage A2: what happened when they were rung.
const RING = {
  ringing: { t: "Ringing...", c: "#2563eb" },
  accepted: { t: "Accepted", c: "#16a34a" },
  declined: { t: "Declined", c: "#dc2626" },
  missed: { t: "Missed", c: "#b45309" },
  busy: { t: "Busy", c: "#6b7280" },
  quiet: { t: "Missed (outside call hours)", c: "#6b7280" },
};
const CAN_RING_AGAIN = ["declined", "missed", "busy", "quiet", null, undefined];

export default function MeetingInvitePanel({ who, code, onClose, onChanged, live = true }) {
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
  // Stage A2: while anyone is being rung, ask every 4 seconds so the host sees Accepted / Declined / Missed as it happens.
  const ringingNow = (invites || []).some((p) => p.ring === "ringing");
  useEffect(() => {
    if (!live) return undefined;
    const t = setInterval(load, ringingNow ? 4000 : 15000);
    return () => clearInterval(t);
  }, [who, code, ringingNow, live]); // eslint-disable-line react-hooks/exhaustive-deps
  async function ringAgain(p) {
    setErr(""); setNote("");
    try {
      const r = await meetingsApi.ring(who, code, p ? { kind: p.kind, id: p.id } : null);
      const bits = [];
      if (r.rang) bits.push(`Ringing ${r.rang}.`);
      if (r.busy) bits.push(`${r.busy} busy.`);
      if (r.quiet) bits.push(`${r.quiet} outside call hours (a missed-call note was left).`);
      if (!bits.length) bits.push("Nobody to ring: everyone has joined or is already ringing (or has been rung too many times).");
      setNote(bits.join(" "));
      load();
    } catch (e) {
      setErr(e.message);
    }
  }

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
    if (r.rung?.rang) parts.push(`Ringing ${r.rung.rang}.`);
    if (r.rung?.busy) parts.push(`${r.rung.busy} busy (in a lecture, exam or meeting).`);
    if (r.rung?.quiet) parts.push(`${r.rung.quiet} outside call hours: a missed-call note was left.`);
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
        {" "}{live ? "While the meeting is running, invited people's phones ring for 30 seconds." : "Invited people get a reminder 10 minutes before, and their phones ring when you start the meeting."}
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

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
        <strong>Invited ({invites ? invites.length : "..."})</strong>
        {live && invites && invites.some((p) => p.status !== "joined" && CAN_RING_AGAIN.includes(p.ring)) && <button className="btn" type="button" onClick={() => ringAgain(null)}>Ring everyone not here</button>}
      </div>
      {invites && invites.length === 0 && <p className="mtg-empty">Nobody invited yet.</p>}
      {invites && invites.length > 0 && (
        <div className="mtg-list" style={{ maxHeight: 280, overflow: "auto" }}>
          {invites.map((p) => (
            <div key={`${p.kind}:${p.id}`} className="mtg-item">
              <div className="grow">
                <strong>{p.name}</strong>
                <span className="mtg-sub">{p.kind === "staff" ? "Staff" : "Student"}{p.detail ? ` · ${p.detail}` : ""} · {STATUS[p.status] || p.status}</span>
                {p.status !== "joined" && RING[p.ring] && <span className="mtg-sub" style={{ color: RING[p.ring].c, fontWeight: 600 }}>{RING[p.ring].t}</span>}
              </div>
              {live && p.status !== "joined" && CAN_RING_AGAIN.includes(p.ring) && p.ring && <button className="btn" type="button" onClick={() => ringAgain(p)}>Ring again</button>}
              <button className="btn" type="button" onClick={() => remove(p)}>Remove</button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
