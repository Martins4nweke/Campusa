import { useCallback, useEffect, useState } from "react";
import { getToken } from "../lib/staffApi.js";

const BASE = import.meta.env.VITE_API_URL || "/api";
async function call(path, method = "GET", body) {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { "Content-Type": "application/json", Authorization: `Bearer ${getToken()}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data;
}

// Platform admin: people who applied to the Ossevia validation study (2026-11-10, stage 93). Approving opens Ossevia free of
// charge for the chosen number of days, counted from the moment of approval.
const GROUPS = { anatomy: "Anatomy", kinesiology: "Kinesiology and biomechanics", clinical: "Clinical rehabilitation" };
const sm = { fontSize: 12.5 };
const th = { textAlign: "left", fontSize: 11, fontWeight: 600, letterSpacing: 0.3, textTransform: "uppercase", color: "var(--ink-soft, #555)", padding: "6px 10px", borderBottom: "1px solid var(--border)", whiteSpace: "nowrap" };
const td = { padding: "6px 10px", borderBottom: "1px solid var(--border)", ...sm, verticalAlign: "middle" };
const btn = { fontSize: 12, padding: "3px 10px", borderRadius: 6, border: "1px solid var(--border)", background: "var(--surface, #fff)", color: "var(--ink, #101720)", cursor: "pointer" };
const date = (d) => (d ? new Date(d).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "-");
const statusText = (a) => (a.status === "approved" ? (a.active ? "Open" : "Ended") : { pending: "Waiting", revoked: "Closed", withdrawn: "Left the study" }[a.status]);

export default function ResearchStudyPanel() {
  const [data, setData] = useState(null);
  const [days, setDays] = useState(30);
  const [filter, setFilter] = useState("all");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(null);
  const [notice, setNotice] = useState(null);
  const load = useCallback(async () => {
    try { setData(await call("/platform-admin/research")); setError(null); } catch (e) { setError(e.message); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (data?.settings) setDays(data.settings.defaultDays); }, [data?.settings?.defaultDays]);

  async function run(fn, done) {
    setBusy(true); setError(null); setNotice(null);
    try { const r = await fn(); setData(r); if (done) setNotice(typeof done === "function" ? done(r) : done); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const approve = (a) => run(() => call(`/platform-admin/research/${a.id}/approve`, "POST", { days: Number(days) }), `${a.name}: Ossevia is open for ${days} days.`);
  const extend = (a) => run(() => call(`/platform-admin/research/${a.id}/extend`, "POST", { days: Number(days) }), `${a.name}: ${days} more days added.`);
  const revoke = (a) => window.confirm(`Close ${a.name}'s access to Ossevia now?`) && run(() => call(`/platform-admin/research/${a.id}/revoke`, "POST"), `${a.name}: access closed.`);
  const access = (a, patch) => run(() => call(`/platform-admin/research/${a.id}/access`, "POST", patch), `${a.name}: updated.`);
  const [items, setItems] = useState(null);
  const [itemsText, setItemsText] = useState("");
  const loadItems = useCallback(async () => { try { const r = await call("/platform-admin/research-items"); setItems(r.items); setItemsText(r.items.map((i) => i.label).join("\n")); } catch (e) { setError(e.message); } }, []);
  useEffect(() => { loadItems(); }, [loadItems]);
  async function saveItems() {
    setBusy(true); setError(null); setNotice(null);
    try { const r = await call("/platform-admin/research-items", "POST", { text: itemsText }); setItems(r.items); setItemsText(r.items.map((i) => i.label).join("\n")); setNotice(`${r.items.length} items saved for the expert rating form.`); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const [team, setTeam] = useState(null);
  useEffect(() => {
    const t = data?.team;
    if (t && !team) setTeam({
      piName: t.pi.name, piAff: t.pi.affiliations.join("; "),
      co: t.coInvestigators.map((c) => `${c.name} | ${c.affiliations.join("; ")}`).join("\n"),
      committee: t.ethics.committee, reference: t.ethics.reference, email: t.contactEmail, phone: t.contactPhone,
    });
  }, [data?.team]);
  const saveTeam = () => run(() => call("/platform-admin/research/team", "POST", {
    pi: { name: team.piName, affiliations: team.piAff.split(";") },
    coInvestigators: team.co.split("\n").map((l) => l.trim()).filter(Boolean).map((l) => { const [n, a = ""] = l.split("|"); return { name: n, affiliations: a.split(";") }; }),
    ethics: { committee: team.committee, reference: team.reference }, contactEmail: team.email, contactPhone: team.phone,
  }), "Study team details saved.");
  async function download(deid) {
    setBusy(true); setError(null); setNotice(null);
    try {
      const res = await fetch(`${BASE}/platform-admin/research-export.xlsx${deid ? "?deidentified=1" : ""}`, { headers: { Authorization: `Bearer ${getToken()}` } });
      if (!res.ok) { const d = await res.json().catch(() => ({})); throw new Error(d.error || "Could not download the Excel file."); }
      const blob = await res.blob();
      const a = document.createElement("a");
      a.href = URL.createObjectURL(blob);
      a.download = `ossevia-study-${deid ? "deidentified" : "full"}-${new Date().toISOString().slice(0, 10)}.xlsx`;
      document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const [members, setMembers] = useState(null);
  const [mForm, setMForm] = useState({ name: "", email: "", role: "moderator" });
  const loadMembers = useCallback(async () => { try { setMembers((await call("/platform-admin/research-team-members")).members); } catch (e) { setError(e.message); } }, []);
  useEffect(() => { loadMembers(); }, [loadMembers]);
  async function addMember() {
    setBusy(true); setError(null); setNotice(null);
    try { setMembers((await call("/platform-admin/research-team-members", "POST", mForm)).members); setMForm({ name: "", email: "", role: mForm.role }); setNotice("Team member added. They sign in at /research/team with that email."); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  async function removeMember(m) {
    if (!window.confirm(`Remove ${m.name} from the research team?`)) return;
    setBusy(true); setError(null);
    try { setMembers((await call("/platform-admin/research-team-members/remove", "POST", { email: m.email })).members); } catch (e) { setError(e.message); } finally { setBusy(false); }
  }
  const saveSettings = (patch, done) => run(() => call("/platform-admin/research/settings", "POST", patch), done);
  const approveAll = () => {
    const n = (data?.applications || []).filter((a) => a.status === "pending").length;
    if (!n) return setNotice("Nobody is waiting.");
    if (!window.confirm(`Open Ossevia for all ${n} people who are waiting, for ${days} days each?`)) return;
    run(() => call("/platform-admin/research/approve-all", "POST", { days: Number(days) }), (r) => `${r.approved} people approved for ${days} days.`);
  };

  const apps = (data?.applications || []).filter((a) => filter === "all" || (filter === "waiting" ? a.status === "pending" : filter === "open" ? a.active : a.status === filter));
  const count = (f) => (data?.applications || []).filter(f).length;
  const tile = (n, label) => (
    <div style={{ padding: "8px 14px", border: "1px solid var(--border)", borderRadius: 8, minWidth: 110 }}>
      <div style={{ fontSize: 22, fontWeight: 700, lineHeight: 1.1 }}>{n}</div>
      <div style={sm}>{label}</div>
    </div>
  );

  return (
    <section className="card" style={{ padding: 16, ...sm }}>
      <h3 style={{ margin: "0 0 4px", fontSize: 16 }}>Ossevia validation study</h3>
      <p className="dash-sub" style={{ margin: "0 0 10px", ...sm }}>
        People who passed the eligibility questions and gave consent. Ossevia opens for them straight away, free of charge, for the number of days set
        below, counted from the day they join, and it closes by itself when the days end. They get an email with their research code and dates. You can still add days or close anyone. Send people this link: your Ossevia address followed by <strong>/research</strong>.
      </p>
      {error && <p className="error-box" style={sm}>{error}</p>}
      {notice && <p className="dash-notice" style={sm}>{notice}</p>}
      {!data && !error && <p className="dash-sub" style={sm}>Loading…</p>}
      {data && (
        <>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", margin: "0 0 12px" }}>
            {tile(data.screened, "Took the eligibility check")}
            {tile(data.screenedEligible, "Were eligible")}
            {tile(data.applications.length, "Applied")}
            {tile(count((a) => a.status === "pending"), "Waiting")}
            {tile(count((a) => a.active), "Open now")}
          </div>
          <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8, marginBottom: 12 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Group</th><th style={th}>Experts (aim {data.targets.expert})</th><th style={th}>Lecturers (aim {data.targets.lecturer})</th></tr></thead>
              <tbody>
                {Object.entries(GROUPS).map(([k, label]) => (
                  <tr key={k}><td style={td}>{label}</td><td style={td}>{data.counts[k].expert}</td><td style={td}>{data.counts[k].lecturer}</td></tr>
                ))}
              </tbody>
            </table>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "0 0 12px" }}>
            <button type="button" style={btn} disabled={busy} onClick={() => download(false)}>Download Excel (full, with names)</button>
            <button type="button" style={btn} disabled={busy} onClick={() => download(true)}>Download Excel for the analyst (no names)</button>
            <span className="dash-sub" style={sm}>Sent answers only. SUS scores and content validity are worked out for you.</span>
          </div>
          <div style={{ display: "flex", gap: 12, flexWrap: "wrap", alignItems: "center", margin: "0 0 12px", padding: "8px 12px", border: "1px solid var(--border)", borderRadius: 8 }}>
            <label style={{ display: "flex", gap: 6, alignItems: "center" }}>
              <input type="checkbox" checked={data.settings.autoOpen} disabled={busy} onChange={(e) => saveSettings({ autoOpen: e.target.checked }, e.target.checked ? "New people now get access straight away." : "Automatic opening is off. New people will wait for you to approve them.")} />
              Open Ossevia automatically for new people
            </label>
            <label>Days given to each new person <input type="number" min="1" max="365" value={days} onChange={(e) => setDays(e.target.value)} style={{ ...sm, width: 64, padding: "3px 6px", border: "1px solid var(--border)", borderRadius: 6 }} /></label>
            <button type="button" style={btn} disabled={busy} onClick={() => saveSettings({ defaultDays: Number(days) }, `New people now get ${days} days.`)}>Save days</button>
            <span className="dash-sub" style={sm}>Currently {data.settings.defaultDays} days. The same number is used for Add days below.</span>
          </div>
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap", alignItems: "center", margin: "0 0 10px" }}>
            <label hidden>Days of access <input type="number" min="1" max="365" value={days} onChange={(e) => setDays(e.target.value)} style={{ ...sm, width: 64, padding: "3px 6px", border: "1px solid var(--border)", borderRadius: 6 }} /></label>
            {count((a) => a.status === "pending") > 0 && <button type="button" style={btn} disabled={busy} onClick={approveAll}>Open for everyone who is waiting</button>}
            <select value={filter} onChange={(e) => setFilter(e.target.value)} style={{ ...sm, padding: "3px 6px" }}>
              <option value="all">Everyone</option><option value="waiting">Waiting</option><option value="open">Open now</option><option value="approved">Approved (open or ended)</option><option value="revoked">Closed</option><option value="withdrawn">Left the study</option>
            </select>
          </div>
          <div style={{ overflowX: "auto", border: "1px solid var(--border)", borderRadius: 8 }}>
            <table style={{ width: "100%", borderCollapse: "collapse" }}>
              <thead><tr><th style={th}>Code</th><th style={th}>Name</th><th style={th}>Taking part as</th><th style={th}>Group</th><th style={th}>Institution</th><th style={th}>Years</th><th style={th}>Pilot ready</th><th style={th}>Status</th><th style={th}>Phase</th><th style={th}>Live lectures</th><th style={th}>Questionnaires</th><th style={th}>Open until</th><th style={th}></th></tr></thead>
              <tbody>
                {apps.map((a) => (
                  <tr key={a.id}>
                    <td style={td}><strong>{a.researchCode}</strong></td>
                    <td style={td}>{a.name}<div className="dash-sub" style={{ fontSize: 11 }}>{a.email}</div></td>
                    <td style={td}>{a.track === "expert" ? "Expert reviewer" : "Lecturer"}</td>
                    <td style={td}>{GROUPS[a.group]}</td>
                    <td style={td}>{a.institution}{a.country ? `, ${a.country}` : ""}</td>
                    <td style={td}>{a.years ?? "-"}</td>
                    <td style={td}>{a.track === "lecturer" ? (a.teachingSoon ? "Yes" : "No") : "-"}</td>
                    <td style={td}>{statusText(a)}{a.status === "approved" && !a.emailed && <span style={{ ...sm, color: "var(--ink-soft, #555)" }}> (email not sent)</span>}</td>
                    <td style={td}>
                      {a.status === "approved" ? (
                        <select value={a.phase} disabled={busy} onChange={(e) => access(a, { phase: Number(e.target.value) })} style={{ ...sm, padding: "2px 4px" }}>
                          {(a.track === "expert" ? [1, 3] : [2, 3]).map((p) => <option key={p} value={p}>Phase {p}</option>)}
                        </select>
                      ) : "-"}
                      {a.movedFrom ? <div className="dash-sub" style={{ fontSize: 11 }}>Phase {a.movedFrom} then {a.phase}</div> : null}
                    </td>
                    <td style={td}>{a.track === "lecturer" && a.status === "approved" ? <input type="checkbox" checked={a.live} disabled={busy} onChange={(e) => access(a, { live: e.target.checked })} /> : "-"}</td>
                    <td style={td}>{a.status === "approved" ? <input type="checkbox" checked={a.forms} disabled={busy} onChange={(e) => access(a, { forms: e.target.checked })} /> : "-"}</td>
                    <td style={td}>{date(a.accessEnd)}</td>
                    <td style={{ ...td, whiteSpace: "nowrap" }}>
                      {(a.status === "pending" || a.status === "revoked" || a.ended) && <button type="button" style={btn} disabled={busy} onClick={() => approve(a)}>{a.status === "pending" ? "Approve" : "Open again"}</button>}
                      {a.active && <><button type="button" style={btn} disabled={busy} onClick={() => extend(a)}>Add days</button> <button type="button" style={btn} disabled={busy} onClick={() => revoke(a)}>Close</button></>}
                    </td>
                  </tr>
                ))}
                {apps.length === 0 && <tr><td style={td} colSpan={13}>Nobody here yet.</td></tr>}
              </tbody>
            </table>
          </div>
          {!data.team.ethics.reference && <p className="dash-notice" style={sm}>Ethics approval number not entered. Participants are told approval is pending. Consider switching off "Open Ossevia automatically" until approval is in.</p>}
          {team && (
            <details style={{ marginTop: 14 }}>
              <summary style={{ cursor: "pointer", fontWeight: 600 }}>Study team and contacts (shown to participants and in the email)</summary>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
                {[["piName", "Principal investigator"], ["piAff", "Institutions of the principal investigator (separate with ;)"], ["committee", "Ethics committee"], ["reference", "Ethics approval number (leave empty while pending)"], ["email", "Contact email"], ["phone", "Contact phone"]].map(([k, l]) => (
                  <label key={k} style={{ display: "flex", flexDirection: "column", gap: 2 }}>{l}<input value={team[k]} onChange={(e) => setTeam({ ...team, [k]: e.target.value })} style={{ ...sm, padding: "4px 6px", border: "1px solid var(--border)", borderRadius: 6 }} /></label>
                ))}
                <label style={{ display: "flex", flexDirection: "column", gap: 2 }}>Co-investigators (one per line: Name | institution; institution)<textarea rows={3} value={team.co} onChange={(e) => setTeam({ ...team, co: e.target.value })} style={sm} /></label>
                <button type="button" style={{ ...btn, alignSelf: "flex-start" }} disabled={busy} onClick={saveTeam}>Save study team details</button>
              </div>
            </details>
          )}
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>Research team: moderators, observers and testers ({members ? members.length : "..."})</summary>
            <p className="dash-sub" style={sm}>People you add here fill in the task record, observer checklist and technical check. They sign in with an ordinary Ossevia account using this email, at <strong>/research/team</strong>. They see research codes only, never participants' names or emails.</p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "center", marginBottom: 8 }}>
              <input placeholder="Name" value={mForm.name} onChange={(e) => setMForm({ ...mForm, name: e.target.value })} style={{ ...sm, padding: "4px 6px", border: "1px solid var(--border)", borderRadius: 6 }} />
              <input placeholder="Email" value={mForm.email} onChange={(e) => setMForm({ ...mForm, email: e.target.value })} style={{ ...sm, padding: "4px 6px", border: "1px solid var(--border)", borderRadius: 6, minWidth: 200 }} />
              <select value={mForm.role} onChange={(e) => setMForm({ ...mForm, role: e.target.value })} style={{ ...sm, padding: "4px 6px" }}><option value="moderator">Moderator</option><option value="observer">Observer</option><option value="tester">Tester</option></select>
              <button type="button" style={btn} disabled={busy} onClick={addMember}>Add</button>
            </div>
            {(members || []).map((m) => (
              <div key={m.email} style={{ display: "flex", gap: 10, alignItems: "center", ...sm, padding: "3px 0" }}>
                <span style={{ minWidth: 160 }}>{m.name}</span><span className="dash-sub">{m.email}</span><span>{m.role}</span>
                <button type="button" style={btn} disabled={busy} onClick={() => removeMember(m)}>Remove</button>
              </div>
            ))}
          </details>
          <details style={{ marginTop: 14 }}>
            <summary style={{ cursor: "pointer", fontWeight: 600 }}>Items for the expert rating form ({items ? items.length : "..."})</summary>
            <p className="dash-sub" style={sm}>One structure, label, movement, step or statement per line. Experts rate each one for accuracy, relevance and clarity, and flag errors. Changing the list after experts have started can mix up their saved ratings, so set it before you open Phase 1.</p>
            <textarea rows={8} style={{ width: "100%", ...sm }} value={itemsText} onChange={(e) => setItemsText(e.target.value)} />
            <button type="button" style={btn} disabled={busy} onClick={saveItems}>Save items</button>
          </details>
        </>
      )}
    </section>
  );
}
